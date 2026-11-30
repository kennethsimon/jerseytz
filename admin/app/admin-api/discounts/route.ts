import { requireAdminPreview } from '../../../lib/access';
import { catalogueDirectory, localRepository } from '../../../lib/catalogue/repository';
import { evaluateBasketDiscounts } from '../../../lib/discounts/model';
import {
  deleteDraftDiscount,
  DiscountError,
  duplicateDiscount,
  exportDiscountsCsv,
  generatePromoCode,
  saveDiscount,
  setDiscountStatus,
} from '../../../lib/discounts/operations';
import { localDiscountsRepository } from '../../../lib/discounts/repository';
import { activeFlashSaleIdSet } from '../../../lib/marketing/model';
import { localMarketingRepository } from '../../../lib/marketing/repository';

export async function GET(request: Request) {
  requireAdminPreview('marketing:read');
  const dir = catalogueDirectory(process.cwd());
  const state = await localDiscountsRepository(dir).read();
  const format = new URL(request.url).searchParams.get('format');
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
    const body = JSON.parse(raw) as { action?: string; revision?: number; payload?: Record<string, unknown> };
    const dir = catalogueDirectory(process.cwd());
    const repo = localDiscountsRepository(dir);

    if (body.action === 'generate-code') {
      requireAdminPreview('marketing:write');
      return Response.json({ code: generatePromoCode(String(body.payload?.prefix ?? 'JTZ')) });
    }

    if (body.action === 'evaluate-preview') {
      requireAdminPreview('marketing:read');
      const [catalogue, discountsState, marketingState] = await Promise.all([
        localRepository(dir).read(),
        repo.read(),
        localMarketingRepository(dir).read(),
      ]);
      const p = (body.payload ?? {}) as {
        lines?: Parameters<typeof evaluateBasketDiscounts>[0]['lines'];
        codes?: string[];
        deliveryFee?: number;
        customer?: Parameters<typeof evaluateBasketDiscounts>[0]['customer'];
      };
      const evaluation = evaluateBasketDiscounts({
        catalogue,
        discountsState,
        lines: p.lines ?? [],
        codes: p.codes ?? [],
        deliveryFee: p.deliveryFee ?? 0,
        customer: p.customer,
        activeFlashSaleIds: activeFlashSaleIdSet(marketingState),
      });
      return Response.json({ evaluation });
    }

    requireAdminPreview('marketing:write');
    const revision = Number(body.revision ?? 0);

    const result = await repo.mutate(revision, state => {
      switch (body.action) {
        case 'save': {
          const saved = saveDiscount(state, body.payload as unknown as Parameters<typeof saveDiscount>[1]);
          return { state: saved.state, meta: { discount: saved.discount } };
        }
        case 'duplicate': {
          const dup = duplicateDiscount(state, String(body.payload?.discountId ?? ''));
          return { state: dup.state, meta: { discount: dup.discount } };
        }
        case 'status': {
          const updated = setDiscountStatus(
            state,
            String(body.payload?.discountId ?? ''),
            body.payload?.status as Parameters<typeof setDiscountStatus>[2],
          );
          return { state: updated.state, meta: { discount: updated.discount } };
        }
        case 'delete': {
          const next = deleteDraftDiscount(state, String(body.payload?.discountId ?? ''));
          return { state: next };
        }
        default:
          throw new DiscountError('Unsupported discount action.', 400);
      }
    });

    return Response.json(result);
  } catch (error) {
    if (error instanceof DiscountError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    return Response.json({ error: 'Unable to save discount changes.' }, { status: 500 });
  }
}
