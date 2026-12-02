import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { RequestWithCorrelation } from '../../common/middleware/request-correlation.middleware.js';
import {
  CurrentStaff,
  RequireAnyPermission,
  RequirePermissions,
} from '../permissions/auth.decorators.js';
import type { ResolvedAuthenticatedStaff } from '../sessions/staff-session.service.js';
import { CreateRoleDto, DuplicateRoleDto, RoleResponseDto, UpdateRoleDto } from './roles.dto.js';
import { RolesService } from './roles.service.js';

@ApiTags('Admin Roles & Permissions')
@ApiCookieAuth('staffSessionCookie')
@Controller('admin/roles')
export class RolesController {
  constructor(@Inject(RolesService) private readonly roles: RolesService) {}

  @Get()
  @RequireAnyPermission('roles.read', 'staff.read')
  @ApiOperation({ summary: 'List system role templates and custom roles' })
  @ApiOkResponse({ type: [RoleResponseDto] })
  async listRoles(): Promise<RoleResponseDto[]> {
    return this.roles.listRoles();
  }

  @Post()
  @RequirePermissions('roles.manage')
  @ApiOperation({
    summary: 'Create a custom role with dependency-validated permissions and delegation checks',
  })
  @ApiOkResponse({ type: RoleResponseDto })
  async createRole(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Body() dto: CreateRoleDto,
    @Req() req: Request & RequestWithCorrelation,
  ): Promise<RoleResponseDto> {
    return this.roles.createCustomRole(ctx, dto, req);
  }

  @Post(':id/duplicate')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'Duplicate an existing role into a new custom role' })
  @ApiOkResponse({ type: RoleResponseDto })
  async duplicateRole(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Param('id') id: string,
    @Body() dto: DuplicateRoleDto,
    @Req() req: Request & RequestWithCorrelation,
  ): Promise<RoleResponseDto> {
    return this.roles.duplicateRole(ctx, id, dto.name, req);
  }

  @Get(':id')
  @RequirePermissions('roles.read')
  @ApiOperation({ summary: 'Get role details and permission matrix' })
  @ApiOkResponse({ type: RoleResponseDto })
  async getRole(@Param('id') id: string): Promise<RoleResponseDto> {
    return this.roles.getRoleById(id);
  }

  @Patch(':id')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'Update a role (blocks modifying Store Owner and enforces delegation)' })
  @ApiOkResponse({ type: RoleResponseDto })
  async updateRole(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Param('id') id: string,
    @Body() dto: UpdateRoleDto,
    @Req() req: Request & RequestWithCorrelation,
  ): Promise<RoleResponseDto> {
    return this.roles.updateRole(ctx, id, dto, req);
  }

  @Delete(':id')
  @RequirePermissions('roles.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an unused custom role' })
  async deleteRole(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Param('id') id: string,
    @Req() req: Request & RequestWithCorrelation,
  ): Promise<void> {
    await this.roles.deleteCustomRole(ctx, id, req);
  }
}
