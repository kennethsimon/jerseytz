'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  callStaffApi,
  clearAdminLoggedOutMarker,
  safeAdminReturnPath,
  setAdminLoggedOutMarker,
} from '../../lib/auth/browser-client';

function AdminAuthChrome({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <main
      className="admin-auth"
      style={{
        minHeight: '100vh',
        background: 'var(--admin-surface, #f7f7f8)',
        display: 'grid',
        placeItems: 'center',
        padding: '32px 16px',
      }}
    >
      <div style={{ width: 'min(440px, 100%)', display: 'grid', gap: 18 }}>
        <header style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
            <span className="admin-brand-mark" aria-hidden="true">
              J<span>.</span>
            </span>
            <span className="admin-brand-name">
              <strong>
                JerseyTZ<span>.</span>
              </strong>
              <small>Store management</small>
            </span>
          </div>
          <div>
            <h1>
              {title}
            </h1>
            <p style={{ fontSize: 13, color: 'var(--admin-secondary)', marginTop: 4 }}>
              {subtitle}
            </p>
          </div>
        </header>

        <section className="stg-card" style={{ padding: 20, gap: 14 }}>
          {children}
        </section>
      </div>
    </main>
  );
}

export function AdminLoginView({ returnTo }: { returnTo?: string }) {
  const router = useRouter();
  const destination = safeAdminReturnPath(returnTo);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (!email.trim() || !password) {
      setError('Enter your administrative email address and passphrase.');
      return;
    }

    setBusy(true);
    try {
      clearAdminLoggedOutMarker();
      const res = await callStaffApi<{
        status: 'authenticated' | 'mfa_enrollment_required' | 'mfa_challenge_required';
      }>('/auth/staff/login', {
        method: 'POST',
        body: { email: email.trim(), password },
      });
      setPassword('');

      if (!res.ok || !res.data) {
        setError(res.errorMessage ?? 'Invalid administrative email or passphrase.');
        return;
      }

      if (
        res.data.status === 'mfa_enrollment_required' ||
        res.data.status === 'mfa_challenge_required'
      ) {
        const qs = destination !== '/admin' ? `?returnTo=${encodeURIComponent(destination)}` : '';
        router.push(`/admin/mfa${qs}`);
        router.refresh();
        return;
      }

      router.push(destination);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminAuthChrome
      title="Staff sign in"
      subtitle="Sign in with your authorized JerseyTZ employee credentials."
    >
      {error && (
        <div id="staff-login-error" className="catalog-alert" role="alert" style={{ display: 'flex', gap: 8 }}>
          <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate style={{ display: 'grid', gap: 12 }}>
        <label className="catalog-field">
          <span>Work email address</span>
          <input
            id="staff-email"
            type="email"
            autoComplete="username"
            aria-describedby={error ? 'staff-login-error' : undefined}
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="name@jerseytz.co.tz"
          />
        </label>

        <label className="catalog-field">
          <span>Passphrase</span>
          <input
            id="staff-password"
            type="password"
            autoComplete="current-password"
            aria-describedby={error ? 'staff-login-error' : undefined}
            required
            value={password}
            onChange={e => setPassword(e.target.value)}
          />
        </label>

        <button
          type="submit"
          className="catalog-button catalog-primary"
          disabled={busy}
          style={{ justifyContent: 'center', height: 38, marginTop: 4 }}
        >
          <Lock size={14} />
          <span>{busy ? 'Verifying credentials…' : 'Continue'}</span>
          {!busy && <ArrowRight size={14} />}
        </button>
      </form>

      <p style={{ fontSize: 11.5, color: 'var(--admin-muted)', margin: 0 }}>
        Staff accounts are provisioned strictly by authorized invitation. Customer storefront
        accounts cannot sign in here.
      </p>
    </AdminAuthChrome>
  );
}

export function AdminMfaView({
  mode,
  staffEmail,
  staffName,
  csrfToken,
  returnTo,
}: {
  mode: 'mfa_enroll' | 'mfa_challenge';
  staffEmail: string;
  staffName: string;
  csrfToken: string;
  returnTo?: string;
}) {
  const router = useRouter();
  const destination = safeAdminReturnPath(returnTo);
  const [setupData, setSetupData] = useState<{
    qrCodeDataUrl: string;
    manualSetupKey: string;
  } | null>(null);
  const [code, setCode] = useState('');
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [issuedRecoveryCodes, setIssuedRecoveryCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enrollInitRef = useRef(false);

  useEffect(() => {
    if (mode !== 'mfa_enroll' || enrollInitRef.current) return;
    enrollInitRef.current = true;
    (async () => {
      setBusy(true);
      const res = await callStaffApi<{ qrCodeDataUrl: string; manualSetupKey: string }>(
        '/auth/staff/mfa/enroll',
        { method: 'POST', body: {}, csrfTokenOverride: csrfToken },
      );
      setBusy(false);
      if (res.ok && res.data) {
        setSetupData(res.data);
      } else {
        enrollInitRef.current = false;
        setError(res.errorMessage ?? 'Unable to initialize TOTP authenticator setup.');
      }
    })();
  }, [mode, csrfToken]);

  async function submitEnrollmentConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await callStaffApi<{ recoveryCodes: string[] }>(
        '/auth/staff/mfa/enroll/confirm',
        {
          method: 'POST',
          body: { code: code.trim() },
          csrfTokenOverride: csrfToken,
        },
      );
      setCode('');
      if (!res.ok || !res.data) {
        setError(res.errorMessage ?? 'Invalid 6-digit authenticator code.');
        return;
      }
      setIssuedRecoveryCodes(res.data.recoveryCodes);
    } finally {
      setBusy(false);
    }
  }

  async function submitChallenge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = recoveryMode
        ? await callStaffApi('/auth/staff/mfa/recovery', {
            method: 'POST',
            body: { recoveryCode: recoveryCode.trim() },
            csrfTokenOverride: csrfToken,
          })
        : await callStaffApi('/auth/staff/mfa/challenge', {
            method: 'POST',
            body: { code: code.trim() },
            csrfTokenOverride: csrfToken,
          });
      setCode('');
      setRecoveryCode('');

      if (!res.ok) {
        setError(res.errorMessage ?? 'Verification failed.');
        return;
      }

      router.push(destination);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function signOutPreauth() {
    setAdminLoggedOutMarker();
    await callStaffApi('/auth/staff/logout', {
      method: 'POST',
      body: {},
      csrfTokenOverride: csrfToken,
    });
    router.push('/admin/login');
    router.refresh();
  }

  if (issuedRecoveryCodes) {
    return (
      <AdminAuthChrome
        title="Save your recovery codes"
        subtitle="Store these 10 single-use recovery codes in your password manager now. They will never be shown again."
      >
        <div className="catalog-feedback" role="status" style={{ display: 'flex', gap: 8 }}>
          <CheckCircle2 size={15} />
          <span>Multi-factor authentication is now active for {staffEmail}.</span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: 6,
            padding: 12,
            borderRadius: 6,
            background: 'var(--admin-surface)',
            border: '1px solid var(--admin-line)',
            fontFamily: 'monospace',
            fontSize: 12,
          }}
        >
          {issuedRecoveryCodes.map(rc => (
            <code key={rc}>{rc}</code>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="catalog-button"
            onClick={() => {
              navigator.clipboard?.writeText(issuedRecoveryCodes.join('\n')).catch(() => undefined);
              setCopied(true);
            }}
          >
            <Copy size={13} /> {copied ? 'Copied' : 'Copy codes'}
          </button>
          <button
            type="button"
            className="catalog-button catalog-primary"
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => {
              router.push(destination);
              router.refresh();
            }}
          >
            <span>Continue to Admin</span> <ArrowRight size={14} />
          </button>
        </div>
      </AdminAuthChrome>
    );
  }

  return (
    <AdminAuthChrome
      title={mode === 'mfa_enroll' ? 'Enroll two-factor authentication' : 'Two-factor verification'}
      subtitle={
        mode === 'mfa_enroll'
          ? `Scan the QR code with your authenticator app for ${staffName} (${staffEmail}).`
          : `Enter the 6-digit authenticator code for ${staffEmail}.`
      }
    >
      {error && (
        <div className="catalog-alert" role="alert" style={{ display: 'flex', gap: 8 }}>
          <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{error}</span>
        </div>
      )}

      {mode === 'mfa_enroll' ? (
        <form onSubmit={submitEnrollmentConfirm} noValidate style={{ display: 'grid', gap: 12 }}>
          {setupData ? (
            <div style={{ display: 'grid', gap: 10, justifyItems: 'center' }}>
              <img
                src={setupData.qrCodeDataUrl}
                alt="TOTP authenticator setup QR code"
                width={190}
                height={190}
                style={{
                  border: '1px solid var(--admin-line)',
                  borderRadius: 8,
                  padding: 6,
                  background: '#fff',
                }}
              />
              <div style={{ width: '100%', fontSize: 11.5, color: 'var(--admin-secondary)' }}>
                <div>Manual setup key:</div>
                <code
                  data-testid="mfa-manual-secret"
                  style={{
                    display: 'block',
                    marginTop: 4,
                    padding: '6px 8px',
                    borderRadius: 5,
                    background: 'var(--admin-surface)',
                    border: '1px solid var(--admin-line)',
                    wordBreak: 'break-all',
                    fontSize: 12,
                  }}
                >
                  {setupData.manualSetupKey}
                </code>
              </div>
            </div>
          ) : (
            <p style={{ fontSize: 12.5, color: 'var(--admin-secondary)' }}>
              Generating encrypted authenticator secret…
            </p>
          )}

          <label className="catalog-field">
            <span>6-digit authenticator code</span>
            <input
              id="mfa-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={8}
              required
              value={code}
              onChange={e => setCode(e.target.value)}
              placeholder="123456"
            />
          </label>

          <button
            type="submit"
            className="catalog-button catalog-primary"
            disabled={busy || !setupData}
            style={{ justifyContent: 'center', height: 38 }}
          >
            <ShieldCheck size={14} />
            <span>{busy ? 'Confirming…' : 'Confirm & activate MFA'}</span>
          </button>
        </form>
      ) : (
        <form onSubmit={submitChallenge} noValidate style={{ display: 'grid', gap: 12 }}>
          {!recoveryMode ? (
            <label className="catalog-field">
              <span>6-digit authenticator code</span>
              <input
                id="mfa-challenge-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                required
                value={code}
                onChange={e => setCode(e.target.value)}
                placeholder="123456"
              />
            </label>
          ) : (
            <label className="catalog-field">
              <span>Single-use recovery code</span>
              <input
                id="mfa-recovery-code"
                type="text"
                required
                value={recoveryCode}
                onChange={e => setRecoveryCode(e.target.value)}
                placeholder="ABCD-EFGH-JKLM"
              />
            </label>
          )}

          <button
            type="submit"
            className="catalog-button catalog-primary"
            disabled={busy}
            style={{ justifyContent: 'center', height: 38 }}
          >
            <KeyRound size={14} />
            <span>{busy ? 'Verifying…' : 'Verify & enter workspace'}</span>
          </button>

          <button
            type="button"
            className="catalog-button"
            onClick={() => {
              setRecoveryMode(prev => !prev);
              setError(null);
            }}
          >
            {recoveryMode ? 'Use 6-digit authenticator code' : 'Use a recovery code instead'}
          </button>
        </form>
      )}

      <div style={{ borderTop: '1px solid var(--admin-line)', paddingTop: 10 }}>
        <button type="button" className="catalog-button" onClick={signOutPreauth}>
          <LogOut size={13} /> Cancel & sign out
        </button>
      </div>
    </AdminAuthChrome>
  );
}

export function AdminAcceptInviteView({ token }: { token?: string }) {
  const router = useRouter();
  const [validating, setValidating] = useState(Boolean(token));
  const [inviteInfo, setInviteInfo] = useState<{
    email: string;
    firstName: string;
    lastName: string;
    roleName: string;
    department: string;
    expiresAt: string;
  } | null>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    token ? null : 'Missing staff invitation token.',
  );

  useEffect(() => {
    if (!token) return;
    let active = true;
    (async () => {
      const res = await callStaffApi<{
        valid: boolean;
        email: string;
        firstName: string;
        lastName: string;
        roleName: string;
        department: string;
        expiresAt: string;
      }>('/auth/staff/invitations/validate', {
        method: 'POST',
        body: { token },
      });
      if (!active) return;
      setValidating(false);
      if (res.ok && res.data) {
        setInviteInfo(res.data);
        setFirstName(res.data.firstName);
        setLastName(res.data.lastName);
      } else {
        setError(res.errorMessage ?? 'This invitation link is invalid or has expired.');
      }
    })();
    return () => {
      active = false;
    };
  }, [token]);

  async function submitAccept(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || busy) return;
    setError(null);
    if (password.length < 15) {
      setError('Choose a passphrase of at least 15 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passphrase confirmation does not match.');
      return;
    }

    setBusy(true);
    try {
      clearAdminLoggedOutMarker();
      const res = await callStaffApi<{
        status: 'authenticated' | 'mfa_enrollment_required';
      }>('/auth/staff/invitations/accept', {
        method: 'POST',
        body: {
          token,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          ...(phone.trim() ? { phone: phone.trim() } : {}),
          password,
        },
      });
      setPassword('');
      setConfirmPassword('');

      if (!res.ok || !res.data) {
        setError(res.errorMessage ?? 'Unable to accept invitation.');
        return;
      }

      if (res.data.status === 'mfa_enrollment_required') {
        router.push('/admin/mfa');
      } else {
        router.push('/admin');
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminAuthChrome
      title="Accept staff invitation"
      subtitle="Activate your JerseyTZ employee account and configure multi-factor authentication."
    >
      {validating ? (
        <p style={{ fontSize: 13, color: 'var(--admin-secondary)' }}>Verifying invitation…</p>
      ) : !inviteInfo ? (
        <div style={{ display: 'grid', gap: 12 }}>
          <div className="catalog-alert" role="alert">
            {error ?? 'This invitation is no longer valid.'}
          </div>
          <Link href="/admin/login" className="catalog-button">
            Return to staff sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={submitAccept} noValidate style={{ display: 'grid', gap: 12 }}>
          {error && (
            <div className="catalog-alert" role="alert">
              {error}
            </div>
          )}

          <div
            style={{
              padding: '10px 12px',
              borderRadius: 6,
              background: 'var(--admin-surface)',
              border: '1px solid var(--admin-line)',
              fontSize: 12,
            }}
          >
            <div>
              <strong>Email:</strong> {inviteInfo.email}
            </div>
            <div>
              <strong>Assigned role:</strong> {inviteInfo.roleName} · {inviteInfo.department}
            </div>
          </div>

          <div className="stg-grid-2">
            <label className="catalog-field">
              <span>First name</span>
              <input
                type="text"
                required
                value={firstName}
                onChange={e => setFirstName(e.target.value)}
              />
            </label>
            <label className="catalog-field">
              <span>Last name</span>
              <input
                type="text"
                required
                value={lastName}
                onChange={e => setLastName(e.target.value)}
              />
            </label>
          </div>

          <label className="catalog-field">
            <span>Telephone (optional)</span>
            <input
              type="tel"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="0712 345 678"
            />
          </label>

          <label className="catalog-field">
            <span>Create passphrase (min 15 characters)</span>
            <input
              id="invite-password"
              type="password"
              autoComplete="new-password"
              required
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
          </label>

          <label className="catalog-field">
            <span>Confirm passphrase</span>
            <input
              id="invite-confirm-password"
              type="password"
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
            />
          </label>

          <button
            type="submit"
            className="catalog-button catalog-primary"
            disabled={busy}
            style={{ justifyContent: 'center', height: 38 }}
          >
            <span>{busy ? 'Activating account…' : 'Activate account & continue'}</span>
            {!busy && <ArrowRight size={14} />}
          </button>
        </form>
      )}
    </AdminAuthChrome>
  );
}
