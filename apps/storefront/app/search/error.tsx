'use client';

import Link from 'next/link';

export default function SearchError({ reset }: { reset: () => void }) {
  return <div className="shell shop-page dedicated-search-page">
    <div className="shop-empty">
      <h1>Search is unavailable.</h1>
      <p>Try again or browse the catalogue.</p>
      <button className="shop-dark-button" type="button" onClick={reset}>Try Again</button>
      <Link className="jersey-search-text" href="/shop">Explore Jerseys</Link>
    </div>
  </div>;
}
