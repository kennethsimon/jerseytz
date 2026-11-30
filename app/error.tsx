'use client';

import { Action } from '../components/support/SupportPage';

export default function StorefrontError({ retry }: { retry: () => void }) {
  return <div className="shell support-recovery">
    <p className="support-kicker">Storefront unavailable</p>
    <h1 className="support-retry-title">This page couldn’t load.</h1>
    <p>Try opening the page again or continue browsing jerseys.</p>
    <div className="support-actions">
      <button className="support-button" type="button" onClick={retry}>Try again</button>
      <Action href="/shop" label="Explore jerseys" />
      <Action href="/help" label="Help Center" />
    </div>
  </div>;
}
