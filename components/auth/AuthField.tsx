'use client';

import { useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';

type Props = Pick<InputHTMLAttributes<HTMLInputElement>, 'type' | 'autoComplete' | 'inputMode' | 'maxLength' | 'placeholder'> & {
  field: string; label: string; error?: string; hint?: string; password?: boolean;
};

export function AuthField({ field, label, error, hint, password, ...attributes }: Props) {
  const [visible, setVisible] = useState(false);
  const id = `auth-${field}`;
  const describedBy = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ');
  const Icon = visible ? EyeOff : Eye;

  return <div className="auth-field">
    <label htmlFor={id}>{label}</label>
    <div className={password ? 'auth-password' : undefined}>
      <input {...attributes} id={id} required
        type={password ? (visible ? 'text' : 'password') : attributes.type ?? 'text'}
        spellCheck={false} autoCapitalize={attributes.autoComplete === 'given-name' || attributes.autoComplete === 'family-name' ? 'words' : 'none'}
        aria-invalid={!!error} aria-describedby={describedBy || undefined} />
      {password && <button className="auth-visibility" type="button" aria-controls={id}
        aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`} onClick={() => setVisible(current => !current)}>
        <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
      </button>}
    </div>
    {error && <p className="auth-error" id={`${id}-error`}>{error}</p>}
    {hint && <p className="auth-hint" id={`${id}-hint`}>{hint}</p>}
  </div>;
}
