'use client';

export default function AdminError({ retry }: { retry: () => void }) {
  return <div className="admin-overview">
    <header className="admin-page-heading"><div><h1>Overview</h1><p>The dashboard couldn’t load.</p></div></header>
    <section className="admin-panel admin-empty"><h2>Check the data connection</h2><p>Try loading the overview again.</p>
      <button type="button" className="admin-button" onClick={retry}>Try again</button>
    </section>
  </div>;
}
