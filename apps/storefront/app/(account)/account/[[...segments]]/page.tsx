import { notFound, redirect } from 'next/navigation';
import { AccountScreen } from '../../../../components/account/AccountScreen';
import { accountHref, accountOrderHref, accountPage } from '../../../../lib/account/routes';
import { openAccount } from '../../../../lib/account/service';
import { authHref } from '../../../../lib/auth/routes';

export const dynamic = 'force-dynamic';

export default async function AccountRoute({ params }: PageProps<'/account/[[...segments]]'>) {
  const page = accountPage((await params).segments);
  if (!page) notFound();
  const reference = 'reference' in page ? page.reference : undefined;
  const destination = 'reference' in page ? accountOrderHref(page.reference, false, page.tracking) : accountHref(page.section);
  const access = await openAccount();
  if (!access) redirect(authHref('login', destination));
  const { service, session } = access;
  // Look up the requested order under the authenticated customer's ownership.
  const [data, order] = await Promise.all([
    service.readAccount(session), reference ? service.readOrder(session, reference) : null,
  ]);
  if (reference && !order) notFound();
  return <AccountScreen page={page} data={data} order={order ?? undefined} />;
}
