export function safeAdminReturnPath(raw?: string | string[] | null): string {
  if (typeof raw !== 'string') return '/admin';
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith('/admin') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/admin/login') ||
    trimmed.startsWith('/admin/mfa') ||
    trimmed.startsWith('/admin/accept-invite') ||
    trimmed.length > 200
  ) {
    return '/admin';
  }
  return trimmed;
}
