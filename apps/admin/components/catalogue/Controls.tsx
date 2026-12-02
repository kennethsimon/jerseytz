'use client';

import { useContext, useEffect, useRef, type ReactNode } from 'react';
import { useModalDialog } from '../useModalDialog';
import Link from 'next/link';
import { ArrowLeft, ImageOff, X } from 'lucide-react';
import type { Media, Status } from '../../lib/catalogue/model';

import { BackendCatalogueContext } from './catalogue-context';

export const statusLabels: Record<Status, string> = {
  active: 'Active',
  draft: 'Draft',
  archived: 'Archived',
};

export function StatusMark({ status }: { status: Status }) {
  return (
    <span
      className="admin-status"
      data-tone={status === 'active' ? 'success' : status === 'draft' ? 'warning' : 'neutral'}
    >
      <i aria-hidden="true" />
      {statusLabels[status]}
    </span>
  );
}

export function PageHeading({
  title,
  description,
  back,
  actions,
}: {
  title: string;
  description?: string;
  back?: { href: string; label: string };
  actions?: ReactNode;
}) {
  return (
    <header className="admin-page-heading catalog-heading">
      <div>
        {back && (
          <Link className="catalog-back" href={back.href}>
            <ArrowLeft size={15} aria-hidden="true" />
            {back.label}
          </Link>
        )}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="catalog-actions">{actions}</div>}
    </header>
  );
}
export function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="admin-panel catalog-section">
      <header>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </header>
      {children}
    </section>
  );
}
export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="catalog-field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="catalog-check">
      <input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} />
      {label}
    </label>
  );
}
export function StatusSelect({
  value,
  onChange,
}: {
  value: Status;
  onChange: (value: Status) => void;
}) {
  return (
    <Field label="Status">
      <select value={value} onChange={event => onChange(event.target.value as Status)}>
        {Object.entries(statusLabels).map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
    </Field>
  );
}
export function Amount({
  label,
  value,
  onChange,
  optional = false,
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  optional?: boolean;
}) {
  return (
    <Field label={label}>
      <input
        type="number"
        min="0"
        step="1"
        max="1000000000"
        required={!optional}
        value={value === null || Number.isNaN(value) ? '' : value}
        onChange={event =>
          onChange(event.target.value === '' && optional ? null : event.target.valueAsNumber)
        }
      />
    </Field>
  );
}
export function thumbnailSrc(media: Media, assets: readonly string[]) {
  if (!media.key.startsWith('/')) return `/admin-api/catalogue/media/${media.key}`;
  return assets.includes(media.key)
    ? '/admin-api/catalogue/media/local?' + new URLSearchParams({ asset: media.key })
    : undefined;
}
export function Thumbnail({
  media,
  assets,
  decorative = true,
}: {
  media?: Media;
  assets: readonly string[];
  decorative?: boolean;
}) {
  const backend = useContext(BackendCatalogueContext);
  const src =
    media &&
    (backend
      ? media.key.startsWith('/images/')
        ? media.key
        : '/api/v1/media/public/' + encodeURIComponent(media.key)
      : thumbnailSrc(media, assets));
  return (
    <span className="catalog-thumb">
      {src ? (
        <img src={src} alt={decorative ? '' : (media?.alt ?? '')} loading="lazy" />
      ) : (
        <ImageOff size={17} aria-hidden="true" />
      )}
    </span>
  );
}

export function ConfirmDialog({
  title,
  children,
  action,
  danger,
  cancel,
  confirm,
  pending,
}: {
  title: string;
  children: ReactNode;
  action: string;
  danger?: boolean;
  cancel: () => void;
  confirm: () => void;
  pending?: boolean;
}) {
  const dialog = useModalDialog();
  return (
    <dialog
      className="admin-dialog catalog-dialog"
      ref={dialog}
      aria-labelledby="catalog-dialog-title"
      onCancel={event => {
        event.preventDefault();
        if (!pending) cancel();
      }}
    >
      <div className="admin-dialog-body">
        <div>
          <h2 id="catalog-dialog-title">{title}</h2>
          <button
            className="admin-icon"
            type="button"
            onClick={cancel}
            disabled={pending}
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>
        {children}
        <footer className="catalog-actions">
          <button type="button" className="catalog-button" onClick={cancel} disabled={pending}>
            Cancel
          </button>
          <button
            type="button"
            className={`catalog-button ${danger ? 'catalog-danger' : 'catalog-primary'}`}
            disabled={pending}
            aria-busy={pending}
            onClick={confirm}
          >
            {action}
          </button>
        </footer>
      </div>
    </dialog>
  );
}

export function useUnsavedChanges(dirty: boolean) {
  const allow = useRef(false);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (allow.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    const leave = (event: Event) => {
      const next = event as Event & { destination?: { url: string }; cancelable: boolean };
      if (
        allow.current ||
        !next.cancelable ||
        !next.destination ||
        next.destination.url === window.location.href
      )
        return;
      const url = new URL(next.destination.url);
      if (
        url.origin === location.origin &&
        url.pathname !== location.pathname &&
        !window.confirm('Leave this page and discard unsaved changes?')
      )
        event.preventDefault();
    };
    const link = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (
        !allow.current &&
        target instanceof HTMLAnchorElement &&
        !target.target &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.shiftKey &&
        new URL(target.href).pathname !== location.pathname &&
        !window.confirm('Leave this page and discard unsaved changes?')
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', warn);
    if (navigation) navigation.addEventListener('navigate', leave);
    else document.addEventListener('click', link, { capture: true });
    return () => {
      window.removeEventListener('beforeunload', warn);
      if (navigation) navigation.removeEventListener('navigate', leave);
      else document.removeEventListener('click', link, { capture: true });
    };
  }, [dirty]);
  return allow;
}
