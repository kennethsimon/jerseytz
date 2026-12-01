import { randomUUID } from 'node:crypto';
import { storefrontCatalogueDirectory } from '../../../../lib/local-catalogue';
import { localRepository } from '../../../../../admin/lib/catalogue/repository';
import { DEFAULT_LOCATION_ID } from '../../../../../admin/lib/inventory/model';
import { localOrdersRepository } from '../../../../../admin/lib/orders/repository';
import { createOrder, OrderError } from '../../../../../admin/lib/orders/operations';
import { localDiscountsRepository } from '../../../../../admin/lib/discounts/repository';
import { evaluateBasketDiscounts, type EvaluableBasketLine } from '../../../../../admin/lib/discounts/model';
import { recordOrderDiscountRedemptions } from '../../../../../admin/lib/discounts/operations';
import { localMarketingRepository } from '../../../../../admin/lib/marketing/repository';
import { activeFlashSaleIdSet } from '../../../../../admin/lib/marketing/model';
import { calculateConfiguredTax } from '../../../../../admin/lib/settings/model';
import { localSettingsRepository } from '../../../../../admin/lib/settings/repository';
import { localPaymentsRepository } from '../../../../../admin/lib/payments/repository';
import {
  createPaymentTransaction,
  PaymentError,
  transitionPaymentStatus,
} from '../../../../../admin/lib/payments/operations';
import type { PaymentMethodId } from '../../../../../admin/lib/payments/model';
import { readLocalCheckoutConfiguration } from '../../../../lib/checkout/local-config';
import {
  normalizeMobileMoneyPhone,
  normalizeTanzaniaPhone,
  quoteDelivery,
  validateDraft,
  type Draft,
  type MobileMoneyProvider,
} from '../../../../lib/checkout/model';
import { districtsFor, regions, wardsFor } from '../../../../lib/checkout/tanzania';

const simulationEnabled = () =>
  process.env.NODE_ENV === 'development' || process.env.JERSEYTZ_SIMULATE_PAYMENTS === 'true';

type IncomingItem = {
  productId: string;
  variantId: string;
  quantity: number;
  personalization?: { name: string; number: string };
};

export async function POST(request: Request) {
  if (!simulationEnabled()) {
    return Response.json({ error: 'Simulated payments are disabled in this environment.' }, { status: 404 });
  }
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  try {
    const raw = await request.text();
    if (raw.length > 64_000) {
      return Response.json({ error: 'Request payload is too large.' }, { status: 413 });
    }
    const body = JSON.parse(raw) as {
      idempotencyKey?: string;
      existingOrderId?: string;
      draft?: Draft;
      deliveryMethodId?: string;
      discountCode?: string;
      payment?: { kind?: string; provider?: string; phone?: string; reuseContact?: boolean };
      items?: IncomingItem[];
      outcome?: 'success' | 'failed';
    };

    const draft = body.draft;
    const items = Array.isArray(body.items) ? body.items : [];
    if (!draft || !items.length || items.length > 30) {
      return Response.json({ error: 'Checkout items and contact details are required.' }, { status: 400 });
    }

    const config = await readLocalCheckoutConfiguration();
    const deliveryMethod = config.delivery.find(m => m.id === body.deliveryMethodId) ?? config.delivery[0];
    if (!deliveryMethod) {
      return Response.json({ error: 'Choose a valid delivery method.' }, { status: 400 });
    }

    const requiresAddress = deliveryMethod.kind !== 'pickup';
    const draftErrors = validateDraft(draft, requiresAddress);
    const firstDraftError = Object.values(draftErrors)[0];
    if (firstDraftError) {
      return Response.json({ error: firstDraftError }, { status: 400 });
    }

    const dir = storefrontCatalogueDirectory();
    const catRepo = localRepository(dir);
    const ordRepo = localOrdersRepository(dir);
    const payRepo = localPaymentsRepository(dir);
    const discRepo = localDiscountsRepository(dir);
    const mktRepo = localMarketingRepository(dir);
    const [catalogue, discountsState, marketingState, sysSettings] = await Promise.all([
      catRepo.read(),
      discRepo.read(),
      mktRepo.read(),
      localSettingsRepository(dir).read(),
    ]);

    if (sysSettings.maintenance.availabilityMode !== 'open') {
      return Response.json(
        { error: 'New checkout submissions are temporarily paused while store maintenance or browsing-only mode is active. Existing orders remain accessible.' },
        { status: 403 },
      );
    }

    let subtotal = 0;
    const evalLines: EvaluableBasketLine[] = [];
    for (let idx = 0; idx < items.length; idx++) {
      const line = items[idx];
      const product = catalogue.products.find(p => p.id === line.productId);
      const variant = product?.variants.find(v => v.id === line.variantId);
      if (!product || !variant || !variant.active) {
        return Response.json({ error: 'One or more jerseys in your bag are no longer available.' }, { status: 400 });
      }
      const unit = variant.price ?? product.price;
      const hasPrint = !!(line.personalization && (line.personalization.name.trim() || line.personalization.number.trim()));
      const printFee = hasPrint && product.personalization.enabled ? product.personalization.fee : 0;
      subtotal += (unit + printFee) * line.quantity;
      evalLines.push({
        lineId: `chk-${idx + 1}`,
        productId: product.id,
        variantId: variant.id,
        quantity: line.quantity,
        unitPrice: unit,
        personalizationFee: printFee,
      });
    }

    const deliveryQuote = quoteDelivery(deliveryMethod, draft, subtotal);
    if (deliveryQuote.status !== 'quoted') {
      return Response.json({ error: 'Delivery is unavailable for the selected region or method.' }, { status: 400 });
    }

    const promoAllowed = sysSettings.features.discountCodes && sysSettings.checkout.discountCodesEnabled;
    const enteredCodes = promoAllowed && body.discountCode?.trim() ? [body.discountCode.trim()] : [];
    const discountEval = evaluateBasketDiscounts({
      catalogue,
      discountsState,
      lines: evalLines,
      codes: enteredCodes,
      deliveryFee: deliveryQuote.amount,
      customer: { isAuthenticated: false },
      activeFlashSaleIds: activeFlashSaleIdSet(marketingState),
    });
    if (enteredCodes.length > 0 && discountEval.rejected.length > 0 && discountEval.applied.length === 0) {
      return Response.json({ error: discountEval.rejected[0].message }, { status: 400 });
    }

    const pay = body.payment;
    let methodId: PaymentMethodId;
    if (pay?.kind === 'mobile-money') {
      const allowedProviders: MobileMoneyProvider[] = ['m-pesa', 'mixx', 'airtel', 'halo'];
      if (!pay.provider || !allowedProviders.includes(pay.provider as MobileMoneyProvider)) {
        return Response.json({ error: 'Select a mobile money provider.' }, { status: 400 });
      }
      const walletPhone = normalizeMobileMoneyPhone(pay.reuseContact ? draft.phone : (pay.phone ?? ''));
      if (!walletPhone) {
        return Response.json({ error: 'Enter a valid Tanzanian mobile money number.' }, { status: 400 });
      }
      methodId = pay.provider as PaymentMethodId;
    } else if (pay?.kind === 'card') {
      methodId = 'card';
    } else if (pay?.kind === 'cod') {
      methodId = 'cod';
    } else {
      return Response.json({ error: 'Select a payment method.' }, { status: 400 });
    }

    const regionLabel = regions.find(r => r.id === draft.region)?.label ?? draft.region;
    const districtLabel = districtsFor(draft.region).find(d => d.id === draft.district)?.label ?? draft.district;
    const wardLabel = wardsFor(draft.region, draft.district).find(w => w.id === draft.ward)?.label ?? draft.ward;
    const normalizedPhone = normalizeTanzaniaPhone(draft.phone) ?? draft.phone.trim();

    let targetOrderId = body.existingOrderId;
    const currentOrdersState = await ordRepo.read();
    let existingOrder = targetOrderId ? currentOrdersState.orders.find(o => o.id === targetOrderId) : undefined;

    if (!existingOrder || existingOrder.paymentStatus === 'paid' || existingOrder.status === 'cancelled') {
      const merchOnlySubtotal = evalLines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
      const printTotal = evalLines.reduce((s, l) => s + l.personalizationFee * l.quantity, 0);
      const effectiveDeliveryFee = Math.max(0, deliveryQuote.amount - discountEval.deliveryDiscount);
      const taxCalc = calculateConfiguredTax(
        {
          merchandiseAfterDiscount: Math.max(0, merchOnlySubtotal - discountEval.merchandiseDiscount),
          personalizationTotal: printTotal,
          deliveryFee: effectiveDeliveryFee,
        },
        sysSettings.taxes,
      );

      const createdRes = await ordRepo.mutate(currentOrdersState.revision, catalogue, (orders, inv) => {
        const activeLocId = inv.locations.find(l => l.active)?.id ?? DEFAULT_LOCATION_ID;
        const created = createOrder(orders, inv, catalogue, {
          idempotencyKey: body.idempotencyKey ? `ord-${body.idempotencyKey}` : undefined,
          source: 'online',
          customer: {
            firstName: draft.firstName.trim(),
            lastName: draft.lastName.trim(),
            phone: normalizedPhone,
            email: draft.email.trim(),
            isGuest: true,
          },
          address: {
            method: deliveryMethod.label,
            region: requiresAddress ? regionLabel : 'Store Pickup',
            district: requiresAddress ? districtLabel : '',
            ward: requiresAddress ? wardLabel : '',
            street: requiresAddress ? draft.street.trim() : (deliveryMethod.kind === 'pickup' ? deliveryMethod.address : ''),
            building: requiresAddress ? draft.building.trim() : '',
            landmark: requiresAddress ? draft.landmark.trim() : '',
            instructions: draft.instructions.trim(),
            deliveryFee: discountEval.finalDeliveryFee,
          },
          items: items.map((line, index) => ({
            id: `chk-${index + 1}`,
            productId: line.productId,
            variantId: line.variantId,
            locationId: activeLocId,
            quantity: line.quantity,
            priceAdjustment: 0,
            priceAdjustmentReason: '',
            ...(line.personalization && (line.personalization.name.trim() || line.personalization.number.trim())
              ? { personalization: { name: line.personalization.name.trim(), number: line.personalization.number.trim() } }
              : {}),
          })),
          discountTotal: discountEval.merchandiseDiscount,
          appliedDiscounts: discountEval.applied,
          notes: 'Created via storefront checkout (simulated payment mode).',
          reserveImmediately: true,
          referencePrefix: sysSettings.orders.referencePrefix,
          taxSnapshot: taxCalc.applied
            ? { ruleName: taxCalc.ruleName, ratePct: taxCalc.ratePct, inclusive: taxCalc.inclusive, amount: taxCalc.taxAmount }
            : null,
        });
        return { orders: created.orders, inventory: created.inventory, meta: { orderId: created.order.id } };
      });
      targetOrderId = String(createdRes.meta?.orderId ?? '');
      existingOrder = createdRes.orders.orders.find(o => o.id === targetOrderId);
    }

    if (!existingOrder || !targetOrderId) {
      return Response.json({ error: 'Unable to create order record.' }, { status: 500 });
    }

    const shortSimRef = `SIM-${methodId.toUpperCase()}-${randomUUID().slice(0, 8).toUpperCase()}`;
    const shouldFail = body.outcome === 'failed';
    const currentPayState = await payRepo.read();

    const payRes = await payRepo.mutate(currentPayState.revision, catalogue, (payments, orders) => {
      const order = orders.orders.find(o => o.id === targetOrderId);
      if (!order) throw new PaymentError('Order not found for payment.', 404);

      if (methodId === 'cod') {
        const created = createPaymentTransaction(payments, orders, {
          idempotencyKey: body.idempotencyKey ? `pay-${body.idempotencyKey}` : undefined,
          orderId: order.id,
          method: 'cod',
          provider: 'manual',
          source: 'online',
          amount: order.total,
          status: 'pending',
          providerReference: shortSimRef,
          notes: 'Cash on delivery selected in simulated checkout.',
        });
        return {
          payments: created.payments,
          orders: created.orders,
          meta: { txRef: created.transaction.reference, orderRef: order.reference, token: order.trackingToken },
        };
      }

      if (shouldFail) {
        const init = createPaymentTransaction(payments, orders, {
          orderId: order.id,
          method: methodId,
          provider: 'manual',
          source: 'online',
          amount: order.total,
          status: 'pending',
          providerReference: shortSimRef,
          notes: 'Simulated declined payment attempt (sandbox testing).',
        });
        const failed = transitionPaymentStatus(init.payments, init.orders, {
          transactionId: init.transaction.id,
          nextStatus: 'failed',
          failureReason: 'Simulated decline requested during checkout testing.',
        });
        return {
          payments: failed.payments,
          orders: failed.orders,
          meta: { txRef: init.transaction.reference, orderRef: order.reference, token: order.trackingToken },
        };
      }

      const succeeded = createPaymentTransaction(payments, orders, {
        idempotencyKey: body.idempotencyKey ? `pay-${body.idempotencyKey}` : undefined,
        orderId: order.id,
        method: methodId,
        provider: 'manual',
        source: 'online',
        amount: order.total,
        status: 'successful',
        providerReference: shortSimRef,
        notes: 'Simulated successful checkout payment (sandbox mode — no live gateway charge).',
      });
      return {
        payments: succeeded.payments,
        orders: succeeded.orders,
        meta: { txRef: succeeded.transaction.reference, orderRef: order.reference, token: order.trackingToken },
      };
    });

    if (shouldFail) {
      return Response.json({
        ok: false,
        simulated: true,
        status: 'failed',
        orderId: targetOrderId,
        reference: payRes.meta?.orderRef,
        paymentReference: payRes.meta?.txRef,
        error: 'Simulated payment was declined. Your order was saved — retry below or switch payment method.',
      }, { status: 402 });
    }

    // Record discount redemptions only when payment succeeds (or COD order is confirmed)
    if (discountEval.applied.length > 0 && existingOrder) {
      const latestDisc = await discRepo.read();
      await discRepo.mutate(latestDisc.revision, state => ({
        state: recordOrderDiscountRedemptions(state, {
          orderId: existingOrder!.id,
          orderReference: existingOrder!.reference,
          customerContactKey: normalizedPhone,
          applied: discountEval.applied,
        }),
      }));
    }

    return Response.json({
      ok: true,
      simulated: true,
      status: methodId === 'cod' ? 'pending-cod' : 'confirmed',
      orderId: targetOrderId,
      reference: payRes.meta?.orderRef,
      trackingToken: payRes.meta?.token,
      paymentReference: payRes.meta?.txRef,
    });
  } catch (error) {
    if (error instanceof OrderError || error instanceof PaymentError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    return Response.json({ error: 'Unable to process simulated payment.' }, { status: 500 });
  }
}
