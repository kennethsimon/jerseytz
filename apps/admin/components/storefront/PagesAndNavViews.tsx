'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Copy, Plus, RotateCcw, Trash2, UploadCloud } from 'lucide-react';
import type { Catalogue } from '../../lib/catalogue/model';
import { STORE_TIMEZONE } from '../../lib/discounts/model';
import {
  navItemTypes,
  type ContentBlock,
  type ContentPage,
  type EntitySeoOverride,
  type FaqCategoryRecord,
  type NavigationConfig,
  type NavigationItem,
  type NavItemType,
  type SizeChartRecord,
  type StorefrontCmsState,
} from '../../lib/storefront/model';
import { Check, ConfirmDialog, Field, PageHeading, Section } from '../catalogue/Controls';
import { Drawer } from '../inventory/InventoryShell';
import { adminMediaSrc, MediaPickerDialog, StorefrontSubnav, useStorefrontMutation } from './MediaAndOverview';

const formatEat = new Intl.DateTimeFormat('en-TZ', { dateStyle: 'medium', timeStyle: 'short', timeZone: STORE_TIMEZONE });

export function PagesAndSupportWorkspace({
  initialCms,
  catalogue,
}: {
  initialCms: StorefrontCmsState;
  catalogue: Catalogue;
}) {
  const { cms, pending, feedback, mutate } = useStorefrontMutation(initialCms);
  const [tab, setTab] = useState<'pages' | 'faqs' | 'size-guides'>('pages');
  const [faqs, setFaqs] = useState<FaqCategoryRecord[]>(cms.faqs);
  const [editingChart, setEditingChart] = useState<SizeChartRecord | 'new' | null>(null);
  const router = useRouter();

  // Size chart form state
  const [brand, setBrand] = useState(catalogue.brands[0]?.id ?? 'adidas');
  const [audience, setAudience] = useState<'adult' | 'youth'>('adult');
  const [edition, setEdition] = useState('Fan Stadium Edition');
  const [unit, setUnit] = useState<'cm' | 'in'>('cm');
  const [source, setSource] = useState('https://www.adidas.com/us/help/size_charts');
  const [fitGuidance, setFitGuidance] = useState('Regular supporter fit.');
  const [rows, setRows] = useState<{ size: string; chest: string; waist: string; length: string }[]>([
    { size: 'S', chest: '88–94', waist: '76–82', length: '70' },
    { size: 'M', chest: '95–102', waist: '83–90', length: '72' },
    { size: 'L', chest: '103–111', waist: '91–99', length: '74' },
    { size: 'XL', chest: '112–121', waist: '100–109', length: '76' },
  ]);

  function openChart(c: SizeChartRecord | 'new') {
    if (c === 'new') {
      setBrand(catalogue.brands[0]?.id ?? 'adidas');
      setAudience('adult'); setEdition('Fan Stadium Edition'); setUnit('cm');
      setSource('https://www.adidas.com/us/help/size_charts'); setFitGuidance('');
    } else {
      setBrand(c.brand); setAudience(c.audience); setEdition(c.edition); setUnit(c.unit);
      setSource(c.source); setFitGuidance(c.fitGuidance); setRows(c.rows);
    }
    setEditingChart(c);
  }

  return <div className="catalog-listing">
    <PageHeading
      title="Pages, FAQs & size guides"
      description="Manage informational policy/support pages, structured Help Center FAQs and verified brand size charts."
      actions={<Link className="catalog-button catalog-primary" href="/admin/storefront/pages/new"><Plus size={15} />Create page</Link>}
    />
    <StorefrontSubnav hasDraft={cms.homepageDraft.hasUnpublishedChanges} />
    {feedback}

    <div className="catalog-tabs" role="group" aria-label="Content type">
      <button type="button" aria-pressed={tab === 'pages'} onClick={() => setTab('pages')}>Informational pages<span>{cms.pages.length}</span></button>
      <button type="button" aria-pressed={tab === 'faqs'} onClick={() => setTab('faqs')}>FAQ management<span>{faqs.reduce((s, c) => s + c.entries.length, 0)}</span></button>
      <button type="button" aria-pressed={tab === 'size-guides'} onClick={() => setTab('size-guides')}>Verified size guides<span>{cms.sizeGuides.length}</span></button>
    </div>

    {tab === 'pages' && (
      <section className="admin-panel catalog-table-panel">
        <div className="admin-table-scroll">
          <table className="admin-table catalog-table">
            <thead><tr>
              <th>Page title</th><th>URL slug</th><th>Type</th><th>Status</th><th>Last updated</th><th>Actions</th>
            </tr></thead>
            <tbody>
              {cms.pages.map(p => {
                const tone = p.status === 'published' ? 'success' : p.status === 'draft' ? 'warning' : 'neutral';
                return <tr key={p.id}>
                  <th scope="row">
                    <Link className="catalog-link" href={`/admin/storefront/pages/${p.id}`}><strong>{p.title}</strong></Link>
                    {p.hasUnpublishedDraft && <div><small style={{ color: '#b45309' }}>Unpublished draft edits</small></div>}
                  </th>
                  <td><code>/{p.slug}</code></td>
                  <td>{p.pageType}</td>
                  <td><span className="admin-status" data-tone={tone}><i aria-hidden="true" />{p.status}</span></td>
                  <td>{formatEat.format(new Date(p.updatedAt))}</td>
                  <td>
                    <div className="catalog-actions">
                      <Link className="catalog-button" href={`/admin/storefront/pages/${p.id}`}>Edit</Link>
                      <button type="button" className="catalog-button" disabled={pending} onClick={async () => {
                        const dup = await mutate('duplicate-page', { pageId: p.id }, `Duplicated "${p.title}".`);
                        if (dup.ok && dup.meta?.page) router.push(`/admin/storefront/pages/${(dup.meta.page as ContentPage).id}`);
                      }}><Copy size={14} /></button>
                    </div>
                  </td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
      </section>
    )}

    {tab === 'faqs' && (
      <Section
        title="Help Center FAQ categories & questions"
        description="Structured Q&A displayed on /help. Reorder questions or add new topics."
      >
        <div style={{ display: 'grid', gap: 14 }}>
          {faqs.map((cat, cIdx) => (
            <div key={cat.id} style={{ border: '1px solid #e5e7eb', borderRadius: 6, padding: 12, display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <input
                  value={cat.title}
                  onChange={e => setFaqs(faqs.map((c, i) => i === cIdx ? { ...c, title: e.target.value } : c))}
                  style={{ fontWeight: 700, fontSize: 14, flex: 1 }}
                />
                <Check label="Visible" checked={cat.visible} onChange={v => setFaqs(faqs.map((c, i) => i === cIdx ? { ...c, visible: v } : c))} />
              </div>
              {cat.entries.map((entry, eIdx) => (
                <div key={entry.id} style={{ background: '#fafafa', padding: 10, borderRadius: 6, border: '1px solid #e5e7eb', display: 'grid', gap: 8 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      value={entry.question}
                      placeholder="Question"
                      onChange={e => {
                        const nextEntries = cat.entries.map((en, j) => j === eIdx ? { ...en, question: e.target.value } : en);
                        setFaqs(faqs.map((c, i) => i === cIdx ? { ...c, entries: nextEntries } : c));
                      }}
                      style={{ flex: 1, fontWeight: 600 }}
                    />
                    <button type="button" className="admin-icon" disabled={eIdx === 0} onClick={() => {
                      const copy = [...cat.entries];
                      const [m] = copy.splice(eIdx, 1);
                      copy.splice(eIdx - 1, 0, m);
                      setFaqs(faqs.map((c, i) => i === cIdx ? { ...c, entries: copy } : c));
                    }}><ArrowUp size={14} /></button>
                    <button type="button" className="admin-icon" disabled={eIdx === cat.entries.length - 1} onClick={() => {
                      const copy = [...cat.entries];
                      const [m] = copy.splice(eIdx, 1);
                      copy.splice(eIdx + 1, 0, m);
                      setFaqs(faqs.map((c, i) => i === cIdx ? { ...c, entries: copy } : c));
                    }}><ArrowDown size={14} /></button>
                    <button type="button" className="admin-icon" onClick={() => {
                      const nextEntries = cat.entries.filter((_, j) => j !== eIdx);
                      setFaqs(faqs.map((c, i) => i === cIdx ? { ...c, entries: nextEntries } : c));
                    }}><Trash2 size={14} /></button>
                  </div>
                  <textarea
                    rows={2}
                    value={entry.answer}
                    placeholder="Answer"
                    onChange={e => {
                      const nextEntries = cat.entries.map((en, j) => j === eIdx ? { ...en, answer: e.target.value } : en);
                      setFaqs(faqs.map((c, i) => i === cIdx ? { ...c, entries: nextEntries } : c));
                    }}
                  />
                </div>
              ))}
              <button type="button" className="catalog-button" onClick={() => {
                const nextEntries = [...cat.entries, { id: `faq-${Date.now()}`, question: 'New question', answer: 'Answer details.', linkLabel: '', linkHref: '', keywords: '', visible: true, order: cat.entries.length }];
                setFaqs(faqs.map((c, i) => i === cIdx ? { ...c, entries: nextEntries } : c));
              }}><Plus size={14} />Add question to {cat.title}</button>
            </div>
          ))}
          <div className="catalog-actions">
            <button type="button" className="catalog-button" onClick={() => setFaqs([...faqs, { id: `cat-${Date.now()}`, title: 'New FAQ Category', visible: true, order: faqs.length, entries: [] }])}>
              <Plus size={14} />Add FAQ category
            </button>
            <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={() => mutate('save-faqs', { faqs }, 'Published FAQ updates.')}>
              Save FAQs
            </button>
          </div>
        </div>
      </Section>
    )}

    {tab === 'size-guides' && (
      <Section
        title="Verified jersey size guides"
        description="Configure verified manufacturer measurement tables displayed on /size-guide. Never enter unverified measurements."
      >
        <div style={{ marginBottom: 12 }}>
          <button type="button" className="catalog-button catalog-primary" onClick={() => openChart('new')}><Plus size={14} />Add verified size chart</button>
        </div>
        {cms.sizeGuides.length ? <div className="admin-table-scroll">
          <table className="admin-table catalog-table">
            <thead><tr><th>Brand</th><th>Audience</th><th>Edition</th><th>Unit</th><th>Rows</th><th>Source</th><th>Actions</th></tr></thead>
            <tbody>
              {cms.sizeGuides.map(g => (
                <tr key={g.id}>
                  <th scope="row"><strong>{g.brand}</strong></th>
                  <td>{g.audience}</td>
                  <td>{g.edition}</td>
                  <td>{g.unit}</td>
                  <td>{g.rows.map(r => r.size).join(', ')}</td>
                  <td><a href={g.source} target="_blank" rel="noreferrer">Verified source ↗</a></td>
                  <td>
                    <div className="catalog-actions">
                      <button type="button" className="catalog-button" onClick={() => openChart(g)}>Edit</button>
                      <button type="button" className="catalog-button catalog-danger" disabled={pending} onClick={() => mutate('delete-size-guide', { chartId: g.id }, 'Size guide removed.')}><Trash2 size={14} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div> : <p style={{ fontSize: 13, color: '#71717a', margin: 0 }}>No verified brand size charts added yet.</p>}
      </Section>
    )}

    {editingChart && <Drawer
      title={editingChart === 'new' ? 'Add verified size guide' : `Edit ${editingChart.edition}`}
      onClose={() => setEditingChart(null)}
      footer={<>
        <button type="button" className="catalog-button" onClick={() => setEditingChart(null)}>Cancel</button>
        <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={async () => {
          const res = await mutate('save-size-guide', {
            id: editingChart !== 'new' ? editingChart.id : undefined,
            brand, audience, edition, unit, source, fitGuidance, visible: true, rows,
          }, 'Verified size chart saved.');
          if (res.ok) setEditingChart(null);
        }}>Save size chart</button>
      </>}
    >
      <div style={{ display: 'grid', gap: 12 }}>
        <div className="catalog-fields">
          <Field label="Brand">
            <select value={brand} onChange={e => setBrand(e.target.value)}>
              {catalogue.brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </Field>
          <Field label="Audience">
            <select value={audience} onChange={e => setAudience(e.target.value as 'adult' | 'youth')}>
              <option value="adult">Adult</option>
              <option value="youth">Youth</option>
            </select>
          </Field>
          <Field label="Applicable edition"><input value={edition} onChange={e => setEdition(e.target.value)} /></Field>
          <Field label="Measurement unit">
            <select value={unit} onChange={e => setUnit(e.target.value as 'cm' | 'in')}>
              <option value="cm">Centimetres (cm)</option>
              <option value="in">Inches (in)</option>
            </select>
          </Field>
        </div>
        <Field label="Verified manufacturer source URL"><input value={source} onChange={e => setSource(e.target.value)} /></Field>
        <Field label="Fit guidance"><input value={fitGuidance} onChange={e => setFitGuidance(e.target.value)} /></Field>
        <div>
          <strong style={{ fontSize: 12 }}>Measurements ({unit})</strong>
          <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>
            {rows.map((r, idx) => (
              <div key={idx} style={{ display: 'grid', gridTemplateColumns: '64px 1fr 1fr 1fr auto', gap: 6 }}>
                <input value={r.size} placeholder="Size" onChange={e => setRows(rows.map((row, i) => i === idx ? { ...row, size: e.target.value } : row))} />
                <input value={r.chest} placeholder="Chest" onChange={e => setRows(rows.map((row, i) => i === idx ? { ...row, chest: e.target.value } : row))} />
                <input value={r.waist} placeholder="Waist" onChange={e => setRows(rows.map((row, i) => i === idx ? { ...row, waist: e.target.value } : row))} />
                <input value={r.length} placeholder="Length" onChange={e => setRows(rows.map((row, i) => i === idx ? { ...row, length: e.target.value } : row))} />
                <button type="button" className="admin-icon" onClick={() => setRows(rows.filter((_, i) => i !== idx))}><Trash2 size={14} /></button>
              </div>
            ))}
            <button type="button" className="catalog-button" onClick={() => setRows([...rows, { size: 'XXL', chest: '122–132', waist: '', length: '' }])}><Plus size={14} />Add size row</button>
          </div>
        </div>
      </div>
    </Drawer>}
  </div>;
}

export function PageEditorWorkspace({
  initialCms,
  pageId,
}: {
  initialCms: StorefrontCmsState;
  pageId?: string;
}) {
  const { cms, setCms, pending, feedback, mutate } = useStorefrontMutation(initialCms);
  const existing = pageId ? cms.pages.find(p => p.id === pageId) : undefined;
  const router = useRouter();

  const [title, setTitle] = useState(existing?.title ?? '');
  const [slug, setSlug] = useState(existing?.slug ?? '');
  const [kicker, setKicker] = useState(existing?.kicker ?? 'Customer service');
  const [shortDescription, setShortDescription] = useState(existing?.shortDescription ?? '');
  const [notice, setNotice] = useState(existing?.notice ?? '');
  const [pageType, setPageType] = useState<ContentPage['pageType']>(existing?.pageType ?? 'custom');
  const [seoTitle, setSeoTitle] = useState(existing?.seoTitle ?? '');
  const [seoDescription, setSeoDescription] = useState(existing?.seoDescription ?? '');
  const [blocks, setBlocks] = useState<ContentBlock[]>(existing?.draftBlocks ?? [
    { id: 'b-h1', type: 'heading', sectionId: 'overview', text: 'Overview' },
    { id: 'b-p1', type: 'paragraph', text: 'Add structured informational content here.' },
  ]);
  const [pickerBlockId, setPickerBlockId] = useState<string | null>(null);

  function addBlock(type: ContentBlock['type']) {
    const id = `blk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const next: ContentBlock =
      type === 'heading' ? { id, type: 'heading', sectionId: 'section', text: 'Section heading' }
      : type === 'paragraph' ? { id, type: 'paragraph', text: 'Paragraph text.' }
      : type === 'image' ? { id, type: 'image', src: '/images/storefront/clubs.webp', alt: 'Storefront photograph', caption: '' }
      : type === 'bullet-list' ? { id, type: 'bullet-list', items: ['First point', 'Second point'] }
      : type === 'numbered-list' ? { id, type: 'numbered-list', items: ['Step one', 'Step two'] }
      : type === 'divider' ? { id, type: 'divider' }
      : type === 'cta' ? { id, type: 'cta', label: 'Browse Jerseys', href: '/shop', primary: true }
      : type === 'faq-group' ? { id, type: 'faq-group', categoryId: cms.faqs[0]?.id ?? 'orders' }
      : type === 'contact-card' ? { id, type: 'contact-card', heading: 'Need assistance?', note: 'Reach our support team via the Contact page.' }
      : { id, type: 'table', caption: 'Information table', headers: ['Column A', 'Column B'], rows: [['Value 1', 'Value 2']] };
    setBlocks([...blocks, next]);
  }

  async function save(publishNow: boolean) {
    const res = await mutate('save-page', {
      id: existing?.id,
      slug: slug || title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
      title, kicker, shortDescription, notice, pageType, seoTitle, seoDescription,
      blocks,
      publishNow,
      status: publishNow ? 'published' : (existing?.status ?? 'draft'),
    }, publishNow ? 'Page published to storefront.' : 'Page draft saved.');
    if (res.ok && !existing && res.meta?.page) {
      router.push(`/admin/storefront/pages/${(res.meta.page as ContentPage).id}`);
    }
  }

  return <div className="catalog-listing">
    <PageHeading
      title={existing ? `Edit ${existing.title}` : 'Create informational page'}
      description="Structured, sanitized content blocks (no arbitrary scripts or unsafe embeds)."
      back={{ href: '/admin/storefront/pages', label: 'Pages' }}
      actions={<>
        <button type="button" className="catalog-button" disabled={pending} onClick={() => save(false)}>Save draft</button>
        <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={() => save(true)}><UploadCloud size={15} />Publish page</button>
      </>}
    />
    {feedback}

    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)', gap: 18, alignItems: 'start' }}>
      <div style={{ display: 'grid', gap: 16 }}>
        <Section title="Page details & URL">
          <div className="catalog-fields">
            <Field label="Page title"><input value={title} onChange={e => setTitle(e.target.value)} placeholder="Jersey Care & Washing Guide" /></Field>
            <Field label="URL slug" hint={existing?.isSystemRoute ? 'System route slug is protected' : 'Protected routes (/shop, /checkout, etc.) are blocked'}>
              <input value={slug} readOnly={existing?.isSystemRoute} onChange={e => setSlug(e.target.value)} placeholder="jersey-care-guide" />
            </Field>
            <Field label="Kicker label"><input value={kicker} onChange={e => setKicker(e.target.value)} /></Field>
            <Field label="Page type">
              <select value={pageType} onChange={e => setPageType(e.target.value as ContentPage['pageType'])}>
                <option value="support">Customer support</option>
                <option value="policy">Policy</option>
                <option value="editorial">Editorial</option>
                <option value="custom">Custom informational</option>
              </select>
            </Field>
          </div>
          <Field label="Short intro description"><textarea rows={2} value={shortDescription} onChange={e => setShortDescription(e.target.value)} /></Field>
          <Field label="Optional notice banner"><input value={notice} onChange={e => setNotice(e.target.value)} /></Field>
        </Section>

        <Section title={`Content blocks (${blocks.length})`} description="Add, edit and reorder approved storefront content blocks.">
          <div style={{ display: 'grid', gap: 10 }}>
            {blocks.map((blk, idx) => (
              <div key={blk.id} style={{ border: '1px solid #e5e7eb', borderRadius: 6, padding: 10, background: '#fafafa', display: 'grid', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 12, textTransform: 'uppercase' }}>{blk.type}</strong>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button type="button" className="admin-icon" disabled={idx === 0} onClick={() => {
                      const copy = [...blocks];
                      const [m] = copy.splice(idx, 1);
                      copy.splice(idx - 1, 0, m);
                      setBlocks(copy);
                    }}><ArrowUp size={13} /></button>
                    <button type="button" className="admin-icon" disabled={idx === blocks.length - 1} onClick={() => {
                      const copy = [...blocks];
                      const [m] = copy.splice(idx, 1);
                      copy.splice(idx + 1, 0, m);
                      setBlocks(copy);
                    }}><ArrowDown size={13} /></button>
                    <button type="button" className="admin-icon" onClick={() => setBlocks(blocks.filter((_, i) => i !== idx))}><Trash2 size={13} /></button>
                  </div>
                </div>
                {blk.type === 'heading' && <input value={blk.text} onChange={e => setBlocks(blocks.map((b, i) => i === idx && b.type === 'heading' ? { ...b, text: e.target.value } : b))} />}
                {blk.type === 'paragraph' && <textarea rows={3} value={blk.text} onChange={e => setBlocks(blocks.map((b, i) => i === idx && b.type === 'paragraph' ? { ...b, text: e.target.value } : b))} />}
                {blk.type === 'image' && <div style={{ display: 'grid', gap: 6 }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input value={blk.src} onChange={e => setBlocks(blocks.map((b, i) => i === idx && b.type === 'image' ? { ...b, src: e.target.value } : b))} style={{ flex: 1 }} />
                    <button type="button" className="catalog-button" onClick={() => setPickerBlockId(blk.id)}>Pick media</button>
                  </div>
                  <input value={blk.alt} placeholder="Alt text" onChange={e => setBlocks(blocks.map((b, i) => i === idx && b.type === 'image' ? { ...b, alt: e.target.value } : b))} />
                </div>}
                {(blk.type === 'bullet-list' || blk.type === 'numbered-list') && (
                  <textarea
                    rows={3}
                    value={blk.items.join('\n')}
                    placeholder="One item per line"
                    onChange={e => setBlocks(blocks.map((b, i) => i === idx && (b.type === 'bullet-list' || b.type === 'numbered-list') ? { ...b, items: e.target.value.split('\n') } : b))}
                  />
                )}
                {blk.type === 'cta' && <div className="catalog-fields">
                  <Field label="Label"><input value={blk.label} onChange={e => setBlocks(blocks.map((b, i) => i === idx && b.type === 'cta' ? { ...b, label: e.target.value } : b))} /></Field>
                  <Field label="Destination"><input value={blk.href} onChange={e => setBlocks(blocks.map((b, i) => i === idx && b.type === 'cta' ? { ...b, href: e.target.value } : b))} /></Field>
                </div>}
                {blk.type === 'faq-group' && (
                  <select value={blk.categoryId} onChange={e => setBlocks(blocks.map((b, i) => i === idx && b.type === 'faq-group' ? { ...b, categoryId: e.target.value } : b))}>
                    {cms.faqs.map(f => <option key={f.id} value={f.id}>{f.title}</option>)}
                  </select>
                )}
                {blk.type === 'contact-card' && <div className="catalog-fields">
                  <Field label="Heading"><input value={blk.heading} onChange={e => setBlocks(blocks.map((b, i) => i === idx && b.type === 'contact-card' ? { ...b, heading: e.target.value } : b))} /></Field>
                  <Field label="Note"><input value={blk.note} onChange={e => setBlocks(blocks.map((b, i) => i === idx && b.type === 'contact-card' ? { ...b, note: e.target.value } : b))} /></Field>
                </div>}
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
            {(['heading', 'paragraph', 'bullet-list', 'numbered-list', 'image', 'cta', 'divider', 'faq-group', 'contact-card'] as const).map(t => (
              <button key={t} type="button" className="catalog-button" onClick={() => addBlock(t)}><Plus size={12} />{t}</button>
            ))}
          </div>
        </Section>

        <Section title="Page SEO">
          <Field label="SEO title"><input value={seoTitle} onChange={e => setSeoTitle(e.target.value)} placeholder={`${title || 'Page'} | JerseyTZ`} /></Field>
          <Field label="SEO meta description"><textarea rows={2} value={seoDescription} onChange={e => setSeoDescription(e.target.value)} /></Field>
        </Section>
      </div>

      {/* Live Storefront Page Reading Preview */}
      <Section title="Live page preview" description="Renders using the JerseyTZ informational typography.">
        <div style={{ padding: 18, border: '1px solid #e5e7eb', borderRadius: 6, background: '#fff' }}>
          <p style={{ margin: 0, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#71717a', fontWeight: 700 }}>{kicker}</p>
          <h2 style={{ margin: '4px 0 8px', fontSize: 28, fontWeight: 850 }}>{title || 'Untitled page'}</h2>
          {shortDescription && <p style={{ color: '#52525b', fontSize: 14 }}>{shortDescription}</p>}
          {notice && <div style={{ padding: 10, background: '#f4f4f5', borderInlineStart: '2px solid #d92121', fontSize: 12, margin: '12px 0' }}>{notice}</div>}
          <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
            {blocks.map(b => {
              if (b.type === 'heading') return <h3 key={b.id} style={{ margin: '10px 0 2px', fontSize: 18, fontWeight: 750 }}>{b.text}</h3>;
              if (b.type === 'paragraph') return <p key={b.id} style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: '#27272a' }}>{b.text}</p>;
              if (b.type === 'bullet-list') return <ul key={b.id} style={{ margin: 0, paddingInlineStart: 18, fontSize: 13 }}>{b.items.map((it, i) => <li key={i}>{it}</li>)}</ul>;
              if (b.type === 'numbered-list') return <ol key={b.id} style={{ margin: 0, paddingInlineStart: 18, fontSize: 13 }}>{b.items.map((it, i) => <li key={i}>{it}</li>)}</ol>;
              if (b.type === 'divider') return <hr key={b.id} style={{ border: 0, borderTop: '1px solid #e5e7eb', width: '100%' }} />;
              if (b.type === 'cta') return <div key={b.id}><span style={{ display: 'inline-block', padding: '7px 14px', background: '#111', color: '#fff', fontSize: 12, fontWeight: 700 }}>{b.label} →</span></div>;
              if (b.type === 'image') {
                const s = adminMediaSrc(b.src);
                return s ? <img key={b.id} src={s} alt={b.alt} style={{ maxWidth: '100%', borderRadius: 4 }} /> : null;
              }
              return null;
            })}
          </div>
        </div>
      </Section>
    </div>

    {pickerBlockId && <MediaPickerDialog
      cms={cms}
      onCmsUpdate={setCms}
      onClose={() => setPickerBlockId(null)}
      onSelect={asset => {
        setBlocks(blocks.map(b => b.id === pickerBlockId && b.type === 'image' ? { ...b, src: asset.key, alt: asset.alt } : b));
        setPickerBlockId(null);
      }}
    />}
  </div>;
}

export function NavigationWorkspace({
  initialCms,
  catalogue,
}: {
  initialCms: StorefrontCmsState;
  catalogue: Catalogue;
}) {
  const { cms, pending, feedback, mutate } = useStorefrontMutation(initialCms);
  const [nav, setNav] = useState<NavigationConfig>(cms.navigationDraft);
  const [menuTab, setMenuTab] = useState<'headerMain' | 'headerUtility' | 'mobileLinks' | 'footer'>('headerMain');

  function resolveEntityHref(itemType: NavItemType, targetId: string, fallback: string): string {
    if (itemType === 'page') return `/${targetId.replace(/^\/+/, '')}`;
    if (itemType === 'product') {
      const p = catalogue.products.find(x => x.id === targetId);
      return p ? `/products/${p.slug}` : fallback;
    }
    if (itemType === 'collection') {
      const c = catalogue.collections.find(x => x.id === targetId);
      return c ? (c.landing || `/shop/collection/${c.slug}`) : fallback;
    }
    if (itemType === 'category') return targetId === 'national' ? '/shop/national-teams' : '/shop/club-jerseys';
    if (itemType === 'team') {
      const t = catalogue.teams.find(x => x.id === targetId);
      return t ? `/shop/club/${t.slug}` : fallback;
    }
    if (itemType === 'brand') {
      const b = catalogue.brands.find(x => x.id === targetId);
      return b ? `/shop/brand/${b.slug}` : fallback;
    }
    return fallback;
  }

  function renderItemsEditor(items: NavigationItem[], onChange: (next: NavigationItem[]) => void) {
    return <div style={{ display: 'grid', gap: 8 }}>
      {items.map((it, idx) => (
        <div key={it.id} style={{ border: '1px solid #e5e7eb', borderRadius: 6, padding: 10, background: '#fafafa', display: 'grid', gap: 8 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1.4fr auto', gap: 8, alignItems: 'end' }}>
            <Field label="Display label">
              <input value={it.label} onChange={e => onChange(items.map((row, i) => i === idx ? { ...row, label: e.target.value } : row))} />
            </Field>
            <Field label="Destination type">
              <select value={it.itemType} onChange={e => {
                const nextType = e.target.value as NavItemType;
                onChange(items.map((row, i) => i === idx ? { ...row, itemType: nextType } : row));
              }}>
                {navItemTypes.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </Field>
            <Field label="Destination">
              {it.itemType === 'product' ? (
                <select value={it.targetId} onChange={e => onChange(items.map((row, i) => i === idx ? { ...row, targetId: e.target.value, href: resolveEntityHref('product', e.target.value, row.href) } : row))}>
                  <option value="">Choose product…</option>
                  {catalogue.products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              ) : it.itemType === 'collection' ? (
                <select value={it.targetId} onChange={e => onChange(items.map((row, i) => i === idx ? { ...row, targetId: e.target.value, href: resolveEntityHref('collection', e.target.value, row.href) } : row))}>
                  <option value="">Choose collection…</option>
                  {catalogue.collections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              ) : it.itemType === 'brand' ? (
                <select value={it.targetId} onChange={e => onChange(items.map((row, i) => i === idx ? { ...row, targetId: e.target.value, href: resolveEntityHref('brand', e.target.value, row.href) } : row))}>
                  <option value="">Choose brand…</option>
                  {catalogue.brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              ) : it.itemType === 'team' ? (
                <select value={it.targetId} onChange={e => onChange(items.map((row, i) => i === idx ? { ...row, targetId: e.target.value, href: resolveEntityHref('team', e.target.value, row.href) } : row))}>
                  <option value="">Choose team…</option>
                  {catalogue.teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              ) : (
                <input value={it.href} placeholder={it.itemType === 'external' ? 'https://...' : '/our-story'} onChange={e => onChange(items.map((row, i) => i === idx ? { ...row, href: e.target.value } : row))} />
              )}
            </Field>
            <div style={{ display: 'flex', gap: 4 }}>
              <button type="button" className="admin-icon" disabled={idx === 0} onClick={() => {
                const c = [...items]; const [m] = c.splice(idx, 1); c.splice(idx - 1, 0, m); onChange(c);
              }}><ArrowUp size={14} /></button>
              <button type="button" className="admin-icon" disabled={idx === items.length - 1} onClick={() => {
                const c = [...items]; const [m] = c.splice(idx, 1); c.splice(idx + 1, 0, m); onChange(c);
              }}><ArrowDown size={14} /></button>
              <button type="button" className="admin-icon" onClick={() => onChange(items.filter((_, i) => i !== idx))}><Trash2 size={14} /></button>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 16, alignItems: 'center', fontSize: 12 }}>
            <Check label="Visible" checked={it.visible} onChange={v => onChange(items.map((row, i) => i === idx ? { ...row, visible: v } : row))} />
            {it.itemType === 'external' && <Check label="Open in new tab" checked={it.openInNewTab} onChange={v => onChange(items.map((row, i) => i === idx ? { ...row, openInNewTab: v } : row))} />}
            <span style={{ color: '#71717a' }}>Resolves to: <code>{it.href}</code></span>
          </div>
        </div>
      ))}
      <button type="button" className="catalog-button" onClick={() => onChange([
        ...items,
        { id: `nav-${Date.now()}`, label: 'New link', itemType: 'page', targetId: '', href: '/shop', parentId: '', order: items.length, visible: true, openInNewTab: false },
      ])}><Plus size={14} />Add menu item</button>
    </div>;
  }

  return <div className="catalog-listing">
    <PageHeading
      title="Navigation management"
      description="Configure main header links, utility bar, mobile drawer and footer columns. Unsafe URL schemes and circular hierarchies are blocked."
      actions={<>
        <button type="button" className="catalog-button" disabled={pending} onClick={() => mutate('save-navigation', { navigation: nav, publishNow: false }, 'Navigation draft saved.')}>Save draft</button>
        <button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={() => mutate('save-navigation', { navigation: nav, publishNow: true }, 'Navigation published to storefront.')}><UploadCloud size={15} />Publish menus</button>
      </>}
    />
    <StorefrontSubnav hasDraft={cms.homepageDraft.hasUnpublishedChanges} />
    {feedback}

    {/* Live Header & Footer Draft Preview */}
    <Section title="Live header & footer preview" description="Reflects your current draft navigation structure.">
      <div style={{ border: '1px solid #e5e7eb', borderRadius: 6, overflow: 'hidden' }}>
        <div style={{ background: '#f5f5f5', padding: '6px 16px', display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#52525b' }}>
          <span>{cms.settings.utilityTagline}</span>
          <div style={{ display: 'flex', gap: 12 }}>
            {nav.headerUtility.filter(i => i.visible).map(i => <span key={i.id}>{i.label}</span>)}
          </div>
        </div>
        <div style={{ background: '#fff', padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e5e7eb' }}>
          <strong style={{ fontSize: 16 }}>{cms.settings.logoPrimary}<span style={{ color: '#d92121' }}>{cms.settings.logoAccent}</span>.</strong>
          <div style={{ display: 'flex', gap: 14, fontSize: 13, fontWeight: 500 }}>
            {nav.headerMain.filter(i => i.visible).map(i => <span key={i.id}>{i.label}</span>)}
          </div>
        </div>
        <div style={{ background: '#111', color: '#fff', padding: 16, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14, fontSize: 12 }}>
          {nav.footerColumns.map(col => (
            <div key={col.id}>
              <strong style={{ display: 'block', marginBottom: 6 }}>{col.title}</strong>
              <div style={{ display: 'grid', gap: 4, opacity: 0.8 }}>
                {col.items.filter(i => i.visible).map(i => <span key={i.id}>{i.label}</span>)}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Section>

    <div className="catalog-tabs" role="group">
      <button type="button" aria-pressed={menuTab === 'headerMain'} onClick={() => setMenuTab('headerMain')}>Main header ({nav.headerMain.length})</button>
      <button type="button" aria-pressed={menuTab === 'headerUtility'} onClick={() => setMenuTab('headerUtility')}>Utility bar ({nav.headerUtility.length})</button>
      <button type="button" aria-pressed={menuTab === 'mobileLinks'} onClick={() => setMenuTab('mobileLinks')}>Mobile secondary ({nav.mobileLinks.length})</button>
      <button type="button" aria-pressed={menuTab === 'footer'} onClick={() => setMenuTab('footer')}>Footer columns ({nav.footerColumns.length})</button>
    </div>

    <Section title="Menu items">
      {menuTab === 'headerMain' && renderItemsEditor(nav.headerMain, next => setNav({ ...nav, headerMain: next }))}
      {menuTab === 'headerUtility' && renderItemsEditor(nav.headerUtility, next => setNav({ ...nav, headerUtility: next }))}
      {menuTab === 'mobileLinks' && renderItemsEditor(nav.mobileLinks, next => setNav({ ...nav, mobileLinks: next }))}
      {menuTab === 'footer' && (
        <div style={{ display: 'grid', gap: 16 }}>
          {nav.footerColumns.map((col, cIdx) => (
            <div key={col.id} style={{ border: '1px solid #e5e7eb', borderRadius: 6, padding: 12, display: 'grid', gap: 10 }}>
              <Field label={`Footer column ${cIdx + 1} heading`}>
                <input value={col.title} onChange={e => setNav({
                  ...nav,
                  footerColumns: nav.footerColumns.map((c, i) => i === cIdx ? { ...c, title: e.target.value } : c),
                })} />
              </Field>
              {renderItemsEditor(col.items, nextItems => setNav({
                ...nav,
                footerColumns: nav.footerColumns.map((c, i) => i === cIdx ? { ...c, items: nextItems } : c),
              }))}
            </div>
          ))}
        </div>
      )}
    </Section>
  </div>;
}

export function SeoSettingsWorkspace({
  initialCms,
  catalogue,
}: {
  initialCms: StorefrontCmsState;
  catalogue: Catalogue;
}) {
  const { cms, setCms, pending, feedback, mutate } = useStorefrontMutation(initialCms);
  const [storeName, setStoreName] = useState(cms.seo.storeName);
  const [defaultTitle, setDefaultTitle] = useState(cms.seo.defaultTitle);
  const [titleTemplate, setTitleTemplate] = useState(cms.seo.titleTemplate);
  const [defaultDescription, setDefaultDescription] = useState(cms.seo.defaultDescription);
  const [defaultSocialImage, setDefaultSocialImage] = useState(cms.seo.defaultSocialImage);
  const [canonicalOrigin, setCanonicalOrigin] = useState(cms.seo.canonicalOrigin);
  const [allowIndexing, setAllowIndexing] = useState(cms.seo.allowIndexing);
  const [overrides, setOverrides] = useState<EntitySeoOverride[]>(cms.seo.overrides);
  const [pickerOpen, setPickerOpen] = useState(false);

  const [ovType, setOvType] = useState<EntitySeoOverride['entityType']>('product');
  const [ovId, setOvId] = useState(catalogue.products[0]?.id ?? '');

  const currentOverride = overrides.find(o => o.entityType === ovType && o.entityId === ovId) ?? {
    entityType: ovType, entityId: ovId, seoTitle: '', seoDescription: '', ogImage: '', noIndex: false,
  };

  function upsertOverride(patch: Partial<EntitySeoOverride>) {
    const next = { ...currentOverride, ...patch };
    const rest = overrides.filter(o => !(o.entityType === ovType && o.entityId === ovId));
    setOverrides([...rest, next]);
  }

  const ogSrc = adminMediaSrc(defaultSocialImage);

  return <div className="catalog-listing">
    <PageHeading
      title="SEO & metadata"
      description="Configure Next.js metadata defaults, entity overrides, search snippet previews and Open Graph social cards."
      actions={<button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={() => mutate('save-seo', {
        storeName, defaultTitle, titleTemplate, defaultDescription, defaultSocialImage, canonicalOrigin, allowIndexing, overrides,
      }, 'SEO configuration saved.')}>Save SEO settings</button>}
    />
    <StorefrontSubnav hasDraft={cms.homepageDraft.hasUnpublishedChanges} />
    {feedback}

    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.35fr) minmax(0, 1fr)', gap: 18, alignItems: 'start' }}>
      <div style={{ display: 'grid', gap: 16 }}>
        <Section title="Global SEO defaults" description="In local development, file-backed CMS metadata updates apply dynamically in dev server rendering; production public sitemaps require a connected database backend.">
          <div className="catalog-fields">
            <Field label="Store name"><input value={storeName} onChange={e => setStoreName(e.target.value)} /></Field>
            <Field label="Title template"><input value={titleTemplate} onChange={e => setTitleTemplate(e.target.value)} placeholder="%s | JerseyTZ" /></Field>
          </div>
          <Field label="Default page title" hint={`${defaultTitle.length} characters (typical guidance: 50–60)`}>
            <input value={defaultTitle} onChange={e => setDefaultTitle(e.target.value)} />
          </Field>
          <Field label="Default meta description" hint={`${defaultDescription.length} characters (typical guidance: 120–160)`}>
            <textarea rows={3} value={defaultDescription} onChange={e => setDefaultDescription(e.target.value)} />
          </Field>
          <Field label="Default social sharing image">
            <div style={{ display: 'flex', gap: 6 }}>
              <input value={defaultSocialImage} onChange={e => setDefaultSocialImage(e.target.value)} style={{ flex: 1 }} />
              <button type="button" className="catalog-button" onClick={() => setPickerOpen(true)}>Library</button>
            </div>
          </Field>
          <Field label="Configured canonical storefront URL (leave blank until production domain is verified)">
            <input value={canonicalOrigin} onChange={e => setCanonicalOrigin(e.target.value)} placeholder="https://..." />
          </Field>
          <Check label="Allow search engine indexing on public published pages (admin, auth, checkout & drafts always remain noindex)" checked={allowIndexing} onChange={setAllowIndexing} />
        </Section>

        <Section title="Entity-specific SEO overrides">
          <div className="catalog-fields">
            <Field label="Entity type">
              <select value={ovType} onChange={e => {
                const nt = e.target.value as EntitySeoOverride['entityType'];
                setOvType(nt);
                setOvId(nt === 'homepage' ? 'homepage' : nt === 'product' ? (catalogue.products[0]?.id ?? '') : nt === 'collection' ? (catalogue.collections[0]?.id ?? '') : nt === 'brand' ? (catalogue.brands[0]?.id ?? '') : nt === 'team' ? (catalogue.teams[0]?.id ?? '') : (cms.pages[0]?.slug ?? ''));
              }}>
                <option value="homepage">Homepage</option>
                <option value="product">Product</option>
                <option value="collection">Collection</option>
                <option value="team">Team</option>
                <option value="brand">Brand</option>
                <option value="page">Informational page</option>
              </select>
            </Field>
            {ovType !== 'homepage' && (
              <Field label="Select entity">
                <select value={ovId} onChange={e => setOvId(e.target.value)}>
                  {ovType === 'product' && catalogue.products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  {ovType === 'collection' && catalogue.collections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  {ovType === 'team' && catalogue.teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                  {ovType === 'brand' && catalogue.brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                  {ovType === 'page' && cms.pages.map(p => <option key={p.slug} value={p.slug}>{p.title}</option>)}
                </select>
              </Field>
            )}
          </div>
          <Field label="Override SEO title"><input value={currentOverride.seoTitle} onChange={e => upsertOverride({ seoTitle: e.target.value })} /></Field>
          <Field label="Override meta description"><textarea rows={2} value={currentOverride.seoDescription} onChange={e => upsertOverride({ seoDescription: e.target.value })} /></Field>
          <Check label="Restrict indexing (noindex) for this entity" checked={currentOverride.noIndex} onChange={v => upsertOverride({ noIndex: v })} />
        </Section>
      </div>

      <div style={{ display: 'grid', gap: 16 }}>
        <Section title="Search result preview" description="Illustrative snippet layout; search engines adjust display dynamically.">
          <div style={{ padding: 14, border: '1px solid #e5e7eb', borderRadius: 6, background: '#fff' }}>
            <div style={{ fontSize: 12, color: '#3f3f46' }}>{canonicalOrigin || 'https://your-configured-domain.tz'} ›</div>
            <div style={{ fontSize: 17, color: '#1a0dab', fontWeight: 600, margin: '3px 0' }}>{currentOverride.seoTitle || defaultTitle}</div>
            <p style={{ margin: 0, fontSize: 13, color: '#4d5156', lineHeight: 1.45 }}>{currentOverride.seoDescription || defaultDescription}</p>
          </div>
        </Section>

        <Section title="Social sharing preview (Open Graph)">
          <div style={{ border: '1px solid #e5e7eb', borderRadius: 8, overflow: 'hidden', background: '#fafafa' }}>
            <div style={{ aspectRatio: '1.91 / 1', background: '#27272a', display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
              {ogSrc && <img src={ogSrc} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
            </div>
            <div style={{ padding: 12 }}>
              <div style={{ fontSize: 11, textTransform: 'uppercase', color: '#71717a' }}>{storeName}</div>
              <strong style={{ fontSize: 14, display: 'block', margin: '3px 0' }}>{currentOverride.seoTitle || defaultTitle}</strong>
              <p style={{ margin: 0, fontSize: 12, color: '#52525b' }}>{currentOverride.seoDescription || defaultDescription}</p>
            </div>
          </div>
        </Section>
      </div>
    </div>

    {pickerOpen && <MediaPickerDialog
      cms={cms}
      onCmsUpdate={setCms}
      onClose={() => setPickerOpen(false)}
      onSelect={asset => {
        setDefaultSocialImage(asset.key);
        setPickerOpen(false);
      }}
    />}
  </div>;
}

export function StorefrontSettingsWorkspace({ initialCms }: { initialCms: StorefrontCmsState }) {
  const { cms, pending, feedback, mutate } = useStorefrontMutation(initialCms);
  const [form, setForm] = useState(cms.settings);

  return <div className="catalog-listing">
    <PageHeading
      title="Storefront settings"
      description="Configure verified brand labels, support contact channels and footer details while preserving the approved JerseyTZ design system."
      actions={<button type="button" className="catalog-button catalog-primary" disabled={pending} onClick={() => mutate('save-settings', form, 'Storefront settings saved.')}>Save settings</button>}
    />
    <StorefrontSubnav hasDraft={cms.homepageDraft.hasUnpublishedChanges} />
    {feedback}

    <Section title="Brand & wordmark" description="Typography, spacing and colours remain locked to the approved JerseyTZ design tokens.">
      <div className="catalog-fields">
        <Field label="Store display name"><input value={form.storeName} onChange={e => setForm({ ...form, storeName: e.target.value })} /></Field>
        <Field label="Header utility bar tagline"><input value={form.utilityTagline} onChange={e => setForm({ ...form, utilityTagline: e.target.value })} /></Field>
        <Field label="Wordmark primary"><input value={form.logoPrimary} onChange={e => setForm({ ...form, logoPrimary: e.target.value })} /></Field>
        <Field label="Wordmark bold accent"><input value={form.logoAccent} onChange={e => setForm({ ...form, logoAccent: e.target.value })} /></Field>
        <Field label="Footer tagline"><input value={form.tagline} onChange={e => setForm({ ...form, tagline: e.target.value })} /></Field>
        <Field label="Footer copyright text"><input value={form.footerCopyright} onChange={e => setForm({ ...form, footerCopyright: e.target.value })} /></Field>
      </div>
    </Section>

    <Section title="Verified customer support & social links" description="Only enter verified business contact details. Blank channels are omitted cleanly on the storefront.">
      <div className="catalog-fields">
        <Field label="Support email"><input type="email" value={form.contactEmail} onChange={e => setForm({ ...form, contactEmail: e.target.value })} placeholder="Leave blank until active" /></Field>
        <Field label="Support phone"><input value={form.contactPhone} onChange={e => setForm({ ...form, contactPhone: e.target.value })} placeholder="+255 ..." /></Field>
        <Field label="WhatsApp number"><input value={form.whatsappPhone} onChange={e => setForm({ ...form, whatsappPhone: e.target.value })} placeholder="+255 ..." /></Field>
        <Field label="Instagram URL"><input value={form.socialLinks.instagram} onChange={e => setForm({ ...form, socialLinks: { ...form.socialLinks, instagram: e.target.value } })} placeholder="https://instagram.com/..." /></Field>
        <Field label="X / Twitter URL"><input value={form.socialLinks.x} onChange={e => setForm({ ...form, socialLinks: { ...form.socialLinks, x: e.target.value } })} placeholder="https://x.com/..." /></Field>
        <Field label="TikTok URL"><input value={form.socialLinks.tiktok} onChange={e => setForm({ ...form, socialLinks: { ...form.socialLinks, tiktok: e.target.value } })} placeholder="https://tiktok.com/..." /></Field>
      </div>
    </Section>
  </div>;
}

export function RevisionsWorkspace({ initialCms }: { initialCms: StorefrontCmsState }) {
  const { cms, pending, feedback, mutate } = useStorefrontMutation(initialCms);
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [restoreId, setRestoreId] = useState<string | null>(null);

  const inspected = cms.revisions.find(r => r.id === inspectId);

  return <div className="catalog-listing">
    <PageHeading
      title="Content revision history"
      description="Audit publication history and restore previous snapshots safely as new drafts without overwriting live content."
    />
    <StorefrontSubnav hasDraft={cms.homepageDraft.hasUnpublishedChanges} />
    {feedback}

    <section className="admin-panel catalog-table-panel">
      <div className="admin-table-scroll">
        <table className="admin-table catalog-table">
          <thead><tr>
            <th>Revision</th><th>Content type</th><th>Content name</th><th>Change summary</th><th>Actor</th><th>Published</th><th>Actions</th>
          </tr></thead>
          <tbody>
            {cms.revisions.map(rev => (
              <tr key={rev.id}>
                <th scope="row"><code>{rev.reference}</code></th>
                <td>{rev.contentType}</td>
                <td><strong>{rev.contentName}</strong></td>
                <td>{rev.summary}</td>
                <td>{rev.actor}</td>
                <td>{rev.publishedAt ? formatEat.format(new Date(rev.publishedAt)) : formatEat.format(new Date(rev.createdAt))}</td>
                <td>
                  <div className="catalog-actions">
                    <button type="button" className="catalog-button" onClick={() => setInspectId(rev.id)}>Inspect</button>
                    {['homepage', 'navigation', 'page', 'banner'].includes(rev.contentType) && (
                      <button type="button" className="catalog-button" disabled={pending} onClick={() => setRestoreId(rev.id)}>
                        <RotateCcw size={14} />Restore as draft
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>

    {inspected && <Drawer title={`Revision ${inspected.reference} — ${inspected.contentName}`} onClose={() => setInspectId(null)}>
      <div style={{ display: 'grid', gap: 10 }}>
        <p style={{ margin: 0, fontSize: 13 }}><strong>Summary:</strong> {inspected.summary}</p>
        <p style={{ margin: 0, fontSize: 12, color: '#52525b' }}>Actor: {inspected.actor} · Recorded {formatEat.format(new Date(inspected.createdAt))}</p>
        <pre style={{ background: '#f4f4f5', padding: 12, borderRadius: 6, fontSize: 11, maxHeight: 380, overflow: 'auto' }}>
          {JSON.stringify(inspected.payload, null, 2)}
        </pre>
      </div>
    </Drawer>}

    {restoreId && <ConfirmDialog
      title="Restore revision as draft?"
      action="Restore to draft"
      pending={pending}
      cancel={() => setRestoreId(null)}
      confirm={async () => {
        await mutate('restore-revision', { revisionId: restoreId }, 'Revision restored as a draft. Review and publish when ready.');
        setRestoreId(null);
      }}
    >
      <p>This loads the selected revision into your draft workspace. Currently published storefront content remains untouched until you review and publish.</p>
    </ConfirmDialog>}
  </div>;
}
