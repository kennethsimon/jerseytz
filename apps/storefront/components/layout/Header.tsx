import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Heart, Menu, Search, ShoppingBag, UserRound, X } from 'lucide-react';
import { currency } from '../../lib/catalogue';
import type { PublicStorefrontCms } from '../../lib/local-cms';
import { editorialRoutes } from '../../lib/storefront-config';

const defaultLinks = [
  ['National Teams', '/shop/national-teams'], ['Club Jerseys', '/shop/club-jerseys'], ['Retro Jerseys', editorialRoutes['retro-jerseys']],
  ['New Arrivals', editorialRoutes['new-arrivals']], ['Collections', editorialRoutes.collections],
] as const;

const defaultUtilityLinks = [['Our Story', '/our-story'], ['Help Center', '/help'], ['Contact', '/contact']] as const;
const defaultMobileLinks = [...defaultUtilityLinks, ['Delivery', '/delivery'], ['Returns and exchanges', '/returns'],
  ['Size guide', '/size-guide'], ['Payment information', '/payment-information'], ['Customer Account', '/account']] as const;

export function Header({ searchOpen, pathname, count, bagCount, onSearch, onLanguage, cms }: {
  searchOpen: boolean;
  pathname: string;
  count: number;
  bagCount: number;
  onSearch: (trigger: HTMLButtonElement) => void;
  onLanguage: () => void;
  cms?: PublicStorefrontCms;
}) {
  const [dropdown, setDropdown] = useState(false);
  const [annIndex, setAnnIndex] = useState(0);
  const [annPaused, setAnnPaused] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const dropdownArea = useRef<HTMLDivElement>(null);

  const announcements = cms?.announcements ?? [];
  const rotateEnabled = cms?.settings.announcementMode === 'rotate' && announcements.length > 1;

  useEffect(() => {
    if (!rotateEnabled || annPaused) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = setInterval(() => setAnnIndex(i => (i + 1) % announcements.length), 6000);
    return () => clearInterval(id);
  }, [rotateEnabled, annPaused, announcements.length]);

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

  const mainLinks = cms?.navigation.headerMain.length
    ? cms.navigation.headerMain.filter(i => i.visible).map(i => [i.label, i.href, i.openInNewTab] as const)
    : defaultLinks.map(([l, h]) => [l, h, false] as const);
  const utilityLinks = cms?.navigation.headerUtility.length
    ? cms.navigation.headerUtility.filter(i => i.visible).map(i => [i.label, i.href] as const)
    : defaultUtilityLinks;
  const mobileLinks = cms?.navigation.mobileLinks.length
    ? cms.navigation.mobileLinks.filter(i => i.visible).map(i => [i.label, i.href] as const)
    : defaultMobileLinks;

  const activeAnn = announcements[annIndex % Math.max(1, announcements.length)];
  const logoPrimary = cms?.settings.logoPrimary || 'JERSEY';
  const logoAccent = cms?.settings.logoAccent || 'TZ';
  const utilityTagline = cms?.settings.utilityTagline || 'Football jerseys in Tanzania';

  return (
    <header className="site-header">
      <a className="skip-link" href="#main">Skip to content</a>
      {activeAnn && (
        <div
          role="region"
          aria-label="Store announcement"
          onMouseEnter={() => setAnnPaused(true)}
          onMouseLeave={() => setAnnPaused(false)}
          onFocus={() => setAnnPaused(true)}
          onBlur={() => setAnnPaused(false)}
          style={{
            background: activeAnn.treatment === 'accent' ? 'var(--red, #c81e1e)' : activeAnn.treatment === 'neutral' ? 'var(--surface, #f5f5f5)' : '#0e0e0e',
            color: activeAnn.treatment === 'neutral' ? '#0e0e0e' : '#ffffff',
            fontSize: 12,
            fontWeight: 600,
            padding: '7px 0',
            textAlign: 'center',
          }}
        >
          <div className="shell">
            <span>{activeAnn.message}</span>
            {activeAnn.linkLabel && activeAnn.linkHref && (
              <Link href={activeAnn.linkHref} style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: 3, marginInlineStart: 8 }}>
                {activeAnn.linkLabel}
              </Link>
            )}
          </div>
        </div>
      )}
      <div className="utility">
        <div className="shell utility-content">
          <span>{utilityTagline}</span>
          <div>
            {utilityLinks.map(([label, href]) => <Link href={href} key={`${label}-${href}`} aria-current={pathname === href ? 'page' : undefined}>{label}</Link>)}
            <button className="utility-language" aria-label="EN / SW language" onClick={onLanguage}>EN / SW <ChevronDown size={12} aria-hidden="true" /></button>
            <span>{currency}</span>
          </div>
        </div>
      </div>
      <div className="shell navigation">
        <button className="icon mobile-trigger" aria-label="Open navigation" onClick={() => drawer.current?.showModal()}><Menu /></button>
        <Link className="wordmark" href="/" onClick={shop} aria-label={`${cms?.settings.storeName || 'JerseyTZ'} home`}>{logoPrimary}<strong>{logoAccent}</strong><span>.</span></Link>
        <nav className="desktop-nav" aria-label="Main navigation">
          <div className="dropdown" ref={dropdownArea}>
            <button className="nav-toggle" ref={toggle} aria-expanded={dropdown} aria-controls="jersey-links" onClick={() => setDropdown(!dropdown)}>Jerseys <ChevronDown size={13} /></button>
            <div className="dropdown-menu" id="jersey-links" data-open={dropdown ? '' : undefined} inert={!dropdown}>
              <Link href="/shop" onClick={shop}>All Jerseys</Link>
              {mainLinks.slice(0, 3).map(([label, href]) => <Link key={label} href={href} aria-current={pathname === href ? 'page' : undefined} onClick={shop}>{label}</Link>)}
            </div>
          </div>
          {mainLinks.map(([label, href, newTab]) => (
            newTab
              ? <a key={label} href={href} target="_blank" rel="noopener noreferrer" onClick={shop}>{label}</a>
              : <Link key={label} href={href} aria-current={pathname === href ? 'page' : undefined} onClick={shop}>{label}</Link>
          ))}
        </nav>
        <div className="nav-actions">
          <button className="icon" aria-label="Search" aria-haspopup="dialog" aria-expanded={searchOpen} aria-controls={searchOpen ? 'jersey-search-dialog' : undefined} onClick={event => { shop(); onSearch(event.currentTarget); }}><Search /></button>
          <Link href="/wishlist" className="icon" aria-label={`Wishlist, ${count} saved`} aria-current={pathname === '/wishlist' ? 'page' : undefined} onClick={shop}><Heart />{count > 0 && <span className="count">{count}</span>}</Link>
          <Link className="icon account-action" href="/account" aria-label="Customer account" onClick={shop}><UserRound /></Link>
          <Link href="/bag" className="icon" aria-label={`Shopping bag, ${bagCount} ${bagCount === 1 ? 'item' : 'items'}`}><ShoppingBag /><span key={bagCount} className="count bag-count" aria-hidden="true">{bagCount}</span></Link>
        </div>
      </div>
      <dialog className="mobile-drawer" ref={drawer} aria-labelledby="menu-title" onClick={event => { if (event.target === event.currentTarget) drawer.current?.close(); }}>
        <div className="drawer-content">
          <div className="drawer-heading"><h2 id="menu-title">Shop {cms?.settings.storeName || 'JerseyTZ'}</h2><button className="icon" aria-label="Close navigation" onClick={() => drawer.current?.close()}><X /></button></div>
          <nav aria-label="Mobile navigation"><Link href="/shop" onClick={shop}>All Jerseys</Link>{mainLinks.map(([label, href]) => <Link key={label} href={href} aria-current={pathname === href ? 'page' : undefined} onClick={shop}>{label}</Link>)}</nav>
          <div className="drawer-utility">
            {mobileLinks.map(([label, href]) => <Link key={`${label}-${href}`} href={href} aria-current={pathname === href ? 'page' : undefined} onClick={shop}>{label}</Link>)}
            <button onClick={() => { shop(); onLanguage(); }}>Language</button>
            <span>{currency}</span>
          </div>
        </div>
      </dialog>
    </header>
  );
}
