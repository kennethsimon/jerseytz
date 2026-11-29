import type { HTMLInputAutoCompleteAttribute } from 'react';
import type { Draft } from '../../lib/checkout/model';

export function DraftField({ name, label, value, onChange, error, required, type = 'text', autoComplete, placeholder, hint, multiline }: {
  name: Exclude<keyof Draft, 'coordinates'>; label: string; value: string; onChange: (value: string) => void;
  error?: string; required?: boolean; type?: 'text' | 'email' | 'tel'; autoComplete?: HTMLInputAutoCompleteAttribute;
  placeholder?: string; hint?: string; multiline?: boolean;
}) {
  const id = `checkout-${name}`;
  const description = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ');
  const props = { id, name, value, required, autoComplete, placeholder, 'aria-invalid': !!error, 'aria-describedby': description || undefined };

  return <div className="checkout-field">
    <label htmlFor={id}>{label}{!required && <span> (optional)</span>}</label>
    {multiline
      ? <textarea {...props} rows={2} maxLength={250} onChange={event => onChange(event.target.value)} />
      : <input {...props} type={type} maxLength={type === 'tel' ? 30 : 150} onChange={event => onChange(event.target.value)} />}
    {error && <p className="checkout-error" id={`${id}-error`}>{error}</p>}
    {hint && <p id={`${id}-hint`} className="checkout-help">{hint}</p>}
  </div>;
}
