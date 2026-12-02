import { hash as argon2Hash } from '@node-rs/argon2';
import { PrismaClient } from '@prisma/client';
import { resolveRuntimeEnvironment } from '@jerseytz/config';
import { buildDefaultRoles, PERMISSION_IDS, PERMISSION_REGISTRY } from '@jerseytz/domain';

/**
 * Idempotent development & automated-test database seed.
 * Strictly blocked in staging and production (`resolveRuntimeEnvironment`).
 * Seeds:
 * 1. `system_metadata` baseline
 * 2. All 88 canonical permissions & 12 system role templates (never overwrites custom roles)
 * 3. Default `store_security_policies`
 * 4. Optional isolated local test identities ONLY when `JERSEYTZ_SEED_DEV_IDENTITIES=1`
 */
async function main() {
  const stage = resolveRuntimeEnvironment(process.env);
  if (stage === 'production' || stage === 'staging') {
    throw new Error(
      `Refusing to execute development seed script against stage="${stage}". Production reference data must be applied via controlled migrations and \`pnpm staff:bootstrap-owner\`.`,
    );
  }

  const prisma = new PrismaClient();
  try {
    await prisma.systemMetadata.upsert({
      where: { key: 'platform.foundation' },
      update: {
        value: {
          phase: '12.2',
          currency: 'TZS',
          timezone: 'Africa/Dar_es_Salaam',
          stage,
        },
        description: 'JerseyTZ backend foundation & IAM metadata record',
      },
      create: {
        key: 'platform.foundation',
        value: {
          phase: '12.2',
          currency: 'TZS',
          timezone: 'Africa/Dar_es_Salaam',
          stage,
        },
        description: 'JerseyTZ backend foundation & IAM metadata record',
      },
    });

    for (const id of PERMISSION_IDS) {
      const def = PERMISSION_REGISTRY[id];
      await prisma.permission.upsert({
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
      const existing = await prisma.role.findUnique({ where: { id: tpl.id } });
      if (!existing) {
        await prisma.role.create({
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

    await prisma.storeSecurityPolicy.upsert({
      where: { id: 'default' },
      update: {},
      create: {
        id: 'default',
        sessionDurationHours: 12,
        idleTimeoutMinutes: 60,
        passwordMinLength: 15,
        mfaPolicy: 'all-staff',
        maxLoginAttempts: 5,
        lockoutMinutes: 15,
        invitationExpiryHours: 72,
        requireReauthForSensitiveActions: true,
      },
    });

    if (process.env.JERSEYTZ_SEED_DEV_IDENTITIES === '1') {
      const devPassphrase =
        process.env.JERSEYTZ_DEV_SEED_PASSPHRASE || 'DevOnly-JerseyTZ-Test-Passphrase-2026!';
      const pwHash = await argon2Hash(devPassphrase, {
        algorithm: 2,
        memoryCost: 19_456,
        timeCost: 2,
        parallelism: 1,
        outputLen: 32,
      });

      const seedStaff = [
        {
          email: 'owner.dev@jerseytz.co.tz',
          firstName: 'Neema',
          lastName: 'Mwakasege',
          jobTitle: 'Founder & Store Owner',
          department: 'Management',
          roleId: 'role-owner',
          isOwner: true,
          locationScopeMode: 'all' as const,
          locations: ['dev-main'],
        },
        {
          email: 'support.dev@jerseytz.co.tz',
          firstName: 'Baraka',
          lastName: 'Kimaro',
          jobTitle: 'Customer Support Lead',
          department: 'Customer Support',
          roleId: 'role-customer-support',
          isOwner: false,
          locationScopeMode: 'all' as const,
          locations: ['dev-main'],
        },
        {
          email: 'warehouse.dev@jerseytz.co.tz',
          firstName: 'Juma',
          lastName: 'Mushi',
          jobTitle: 'Warehouse Supervisor',
          department: 'Warehouse & Inventory',
          roleId: 'role-inventory-manager',
          isOwner: false,
          locationScopeMode: 'selected' as const,
          locations: ['dev-main'],
        },
      ];

      for (const item of seedStaff) {
        const staff = await prisma.staffMemberRecord.upsert({
          where: { normalizedEmail: item.email },
          update: {
            firstName: item.firstName,
            lastName: item.lastName,
            status: 'active',
            isOwner: item.isOwner,
          },
          create: {
            firstName: item.firstName,
            lastName: item.lastName,
            email: item.email,
            normalizedEmail: item.email,
            jobTitle: item.jobTitle,
            department: item.department,
            status: 'active',
            isOwner: item.isOwner,
            mfaEnrolled: false,
            locationScopeMode: item.locationScopeMode,
            primaryLocationCode: 'dev-main',
          },
        });

        await prisma.staffCredential.upsert({
          where: { staffId: staff.id },
          update: { passwordHash: pwHash },
          create: { staffId: staff.id, passwordHash: pwHash, algorithm: 'argon2id' },
        });

        await prisma.staffRoleAssignment.upsert({
          where: { staffId_roleId: { staffId: staff.id, roleId: item.roleId } },
          update: { isPrimary: true },
          create: { staffId: staff.id, roleId: item.roleId, isPrimary: true },
        });

        for (const loc of item.locations) {
          await prisma.staffLocationScope.upsert({
            where: { staffId_locationCode: { staffId: staff.id, locationCode: loc } },
            update: { isPrimary: loc === 'dev-main' },
            create: { staffId: staff.id, locationCode: loc, isPrimary: loc === 'dev-main' },
          });
        }
      }

      console.log('✓ Seeded isolated local dev/test staff identities.');
    }

    console.log(
      `✓ Seeded system_metadata, ${PERMISSION_IDS.length} permissions, and 12 system roles for stage="${stage}".`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error('Database seed failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
