import type { ReactNode } from 'react';

export function OrderDetailLayout({ main, sidebar }: { main: ReactNode; sidebar: ReactNode }) {
  return (
    <div className="catalog-editor-grid">
      <div className="catalog-form-main">{main}</div>
      <aside className="catalog-form-side">{sidebar}</aside>
    </div>
  );
}
