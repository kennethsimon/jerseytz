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
  Req,
  Res,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { RequestWithCorrelation } from '../../common/middleware/request-correlation.middleware.js';
import { CurrentCustomer, CustomerAuthenticated } from '../permissions/auth.decorators.js';
import {
  type ActiveCustomerContext,
  CustomerSessionService,
} from '../sessions/customer-session.service.js';
import {
  CustomerAccountOverviewDto,
  CustomerAddressInputDto,
  CustomerAddressResponseDto,
  CustomerSessionListResponseDto,
  UpdateCustomerPreferencesDto,
  UpdateCustomerProfileDto,
  UpdateCustomerProfileResponseDto,
} from './customer-identity.dto.js';
import { CustomerIdentityService } from './customer-identity.service.js';

@ApiTags('Customer Account & Security')
@ApiCookieAuth('customerSessionCookie')
@CustomerAuthenticated()
@Controller('account')
export class CustomerIdentityController {
  constructor(
    @Inject(CustomerIdentityService) private readonly identity: CustomerIdentityService,
    @Inject(CustomerSessionService) private readonly sessions: CustomerSessionService,
  ) {}

  @Get('overview')
  @ApiOperation({
    summary: 'Retrieve authenticated customer profile, addresses, preferences, and active sessions',
  })
  @ApiOkResponse({ type: CustomerAccountOverviewDto })
  async getOverview(
    @CurrentCustomer() ctx: ActiveCustomerContext,
  ): Promise<CustomerAccountOverviewDto> {
    return this.identity.readOverview(ctx);
  }

  @Patch('profile')
  @ApiOperation({
    summary: 'Update customer personal profile (contact changes trigger step-up verification)',
  })
  @ApiOkResponse({ type: UpdateCustomerProfileResponseDto })
  async updateProfile(
    @CurrentCustomer() ctx: ActiveCustomerContext,
    @Body() dto: UpdateCustomerProfileDto,
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ): Promise<UpdateCustomerProfileResponseDto> {
    return this.identity.updateProfile(ctx, dto, req, res);
  }

  @Patch('preferences')
  @ApiOperation({ summary: 'Update customer marketing communication preferences' })
  @ApiOkResponse({ type: UpdateCustomerPreferencesDto })
  async updatePreferences(
    @CurrentCustomer() ctx: ActiveCustomerContext,
    @Body() dto: UpdateCustomerPreferencesDto,
    @Req() req: Request & RequestWithCorrelation,
  ): Promise<UpdateCustomerPreferencesDto> {
    return this.identity.updatePreferences(ctx, dto, req);
  }

  @Get('addresses')
  @ApiOperation({
    summary: 'List saved delivery addresses belonging to the authenticated customer',
  })
  @ApiOkResponse({ type: [CustomerAddressResponseDto] })
  async listAddresses(
    @CurrentCustomer() ctx: ActiveCustomerContext,
  ): Promise<CustomerAddressResponseDto[]> {
    return this.identity.listAddresses(ctx.customer.id);
  }

  @Post('addresses')
  @ApiOperation({ summary: 'Create a new saved delivery address for the authenticated customer' })
  @ApiOkResponse({ type: CustomerAddressResponseDto })
  async createAddress(
    @CurrentCustomer() ctx: ActiveCustomerContext,
    @Body() dto: CustomerAddressInputDto,
  ): Promise<CustomerAddressResponseDto> {
    return this.identity.createAddress(ctx, dto);
  }

  @Patch('addresses/:id')
  @ApiOperation({ summary: 'Update an owned delivery address' })
  @ApiOkResponse({ type: CustomerAddressResponseDto })
  async updateAddress(
    @CurrentCustomer() ctx: ActiveCustomerContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CustomerAddressInputDto,
  ): Promise<CustomerAddressResponseDto> {
    return this.identity.updateAddress(ctx, id, dto);
  }

  @Delete('addresses/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an owned delivery address' })
  async deleteAddress(
    @CurrentCustomer() ctx: ActiveCustomerContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    await this.identity.deleteAddress(ctx, id);
  }

  @Post('addresses/:id/default')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Set an owned delivery address as the default address' })
  async setDefaultAddress(
    @CurrentCustomer() ctx: ActiveCustomerContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    await this.identity.setDefaultAddress(ctx, id);
  }

  @Get('security/sessions')
  @ApiOperation({ summary: 'List active sessions belonging to the authenticated customer' })
  @ApiOkResponse({ type: CustomerSessionListResponseDto })
  async listSessions(
    @CurrentCustomer() ctx: ActiveCustomerContext,
  ): Promise<CustomerSessionListResponseDto> {
    const sessions = await this.sessions.listActiveSessions(ctx.customer.id, ctx.session.id);
    return { sessions };
  }

  @Delete('security/sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke a specific customer session owned by the caller' })
  async revokeSession(
    @CurrentCustomer() ctx: ActiveCustomerContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request & RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.identity.revokeOwnSession(ctx, id, req, res);
  }
}
