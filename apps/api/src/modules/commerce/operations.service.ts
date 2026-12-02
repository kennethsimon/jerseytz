import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import type { ResolvedAuthenticatedStaff } from '../sessions/staff-session.service.js';
import { CommerceService } from './commerce.service.js';

type Staff = ResolvedAuthenticatedStaff['staff'];

@Injectable()
export class CommerceOperations {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(InventoryService) private readonly inventory: InventoryService,
    @Inject(CommerceService) private readonly commerce: CommerceService,
  ) {}

  // Phase 12.5 invokes this only after provider verification. It has no HTTP entry point.
  recordVerifiedPayment(input: {
    orderId: string;
    providerReference: string;
    amountTzs: number;
    currency: 'TZS';
  }) {
    return this.commerce.transact(async tx => {
      const order = await tx.commerceOrder.findUnique({
        where: { id: input.orderId },
        include: { items: true },
      });
      if (!order) throw new NotFoundException('Order not found.');
      if (
        order.totalTzs !== input.amountTzs ||
        order.currency !== input.currency ||
        !input.providerReference.trim() ||
        input.providerReference.length > 160
      )
        throw new ConflictException('Verified payment does not match the order.');
      if (order.status === 'confirmed' && order.paymentReference === input.providerReference)
        return { id: order.id, outcome: 'confirmed' as const };
      if (
        order.status !== 'pending_payment' ||
        order.paymentState !== 'unpaid' ||
        order.expiresAt <= new Date()
      ) {
        const existing = await tx.commerceOutboxEvent.findFirst({
          where: {
            aggregateId: order.id,
            kind: 'PaymentReconciliationRequired',
            payload: { path: ['providerReference'], equals: input.providerReference },
          },
        });
        if (!existing)
          await tx.commerceOutboxEvent.create({
            data: {
              aggregateId: order.id,
              kind: 'PaymentReconciliationRequired',
              payload: { orderId: order.id, providerReference: input.providerReference },
            },
          });
        return { id: order.id, outcome: 'reconciliation_required' as const };
      }
      await this.inventory.preserveOrderReservations(
        tx,
        order.items.map(item => item.reservationId),
      );
      await tx.commerceOrder.update({
        where: { id: order.id },
        data: {
          status: 'confirmed',
          paymentState: 'paid',
          paymentReference: input.providerReference,
        },
      });
      await this.commerce.event(tx, order.id, 'OrderConfirmed');
      const jobs = order.items.filter(item => item.printing !== null);
      if (jobs.length) {
        await tx.jerseyPrintingJob.createMany({
          data: jobs.map(item => ({ orderItemId: item.id })),
        });
        await this.commerce.event(tx, order.id, 'PersonalizationJobCreated');
      }
      return { id: order.id, outcome: 'confirmed' as const };
    });
  }

  printingJobs(staff: Staff, id?: string) {
    return this.db.jerseyPrintingJob.findMany({
      where: { id, orderItem: { order: this.commerce.scope(staff) } },
      include: {
        orderItem: {
          select: { title: true, sku: true, quantity: true, printing: true, orderId: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
  }

  printingAction(
    staff: Staff,
    id: string,
    command: 'assign' | 'start' | 'review' | 'pass' | 'rework',
    notes?: string,
  ) {
    return this.commerce.transact(async tx => {
      const row = await tx.jerseyPrintingJob.findFirst({
        where: { id, orderItem: { order: this.commerce.scope(staff) } },
        include: { orderItem: true },
      });
      if (!row) throw new NotFoundException('Printing job not found.');
      const transitions = {
        start: { from: ['queued', 'rework'], to: 'in_production' },
        review: { from: ['in_production'], to: 'inspection' },
        pass: { from: ['inspection'], to: 'passed' },
        rework: { from: ['inspection'], to: 'rework' },
      } as const;
      if (command === 'assign') {
        if (row.status === 'passed') throw new ConflictException('This printing job is complete.');
        return tx.jerseyPrintingJob.update({ where: { id }, data: { assigneeId: staff.id } });
      }
      const transition = transitions[command];
      if (row.status === transition.to) return row;
      if (!(transition.from as readonly string[]).includes(row.status))
        throw new ConflictException('Printing job state has changed.');
      if ((command === 'pass' || command === 'rework') && !notes?.trim())
        throw new BadRequestException('Record an inspection result.');
      const result = await tx.jerseyPrintingJob.update({
        where: { id },
        data: { status: transition.to, ...(notes && { inspection: notes }) },
      });
      await this.commerce.event(
        tx,
        row.orderItem.orderId,
        command === 'pass' ? 'PersonalizationCompleted' : 'PersonalizationUpdated',
        staff.id,
      );
      return result;
    });
  }

  shipments(staff: Staff, id?: string) {
    return this.db.commerceShipment.findMany({
      where: { id, order: this.commerce.scope(staff) },
      include: {
        order: { select: { reference: true, deliveryMethod: true, destination: true } },
        items: { select: { id: true, title: true, sku: true, quantity: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: id ? 1 : 100,
    });
  }

  createShipment(staff: Staff, orderId: string, itemIds: string[]) {
    if (new Set(itemIds).size !== itemIds.length)
      throw new BadRequestException('Select each line once.');
    return this.commerce.transact(async tx => {
      const order = await tx.commerceOrder.findFirst({
        where: { id: orderId, ...this.commerce.scope(staff) },
        include: { items: { where: { id: { in: itemIds } }, include: { printingJob: true } } },
      });
      if (!order) throw new NotFoundException('Order not found.');
      if (order.status !== 'confirmed' || order.paymentState !== 'paid')
        throw new ConflictException('Fulfillment requires a confirmed paid order.');
      if (
        !order.items.length ||
        order.items.length !== itemIds.length ||
        order.items.some(
          item => item.shipmentId || (item.printing && item.printingJob?.status !== 'passed'),
        )
      )
        throw new ConflictException(
          'One or more lines are assigned or still require print inspection.',
        );
      const shipment = await tx.commerceShipment.create({ data: { orderId } });
      await tx.commerceOrderItem.updateMany({
        where: { id: { in: itemIds } },
        data: { shipmentId: shipment.id },
      });
      await this.commerce.event(tx, orderId, 'FulfillmentCreated', staff.id);
      return shipment;
    });
  }

  pickShipment(staff: Staff, id: string, itemIds: string[]) {
    return this.commerce.transact(async tx => {
      const shipment = await tx.commerceShipment.findFirst({
        where: {
          id,
          order: { ...this.commerce.scope(staff), status: 'confirmed', paymentState: 'paid' },
        },
        include: { items: { select: { id: true } } },
      });
      if (!shipment) throw new NotFoundException('Shipment not found.');
      if (shipment.pickedAt) return shipment;
      const picked = new Set(itemIds);
      if (
        shipment.status !== 'picking' ||
        picked.size !== shipment.items.length ||
        shipment.items.some(item => !picked.has(item.id))
      )
        throw new ConflictException('Confirm every assigned line before packing.');
      const updated = await tx.commerceShipment.update({
        where: { id },
        data: { pickedAt: new Date() },
      });
      await this.commerce.event(tx, shipment.orderId, 'FulfillmentPicked', staff.id);
      return updated;
    });
  }

  shipmentException(staff: Staff, id: string, notes: string) {
    return this.commerce.transact(async tx => {
      const shipment = await tx.commerceShipment.findFirst({
        where: { id, order: this.commerce.scope(staff) },
      });
      if (!shipment) throw new NotFoundException('Shipment not found.');
      if (shipment.status !== 'dispatched')
        throw new ConflictException('Delivery exception requires a dispatched shipment.');
      if (shipment.exceptionNote === notes.trim()) return shipment;
      const updated = await tx.commerceShipment.update({
        where: { id },
        data: { exceptionNote: notes.trim() },
      });
      await this.commerce.event(tx, shipment.orderId, 'ShipmentException', staff.id);
      return updated;
    });
  }

  shipmentAction(
    staff: Staff,
    id: string,
    command: 'pack' | 'dispatch' | 'deliver',
    carrier?: string,
    tracking?: string,
  ) {
    return this.commerce.transact(async tx => {
      const row = await tx.commerceShipment.findFirst({
        where: { id, order: this.commerce.scope(staff) },
        include: { items: { orderBy: { variantId: 'asc' } }, order: true },
      });
      if (!row) throw new NotFoundException('Shipment not found.');
      const status = { pack: 'packed', dispatch: 'dispatched', deliver: 'delivered' } as const;
      const expected = { pack: 'picking', dispatch: 'packed', deliver: 'dispatched' } as const;
      if (row.status === status[command]) return row;
      if (
        row.status !== expected[command] ||
        row.order.status !== 'confirmed' ||
        row.order.paymentState !== 'paid'
      )
        throw new ConflictException('Shipment state has changed.');
      if (command === 'pack' && !row.pickedAt)
        throw new ConflictException('Verify picked lines before packing.');
      if (command === 'dispatch') {
        const pickup = row.order.destination as { pickupId?: string };
        if (!pickup.pickupId && (!carrier?.trim() || !tracking?.trim()))
          throw new BadRequestException('Enter the carrier and actual tracking reference.');
        for (const item of row.items)
          await this.inventory.resolveReservation(
            { key: 'dispatch:' + id, actor: staff },
            item.reservationId,
            'consumed',
            tx,
          );
      }
      const shipment = await tx.commerceShipment.update({
        where: { id },
        data: {
          status: status[command],
          ...(command === 'dispatch' && { carrier: carrier?.trim(), tracking: tracking?.trim() }),
          ...(command === 'deliver' && { deliveredAt: new Date() }),
        },
      });
      await this.commerce.event(
        tx,
        row.orderId,
        { pack: 'FulfillmentPacked', dispatch: 'ShipmentDispatched', deliver: 'ShipmentDelivered' }[
          command
        ],
        staff.id,
      );
      return shipment;
    });
  }

  customerReturns(customerId: string, id?: string) {
    return this.db.commerceReturn.findMany({
      where: { id, orderItem: { order: { customerId } } },
      select: {
        id: true,
        status: true,
        reason: true,
        createdAt: true,
        orderItem: { select: { title: true, quantity: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: id ? 1 : 100,
    });
  }

  requestReturn(customerId: string, orderItemId: string, reason: string) {
    return this.commerce.transact(async tx => {
      const item = await tx.commerceOrderItem.findFirst({
        where: { id: orderItemId, order: { customerId }, shipment: { status: 'delivered' } },
        include: { returnRecord: true, shipment: true },
      });
      if (!item) throw new NotFoundException('Delivered order item not found.');
      if (item.returnRecord) return { id: item.returnRecord.id, status: item.returnRecord.status };
      const windowDays = Number(process.env.COMMERCE_RETURN_WINDOW_DAYS || 0);
      if (
        !item.shipment?.deliveredAt ||
        (Number.isSafeInteger(windowDays) &&
          windowDays > 0 &&
          item.shipment.deliveredAt < new Date(Date.now() - windowDays * 86400000))
      )
        throw new ConflictException('This item is outside the return request window.');
      const row = await tx.commerceReturn.create({ data: { orderItemId, reason } });
      await this.commerce.event(tx, item.orderId, 'ReturnRequested');
      return { id: row.id, status: row.status };
    });
  }

  returns(staff: Staff, id?: string) {
    return this.db.commerceReturn.findMany({
      where: { id, orderItem: { order: this.commerce.scope(staff) } },
      include: {
        orderItem: { select: { title: true, quantity: true, orderId: true, printing: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  returnAction(
    staff: Staff,
    id: string,
    command: 'approve' | 'reject' | 'receive' | 'inspect' | 'restock' | 'close' | 'refundReview',
    notes?: string,
    disposition?: 'sellable' | 'damaged' | 'quarantine' | 'rework',
  ) {
    return this.commerce.transact(async tx => {
      const row = await tx.commerceReturn.findFirst({
        where: { id, orderItem: { order: this.commerce.scope(staff) } },
        include: { orderItem: { include: { order: true } } },
      });
      if (!row) throw new NotFoundException('Return not found.');
      const item = row.orderItem;
      if (command === 'refundReview') {
        if (row.refundReviewAt) return row;
        if (!['inspected', 'closed'].includes(row.status))
          throw new ConflictException('Inspect the received item first.');
        await this.commerce.event(tx, item.orderId, 'RefundReviewRequested', staff.id);
        return tx.commerceReturn.update({ where: { id }, data: { refundReviewAt: new Date() } });
      }
      const transitions = {
        approve: ['requested', 'approved'],
        reject: ['requested', 'rejected'],
        receive: ['approved', 'received'],
        inspect: ['received', 'inspected'],
        restock: ['inspected', 'closed'],
        close: ['inspected', 'closed'],
      } as const;
      const [from, status] = transitions[command];
      if (row.status === status) {
        if (status === 'closed' && row.restock !== (command === 'restock'))
          throw new ConflictException('Return already has a stock disposition.');
        return row;
      }
      if (row.status !== from) throw new ConflictException('Return state has changed.');
      if (command === 'inspect' && !notes?.trim())
        throw new BadRequestException('Record the physical inspection result.');
      if (command === 'restock') {
        if (row.disposition !== 'sellable')
          throw new ConflictException('The inspection did not approve sellable stock.');
        if (item.printing !== null)
          throw new ConflictException('Personalized items cannot re-enter sellable stock.');
        await this.inventory.adjust(
          { key: 'return:' + id, actor: staff },
          {
            locationId: item.order.locationId,
            reason: 'return_restock',
            externalRef: item.order.reference,
            items: [{ variantId: item.variantId, operation: 'receive', quantity: item.quantity }],
          },
          staff.permissionsSet,
          tx,
        );
      }
      await this.commerce.event(
        tx,
        item.orderId,
        command === 'restock'
          ? 'InventoryRestocked'
          : 'Return' + status[0]?.toUpperCase() + status.slice(1),
        staff.id,
      );
      const data: Prisma.CommerceReturnUpdateInput = { status };
      if (command === 'inspect') {
        data.inspection = notes;
        data.disposition = disposition ?? 'quarantine';
      }
      if (status === 'closed') data.restock = command === 'restock';
      return tx.commerceReturn.update({ where: { id }, data });
    });
  }
}
