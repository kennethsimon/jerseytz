import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { hash as argon2Hash } from '@node-rs/argon2';
import { PrismaClient } from '@prisma/client';
import {
  buildDefaultRoles,
  normalizeEmailAddress,
  PERMISSION_IDS,
  PERMISSION_REGISTRY,
  sanitizePlainText,
  STAFF_MIN_PASSWORD_LENGTH,
  validatePasswordStrength,
} from '@jerseytz/domain';

function parseArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

async function promptLine(question: string): Promise<string> {
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

async function readSecretPassword(promptText: string): Promise<string> {
  // Support non-interactive secret injection via environment variable for vault/CI tests without CLI history leakage
  if (process.env.JERSEYTZ_OWNER_BOOTSTRAP_PASSWORD_STDIN === '1' || !stdin.isTTY) {
    const chunks: Buffer[] = [];
    for await (const chunk of stdin) {
      chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks)
      .toString('utf8')
      .replace(/\r?\n$/, '');
  }

  return new Promise<string>((resolve, reject) => {
    stdout.write(promptText);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';

    const onData = (char: string) => {
      if (char === '\n' || char === '\r' || char === '\u0004') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        stdout.write('\n');
        resolve(value);
      } else if (char === '\u0003') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        stdout.write('\n');
        reject(new Error('Bootstrap cancelled by operator.'));
      } else if (char === '\u007f' || char === '\b') {
        value = value.slice(0, -1);
      } else {
        value += char;
      }
    };

    stdin.on('data', onData);
  });
}

async function main() {
  if (process.argv.some(arg => arg.startsWith('--password'))) {
    throw new Error(
      'Passing --password on the command line is forbidden to prevent shell history credential leakage. Enter the passphrase interactively or pipe via stdin with JERSEYTZ_OWNER_BOOTSTRAP_PASSWORD_STDIN=1.',
    );
  }

  const allowAdditionalOwner = process.argv.includes('--allow-additional-owner');
  const rawEmail = parseArg('--email') ?? (await promptLine('Owner email address: '));
  const rawFirst = parseArg('--first-name') ?? (await promptLine('Owner first name: '));
  const rawLast = parseArg('--last-name') ?? (await promptLine('Owner last name: '));

  const normalizedEmail = normalizeEmailAddress(rawEmail);
  if (!normalizedEmail) {
    throw new Error('Invalid Owner email address.');
  }
  const firstName = sanitizePlainText(rawFirst, 80);
  const lastName = sanitizePlainText(rawLast, 80);
  if (!firstName || !lastName) {
    throw new Error('Owner first name and last name are required.');
  }

  const password = await readSecretPassword(
    `Owner passphrase (min ${STAFF_MIN_PASSWORD_LENGTH} chars, hidden): `,
  );
  const pwCheck = validatePasswordStrength(password, STAFF_MIN_PASSWORD_LENGTH);
  if (!pwCheck.valid) {
    throw new Error(`Passphrase rejected: ${pwCheck.message}`);
  }

  const prisma = new PrismaClient();
  try {
    const passwordHash = await argon2Hash(password, {
      algorithm: 2,
      memoryCost: 19_456,
      timeCost: 2,
      parallelism: 1,
      outputLen: 32,
    });

    const created = await prisma.$transaction(async tx => {
      // Ensure canonical permissions and role-owner exist first
      for (const id of PERMISSION_IDS) {
        const def = PERMISSION_REGISTRY[id];
        await tx.permission.upsert({
          where: { id },
          update: {
            module: def.module,
            label: def.label,
            description: def.description,
            action: def.action,
            dependsOn: [...def.dependsOn],
            sensitive: Boolean(def.sensitive),
            sensitiveConsequence: def.sensitiveConsequence ?? null,
          },
          create: {
            id,
            module: def.module,
            label: def.label,
            description: def.description,
            action: def.action,
            dependsOn: [...def.dependsOn],
            sensitive: Boolean(def.sensitive),
            sensitiveConsequence: def.sensitiveConsequence ?? null,
          },
        });
      }

      for (const tpl of buildDefaultRoles()) {
        const existingRole = await tx.role.findUnique({ where: { id: tpl.id } });
        if (!existingRole) {
          await tx.role.create({
            data: {
              id: tpl.id,
              slug: tpl.slug,
              name: tpl.name,
              description: tpl.description,
              kind: tpl.type === 'system-owner' ? 'system_owner' : 'default_template',
              isProtected: tpl.protected,
              defaultLocationScope: tpl.locationScope === 'all' ? 'all' : 'selected',
              permissions: {
                create: tpl.permissions.map(permissionId => ({ permissionId })),
              },
            },
          });
        }
      }

      const existingOwners = await tx.staffMemberRecord.count({
        where: { isOwner: true, status: 'active' },
      });
      if (existingOwners > 0 && !allowAdditionalOwner) {
        throw new Error(
          `Refusing to create duplicate Store Owner (${existingOwners} active Owner already exists). Pass --allow-additional-owner only if explicitly intended.`,
        );
      }

      const existingByEmail = await tx.staffMemberRecord.findUnique({
        where: { normalizedEmail },
      });
      if (existingByEmail) {
        throw new Error(`A staff record already exists for "${normalizedEmail}".`);
      }

      const owner = await tx.staffMemberRecord.create({
        data: {
          firstName,
          lastName,
          email: normalizedEmail,
          normalizedEmail,
          jobTitle: 'Founder & Store Owner',
          department: 'Management',
          status: 'active',
          isOwner: true,
          mfaEnrolled: false, // Mandatory MFA enrollment enforced on first login!
          locationScopeMode: 'all',
          primaryLocationCode: 'dev-main',
        },
      });

      await tx.staffCredential.create({
        data: {
          staffId: owner.id,
          passwordHash,
          algorithm: 'argon2id',
        },
      });

      await tx.staffRoleAssignment.create({
        data: {
          staffId: owner.id,
          roleId: 'role-owner',
          isPrimary: true,
        },
      });

      await tx.securityAuditEvent.create({
        data: {
          reference: `AUD-BOOT-${Date.now().toString(36).toUpperCase()}`,
          eventType: 'staff.owner.bootstrapped',
          category: 'security',
          actorType: 'system',
          actorStaffId: owner.id,
          actorLabel: 'CLI Operator Bootstrap',
          targetType: 'staff',
          targetId: owner.id,
          targetLabel: normalizedEmail,
          description:
            'Bootstrapped initial Store Owner account (MFA enrollment required on first login).',
          outcome: 'success',
        },
      });

      return owner;
    });

    console.log(
      `✓ Bootstrapped Store Owner "${created.firstName} ${created.lastName}" <${created.email}> (id=${created.id}).\n` +
        `  MFA enrollment is mandatory on first sign-in at /admin/login.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error('Owner bootstrap failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
