import { isPaymentSimulationEnabled } from '@jerseytz/config';
import {
  activeFlashSaleIdSet,
  evaluateBasketDiscounts,
  initialCatalogue,
  initialDiscountsState,
  localDiscountsRepository,
  localMarketingRepository,
  localRepository,
} from '@jerseytz/dev-persistence';
import { storefrontCatalogueDirectory } from '../../../../lib/local-catalogue';

export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  try {
    const raw = await request.text();
    if (raw.length > 64_000) {
      return Response.json({ error: 'Request payload too large.' }, { status: 413 });
    }
    const body = JSON.parse(raw) as {
      items?: {
        lineId: string;
        productId: string;
        variantId: string;
        quantity: number;
        hasPrint?: boolean;
      }[];
      code?: string;
      deliveryFee?: number;
    };

    const isDev = isPaymentSimulationEnabled();
    const dir = storefrontCatalogueDirectory();
    const [catalogue, discountsState, activeFlashIds] = isDev
      ? await Promise.all([
          localRepository(dir).read(),
          localDiscountsRepository(dir).read(),
          localMarketingRepository(dir)
            .read()
            .then(m => activeFlashSaleIdSet(m)),
        ])
      : [initialCatalogue(), initialDiscountsState(), new Set<string>()];

    const lines = (body.items ?? []).flatMap(it => {
      if (!it || typeof it.lineId !== 'string') return [];
      const p = catalogue.products.find(pr => pr.id === it.productId);
      const v = p?.variants.find(vr => vr.id === it.variantId);
      if (!p || !v || !Number.isSafeInteger(it.quantity) || it.quantity < 1) return [];
      return [
        {
          lineId: it.lineId,
          productId: p.id,
          variantId: v.id,
          quantity: it.quantity,
          unitPrice: v.price ?? p.price,
          personalizationFee: it.hasPrint && p.personalization.enabled ? p.personalization.fee : 0,
        },
      ];
    });

    const codes = typeof body.code === 'string' && body.code.trim() ? [body.code.trim()] : [];
    const rawFee = typeof body.deliveryFee === 'number' && Number.isFinite(body.deliveryFee) ? body.deliveryFee : 0;
    const evaluation = evaluateBasketDiscounts({
      catalogue,
      discountsState,
      lines,
      codes,
      deliveryFee: Math.max(0, Math.floor(rawFee)),
      customer: { isAuthenticated: false },
      activeFlashSaleIds: activeFlashIds,
    });

    return Response.json({ evaluation });
  } catch {
    return Response.json({ error: 'Unable to evaluate promotions.' }, { status: 500 });
  }
}
