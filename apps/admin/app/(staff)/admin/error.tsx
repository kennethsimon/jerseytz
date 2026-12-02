'use client';

import Link from 'next/link';
import { CircleAlert } from 'lucide-react';

export default function AdminError({ retry }: { retry: () => void }) {
  return (
    <div className="admin-overview">
      <header className="admin-page-heading">
        <div><h1>This workspace couldn’t load</h1><p>Try again or return to the overview.</p></div>
      </header>
      <section className="admin-panel catalog-section" aria-label="Workspace recovery">
        <p><CircleAlert size={18} aria-hidden="true" /> The requested view is temporarily unavailable.</p>
        <div className="catalog-actions">
          <button type="button" className="catalog-button catalog-primary" onClick={retry}>Try again</button>
          <Link href="/admin" className="catalog-button">Return to overview</Link>
        </div>
      </section>
    </div>
  );
}
