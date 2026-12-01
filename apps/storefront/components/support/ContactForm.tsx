'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { parseIdentifier } from '../../lib/auth/validation';
import { contactSubjects } from '../../lib/support/contact';

const fields = ['full-name', 'email', 'phone', 'subject', 'order-reference', 'message'] as const;
type Field = typeof fields[number];

export function ContactForm() {
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [validated, setValidated] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = fields.map(field => form.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(`#contact-${field}`)?.value.trim() ?? '');
    const [name, email, phone, subject, , message] = values;
    const issues: typeof errors = {};
    if (!name) issues['full-name'] = 'Enter your full name.';
    if (parseIdentifier(email)?.kind !== 'email') issues.email = 'Enter a valid email address.';
    if (phone && parseIdentifier(phone)?.kind !== 'phone') issues.phone = 'Enter a Tanzanian mobile number, such as 0712 345 678.';
    if (!contactSubjects.some(option => option === subject)) issues.subject = 'Choose a subject.';
    if (!message) issues.message = 'Enter a message.';
    setErrors(issues);
    const first = fields.find(field => issues[field]);
    setValidated(!first);
    if (first) form.querySelector<HTMLElement>(`#contact-${first}`)?.focus();
  }

  function field(id: Field, label: string, control: (props: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode) {
    const inputId = `contact-${id}`;
    const errorId = `${inputId}-error`;
    return <div className="support-field">
      <label htmlFor={inputId}>{label}</label>
      {control({ id: inputId, 'aria-invalid': errors[id] ? true : undefined, 'aria-describedby': errors[id] ? errorId : undefined })}
      {errors[id] && <p className="support-field-error" id={errorId}>{errors[id]}</p>}
    </div>;
  }

  // Controls have no names so a non-hydrated submit cannot serialize personal details into a URL.
  return <form className="support-contact-form" noValidate autoComplete="off" onSubmit={submit} onChange={() => setValidated(false)} aria-labelledby="contact-form-title" aria-describedby="contact-availability">
    <h2 id="contact-form-title">Contact form</h2>
    <p id="contact-availability" className="support-notice">Sending is currently unavailable. You can check the form fields below.</p>
    <div className="support-form-grid">
      {field('full-name', 'Full name', props => <input {...props} required maxLength={100} />)}
      {field('email', 'Email address', props => <input {...props} type="email" required maxLength={254} />)}
      {field('phone', 'Mobile number (optional)', props => <input {...props} type="tel" maxLength={30} />)}
      {field('subject', 'Subject', props => <select {...props} required defaultValue=""><option value="" disabled>Choose a subject</option>{contactSubjects.map(subject => <option key={subject}>{subject}</option>)}</select>)}
    </div>
    {field('order-reference', 'Order reference (optional)', props => <input {...props} maxLength={50} />)}
    {field('message', 'Message', props => <textarea {...props} rows={5} required maxLength={2000} />)}
    <button className="support-button" type="submit">Check details</button>
    <div role="status">{validated && <p>Form checks passed. Sending is unavailable and your details stayed on this page.</p>}</div>
  </form>;
}
