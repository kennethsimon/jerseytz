'use client';

import { useState } from 'react';
import { Copy, Image as ImageIcon, Plus, Search, Trash2 } from 'lucide-react';
import type { Catalogue } from '../../lib/catalogue/model';
import { eatDateTimeToIso, isoToEatParts, STORE_TIMEZONE } from '../../lib/discounts/model';
import type { MarketingState } from '../../lib/marketing/model';
import {
  announcementTreatments,
  bannerTypes,
  isScheduleActive,
  resolveActiveAnnouncements,
  type Announcement,
  type AnnouncementTreatment,
  type Banner,
  type BannerType,
  type StorefrontCmsState,
} from '../../lib/storefront/model';
import { Check, Field, PageHeading, Section } from '../catalogue/Controls';
import { Drawer } from '../inventory/InventoryShell';
import { adminMediaSrc, MediaPickerDialog, StorefrontSubnav, useStorefrontMutation } from './MediaAndOverview';

const bannerTypeMap = new Map<string, string>(bannerTypes);
const formatEat = new Intl.DateTimeFormat('en-TZ', { dateStyle: 'medium', timeStyle: 'short', timeZone: STORE_TIMEZONE });

export function BannersWorkspace({
  initialCms,
  catalogue,
  marketing,
}: {
  initialCms: StorefrontCmsState;
  catalogue: Catalogue;
  marketing: MarketingState;
}) {
  const { cms, setCms, pending, feedback, mutate } = useStorefrontMutation(initialCms);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [editing, setEditing] = useState<Banner | 'new' | null>(null);
  const [pickerField, setPickerField] = useState<'desktop' | 'mobile' | null>(null);

  const [name, setName] = useState('');
  const [type, setType] = useState<BannerType>('promotional');
  const [placement, setPlacement] = useState('Homepage lower feature');
  const [desktopImage, setDesktopImage] = useState('/images/campaign/promo.webp');
  const [mobileImage, setMobileImage] = useState('/images/storefront/promo.webp');
  const [alt, setAlt] = useState('');
  const [focalX, setFocalX] = useState(50);
  const [focalY, setFocalY] = useState(50);
  const [eyebrow, setEyebrow] = useState('');
  const [headline, setHeadline] = useState('');
  const [description, setDescription] = useState('');
  const [buttonLabel, setButtonLabel] = useState('Shop Now');
  const [buttonHref, setButtonHref] = useState('/shop');
  const [campaignId, setCampaignId] = useState('');
  const [collectionId, setCollectionId] = useState('');
  const [status, setStatus] = useState<Banner['status']>('draft');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  function openBanner(b: Banner | 'new') {
    if (b === 'new') {
      setName(''); setType('promotional'); setPlacement('Homepage');
      setDesktopImage('/images/campaign/promo.webp'); setMobileImage('');
      setAlt('Promotional football jersey showcase'); setFocalX(50); setFocalY(50);
      setEyebrow(''); setHeadline(''); setDescription('');
      setButtonLabel('Explore Jerseys'); setButtonHref('/shop');
      setCampaignId(''); setCollectionId(''); setStatus('draft');
      setStartDate(''); setEndDate('');
    } else {
      setName(b.name); setType(b.type); setPlacement(b.placement);
      setDesktopImage(b.desktopImage); setMobileImage(b.mobileImage);
      setAlt(b.alt); setFocalX(b.focalPoint.x); setFocalY(b.focalPoint.y);
      setEyebrow(b.eyebrow); setHeadline(b.headline); setDescription(b.description);
      setButtonLabel(b.buttonLabel); setButtonHref(b.buttonHref);
      setCampaignId(b.campaignId); setCollectionId(b.collectionId); setStatus(b.status);
      setStartDate(isoToEatParts(b.startAt).date);
      setEndDate(isoToEatParts(b.endAt).date);
    }
    setEditing(b);
  }

  async function saveCurrent(publishOverride?: Banner['status']) {
    const startAt = startDate ? eatDateTimeToIso(startDate, '00:00') : null;
    const endAt = endDate ? eatDateTimeToIso(endDate, '23:59') : null;
    const res = await mutate('save-banner', {
      id: editing && editing !== 'new' ? editing.id : undefined,
      name, type, placement, desktopImage, mobileImage, alt,
      focalPoint: { x: focalX, y: focalY },
      eyebrow, headline, description, buttonLabel, buttonHref,
      campaignId, collectionId,
      status: publishOverride ?? status,
      startAt, endAt,
    }, 'Banner saved.');
    if (res.ok) setEditing(null);
  }

  const rows = cms.banners.filter(b => {
    if (!statusFilter && b.status === 'archived') return false;
    if (statusFilter && b.status !== statusFilter) return false;
    if (typeFilter && b.type !== typeFilter) return false;
    if (query.trim() && !`${b.name} ${b.headline} ${b.placement}`.toLowerCase().includes(query.trim().toLowerCase())) return false;
    return true;
  });

  const desktopPreviewSrc = adminMediaSrc(desktopImage);
  const mobilePreviewSrc = adminMediaSrc(mobileImage || desktopImage);

  return <div className="catalog-listing">
    <PageHeading
      title="Banners"
      description="Manage hero, promotional, collection and campaign banners with responsive focal points and schedule windows."
      actions={<button type="button" className="catalog-button catalog-primary" onClick={() => openBanner('new')}><Plus size={15} />Create banner</button>}
    />
    <StorefrontSubnav hasDraft={cms.homepageDraft.hasUnpublishedChanges} />
    {feedback}

    <section className="admin-panel catalog-table-panel">
      <div className="catalog-toolbar">
        <label className="catalog-search">
          <Search size={16} />
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search banner name, headline or placement" />
        </label>
        <div className="catalog-actions">
          <Field label="Type"><select value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
            <option value="">All types</option>
            {bannerTypes.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select></Field>
          <Field label="Status"><select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="">Active & draft</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
            <option value="archived">Archived</option>
          </select></Field>
        </div>
      </div>

      {rows.length ? <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr>
            <th>Thumbnail</th><th>Banner name</th><th>Type</th><th>Placement</th><th>Status</th><th>Start</th><th>End</th><th>Actions</th>
          </tr></thead>
          <tbody>
            {rows.map(b => {
              const src = adminMediaSrc(b.desktopImage);
              const tone = b.status === 'published' ? 'success' : b.status === 'draft' ? 'warning' : 'neutral';
              return <tr key={b.id}>
                <td><span className="catalog-thumb">{src ? <img src={src} alt="" /> : <ImageIcon size={16} />}</span></td>
                <th scope="row"><strong>{b.name}</strong>{b.headline && <div><small>{b.headline}</small></div>}</th>
                <td>{bannerTypeMap.get(b.type) ?? b.type}</td>
                <td>{b.placement}</td>
                <td><span className="admin-status" data-tone={tone}><i aria-hidden="true" />{b.status}</span></td>
                <td>{b.startAt ? formatEat.format(new Date(b.startAt)) : 'Immediate'}</td>
                <td>{b.endAt ? formatEat.format(new Date(b.endAt)) : 'No expiry'}</td>
                <td>
                  <div className="catalog-actions">
                    <button type="button" className="catalog-button" onClick={() => openBanner(b)}>Edit / Preview</button>
                    <button type="button" className="catalog-button" disabled={pending} onClick={() => mutate('duplicate-banner', { bannerId: b.id }, `Duplicated "${b.name}".`)}><Copy size={14} /></button>
                  </div>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>No banners match your filter</strong>
        <p>Create a hero or promotional banner using shared media library assets.</p>
      </div>}
    </section>

    {editing && <Drawer
      title={editing === 'new' ? 'Create banner' : `Edit ${editing.name}`}
      onClose={() => setEditing(null)}
      footer={<>
        <button type="button" className="catalog-button" onClick={() => saveCurrent('draft')} disabled={pending}>Save draft</button>
        <button type="button" className="catalog-button catalog-primary" onClick={() => saveCurrent('published')} disabled={pending}>Publish banner</button>
      </>}
    >
      <div style={{ display: 'grid', gap: 12 }}>
        <div className="catalog-fields">
          <Field label="Internal banner name"><input value={name} onChange={e => setName(e.target.value)} placeholder="Matchday Hero" /></Field>
          <Field label="Banner type">
            <select value={type} onChange={e => setType(e.target.value as BannerType)}>
              {bannerTypes.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </Field>
          <Field label="Placement"><input value={placement} onChange={e => setPlacement(e.target.value)} /></Field>
          <Field label="Status">
            <select value={status} onChange={e => setStatus(e.target.value as Banner['status'])}>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </select>
          </Field>
        </div>

        <Field label="Desktop image (16:9 / 3:2 recommended)">
          <div style={{ display: 'flex', gap: 6 }}>
            <input value={desktopImage} onChange={e => setDesktopImage(e.target.value)} style={{ flex: 1 }} />
            <button type="button" className="catalog-button" onClick={() => setPickerField('desktop')}>Library</button>
          </div>
        </Field>
        <Field label="Mobile image (4:5 portrait recommended, optional)">
          <div style={{ display: 'flex', gap: 6 }}>
            <input value={mobileImage} onChange={e => setMobileImage(e.target.value)} style={{ flex: 1 }} />
            <button type="button" className="catalog-button" onClick={() => setPickerField('mobile')}>Library</button>
          </div>
        </Field>
        <Field label="Alternative text (required for publication)"><input value={alt} onChange={e => setAlt(e.target.value)} /></Field>

        <div className="catalog-fields">
          <Field label={`Focal X (${focalX}%)`}><input type="range" min="0" max="100" value={focalX} onChange={e => setFocalX(Number(e.target.value))} /></Field>
          <Field label={`Focal Y (${focalY}%)`}><input type="range" min="0" max="100" value={focalY} onChange={e => setFocalY(Number(e.target.value))} /></Field>
        </div>

        {/* Side-by-side Desktop & Mobile Crop Previews */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr', gap: 10 }}>
          <div>
            <small style={{ fontSize: 11, color: '#71717a' }}>Desktop preview</small>
            <div style={{ position: 'relative', aspectRatio: '16 / 9', background: '#18181b', color: '#fff', borderRadius: 6, overflow: 'hidden', padding: 12, display: 'flex', alignItems: 'flex-end' }}>
              {desktopPreviewSrc && <img src={desktopPreviewSrc} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${focalX}% ${focalY}%`, opacity: 0.72 }} />}
              <div style={{ position: 'relative' }}>
                <strong style={{ fontSize: 14, display: 'block' }}>{headline || 'Banner headline'}</strong>
                <span style={{ fontSize: 11 }}>{buttonLabel}</span>
              </div>
            </div>
          </div>
          <div>
            <small style={{ fontSize: 11, color: '#71717a' }}>Mobile crop preview</small>
            <div style={{ position: 'relative', aspectRatio: '3 / 4', background: '#18181b', color: '#fff', borderRadius: 6, overflow: 'hidden', padding: 10, display: 'flex', alignItems: 'flex-end' }}>
              {mobilePreviewSrc && <img src={mobilePreviewSrc} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${focalX}% ${focalY}%`, opacity: 0.72 }} />}
              <div style={{ position: 'relative', fontSize: 12, fontWeight: 700 }}>{headline || 'Headline'}</div>
            </div>
          </div>
        </div>

        <div className="catalog-fields">
          <Field label="Eyebrow text"><input value={eyebrow} onChange={e => setEyebrow(e.target.value)} /></Field>
          <Field label="Headline"><input value={headline} onChange={e => setHeadline(e.target.value)} /></Field>
          <Field label="Button label"><input value={buttonLabel} onChange={e => setButtonLabel(e.target.value)} /></Field>
          <Field label="Button destination"><input value={buttonHref} onChange={e => setButtonHref(e.target.value)} /></Field>
          <Field label="Associated campaign">
            <select value={campaignId} onChange={e => setCampaignId(e.target.value)}>
              <option value="">None</option>
              {marketing.campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Associated collection">
            <select value={collectionId} onChange={e => setCollectionId(e.target.value)}>
              <option value="">None</option>
              {catalogue.collections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Start date (optional)"><input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} /></Field>
          <Field label="End date (optional)"><input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} /></Field>
        </div>
        <Field label="Supporting text"><textarea rows={2} value={description} onChange={e => setDescription(e.target.value)} /></Field>
      </div>
    </Drawer>}

    {pickerField && <MediaPickerDialog
      cms={cms}
      onCmsUpdate={setCms}
      onClose={() => setPickerField(null)}
      onSelect={asset => {
        if (pickerField === 'desktop') {
          setDesktopImage(asset.key);
          if (!alt) setAlt(asset.alt);
        } else {
          setMobileImage(asset.key);
        }
        setPickerField(null);
      }}
    />}
  </div>;
}

export function AnnouncementsWorkspace({ initialCms }: { initialCms: StorefrontCmsState }) {
  const { cms, pending, feedback, mutate } = useStorefrontMutation(initialCms);
  const [editing, setEditing] = useState<Announcement | 'new' | null>(null);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const [linkHref, setLinkHref] = useState('');
  const [treatment, setTreatment] = useState<AnnouncementTreatment>('dark');
  const [priority, setPriority] = useState(10);
  const [active, setActive] = useState(true);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const nowIso = new Date().toISOString();
  const liveResolved = resolveActiveAnnouncements(cms, nowIso);

  function openEditor(a: Announcement | 'new') {
    if (a === 'new') {
      setName(''); setMessage(''); setLinkLabel(''); setLinkHref('');
      setTreatment('dark'); setPriority(10); setActive(true); setStartDate(''); setEndDate('');
    } else {
      setName(a.name); setMessage(a.message); setLinkLabel(a.linkLabel); setLinkHref(a.linkHref);
      setTreatment(a.treatment); setPriority(a.priority); setActive(a.active);
      setStartDate(isoToEatParts(a.startAt).date); setEndDate(isoToEatParts(a.endAt).date);
    }
    setEditing(a);
  }

  return <div className="catalog-listing">
    <PageHeading
      title="Announcement bar"
      description="Schedule top-of-site storefront notices. Expired announcements automatically stop displaying."
      actions={<button type="button" className="catalog-button catalog-primary" onClick={() => openEditor('new')}><Plus size={15} />New announcement</button>}
    />
    <StorefrontSubnav hasDraft={cms.homepageDraft.hasUnpublishedChanges} />
    {feedback}

    <Section title="Multiple announcement behaviour & live preview" description="Choose whether the storefront shows only the highest-priority active notice or rotates accessible notices.">
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
        <Field label="Display mode">
          <select
            value={cms.settings.announcementMode}
            disabled={pending}
            onChange={e => mutate('save-settings', { ...cms.settings, announcementMode: e.target.value }, 'Announcement display mode updated.')}
          >
            <option value="highest-priority">Single highest-priority announcement</option>
            <option value="rotate">Accessible controlled rotation (pauses on hover/reduced-motion)</option>
          </select>
        </Field>
      </div>
      {liveResolved[0] ? (
        <div style={{
          padding: '9px 16px',
          borderRadius: 6,
          textAlign: 'center',
          fontSize: 13,
          fontWeight: 600,
          background: liveResolved[0].treatment === 'accent' ? '#c81e1e' : liveResolved[0].treatment === 'neutral' ? '#f4f4f5' : '#111111',
          color: liveResolved[0].treatment === 'neutral' ? '#111111' : '#ffffff',
        }}>
          {liveResolved[0].message} {liveResolved[0].linkLabel && <span style={{ textDecoration: 'underline', marginInlineStart: 8 }}>{liveResolved[0].linkLabel}</span>}
        </div>
      ) : (
        <p style={{ margin: 0, fontSize: 13, color: '#71717a' }}>No active announcement bar is currently displayed on the storefront.</p>
      )}
    </Section>

    <section className="admin-panel catalog-table-panel">
      {cms.announcements.length ? <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr>
            <th>Internal name</th><th>Message</th><th>Treatment</th><th className="inv-num">Priority</th><th>Schedule</th><th>Status</th><th>Actions</th>
          </tr></thead>
          <tbody>
            {cms.announcements.map(a => {
              const withinWindow = isScheduleActive(a.startAt, a.endAt, nowIso);
              const isExpired = !!a.endAt && Date.parse(a.endAt) <= Date.now();
              const effLabel = !a.active ? 'Disabled' : isExpired ? 'Expired' : withinWindow ? 'Active' : 'Scheduled';
              const tone = effLabel === 'Active' ? 'success' : effLabel === 'Scheduled' ? 'warning' : 'neutral';
              return <tr key={a.id}>
                <th scope="row"><strong>{a.name}</strong></th>
                <td>{a.message} {a.linkLabel && <small>({a.linkLabel} → {a.linkHref})</small>}</td>
                <td>{a.treatment}</td>
                <td className="inv-num">{a.priority}</td>
                <td>{a.startAt ? a.startAt.slice(0, 10) : 'Now'} → {a.endAt ? a.endAt.slice(0, 10) : 'Ongoing'}</td>
                <td><span className="admin-status" data-tone={tone}><i aria-hidden="true" />{effLabel}</span></td>
                <td>
                  <div className="catalog-actions">
                    <button type="button" className="catalog-button" onClick={() => openEditor(a)}>Edit</button>
                    <button type="button" className="catalog-button catalog-danger" disabled={pending} onClick={() => mutate('delete-announcement', { announcementId: a.id }, 'Announcement deleted.')}><Trash2 size={14} /></button>
                  </div>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>No announcements configured</strong>
        <p>Create an announcement for new kit launches, personalization availability or operating notices.</p>
      </div>}
    </section>

    {editing && <Drawer
      title={editing === 'new' ? 'Create announcement' : `Edit ${editing.name}`}
      onClose={() => setEditing(null)}
      footer={<>
        <button type="button" className="catalog-button" onClick={() => setEditing(null)}>Cancel</button>
        <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={async () => {
          const res = await mutate('save-announcement', {
            id: editing !== 'new' ? editing.id : undefined,
            name, message, linkLabel, linkHref, treatment, priority, active,
            startAt: startDate ? eatDateTimeToIso(startDate, '00:00') : null,
            endAt: endDate ? eatDateTimeToIso(endDate, '23:59') : null,
          }, 'Announcement saved.');
          if (res.ok) setEditing(null);
        }}>Save announcement</button>
      </>}
    >
      <div style={{ display: 'grid', gap: 12 }}>
        <Field label="Internal name"><input value={name} onChange={e => setName(e.target.value)} placeholder="New Season Collection Notice" /></Field>
        <Field label="Announcement message"><input value={message} onChange={e => setMessage(e.target.value)} placeholder="2026 National Team kits are now available in TZS." /></Field>
        <div className="catalog-fields">
          <Field label="Optional link label"><input value={linkLabel} onChange={e => setLinkLabel(e.target.value)} placeholder="Shop collection" /></Field>
          <Field label="Link destination"><input value={linkHref} onChange={e => setLinkHref(e.target.value)} placeholder="/shop/national-teams" /></Field>
          <Field label="Visual treatment">
            <select value={treatment} onChange={e => setTreatment(e.target.value as AnnouncementTreatment)}>
              {announcementTreatments.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </Field>
          <Field label="Priority (higher wins)"><input type="number" value={priority} onChange={e => setPriority(Number(e.target.value) || 0)} /></Field>
          <Field label="Start date (optional)"><input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} /></Field>
          <Field label="End date (optional)"><input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} /></Field>
        </div>
        <Check label="Active" checked={active} onChange={setActive} />
      </div>
    </Drawer>}
  </div>;
}
