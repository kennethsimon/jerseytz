import { permanentRedirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function LegacyConfirmationRedirectPage({
  params,
  searchParams,
}: {
  params: Promise<{ reference: string }>;
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { reference } = await params;
  const rawToken = (await searchParams).token;
  const token = Array.isArray(rawToken) ? rawToken[0] : rawToken;
  const qs = token ? `?token=${encodeURIComponent(token)}` : '';
  permanentRedirect(`/order-confirmation/${encodeURIComponent(reference)}${qs}`);
}
