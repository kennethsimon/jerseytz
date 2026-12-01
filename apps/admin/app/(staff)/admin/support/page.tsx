import type { Metadata } from 'next';
import { SupportInbox } from '../../../../components/customers/SupportView';
import { readCustomersWorkspace } from '../../../../lib/customers/server';

export const metadata: Metadata = { title: 'Customer support' };

export default async function SupportPage() {
  const { customers } = await readCustomersWorkspace();
  return <SupportInbox initialCustomers={customers} />;
}
