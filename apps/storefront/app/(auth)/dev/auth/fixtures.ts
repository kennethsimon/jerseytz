import 'server-only';
import type { AuthPreview } from '../../../../components/auth/AuthScreen';
import type { AuthRoute } from '../../../../lib/auth/routes';

type Fixture = { label: string } & (
  { route: AuthRoute; preview: AuthPreview }
  | { confirmation: 'auth' | 'reset' }
);

const challenge = { maskedDestination: 's•••@example.invalid', changeDetails: 'register' } as const;

export const fixtures: Record<string, Fixture> = {
  login: { label: 'Sign in', route: 'login', preview: {} },
  'signing-in': { label: 'Signing in', route: 'login', preview: { busy: true } },
  'invalid-credentials': { label: 'Invalid credentials', route: 'login', preview: {
    feedback: { kind: 'error', message: 'These sign-in details don’t match. Check them and try again.' },
  } },
  'verification-required': { label: 'Verification required', route: 'login', preview: {
    feedback: { kind: 'info', message: 'Verify your account before signing in.' },
  } },
  register: { label: 'Registration', route: 'register', preview: {} },
  registering: { label: 'Creating account', route: 'register', preview: { busy: true } },
  verify: { label: 'Verification', route: 'verify', preview: { challenge } },
  'verify-phone': { label: 'Phone verification', route: 'verify', preview: {
    challenge: { maskedDestination: '+255 ••• ••• 000', changeDetails: 'register' },
  } },
  'verify-recovery': { label: 'Recovery verification', route: 'verify', preview: {
    challenge: { ...challenge, changeDetails: 'recovery' },
  } },
  'invalid-code': { label: 'Invalid code', route: 'verify', preview: { challenge,
    feedback: { kind: 'error', message: 'That verification code could not be accepted. Check the code and try again.' },
  } },
  'expired-code': { label: 'Expired code', route: 'verify', preview: { challenge,
    feedback: { kind: 'error', message: 'This code has expired. Request a new code to continue.' },
  } },
  'attempt-limit': { label: 'Attempt limit', route: 'verify', preview: { challenge,
    feedback: { kind: 'error', message: 'Too many attempts. Try again later or start a new recovery request.' },
  } },
  recovery: { label: 'Recovery request', route: 'recovery', preview: {} },
  'recovery-requested': { label: 'Recovery feedback', route: 'recovery', preview: {
    feedback: { kind: 'info', message: 'If an account matches, recovery instructions can be sent to its registered contact.' },
  } },
  reset: { label: 'Password reset', route: 'reset', preview: { reset: 'form' } },
  'expired-recovery': { label: 'Expired recovery', route: 'reset', preview: { reset: 'expired' } },
  'network-error': { label: 'Network interruption', route: 'login', preview: {
    feedback: { kind: 'error', message: 'We couldn’t connect. Check your connection and try again.' },
  } },
  unavailable: { label: 'Service unavailable', route: 'login', preview: {
    feedback: { kind: 'error', message: 'Sign-in is temporarily unavailable. You can continue shopping as a guest.' },
  } },
  'signed-in': { label: 'Signed-in confirmation', confirmation: 'auth' },
  'password-updated': { label: 'Reset confirmation', confirmation: 'reset' },
};
