import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { OffsetPaginationQueryDto } from '../../common/dto/pagination.dto.js';
import {
  CurrentStaff,
  RequireAnyPermission,
  RequirePermissions,
} from '../permissions/auth.decorators.js';
import type { ResolvedAuthenticatedStaff } from '../sessions/staff-session.service.js';
import {
  AdjustmentDto,
  CompleteCountDto,
  ConfigureInventoryVariantsDto,
  CountProgressDto,
  CreateLocationDto,
  InventoryQueryDto,
  InventoryPolicyDto,
  ReceiptDto,
  StartCountDto,
  TransferDto,
  UpdateLocationDto,
} from './inventory.dto.js';
import { InventoryService } from './inventory.service.js';

const Idempotent = () => ApiHeader({ name: 'Idempotency-Key', required: true });

function operation({ staff }: ResolvedAuthenticatedStaff, key?: string, requestId?: string) {
  if (!key || !/^[a-zA-Z0-9_.:-]{1,128}$/.test(key))
    throw new BadRequestException('A valid Idempotency-Key header is required.');
  return { actor: staff, key, requestId };
}

@ApiTags('Administrative inventory')
@Controller('admin/inventory')
export class InventoryController {
  constructor(@Inject(InventoryService) private readonly inventory: InventoryService) {}

  @Get()
  @RequirePermissions('inventory.read')
  balances(
    @CurrentStaff() { staff }: ResolvedAuthenticatedStaff,
    @Query() query: InventoryQueryDto,
  ) {
    return this.inventory.listBalances(staff, query);
  }

  @Get('low-stock')
  @RequirePermissions('inventory.read')
  lowStock(
    @CurrentStaff() { staff }: ResolvedAuthenticatedStaff,
    @Query() query: InventoryQueryDto,
  ) {
    return this.inventory.listBalances(staff, { ...query, low: true });
  }

  @Get('movements')
  @RequirePermissions('inventory.read')
  movements(
    @CurrentStaff() { staff }: ResolvedAuthenticatedStaff,
    @Query() query: InventoryQueryDto,
  ) {
    return this.inventory.movements(staff, query);
  }

  @Get('locations')
  @RequirePermissions('inventory.read')
  locations(@CurrentStaff() { staff }: ResolvedAuthenticatedStaff) {
    return this.inventory.listLocations(staff);
  }

  @Post('locations')
  @RequirePermissions('inventory.approve_adjustment')
  createLocation(
    @CurrentStaff() { staff }: ResolvedAuthenticatedStaff,
    @Body() input: CreateLocationDto,
  ) {
    return this.inventory.createLocation(staff, input);
  }

  @Patch('locations/:id')
  @RequirePermissions('inventory.approve_adjustment')
  editLocation(
    @CurrentStaff() { staff }: ResolvedAuthenticatedStaff,
    @Param('id') id: string,
    @Body() input: UpdateLocationDto,
  ) {
    return this.inventory.updateLocation(staff, id, input);
  }

  @Get('policy')
  @RequirePermissions('inventory.read')
  policy() {
    return this.inventory.readPolicy();
  }

  @Patch('policy')
  @RequirePermissions('settings.manage')
  updatePolicy(
    @CurrentStaff() { staff }: ResolvedAuthenticatedStaff,
    @Body() input: InventoryPolicyDto,
  ) {
    return this.inventory.updatePolicy(staff, input);
  }

  @Patch('variants/config')
  @RequirePermissions('inventory.adjust')
  configureVariants(
    @CurrentStaff() { staff }: ResolvedAuthenticatedStaff,
    @Body() input: ConfigureInventoryVariantsDto,
  ) {
    return this.inventory.configureVariants(staff, input);
  }

  @Get('adjustments')
  @RequirePermissions('inventory.read')
  adjustments(
    @CurrentStaff() { staff }: ResolvedAuthenticatedStaff,
    @Query() query: OffsetPaginationQueryDto,
  ) {
    return this.inventory.adjustments(staff, query.page, query.limit);
  }

  @Post('adjustments')
  @RequireAnyPermission('inventory.adjust', 'inventory.receive')
  @Idempotent()
  adjust(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Headers('idempotency-key') key: string,
    @Headers('x-request-id') requestId: string,
    @Body() input: AdjustmentDto,
  ) {
    return this.inventory.adjust(operation(auth, key, requestId), input, auth.staff.permissionsSet);
  }

  @Get('transfers')
  @RequirePermissions('inventory.read')
  transfers(
    @CurrentStaff() { staff }: ResolvedAuthenticatedStaff,
    @Query() query: OffsetPaginationQueryDto,
  ) {
    return this.inventory.listTransfers(staff, query.page, query.limit);
  }

  @Post('transfers')
  @RequirePermissions('inventory.transfer')
  @Idempotent()
  createTransfer(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Headers('idempotency-key') key: string,
    @Headers('x-request-id') requestId: string,
    @Body() input: TransferDto,
  ) {
    return this.inventory.createTransfer(operation(auth, key, requestId), input);
  }

  @Post('transfers/:id/dispatch')
  @RequirePermissions('inventory.transfer')
  @Idempotent()
  dispatch(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Headers('idempotency-key') key: string,
    @Headers('x-request-id') requestId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.inventory.transfer(operation(auth, key, requestId), id, 'dispatch');
  }

  @Post('transfers/:id/receive')
  @RequirePermissions('inventory.transfer', 'inventory.receive')
  @Idempotent()
  receive(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Headers('idempotency-key') key: string,
    @Headers('x-request-id') requestId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: ReceiptDto,
  ) {
    return this.inventory.transfer(operation(auth, key, requestId), id, 'receive', input.items);
  }

  @Post('transfers/:id/cancel')
  @RequirePermissions('inventory.transfer')
  @Idempotent()
  cancel(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Headers('idempotency-key') key: string,
    @Headers('x-request-id') requestId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.inventory.transfer(operation(auth, key, requestId), id, 'cancel');
  }

  @Get('stock-counts')
  @RequirePermissions('inventory.read')
  counts(
    @CurrentStaff() { staff }: ResolvedAuthenticatedStaff,
    @Query() query: OffsetPaginationQueryDto,
  ) {
    return this.inventory.listCounts(staff, query.page, query.limit);
  }

  @Post('stock-counts')
  @RequirePermissions('inventory.count')
  @Idempotent()
  startCount(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Headers('idempotency-key') key: string,
    @Headers('x-request-id') requestId: string,
    @Body() input: StartCountDto,
  ) {
    return this.inventory.startCount(operation(auth, key, requestId), input);
  }

  @Patch('stock-counts/:id')
  @RequirePermissions('inventory.count')
  updateCount(
    @CurrentStaff() { staff }: ResolvedAuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CountProgressDto,
  ) {
    return this.inventory.updateCount(staff, id, input);
  }

  @Post('stock-counts/:id/complete')
  @RequirePermissions('inventory.count', 'inventory.approve_adjustment')
  @Idempotent()
  completeCount(
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Headers('idempotency-key') key: string,
    @Headers('x-request-id') requestId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CompleteCountDto,
  ) {
    return this.inventory.completeCount(operation(auth, key, requestId), id, input.items);
  }
}
