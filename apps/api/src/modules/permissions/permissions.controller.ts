import { Controller, Get, Inject } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { permissionModules } from '@jerseytz/domain';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { RequireAnyPermission } from './auth.decorators.js';

export class PermissionItemDto {
  @ApiProperty({ example: 'products.read' })
  id!: string;

  @ApiProperty({ example: 'catalogue' })
  module!: string;

  @ApiProperty({ example: 'View products' })
  label!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty({ example: 'view' })
  action!: string;

  @ApiProperty({ type: [String] })
  dependsOn!: string[];

  @ApiProperty()
  sensitive!: boolean;

  @ApiProperty({ nullable: true, required: false })
  sensitiveConsequence!: string | null;
}

export class PermissionModuleGroupDto {
  @ApiProperty({ example: 'catalogue' })
  id!: string;

  @ApiProperty({ example: 'Catalogue' })
  label!: string;
}

export class PermissionRegistryResponseDto {
  @ApiProperty({ type: [PermissionModuleGroupDto] })
  modules!: PermissionModuleGroupDto[];

  @ApiProperty({ type: [PermissionItemDto] })
  permissions!: PermissionItemDto[];

  @ApiProperty({ example: 88 })
  total!: number;
}

@ApiTags('Admin Roles & Permissions')
@ApiCookieAuth('staffSessionCookie')
@Controller('admin/permissions')
export class PermissionsController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get()
  @RequireAnyPermission('roles.read', 'staff.read')
  @ApiOperation({
    summary: 'Retrieve canonical granular permission registry and dependency matrix',
  })
  @ApiOkResponse({ type: PermissionRegistryResponseDto })
  async listPermissions(): Promise<PermissionRegistryResponseDto> {
    const rows = await this.prisma.permission.findMany({
      orderBy: [{ module: 'asc' }, { id: 'asc' }],
    });

    return {
      modules: permissionModules.map(([id, label]) => ({ id, label })),
      permissions: rows.map(r => ({
        id: r.id,
        module: r.module,
        label: r.label,
        description: r.description,
        action: r.action,
        dependsOn: r.dependsOn,
        sensitive: r.sensitive,
        sensitiveConsequence: r.sensitiveConsequence,
      })),
      total: rows.length,
    };
  }
}
