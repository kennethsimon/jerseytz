'use client';

import { useRef, useState } from 'react';
import { useModalDialog } from '../useModalDialog';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  CheckCircle2, FileText, Globe, Grid, History, Image as ImageIcon, LayoutTemplate,
  List, Megaphone, Navigation, Search, Settings, Trash2, Upload, X,
} from 'lucide-react';
import type { Catalogue } from '../../lib/catalogue/model';
import { STORE_TIMEZONE } from '../../lib/discounts/model';
import type { MarketingState } from '../../lib/marketing/model';
import {
  diagnoseStorefrontIssues,
  findMediaUsages,
  mediaCategories,
  resolveActiveAnnouncements,
  type MediaAsset,
  type MediaCategory,
  type StorefrontCmsState,
} from '../../lib/storefront/model';
import { ConfirmDialog, Field, PageHeading, Section } from '../catalogue/Controls';
import { Drawer } from '../inventory/InventoryShell';

const formatEat = new Intl.DateTimeFormat('en-TZ', { dateStyle: 'medium', timeStyle: 'short', timeZone: STORE_TIMEZONE });
const catLabelMap = new Map<string, string>(mediaCategories);

export function adminMediaSrc(key: string | undefined): string | undefined {
  if (!key) return undefined;
  if (key.startsWith('/catalogue-media/')) {
    return `/admin-api/catalogue/media/${encodeURIComponent(key.slice('/catalogue-media/'.length))}`;
  }
  if (key.startsWith('/images/')) {
    return `/admin-api/catalogue/media/local?asset=${encodeURIComponent(key)}`;
  }
  if (!key.startsWith('/')) {
    return `/admin-api/catalogue/media/${encodeURIComponent(key)}`;
  }
  return undefined;
}

export function StorefrontSubnav({ hasDraft }: { hasDraft?: boolean }) {
  const path = usePathname();
  const items = [
    { href: '/admin/storefront', label: 'Overview', exact: true },
    { href: '/admin/storefront/homepage', label: 'Homepage editor', badge: hasDraft ? 'Draft' : undefined },
    { href: '/admin/storefront/banners', label: 'Banners' },
    { href: '/admin/storefront/announcements', label: 'Announcements' },
    { href: '/admin/storefront/navigation', label: 'Navigation' },
    { href: '/admin/storefront/pages', label: 'Pages & FAQs' },
    { href: '/admin/storefront/media', label: 'Media library' },
    { href: '/admin/storefront/seo', label: 'SEO' },
    { href: '/admin/storefront/settings', label: 'Settings' },
    { href: '/admin/storefront/revisions', label: 'Revisions' },
  ];
  return <nav className="inv-subnav" aria-label="Storefront CMS sections">
    {items.map(item => {
      const active = item.exact ? path === item.href : path === item.href || path.startsWith(item.href + '/');
      return <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined}>
        {item.label}
        {item.badge && <span className="inv-subnav-badge">{item.badge}</span>}
      </Link>;
    })}
  </nav>;
}

export function useStorefrontMutation(initial: StorefrontCmsState) {
  const [cms, setCms] = useState(initial);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const router = useRouter();

  async function mutate(action: string, payload: unknown, successText: string) {
    if (pending) return { ok: false as const };
    setPending(true);
    setNotice(undefined);
    try {
      const res = await fetch('/admin-api/storefront', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: cms.revision, action, payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ text: data.error || 'Unable to save CMS changes.', error: true });
        return { ok: false as const, error: data.error as string };
      }
      if (data.storefront) setCms(data.storefront);
      setNotice({ text: successText });
      router.refresh();
      return { ok: true as const, storefront: data.storefront as StorefrontCmsState, meta: data.meta as Record<string, unknown> | undefined };
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : 'Network error.', error: true });
      return { ok: false as const };
    } finally {
      setPending(false);
    }
  }

  const feedback = notice && (
    <div className={`catalog-feedback ${notice.error ? 'catalog-alert' : ''}`} role={notice.error ? 'alert' : 'status'}>
      {notice.text}
    </div>
  );

  return { cms, setCms, pending, feedback, mutate, setNotice };
}

async function readImageDimensions(file: File): Promise<{ width: number | null; height: number | null }> {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      const res = { width: img.naturalWidth || null, height: img.naturalHeight || null };
      URL.revokeObjectURL(url);
      resolve(res);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ width: null, height: null });
    };
    img.src = url;
  });
}

export async function uploadAndRegisterMediaFile(
  file: File,
  alt: string,
  category: MediaCategory,
  currentRevision: number,
): Promise<{ storefront: StorefrontCmsState; asset: MediaAsset }> {
  if (file.size > 5 * 1024 * 1024) {
    throw new Error(`"${file.name}" exceeds the 5 MB limit.`);
  }
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
    throw new Error(`"${file.name}" must be a JPEG, PNG, WebP or GIF image.`);
  }
  const dims = await readImageDimensions(file);
  const uploadRes = await fetch('/admin-api/catalogue/media', {
    method: 'POST',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: await file.arrayBuffer(),
  });
  const uploadData = await uploadRes.json().catch(() => ({}));
  if (!uploadRes.ok || !uploadData.key) {
    throw new Error(uploadData.error || 'Binary media upload failed.');
  }

  const regRes = await fetch('/admin-api/storefront', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      revision: currentRevision,
      action: 'register-media',
      payload: {
        key: uploadData.key,
        filename: file.name,
        mimeType: file.type,
        bytes: file.size,
        width: dims.width,
        height: dims.height,
        alt: alt.trim() || file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
        category,
      },
    }),
  });
  const regData = await regRes.json().catch(() => ({}));
  if (!regRes.ok) {
    throw new Error(regData.error || 'Media metadata registration failed.');
  }
  return { storefront: regData.storefront, asset: regData.meta?.asset };
}

export function MediaPickerDialog({
  cms,
  onCmsUpdate,
  onSelect,
  onClose,
  defaultCategory = 'banners',
}: {
  cms: StorefrontCmsState;
  onCmsUpdate?: (next: StorefrontCmsState) => void;
  onSelect: (asset: MediaAsset) => void;
  onClose: () => void;
  defaultCategory?: MediaCategory;
}) {
  const dialog = useModalDialog();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('');
  const [selectedId, setSelectedId] = useState<string>(cms.media[0]?.id ?? '');
  const [uploading, setUploading] = useState(false);
  const [uploadAlt, setUploadAlt] = useState('');
  const [uploadCat, setUploadCat] = useState<MediaCategory>(defaultCategory);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const filtered = cms.media.filter(m => {
    if (category && m.category !== category) return false;
    if (query.trim() && !`${m.filename} ${m.alt} ${m.key}`.toLowerCase().includes(query.trim().toLowerCase())) return false;
    return true;
  });
  const selected = cms.media.find(m => m.id === selectedId) ?? filtered[0];

  async function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    setErr(null);
    try {
      const file = files[0];
      const { storefront, asset } = await uploadAndRegisterMediaFile(
        file,
        uploadAlt || file.name.replace(/\.[^.]+$/, ''),
        uploadCat,
        cms.revision,
      );
      onCmsUpdate?.(storefront);
      if (asset) {
        setSelectedId(asset.id);
        onSelect(asset);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  return <dialog ref={dialog} onCancel={event => { event.preventDefault(); if (!uploading) onClose(); }} className="admin-dialog catalog-dialog" style={{ width: 'min(92vw, 880px)', padding: 0 }} aria-labelledby="media-picker-title">
    <div className="admin-dialog-body" style={{ display: 'grid', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 id="media-picker-title">Select or upload media</h2>
        <button type="button" className="admin-icon" onClick={onClose} aria-label="Close picker"><X size={18} /></button>
      </div>

      <div className="catalog-toolbar" style={{ padding: 0 }}>
        <label className="catalog-search">
          <Search size={15} />
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search filename or alt text…" />
        </label>
        <div className="catalog-actions">
          <select value={category} onChange={e => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {mediaCategories.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </div>
      </div>

      {err && <div className="catalog-feedback catalog-alert">{err}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(125px, 1fr))', gap: 10, maxHeight: 320, overflowY: 'auto', padding: 4, border: '1px solid #e5e7eb', borderRadius: 6 }}>
        {filtered.map(asset => {
          const src = adminMediaSrc(asset.key);
          const isChosen = selected?.id === asset.id;
          return <button
            key={asset.id}
            type="button"
            onClick={() => setSelectedId(asset.id)}
            style={{
              textAlign: 'start',
              padding: 6,
              borderRadius: 6,
              border: isChosen ? '2px solid #111' : '1px solid #e5e7eb',
              background: isChosen ? '#f4f4f5' : '#fff',
              cursor: 'pointer',
            }}
          >
            <div style={{ aspectRatio: '4 / 3', background: '#f4f4f5', borderRadius: 4, overflow: 'hidden', display: 'grid', placeItems: 'center', marginBottom: 6 }}>
              {src ? <img src={src} alt={asset.alt} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <ImageIcon size={20} />}
            </div>
            <div style={{ fontSize: 11, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{asset.filename}</div>
            <div style={{ fontSize: 10, color: '#71717a' }}>{catLabelMap.get(asset.category)}</div>
          </button>;
        })}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'end', background: '#fafafa', padding: 10, borderRadius: 6, border: '1px solid #e5e7eb' }}>
        <Field label="Upload new image (alt text)">
          <input value={uploadAlt} onChange={e => setUploadAlt(e.target.value)} placeholder="Describe the photo for screen readers" />
        </Field>
        <Field label="Category">
          <select value={uploadCat} onChange={e => setUploadCat(e.target.value as MediaCategory)}>
            {mediaCategories.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </Field>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={e => handleFiles(e.target.files)} />
        <button type="button" className="catalog-button" disabled={uploading} onClick={() => fileRef.current?.click()}>
          <Upload size={14} />{uploading ? 'Uploading…' : 'Upload from device'}
        </button>
      </div>

      <footer className="catalog-actions" style={{ justifyContent: 'space-between' }}>
        <span style={{ fontSize: 12, color: '#52525b' }}>{selected ? `Selected: ${selected.filename} (${selected.alt})` : 'Choose an asset'}</span>
        <div className="catalog-actions">
          <button type="button" className="catalog-button" onClick={onClose}>Cancel</button>
          <button type="button" className="catalog-button catalog-primary" disabled={!selected} onClick={() => selected && onSelect(selected)}>
            <CheckCircle2 size={14} />Confirm selection
          </button>
        </div>
      </footer>
    </div>
  </dialog>;
}

export function MediaLibraryWorkspace({
  initialCms,
  catalogue,
}: {
  initialCms: StorefrontCmsState;
  catalogue: Catalogue;
}) {
  const { cms, setCms, pending, feedback, mutate, setNotice } = useStorefrontMutation(initialCms);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [usageFilter, setUsageFilter] = useState<'all' | 'used' | 'unused'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'name' | 'size'>('newest');
  const [inspectAsset, setInspectAsset] = useState<MediaAsset | null>(null);
  const [editAlt, setEditAlt] = useState('');
  const [editCat, setEditCat] = useState<MediaCategory>('general');
  const [deleteTarget, setDeleteTarget] = useState<MediaAsset | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadCategory, setUploadCategory] = useState<MediaCategory>('general');
  const [uploadAltDefault, setUploadAltDefault] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const enriched = cms.media.map(asset => ({
    asset,
    usages: findMediaUsages(asset.key, catalogue, cms),
  }));

  const filtered = enriched
    .filter(({ asset, usages }) => {
      if (catFilter && asset.category !== catFilter) return false;
      if (usageFilter === 'used' && usages.length === 0) return false;
      if (usageFilter === 'unused' && usages.length > 0) return false;
      if (query.trim() && !`${asset.filename} ${asset.alt} ${asset.key}`.toLowerCase().includes(query.trim().toLowerCase())) return false;
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'name') return a.asset.filename.localeCompare(b.asset.filename);
      if (sortBy === 'size') return b.asset.bytes - a.asset.bytes;
      return b.asset.createdAt.localeCompare(a.asset.createdAt);
    });

  async function handleUploadFiles(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    let currentState = cms;
    let count = 0;
    try {
      for (const file of Array.from(files)) {
        const res = await uploadAndRegisterMediaFile(
          file,
          uploadAltDefault.trim() || file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
          uploadCategory,
          currentState.revision,
        );
        currentState = res.storefront;
        count += 1;
      }
      setCms(currentState);
      setUploadAltDefault('');
      setNotice({ text: `Uploaded ${count} asset(s) to local development storage.` });
    } catch (e) {
      setNotice({ text: e instanceof Error ? e.message : 'Media upload failed.', error: true });
    } finally {
      setUploading(false);
    }
  }

  return <div className="catalog-listing">
    <PageHeading
      title="Media library"
      description="Centralized asset library shared across products, collections, banners and pages. Development adapter active (prepared for Cloudflare R2)."
      actions={<>
        <button type="button" className="catalog-button" onClick={() => setViewMode(viewMode === 'grid' ? 'list' : 'grid')}>
          {viewMode === 'grid' ? <><List size={15} />List view</> : <><Grid size={15} />Grid view</>}
        </button>
        <button type="button" className="catalog-button catalog-primary" disabled={uploading} onClick={() => inputRef.current?.click()}>
          <Upload size={15} />{uploading ? 'Uploading…' : 'Upload images'}
        </button>
      </>}
    />
    <StorefrontSubnav hasDraft={cms.homepageDraft.hasUnpublishedChanges} />
    {feedback}

    <div
      onDragOver={e => e.preventDefault()}
      onDrop={e => { e.preventDefault(); handleUploadFiles(e.dataTransfer.files); }}
      className="admin-panel"
      style={{ padding: 14, borderStyle: 'dashed', display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end', justifyContent: 'space-between' }}
    >
      <div>
        <strong style={{ fontSize: 13 }}>Drag and drop JPEG, PNG, WebP or GIF images here (max 5 MB each)</strong>
        <p style={{ margin: '2px 0 0', fontSize: 12, color: '#71717a' }}>Local development binary adapter (`admin/.catalogue/media`). Production storage credentials are never exposed to the browser.</p>
      </div>
      <div className="catalog-actions">
        <Field label="Default alt text"><input value={uploadAltDefault} onChange={e => setUploadAltDefault(e.target.value)} placeholder="Optional alt label" /></Field>
        <Field label="Category">
          <select value={uploadCategory} onChange={e => setUploadCategory(e.target.value as MediaCategory)}>
            {mediaCategories.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </Field>
        <input ref={inputRef} type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={e => handleUploadFiles(e.target.files)} />
      </div>
    </div>

    <section className="admin-panel catalog-table-panel">
      <div className="catalog-toolbar">
        <label className="catalog-search">
          <Search size={16} />
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search filename, alt text or path" />
        </label>
        <div className="catalog-actions">
          <Field label="Category"><select value={catFilter} onChange={e => setCatFilter(e.target.value)}>
            <option value="">All categories</option>
            {mediaCategories.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select></Field>
          <Field label="Usage"><select value={usageFilter} onChange={e => setUsageFilter(e.target.value as 'all' | 'used' | 'unused')}>
            <option value="all">All ({cms.media.length})</option>
            <option value="used">Referenced</option>
            <option value="unused">Unreferenced</option>
          </select></Field>
          <Field label="Sort"><select value={sortBy} onChange={e => setSortBy(e.target.value as 'newest' | 'name' | 'size')}>
            <option value="newest">Newest</option>
            <option value="name">File name</option>
            <option value="size">File size</option>
          </select></Field>
        </div>
      </div>

      {viewMode === 'grid' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(185px, 1fr))', gap: 12, padding: 14 }}>
          {filtered.map(({ asset, usages }) => {
            const src = adminMediaSrc(asset.key);
            return <article key={asset.id} style={{ border: '1px solid #e5e7eb', borderRadius: 6, padding: 10, background: '#fff', display: 'grid', gap: 6 }}>
              <div style={{ aspectRatio: '4 / 3', background: '#f4f4f5', borderRadius: 4, overflow: 'hidden', display: 'grid', placeItems: 'center' }}>
                {src ? <img src={src} alt={asset.alt} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <ImageIcon size={22} />}
              </div>
              <strong style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{asset.filename}</strong>
              <small style={{ color: '#71717a', fontSize: 11 }}>
                {catLabelMap.get(asset.category)} · {(asset.bytes / 1024).toFixed(0)} KB
                {asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ''}
              </small>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 }}>
                <span style={{ fontSize: 11, color: usages.length ? '#15803d' : '#71717a' }}>{usages.length} usage(s)</span>
                <button type="button" className="catalog-button" onClick={() => {
                  setInspectAsset(asset);
                  setEditAlt(asset.alt);
                  setEditCat(asset.category);
                }}>Details</button>
              </div>
            </article>;
          })}
        </div>
      ) : (
        <div className="admin-table-scroll">
          <table className="admin-table catalog-table">
            <thead><tr>
              <th>Preview</th><th>File name</th><th>Category</th><th>Dimensions</th><th className="inv-num">Size</th><th className="inv-num">Usages</th><th>Actions</th>
            </tr></thead>
            <tbody>
              {filtered.map(({ asset, usages }) => {
                const src = adminMediaSrc(asset.key);
                return <tr key={asset.id}>
                  <td><span className="catalog-thumb">{src ? <img src={src} alt="" /> : <ImageIcon size={16} />}</span></td>
                  <th scope="row"><strong>{asset.filename}</strong><div><small>{asset.alt}</small></div></th>
                  <td>{catLabelMap.get(asset.category)}</td>
                  <td>{asset.width && asset.height ? `${asset.width} × ${asset.height}` : 'Vector / auto'}</td>
                  <td className="inv-num">{(asset.bytes / 1024).toFixed(1)} KB</td>
                  <td className="inv-num">{usages.length}</td>
                  <td>
                    <button type="button" className="catalog-button" onClick={() => {
                      setInspectAsset(asset);
                      setEditAlt(asset.alt);
                      setEditCat(asset.category);
                    }}>Inspect</button>
                  </td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>

    {inspectAsset && (() => {
      const usages = findMediaUsages(inspectAsset.key, catalogue, cms);
      const src = adminMediaSrc(inspectAsset.key);
      return <Drawer
        title={inspectAsset.filename}
        onClose={() => setInspectAsset(null)}
        footer={<>
          {!inspectAsset.isBundled && (
            <button type="button" className="catalog-button catalog-danger" disabled={pending || usages.length > 0} title={usages.length > 0 ? 'Remove references before deleting' : undefined} onClick={() => setDeleteTarget(inspectAsset)}>
              <Trash2 size={14} />Delete asset
            </button>
          )}
          <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={async () => {
            const res = await mutate('update-media', { assetId: inspectAsset.id, alt: editAlt, category: editCat }, 'Media details updated.');
            if (res.ok) setInspectAsset(null);
          }}>Save metadata</button>
        </>}
      >
        <div style={{ display: 'grid', gap: 12 }}>
          {src && <div style={{ background: '#f4f4f5', borderRadius: 6, padding: 10, display: 'grid', placeItems: 'center' }}>
            <img src={src} alt={inspectAsset.alt} style={{ maxHeight: 220, maxWidth: '100%', objectFit: 'contain' }} />
          </div>}
          <Field label="Asset key"><code>{inspectAsset.key}</code></Field>
          <Field label="Alternative text (required)"><input value={editAlt} onChange={e => setEditAlt(e.target.value)} /></Field>
          <Field label="Asset category">
            <select value={editCat} onChange={e => setEditCat(e.target.value as MediaCategory)}>
              {mediaCategories.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </Field>
          <div>
            <strong style={{ fontSize: 12 }}>Dependency references ({usages.length})</strong>
            {usages.length > 0 ? (
              <ul style={{ margin: '6px 0 0', paddingInlineStart: 18, fontSize: 12 }}>
                {usages.map((u, i) => <li key={i}>{u.entityType}: <strong>{u.label}</strong></li>)}
              </ul>
            ) : <p style={{ fontSize: 12, color: '#71717a', margin: '4px 0 0' }}>Not currently referenced by any product, banner or page.</p>}
          </div>
        </div>
      </Drawer>;
    })()}

    {deleteTarget && <ConfirmDialog
      title="Delete unreferenced media asset?"
      action="Delete asset"
      danger
      pending={pending}
      cancel={() => setDeleteTarget(null)}
      confirm={async () => {
        const res = await mutate('delete-media', { assetId: deleteTarget.id }, `Deleted "${deleteTarget.filename}".`);
        if (res.ok) {
          setDeleteTarget(null);
          setInspectAsset(null);
        }
      }}
    >
      <p>Remove <strong>{deleteTarget.filename}</strong> from the media library?</p>
    </ConfirmDialog>}
  </div>;
}

export function StorefrontOverviewWorkspace({
  cms,
  catalogue,
  marketing,
}: {
  cms: StorefrontCmsState;
  catalogue: Catalogue;
  marketing: MarketingState;
}) {
  const nowIso = new Date().toISOString();
  const activeAnns = resolveActiveAnnouncements(cms, nowIso);
  const activeBanners = cms.banners.filter(b => b.status === 'published');
  const scheduledItems = cms.banners.filter(b => b.status === 'published' && b.startAt && Date.parse(b.startAt) > Date.now()).length
    + cms.announcements.filter(a => a.active && a.startAt && Date.parse(a.startAt) > Date.now()).length;
  const draftPagesCount = cms.pages.filter(p => p.status === 'draft' || p.hasUnpublishedDraft).length;
  const issues = diagnoseStorefrontIssues(cms, catalogue, marketing, nowIso);

  const cards = [
    { href: '/admin/storefront/homepage', icon: LayoutTemplate, title: 'Visual homepage editor', desc: 'Reorder sections, edit hero copy, select featured kits and publish.' },
    { href: '/admin/storefront/banners', icon: ImageIcon, title: 'Banners', desc: `${activeBanners.length} published banner(s) with responsive focal points.` },
    { href: '/admin/storefront/announcements', icon: Megaphone, title: 'Announcement bar', desc: `${activeAnns.length} active announcement(s) (${cms.settings.announcementMode}).` },
    { href: '/admin/storefront/navigation', icon: Navigation, title: 'Header & footer navigation', desc: `${cms.navigationPublished.headerMain.length} primary links · ${cms.navigationPublished.footerColumns.length} footer columns.` },
    { href: '/admin/storefront/pages', icon: FileText, title: 'Pages, FAQs & size guides', desc: `${cms.pages.filter(p => p.status === 'published').length} published pages · ${cms.faqs.length} FAQ topics.` },
    { href: '/admin/storefront/media', icon: Grid, title: 'Media library', desc: `${cms.media.length} managed assets with dependency protection.` },
    { href: '/admin/storefront/seo', icon: Globe, title: 'SEO & metadata', desc: 'Global titles, Open Graph previews and entity SEO.' },
    { href: '/admin/storefront/settings', icon: Settings, title: 'Storefront settings', desc: 'Brand wordmark, support channels and footer details.' },
    { href: '/admin/storefront/revisions', icon: History, title: 'Revision history', desc: `${cms.revisions.length} recorded snapshots with restore-to-draft.` },
  ];

  return <div className="catalog-listing">
    <PageHeading
      title="Storefront content"
      description="Control the JerseyTZ homepage, banners, announcements, navigation, informational pages and SEO without touching source code."
      actions={<>
        <Link className="catalog-button" href="/admin/storefront/revisions"><History size={15} />Revisions</Link>
        <Link className="catalog-button catalog-primary" href="/admin/storefront/homepage"><LayoutTemplate size={15} />Edit homepage</Link>
      </>}
    />
    <StorefrontSubnav hasDraft={cms.homepageDraft.hasUnpublishedChanges} />

    <dl className="inv-summary" aria-label="Storefront publishing summary">
      <div className="inv-stat">
        <dt>Published homepage</dt>
        <dd>{cms.homepagePublished.revisionReference}</dd>
        <small>Published {formatEat.format(new Date(cms.homepagePublished.publishedAt))}</small>
      </div>
      <div className="inv-stat">
        <dt>Draft changes</dt>
        <dd>{(cms.homepageDraft.hasUnpublishedChanges ? 1 : 0) + (cms.hasNavigationDraft ? 1 : 0) + draftPagesCount}</dd>
        <small>{cms.homepageDraft.hasUnpublishedChanges ? 'Homepage has unsaved/draft edits' : 'Homepage synced with live'}</small>
      </div>
      <div className="inv-stat">
        <dt>Scheduled content</dt>
        <dd>{scheduledItems}</dd>
        <small>Queued in {STORE_TIMEZONE}</small>
      </div>
      <div className="inv-stat">
        <dt>Active banners & notices</dt>
        <dd>{activeBanners.length + activeAnns.length}</dd>
        <small>{activeBanners.length} banners · {activeAnns.length} bar notices</small>
      </div>
    </dl>

    {issues.length > 0 && <Section title="Storefront diagnostics" description="Actionable configuration checks detected across published content.">
      <div style={{ display: 'grid', gap: 8 }}>
        {issues.map(iss => (
          <div key={iss.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: 10, border: '1px solid #e5e7eb', borderRadius: 6, background: iss.severity === 'review' ? '#fef2f2' : '#fafafa' }}>
            <div>
              <strong style={{ fontSize: 13 }}>{iss.title}</strong>
              <p style={{ margin: '2px 0 0', fontSize: 12, color: '#52525b' }}>{iss.description}</p>
            </div>
            <Link className="catalog-button" href={iss.href}>Review</Link>
          </div>
        ))}
      </div>
    </Section>}

    <Section title="Content workspaces" description="Select an area of the JerseyTZ storefront to configure.">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
        {cards.map(card => {
          const Icon = card.icon;
          return <Link key={card.href} href={card.href} style={{ border: '1px solid #e5e7eb', borderRadius: 6, padding: 14, background: '#fff', display: 'grid', gap: 6, textDecoration: 'none', color: 'inherit' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Icon size={17} />
              <strong style={{ fontSize: 14 }}>{card.title}</strong>
            </div>
            <p style={{ margin: 0, fontSize: 12, color: '#52525b', lineHeight: 1.45 }}>{card.desc}</p>
          </Link>;
        })}
      </div>
    </Section>
  </div>;
}
