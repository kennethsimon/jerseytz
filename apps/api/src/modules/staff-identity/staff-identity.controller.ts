import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ApplicationException } from '../../common/exceptions/application.exception.js';
import type { RequestWithCorrelation } from '../../common/middleware/request-correlation.middleware.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import {
  CurrentStaff,
  RequireAnyPermission,
  RequireLocationScope,
  RequirePermissions,
  StaffAuthenticatedOnly,
} from '../permissions/auth.decorators.js';
import { CookieCsrfService } from '../sessions/cookie-csrf.service.js';
import {
  type ResolvedAuthenticatedStaff,
  StaffSessionService,
} from '../sessions/staff-session.service.js';
import { StaffMfaService } from '../staff-auth/staff-mfa.service.js';
import {
  AssignStaffRolesDto,
  CreateStaffInvitationDto,
  RegenerateRecoveryCodesDto,
  ResetStaffMfaDto,
  RevokeStaffInvitationDto,
  StaffListQueryDto,
  StaffStatusActionDto,
  UpdateOwnStaffProfileDto,
  UpdateSecurityPolicyDto,
  UpdateStaffMemberDto,
} from './staff-identity.dto.js';
import { StaffIdentityService } from './staff-identity.service.js';

@ApiTags('Admin Staff, Invitations & Security')
@ApiCookieAuth('staffSessionCookie')
@Controller('admin')
export class StaffIdentityController {
  constructor(
    @Inject(StaffIdentityService) private readonly staffService: StaffIdentityService,
    @Inject(StaffMfaService) private readonly mfaService: StaffMfaService,
    @Inject(StaffSessionService) private readonly sessions: StaffSessionService,
    @Inject(CookieCsrfService) private readonly cookies: CookieCsrfService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  // ===========================================================================
  // Staff Invitations (/api/v1/admin/staff/invitations*)
  // ===========================================================================
  @Get('staff/invitations')
  @RequirePermissions('staff.read')
  @ApiOperation({ summary: 'List all pending, accepted, expired, and revoked staff invitations' })
  async listInvitations() {
    return this.staffService.listInvitations();
  }

  @Post('staff/invitations')
  @RequirePermissions('staff.invite')
  @ApiOperation({
    summary: 'Create a single-use role-scoped staff invitation with delegation checks',
  })
  async createInvitation(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Body() dto: CreateStaffInvitationDto,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.staffService.createInvitation(ctx, dto, req);
  }

  @Post('staff/invitations/:id/resend')
  @RequirePermissions('staff.invite')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Rotate token and extend expiration on a pending/expired staff invitation',
  })
  async resendInvitation(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.staffService.resendInvitation(ctx, id, req);
  }

  @Post('staff/invitations/:id/revoke')
  @RequirePermissions('staff.invite')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke a pending staff invitation' })
  async revokeInvitation(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RevokeStaffInvitationDto,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.staffService.revokeInvitation(ctx, id, dto.reason, req);
  }

  // ===========================================================================
  // Location-Scoped Authorization Policy Verification Endpoint
  // ===========================================================================
  @Get('staff/locations/:locationCode/access-check')
  @RequirePermissions('inventory.read')
  @RequireLocationScope('locationCode')
  @ApiOperation({
    summary: 'Verify location-scoped authorization policy for the authenticated staff member',
  })
  checkLocationScope(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Param('locationCode') locationCode: string,
  ) {
    return {
      authorized: true,
      locationCode,
      staffId: ctx.staff.id,
      locationScopeMode: ctx.staff.locationScopeMode,
    };
  }

  // ===========================================================================
  // Staff Directory, Status, Role Assignments & Sessions (/api/v1/admin/staff*)
  // ===========================================================================
  @Get('staff')
  @RequirePermissions('staff.read')
  @ApiOperation({ summary: 'Search, filter, and paginate administrative staff directory' })
  async listStaff(@Query() query: StaffListQueryDto) {
    return this.staffService.listStaff(query);
  }

  @Get('staff/:id')
  @RequirePermissions('staff.read')
  @ApiOperation({
    summary: 'Retrieve safe staff member detail, active sessions, and recent audit trail',
  })
  async getStaff(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.staffService.getStaffById(id);
  }

  @Patch('staff/:id')
  @RequirePermissions('staff.update')
  @ApiOperation({
    summary:
      'Update staff profile, role, and location scope (enforces hierarchy & last-owner lock)',
  })
  async updateStaff(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateStaffMemberDto,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.staffService.updateStaffMember(ctx, id, dto, req);
  }

  @Get('staff/:id/roles')
  @RequirePermissions('staff.read')
  @ApiOperation({ summary: 'Retrieve assigned roles and effective permissions for a staff member' })
  async getStaffRoles(@Param('id', new ParseUUIDPipe()) id: string) {
    const detail = await this.staffService.getStaffById(id);
    return {
      staffId: detail.staff.id,
      primaryRoleId: detail.staff.roleId,
      additionalRoleIds: detail.staff.additionalRoleIds,
      locationAccessMode: detail.staff.locationScopeMode,
      assignedLocationIds: detail.staff.assignedLocationIds,
      effectivePermissions: detail.staff.effectivePermissions,
    };
  }

  @Put('staff/:id/roles')
  @RequirePermissions('staff.update')
  @ApiOperation({ summary: 'Replace assigned roles and location scopes transactionally' })
  async assignStaffRoles(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AssignStaffRolesDto,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.staffService.assignStaffRoles(ctx, id, dto, req);
  }

  @Post('staff/:id/suspend')
  @RequirePermissions('staff.suspend')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Suspend staff account and revoke all active sessions immediately' })
  async suspendStaff(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: StaffStatusActionDto,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.staffService.changeStaffStatus(ctx, id, 'suspended', dto.reason, req);
  }

  @Post('staff/:id/reactivate')
  @RequirePermissions('staff.suspend')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reactivate a suspended or disabled staff account' })
  async reactivateStaff(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: StaffStatusActionDto,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.staffService.changeStaffStatus(ctx, id, 'active', dto.reason, req);
  }

  @Post('staff/:id/disable')
  @RequirePermissions('staff.suspend')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Disable (archive) staff account while preserving historical audit attribution',
  })
  async disableStaff(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: StaffStatusActionDto,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.staffService.changeStaffStatus(ctx, id, 'disabled', dto.reason, req);
  }

  @Get('staff/:id/sessions')
  @RequirePermissions('staff.read')
  @ApiOperation({ summary: 'List active sessions for a staff member' })
  async listStaffSessions(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const sessions = await this.sessions.listStaffSessions(id, ctx.session.id);
    return { sessions };
  }

  @Delete('staff/:id/sessions/:sessionId')
  @RequirePermissions('staff.update')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke a specific staff session' })
  async revokeStaffSession(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.staffService.revokeStaffSession(ctx, id, sessionId, req, res);
  }

  @Post('staff/:id/sessions/revoke-all')
  @RequirePermissions('staff.update')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke all active sessions for a staff member' })
  async revokeAllStaffSessions(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.staffService.revokeAllTargetSessions(ctx, id, req, res);
  }

  // ===========================================================================
  // MFA Recovery Code Regeneration, MFA Reset & Store Security Policy
  // ===========================================================================
  @Post('security/mfa/recovery-codes/regenerate')
  @StaffAuthenticatedOnly()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Invalidate existing recovery codes and generate 10 fresh single-use codes',
  })
  async regenerateOwnRecoveryCodes(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Body() dto: RegenerateRecoveryCodesDto,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.mfaService.regenerateRecoveryCodes(ctx, dto.currentPassword, req);
  }

  @Post('security/mfa/reset')
  @RequirePermissions('security.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Controlled administrative MFA reset requiring reauthentication and revoking target sessions',
  })
  async resetTargetStaffMfa(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Body() dto: ResetStaffMfaDto,
    @Req() req: Request & RequestWithCorrelation,
  ): Promise<void> {
    await this.staffService.resetStaffMfa(ctx, dto, req);
  }

  @Get('security/policy')
  @RequireAnyPermission('security.manage', 'settings.read')
  @ApiOperation({ summary: 'Read authoritative database-backed administrative security policy' })
  async getSecurityPolicy() {
    return this.sessions.readEffectiveSecurityPolicy();
  }

  @Patch('security/policy')
  @RequirePermissions('security.manage')
  @ApiOperation({ summary: 'Update authoritative database-backed administrative security policy' })
  async updateSecurityPolicy(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Body() dto: UpdateSecurityPolicyDto,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.staffService.updateSecurityPolicy(ctx, dto, req);
  }

  // ===========================================================================
  // Self-Service Personal Profile & Sessions (/api/v1/admin/me/*)
  // ===========================================================================
  @Patch('me/profile')
  @StaffAuthenticatedOnly()
  @ApiOperation({ summary: 'Update personal staff profile details and workspace preferences' })
  async updateOwnProfile(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Body() dto: UpdateOwnStaffProfileDto,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.staffService.updateOwnProfile(ctx, dto, req);
  }

  @Get('me/sessions')
  @StaffAuthenticatedOnly()
  @ApiOperation({ summary: 'List active sessions belonging to the authenticated staff member' })
  async listOwnSessions(@CurrentStaff() ctx: ResolvedAuthenticatedStaff) {
    const [sessions, remainingRecoveryCodes] = await Promise.all([
      this.sessions.listStaffSessions(ctx.staff.id, ctx.session.id),
      this.prisma.staffRecoveryCode.count({
        where: { staffId: ctx.staff.id, usedAt: null },
      }),
    ]);
    return {
      mfaEnrolled: ctx.staff.mfaEnrolled,
      remainingRecoveryCodes,
      sessions,
    };
  }

  @Delete('me/sessions/:sessionId')
  @StaffAuthenticatedOnly()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke one of the authenticated staff member’s own sessions' })
  async revokeOwnSession(
    @CurrentStaff() ctx: ResolvedAuthenticatedStaff,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const count = await this.sessions.revokeSessionById(
      sessionId,
      'staff_self_revoked',
      ctx.staff.id,
    );
    if (count === 0) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'SESSION_NOT_FOUND',
        message: 'Session not found.',
      });
    }
    if (sessionId === ctx.session.id) {
      this.cookies.clearStaffSessionCookies(res);
    }
  }
}
