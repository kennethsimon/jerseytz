'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, Bell, ChevronDown, ChevronRight, ChevronsLeft, ChevronsRight, Menu, Search, X } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { navigation } from '../lib/navigation';
import type { PreviewAccess } from '../lib/access';

const preferenceKey = 'jerseytz-admin-sidebar-collapsed-v1';
const preferenceEvent = 'jerseytz-admin-sidebar';
function subscribe(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(preferenceEvent, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(preferenceEvent, callback);
  };
}
function readPreference() {
  try { return localStorage.getItem(preferenceKey) === 'true'; } catch { return false; }
}

function findActiveNavHref(path: string): string | undefined {
  let best: string | undefined;
  for (const group of navigation) {
    for (const item of group.items) {
      if (!item.href) continue;
      const matches = item.href === '/admin'
        ? path === '/admin'
        : path === item.href || path.startsWith(item.href + '/');
      if (matches && (!best || item.href.length > best.length)) {
        best = item.href;
      }
    }
  }
  return best;
}

function Navigation({ path, collapsed = false, close }: { path: string; collapsed?: boolean; close?: () => void }) {
  const [closedGroups, setClosedGroups] = useState<string[]>([]);
  const activeHref = findActiveNavHref(path);
  return <nav className="admin-navigation" aria-label="Administration">
    {navigation.map(({ label, items }) => {
      const visible = collapsed || !closedGroups.includes(label);
      return <section key={label} className="admin-nav-group" aria-label={label}>
        {!collapsed && <button className="admin-nav-heading" type="button" aria-expanded={visible} onClick={() => {
          setClosedGroups(previous => visible ? [...previous, label] : previous.filter(group => group !== label));
        }}>{label}<ChevronDown size={13} aria-hidden="true" /></button>}
        {visible && <ul>{items.map(({ href, label, icon: Icon }) => <li key={label}>
          {href ? <Link href={href} className="admin-nav-link" aria-current={href === activeHref ? 'page' : undefined} aria-label={label} title={collapsed ? label : undefined} onNavigate={close}>
            <Icon aria-hidden="true" /><span>{label}</span>
          </Link> : <span className="admin-nav-link" aria-disabled="true" title={`${label} · Planned module`}>
            <Icon aria-hidden="true" /><span>{label}<span className="admin-sr-only">, planned module</span></span>
          </span>}
        </li>)}</ul>}
      </section>;
    })}
  </nav>;
}

function Wordmark() {
  return <Link className="admin-brand" href="/admin" aria-label="JerseyTZ admin home">
    <span className="admin-brand-mark" aria-hidden="true">J<span>.</span></span>
    <span className="admin-brand-name"><strong>JerseyTZ<span>.</span></strong><small>Store management</small></span>
  </Link>;
}

export function AdminShell({ staff, storefrontUrl, children }: { staff: PreviewAccess; storefrontUrl: string; children: ReactNode }) {
  const path = usePathname();
  const activeHref = findActiveNavHref(path);
  const activeGroup = navigation.find(group => group.items.some(item => item.href === activeHref));
  const activePage = activeGroup?.items.find(item => item.href === activeHref);
  const stored = useSyncExternalStore(subscribe, readPreference, () => false);
  const [override, setOverride] = useState<boolean>();
  const collapsed = override ?? stored;
  const drawer = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLDialogElement>(null);
  const notifications = useRef<HTMLDialogElement>(null);

  function toggleSidebar() {
    const next = !collapsed;
    try {
      localStorage.setItem(preferenceKey, String(next));
      window.dispatchEvent(new Event(preferenceEvent));
    } catch { setOverride(next); }
  }

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !event.repeat &&
        !document.querySelector('dialog[open]')) {
        event.preventDefault();
        search.current?.showModal();
      }
    }
    document.addEventListener('keydown', handleShortcut);
    return () => document.removeEventListener('keydown', handleShortcut);
  }, []);

  return <div className="admin-shell" data-collapsed={collapsed || undefined}>
    <a className="admin-skip" href="#admin-main">Skip to main content</a>
    <aside className="admin-sidebar">
      <div className="admin-sidebar-brand"><Wordmark /></div>
      <Navigation path={path} collapsed={collapsed} />
      <div className="admin-sidebar-bottom">
        <button type="button" className="admin-collapse" onClick={toggleSidebar} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}<span>{collapsed ? 'Expand' : 'Collapse sidebar'}</span>
        </button>
        <div className="admin-sidebar-account"><span className="admin-avatar" aria-hidden="true">P</span><span><strong>{staff.name}</strong><small>{staff.roleLabel}</small></span></div>
      </div>
    </aside>

    <div className="admin-workspace">
      <header className="admin-top">
        <div className="admin-top-start">
          <button type="button" className="admin-icon admin-mobile-toggle" aria-label="Open navigation" aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}><Menu size={20} /></button>
          <nav aria-label="Breadcrumb" className="admin-breadcrumb"><span>{activeGroup?.label ?? 'Workspace'}</span><ChevronRight size={13} aria-hidden="true" /><strong aria-current="page">{activePage?.label ?? 'Overview'}</strong></nav>
        </div>
        <div className="admin-top-actions">
          <button type="button" className="admin-top-search" aria-label="Search admin" aria-haspopup="dialog" onClick={() => search.current?.showModal()}><Search size={16} /><span>Search admin</span><kbd>⌘ K</kbd></button>
          <button type="button" className="admin-icon" aria-label="Notifications" aria-haspopup="dialog" onClick={() => notifications.current?.showModal()}><Bell size={18} /></button>
          <a className="admin-view-store" href={storefrontUrl}>View store<ArrowUpRight size={14} aria-hidden="true" /></a>
          <details className="admin-profile" onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
          }} onKeyDown={event => {
            if (event.key === 'Escape' && event.currentTarget.open) {
              event.currentTarget.open = false;
              event.currentTarget.querySelector('summary')?.focus();
            }
          }}>
            <summary aria-label="Administrator profile" title="Administrator profile"><span className="admin-avatar" aria-hidden="true">P</span><ChevronDown size={13} aria-hidden="true" /></summary>
            <div className="admin-profile-menu"><strong>{staff.name}</strong><p>Staff sign-in is unavailable in this preview.</p><a href={storefrontUrl}>View store <ArrowUpRight size={14} /></a></div>
          </details>
        </div>
      </header>
      <main className="admin-main" id="admin-main">{children}</main>
    </div>

    <dialog className="admin-drawer" ref={drawer} aria-label="Admin navigation" onClick={event => { if (event.target === event.currentTarget) drawer.current?.close(); }}>
      <div className="admin-drawer-inner">
        <div className="admin-drawer-heading"><Wordmark /><button className="admin-icon" aria-label="Close navigation" onClick={() => drawer.current?.close()}><X size={19} /></button></div>
        <Navigation path={path} close={() => drawer.current?.close()} />
      </div>
    </dialog>
    <dialog className="admin-dialog" ref={search} aria-labelledby="admin-search-title" onClick={event => { if (event.target === event.currentTarget) search.current?.close(); }}>
      <div className="admin-dialog-body"><div><h2 id="admin-search-title">Search admin</h2><button type="button" className="admin-icon" aria-label="Close search" onClick={() => search.current?.close()}><X size={18} /></button></div>
        <p>Search will be available once administrative records are connected.</p>
        <Link href="/admin" onNavigate={() => search.current?.close()}>Go to Overview <ChevronRight size={15} aria-hidden="true" /></Link>
      </div>
    </dialog>
    <dialog className="admin-dialog" ref={notifications} aria-labelledby="admin-notification-title" onClick={event => { if (event.target === event.currentTarget) notifications.current?.close(); }}>
      <div className="admin-dialog-body"><div><h2 id="admin-notification-title">Notifications</h2><button type="button" className="admin-icon" aria-label="Close notifications" onClick={() => notifications.current?.close()}><X size={18} /></button></div><p>Live notifications are unavailable. Check Needs attention for the preview operational summary.</p></div>
    </dialog>
  </div>;
}
