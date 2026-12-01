'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Copy, Eye, EyeOff, Heart,
  Image as ImageIcon, Lock, Menu, Monitor, PanelRightClose, PanelRightOpen,
  Plus, Redo2, RotateCcw, Search, ShoppingBag, Smartphone, Tablet, Trash2,
  Undo2, UploadCloud, UserRound,
} from 'lucide-react';
import type { Catalogue } from '../../lib/catalogue/model';
import { formatPrice } from '../../lib/commerce';
import { STORE_TIMEZONE, type DiscountsState } from '../../lib/discounts/model';
import { effectiveFlashSaleStatus, type MarketingState } from '../../lib/marketing/model';
import type { OrdersState } from '../../lib/orders/model';
import {
  resolveActiveAnnouncements,
  type HomepageSection,
  type MediaCategory,
  type StorefrontCmsState,
} from '../../lib/storefront/model';
import { Check, ConfirmDialog, Field, useUnsavedChanges } from '../catalogue/Controls';
import { adminMediaSrc, MediaPickerDialog, useStorefrontMutation } from './MediaAndOverview';

const formatEat = new Intl.DateTimeFormat('en-TZ', { dateStyle: 'short', timeStyle: 'short', timeZone: STORE_TIMEZONE });

const sectionLabels: Record<HomepageSection['type'], string> = {
  hero: 'Hero banner',
  'catalogue-note': 'Storefront note',
  'product-showcase': 'Product showcase',
  collections: 'Popular collections',
  brands: 'Shop by apparel brand',
  'promo-banner': 'Promotional banner',
  'featured-teams': 'Featured teams / clubs',
  'flash-sale': 'Flash sale spotlight',
  'store-benefits': 'Store benefits',
  newsletter: 'Newsletter signup',
};

function createNewSection(type: HomepageSection['type']): HomepageSection {
  const id = `sec-${type}-${Math.random().toString(36).slice(2, 7)}`;
  switch (type) {
    case 'hero':
      return {
        id, type: 'hero', visible: true, eyebrow: 'New Release', headline: 'Built for Matchday.',
        description: 'Explore official club and national kits across Tanzania.',
        desktopImage: '/images/campaign/hero.webp', mobileImage: '/images/campaign/hero-mobile.webp',
        alt: 'Footballer in orange number 10 jersey lining up a shot', focalPoint: { x: 50, y: 50 },
        primaryLabel: 'Shop Jerseys', primaryHref: '/shop', secondaryLabel: '', secondaryHref: '',
        align: 'start', overlay: 'editorial', startAt: null, endAt: null,
      };
    case 'catalogue-note':
      return { id, type: 'catalogue-note', visible: true, text: 'Prices in TZS · Delivery across Tanzania' };
    case 'product-showcase':
      return {
        id, type: 'product-showcase', visible: true, title: 'New Arrivals', subtitle: '',
        selectionMode: 'new-arrivals', category: '', productIds: [], maxItems: 4,
        linkLabel: 'View all jerseys', linkHref: '/shop',
      };
    case 'collections':
      return { id, type: 'collections', visible: true, title: 'Popular Collections', collectionIds: ['clubs', 'national', 'retro', 'lifestyle'] };
    case 'brands':
      return { id, type: 'brands', visible: true, title: 'Shop by Apparel Brand', brandIds: [] };
    case 'promo-banner':
      return {
        id, type: 'promo-banner', visible: true, bannerId: '', eyebrow: 'Featured Campaign',
        headline: 'Every Shirt Tells a Story.', description: 'Personalize your jersey with custom name and number.',
        desktopImage: '/images/campaign/promo.webp', mobileImage: '/images/storefront/promo.webp',
        alt: 'Football jerseys displayed in studio', buttonLabel: 'Explore Kits', buttonHref: '/shop',
        campaignId: '', discountId: '', startAt: null, endAt: null,
      };
    case 'featured-teams':
      return {
        id, type: 'featured-teams', visible: true, teamType: 'club',
        title: 'Featured Clubs', teamIds: [], linkLabel: 'Browse club jerseys', linkHref: '/shop/club-jerseys',
      };
    case 'flash-sale':
      return {
        id, type: 'flash-sale', visible: true, flashSaleId: '', titleOverride: 'Matchday Flash Sale',
        showCountdown: true, buttonLabel: 'Shop Sale',
      };
    case 'store-benefits':
      return {
        id, type: 'store-benefits', visible: true, title: 'Shopping with JerseyTZ',
        items: [
          { id: 'b1', icon: 'truck', title: 'Tanzania-wide delivery', description: 'Quoted delivery across Dar es Salaam, mainland regions and Zanzibar.' },
          { id: 'b2', icon: 'wallet', title: 'TZS pricing', description: 'Clear prices in Tanzanian shillings with itemized printing and delivery.' },
          { id: 'b3', icon: 'shirt', title: 'Jersey personalization', description: 'Optional player or custom name and number printing on eligible kits.' },
          { id: 'b4', icon: 'help', title: 'Dedicated support', description: 'Order tracking and customer support via your JerseyTZ account.' },
        ],
      };
    case 'newsletter':
      return {
        id, type: 'newsletter', visible: true, headline: 'Stay Close to Kickoff.',
        description: 'Receive updates when new club and national kits arrive in stock.',
        buttonLabel: 'Subscribe',
        consentText: 'I agree to receive marketing emails from JerseyTZ and understand I can unsubscribe at any time.',
      };
  }
}

export function HomepageEditorWorkspace({
  initialCms,
  catalogue,
  marketing,
  discounts,
  orders,
}: {
  initialCms: StorefrontCmsState;
  catalogue: Catalogue;
  marketing: MarketingState;
  discounts: DiscountsState;
  orders: OrdersState;
}) {
  const { cms, setCms, pending, feedback, mutate } = useStorefrontMutation(initialCms);
  const [sections, setSections] = useState<HomepageSection[]>(cms.homepageDraft.sections);
  const [history, setHistory] = useState<HomepageSection[][]>([cms.homepageDraft.sections]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<string>(cms.homepageDraft.sections[0]?.id ?? '');
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [mobilePane, setMobilePane] = useState<'sections' | 'preview' | 'settings'>('preview');
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishSummary, setPublishSummary] = useState('Updated homepage sections');
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);
  const [mediaTarget, setMediaTarget] = useState<{ sectionId: string; field: 'desktopImage' | 'mobileImage'; category: MediaCategory } | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  // Proportional responsive frame measurement so Desktop (1240px), Tablet (768px) and Mobile (390px)
  // render at true storefront proportions without ever colliding or overflowing adjacent columns.
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const stageInnerRef = useRef<HTMLDivElement>(null);
  const [availableWidth, setAvailableWidth] = useState(720);
  const [stageHeight, setStageHeight] = useState(900);

  useEffect(() => {
    const wrap = canvasWrapRef.current;
    if (!wrap) return;
    const measureWrap = () => {
      const inner = Math.max(280, wrap.clientWidth - 32);
      setAvailableWidth(inner);
    };
    measureWrap();
    const ro = new ResizeObserver(measureWrap);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [inspectorOpen, mobilePane]);

  useEffect(() => {
    const stage = stageInnerRef.current;
    if (!stage) return;
    const measureStage = () => setStageHeight(stage.scrollHeight || stage.offsetHeight || 800);
    measureStage();
    const ro = new ResizeObserver(measureStage);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [sections, viewport]);

  const unsavedInSession = JSON.stringify(sections) !== JSON.stringify(cms.homepageDraft.sections);
  const differsFromPublished = JSON.stringify(sections) !== JSON.stringify(cms.homepagePublished.sections);
  const allowLeave = useUnsavedChanges(unsavedInSession);

  function pushNextSections(next: HomepageSection[]) {
    const trimmed = history.slice(0, historyIndex + 1);
    const updatedHistory = [...trimmed, structuredClone(next)].slice(-35);
    setHistory(updatedHistory);
    setHistoryIndex(updatedHistory.length - 1);
    setSections(next);
  }

  function undo() {
    if (historyIndex <= 0) return;
    const prev = history[historyIndex - 1];
    setHistoryIndex(historyIndex - 1);
    setSections(structuredClone(prev));
  }

  function redo() {
    if (historyIndex >= history.length - 1) return;
    const next = history[historyIndex + 1];
    setHistoryIndex(historyIndex + 1);
    setSections(structuredClone(next));
  }

  function updateSection(id: string, updater: (sec: HomepageSection) => HomepageSection) {
    pushNextSections(sections.map(s => (s.id === id ? updater(s) : s)));
  }

  function moveSection(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= sections.length) return;
    const copy = [...sections];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    pushNextSections(copy);
  }

  function duplicateSection(index: number) {
    const src = sections[index];
    if (!src) return;
    const clone: HomepageSection = { ...structuredClone(src), id: `${src.id}-copy-${Math.random().toString(36).slice(2, 5)}` };
    const copy = [...sections];
    copy.splice(index + 1, 0, clone);
    pushNextSections(copy);
    setSelectedId(clone.id);
  }

  function removeSection(index: number) {
    if (sections.length <= 1) return;
    const copy = sections.filter((_, i) => i !== index);
    pushNextSections(copy);
    if (selectedId === sections[index].id) {
      setSelectedId(copy[0]?.id ?? '');
    }
  }

  async function handleSaveDraft() {
    const res = await mutate('save-homepage-draft', { sections }, 'Homepage draft saved (public storefront unchanged).');
    if (res.ok) allowLeave.current = false;
    return res;
  }

  async function handlePublish() {
    let currentRev = cms.revision;
    if (unsavedInSession) {
      const saved = await fetch('/admin-api/storefront', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: currentRev, action: 'save-homepage-draft', payload: { sections } }),
      });
      const savedJson = await saved.json();
      if (!saved.ok) {
        setPublishOpen(false);
        return;
      }
      setCms(savedJson.storefront);
      currentRev = savedJson.storefront.revision;
    }
    const pubRes = await fetch('/admin-api/storefront', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: currentRev, action: 'publish-homepage', payload: { summary: publishSummary } }),
    });
    const pubJson = await pubRes.json();
    if (pubRes.ok && pubJson.storefront) {
      setCms(pubJson.storefront);
      allowLeave.current = true;
    }
    setPublishOpen(false);
  }

  const selected = sections.find(s => s.id === selectedId) ?? sections[0];
  const activeAnns = resolveActiveAnnouncements(cms);

  const paidOrderSales = new Map<string, number>();
  for (const ord of orders.orders) {
    if (ord.status !== 'cancelled' && ord.paymentStatus === 'paid') {
      for (const item of ord.items) {
        paidOrderSales.set(item.snapshot.productId, (paidOrderSales.get(item.snapshot.productId) ?? 0) + item.quantity);
      }
    }
  }

  const targetVirtualWidth = viewport === 'mobile' ? 390 : viewport === 'tablet' ? 768 : 1240;
  const scale = Math.min(1, availableWidth / targetVirtualWidth);
  const scaledOuterWidth = Math.floor(targetVirtualWidth * scale);
  const scaledOuterHeight = Math.ceil(stageHeight * scale);
  const isMobileSim = viewport === 'mobile';
  const isTabletSim = viewport === 'tablet';

  return <div className="catalog-listing" style={{ display: 'grid', gap: 12, minWidth: 0 }}>
    {/* Top Visual Editor Toolbar */}
    <header className="admin-panel cms-editor-bar">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
        <Link className="catalog-button" href="/admin/storefront"><ArrowLeft size={14} />Storefront</Link>
        <div style={{ minWidth: 0 }}>
          <strong style={{ fontSize: 14, display: 'block', lineHeight: 1.2 }}>Homepage Visual Editor</strong>
          <div style={{ fontSize: 11, color: 'var(--admin-secondary)', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 2 }}>
            <span className="admin-status" data-tone={differsFromPublished ? 'warning' : 'success'}>
              <i aria-hidden="true" />{differsFromPublished ? (unsavedInSession ? 'Unsaved edits' : 'Draft saved') : `Published (${cms.homepagePublished.revisionReference})`}
            </span>
            <span>Saved {formatEat.format(new Date(cms.homepageDraft.updatedAt))}</span>
          </div>
        </div>
      </div>

      <div className="cms-viewport-switch" role="group" aria-label="Preview viewport">
        <button type="button" aria-pressed={viewport === 'desktop'} onClick={() => setViewport('desktop')} title="Desktop (1240px)">
          <Monitor size={14} />Desktop
        </button>
        <button type="button" aria-pressed={viewport === 'tablet'} onClick={() => setViewport('tablet')} title="Tablet (768px)">
          <Tablet size={14} />Tablet
        </button>
        <button type="button" aria-pressed={viewport === 'mobile'} onClick={() => setViewport('mobile')} title="Mobile (390px)">
          <Smartphone size={14} />Mobile
        </button>
      </div>

      <div className="catalog-actions">
        <button type="button" className="catalog-button" disabled={historyIndex <= 0} onClick={undo} title="Undo" aria-label="Undo"><Undo2 size={14} /></button>
        <button type="button" className="catalog-button" disabled={historyIndex >= history.length - 1} onClick={redo} title="Redo" aria-label="Redo"><Redo2 size={14} /></button>
        <button type="button" className="catalog-button" onClick={() => setInspectorOpen(!inspectorOpen)} title={inspectorOpen ? 'Hide settings panel' : 'Show settings panel'}>
          {inspectorOpen ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
        </button>
        <button type="button" className="catalog-button" disabled={pending || !unsavedInSession} onClick={handleSaveDraft}>
          Save draft
        </button>
        <button type="button" className="catalog-button catalog-primary" disabled={pending || !differsFromPublished} onClick={() => setPublishOpen(true)}>
          <UploadCloud size={15} />Publish
        </button>
      </div>
    </header>

    {feedback}

    {/* Shown ONLY on screens <= 1140px via .cms-mobile-tabs in catalogue.css */}
    <div className="admin-panel catalog-tabs cms-mobile-tabs" aria-label="Editor workspace view">
      <button type="button" aria-pressed={mobilePane === 'sections'} onClick={() => setMobilePane('sections')}>Sections<span>{sections.length}</span></button>
      <button type="button" aria-pressed={mobilePane === 'preview'} onClick={() => setMobilePane('preview')}>Live Canvas</button>
      <button type="button" aria-pressed={mobilePane === 'settings'} onClick={() => { setMobilePane('settings'); setInspectorOpen(true); }}>Section Settings</button>
    </div>

    {/* Three-part Editing Workspace */}
    <div className="cms-editor-grid" data-inspector={inspectorOpen ? 'open' : 'closed'}>
      {/* Left Sidebar: Section Hierarchy */}
      <aside className={`admin-panel cms-pane ${mobilePane !== 'sections' ? 'cms-pane-inactive' : ''}`} style={{ padding: 12, display: 'grid', alignContent: 'start', gap: 9 }}>
        <div className="cms-tree-lock" style={{ paddingBottom: 8, borderBottom: '1px solid var(--admin-line)' }}>
          <span><Lock size={12} /> Header &amp; Utility</span>
          <Link href="/admin/storefront/navigation">Edit menu</Link>
        </div>

        <ul style={{ display: 'grid', gap: 6, minWidth: 0 }}>
          {sections.map((sec, idx) => {
            const active = selected?.id === sec.id;
            const summaryTitle = 'title' in sec && sec.title
              ? sec.title
              : 'headline' in sec && sec.headline
                ? sec.headline.replace(/\n/g, ' ')
                : sectionLabels[sec.type];
            return <li
              key={sec.id}
              className="cms-sec-item"
              data-active={active}
              data-hidden={!sec.visible}
              draggable
              onDragStart={() => setDragIdx(idx)}
              onDragOver={e => e.preventDefault()}
              onDrop={() => {
                if (dragIdx === null || dragIdx === idx) return;
                const copy = [...sections];
                const [item] = copy.splice(dragIdx, 1);
                copy.splice(idx, 0, item);
                pushNextSections(copy);
                setDragIdx(null);
              }}
            >
              <div className="cms-sec-row">
                <button
                  type="button"
                  className="cms-sec-select"
                  onClick={() => { setSelectedId(sec.id); setMobilePane('settings'); setInspectorOpen(true); }}
                >
                  <strong>{summaryTitle}</strong>
                  <small>{sectionLabels[sec.type]}</small>
                </button>
                <div className="cms-mini-actions">
                  <button type="button" className="cms-mini-icon" aria-label="Move up" disabled={idx === 0} onClick={() => moveSection(idx, -1)}><ArrowUp size={13} /></button>
                  <button type="button" className="cms-mini-icon" aria-label="Move down" disabled={idx === sections.length - 1} onClick={() => moveSection(idx, 1)}><ArrowDown size={13} /></button>
                  <button type="button" className="cms-mini-icon" aria-label={sec.visible ? 'Hide section' : 'Show section'} onClick={() => updateSection(sec.id, s => ({ ...s, visible: !s.visible }))}>
                    {sec.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                  </button>
                </div>
              </div>
              {active && (
                <div style={{ display: 'flex', gap: 6, marginTop: 7, paddingTop: 7, borderTop: '1px solid var(--admin-line)' }}>
                  <button type="button" className="catalog-button" style={{ flex: 1, minHeight: 27, padding: '2px 6px', fontSize: 11 }} onClick={() => duplicateSection(idx)}>
                    <Copy size={11} />Duplicate
                  </button>
                  <button type="button" className="catalog-button" style={{ flex: 1, minHeight: 27, padding: '2px 6px', fontSize: 11, color: 'var(--admin-red-text)' }} disabled={sections.length <= 1} onClick={() => removeSection(idx)}>
                    <Trash2 size={11} />Remove
                  </button>
                </div>
              )}
            </li>;
          })}
        </ul>

        <div>
          <button type="button" className="catalog-button" style={{ width: '100%' }} onClick={() => setAddMenuOpen(!addMenuOpen)}>
            <Plus size={14} />Add section
          </button>
          {addMenuOpen && (
            <div style={{ marginTop: 6, border: '1px solid var(--admin-line)', borderRadius: 6, background: '#fff', padding: 5, display: 'grid', gap: 2 }}>
              {(Object.keys(sectionLabels) as HomepageSection['type'][]).map(t => (
                <button key={t} type="button" className="catalog-button" style={{ justifyContent: 'flex-start', border: 0, minHeight: 29 }} onClick={() => {
                  const created = createNewSection(t);
                  pushNextSections([...sections, created]);
                  setSelectedId(created.id);
                  setAddMenuOpen(false);
                }}>{sectionLabels[t]}</button>
              ))}
            </div>
          )}
        </div>

        <button type="button" className="catalog-button" style={{ width: '100%', color: 'var(--admin-secondary)' }} onClick={() => setRestoreConfirmOpen(true)}>
          <RotateCcw size={13} />Restore default layout
        </button>

        <div className="cms-tree-lock" style={{ paddingTop: 8, borderTop: '1px solid var(--admin-line)' }}>
          <span><Lock size={12} /> Site Footer</span>
          <Link href="/admin/storefront/settings">Settings</Link>
        </div>
      </aside>

      {/* Center Canvas: Proportional Auto-Scaled Authentic Storefront Stage */}
      <div ref={canvasWrapRef} className={`cms-canvas-wrap ${mobilePane !== 'preview' ? 'cms-pane-inactive' : ''}`}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, fontSize: 11, color: 'var(--admin-secondary)' }}>
          <span>Live draft preview · {targetVirtualWidth}px {viewport}</span>
          <span>{Math.round(scale * 100)}% scale · Click any section to configure</span>
        </div>

        <div style={{
          width: scaledOuterWidth,
          height: scaledOuterHeight,
          marginInline: 'auto',
          position: 'relative',
          borderRadius: isMobileSim ? 18 : 6,
          overflow: 'hidden',
          boxShadow: '0 10px 30px rgba(0,0,0,0.10)',
          border: '1px solid rgba(0,0,0,0.08)',
          background: '#ffffff',
        }}>
          <div
            ref={stageInnerRef}
            style={{
              width: targetVirtualWidth,
              transform: scale < 1 ? `scale(${scale})` : undefined,
              transformOrigin: 'top left',
              background: '#ffffff',
              color: '#0e0e0e',
              fontFamily: 'var(--font-inter), system-ui, -apple-system, sans-serif',
            }}
          >
            {/* Storefront Announcement Bar */}
            {activeAnns[0] && (
              <div style={{
                padding: '9px 24px',
                textAlign: 'center',
                fontSize: 13,
                fontWeight: 600,
                background: activeAnns[0].treatment === 'accent' ? '#c81e1e' : activeAnns[0].treatment === 'neutral' ? '#f4f4f5' : '#0e0e0e',
                color: activeAnns[0].treatment === 'neutral' ? '#0e0e0e' : '#ffffff',
              }}>
                {activeAnns[0].message}
                {activeAnns[0].linkLabel && <span style={{ textDecoration: 'underline', marginInlineStart: 8 }}>{activeAnns[0].linkLabel}</span>}
              </div>
            )}

            {/* Utility Bar */}
            {!isMobileSim && (
              <div style={{ padding: '8px 40px', background: '#f5f5f5', fontSize: 12, display: 'flex', justifyContent: 'space-between', color: '#52525b' }}>
                <span>{cms.settings.utilityTagline}</span>
                <div style={{ display: 'flex', gap: 18 }}>
                  {cms.navigationPublished.headerUtility.filter(i => i.visible).map(i => <span key={i.id}>{i.label}</span>)}
                  <span>EN / SW</span>
                  <strong>TZS</strong>
                </div>
              </div>
            )}

            {/* Main Storefront Header */}
            <div style={{
              padding: isMobileSim ? '14px 18px' : '18px 40px',
              borderBottom: '1px solid #e5e5e5',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 24,
            }}>
              {isMobileSim && <Menu size={20} />}
              <span style={{ fontWeight: 900, letterSpacing: '-0.04em', fontSize: isMobileSim ? 20 : 24, whiteSpace: 'nowrap' }}>
                {cms.settings.logoPrimary}<strong style={{ color: '#e60032' }}>{cms.settings.logoAccent}</strong>.
              </span>
              {!isMobileSim && (
                <div style={{ display: 'flex', alignItems: 'center', gap: isTabletSim ? 18 : 28, fontSize: 14, fontWeight: 560, whiteSpace: 'nowrap' }}>
                  <span>Jerseys ▾</span>
                  {cms.navigationPublished.headerMain.filter(i => i.visible).slice(0, 5).map(i => <span key={i.id}>{i.label}</span>)}
                </div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, color: '#171717' }}>
                <Search size={18} />
                {!isMobileSim && <Heart size={18} />}
                {!isMobileSim && <UserRound size={18} />}
                <ShoppingBag size={18} />
              </div>
            </div>

            {/* Dynamic Homepage Sections */}
            <div style={{ display: 'grid', gap: isMobileSim ? 32 : 48, paddingBottom: 48 }}>
              {sections.filter(s => s.visible).map(sec => {
                const isSelected = selected?.id === sec.id;
                const selectRing = isSelected
                  ? { boxShadow: 'inset 0 0 0 2px #e60032' }
                  : undefined;
                const padX = isMobileSim ? 18 : 40;

                if (sec.type === 'hero') {
                  const imgSrc = adminMediaSrc(isMobileSim && sec.mobileImage ? sec.mobileImage : sec.desktopImage);
                  const overlayAlpha = sec.overlay === 'strong' ? 0.58 : sec.overlay === 'subtle' ? 0.20 : 0.36;
                  return (
                    <div
                      key={sec.id}
                      onClick={() => setSelectedId(sec.id)}
                      style={{
                        margin: `${isMobileSim ? 14 : 24}px ${padX}px 0`,
                        position: 'relative',
                        minHeight: isMobileSim ? 420 : 540,
                        background: '#18181b',
                        color: '#fff',
                        display: 'flex',
                        alignItems: 'flex-end',
                        padding: isMobileSim ? 24 : 52,
                        cursor: 'pointer',
                        overflow: 'hidden',
                        ...selectRing,
                      }}
                    >
                      {imgSrc && (
                        <img
                          src={imgSrc}
                          alt={sec.alt}
                          style={{
                            position: 'absolute',
                            inset: 0,
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            objectPosition: `${sec.focalPoint.x}% ${sec.focalPoint.y}%`,
                          }}
                        />
                      )}
                      <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(to top, rgba(0,0,0,${overlayAlpha + 0.25}), rgba(0,0,0,${overlayAlpha * 0.4}))` }} />
                      <div style={{ position: 'relative', zIndex: 1, maxWidth: 640, textAlign: sec.align === 'center' ? 'center' : 'left', marginInline: sec.align === 'center' ? 'auto' : 0 }}>
                        {sec.eyebrow && <p style={{ textTransform: 'uppercase', letterSpacing: '0.12em', fontSize: 12, fontWeight: 700, margin: '0 0 8px' }}>{sec.eyebrow}</p>}
                        <h2 style={{ fontSize: isMobileSim ? 38 : 64, fontWeight: 850, lineHeight: 0.96, letterSpacing: '-0.04em', margin: 0 }}>{sec.headline}</h2>
                        {sec.description && <p style={{ margin: '14px 0 22px', fontSize: isMobileSim ? 15 : 18, opacity: 0.94 }}>{sec.description}</p>}
                        <div style={{ display: 'inline-flex', gap: 12, flexWrap: 'wrap' }}>
                          {sec.primaryLabel && (
                            <span style={{ background: '#fff', color: '#0e0e0e', padding: '12px 22px', borderRadius: 999, fontSize: 14, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                              {sec.primaryLabel} <ArrowRight size={15} />
                            </span>
                          )}
                          {sec.secondaryLabel && (
                            <span style={{ border: '1px solid #fff', color: '#fff', padding: '12px 22px', borderRadius: 999, fontSize: 14, fontWeight: 600 }}>
                              {sec.secondaryLabel}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                }

                if (sec.type === 'catalogue-note') {
                  return (
                    <p key={sec.id} onClick={() => setSelectedId(sec.id)} style={{ margin: `-20px ${padX}px 0`, padding: '4px 0', fontSize: 13, color: '#626262', cursor: 'pointer', ...selectRing }}>
                      {sec.text}
                    </p>
                  );
                }

                if (sec.type === 'product-showcase') {
                  let items = catalogue.products.filter(p => p.status === 'active' && p.visible);
                  if (sec.selectionMode === 'category' && sec.category) items = items.filter(p => p.category === sec.category);
                  else if (sec.selectionMode === 'manual') items = sec.productIds.flatMap(id => items.filter(p => p.id === id));
                  else if (sec.selectionMode === 'new-arrivals') items = [...items].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
                  else if (sec.selectionMode === 'best-sellers') {
                    if (paidOrderSales.size > 0) items = [...items].sort((a, b) => (paidOrderSales.get(b.id) ?? 0) - (paidOrderSales.get(a.id) ?? 0));
                    else if (sec.productIds.length > 0) items = sec.productIds.flatMap(id => items.filter(p => p.id === id));
                  }
                  const shown = items.slice(0, Math.max(1, sec.maxItems));
                  return (
                    <section key={sec.id} onClick={() => setSelectedId(sec.id)} style={{ padding: `8px ${padX}px`, cursor: 'pointer', ...selectRing }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 20 }}>
                        <div>
                          <h3 style={{ margin: 0, fontSize: isMobileSim ? 24 : 32, fontWeight: 820, letterSpacing: '-0.03em' }}>{sec.title}</h3>
                          {sec.subtitle && <p style={{ margin: '4px 0 0', fontSize: 14, color: '#626262' }}>{sec.subtitle}</p>}
                        </div>
                        {sec.linkLabel && <span style={{ fontSize: 14, fontWeight: 650 }}>{sec.linkLabel} ↗</span>}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: isMobileSim ? 'repeat(2, 1fr)' : isTabletSim ? 'repeat(2, 1fr)' : 'repeat(4, 1fr)', gap: 18 }}>
                        {shown.map(p => {
                          const pImg = adminMediaSrc(p.media[0]?.key);
                          return (
                            <div key={p.id}>
                              <div style={{ aspectRatio: '4 / 5', background: '#f5f5f5', marginBottom: 10, overflow: 'hidden' }}>
                                {pImg && <img src={pImg} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                              </div>
                              <div style={{ fontSize: 15, fontWeight: 720 }}>{p.name}</div>
                              <div style={{ fontSize: 13, color: '#626262', margin: '2px 0 4px' }}>{p.season} · {p.edition}</div>
                              <strong style={{ fontSize: 15 }}>{formatPrice(p.price)}</strong>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                }

                if (sec.type === 'collections') {
                  const cols = sec.collectionIds.length
                    ? sec.collectionIds.flatMap(id => catalogue.collections.filter(c => c.id === id))
                    : catalogue.collections;
                  return (
                    <section key={sec.id} onClick={() => setSelectedId(sec.id)} style={{ padding: `8px ${padX}px`, cursor: 'pointer', ...selectRing }}>
                      <h3 style={{ margin: '0 0 20px', fontSize: isMobileSim ? 24 : 32, fontWeight: 820, letterSpacing: '-0.03em' }}>{sec.title}</h3>
                      <div style={{ display: 'grid', gridTemplateColumns: isMobileSim ? '1fr' : 'repeat(2, 1fr)', gap: 18 }}>
                        {cols.map(col => {
                          const cImg = adminMediaSrc(col.image?.key);
                          return (
                            <div key={col.id} style={{ position: 'relative', minHeight: isMobileSim ? 230 : 320, background: '#18181b', color: '#fff', padding: 28, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', overflow: 'hidden' }}>
                              {cImg && <img src={cImg} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.76 }} />}
                              <div style={{ position: 'relative', zIndex: 1 }}>
                                <h4 style={{ margin: 0, fontSize: 26, fontWeight: 820 }}>{col.name}</h4>
                                <p style={{ margin: '6px 0 14px', fontSize: 14, opacity: 0.92 }}>{col.description}</p>
                                <span style={{ display: 'inline-block', fontSize: 13, fontWeight: 700, background: '#fff', color: '#111', padding: '8px 16px', borderRadius: 999 }}>
                                  {col.status === 'active' ? 'Explore →' : 'Coming soon'}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                }

                if (sec.type === 'brands') {
                  const brandList = sec.brandIds.length
                    ? sec.brandIds.flatMap(id => catalogue.brands.filter(b => b.id === id))
                    : catalogue.brands.filter(b => b.visible);
                  return (
                    <section key={sec.id} onClick={() => setSelectedId(sec.id)} style={{ padding: `8px ${padX}px`, cursor: 'pointer', ...selectRing }}>
                      <h3 style={{ margin: '0 0 18px', fontSize: isMobileSim ? 22 : 28, fontWeight: 820, letterSpacing: '-0.025em' }}>{sec.title}</h3>
                      <div style={{ display: 'grid', gridTemplateColumns: isMobileSim ? 'repeat(3, 1fr)' : 'repeat(6, 1fr)', gap: 12 }}>
                        {brandList.map(b => {
                          const bImg = adminMediaSrc(b.image?.key);
                          return (
                            <div key={b.id} style={{ border: '1px solid #e5e5e5', padding: 18, display: 'grid', placeItems: 'center', minHeight: 74 }}>
                              {bImg ? <img src={bImg} alt={b.name} style={{ maxHeight: 34, maxWidth: 86 }} /> : <span style={{ fontSize: 13, fontWeight: 600 }}>{b.name}</span>}
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                }

                if (sec.type === 'promo-banner') {
                  const pImg = adminMediaSrc(sec.desktopImage);
                  return (
                    <section key={sec.id} onClick={() => setSelectedId(sec.id)} style={{ margin: `0 ${padX}px`, background: '#0e0e0e', color: '#fff', display: 'grid', gridTemplateColumns: isMobileSim ? '1fr' : '1fr 1.2fr', overflow: 'hidden', cursor: 'pointer', ...selectRing }}>
                      <div style={{ padding: isMobileSim ? 26 : 44, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-start' }}>
                        {sec.eyebrow && <small style={{ textTransform: 'uppercase', letterSpacing: '0.1em', color: '#f87171', fontWeight: 700, marginBottom: 8 }}>{sec.eyebrow}</small>}
                        <h3 style={{ fontSize: isMobileSim ? 30 : 44, fontWeight: 850, margin: '0 0 12px', whiteSpace: 'pre-line', lineHeight: 1.02, letterSpacing: '-0.03em' }}>{sec.headline}</h3>
                        <p style={{ margin: '0 0 20px', fontSize: 15, opacity: 0.86 }}>{sec.description}</p>
                        {sec.buttonLabel && <span style={{ background: '#fff', color: '#111', padding: '11px 20px', borderRadius: 999, fontSize: 14, fontWeight: 700 }}>{sec.buttonLabel} →</span>}
                      </div>
                      <div style={{ minHeight: isMobileSim ? 240 : 340, background: '#27272a', position: 'relative' }}>
                        {pImg && <img src={pImg} alt={sec.alt} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                      </div>
                    </section>
                  );
                }

                if (sec.type === 'featured-teams') {
                  const pool = catalogue.teams.filter(t => t.type === sec.teamType && t.status === 'active');
                  const teams = sec.teamIds.length ? sec.teamIds.flatMap(id => pool.filter(t => t.id === id)) : pool;
                  return (
                    <section key={sec.id} onClick={() => setSelectedId(sec.id)} style={{ padding: `8px ${padX}px`, cursor: 'pointer', ...selectRing }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 16 }}>
                        <h3 style={{ margin: 0, fontSize: 28, fontWeight: 820 }}>{sec.title}</h3>
                        {sec.linkLabel && <span style={{ fontSize: 14, fontWeight: 600 }}>{sec.linkLabel} ↗</span>}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: isMobileSim ? 'repeat(2, 1fr)' : 'repeat(4, 1fr)', gap: 12 }}>
                        {teams.map(t => {
                          const tImg = adminMediaSrc(t.image?.key);
                          return (
                            <div key={t.id} style={{ border: '1px solid #e5e5e5', padding: 16, display: 'flex', alignItems: 'center', gap: 12 }}>
                              {tImg && <img src={tImg} alt="" style={{ width: 32, height: 32, objectFit: 'contain' }} />}
                              <strong style={{ fontSize: 15 }}>{t.name}</strong>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                }

                if (sec.type === 'flash-sale') {
                  const sale = marketing.flashSales.find(f => f.id === sec.flashSaleId) ?? marketing.flashSales[0];
                  const saleStatus = sale ? effectiveFlashSaleStatus(sale) : 'disabled';
                  return (
                    <section key={sec.id} onClick={() => setSelectedId(sec.id)} style={{ margin: `0 ${padX}px`, padding: 28, border: '1px solid #111', background: '#fafafa', cursor: 'pointer', ...selectRing }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
                        <div>
                          <span style={{ fontSize: 12, fontWeight: 700, color: '#e60032', textTransform: 'uppercase' }}>Flash Sale ({saleStatus})</span>
                          <h3 style={{ margin: '6px 0', fontSize: 28, fontWeight: 820 }}>{sec.titleOverride || sale?.title || 'Configure a flash sale'}</h3>
                          <p style={{ margin: 0, fontSize: 14, color: '#52525b' }}>{sale?.description || 'Select an active flash sale in the right-hand settings panel.'}</p>
                        </div>
                        <span style={{ background: '#111', color: '#fff', padding: '10px 18px', fontSize: 14, fontWeight: 700 }}>{sec.buttonLabel || 'Shop Sale'} →</span>
                      </div>
                    </section>
                  );
                }

                if (sec.type === 'store-benefits') {
                  return (
                    <section key={sec.id} onClick={() => setSelectedId(sec.id)} style={{ margin: `0 ${padX}px`, padding: '24px 0', borderTop: '1px solid #e5e5e5', borderBottom: '1px solid #e5e5e5', cursor: 'pointer', ...selectRing }}>
                      <h3 style={{ margin: '0 0 16px', fontSize: 24, fontWeight: 820 }}>{sec.title}</h3>
                      <div style={{ display: 'grid', gridTemplateColumns: isMobileSim ? '1fr' : 'repeat(4, 1fr)', gap: 18 }}>
                        {sec.items.map(item => (
                          <div key={item.id} style={{ padding: 16, background: '#f7f7f7' }}>
                            <strong style={{ fontSize: 15, display: 'block', marginBottom: 6 }}>{item.title}</strong>
                            <p style={{ margin: 0, fontSize: 13, color: '#626262', lineHeight: 1.5 }}>{item.description}</p>
                          </div>
                        ))}
                      </div>
                    </section>
                  );
                }

                if (sec.type === 'newsletter') {
                  return (
                    <section key={sec.id} onClick={() => setSelectedId(sec.id)} style={{ margin: `0 ${padX}px`, padding: 32, background: '#f6f6f6', cursor: 'pointer', ...selectRing }}>
                      <h3 style={{ margin: '0 0 8px', fontSize: 28, fontWeight: 820 }}>{sec.headline}</h3>
                      <p style={{ margin: '0 0 16px', fontSize: 15, color: '#52525b' }}>{sec.description}</p>
                      <div style={{ display: 'flex', gap: 10, maxWidth: 480 }}>
                        <input readOnly placeholder="Enter your email address" style={{ flex: 1, padding: '10px 14px', border: '1px solid #d4d4d8', background: '#fff', fontSize: 14 }} />
                        <span style={{ background: '#111', color: '#fff', padding: '10px 18px', fontSize: 14, fontWeight: 700 }}>{sec.buttonLabel}</span>
                      </div>
                      <p style={{ margin: '10px 0 0', fontSize: 12, color: '#626262' }}>☐ {sec.consentText}</p>
                    </section>
                  );
                }

                return null;
              })}
            </div>

            {/* Storefront Footer */}
            <footer style={{ padding: isMobileSim ? '24px 18px' : '36px 40px', background: '#0e0e0e', color: '#fff', fontSize: 13 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #27272a', paddingTop: 18 }}>
                <span>{cms.settings.footerCopyright}</span>
                <span>Tanzania · TZS</span>
              </div>
            </footer>
          </div>
        </div>
      </div>

      {/* Right Collapsible Settings Panel */}
      {inspectorOpen && selected && (
        <aside className={`admin-panel cms-pane ${mobilePane !== 'settings' ? 'cms-pane-inactive' : ''}`} style={{ padding: 14, display: 'grid', alignContent: 'start', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--admin-line)', paddingBottom: 10 }}>
            <div style={{ minWidth: 0 }}>
              <strong style={{ fontSize: 13, display: 'block' }}>{sectionLabels[selected.type]}</strong>
              <span style={{ fontSize: 11, color: 'var(--admin-secondary)' }}>{selected.id}</span>
            </div>
            <Check label="Visible" checked={selected.visible} onChange={v => updateSection(selected.id, s => ({ ...s, visible: v }))} />
          </div>

          {selected.type === 'hero' && (
            <div style={{ display: 'grid', gap: 11 }}>
              <Field label="Eyebrow text"><input value={selected.eyebrow} onChange={e => updateSection(selected.id, s => s.type === 'hero' ? { ...s, eyebrow: e.target.value } : s)} placeholder="Optional kicker" /></Field>
              <Field label="Main headline"><input value={selected.headline} onChange={e => updateSection(selected.id, s => s.type === 'hero' ? { ...s, headline: e.target.value } : s)} /></Field>
              <Field label="Supporting description"><textarea rows={2} value={selected.description} onChange={e => updateSection(selected.id, s => s.type === 'hero' ? { ...s, description: e.target.value } : s)} /></Field>
              <Field label="Desktop image">
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 6 }}>
                  <input value={selected.desktopImage} onChange={e => updateSection(selected.id, s => s.type === 'hero' ? { ...s, desktopImage: e.target.value } : s)} />
                  <button type="button" className="catalog-button" title="Browse media library" onClick={() => setMediaTarget({ sectionId: selected.id, field: 'desktopImage', category: 'banners' })}><ImageIcon size={14} /></button>
                </div>
              </Field>
              <Field label="Mobile image">
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 6 }}>
                  <input value={selected.mobileImage} onChange={e => updateSection(selected.id, s => s.type === 'hero' ? { ...s, mobileImage: e.target.value } : s)} />
                  <button type="button" className="catalog-button" title="Browse media library" onClick={() => setMediaTarget({ sectionId: selected.id, field: 'mobileImage', category: 'banners' })}><ImageIcon size={14} /></button>
                </div>
              </Field>
              <Field label="Alternative text"><input value={selected.alt} onChange={e => updateSection(selected.id, s => s.type === 'hero' ? { ...s, alt: e.target.value } : s)} /></Field>
              <div className="catalog-two">
                <Field label={`Focal X (${selected.focalPoint.x}%)`}>
                  <input className="cms-inspector-range" type="range" min="0" max="100" value={selected.focalPoint.x} onChange={e => updateSection(selected.id, s => s.type === 'hero' ? { ...s, focalPoint: { ...s.focalPoint, x: Number(e.target.value) } } : s)} />
                </Field>
                <Field label={`Focal Y (${selected.focalPoint.y}%)`}>
                  <input className="cms-inspector-range" type="range" min="0" max="100" value={selected.focalPoint.y} onChange={e => updateSection(selected.id, s => s.type === 'hero' ? { ...s, focalPoint: { ...s.focalPoint, y: Number(e.target.value) } } : s)} />
                </Field>
              </div>
              <Field label="Primary button label"><input value={selected.primaryLabel} onChange={e => updateSection(selected.id, s => s.type === 'hero' ? { ...s, primaryLabel: e.target.value } : s)} /></Field>
              <Field label="Primary destination"><input value={selected.primaryHref} onChange={e => updateSection(selected.id, s => s.type === 'hero' ? { ...s, primaryHref: e.target.value } : s)} /></Field>
              <Field label="Optional secondary button"><input value={selected.secondaryLabel} onChange={e => updateSection(selected.id, s => s.type === 'hero' ? { ...s, secondaryLabel: e.target.value } : s)} /></Field>
              {selected.secondaryLabel && <Field label="Secondary destination"><input value={selected.secondaryHref} onChange={e => updateSection(selected.id, s => s.type === 'hero' ? { ...s, secondaryHref: e.target.value } : s)} /></Field>}
              <div className="catalog-two">
                <Field label="Alignment">
                  <select value={selected.align} onChange={e => updateSection(selected.id, s => s.type === 'hero' ? { ...s, align: e.target.value as 'start' | 'center' } : s)}>
                    <option value="start">Left</option>
                    <option value="center">Center</option>
                  </select>
                </Field>
                <Field label="Overlay">
                  <select value={selected.overlay} onChange={e => updateSection(selected.id, s => s.type === 'hero' ? { ...s, overlay: e.target.value as 'editorial' | 'subtle' | 'strong' } : s)}>
                    <option value="editorial">Editorial</option>
                    <option value="subtle">Subtle</option>
                    <option value="strong">Strong</option>
                  </select>
                </Field>
              </div>
            </div>
          )}

          {selected.type === 'catalogue-note' && (
            <Field label="Note text"><input value={selected.text} onChange={e => updateSection(selected.id, s => s.type === 'catalogue-note' ? { ...s, text: e.target.value } : s)} /></Field>
          )}

          {selected.type === 'product-showcase' && (
            <div style={{ display: 'grid', gap: 11 }}>
              <Field label="Section title"><input value={selected.title} onChange={e => updateSection(selected.id, s => s.type === 'product-showcase' ? { ...s, title: e.target.value } : s)} /></Field>
              <Field label="Supporting text"><input value={selected.subtitle} onChange={e => updateSection(selected.id, s => s.type === 'product-showcase' ? { ...s, subtitle: e.target.value } : s)} /></Field>
              <Field label="Product selection mode">
                <select value={selected.selectionMode} onChange={e => updateSection(selected.id, s => s.type === 'product-showcase' ? { ...s, selectionMode: e.target.value as typeof selected.selectionMode } : s)}>
                  <option value="category">By category</option>
                  <option value="manual">Manually selected products</option>
                  <option value="new-arrivals">Automatic new arrivals</option>
                  <option value="best-sellers">Best sellers (verified paid orders)</option>
                </select>
              </Field>
              {selected.selectionMode === 'category' && (
                <Field label="Category">
                  <select value={selected.category} onChange={e => updateSection(selected.id, s => s.type === 'product-showcase' ? { ...s, category: e.target.value as typeof selected.category } : s)}>
                    <option value="national">National teams</option>
                    <option value="club">Club jerseys</option>
                    <option value="retro">Retro jerseys</option>
                  </select>
                </Field>
              )}
              {(selected.selectionMode === 'manual' || (selected.selectionMode === 'best-sellers' && paidOrderSales.size === 0)) && (
                <div style={{ maxHeight: 160, overflowY: 'auto', border: '1px solid var(--admin-line)', padding: 8, borderRadius: 6, display: 'grid', gap: 5 }}>
                  <small style={{ color: 'var(--admin-secondary)' }}>{selected.selectionMode === 'best-sellers' ? 'No paid order history yet — select products:' : 'Select products:'}</small>
                  {catalogue.products.map(p => (
                    <Check key={p.id} label={p.name} checked={selected.productIds.includes(p.id)} onChange={() => {
                      const nextIds = selected.productIds.includes(p.id) ? selected.productIds.filter(x => x !== p.id) : [...selected.productIds, p.id];
                      updateSection(selected.id, s => s.type === 'product-showcase' ? { ...s, productIds: nextIds } : s);
                    }} />
                  ))}
                </div>
              )}
              <Field label="Max displayed products">
                <input type="number" min="2" max="12" value={selected.maxItems} onChange={e => updateSection(selected.id, s => s.type === 'product-showcase' ? { ...s, maxItems: Math.max(1, Number(e.target.value) || 4) } : s)} />
              </Field>
              <Field label="View all label"><input value={selected.linkLabel} onChange={e => updateSection(selected.id, s => s.type === 'product-showcase' ? { ...s, linkLabel: e.target.value } : s)} /></Field>
              <Field label="View all destination"><input value={selected.linkHref} onChange={e => updateSection(selected.id, s => s.type === 'product-showcase' ? { ...s, linkHref: e.target.value } : s)} /></Field>
            </div>
          )}

          {selected.type === 'collections' && (
            <div style={{ display: 'grid', gap: 10 }}>
              <Field label="Section title"><input value={selected.title} onChange={e => updateSection(selected.id, s => s.type === 'collections' ? { ...s, title: e.target.value } : s)} /></Field>
              <strong style={{ fontSize: 12 }}>Selected collections</strong>
              {catalogue.collections.map(c => (
                <Check key={c.id} label={c.name} checked={selected.collectionIds.includes(c.id)} onChange={() => {
                  const nextIds = selected.collectionIds.includes(c.id) ? selected.collectionIds.filter(x => x !== c.id) : [...selected.collectionIds, c.id];
                  updateSection(selected.id, s => s.type === 'collections' ? { ...s, collectionIds: nextIds } : s);
                }} />
              ))}
            </div>
          )}

          {selected.type === 'brands' && (
            <div style={{ display: 'grid', gap: 10 }}>
              <Field label="Section title"><input value={selected.title} onChange={e => updateSection(selected.id, s => s.type === 'brands' ? { ...s, title: e.target.value } : s)} /></Field>
              <small style={{ color: 'var(--admin-secondary)' }}>Leave all unchecked to show all visible brands, or pick a custom set:</small>
              {catalogue.brands.map(b => (
                <Check key={b.id} label={b.name} checked={selected.brandIds.includes(b.id)} onChange={() => {
                  const nextIds = selected.brandIds.includes(b.id) ? selected.brandIds.filter(x => x !== b.id) : [...selected.brandIds, b.id];
                  updateSection(selected.id, s => s.type === 'brands' ? { ...s, brandIds: nextIds } : s);
                }} />
              ))}
            </div>
          )}

          {selected.type === 'promo-banner' && (
            <div style={{ display: 'grid', gap: 11 }}>
              <Field label="Eyebrow"><input value={selected.eyebrow} onChange={e => updateSection(selected.id, s => s.type === 'promo-banner' ? { ...s, eyebrow: e.target.value } : s)} /></Field>
              <Field label="Headline"><textarea rows={2} value={selected.headline} onChange={e => updateSection(selected.id, s => s.type === 'promo-banner' ? { ...s, headline: e.target.value } : s)} /></Field>
              <Field label="Supporting text"><textarea rows={2} value={selected.description} onChange={e => updateSection(selected.id, s => s.type === 'promo-banner' ? { ...s, description: e.target.value } : s)} /></Field>
              <Field label="Desktop image">
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 6 }}>
                  <input value={selected.desktopImage} onChange={e => updateSection(selected.id, s => s.type === 'promo-banner' ? { ...s, desktopImage: e.target.value } : s)} />
                  <button type="button" className="catalog-button" onClick={() => setMediaTarget({ sectionId: selected.id, field: 'desktopImage', category: 'campaigns' })}><ImageIcon size={14} /></button>
                </div>
              </Field>
              <Field label="Button label"><input value={selected.buttonLabel} onChange={e => updateSection(selected.id, s => s.type === 'promo-banner' ? { ...s, buttonLabel: e.target.value } : s)} /></Field>
              <Field label="Button destination"><input value={selected.buttonHref} onChange={e => updateSection(selected.id, s => s.type === 'promo-banner' ? { ...s, buttonHref: e.target.value } : s)} /></Field>
              <Field label="Associated campaign">
                <select value={selected.campaignId} onChange={e => updateSection(selected.id, s => s.type === 'promo-banner' ? { ...s, campaignId: e.target.value } : s)}>
                  <option value="">None</option>
                  {marketing.campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="Associated discount">
                <select value={selected.discountId} onChange={e => updateSection(selected.id, s => s.type === 'promo-banner' ? { ...s, discountId: e.target.value } : s)}>
                  <option value="">None</option>
                  {discounts.discounts.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </Field>
            </div>
          )}

          {selected.type === 'featured-teams' && (
            <div style={{ display: 'grid', gap: 10 }}>
              <Field label="Team group">
                <select value={selected.teamType} onChange={e => updateSection(selected.id, s => s.type === 'featured-teams' ? { ...s, teamType: e.target.value as 'club' | 'national', teamIds: [] } : s)}>
                  <option value="club">Featured clubs</option>
                  <option value="national">Featured national teams</option>
                </select>
              </Field>
              <Field label="Section title"><input value={selected.title} onChange={e => updateSection(selected.id, s => s.type === 'featured-teams' ? { ...s, title: e.target.value } : s)} /></Field>
              <Field label="Link label"><input value={selected.linkLabel} onChange={e => updateSection(selected.id, s => s.type === 'featured-teams' ? { ...s, linkLabel: e.target.value } : s)} /></Field>
              <Field label="Destination"><input value={selected.linkHref} onChange={e => updateSection(selected.id, s => s.type === 'featured-teams' ? { ...s, linkHref: e.target.value } : s)} /></Field>
              <div style={{ maxHeight: 150, overflowY: 'auto', display: 'grid', gap: 4 }}>
                {catalogue.teams.filter(t => t.type === selected.teamType).map(t => (
                  <Check key={t.id} label={t.name} checked={selected.teamIds.includes(t.id)} onChange={() => {
                    const nextIds = selected.teamIds.includes(t.id) ? selected.teamIds.filter(x => x !== t.id) : [...selected.teamIds, t.id];
                    updateSection(selected.id, s => s.type === 'featured-teams' ? { ...s, teamIds: nextIds } : s);
                  }} />
                ))}
              </div>
            </div>
          )}

          {selected.type === 'flash-sale' && (
            <div style={{ display: 'grid', gap: 10 }}>
              <Field label="Associated flash sale">
                <select value={selected.flashSaleId} onChange={e => updateSection(selected.id, s => s.type === 'flash-sale' ? { ...s, flashSaleId: e.target.value } : s)}>
                  <option value="">Select flash sale…</option>
                  {marketing.flashSales.map(f => <option key={f.id} value={f.id}>{f.name} ({effectiveFlashSaleStatus(f)})</option>)}
                </select>
              </Field>
              <Field label="Section title override"><input value={selected.titleOverride} onChange={e => updateSection(selected.id, s => s.type === 'flash-sale' ? { ...s, titleOverride: e.target.value } : s)} /></Field>
              <Field label="Button label"><input value={selected.buttonLabel} onChange={e => updateSection(selected.id, s => s.type === 'flash-sale' ? { ...s, buttonLabel: e.target.value } : s)} /></Field>
              <Check label="Display real-time countdown" checked={selected.showCountdown} onChange={v => updateSection(selected.id, s => s.type === 'flash-sale' ? { ...s, showCountdown: v } : s)} />
            </div>
          )}

          {selected.type === 'store-benefits' && (
            <div style={{ display: 'grid', gap: 10 }}>
              <Field label="Section title"><input value={selected.title} onChange={e => updateSection(selected.id, s => s.type === 'store-benefits' ? { ...s, title: e.target.value } : s)} /></Field>
              {selected.items.map((item, bIdx) => (
                <div key={item.id} style={{ border: '1px solid var(--admin-line)', borderRadius: 6, padding: 8, display: 'grid', gap: 6 }}>
                  <Field label={`Benefit ${bIdx + 1} title`}>
                    <input value={item.title} onChange={e => {
                      const nextItems = selected.items.map((it, i) => i === bIdx ? { ...it, title: e.target.value } : it);
                      updateSection(selected.id, s => s.type === 'store-benefits' ? { ...s, items: nextItems } : s);
                    }} />
                  </Field>
                  <Field label="Verified description">
                    <textarea rows={2} value={item.description} onChange={e => {
                      const nextItems = selected.items.map((it, i) => i === bIdx ? { ...it, description: e.target.value } : it);
                      updateSection(selected.id, s => s.type === 'store-benefits' ? { ...s, items: nextItems } : s);
                    }} />
                  </Field>
                </div>
              ))}
            </div>
          )}

          {selected.type === 'newsletter' && (
            <div style={{ display: 'grid', gap: 10 }}>
              <Field label="Headline"><input value={selected.headline} onChange={e => updateSection(selected.id, s => s.type === 'newsletter' ? { ...s, headline: e.target.value } : s)} /></Field>
              <Field label="Supporting text"><textarea rows={2} value={selected.description} onChange={e => updateSection(selected.id, s => s.type === 'newsletter' ? { ...s, description: e.target.value } : s)} /></Field>
              <Field label="Button label"><input value={selected.buttonLabel} onChange={e => updateSection(selected.id, s => s.type === 'newsletter' ? { ...s, buttonLabel: e.target.value } : s)} /></Field>
              <Field label="Explicit consent checkbox text"><textarea rows={2} value={selected.consentText} onChange={e => updateSection(selected.id, s => s.type === 'newsletter' ? { ...s, consentText: e.target.value } : s)} /></Field>
            </div>
          )}
        </aside>
      )}
    </div>

    {mediaTarget && (
      <MediaPickerDialog
        cms={cms}
        defaultCategory={mediaTarget.category}
        onCmsUpdate={setCms}
        onClose={() => setMediaTarget(null)}
        onSelect={asset => {
          updateSection(mediaTarget.sectionId, sec => {
            if (sec.type === 'hero' || sec.type === 'promo-banner') {
              return { ...sec, [mediaTarget.field]: asset.key, alt: sec.alt || asset.alt };
            }
            return sec;
          });
          setMediaTarget(null);
        }}
      />
    )}

    {publishOpen && <ConfirmDialog
      title="Publish homepage to storefront?"
      action="Publish homepage"
      pending={pending}
      cancel={() => setPublishOpen(false)}
      confirm={handlePublish}
    >
      <p>Publishing updates the customer-facing homepage configuration ({sections.filter(s => s.visible).length} visible sections) and creates a new revision snapshot.</p>
      <Field label="Revision change summary">
        <input value={publishSummary} onChange={e => setPublishSummary(e.target.value)} placeholder="Describe what changed" />
      </Field>
    </ConfirmDialog>}

    {restoreConfirmOpen && <ConfirmDialog
      title="Restore default homepage layout as draft?"
      action="Restore defaults"
      pending={pending}
      cancel={() => setRestoreConfirmOpen(false)}
      confirm={async () => {
        const res = await mutate('restore-homepage-defaults', {}, 'Default homepage sections loaded into draft.');
        if (res.ok && res.storefront) {
          setSections(res.storefront.homepageDraft.sections);
          pushNextSections(res.storefront.homepageDraft.sections);
        }
        setRestoreConfirmOpen(false);
      }}
    >
      <p>This resets your draft to the baseline JerseyTZ homepage layout. Your currently published storefront will not change until you publish.</p>
    </ConfirmDialog>}
  </div>;
}
