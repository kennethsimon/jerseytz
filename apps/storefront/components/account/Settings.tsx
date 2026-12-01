'use client';

import { useRef, useState, type FormEvent } from 'react';
import { ArrowRight } from 'lucide-react';
import { matchingPasswordIssue, maximumPasswordLength, minimumPasswordLength, parseIdentifier, passwordIssue } from '../../lib/auth/validation';
import { marketingOptions, type CustomerPreferences, type CustomerProfile } from '../../lib/account/model';
import { AuthField } from '../auth/AuthField';
import { DraftField } from '../checkout/DraftField';

export function AccountProfile({ profile, preview, editing = false, fail = false }: {
  profile: CustomerProfile; preview: boolean; editing?: boolean; fail?: boolean;
}) {
  const [saved, setSaved] = useState(profile);
  const [values, setValues] = useState({ ...profile, email: profile.email ?? '', phone: String(profile.phone ?? '') });
  const [isEditing, setEditing] = useState(editing);
  const [notice, setNotice] = useState('');
  const [errors, setErrors] = useState<Partial<Record<keyof CustomerProfile, string>>>({});
  const form = useRef<HTMLFormElement>(null);

  function field(name: keyof CustomerProfile) {
    return {
      name, submitName: false, value: values[name], error: errors[name],
      onChange: (value: string) => { setValues(current => ({ ...current, [name]: value })); setErrors(current => ({ ...current, [name]: undefined })); },
    };
  }

  function beginEditing() {
    setNotice('');
    setErrors({});
    setValues({ ...saved, email: saved.email ?? '', phone: saved.phone ?? '' });
    setEditing(true);
    requestAnimationFrame(() => form.current?.querySelector('input')?.focus());
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = parseIdentifier(values.email);
    const phone = parseIdentifier(values.phone);
    const next = {
      firstName: values.firstName.trim(), lastName: values.lastName.trim(),
      email: email?.kind === 'email' ? email.value : undefined,
      phone: phone?.kind === 'phone' ? phone.value : undefined,
    };
    const invalid = {
      firstName: next.firstName ? undefined : 'Enter your first name.',
      lastName: next.lastName ? undefined : 'Enter your last name.',
      email: next.email ? undefined : 'Enter a valid email address.',
      phone: next.phone ? undefined : 'Enter a valid Tanzanian mobile number.',
    };
    setErrors(invalid);
    if (Object.values(invalid).some(Boolean)) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus());
      return;
    }
    if (!preview || fail) { setNotice('Your changes couldn’t be saved. Try again later.'); return; }
    setSaved(next);
    setEditing(false);
    setNotice('Preview details updated for this visit.');
  }

  return <section className="account-form-page">
    <header className="account-section-heading"><p>Manage the contact details associated with your account.</p>
      {!isEditing && <button type="button" className="account-outline" onClick={beginEditing}>Edit Details</button>}</header>
    {notice && <p className="account-feedback" role={fail ? 'alert' : 'status'}>{notice}</p>}
    {!isEditing ? <dl className="account-readout">
      <div><dt>First name</dt><dd>{saved.firstName}</dd></div><div><dt>Last name</dt><dd>{saved.lastName}</dd></div>
      <div><dt>Email address</dt><dd>{saved.email || '—'}</dd></div><div><dt>Mobile number</dt><dd>{saved.phone || '—'}</dd></div>
    </dl> : <form ref={form} noValidate method="post" className="account-form" onSubmit={save}>
      <div className="checkout-fields">
        <DraftField {...field('firstName')} label="First name" autoComplete="given-name" required />
        <DraftField {...field('lastName')} label="Last name" autoComplete="family-name" required />
        <DraftField {...field('email')} label="Email address" type="email" autoComplete="email" required />
        <DraftField {...field('phone')} label="Mobile number" type="tel" autoComplete="tel" required />
      </div>
      <p>Changes to verified contact details will require verification when the account service is available.</p>
      <div className="account-form-actions"><button type="submit" className="shopping-primary">Save Changes <ArrowRight size={16} aria-hidden="true" /></button>
        <button type="button" className="account-outline" onClick={() => { setEditing(false); setNotice(''); }}>Cancel</button></div>
    </form>}
  </section>;
}

const passwordFields = [
  ['current', 'Current password', 'current-password'],
  ['password', 'New password', 'new-password'],
  ['confirm', 'Confirm new password', 'new-password'],
] as const;
type PasswordField = typeof passwordFields[number][0];

export function AccountSecurity({ busy = false }: { busy?: boolean }) {
  const [errors, setErrors] = useState<Partial<Record<PasswordField, string>>>({});
  const [notice, setNotice] = useState('');
  const form = useRef<HTMLFormElement>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const [current, password, confirm] = passwordFields.map(([id]) =>
      (event.currentTarget.elements.namedItem(`auth-${id}`) as HTMLInputElement).value);
    const invalid = {
      current: current ? undefined : 'Enter your current password.',
      password: passwordIssue(password) ?? (current && current === password ? 'Choose a password different from your current one.' : undefined),
      confirm: matchingPasswordIssue(password, confirm),
    };
    setErrors(invalid);
    setNotice('');
    if (Object.values(invalid).some(Boolean)) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus());
      return;
    }
    event.currentTarget.reset();
    setNotice('Password format checked. Password changes are unavailable.');
  }

  return <section className="account-form-page">
    <header className="account-section-heading"><div><h2>Change password</h2><p>Use a passphrase you can remember or let your password manager generate one.</p></div></header>
    <form className="account-form account-security-form" ref={form} noValidate method="post" onSubmit={submit}>
      {passwordFields.map(([field, label, autoComplete]) => <AuthField key={field} field={field} label={label} autoComplete={autoComplete}
        password error={errors[field]} hint={field === 'password' ? `Use ${minimumPasswordLength}–${maximumPasswordLength} characters.` : undefined} />)}
      {notice && <p className="account-feedback" role="status">{notice}</p>}
      {busy && <p className="shopping-sr-only" role="status">Updating password…</p>}
      <button type="submit" className="shopping-primary" disabled={busy} aria-busy={busy}>
        {busy ? 'Updating password…' : 'Update Password'} <ArrowRight size={16} aria-hidden="true" />
      </button>
    </form>
  </section>;
}

export function AccountPreferences({ preferences, preview }: { preferences: CustomerPreferences; preview: boolean }) {
  const [values, setValues] = useState(preferences);
  const [notice, setNotice] = useState('');
  return <section className="account-form-page">
    <header className="account-section-heading"><div><h2>Make it yours</h2><p>Choose which JerseyTZ updates you’d like to receive.</p></div></header>
    <form className="account-form" onSubmit={event => {
      event.preventDefault();
      setNotice(preview ? 'Preview preferences updated for this visit.' : 'Preference saving is unavailable.');
    }}>
      <fieldset className="account-preferences">
        <legend>Marketing emails</legend>
        {(Object.keys(marketingOptions) as (keyof CustomerPreferences)[]).map(key => <label key={key}>
          <input type="checkbox" checked={values[key]} onChange={event => {
            setValues({ ...values, [key]: event.target.checked }); setNotice('');
          }} /> {marketingOptions[key]}
        </label>)}
      </fieldset>
      <p>Order confirmations and account security messages are sent separately from marketing emails.</p>
      {notice && <p className="account-feedback" role="status">{notice}</p>}
      <button type="submit" className="shopping-primary">Save Preferences <ArrowRight size={16} aria-hidden="true" /></button>
    </form>
  </section>;
}
