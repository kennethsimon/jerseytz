import {
  assertPlainObject,
  discountMethods,
  discountTypes,
  isPlainObject,
  PayloadValidationError,
  readOptionalNullableString,
  readOptionalString,
  readRequiredString,
  readSafeInteger,
  type DiscountMethod,
  type DiscountType,
} from '@jerseytz/contracts';
import { authorizeStaffApi, parseAdminMutationEnvelope } from '../../../lib/api-guard';
import { catalogueDirectory, localRepository } from '../../../lib/catalogue/repository';
import {
  discountRecordStatuses,
  evaluateBasketDiscounts,
  type DiscountRecordStatus,
} from '../../../lib/discounts/model';
import {
  deleteDraftDiscount,
  DiscountError,
  duplicateDiscount,
  exportDiscountsCsv,
  generatePromoCode,
  saveDiscount,
  setDiscountStatus,
  type SaveDiscountInput,
} from '../../../lib/discounts/operations';
import { localDiscountsRepository } from '../../../lib/discounts/repository';
import { activeFlashSaleIdSet } from '../../../lib/marketing/model';
import { localMarketingRepository } from '../../../lib/marketing/repository';

function parseDiscountStatus(raw: unknown, fallback: DiscountRecordStatus = 'active'): DiscountRecordStatus {
  if (raw === undefined) return fallback;
  if (typeof raw === 'string' && discountRecordStatuses.some(([id]) => id === raw)) {
    return raw as DiscountRecordStatus;
  }
  throw new PayloadValidationError('Invalid discount status.', 'status');
}

function parseSaveDiscountPayload(payload: Record<string, unknown>): SaveDiscountInput {
  const methodRaw = readRequiredString(payload, 'method', 40);
  if (!discountMethods.some(([id]) => id === methodRaw)) {
    throw new PayloadValidationError('Invalid discount method.', 'method');
  }
  const typeRaw = readRequiredString(payload, 'type', 40);
  if (!discountTypes.some(([id]) => id === typeRaw)) {
    throw new PayloadValidationError('Invalid discount type.', 'type');
  }

  const maxFeeRaw = payload.maxDeliveryFeeCovered;
  const maxDeliveryFeeCovered =
    maxFeeRaw === undefined || maxFeeRaw === null
      ? null
      : readSafeInteger(payload, 'maxDeliveryFeeCovered', { min: 0, max: 1_000_000_000 });

  return {
    ...(typeof payload.id === 'string' && payload.id.trim() ? { id: payload.id.trim() } : {}),
    name: readRequiredString(payload, 'name', 140),
    title: readOptionalString(payload, 'title', '', 140),
    code: readOptionalString(payload, 'code', '', 60),
    description: readOptionalString(payload, 'description', '', 1000),
    method: methodRaw as DiscountMethod,
    type: typeRaw as DiscountType,
    value: readSafeInteger(payload, 'value', { min: 0, max: 1_000_000_000, fallback: 0 }),
    maxDeliveryFeeCovered,
    bxgy: isPlainObject(payload.bxgy) ? (payload.bxgy as SaveDiscountInput['bxgy']) : undefined,
    eligibility: isPlainObject(payload.eligibility)
      ? (payload.eligibility as SaveDiscountInput['eligibility'])
      : undefined,
    usageLimits: isPlainObject(payload.usageLimits)
      ? (payload.usageLimits as SaveDiscountInput['usageLimits'])
      : undefined,
    combinations: isPlainObject(payload.combinations)
      ? (payload.combinations as SaveDiscountInput['combinations'])
      : undefined,
    status: parseDiscountStatus(payload.status),
    startAt: readRequiredString(payload, 'startAt', 64),
    endAt: readOptionalNullableString(payload, 'endAt', 64),
    campaignId: readOptionalString(payload, 'campaignId', '', 80),
    flashSaleId: readOptionalString(payload, 'flashSaleId', '', 80),
  };
}

export async function GET(request: Request) {
  const format = new URL(request.url).searchParams.get('format');
  const guard = await authorizeStaffApi(
    format === 'csv' ? ['discounts.read', 'reports.export', 'data.export'] : ['discounts.read'],
  );
  if (!guard.ok) return guard.response;

  const dir = catalogueDirectory(process.cwd());
  const state = await localDiscountsRepository(dir).read();
  if (format === 'csv') {
    const csv = exportDiscountsCsv(state);
    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="jerseytz-discounts.csv"',
      },
    });
  }
  return Response.json(state);
}

export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  try {
    const raw = await request.text();
    if (raw.length > 128_000) return Response.json({ error: 'Payload too large.' }, { status: 413 });
    const { action, revision, payload } = parseAdminMutationEnvelope(raw);
    const dir = catalogueDirectory(process.cwd());
    const repo = localDiscountsRepository(dir);

    if (action === 'generate-code') {
      const guard = await authorizeStaffApi(['discounts.create', 'discounts.update']);
      if (!guard.ok) return guard.response;
      return Response.json({ code: generatePromoCode(readOptionalString(payload, 'prefix', 'JTZ', 16)) });
    }

    if (action === 'evaluate-preview') {
      const guard = await authorizeStaffApi(['discounts.read']);
      if (!guard.ok) return guard.response;
      const [catalogue, discountsState, marketingState] = await Promise.all([
        localRepository(dir).read(),
        repo.read(),
        localMarketingRepository(dir).read(),
      ]);
      const p = assertPlainObject(payload, 'Preview payload');
      const lines = Array.isArray(p.lines)
        ? (p.lines as Parameters<typeof evaluateBasketDiscounts>[0]['lines'])
        : [];
      const codes = Array.isArray(p.codes) ? p.codes.filter((c): c is string => typeof c === 'string') : [];
      const deliveryFee =
        typeof p.deliveryFee === 'number' && Number.isSafeInteger(p.deliveryFee) && p.deliveryFee >= 0
          ? p.deliveryFee
          : 0;
      const customer = isPlainObject(p.customer)
        ? (p.customer as Parameters<typeof evaluateBasketDiscounts>[0]['customer'])
        : undefined;
      const evaluation = evaluateBasketDiscounts({
        catalogue,
        discountsState,
        lines,
        codes,
        deliveryFee,
        customer,
        activeFlashSaleIds: activeFlashSaleIdSet(marketingState),
      });
      return Response.json({ evaluation });
    }

    const requiredPerms =
      action === 'status'
        ? (['discounts.publish', 'discounts.update'] as const)
        : (['discounts.create', 'discounts.update'] as const);
    const guard = await authorizeStaffApi(requiredPerms);
    if (!guard.ok) return guard.response;

    const result = await repo.mutate(revision, state => {
      switch (action) {
        case 'save': {
          const parsedInput = parseSaveDiscountPayload(payload);
          if (
            parsedInput.status === 'active' &&
            !guard.ctx.permissionsSet.has('discounts.publish')
          ) {
            throw new DiscountError(
              'Insufficient permission: discounts.publish is required to activate discounts.',
              403,
            );
          }
          const saved = saveDiscount(state, parsedInput);
          return { state: saved.state, meta: { discount: saved.discount } };
        }
        case 'duplicate': {
          const dup = duplicateDiscount(state, readRequiredString(payload, 'discountId', 80));
          return { state: dup.state, meta: { discount: dup.discount } };
        }
        case 'status': {
          const updated = setDiscountStatus(
            state,
            readRequiredString(payload, 'discountId', 80),
            parseDiscountStatus(payload.status),
          );
          return { state: updated.state, meta: { discount: updated.discount } };
        }
        case 'delete': {
          const next = deleteDraftDiscount(state, readRequiredString(payload, 'discountId', 80));
          return { state: next };
        }
        default:
          throw new DiscountError('Unsupported discount action.', 400);
      }
    });

    return Response.json(result);
  } catch (error) {
    if (error instanceof PayloadValidationError) {
      return Response.json({ error: error.message, field: error.field }, { status: error.status });
    }
    if (error instanceof DiscountError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    return Response.json({ error: 'Unable to save discount changes.' }, { status: 500 });
  }
}
