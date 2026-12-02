'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { accountHref, accountSections, type AccountSection } from '../../lib/account/routes';
import { callCustomerApi } from '../../lib/auth/browser-client';

export function AccountNav({ section, preview }: { section: AccountSection; preview: boolean }) {
  const router = useRouter();
  const details = useRef<HTMLDetailsElement>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 820px)');
    function sync() {
      if (details.current) details.current.open = !mobile.matches;
    }
    sync();
    mobile.addEventListener('change', sync);
    return () => mobile.removeEventListener('change', sync);
  }, [section]);

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await callCustomerApi('/auth/customer/logout', { method: 'POST', body: {} });
    } finally {
      router.push('/login');
      router.refresh();
    }
  }

  return (
    <aside className="account-aside">
      <details open ref={details}>
        <summary>
          <span>
            Account menu <strong>{accountSections[section].label}</strong>
          </span>
          <ChevronDown size={17} aria-hidden="true" />
        </summary>
        <nav
          className="account-nav"
          aria-label="Account navigation"
          onClick={event => {
            if (
              event.target instanceof Element &&
              event.target.closest('a') &&
              window.matchMedia('(max-width: 820px)').matches &&
              details.current
            ) {
              details.current.open = false;
            }
          }}
        >
          {Object.entries(accountSections).map(([key, item]) => (
            <Link
              key={key}
              href={accountHref(key as AccountSection, preview)}
              aria-current={section === key ? 'page' : undefined}
            >
              {item.label}
            </Link>
          ))}
          {preview ? (
            <Link href="/login" className="account-signout">
              Sign Out
            </Link>
          ) : (
            <button
              type="button"
              className="account-signout"
              disabled={signingOut}
              onClick={handleSignOut}
              style={{ textAlign: 'left', background: 'none', border: 0, cursor: 'pointer' }}
            >
              {signingOut ? 'Signing out…' : 'Sign Out'}
            </button>
          )}
        </nav>
      </details>
    </aside>
  );
}
