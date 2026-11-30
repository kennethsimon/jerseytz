import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Heart, Menu, Search, ShoppingBag, UserRound, X } from 'lucide-react';
import { currency } from '../../lib/catalogue';
import { editorialRoutes } from '../../lib/storefront-config';

const links = [
  ['National Teams', '/shop/national-teams'], ['Club Jerseys', '/shop/club-jerseys'], ['Retro Jerseys', editorialRoutes['retro-jerseys']],
  ['New Arrivals', editorialRoutes['new-arrivals']], ['Collections', editorialRoutes.collections],
];

const utilityLinks = [['Our Story', '/our-story'], ['Help Center', '/help'], ['Contact', '/contact']] as const;
const mobileLinks = [...utilityLinks, ['Delivery', '/delivery'], ['Returns and exchanges', '/returns'],
  ['Size guide', '/size-guide'], ['Payment information', '/payment-information'], ['Customer Account', '/account']] as const;

export function Header({ searchOpen, pathname, count, bagCount, onSearch, onLanguage }: {
  searchOpen: boolean;
  pathname: string;
  count: number;
  bagCount: number;
  onSearch: (trigger: HTMLButtonElement) => void;
  onLanguage: () => void;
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
  }

  return (
    <header className="site-header">
      <a className="skip-link" href="#main">Skip to content</a>
      <div className="utility">
        <div className="shell utility-content">
          <span>Football jerseys in Tanzania</span>
          <div>
            {utilityLinks.map(([label, href]) => <Link href={href} key={href} aria-current={pathname === href ? 'page' : undefined}>{label}</Link>)}
            <button className="utility-language" aria-label="Language" onClick={onLanguage}>EN / SW <ChevronDown size={12} /></button>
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
            <div className="dropdown-menu" id="jersey-links" hidden={!dropdown}><Link href="/shop" onClick={shop}>All Jerseys</Link>{links.slice(0, 3).map(([label, href]) => <Link key={label} href={href} aria-current={pathname === href ? 'page' : undefined} onClick={shop}>{label}</Link>)}</div>
          </div>
          {links.map(([label, href]) => <Link key={label} href={href} aria-current={pathname === href ? 'page' : undefined} onClick={shop}>{label}</Link>)}
        </nav>
        <div className="nav-actions">
          <button className="icon" aria-label="Search" aria-haspopup="dialog" aria-expanded={searchOpen} aria-controls={searchOpen ? 'jersey-search-dialog' : undefined} onClick={event => { shop(); onSearch(event.currentTarget); }}><Search /></button>
          <Link href="/wishlist" className="icon" aria-label={`Wishlist, ${count} saved`} aria-current={pathname === '/wishlist' ? 'page' : undefined} onClick={shop}><Heart />{count > 0 && <span className="count">{count}</span>}</Link>
          <Link className="icon account-action" href="/account" aria-label="Customer account" onClick={shop}><UserRound /></Link>
          <Link href="/bag" className="icon" aria-label={`Shopping bag, ${bagCount} ${bagCount === 1 ? 'item' : 'items'}`}><ShoppingBag /><span className="count bag-count">{bagCount}</span></Link>
        </div>
      </div>
      <dialog className="mobile-drawer" ref={drawer} aria-labelledby="menu-title" onClick={event => { if (event.target === event.currentTarget) drawer.current?.close(); }}>
        <div className="drawer-content">
          <div className="drawer-heading"><h2 id="menu-title">Shop JerseyTZ</h2><button className="icon" aria-label="Close navigation" onClick={() => drawer.current?.close()}><X /></button></div>
          <nav aria-label="Mobile navigation"><Link href="/shop" onClick={shop}>All Jerseys</Link>{links.map(([label, href]) => <Link key={label} href={href} aria-current={pathname === href ? 'page' : undefined} onClick={shop}>{label}</Link>)}</nav>
          <div className="drawer-utility">
            {mobileLinks.map(([label, href]) => <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined} onClick={shop}>{label}</Link>)}
            <button onClick={() => { shop(); onLanguage(); }}>Language</button>
            <span>{currency}</span>
          </div>
        </div>
      </dialog>
    </header>
  );
}
