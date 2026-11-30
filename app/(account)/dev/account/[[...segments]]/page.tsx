import { notFound } from 'next/navigation';
import { AccountScreen } from '../../../../../components/account/AccountScreen';
import { accountPage } from '../../../../../lib/account/routes';

export const dynamic = 'force-dynamic';

export default async function AccountPreview({ params }: PageProps<'/dev/account/[[...segments]]'>) {
  if (process.env.NODE_ENV !== 'development') notFound();
  const segments = (await params).segments ?? [];
  const scenario = segments.length === 1 ? segments[0] : '';
  const special = {
    'new': [], 'empty-orders': ['orders'], 'empty-addresses': ['addresses'],
    'edit-profile': ['profile'], 'profile-error': ['profile'], 'profile-loading': ['profile'], 'security-loading': ['security'], 'loading': ['orders'], 'error': ['orders'],
  };
  const page = accountPage(Object.hasOwn(special, scenario) ? special[scenario as keyof typeof special] : segments);
  if (!page) notFound();

  const { sampleAccount } = await import('../fixtures');
  const data = {
    ...sampleAccount,
    orders: ['new', 'empty-orders'].includes(scenario) ? [] : sampleAccount.orders,
    addresses: ['new', 'empty-addresses'].includes(scenario) ? [] : sampleAccount.addresses,
  };
  const order = 'reference' in page ? data.orders.find(entry => entry.reference === page.reference) : undefined;
  if ('reference' in page && !order) notFound();

  return <AccountScreen page={page} data={data} order={order} preview key={scenario}
    state={['loading', 'profile-loading', 'security-loading'].includes(scenario) ? 'loading' : scenario === 'error' || scenario === 'profile-error' ? 'error' : 'ready'}
    profileEditing={scenario === 'edit-profile' || scenario === 'profile-error'} />;
}
