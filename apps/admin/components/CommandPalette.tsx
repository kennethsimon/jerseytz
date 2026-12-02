'use client';

import { useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import Link from 'next/link';
import { ArrowRight, Search, X } from 'lucide-react';

export type Command = { title: string; subtitle: string; href: string };

export function CommandPalette({
  dialog,
  commands,
  restoreFocus,
}: {
  dialog: RefObject<HTMLDialogElement | null>;
  commands: readonly Command[];
  restoreFocus: () => void;
}) {
  const [query, setQuery] = useState('');
  const navigating = useRef(false);
  const term = query.trim().toLowerCase();
  const results = commands
    .filter(
      command =>
        !term ||
        command.title.toLowerCase().includes(term) ||
        command.subtitle.toLowerCase().includes(term),
    )
    .slice(0, 12);

  function keydown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.currentTarget.close();
      return;
    }
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLAnchorElement>('[data-command]'),
    );
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement && term && items.length) {
      event.preventDefault();
      items[0].click();
      return;
    }
    if (!['ArrowDown', 'ArrowUp'].includes(event.key) || !items.length) return;
    const index = items.findIndex(item => item === event.target);
    if (index < 0 && !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    if (event.key === 'ArrowUp' && index === 0) {
      event.currentTarget.querySelector('input')?.focus();
      return;
    }
    items[
      event.key === 'ArrowDown'
        ? Math.min(index + 1, items.length - 1)
        : index < 0
          ? items.length - 1
          : index - 1
    ]?.focus();
  }

  return (
    <dialog
      ref={dialog}
      className="admin-dialog admin-command"
      aria-labelledby="admin-command-title"
      onKeyDown={keydown}
      onClose={() => {
        setQuery('');
        if (!navigating.current) restoreFocus();
        navigating.current = false;
      }}
      onClick={event => {
        if (event.target === event.currentTarget) dialog.current?.close();
      }}
    >
      <div className="admin-command-inner">
        <header>
          <h2 id="admin-command-title">Quick jump</h2>
          <button
            className="admin-icon"
            type="button"
            aria-label="Close search"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <label className="admin-command-input">
          <Search size={18} aria-hidden="true" />
          <span className="admin-sr-only">Search admin destinations</span>
          <input
            autoFocus
            type="search"
            value={query}
            placeholder="Find a workspace or setting…"
            onChange={event => setQuery(event.target.value)}
          />
        </label>
        <p className="admin-sr-only" role="status">
          {results.length ? `${results.length} destinations available` : 'No matching destinations'}
        </p>
        <ul className="admin-command-results" aria-label="Admin destinations">
          {results.map(result => (
            <li key={result.href}>
              <Link
                data-command=""
                href={result.href}
                onNavigate={() => {
                  navigating.current = true;
                  dialog.current?.close();
                }}
              >
                <span>
                  <strong>{result.title}</strong>
                  <small>{result.subtitle}</small>
                </span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </li>
          ))}
          {!results.length && (
            <li className="admin-command-empty">No destinations match your search.</li>
          )}
        </ul>
        <footer>
          <span>↑ ↓ Navigate</span>
          <span>↵ Open</span>
          <span>Esc Close</span>
        </footer>
      </div>
    </dialog>
  );
}
