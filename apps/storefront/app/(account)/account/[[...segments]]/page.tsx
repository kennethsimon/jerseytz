import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { AccountLoading } from '../../../../components/account/AccountLoading';
import { AccountScreen } from '../../../../components/account/AccountScreen';
import { accountHref, accountOrderHref, accountPage, type AccountPage } from '../../../../lib/account/routes';
import type { AccountData } from '../../../../lib/account/model';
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
  if (reference) {
    // Resolve missing orders before streaming and keep ownership checks on the server.
    const [data, order] = await Promise.all([
      service.readAccount(session), service.readOrder(session, reference),
    ]);
    if (!order) notFound();
    return <AccountScreen page={page} data={data} order={order} />;
  }
  return <Suspense fallback={<AccountLoading section={page.section} />}>
    <AccountContent page={page} data={service.readAccount(session)} />
  </Suspense>;
}

async function AccountContent({ page, data }: {
  page: AccountPage;
  data: Promise<AccountData>;
}) {
  return <AccountScreen page={page} data={await data} />;
}
