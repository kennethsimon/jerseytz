'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { callCustomerApi } from '../../lib/auth/browser-client';
import {
  matchingPasswordIssue,
  maximumPasswordLength,
  minimumPasswordLength,
  parseIdentifier,
  passwordIssue,
} from '../../lib/auth/validation';
import {
  marketingOptions,
  type CustomerDeviceSession,
  type CustomerPreferences,
  type CustomerProfile,
} from '../../lib/account/model';
import { AuthField } from '../auth/AuthField';
import { DraftField } from '../checkout/DraftField';

export function AccountProfile({
  profile,
  preview,
  editing = false,
  fail = false,
}: {
  profile: CustomerProfile;
  preview: boolean;
  editing?: boolean;
  fail?: boolean;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(profile);
  const [values, setValues] = useState({
    ...profile,
    email: profile.email ?? '',
    phone: String(profile.phone ?? ''),
  });
  const [currentPassword, setCurrentPassword] = useState('');
  const [isEditing, setEditing] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [isError, setIsError] = useState(fail);
  const [errors, setErrors] = useState<
    Partial<Record<keyof CustomerProfile | 'currentPassword', string>>
  >({});
  const form = useRef<HTMLFormElement>(null);

  const contactChanged =
    values.email.trim().toLowerCase() !== (saved.email ?? '').toLowerCase() ||
    (parseIdentifier(values.phone)?.value ?? values.phone.trim()) !== (saved.phone ?? '');

  function field(name: 'firstName' | 'lastName' | 'email' | 'phone') {
    return {
      name,
      submitName: false,
      value: values[name],
      error: errors[name],
      onChange: (value: string) => {
        setValues(current => ({ ...current, [name]: value }));
        setErrors(current => ({ ...current, [name]: undefined }));
      },
    };
  }

  function beginEditing() {
    setNotice('');
    setIsError(false);
    setErrors({});
    setCurrentPassword('');
    setValues({ ...saved, email: saved.email ?? '', phone: saved.phone ?? '' });
    setEditing(true);
    requestAnimationFrame(() => form.current?.querySelector('input')?.focus());
  }

  async function requestChannelVerify(channel: 'email' | 'phone') {
    if (preview || saving) return;
    setSaving(true);
    setNotice('');
    try {
      const res = await callCustomerApi(`/auth/customer/verification/${channel}/request`, {
        method: 'POST',
        body: {},
      });
      if (res.ok) {
        router.push('/verify?returnTo=/account/profile');
        router.refresh();
      } else {
        setIsError(true);
        setNotice(res.errorMessage ?? `Unable to send ${channel} verification code.`);
      }
    } finally {
      setSaving(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const pwInput = event.currentTarget.elements.namedItem('auth-currentPassword');
    const submittedCurrentPw =
      pwInput instanceof HTMLInputElement ? pwInput.value : currentPassword;
    const email = parseIdentifier(values.email);
    const phone = parseIdentifier(values.phone);
    const next = {
      firstName: values.firstName.trim(),
      lastName: values.lastName.trim(),
      email: email?.kind === 'email' ? email.value : undefined,
      phone: phone?.kind === 'phone' ? phone.value : undefined,
    };
    const invalid: Partial<Record<keyof CustomerProfile | 'currentPassword', string>> = {
      firstName: next.firstName ? undefined : 'Enter your first name.',
      lastName: next.lastName ? undefined : 'Enter your last name.',
      email: next.email ? undefined : 'Enter a valid email address.',
      phone: next.phone ? undefined : 'Enter a valid Tanzanian mobile number.',
      currentPassword:
        !preview && contactChanged && !submittedCurrentPw
          ? 'Enter your current password to change contact details.'
          : undefined,
    };
    setErrors(invalid);
    if (Object.values(invalid).some(Boolean)) {
      requestAnimationFrame(() =>
        form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus(),
      );
      return;
    }
    if (fail) {
      setIsError(true);
      setNotice('Your changes couldn’t be saved. Try again later.');
      return;
    }
    if (preview) {
      setSaved({ ...saved, ...next });
      setEditing(false);
      setIsError(false);
      setNotice('Preview details updated for this visit.');
      return;
    }

    setSaving(true);
    setNotice('');
    try {
      const res = await callCustomerApi<{
        customer: {
          firstName: string;
          lastName: string;
          email: string | null;
          phone: string | null;
          emailVerified: boolean;
          phoneVerified: boolean;
        };
        pendingVerification?: { maskedDestination: string };
      }>('/account/profile', {
        method: 'PATCH',
        body: {
          firstName: next.firstName,
          lastName: next.lastName,
          email: next.email,
          phone: next.phone,
          ...(contactChanged ? { currentPassword: submittedCurrentPw } : {}),
        },
      });

      setCurrentPassword('');
      if (!res.ok || !res.data) {
        setIsError(true);
        setNotice(res.errorMessage ?? 'Your changes couldn’t be saved. Try again later.');
        return;
      }

      setSaved({
        firstName: res.data.customer.firstName,
        lastName: res.data.customer.lastName,
        email: res.data.customer.email ?? undefined,
        phone: (res.data.customer.phone as CustomerProfile['phone']) ?? undefined,
        emailVerified: res.data.customer.emailVerified,
        phoneVerified: res.data.customer.phoneVerified,
      });
      setEditing(false);
      setIsError(false);

      if (res.data.pendingVerification) {
        router.push('/verify?returnTo=/account/profile');
        router.refresh();
        return;
      }

      setNotice('Personal details updated.');
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="account-form-page">
      <header className="account-section-heading">
        <p>Manage the contact details associated with your account.</p>
        {!isEditing && (
          <button type="button" className="account-outline" onClick={beginEditing}>
            Edit Details
          </button>
        )}
      </header>
      {notice && (
        <p className="account-feedback" role={isError ? 'alert' : 'status'}>
          {notice}
        </p>
      )}
      {!isEditing ? (
        <dl className="account-readout">
          <div>
            <dt>First name</dt>
            <dd>{saved.firstName}</dd>
          </div>
          <div>
            <dt>Last name</dt>
            <dd>{saved.lastName}</dd>
          </div>
          <div>
            <dt>Email address</dt>
            <dd>
              {saved.email || '—'}{' '}
              {!preview && saved.email && (
                <small style={{ marginInlineStart: 8 }}>
                  ({saved.emailVerified ? 'Verified' : 'Unverified'})
                  {!saved.emailVerified && (
                    <button
                      type="button"
                      className="account-text"
                      style={{ marginInlineStart: 8 }}
                      disabled={saving}
                      onClick={() => requestChannelVerify('email')}
                    >
                      Verify email
                    </button>
                  )}
                </small>
              )}
            </dd>
          </div>
          <div>
            <dt>Mobile number</dt>
            <dd>
              {saved.phone || '—'}{' '}
              {!preview && saved.phone && (
                <small style={{ marginInlineStart: 8 }}>
                  ({saved.phoneVerified ? 'Verified' : 'Unverified'})
                  {!saved.phoneVerified && (
                    <button
                      type="button"
                      className="account-text"
                      style={{ marginInlineStart: 8 }}
                      disabled={saving}
                      onClick={() => requestChannelVerify('phone')}
                    >
                      Verify mobile
                    </button>
                  )}
                </small>
              )}
            </dd>
          </div>
        </dl>
      ) : (
        <form ref={form} noValidate method="post" className="account-form" onSubmit={save}>
          <div className="checkout-fields">
            <DraftField
              {...field('firstName')}
              label="First name"
              autoComplete="given-name"
              required
            />
            <DraftField
              {...field('lastName')}
              label="Last name"
              autoComplete="family-name"
              required
            />
            <DraftField
              {...field('email')}
              label="Email address"
              type="email"
              autoComplete="email"
              required
            />
            <DraftField
              {...field('phone')}
              label="Mobile number"
              type="tel"
              autoComplete="tel"
              required
            />
          </div>
          {!preview && contactChanged && (
            <AuthField
              field="currentPassword"
              password
              label="Current password (required to change contact details)"
              autoComplete="current-password"
              error={errors.currentPassword}
            />
          )}
          <p>
            Changes to verified contact details require password confirmation and a verification
            code before replacing your active contact address.
          </p>
          <div className="account-form-actions">
            <button type="submit" className="shopping-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save Changes'} <ArrowRight size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="account-outline"
              disabled={saving}
              onClick={() => {
                setEditing(false);
                setNotice('');
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

const passwordFields = [
  ['current', 'Current password', 'current-password'],
  ['password', 'New password', 'new-password'],
  ['confirm', 'Confirm new password', 'new-password'],
] as const;
type PasswordField = (typeof passwordFields)[number][0];

export function AccountSecurity({
  busy = false,
  preview = false,
  sessions = [],
}: {
  busy?: boolean;
  preview?: boolean;
  sessions?: readonly CustomerDeviceSession[];
}) {
  const router = useRouter();
  const [errors, setErrors] = useState<Partial<Record<PasswordField, string>>>({});
  const [notice, setNotice] = useState('');
  const [isError, setIsError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [activeSessions, setActiveSessions] = useState<readonly CustomerDeviceSession[]>(sessions);
  const [sessionNotice, setSessionNotice] = useState('');
  const form = useRef<HTMLFormElement>(null);

  const isBusy = busy || submitting;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBusy) return;
    const currentForm = event.currentTarget;
    const [current, password, confirm] = passwordFields.map(
      ([id]) => (currentForm.elements.namedItem(`auth-${id}`) as HTMLInputElement).value,
    );
    const invalid = {
      current: current ? undefined : 'Enter your current password.',
      password:
        passwordIssue(password) ??
        (current && current === password
          ? 'Choose a password different from your current one.'
          : undefined),
      confirm: matchingPasswordIssue(password, confirm),
    };
    setErrors(invalid);
    setNotice('');
    setIsError(false);
    if (Object.values(invalid).some(Boolean)) {
      requestAnimationFrame(() =>
        form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus(),
      );
      return;
    }

    if (preview) {
      currentForm.reset();
      setNotice('Preview password format checked.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await callCustomerApi('/auth/customer/password/change', {
        method: 'POST',
        body: {
          currentPassword: current,
          newPassword: password,
        },
      });
      currentForm.reset();
      if (!res.ok) {
        setIsError(true);
        setNotice(res.errorMessage ?? 'Unable to update your password.');
        return;
      }
      setIsError(false);
      setNotice('Your password has been updated and other sessions have been signed out.');
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function revokeSession(session: CustomerDeviceSession) {
    if (preview || isBusy) return;
    setSubmitting(true);
    setSessionNotice('');
    try {
      const res = await callCustomerApi(`/account/security/sessions/${session.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        if (session.isCurrent) {
          router.push('/login');
          router.refresh();
          return;
        }
        setActiveSessions(curr => curr.filter(item => item.id !== session.id));
        setSessionNotice('Session revoked.');
      } else {
        setSessionNotice(res.errorMessage ?? 'Unable to revoke session.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function revokeAllDevices() {
    if (preview || isBusy) return;
    setSubmitting(true);
    try {
      const res = await callCustomerApi('/auth/customer/logout-all', {
        method: 'POST',
        body: {},
      });
      if (res.ok) {
        router.push('/login');
        router.refresh();
      } else {
        setSessionNotice(res.errorMessage ?? 'Unable to sign out of all devices.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 36 }}>
      <section className="account-form-page">
        <header className="account-section-heading">
          <div>
            <h2>Change password</h2>
            <p>Use a passphrase you can remember or let your password manager generate one.</p>
          </div>
        </header>
        <form
          className="account-form account-security-form"
          ref={form}
          noValidate
          method="post"
          onSubmit={submit}
        >
          {passwordFields.map(([field, label, autoComplete]) => (
            <AuthField
              key={field}
              field={field}
              label={label}
              autoComplete={autoComplete}
              password
              error={errors[field]}
              hint={
                field === 'password'
                  ? `Use ${minimumPasswordLength}–${maximumPasswordLength} characters.`
                  : undefined
              }
            />
          ))}
          {notice && (
            <p className="account-feedback" role={isError ? 'alert' : 'status'}>
              {notice}
            </p>
          )}
          {isBusy && (
            <p className="shopping-sr-only" role="status">
              Updating password…
            </p>
          )}
          <button type="submit" className="shopping-primary" disabled={isBusy} aria-busy={isBusy}>
            {isBusy ? 'Updating password…' : 'Update Password'}{' '}
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        </form>
      </section>

      {!preview && (
        <section className="account-form-page" aria-labelledby="active-sessions-heading">
          <header className="account-section-heading">
            <div>
              <h2 id="active-sessions-heading">Active sessions</h2>
              <p>Devices currently signed in to your JerseyTZ account.</p>
            </div>
            {activeSessions.length > 0 && (
              <button
                type="button"
                className="account-outline"
                disabled={isBusy}
                onClick={revokeAllDevices}
              >
                Sign out of all devices
              </button>
            )}
          </header>
          {sessionNotice && (
            <p className="account-feedback" role="status">
              {sessionNotice}
            </p>
          )}
          {activeSessions.length === 0 ? (
            <p>No active sessions recorded.</p>
          ) : (
            <ul className="account-addresses">
              {activeSessions.map(item => (
                <li key={item.id} className="account-address">
                  <header>
                    <h3>{item.deviceLabel}</h3>
                    {item.isCurrent && <span>Current session</span>}
                  </header>
                  <p>
                    Last active: {item.lastActivityAt.slice(0, 16).replace('T', ' ')} UTC
                    {item.ipAddress ? ` · IP ${item.ipAddress}` : ''}
                  </p>
                  <div className="account-address-actions">
                    <button
                      type="button"
                      className="account-text"
                      disabled={isBusy}
                      onClick={() => revokeSession(item)}
                    >
                      {item.isCurrent ? 'Sign Out This Device' : 'Revoke Session'}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

export function AccountPreferences({
  preferences,
  preview,
}: {
  preferences: CustomerPreferences;
  preview: boolean;
}) {
  const router = useRouter();
  const [values, setValues] = useState(preferences);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  async function savePreferences(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (preview) {
      setNotice('Preview preferences updated for this visit.');
      return;
    }
    if (saving) return;
    setSaving(true);
    setNotice('');
    try {
      const res = await callCustomerApi('/account/preferences', {
        method: 'PATCH',
        body: values,
      });
      if (res.ok) {
        setNotice('Communication preferences saved.');
        router.refresh();
      } else {
        setNotice(res.errorMessage ?? 'Unable to save preferences right now.');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="account-form-page">
      <header className="account-section-heading">
        <div>
          <h2>Make it yours</h2>
          <p>Choose which JerseyTZ updates you’d like to receive.</p>
        </div>
      </header>
      <form className="account-form" onSubmit={savePreferences}>
        <fieldset className="account-preferences">
          <legend>Marketing emails</legend>
          {(Object.keys(marketingOptions) as (keyof CustomerPreferences)[]).map(key => (
            <label key={key}>
              <input
                type="checkbox"
                checked={values[key]}
                onChange={event => {
                  setValues({ ...values, [key]: event.target.checked });
                  setNotice('');
                }}
              />{' '}
              {marketingOptions[key]}
            </label>
          ))}
        </fieldset>
        <p>
          Order confirmations and account security messages are sent separately from marketing
          emails.
        </p>
        {notice && (
          <p className="account-feedback" role="status">
            {notice}
          </p>
        )}
        <button type="submit" className="shopping-primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save Preferences'} <ArrowRight size={16} aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}
