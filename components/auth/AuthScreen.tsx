'use client';

import Link from 'next/link';
import { ArrowRight, LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { isAccountPath } from '../../lib/account/routes';
import { authHref, type AuthRoute } from '../../lib/auth/routes';
import { matchingPasswordIssue, maximumPasswordLength, minimumPasswordLength, normalizeVerificationCode, parseIdentifier, passwordIssue, verificationCodeLength } from '../../lib/auth/validation';
import { AuthField } from './AuthField';

type Field = 'identifier' | 'password' | 'confirmation' | 'firstName' | 'lastName' | 'phone' | 'email' | 'code' | 'policy';
type Errors = Partial<Record<Field, string>>;
export type AuthFeedback = { kind: 'error' | 'info'; message: string };
export type AuthPreview = {
  feedback?: AuthFeedback;
  busy?: boolean;
  challenge?: { maskedDestination: string; changeDetails: 'register' | 'recovery' };
  reset?: 'form' | 'expired';
};

const screens: Record<AuthRoute, { heading: string; intro: string; button: string; busy: string; meta: string }> = {
  login: { heading: 'Welcome back.', intro: 'Sign in to your JerseyTZ account.', button: 'Sign In', busy: 'Signing in…', meta: 'Your JerseyTZ account' },
  register: { heading: 'Join the club.', intro: 'Create your JerseyTZ account and make every matchday yours.', button: 'Create Account', busy: 'Creating your account…', meta: 'Your JerseyTZ account' },
  recovery: { heading: 'Forgot your password?', intro: 'Enter your registered email address or mobile number to recover your account.', button: 'Continue', busy: 'Requesting recovery…', meta: 'Account recovery' },
  verify: { heading: 'Verify your details.', intro: 'Enter the verification code for your account.', button: 'Verify', busy: 'Verifying…', meta: 'Account verification' },
  reset: { heading: 'Create a new password.', intro: 'Choose a new password for your JerseyTZ account.', button: 'Reset Password', busy: 'Resetting password…', meta: 'Account recovery' },
};

const fields: Record<AuthRoute, readonly Field[]> = {
  login: ['identifier', 'password'],
  register: ['firstName', 'lastName', 'phone', 'email', 'password', 'confirmation'],
  recovery: ['identifier'],
  verify: ['code'],
  reset: ['password', 'confirmation'],
};

const passwordHint = `Use ${minimumPasswordLength}–${maximumPasswordLength} characters. A passphrase works well.`;
const unavailable: Record<AuthRoute, string> = {
  login: 'Sign-in is currently unavailable. You can continue shopping as a guest.',
  register: 'Registration is currently unavailable. No account was created.',
  recovery: 'Account recovery is currently unavailable. No message was sent.',
  verify: 'Verification is currently unavailable. No code was verified.',
  reset: 'Password reset is currently unavailable. Your password was not changed.',
};

function validate(route: AuthRoute, values: Partial<Record<Field, string>>): Errors {
  const errors: Errors = {};
  if (route === 'register') {
    if (!values.firstName?.trim()) errors.firstName = 'Enter your first name.';
    if (!values.lastName?.trim()) errors.lastName = 'Enter your last name.';
    if (parseIdentifier(values.phone ?? '')?.kind !== 'phone') errors.phone = 'Enter a Tanzanian mobile number, such as 0712 345 678.';
    if (parseIdentifier(values.email ?? '')?.kind !== 'email') errors.email = 'Enter a valid email address.';
  }
  if (route === 'login' || route === 'recovery') {
    if (!parseIdentifier(values.identifier ?? '')) errors.identifier = 'Enter a valid email address or Tanzanian mobile number.';
  }
  if (route === 'login' && !values.password) errors.password = 'Enter your password.';
  if (route === 'register' || route === 'reset') {
    errors.password = passwordIssue(values.password ?? '');
    errors.confirmation = matchingPasswordIssue(values.password ?? '', values.confirmation ?? '');
  }
  if (route === 'verify' && (!/^\d+$/.test(values.code ?? '') || values.code?.length !== verificationCodeLength)) {
    errors.code = `Enter the ${verificationCodeLength}-digit code.`;
  }
  return errors;
}

function clearSecrets(form: HTMLFormElement | null) {
  for (const field of ['password', 'confirmation', 'code']) {
    const input = form?.elements.namedItem(`auth-${field}`);
    if (input instanceof HTMLInputElement) input.value = '';
  }
}

export function AuthScreen({ route, returnTo, preview, challenge, recoveryStatus }: {
  route: AuthRoute; returnTo?: string; preview?: AuthPreview;
  challenge?: AuthPreview['challenge']; recoveryStatus?: 'verified' | 'invalid' | 'expired';
}) {
  const screen = screens[route];
  const activeChallenge = preview?.challenge ?? challenge;
  const activeRecovery = preview?.reset === 'form' || recoveryStatus === 'verified';
  const expiredRecovery = preview?.reset === 'expired' || recoveryStatus === 'expired';
  const [ready, setReady] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [feedback, setFeedback] = useState(preview?.feedback);
  const form = useRef<HTMLFormElement>(null);
  const message = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    setReady(true);
    const element = form.current;
    return () => clearSecrets(element);
  }, []);

  function path(next: AuthRoute) {
    return preview ? `/dev/auth/${next}` : authHref(next, returnTo);
  }

  function showFeedback(next: AuthFeedback) {
    setFeedback(next);
    requestAnimationFrame(() => message.current?.focus());
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || preview?.busy) return;
    const values: Partial<Record<Field, string>> = {};
    for (const field of fields[route]) {
      const input = event.currentTarget.elements.namedItem(`auth-${field}`);
      if (input instanceof HTMLInputElement) values[field] = input.value;
    }
    if (values.code !== undefined) values.code = normalizeVerificationCode(values.code);
    const next = validate(route, values);
    const acknowledgment = event.currentTarget.elements.namedItem('auth-policy');
    if (acknowledgment instanceof HTMLInputElement && !acknowledgment.checked) {
      next.policy = 'Acknowledge that the account policies are pending.';
    }
    setErrors(next);
    setFeedback(undefined);
    if (Object.values(next).some(Boolean)) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }

    // These routes have no transport. Clear secrets immediately after local validation.
    clearSecrets(event.currentTarget);
    for (const key of ['identifier', 'phone'] as const) {
      const input = event.currentTarget.elements.namedItem(`auth-${key}`);
      const number = input instanceof HTMLInputElement ? parseIdentifier(input.value) : undefined;
      if (number?.kind === 'phone' && input instanceof HTMLInputElement) input.value = number.value;
    }
    showFeedback(preview?.feedback ?? { kind: 'info', message: unavailable[route] });
  }

  function input(field: Field) { return { field, error: errors[field] }; }

  return <section className="auth-screen" aria-labelledby="auth-title">
    <header className="auth-intro">
      <p className="auth-kicker">{screen.meta}</p>
      <h1 id="auth-title">{screen.heading}</h1>
      <p>{route === 'verify' && activeChallenge
        ? <>Enter the code for <strong>{activeChallenge.maskedDestination}</strong>.</> : screen.intro}</p>
    </header>
    {route === 'verify' && !activeChallenge ? <div className="auth-gate">
      <p>A verified account or recovery request is required to enter a code.</p>
      <Link href={path('recovery')} className="shopping-primary">Start Account Recovery <ArrowRight size={17} aria-hidden="true" /></Link>
    </div> : route === 'reset' && !activeRecovery ? <div className="auth-gate">
      <p>{expiredRecovery ? 'Your recovery session expired. Request a new recovery link or code.'
        : 'Verify an account recovery request before resetting your password.'}</p>
      <Link href={path('recovery')} className="shopping-primary">Start Account Recovery <ArrowRight size={17} aria-hidden="true" /></Link>
    </div> : <form className="auth-form" ref={form} method="post" noValidate onSubmit={submit} onChange={event => {
      const field = (event.target as HTMLElement).id.replace(/^auth-/, '') as Field;
      if (errors[field]) setErrors(previous => ({ ...previous, [field]: undefined }));
      if (feedback) setFeedback(undefined);
    }}>
      {!preview && <p className="auth-preview-note">Customer accounts are in development. Form details stay on this page.</p>}
      {route === 'register' && <>
        <div className="auth-name-row">
          <AuthField {...input('firstName')} label="First name" autoComplete="given-name" maxLength={80} />
          <AuthField {...input('lastName')} label="Last name" autoComplete="family-name" maxLength={80} />
        </div>
        <AuthField {...input('phone')} label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" placeholder="+255" maxLength={32} />
        <AuthField {...input('email')} label="Email address" type="email" autoComplete="email" maxLength={254} />
      </>}
      {(route === 'login' || route === 'recovery') && <AuthField {...input('identifier')}
        label="Email address or mobile number" autoComplete="username" maxLength={254} />}
      {(route === 'login' || route === 'register' || route === 'reset') && <AuthField {...input('password')} password
        label={route === 'reset' ? 'New password' : 'Password'} autoComplete={route === 'login' ? 'current-password' : 'new-password'}
        hint={route === 'login' ? undefined : passwordHint} />}
      {(route === 'register' || route === 'reset') && <AuthField {...input('confirmation')} password
        label={route === 'reset' ? 'Confirm new password' : 'Confirm password'} autoComplete="new-password" />}
      {route === 'login' && <Link className="auth-text auth-forgot" href={path('recovery')}>Forgot your password?</Link>}
      {route === 'register' && <div className="auth-consents">
        <label><input id="auth-policy" type="checkbox" required aria-invalid={!!errors.policy}
          aria-describedby={errors.policy ? 'auth-policy-error' : undefined} /> I understand the Terms and Privacy Policy are pending.</label>
        {errors.policy && <p className="auth-error" id="auth-policy-error">{errors.policy}</p>}
        <label><input type="checkbox" id="auth-marketing" /> Email me JerseyTZ news and offers (optional)</label>
      </div>}
      {route === 'verify' && <AuthField {...input('code')} label="Verification code" inputMode="numeric"
        autoComplete="one-time-code" maxLength={24} hint={`Enter all ${verificationCodeLength} digits. You can paste the code.`} />}
      {feedback && <p className="auth-feedback" data-kind={feedback.kind} ref={message} tabIndex={-1}
        role={feedback.kind === 'error' ? 'alert' : 'status'}>{feedback.message}</p>}
      {preview?.busy && <p className="shopping-sr-only" role="status">{screen.busy}</p>}
      <button className="shopping-primary auth-submit" type="submit" disabled={!ready || !!preview?.busy} aria-busy={!!preview?.busy}>
        {preview?.busy ? <>{screen.busy}<LoaderCircle className="auth-spinner" size={17} aria-hidden="true" /></>
          : <>{screen.button} <ArrowRight size={17} aria-hidden="true" /></>}
      </button>
      {route === 'verify' && <div className="auth-verify-links">
        <button type="button" className="auth-text" onClick={() => showFeedback({ kind: 'info', message: 'Resending is currently unavailable. No code was sent.' })}>Resend code</button>
        <Link className="auth-text" href={path(activeChallenge?.changeDetails ?? 'recovery')}>Change contact details</Link>
      </div>}
    </form>}
    <div className="auth-secondary">
      {route === 'login' && <><span>New to JerseyTZ?</span><Link className="auth-secondary-action" href={path('register')}>Create Account <ArrowRight size={16} aria-hidden="true" /></Link></>}
      {route === 'register' && <p>Already have an account? <Link className="auth-text" href={path('login')}>Sign In</Link></p>}
      {route !== 'login' && route !== 'register' && <Link className="auth-text" href={path('login')}>Return to Sign In</Link>}
      {returnTo && !preview && !isAccountPath(returnTo) && <Link className="auth-text auth-return" href={returnTo}>
        {returnTo.startsWith('/checkout') ? 'Continue as a guest' : 'Return to your previous page'}
      </Link>}
    </div>
  </section>;
}
