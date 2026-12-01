import { isPaymentSimulationEnabled } from '@jerseytz/config';
import { localOrdersRepository } from '@jerseytz/dev-persistence';
import { normalizeTanzaniaPhone } from '../../../../lib/checkout/model';
import { storefrontCatalogueDirectory } from '../../../../lib/local-catalogue';

export async function POST(request: Request) {
  if (!isPaymentSimulationEnabled()) {
    return Response.json({ error: 'Order lookup is unavailable.' }, { status: 404 });
  }
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      reference?: string;
      method?: 'phone' | 'email';
      contact?: string;
    };
    const ref = typeof body.reference === 'string' ? body.reference.trim().toLowerCase() : '';
    const contact = typeof body.contact === 'string' ? body.contact.trim() : '';
    if (!ref || !contact) {
      return Response.json(
        { error: 'Enter your order reference and contact details.' },
        { status: 400 },
      );
    }

    const state = await localOrdersRepository(storefrontCatalogueDirectory()).read();
    const order = state.orders.find(o => o.reference.toLowerCase() === ref);
    if (!order) {
      return Response.json({ error: 'No matching order found for those details.' }, { status: 404 });
    }

    const matched =
      body.method === 'email'
        ? !!order.customer.email && order.customer.email.trim().toLowerCase() === contact.toLowerCase()
        : (normalizeTanzaniaPhone(order.customer.phone) ??
            order.customer.phone.replace(/\D/g, '')) ===
          (normalizeTanzaniaPhone(contact) ?? contact.replace(/\D/g, ''));

    if (!matched) {
      return Response.json({ error: 'No matching order found for those details.' }, { status: 404 });
    }

    return Response.json({
      ok: true,
      reference: order.reference,
      trackingToken: order.trackingToken,
    });
  } catch {
    return Response.json({ error: 'Unable to verify order right now.' }, { status: 500 });
  }
}
