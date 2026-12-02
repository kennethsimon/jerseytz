import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import { buildDefaultRoles, PERMISSION_IDS, PERMISSION_REGISTRY } from '@jerseytz/domain';
import { APP_CONFIG_KEY, type AppRuntimeConfig } from '../../config/app.config.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

@Injectable()
export class PermissionsSyncService implements OnApplicationBootstrap {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ConfigService) private readonly configService: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const appConfig = this.configService.get<AppRuntimeConfig>(APP_CONFIG_KEY);
    const isDryRun =
      process.env.JERSEYTZ_SKIP_INFRA_CONNECT === '1' ||
      Boolean(
        (globalThis as { __JERSEYTZ_OPENAPI_DRY_RUN__?: boolean }).__JERSEYTZ_OPENAPI_DRY_RUN__,
      );
    if (isDryRun || !appConfig) return;

    // Synchronize canonical permissions and missing default role templates idempotently
    // whenever PostgreSQL migrations have already been applied.
    try {
      await this.syncCanonicalPermissionsAndRoles();
    } catch {
      // Do not crash readiness-independent boot if database migrations have not yet run
    }
  }

  /**
   * Idempotently synchronizes all 88 canonical permissions, the 12 default role templates,
   * and the baseline security policy row:
   * - Updates metadata on `Permission` records.
   * - Ensures `role-owner` (`system_owner`) always retains every canonical permission.
   * - Inserts missing `default_template` roles without overwriting administrator-customized
   *   template permissions or `custom` roles!
   */
  async syncCanonicalPermissionsAndRoles(tx?: Prisma.TransactionClient): Promise<{
    permissionCount: number;
    systemRoleCount: number;
  }> {
    const run = async (db: Prisma.TransactionClient) => {
      for (const id of PERMISSION_IDS) {
        const def = PERMISSION_REGISTRY[id];
        await db.permission.upsert({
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

      const templates = buildDefaultRoles(new Date().toISOString());
      for (const tpl of templates) {
        const kind = tpl.type === 'system-owner' ? 'system_owner' : 'default_template';
        const locScope = tpl.locationScope === 'all' ? 'all' : 'selected';
        const existing = await db.role.findUnique({ where: { id: tpl.id } });

        if (!existing) {
          await db.role.create({
            data: {
              id: tpl.id,
              slug: tpl.slug,
              name: tpl.name,
              description: tpl.description,
              kind,
              isProtected: tpl.protected,
              isArchived: false,
              defaultLocationScope: locScope,
              permissions: {
                create: tpl.permissions.map(permissionId => ({ permissionId })),
              },
            },
          });
        } else if (kind === 'system_owner') {
          // Store Owner role is permanently protected and guaranteed every canonical permission
          await db.role.update({
            where: { id: tpl.id },
            data: {
              kind: 'system_owner',
              isProtected: true,
              isArchived: false,
              defaultLocationScope: 'all',
            },
          });
          for (const permissionId of PERMISSION_IDS) {
            await db.rolePermission.upsert({
              where: { roleId_permissionId: { roleId: tpl.id, permissionId } },
              update: {},
              create: { roleId: tpl.id, permissionId },
            });
          }
        }
      }

      await db.storeSecurityPolicy.upsert({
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

      return {
        permissionCount: PERMISSION_IDS.length,
        systemRoleCount: templates.length,
      };
    };

    return tx ? run(tx) : this.prisma.executeTransaction(run);
  }
}
