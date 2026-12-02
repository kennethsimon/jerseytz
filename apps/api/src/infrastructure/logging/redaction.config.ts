export const REDACTED_VALUE = '[REDACTED]';

/**
 * Exhaustive Pino redaction path list preventing credentials, session cookies,
 * tokens, payment instruments, connection strings, and customer PII from entering logs.
 */
export const PINO_REDACT_PATHS: string[] = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["set-cookie"]',
  'req.headers["x-api-key"]',
  'req.headers["x-csrf-token"]',
  'req.headers["x-webhook-signature"]',
  'res.headers["set-cookie"]',
  'password',
  '*.password',
  'passwordHash',
  '*.passwordHash',
  'currentPassword',
  '*.currentPassword',
  'newPassword',
  '*.newPassword',
  'token',
  '*.token',
  'resetToken',
  '*.resetToken',
  'invitationToken',
  '*.invitationToken',
  'csrfToken',
  '*.csrfToken',
  'code',
  '*.code',
  'otp',
  '*.otp',
  'recoveryCode',
  '*.recoveryCode',
  'recoveryCodes',
  '*.recoveryCodes',
  'accessToken',
  '*.accessToken',
  'refreshToken',
  '*.refreshToken',
  'totpSecret',
  '*.totpSecret',
  'manualSetupKey',
  '*.manualSetupKey',
  'encryptedSecret',
  '*.encryptedSecret',
  'secret',
  '*.secret',
  'apiKey',
  '*.apiKey',
  'webhookSecret',
  '*.webhookSecret',
  'databaseUrl',
  '*.databaseUrl',
  'redisUrl',
  '*.redisUrl',
  'cardNumber',
  '*.cardNumber',
  'cvv',
  '*.cvv',
  'phone',
  '*.phone',
  'email',
  '*.email',
  'shippingAddress',
  '*.shippingAddress',
  'streetAddress',
  '*.streetAddress',
  'r2SecretAccessKey',
  '*.r2SecretAccessKey',
  'uploadUrl',
  '*.uploadUrl',
  'signedUploadUrl',
  '*.signedUploadUrl',
];

export function sanitizeUrlQueryForLogs(rawUrl: string | undefined): string {
  if (!rawUrl) return '/';
  const qIndex = rawUrl.indexOf('?');
  if (qIndex === -1) return rawUrl;
  const pathPart = rawUrl.slice(0, qIndex);
  const queryPart = rawUrl.slice(qIndex + 1);
  const params = new URLSearchParams(queryPart);
  const sensitiveParams = new Set([
    'token',
    'code',
    'otp',
    'email',
    'phone',
    'q',
    'search',
    'secret',
    'signature',
    'sig',
    'x-amz-signature',
    'x-amz-credential',
    'x-amz-security-token',
  ]);
  for (const key of [...params.keys()]) {
    if (sensitiveParams.has(key.toLowerCase())) {
      params.set(key, REDACTED_VALUE);
    }
  }
  const serialized = params.toString();
  return serialized ? `${pathPart}?${serialized}` : pathPart;
}
