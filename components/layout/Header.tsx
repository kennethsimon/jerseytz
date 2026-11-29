import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Heart, Menu, Search, ShoppingBag, UserRound, X } from 'lucide-react';
import { authHref } from '../../lib/auth/routes';
import { currency } from '../../lib/catalogue';

export type Panel = 'search' | null;
export type Info = 'Our Story' | 'Help Center' | 'Contact' | 'Account Policies' | 'Language' | 'Payment Information' | 'Social Media';

const links = [
  ['National Teams', '/shop/national-teams'], ['Club Jerseys', '/shop/club-jerseys'], ['Retro Jerseys', '/shop/retro-jerseys'],
  ['New Arrivals', '/shop/new-arrivals'], ['Collections', '/shop/collections'],
];

export function Header({ panel, pathname, count, bagCount, onBag, onPanel, onInfo }: {
  panel: Panel;
  pathname: string;
  count: number;
  bagCount: number;
  onBag: () => void;
  onPanel: (panel: Panel) => void;
  onInfo: (title: Info) => void;
}) {
  const [dropdown, setDropdown] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const dropdownArea = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!dropdown) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !dropdownArea.current?.contains(event.target)) setDropdown(false);
    }
    function closeWithEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setDropdown(false);
        toggle.current?.focus();
      }
    }
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeWithEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeWithEscape);
    };
  }, [dropdown]);

  function shop() {
    setDropdown(false);
    drawer.current?.close();
    onPanel(null);
  }

  return (
    <header className="site-header">
      <a className="skip-link" href="#main">Skip to content</a>
      <div className="utility">
        <div className="shell utility-content">
          <span>Football jerseys in Tanzania</span>
          <div>
            <button onClick={() => onInfo('Our Story')}>Our Story</button>
            <button onClick={() => onInfo('Help Center')}>Help Center</button>
            <button onClick={() => onInfo('Contact')}>Contact</button>
            <button className="utility-language" aria-label="Language" onClick={() => onInfo('Language')}>EN / SW <ChevronDown size={12} /></button>
            <span>{currency}</span>
          </div>
        </div>
      </div>
      <div className="shell navigation">
        <button className="icon mobile-trigger" aria-label="Open navigation" onClick={() => drawer.current?.showModal()}><Menu /></button>
        <Link className="wordmark" href="/" onClick={shop} aria-label="JerseyTZ home">JERSEY<strong>TZ</strong><span>.</span></Link>
        <nav className="desktop-nav" aria-label="Main navigation">
          <div className="dropdown" ref={dropdownArea}>
            <button className="nav-toggle" ref={toggle} aria-expanded={dropdown} aria-controls="jersey-links" onClick={() => setDropdown(!dropdown)}>Jerseys <ChevronDown size={13} /></button>
            <div className="dropdown-menu" id="jersey-links" hidden={!dropdown}><Link href="/shop" onClick={shop}>All Jerseys</Link>{links.slice(0, 3).map(([label, href]) => <Link key={label} href={href} onClick={shop}>{label}</Link>)}</div>
          </div>
          {links.map(([label, href]) => <Link key={label} href={href} onClick={shop}>{label}</Link>)}
        </nav>
        <div className="nav-actions">
          <button className="icon" aria-label="Search" aria-expanded={panel === 'search'} onClick={() => onPanel(panel === 'search' ? null : 'search')}><Search /></button>
          <Link href="/wishlist" className="icon" aria-label={`Wishlist, ${count} saved`} aria-current={pathname === '/wishlist' ? 'page' : undefined} onClick={shop}><Heart />{count > 0 && <span className="count">{count}</span>}</Link>
          <Link className="icon account-action" href={authHref('login', pathname)} aria-label="Customer account" onClick={shop}><UserRound /></Link>
          <Link href="/bag" className="icon" aria-label={`Shopping bag, ${bagCount} ${bagCount === 1 ? 'item' : 'items'}`} onClick={onBag}><ShoppingBag /><span className="count bag-count">{bagCount}</span></Link>
        </div>
      </div>
      <dialog className="mobile-drawer" ref={drawer} aria-labelledby="menu-title" onClick={event => { if (event.target === event.currentTarget) drawer.current?.close(); }}>
        <div className="drawer-content">
          <div className="drawer-heading"><h2 id="menu-title">Shop JerseyTZ</h2><button className="icon" aria-label="Close navigation" onClick={() => drawer.current?.close()}><X /></button></div>
          <nav aria-label="Mobile navigation"><Link href="/shop" onClick={shop}>All Jerseys</Link>{links.map(([label, href]) => <Link key={label} href={href} onClick={shop}>{label}</Link>)}</nav>
          <div className="drawer-utility">
            {(['Our Story', 'Help Center', 'Contact', 'Customer Account', 'Language'] as const).map(label => label === 'Customer Account'
              ? <Link key={label} href={authHref('login', pathname)} onClick={shop}>{label}</Link>
              : <button key={label} onClick={() => { drawer.current?.close(); onInfo(label); }}>{label}</button>
            )}
            <span>{currency}</span>
          </div>
        </div>
      </dialog>
    </header>
  );
}
