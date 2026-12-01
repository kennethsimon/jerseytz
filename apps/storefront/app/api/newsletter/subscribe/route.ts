import { storefrontCatalogueDirectory } from '../../../../lib/local-catalogue';
import { localCustomersRepository } from '../../../../../admin/lib/customers/repository';
import { MarketingError, subscribeNewsletter } from '../../../../../admin/lib/marketing/operations';
import { localMarketingRepository } from '../../../../../admin/lib/marketing/repository';
import type { SubscriptionSource } from '../../../../../admin/lib/marketing/model';

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== 'development' && process.env.JERSEYTZ_SIMULATE_PAYMENTS !== 'true') {
    return Response.json({
      error: 'Newsletter subscriptions require production marketing persistence to be connected.',
    }, { status: 503 });
  }
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  try {
    const body = await request.json() as { email?: string; explicitConsent?: boolean; source?: string };
    const dir = storefrontCatalogueDirectory();
    const mktRepo = localMarketingRepository(dir);
    const custRepo = localCustomersRepository(dir);
    const [current, customers] = await Promise.all([mktRepo.read(), custRepo.read()]);

    const source: SubscriptionSource = body.source === 'storefront-footer' ? 'storefront-footer' : 'homepage-newsletter';
    const result = await mktRepo.mutate(current.revision, state => {
      const sub = subscribeNewsletter(state, {
        email: String(body.email ?? ''),
        explicitConsent: !!body.explicitConsent,
        source,
        customers: customers.customers,
        note: 'Subscribed via storefront form (development context — no external email sent).',
      });
      return { state: sub.state, meta: { alreadySubscribed: sub.alreadySubscribed } };
    });

    return Response.json({
      ok: true,
      alreadySubscribed: !!result.meta?.alreadySubscribed,
      message: result.meta?.alreadySubscribed
        ? 'You are already subscribed to JerseyTZ updates (recorded locally in development).'
        : 'Subscription recorded with marketing consent (development mode — external email delivery is not active).',
    });
  } catch (error) {
    if (error instanceof MarketingError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    return Response.json({ error: 'Unable to record subscription right now.' }, { status: 500 });
  }
}
