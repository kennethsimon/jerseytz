import {
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  CurrentCustomer,
  CurrentStaff,
  CustomerAuthenticated,
  RequirePermissions,
} from '../permissions/auth.decorators.js';
import type { ActiveCustomerContext } from '../sessions/customer-session.service.js';
import type { ResolvedAuthenticatedStaff } from '../sessions/staff-session.service.js';
import { CommerceOperations } from './operations.service.js';

class NoteDto {
  @ApiProperty() @IsString() @Matches(/\S/) @MaxLength(500) notes!: string;
}

class ReturnDto extends NoteDto {
  @ApiProperty() @IsUUID() orderItemId!: string;
}

class PickDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(40)
  @IsUUID('4', { each: true })
  itemIds!: string[];
}

class ReturnInspectionDto extends NoteDto {
  @ApiProperty({ enum: ['sellable', 'damaged', 'quarantine', 'rework'] })
  @IsIn(['sellable', 'damaged', 'quarantine', 'rework'])
  disposition!: 'sellable' | 'damaged' | 'quarantine' | 'rework';
}

class FulfillmentDto {
  @ApiProperty() @IsUUID() orderId!: string;
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(40)
  @IsUUID('4', { each: true })
  itemIds!: string[];
}

class DispatchDto {
  @ApiPropertyOptional() @IsString() @IsOptional() @MaxLength(120) carrier?: string;
  @ApiPropertyOptional() @IsString() @IsOptional() @MaxLength(160) tracking?: string;
}

@ApiTags('Commerce operations')
@Controller()
export class CommerceOperationsController {
  constructor(@Inject(CommerceOperations) private readonly operations: CommerceOperations) {}

  @CustomerAuthenticated()
  @Get('account/returns')
  customerReturns(@CurrentCustomer() auth: ActiveCustomerContext) {
    return this.operations.customerReturns(auth.customer.id);
  }

  @CustomerAuthenticated()
  @Get('account/returns/:id')
  async customerReturn(
    @CurrentCustomer() auth: ActiveCustomerContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const [row] = await this.operations.customerReturns(auth.customer.id, id);
    if (!row) throw new NotFoundException('Return not found.');
    return row;
  }

  @CustomerAuthenticated()
  @Post('account/returns')
  requestReturn(@CurrentCustomer() auth: ActiveCustomerContext, @Body() input: ReturnDto) {
    return this.operations.requestReturn(auth.customer.id, input.orderItemId, input.notes);
  }

  @RequirePermissions('personalization.read')
  @Get('admin/personalization/jobs')
  jobs(@CurrentStaff() auth: ResolvedAuthenticatedStaff) {
    return this.operations.printingJobs(auth.staff);
  }

  @RequirePermissions('personalization.read')
  @Get('admin/personalization/jobs/:id')
  async job(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const [row] = await this.operations.printingJobs(auth.staff, id);
    if (!row) throw new NotFoundException('Printing job not found.');
    return row;
  }

  @RequirePermissions('personalization.assign')
  @Post('admin/personalization/jobs/:id/assign')
  assign(@CurrentStaff() auth: ResolvedAuthenticatedStaff, @Param('id', ParseUUIDPipe) id: string) {
    return this.operations.printingAction(auth.staff, id, 'assign');
  }

  @RequirePermissions('personalization.process')
  @Post('admin/personalization/jobs/:id/start')
  start(@CurrentStaff() auth: ResolvedAuthenticatedStaff, @Param('id', ParseUUIDPipe) id: string) {
    return this.operations.printingAction(auth.staff, id, 'start');
  }

  @RequirePermissions('personalization.process')
  @Post('admin/personalization/jobs/:id/submit-for-review')
  review(@CurrentStaff() auth: ResolvedAuthenticatedStaff, @Param('id', ParseUUIDPipe) id: string) {
    return this.operations.printingAction(auth.staff, id, 'review');
  }

  @RequirePermissions('personalization.quality_control')
  @Post('admin/personalization/jobs/:id/inspect')
  inspectPrint(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: NoteDto,
  ) {
    return this.operations.printingAction(auth.staff, id, 'pass', input.notes);
  }

  @RequirePermissions('personalization.quality_control')
  @Post('admin/personalization/jobs/:id/rework')
  rework(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: NoteDto,
  ) {
    return this.operations.printingAction(auth.staff, id, 'rework', input.notes);
  }

  @RequirePermissions('fulfillment.read')
  @Get(['admin/fulfillments', 'admin/shipments'])
  shipments(@CurrentStaff() auth: ResolvedAuthenticatedStaff) {
    return this.operations.shipments(auth.staff);
  }

  @RequirePermissions('fulfillment.read')
  @Get(['admin/fulfillments/:id', 'admin/shipments/:id'])
  async shipment(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const [row] = await this.operations.shipments(auth.staff, id);
    if (!row) throw new NotFoundException('Shipment not found.');
    return row;
  }

  @RequirePermissions('fulfillment.prepare')
  @Post('admin/fulfillments')
  create(@CurrentStaff() auth: ResolvedAuthenticatedStaff, @Body() input: FulfillmentDto) {
    return this.operations.createShipment(auth.staff, input.orderId, input.itemIds);
  }

  @RequirePermissions('fulfillment.prepare')
  @Post('admin/fulfillments/:id/pick')
  pick(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: PickDto,
  ) {
    return this.operations.pickShipment(auth.staff, id, input.itemIds);
  }

  @RequirePermissions('fulfillment.manage_exceptions')
  @Post('admin/shipments/:id/events')
  exception(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: NoteDto,
  ) {
    return this.operations.shipmentException(auth.staff, id, input.notes);
  }

  @RequirePermissions('fulfillment.prepare')
  @Post('admin/fulfillments/:id/pack')
  pack(@CurrentStaff() auth: ResolvedAuthenticatedStaff, @Param('id', ParseUUIDPipe) id: string) {
    return this.operations.shipmentAction(auth.staff, id, 'pack');
  }

  @RequirePermissions('fulfillment.dispatch')
  @Post('admin/fulfillments/:id/dispatch')
  dispatch(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: DispatchDto,
  ) {
    return this.operations.shipmentAction(
      auth.staff,
      id,
      'dispatch',
      input?.carrier,
      input?.tracking,
    );
  }

  @RequirePermissions('fulfillment.update_tracking')
  @Post('admin/shipments/:id/confirm-delivery')
  deliver(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.operations.shipmentAction(auth.staff, id, 'deliver');
  }

  @RequirePermissions('orders.read')
  @Get('admin/returns')
  returns(@CurrentStaff() auth: ResolvedAuthenticatedStaff) {
    return this.operations.returns(auth.staff);
  }

  @RequirePermissions('orders.read')
  @Get('admin/returns/:id')
  async returnDetail(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const [row] = await this.operations.returns(auth.staff, id);
    if (!row) throw new NotFoundException('Return not found.');
    return row;
  }

  @RequirePermissions('orders.update')
  @Post('admin/returns/:id/approve')
  approve(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.operations.returnAction(auth.staff, id, 'approve');
  }

  @RequirePermissions('orders.update')
  @Post('admin/returns/:id/reject')
  reject(@CurrentStaff() auth: ResolvedAuthenticatedStaff, @Param('id', ParseUUIDPipe) id: string) {
    return this.operations.returnAction(auth.staff, id, 'reject');
  }

  @RequirePermissions('orders.update', 'inventory.receive')
  @Post('admin/returns/:id/receive')
  receive(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.operations.returnAction(auth.staff, id, 'receive');
  }

  @RequirePermissions('orders.update')
  @Post('admin/returns/:id/inspect')
  inspectReturn(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: ReturnInspectionDto,
  ) {
    return this.operations.returnAction(auth.staff, id, 'inspect', input.notes, input.disposition);
  }

  @RequirePermissions('orders.update', 'inventory.receive')
  @Post('admin/returns/:id/restock')
  restock(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.operations.returnAction(auth.staff, id, 'restock');
  }

  @RequirePermissions('orders.update')
  @Post('admin/returns/:id/close')
  close(@CurrentStaff() auth: ResolvedAuthenticatedStaff, @Param('id', ParseUUIDPipe) id: string) {
    return this.operations.returnAction(auth.staff, id, 'close');
  }

  @RequirePermissions('refunds.request')
  @Post('admin/returns/:id/refund-review')
  refundReview(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.operations.returnAction(auth.staff, id, 'refundReview');
  }
}
