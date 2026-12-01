import { boundedBody } from '../../../lib/catalogue/request';
import {
  createPaymentTransaction,
  createRefundRequest,
  importPaymentStatement,
  PaymentError,
  reconcileTransaction,
  transitionPaymentStatus,
  transitionRefundStatus,
  updatePaymentSettings,
} from '../../../lib/payments/operations';
import { adminPaymentsRepository } from '../../../lib/payments/server';

export async function GET() {
  const { payments: payRepo, orders: ordRepo } = adminPaymentsRepository('payments:read');
  const [payments, orders] = await Promise.all([payRepo.read(), ordRepo.read()]);
  return Response.json({ payments, orders });
}

export async function POST(request: Request) {
  const { catalogue: catRepo, payments: payRepo } = adminPaymentsRepository('payments:write');
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return Response.json({ error: 'This write must originate from the admin app.' }, { status: 403 });
  }
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return Response.json({ error: 'Expected JSON payload.' }, { status: 415 });
  }
  try {
    const raw = await boundedBody(request, 6 * 1024 * 1024);
    let body;
    try { body = JSON.parse(new TextDecoder().decode(raw)); }
    catch { throw new PaymentError('Invalid JSON payload.'); }
    if (!body || typeof body.revision !== 'number' || typeof body.action !== 'string') {
      throw new PaymentError('Missing payment revision or action.');
    }

    const catalogue = await catRepo.read();
    const result = await payRepo.mutate(body.revision, catalogue, (payments, orders) => {
      switch (body.action) {
        case 'tx-create': {
          const res = createPaymentTransaction(payments, orders, body.payload);
          return { payments: res.payments, orders: res.orders, meta: { transactionId: res.transaction.id } };
        }
        case 'tx-transition':
          return transitionPaymentStatus(payments, orders, body.payload);
        case 'tx-reconcile':
          return { payments: reconcileTransaction(payments, body.payload), orders };
        case 'statement-import': {
          const res = importPaymentStatement(payments, body.payload);
          return { payments: res.payments, orders, meta: { statementId: res.statement.id } };
        }
        case 'refund-create': {
          const res = createRefundRequest(payments, orders, body.payload);
          return { payments: res.payments, orders, meta: { refundId: res.refund.id } };
        }
        case 'refund-transition':
          return transitionRefundStatus(payments, orders, body.payload);
        case 'settings-save':
          return { payments: updatePaymentSettings(payments, body.payload), orders };
        default:
          throw new PaymentError(`Unsupported payment action: ${body.action}`);
      }
    });
    return Response.json(result);
  } catch (error) {
    if (error instanceof PaymentError) return Response.json({ error: error.message }, { status: error.status });
    console.error(error);
    return Response.json({ error: 'The local payments repository could not save your changes.' }, { status: 500 });
  }
}
