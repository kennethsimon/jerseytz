import { createHash, randomBytes } from 'node:crypto';
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Header,
  Headers,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Public } from '../../common/decorators/public.decorator.js';
import { SECURITY_CONFIG_KEY, type SecurityRuntimeConfig } from '../../config/security.config.js';
import {
  CurrentCustomer,
  CurrentStaff,
  CustomerAuthenticated,
  RequirePermissions,
} from '../permissions/auth.decorators.js';
import { CookieCsrfService } from '../sessions/cookie-csrf.service.js';
import {
  CustomerSessionService,
  type ActiveCustomerContext,
} from '../sessions/customer-session.service.js';
import type { ResolvedAuthenticatedStaff } from '../sessions/staff-session.service.js';
import {
  AddCartItemDto,
  UpdateCartItemDto,
  CheckoutQuoteDto,
  ConfirmCheckoutDto,
  CreateRateDto,
  DraftOrderDto,
  WishlistItemDto,
} from './commerce.dto.js';
import { CommerceService, type CartOwner } from './commerce.service.js';

const guestCookie = 'jtz_cart_owner';
const guestCsrf = 'jtz_cart_csrf';

@ApiTags('Storefront commerce')
@Controller()
export class CommerceController {
  constructor(
    @Inject(CommerceService) private readonly commerce: CommerceService,
    @Inject(CustomerSessionService) private readonly sessions: CustomerSessionService,
    @Inject(CookieCsrfService) private readonly cookies: CookieCsrfService,
    @Inject(ConfigService) private readonly config: ConfigService,
  ) {}

  private async owner(req: Request, res?: Response): Promise<CartOwner> {
    const customer = await this.sessions.validateRequestSession(req);
    let token = this.cookies.readCookie(req, guestCookie);
    if (!token && !customer && res) {
      token = randomBytes(32).toString('base64url');
      const stage = this.config.getOrThrow<SecurityRuntimeConfig>(SECURITY_CONFIG_KEY).stage;
      const options = {
        sameSite: 'lax' as const,
        secure: stage === 'production' || stage === 'staging',
        path: '/',
        maxAge: 30 * 86400000,
      };
      res.cookie(guestCookie, token, { ...options, httpOnly: true });
      res.cookie(guestCsrf, randomBytes(32).toString('base64url'), options);
    }
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      if (!req.headers.origin) throw new ForbiddenException('A same-origin request is required.');
      if (!customer) this.cookies.assertDoubleSubmitCsrfValid(req, guestCsrf);
    }
    return {
      customerId: customer?.customer.id,
      guestDigest: token ? createHash('sha256').update(token).digest('hex') : undefined,
    };
  }

  @Public()
  @Get('cart')
  @Header('Cache-Control', 'private, no-store')
  async cart(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.commerce.readCart(await this.owner(req, res));
  }

  @Public()
  @Post('cart/items')
  async add(@Req() req: Request, @Body() input: AddCartItemDto) {
    return this.commerce.addItem(await this.owner(req), input);
  }

  @Public()
  @Patch('cart/items/:id')
  async update(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateCartItemDto,
  ) {
    return this.commerce.updateItem(await this.owner(req), id, input.quantity, input.printing);
  }

  @Public()
  @Delete('cart/items/:id')
  async remove(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.commerce.updateItem(await this.owner(req), id);
  }

  @CustomerAuthenticated()
  @Get('account/wishlist')
  wishlist(@CurrentCustomer() principal: ActiveCustomerContext) {
    return this.commerce.wishlist(principal.customer.id);
  }

  @CustomerAuthenticated()
  @Post('account/wishlist/items')
  saveWish(@CurrentCustomer() principal: ActiveCustomerContext, @Body() input: WishlistItemDto) {
    return this.commerce.setWish(principal.customer.id, input.productId, true);
  }

  @CustomerAuthenticated()
  @Delete('account/wishlist/items/:id')
  removeWish(@CurrentCustomer() principal: ActiveCustomerContext, @Param('id') id: string) {
    return this.commerce.setWish(principal.customer.id, id, false);
  }

  @Public()
  @Get('delivery/options')
  delivery(@Query('region') region: string, @Query('district') district?: string) {
    return this.commerce.deliveryOptions(region, district ?? '');
  }

  @Public()
  @Post('checkout/sessions')
  async checkout(@Req() req: Request) {
    return this.commerce.createCheckout(await this.owner(req));
  }

  @Public()
  @Post('checkout/sessions/:id/quote')
  async quote(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CheckoutQuoteDto,
  ) {
    return this.commerce.quote(await this.owner(req), id, input);
  }

  @Public()
  @Post('checkout/sessions/:id/confirm')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async confirm(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') key: string,
    @Body() input: ConfirmCheckoutDto,
  ) {
    const security = this.config.getOrThrow<SecurityRuntimeConfig>(SECURITY_CONFIG_KEY);
    if (
      (security.stage === 'production' || security.stage === 'staging') &&
      this.config.get('COMMERCE_ENABLE_PENDING_ORDERS') !== 'true'
    ) {
      throw new ForbiddenException('Online order placement is currently unavailable.');
    }
    return this.commerce.confirm(await this.owner(req), id, key, input);
  }

  @Public()
  @Get('orders/confirmation/:id')
  @Header('Cache-Control', 'private, no-store')
  async confirmation(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.commerce.ownedOrder(await this.owner(req), id);
  }

  @Public()
  @Get('orders/tracking')
  @Header('Cache-Control', 'private, no-store')
  async tracking(@Req() req: Request, @Query('reference') reference: string) {
    if (typeof reference !== 'string' || !/^JTZ-[0-9A-F]{20}$/i.test(reference))
      throw new NotFoundException('Order not found.');
    const owner = await this.owner(req);
    if (!owner.customerId && !owner.guestDigest) throw new NotFoundException('Order not found.');
    return this.commerce.ownedOrder(owner, reference.toUpperCase());
  }

  @CustomerAuthenticated()
  @Get('account/orders')
  orders(@CurrentCustomer() principal: ActiveCustomerContext) {
    return this.commerce.customerOrders(principal.customer.id);
  }

  @CustomerAuthenticated()
  @Get('account/orders/:id')
  order(@CurrentCustomer() principal: ActiveCustomerContext, @Param('id') id: string) {
    return this.commerce.ownedOrder({ customerId: principal.customer.id }, id);
  }

  @CustomerAuthenticated()
  @Post('account/orders/:id/cancel')
  cancel(
    @CurrentCustomer() principal: ActiveCustomerContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.commerce.cancel(id, { customerId: principal.customer.id });
  }
}

@ApiTags('Administrative commerce')
@Controller('admin')
export class AdminCommerceController {
  constructor(@Inject(CommerceService) private readonly commerce: CommerceService) {}

  @RequirePermissions('orders.read')
  @Get('orders')
  orders(@CurrentStaff() principal: ResolvedAuthenticatedStaff) {
    return this.commerce.adminOrders(principal.staff);
  }

  @RequirePermissions('orders.read')
  @Get('orders/drafts')
  drafts(@CurrentStaff() auth: ResolvedAuthenticatedStaff) {
    return this.commerce.listDrafts(auth.staff.id);
  }

  @RequirePermissions('orders.create')
  @Get('orders/drafts/options')
  draftOptions(@CurrentStaff() auth: ResolvedAuthenticatedStaff) {
    return this.commerce.adminDraftOptions(auth.staff);
  }

  @RequirePermissions('orders.create')
  @Post(['orders', 'orders/drafts'])
  createDraft(@CurrentStaff() auth: ResolvedAuthenticatedStaff, @Body() input: DraftOrderDto) {
    return this.commerce.saveDraft(auth.staff.id, input);
  }

  @RequirePermissions('orders.update')
  @Patch('orders/drafts/:id')
  editDraft(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: DraftOrderDto,
  ) {
    return this.commerce.saveDraft(auth.staff.id, input, id);
  }

  @RequirePermissions('orders.update')
  @Delete('orders/drafts/:id')
  archiveDraft(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.commerce.archiveDraft(auth.staff.id, id);
  }

  @RequirePermissions('orders.create')
  @Post('orders/drafts/:id/convert')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  convertDraft(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') key: string,
  ) {
    return this.commerce.convertDraft(auth.staff, id, key);
  }

  @RequirePermissions('orders.read')
  @Get('orders/:id')
  async order(
    @CurrentStaff() principal: ResolvedAuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const [order] = await this.commerce.adminOrders(principal.staff, id);
    if (!order) throw new NotFoundException('Order not found.');
    return order;
  }

  @RequirePermissions('orders.cancel')
  @Post('orders/:id/cancel')
  cancel(
    @CurrentStaff() principal: ResolvedAuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.commerce.cancel(id, { staff: principal.staff });
  }

  @RequirePermissions('settings.manage')
  @Get('delivery/commerce-rates')
  rates() {
    return this.commerce.listRates();
  }

  @RequirePermissions('settings.manage')
  @Post('delivery/commerce-rates')
  rate(@Body() input: CreateRateDto) {
    return this.commerce.saveRate(input);
  }
}
