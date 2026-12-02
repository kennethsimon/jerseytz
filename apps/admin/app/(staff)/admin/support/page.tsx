import { workspaceAvailability } from '../../../../components/WorkspaceAvailability';
import type { Metadata } from 'next';
import { SupportInbox } from '../../../../components/customers/SupportView';
import { readCustomersWorkspace } from '../../../../lib/customers/server';

export const metadata: Metadata = { title: 'Customer support' };

export default async function SupportPage() {
  const availability = await workspaceAvailability(
    '/admin/support', 'Customer Support', 'The support inbox is awaiting a connection to the live customer support service.',
  );
  if (availability) return availability;
  const { customers } = await readCustomersWorkspace();
  return <SupportInbox initialCustomers={customers} />;
}
