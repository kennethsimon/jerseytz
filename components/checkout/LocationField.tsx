'use client';

import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { LocationOption } from '../../lib/checkout/tanzania';

export function LocationField({ id, label, value, options, onChange, placeholder, error, disabled, required }: {
  id: string; label: string; value: string; options: readonly LocationOption[];
  onChange: (value: string) => void; placeholder: string; error?: string; disabled?: boolean; required?: boolean;
}) {
  const selected = options.find(option => option.id === value);
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const matches = options.filter(option => option.label.toLowerCase().includes((query ?? '').trim().toLowerCase()));
  const listId = `${id}-options`;
  const activeId = active >= 0 && active < matches.length ? `${listId}-${active}` : undefined;

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  function show() {
    setQuery(null);
    setActive(-1);
    setOpen(true);
  }

  function pick(option: LocationOption) {
    onChange(option.id);
    setOpen(false);
  }

  return <div className="checkout-field checkout-location">
    <label htmlFor={id}>{label}{!required && <span> (optional)</span>}</label>
    <div className="checkout-combobox">
      <input id={id} type="text" role="combobox" autoComplete="off" aria-autocomplete="list"
        aria-controls={listId} aria-expanded={open && !disabled} aria-activedescendant={open ? activeId : undefined}
        aria-required={required} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined}
        value={(open && !disabled ? query : null) ?? selected?.label ?? ''} placeholder={placeholder} disabled={disabled}
        onFocus={event => { show(); event.currentTarget.select(); }} onClick={() => { if (!open) show(); }} onBlur={() => setOpen(false)}
        onChange={event => { setQuery(event.target.value); setActive(-1); setOpen(true); }}
        onKeyDown={event => {
          if (event.key === 'Escape' && open) {
            event.preventDefault();
            setOpen(false);
          } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!open) { show(); return; }
            if (matches.length) {
              setActive(index => event.key === 'ArrowDown' ? Math.min(index + 1, matches.length - 1) : Math.max(index - 1, 0));
            }
          } else if (event.key === 'Enter' && open) {
            event.preventDefault();
            if (matches[active]) pick(matches[active]);
            else if (matches.length === 1) pick(matches[0]);
          }
        }} />
      <ChevronDown size={16} aria-hidden="true" />
      <div className="checkout-options" hidden={!open || disabled}>
        <ul id={listId} role="listbox" aria-label={label}>
          {matches.map((option, index) => <li key={option.id} id={`${listId}-${index}`} role="option"
            aria-selected={option.id === value} data-active={index === active || undefined}
            onPointerDown={event => { if (event.pointerType === 'mouse') event.preventDefault(); }}
            onMouseDown={event => event.preventDefault()} onClick={() => pick(option)}>{option.label}</li>)}
        </ul>
        {!matches.length && <p role="status">No matches found.</p>}
      </div>
    </div>
    {selected && !required && <button className="checkout-clear checkout-link" type="button" onClick={() => onChange('')}>Clear {label.toLowerCase()}</button>}
    {error && <p className="checkout-error" id={`${id}-error`}>{error}</p>}
  </div>;
}
