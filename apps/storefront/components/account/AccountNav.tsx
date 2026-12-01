'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import { accountHref, accountSections, type AccountSection } from '../../lib/account/routes';

export function AccountNav({ section, preview }: { section: AccountSection; preview: boolean }) {
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 820px)');
    function sync() { if (details.current) details.current.open = !mobile.matches; }
    sync();
    mobile.addEventListener('change', sync);
    return () => mobile.removeEventListener('change', sync);
  }, [section]);

  return <aside className="account-aside">
    <details open ref={details}>
      <summary><span>Account menu <strong>{accountSections[section].label}</strong></span><ChevronDown size={17} aria-hidden="true" /></summary>
      <nav className="account-nav" aria-label="Account navigation" onClick={event => {
        if (event.target instanceof Element && event.target.closest('a') && window.matchMedia('(max-width: 820px)').matches && details.current) {
          details.current.open = false;
        }
      }}>
        {Object.entries(accountSections).map(([key, item]) => <Link key={key}
          href={accountHref(key as AccountSection, preview)} aria-current={section === key ? 'page' : undefined}>
          {item.label}
        </Link>)}
        {preview && <Link href="/login" className="account-signout">Sign Out</Link>}
      </nav>
    </details>
  </aside>;
}
