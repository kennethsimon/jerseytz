const SENSITIVE_AUDIT_KEY_PATTERN =
  /(?:password|passphrase|secret|token|pin|otp|api_?key|private_?key|webhook_?secret|access_?key|authorization|cookie|credential|cvv|pan|recovery_?code)/i;

export function redactSensitiveValues(input: unknown): unknown {
  if (input === null || input === undefined) return input;
  if (Array.isArray(input)) return input.map(item => redactSensitiveValues(item));
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      if (SENSITIVE_AUDIT_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactSensitiveValues(val);
      }
    }
    return out;
  }
  if (
    typeof input === 'string' &&
    /^(?:sk_|pk_live_|whsec_|eyJ[A-Za-z0-9_-]{10,})/.test(input.trim())
  ) {
    return '[REDACTED]';
  }
  return input;
}

export function sanitizePlainText(input: string, maxLen = 4000): string {
  return input
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, maxLen);
}
