import type { Metadata } from 'next';
import { AdminAcceptInviteView } from '../../../../components/auth/AdminAuthScreens';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Accept Staff Invitation' };

export default async function AdminAcceptInvitePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const params = await searchParams;
  const token = typeof params.token === 'string' ? params.token : undefined;
  return <AdminAcceptInviteView token={token} />;
}
