'use client';

import Link from 'next/link';
import { Info, Lock, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { formatPrice } from '../../lib/commerce';
import { locationTypes, type InventoryLocation, type InventoryState, type LocationType } from '../../lib/inventory/model';
import {
  calculateConfiguredTax,
  type LocationExtendedCapability,
  type SystemSettingsState,
  type TaxRule,
} from '../../lib/settings/model';
import type { MediaAsset } from '../../lib/storefront/model';
import { useCan } from './PermissionContext';
import { SettingsWorkspaceShell, useSettingsMutation } from './SettingsShell';

/* =========================================================
   MODULE H.1 — /admin/settings/general
   ========================================================= */
export function GeneralSettingsView({
  initialSettings,
  mediaAssets,
}: {
  initialSettings: SystemSettingsState;
  mediaAssets: readonly MediaAsset[];
}) {
  const { settings, pending, feedback, error, mutate } = useSettingsMutation(initialSettings);
  const canManage = useCan('settings.manage');
  const [form, setForm] = useState(settings.general);

  const dirty = JSON.stringify(form) !== JSON.stringify(settings.general);

  return (
    <SettingsWorkspaceShell
      title="General settings"
      description="Configure store display identity, public customer contact channels and shared storefront branding."
      dirty={dirty && canManage}
      saving={pending}
      onSave={() => mutate('save-general', form, 'General store settings saved and synced with Storefront CMS.')}
      onDiscard={() => setForm(settings.general)}
      feedback={feedback}
      error={error}
    >
      <section className="stg-card">
        <div className="stg-card-head">
          <div>
            <h2>Store identity & public contact</h2>
            <p>Authoritative source shared with Storefront CMS header, footer and support pages</p>
          </div>
        </div>
        <div className="stg-grid-2">
          <label className="catalog-field">
            <span>Store display name *</span>
            <input type="text" value={form.storeDisplayName} disabled={!canManage} onChange={e => setForm({ ...form, storeDisplayName: e.target.value })} />
          </label>
          <label className="catalog-field">
            <span>Legal business name (optional)</span>
            <input type="text" value={form.legalBusinessName} disabled={!canManage} onChange={e => setForm({ ...form, legalBusinessName: e.target.value })} placeholder="Leave blank until verified" />
          </label>
          <label className="catalog-field">
            <span>Public support email</span>
            <input type="email" value={form.contactEmail} disabled={!canManage} onChange={e => setForm({ ...form, contactEmail: e.target.value })} placeholder="support@jerseytz.co.tz" />
          </label>
          <label className="catalog-field">
            <span>Public telephone</span>
            <input type="tel" value={form.contactPhone} disabled={!canManage} onChange={e => setForm({ ...form, contactPhone: e.target.value })} placeholder="+255 712 000 000" />
          </label>
          <label className="catalog-field">
            <span>WhatsApp customer contact</span>
            <input type="tel" value={form.whatsappPhone} disabled={!canManage} onChange={e => setForm({ ...form, whatsappPhone: e.target.value })} placeholder="+255 712 000 000" />
          </label>
          <label className="catalog-field">
            <span>Public website URL</span>
            <input type="url" value={form.websiteUrl} disabled={!canManage} onChange={e => setForm({ ...form, websiteUrl: e.target.value })} />
          </label>
        </div>
        <label className="catalog-field">
          <span>Store description</span>
          <textarea rows={2} value={form.storeDescription} disabled={!canManage} onChange={e => setForm({ ...form, storeDescription: e.target.value })} />
        </label>
      </section>

      <section className="stg-card">
        <div className="stg-card-head">
          <div>
            <h2>Shared branding & media assets</h2>
            <p>Reuses verified assets from the JerseyTZ Media Library</p>
          </div>
          <Link href="/admin/storefront/media" className="catalog-link" style={{ fontSize: 12 }}>Open Media Library →</Link>
        </div>
        <div className="stg-grid-3">
          <label className="catalog-field">
            <span>Wordmark primary text</span>
            <input type="text" value={form.logoPrimary} disabled={!canManage} onChange={e => setForm({ ...form, logoPrimary: e.target.value })} />
          </label>
          <label className="catalog-field">
            <span>Red accent character</span>
            <input type="text" value={form.logoAccent} disabled={!canManage} onChange={e => setForm({ ...form, logoAccent: e.target.value })} />
          </label>
          <label className="catalog-field">
            <span>Admin workspace subtitle</span>
            <input type="text" value={form.adminBrandSubtitle} disabled={!canManage} onChange={e => setForm({ ...form, adminBrandSubtitle: e.target.value })} />
          </label>
        </div>
        <div className="stg-grid-2">
          <label className="catalog-field">
            <span>Favicon asset path</span>
            <input type="text" value={form.faviconKey} disabled={!canManage} onChange={e => setForm({ ...form, faviconKey: e.target.value })} />
          </label>
          <label className="catalog-field">
            <span>Default social sharing image</span>
            <select value={form.defaultSocialImage} disabled={!canManage} onChange={e => setForm({ ...form, defaultSocialImage: e.target.value })}>
              <option value={form.defaultSocialImage}>{form.defaultSocialImage}</option>
              {mediaAssets.map(m => (
                <option key={m.id} value={m.key}>{m.filename} ({m.key})</option>
              ))}
            </select>
          </label>
        </div>
      </section>
    </SettingsWorkspaceShell>
  );
}

/* =========================================================
   MODULE H.2 — /admin/settings/business
   ========================================================= */
export function BusinessInfoView({ initialSettings }: { initialSettings: SystemSettingsState }) {
  const { settings, pending, feedback, error, mutate } = useSettingsMutation(initialSettings);
  const canManage = useCan('settings.manage');
  const [form, setForm] = useState(settings.business);
  const dirty = JSON.stringify(form) !== JSON.stringify(settings.business);

  return (
    <SettingsWorkspaceShell
      title="Business information"
      description="Private corporate registration, tax identification and legal address records."
      dirty={dirty && canManage}
      saving={pending}
      onSave={() => mutate('save-business', form, 'Business information updated.')}
      onDiscard={() => setForm(settings.business)}
      feedback={feedback}
      error={error}
    >
      <div className="an-notice">
        <Lock size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Private legal records:</strong> Registration numbers, TIN and corporate contact details entered here are never exposed through public storefront services (`toPublicStoreConfiguration` excludes them). No unverified registration or tax numbers are pre-populated.
        </div>
      </div>

      <section className="stg-card">
        <div className="stg-grid-2">
          <label className="catalog-field">
            <span>Registered corporate name</span>
            <input type="text" value={form.registeredBusinessName} disabled={!canManage} onChange={e => setForm({ ...form, registeredBusinessName: e.target.value })} placeholder="Enter verified BRELA registered name" />
          </label>
          <label className="catalog-field">
            <span>Trading name</span>
            <input type="text" value={form.tradingName} disabled={!canManage} onChange={e => setForm({ ...form, tradingName: e.target.value })} />
          </label>
          <label className="catalog-field">
            <span>Business registration number (BRELA)</span>
            <input type="text" value={form.registrationNumber} disabled={!canManage} onChange={e => setForm({ ...form, registrationNumber: e.target.value })} placeholder="Unrecorded" />
          </label>
          <label className="catalog-field">
            <span>Tax Identification Number (TRA TIN)</span>
            <input type="text" value={form.taxIdentificationNumber} disabled={!canManage} onChange={e => setForm({ ...form, taxIdentificationNumber: e.target.value })} placeholder="Unrecorded" />
          </label>
          <label className="catalog-field">
            <span>Country</span>
            <input type="text" value={form.country} disabled={!canManage} onChange={e => setForm({ ...form, country: e.target.value })} />
          </label>
          <label className="catalog-field">
            <span>Region</span>
            <input type="text" value={form.region} disabled={!canManage} onChange={e => setForm({ ...form, region: e.target.value })} />
          </label>
          <label className="catalog-field">
            <span>District</span>
            <input type="text" value={form.district} disabled={!canManage} onChange={e => setForm({ ...form, district: e.target.value })} />
          </label>
          <label className="catalog-field">
            <span>Postal information (P.O. Box)</span>
            <input type="text" value={form.postalInformation} disabled={!canManage} onChange={e => setForm({ ...form, postalInformation: e.target.value })} />
          </label>
          <label className="catalog-field">
            <span>Private legal contact email</span>
            <input type="email" value={form.privateContactEmail} disabled={!canManage} onChange={e => setForm({ ...form, privateContactEmail: e.target.value })} />
          </label>
          <label className="catalog-field">
            <span>Private legal telephone</span>
            <input type="tel" value={form.privateContactPhone} disabled={!canManage} onChange={e => setForm({ ...form, privateContactPhone: e.target.value })} />
          </label>
        </div>
        <label className="catalog-field">
          <span>Registered street / plot address</span>
          <input type="text" value={form.streetAddress} disabled={!canManage} onChange={e => setForm({ ...form, streetAddress: e.target.value })} />
        </label>
      </section>
    </SettingsWorkspaceShell>
  );
}

/* =========================================================
   MODULE I — /admin/settings/locations
   ========================================================= */
export function BusinessLocationsView({
  initialSettings,
  initialInventory,
}: {
  initialSettings: SystemSettingsState;
  initialInventory: InventoryState;
}) {
  const { settings, pending, feedback, error, mutate } = useSettingsMutation(initialSettings);
  const canManage = useCan('settings.manage');
  const [locations, setLocations] = useState<InventoryLocation[]>(initialInventory.locations);
  const [editing, setEditing] = useState<{
    loc: {
      id?: string;
      name: string;
      code: string;
      type: LocationType;
      region: string;
      district: string;
      street: string;
      contact: string;
      active: boolean;
      isDefault: boolean;
      notes: string;
    };
    cap: LocationExtendedCapability;
  } | null>(null);

  function openNew() {
    setEditing({
      loc: {
        name: '',
        code: '',
        type: 'retail',
        region: 'Dar es Salaam',
        district: '',
        street: '',
        contact: '',
        active: true,
        isDefault: false,
        notes: '',
      },
      cap: {
        locationId: 'new',
        ward: '',
        contactPerson: '',
        operatingHours: 'Mon–Sat · 09:00–19:00 EAT',
        supportsStorage: true,
        supportsFulfillment: true,
        supportsPickup: true,
        supportsPersonalization: false,
        supportsManualSales: true,
      },
    });
  }

  function openEdit(loc: InventoryLocation) {
    const existingCap = settings.locationCapabilities[loc.id] ?? {
      locationId: loc.id,
      ward: '',
      contactPerson: '',
      operatingHours: 'Mon–Sat · 09:00–19:00 EAT',
      supportsStorage: true,
      supportsFulfillment: true,
      supportsPickup: loc.type === 'retail' || loc.type === 'pickup',
      supportsPersonalization: loc.type === 'personalization',
      supportsManualSales: loc.type === 'retail',
    };
    setEditing({ loc: { ...loc }, cap: { ...existingCap } });
  }

  async function saveLocAndCap() {
    if (!editing) return;
    const res = await fetch('/admin-api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'location-save',
        revision: settings.revision,
        payload: { location: editing.loc, capability: editing.cap },
      }),
    });
    const json = await res.json();
    if (res.ok && json.inventory) {
      setLocations(json.inventory.locations);
      setEditing(null);
    } else {
      await mutate('save-general', settings.general); // surfaces error via hook if needed
    }
  }

  async function removeLocation(loc: InventoryLocation) {
    const res = await mutate('location-delete', { locationId: loc.id }, `Removed unused location ${loc.name}.`);
    if (res.ok) {
      setLocations(prev => prev.filter(l => l.id !== loc.id));
    }
  }

  return (
    <SettingsWorkspaceShell
      title="Business locations"
      description="Unified retail stores, warehouses, pickup points and jersey personalization facilities."
      feedback={feedback}
      error={error}
      actions={
        <>
          <Link href="/admin/inventory/locations" className="catalog-button">Inventory stock view →</Link>
          {canManage && (
            <button type="button" className="catalog-button catalog-primary" onClick={openNew}>
              <Plus size={14} /> Add location
            </button>
          )}
        </>
      }
    >
      <div className="an-notice">
        <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Single authoritative location registry:</strong> Locations configured here are shared directly with Inventory Balances, Stock Transfers, Order Fulfillment, Personalization Jobs and Staff Location Access. Locations with active stock, historical orders or assigned staff cannot be deleted.
        </div>
      </div>

      <section className="stg-card">
        <div style={{ overflowX: 'auto' }}>
          <table className="catalog-table">
            <thead>
              <tr>
                <th>Location</th>
                <th>Code · Type</th>
                <th>Region / District</th>
                <th>Capabilities</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {locations.map(loc => {
                const cap = settings.locationCapabilities[loc.id];
                const caps = [
                  cap?.supportsStorage !== false ? 'Storage' : null,
                  cap?.supportsFulfillment !== false ? 'Fulfillment' : null,
                  cap?.supportsPickup ? 'Pickup' : null,
                  cap?.supportsPersonalization ? 'Printing' : null,
                  cap?.supportsManualSales ? 'POS/Manual' : null,
                ].filter(Boolean);
                return (
                  <tr key={loc.id}>
                    <td>
                      <strong>{loc.name}</strong>
                      {loc.isDefault && <span className="stg-badge" data-tone="info" style={{ marginLeft: 6 }}>Default</span>}
                      {cap?.operatingHours && <div style={{ fontSize: 11, color: 'var(--admin-secondary)' }}>{cap.operatingHours}</div>}
                    </td>
                    <td><code>{loc.code}</code> · {loc.type}</td>
                    <td>{loc.region}{loc.district ? ` · ${loc.district}` : ''}</td>
                    <td>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {caps.map(c => <span key={c} className="stg-badge">{c}</span>)}
                      </div>
                    </td>
                    <td>
                      <span className="stg-badge" data-tone={loc.active ? 'success' : undefined}>
                        {loc.active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {canManage && (
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button type="button" className="catalog-button" style={{ minHeight: 28, fontSize: 11.5 }} onClick={() => openEdit(loc)}>
                            Configure
                          </button>
                          {!loc.isDefault && (
                            <button type="button" className="catalog-button catalog-text-danger" style={{ minHeight: 28 }} disabled={pending} onClick={() => removeLocation(loc)} title="Delete if unreferenced">
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {editing && (
        <div className="an-drawer-backdrop" role="dialog" aria-modal="true" onClick={() => setEditing(null)}>
          <div className="an-drawer" onClick={e => e.stopPropagation()}>
            <h2>{editing.loc.id ? `Edit ${editing.loc.name}` : 'New business location'}</h2>
            <div className="stg-grid-2">
              <label className="catalog-field">
                <span>Location name *</span>
                <input type="text" value={editing.loc.name} onChange={e => setEditing({ ...editing, loc: { ...editing.loc, name: e.target.value } })} />
              </label>
              <label className="catalog-field">
                <span>Short code *</span>
                <input type="text" value={editing.loc.code} onChange={e => setEditing({ ...editing, loc: { ...editing.loc, code: e.target.value.toUpperCase() } })} placeholder="DAR-STORE" />
              </label>
              <label className="catalog-field">
                <span>Location type</span>
                <select value={editing.loc.type} onChange={e => setEditing({ ...editing, loc: { ...editing.loc, type: e.target.value as LocationType } })}>
                  {locationTypes.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select>
              </label>
              <label className="catalog-field">
                <span>Region</span>
                <input type="text" value={editing.loc.region} onChange={e => setEditing({ ...editing, loc: { ...editing.loc, region: e.target.value } })} />
              </label>
              <label className="catalog-field">
                <span>District</span>
                <input type="text" value={editing.loc.district} onChange={e => setEditing({ ...editing, loc: { ...editing.loc, district: e.target.value } })} />
              </label>
              <label className="catalog-field">
                <span>Ward</span>
                <input type="text" value={editing.cap.ward} onChange={e => setEditing({ ...editing, cap: { ...editing.cap, ward: e.target.value } })} />
              </label>
              <label className="catalog-field">
                <span>Contact person</span>
                <input type="text" value={editing.cap.contactPerson} onChange={e => setEditing({ ...editing, cap: { ...editing.cap, contactPerson: e.target.value } })} />
              </label>
              <label className="catalog-field">
                <span>Contact telephone</span>
                <input type="tel" value={editing.loc.contact} onChange={e => setEditing({ ...editing, loc: { ...editing.loc, contact: e.target.value } })} />
              </label>
            </div>
            <label className="catalog-field">
              <span>Street address</span>
              <input type="text" value={editing.loc.street} onChange={e => setEditing({ ...editing, loc: { ...editing.loc, street: e.target.value } })} />
            </label>
            <label className="catalog-field">
              <span>Operating hours</span>
              <input type="text" value={editing.cap.operatingHours} onChange={e => setEditing({ ...editing, cap: { ...editing.cap, operatingHours: e.target.value } })} />
            </label>

            <div style={{ display: 'grid', gap: 6 }}>
              <strong style={{ fontSize: 12 }}>Supported operations at this location</strong>
              <label className="catalog-check"><input type="checkbox" checked={editing.cap.supportsStorage} onChange={e => setEditing({ ...editing, cap: { ...editing.cap, supportsStorage: e.target.checked } })} /> Inventory storage</label>
              <label className="catalog-check"><input type="checkbox" checked={editing.cap.supportsFulfillment} onChange={e => setEditing({ ...editing, cap: { ...editing.cap, supportsFulfillment: e.target.checked } })} /> Order fulfillment & dispatch</label>
              <label className="catalog-check"><input type="checkbox" checked={editing.cap.supportsPickup} onChange={e => setEditing({ ...editing, cap: { ...editing.cap, supportsPickup: e.target.checked } })} /> Customer pickup point</label>
              <label className="catalog-check"><input type="checkbox" checked={editing.cap.supportsPersonalization} onChange={e => setEditing({ ...editing, cap: { ...editing.cap, supportsPersonalization: e.target.checked } })} /> Jersey personalization studio</label>
              <label className="catalog-check"><input type="checkbox" checked={editing.cap.supportsManualSales} onChange={e => setEditing({ ...editing, cap: { ...editing.cap, supportsManualSales: e.target.checked } })} /> Walk-in / manual sales</label>
              <label className="catalog-check"><input type="checkbox" checked={editing.loc.active} onChange={e => setEditing({ ...editing, loc: { ...editing.loc, active: e.target.checked } })} /> Location active</label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="catalog-button" onClick={() => setEditing(null)}>Cancel</button>
              <button type="button" className="catalog-button catalog-primary" onClick={saveLocAndCap}>Save location</button>
            </div>
          </div>
        </div>
      )}
    </SettingsWorkspaceShell>
  );
}

/* =========================================================
   MODULE J — /admin/settings/currency
   ========================================================= */
export function LocalizationSettingsView({ initialSettings }: { initialSettings: SystemSettingsState }) {
  const { settings, pending, feedback, error, mutate } = useSettingsMutation(initialSettings);
  const canManage = useCan('settings.manage');
  const [form, setForm] = useState(settings.localization);
  const dirty = JSON.stringify(form) !== JSON.stringify(settings.localization);

  const sampleNumber = `65${form.thousandsSeparator}000`;
  const sampleDisplay = form.currencyDisplay === 'code-space' ? `TZS ${sampleNumber}` : `${sampleNumber} TZS`;

  return (
    <SettingsWorkspaceShell
      title="Currency, language & timezone"
      description="Store localization defaults for Tanzania (TZS and Africa/Dar_es_Salaam)."
      dirty={dirty && canManage}
      saving={pending}
      onSave={() => mutate('save-localization', form, 'Localization display settings saved.')}
      onDiscard={() => setForm(settings.localization)}
      feedback={feedback}
      error={error}
    >
      <div className="an-notice">
        <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Historical currency integrity:</strong> Changing formatting preferences never converts or alters historical TZS order, payment or refund records. Multi-currency payment processing is intentionally disabled.
        </div>
      </div>

      <section className="stg-card">
        <div className="stg-grid-2">
          <label className="catalog-field">
            <span>Store currency (locked)</span>
            <input type="text" value="Tanzanian Shilling (TZS)" disabled />
          </label>
          <label className="catalog-field">
            <span>Store timezone (locked)</span>
            <input type="text" value="Africa/Dar_es_Salaam (EAT · UTC+03:00)" disabled />
          </label>
          <label className="catalog-field">
            <span>Currency display format</span>
            <select value={form.currencyDisplay} disabled={!canManage} onChange={e => setForm({ ...form, currencyDisplay: e.target.value as typeof form.currencyDisplay })}>
              <option value="code-space">TZS 65,000 (ISO code prefix)</option>
              <option value="code-suffix">65,000 TZS (ISO code suffix)</option>
            </select>
          </label>
          <label className="catalog-field">
            <span>Thousands separator</span>
            <select value={form.thousandsSeparator} disabled={!canManage} onChange={e => setForm({ ...form, thousandsSeparator: e.target.value as typeof form.thousandsSeparator })}>
              <option value=",">Comma (65,000)</option>
              <option value=" ">Thin space (65 000)</option>
              <option value=".">Period (65.000)</option>
            </select>
          </label>
          <label className="catalog-field">
            <span>Date format</span>
            <select value={form.dateFormat} disabled={!canManage} onChange={e => setForm({ ...form, dateFormat: e.target.value as typeof form.dateFormat })}>
              <option value="DD/MM/YYYY">DD/MM/YYYY</option>
              <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              <option value="MMM D, YYYY">MMM D, YYYY</option>
            </select>
          </label>
          <label className="catalog-field">
            <span>Time format</span>
            <select value={form.timeFormat} disabled={!canManage} onChange={e => setForm({ ...form, timeFormat: e.target.value as '24h' | '12h' })}>
              <option value="24h">24-hour (14:30)</option>
              <option value="12h">12-hour (2:30 PM)</option>
            </select>
          </label>
        </div>
        <div style={{ padding: '10px 12px', borderRadius: 6, background: 'var(--admin-surface)', border: '1px solid var(--admin-line)', fontSize: 12 }}>
          Sample jersey price display: <strong>{sampleDisplay}</strong> · Default storefront language: <strong>English (`en-TZ`)</strong> (Kiswahili `sw-TZ` locale structure prepared; full UI copy translation planned).
        </div>
      </section>
    </SettingsWorkspaceShell>
  );
}

/* =========================================================
   MODULE K — /admin/settings/taxes
   ========================================================= */
export function TaxSettingsView({ initialSettings }: { initialSettings: SystemSettingsState }) {
  const { settings, pending, feedback, error, mutate } = useSettingsMutation(initialSettings);
  const canManage = useCan('settings.manage');
  const [enabled, setEnabled] = useState(settings.taxes.enabled);
  const [taxBasis, setTaxBasis] = useState(settings.taxes.taxBasis);
  const [rules, setRules] = useState<TaxRule[]>(settings.taxes.rules);

  const dirty =
    enabled !== settings.taxes.enabled
    || taxBasis !== settings.taxes.taxBasis
    || JSON.stringify(rules) !== JSON.stringify(settings.taxes.rules);

  const sampleCalc = calculateConfiguredTax(
    { merchandiseAfterDiscount: 65_000, personalizationTotal: 5_000, deliveryFee: 5_000 },
    { enabled, taxBasis, rules },
  );

  function addRule() {
    setRules(prev => [
      ...prev,
      {
        id: `tax-${Date.now()}`,
        name: 'Standard VAT',
        ratePct: 18,
        inclusive: true,
        eligibleCategories: ['all'],
        effectiveFrom: new Date().toISOString().slice(0, 10),
        active: true,
      },
    ]);
  }

  return (
    <SettingsWorkspaceShell
      title="Tax configuration"
      description="Configurable tax calculation rules and immutable order tax snapshots."
      dirty={dirty && canManage}
      saving={pending}
      onSave={() => mutate('save-taxes', { enabled, taxBasis, rules }, 'Tax configuration saved.')}
      onDiscard={() => { setEnabled(settings.taxes.enabled); setTaxBasis(settings.taxes.taxBasis); setRules(settings.taxes.rules); }}
      feedback={feedback}
      error={error}
    >
      <div className="an-notice">
        <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Tax boundary & snapshot guarantee:</strong> JerseyTZ does not assume tax registration status (disabled by default) and is not a statutory TRA EFD/VFD filing system. When enabled, orders record an immutable <code>taxSnapshot</code> at creation time; historical orders are never recalculated when tax rules change.
        </div>
      </div>

      <section className="stg-card">
        <div className="stg-toggle-row">
          <div>
            <strong>Enable order tax calculation</strong>
            <p>Sequence: Merchandise subtotal → Discounts → Personalization fees → Delivery fee → Applicable tax → Final order total</p>
          </div>
          <label className="catalog-check">
            <input type="checkbox" checked={enabled} disabled={!canManage} onChange={e => setEnabled(e.target.checked)} />
            Enabled
          </label>
        </div>

        <label className="catalog-field" style={{ maxWidth: 420 }}>
          <span>Configurable taxable basis</span>
          <select value={taxBasis} disabled={!canManage} onChange={e => setTaxBasis(e.target.value as typeof taxBasis)}>
            <option value="merchandise-after-discount">Net merchandise subtotal (after discounts)</option>
            <option value="merchandise-plus-personalization">Net merchandise + personalization printing fees</option>
            <option value="subtotal-plus-delivery">Net merchandise + personalization + delivery fee</option>
          </select>
        </label>

        <div style={{ padding: '10px 12px', borderRadius: 6, background: 'var(--admin-surface)', border: '1px solid var(--admin-line)', fontSize: 12 }}>
          Sample order preview (TZS 65,000 jersey + TZS 5,000 printing + TZS 5,000 delivery):{' '}
          {sampleCalc.applied ? (
            <strong>
              {sampleCalc.ruleName} ({sampleCalc.ratePct}% {sampleCalc.inclusive ? 'inclusive' : 'exclusive'}) = {formatPrice(sampleCalc.taxAmount)} tax
            </strong>
          ) : (
            <strong>No active tax applied (TZS 0)</strong>
          )}
        </div>
      </section>

      <section className="stg-card">
        <div className="stg-card-head">
          <div>
            <h2>Tax rules ({rules.length})</h2>
            <p>First active rule matching the effective date and category applies</p>
          </div>
          {canManage && (
            <button type="button" className="catalog-button" onClick={addRule}>
              <Plus size={14} /> Add tax rule
            </button>
          )}
        </div>

        {rules.length === 0 ? (
          <div className="an-empty">
            <strong>No tax rules configured</strong>
            <span>Add a rule only after verifying your business tax registration requirements.</span>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 10 }}>
            {rules.map((r, idx) => (
              <div key={r.id} style={{ padding: 12, border: '1px solid var(--admin-line)', borderRadius: 6, display: 'grid', gap: 10 }}>
                <div className="stg-grid-3">
                  <label className="catalog-field">
                    <span>Rule name</span>
                    <input
                      type="text"
                      value={r.name}
                      disabled={!canManage}
                      onChange={e => setRules(prev => prev.map((x, i) => i === idx ? { ...x, name: e.target.value } : x))}
                    />
                  </label>
                  <label className="catalog-field">
                    <span>Rate (%)</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      value={r.ratePct}
                      disabled={!canManage}
                      onChange={e => setRules(prev => prev.map((x, i) => i === idx ? { ...x, ratePct: Number(e.target.value) } : x))}
                    />
                  </label>
                  <label className="catalog-field">
                    <span>Effective date</span>
                    <input
                      type="date"
                      value={r.effectiveFrom}
                      disabled={!canManage}
                      onChange={e => setRules(prev => prev.map((x, i) => i === idx ? { ...x, effectiveFrom: e.target.value } : x))}
                    />
                  </label>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div style={{ display: 'flex', gap: 14 }}>
                    <label className="catalog-check">
                      <input
                        type="checkbox"
                        checked={r.inclusive}
                        disabled={!canManage}
                        onChange={e => setRules(prev => prev.map((x, i) => i === idx ? { ...x, inclusive: e.target.checked } : x))}
                      />
                      Tax-inclusive pricing
                    </label>
                    <label className="catalog-check">
                      <input
                        type="checkbox"
                        checked={r.active}
                        disabled={!canManage}
                        onChange={e => setRules(prev => prev.map((x, i) => i === idx ? { ...x, active: e.target.checked } : x))}
                      />
                      Rule active
                    </label>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      className="catalog-button catalog-text-danger"
                      style={{ minHeight: 28 }}
                      onClick={() => setRules(prev => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 size={12} /> Remove
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </SettingsWorkspaceShell>
  );
}

/* =========================================================
   MODULE L — /admin/settings/orders
   ========================================================= */
export function OrderSettingsView({ initialSettings }: { initialSettings: SystemSettingsState }) {
  const { settings, pending, feedback, error, mutate } = useSettingsMutation(initialSettings);
  const canManage = useCan('settings.manage');
  const [form, setForm] = useState(settings.orders);
  const dirty = JSON.stringify(form) !== JSON.stringify(settings.orders);

  return (
    <SettingsWorkspaceShell
      title="Order settings"
      description="Order reference numbering, stock reservation windows and cancellation policies."
      dirty={dirty && canManage}
      saving={pending}
      onSave={() => mutate('save-orders', form, 'Order settings updated.')}
      onDiscard={() => setForm(settings.orders)}
      feedback={feedback}
      error={error}
    >
      <section className="stg-card">
        <div className="stg-grid-2">
          <label className="catalog-field">
            <span>Order reference prefix (1–8 chars)</span>
            <input type="text" value={form.referencePrefix} disabled={!canManage} onChange={e => setForm({ ...form, referencePrefix: e.target.value.toUpperCase() })} />
            <small>Applied to newly created orders (e.g. {form.referencePrefix || 'JTZ'}-1005). Production sequences are generated atomically in PostgreSQL.</small>
          </label>
          <label className="catalog-field">
            <span>Default manual order channel</span>
            <select value={form.defaultOrderSource} disabled={!canManage} onChange={e => setForm({ ...form, defaultOrderSource: e.target.value as typeof form.defaultOrderSource })}>
              <option value="admin-manual">Admin walk-in / phone</option>
              <option value="whatsapp">WhatsApp order</option>
            </select>
          </label>
          <label className="catalog-field">
            <span>Unpaid order expiration window (hours)</span>
            <input type="number" min={1} max={720} value={form.unpaidExpirationHours} disabled={!canManage} onChange={e => setForm({ ...form, unpaidExpirationHours: Number(e.target.value) })} />
          </label>
          <label className="catalog-field">
            <span>Stock reservation duration (minutes)</span>
            <input type="number" min={5} max={10080} value={form.reservationDurationMinutes} disabled={!canManage} onChange={e => setForm({ ...form, reservationDurationMinutes: Number(e.target.value) })} />
          </label>
          <label className="catalog-field">
            <span>Self-service cancellation window (hours)</span>
            <input type="number" min={0} max={168} value={form.cancellationWindowHours} disabled={!canManage} onChange={e => setForm({ ...form, cancellationWindowHours: Number(e.target.value) })} />
          </label>
          <label className="catalog-field">
            <span>Internal note prompt</span>
            <input type="text" value={form.defaultInternalNotePrompt} disabled={!canManage} onChange={e => setForm({ ...form, defaultInternalNotePrompt: e.target.value })} placeholder="e.g. Confirm WhatsApp number before rider dispatch" />
          </label>
        </div>

        <div>
          <div className="stg-toggle-row">
            <div><strong>Allow staff manual order creation</strong><p>Permits authorized staff to create walk-in and WhatsApp orders in `/admin/orders/new`.</p></div>
            <input type="checkbox" checked={form.allowManualOrders} disabled={!canManage} onChange={e => setForm({ ...form, allowManualOrders: e.target.checked })} />
          </div>
          <div className="stg-toggle-row">
            <div><strong>Require confirmed payment before jersey printing</strong><p>Prevents custom name/number heat-pressing on unpaid orders.</p></div>
            <input type="checkbox" checked={form.requirePaymentBeforePersonalization} disabled={!canManage} onChange={e => setForm({ ...form, requirePaymentBeforePersonalization: e.target.checked })} />
          </div>
          <div className="stg-toggle-row">
            <div><strong>Release reserved stock automatically on cancellation</strong><p>Restores available units when an unfulfilled order is cancelled.</p></div>
            <input type="checkbox" checked={form.releaseReservationOnCancel} disabled={!canManage} onChange={e => setForm({ ...form, releaseReservationOnCancel: e.target.checked })} />
          </div>
          <div className="stg-toggle-row">
            <div><strong>Require documented cancellation reason</strong><p>Enforces structured cancellation reason codes in Admin.</p></div>
            <input type="checkbox" checked={form.requireCancellationReason} disabled={!canManage} onChange={e => setForm({ ...form, requireCancellationReason: e.target.checked })} />
          </div>
        </div>
      </section>
    </SettingsWorkspaceShell>
  );
}

/* =========================================================
   MODULE M — /admin/settings/checkout
   ========================================================= */
export function CheckoutSettingsView({ initialSettings }: { initialSettings: SystemSettingsState }) {
  const { settings, pending, feedback, error, mutate } = useSettingsMutation(initialSettings);
  const canManage = useCan('settings.manage');
  const [form, setForm] = useState(settings.checkout);
  const dirty = JSON.stringify(form) !== JSON.stringify(settings.checkout);

  return (
    <SettingsWorkspaceShell
      title="Checkout settings"
      description="Configure guest checkout, required contact/address fields, pickup and promotional codes."
      dirty={dirty && canManage}
      saving={pending}
      onSave={() => mutate('save-checkout', form, 'Checkout configuration updated across the storefront.')}
      onDiscard={() => setForm(settings.checkout)}
      feedback={feedback}
      error={error}
    >
      <section className="stg-card">
        <div className="stg-toggle-row">
          <div>
            <strong>Guest checkout enabled</strong>
            <p>Allows shoppers in Tanzania to purchase jerseys without registering an account first.</p>
          </div>
          <input
            type="checkbox"
            checked={form.guestCheckoutEnabled}
            disabled={!canManage}
            onChange={e => setForm({ ...form, guestCheckoutEnabled: e.target.checked, accountRequirement: e.target.checked ? 'optional' : 'required' })}
          />
        </div>

        <div className="stg-toggle-row">
          <div>
            <strong>Require telephone number (protected)</strong>
            <p>Required by Tanzania mobile money push prompts (M-Pesa, Airtel, Mixx, HaloPesa) and courier delivery.</p>
          </div>
          <input type="checkbox" checked={form.requirePhone} disabled={!canManage} onChange={e => setForm({ ...form, requirePhone: e.target.checked })} />
        </div>

        <div className="stg-toggle-row">
          <div>
            <strong>Require email address at checkout</strong>
            <p>Optional by default so mobile-first Tanzania shoppers are not blocked without email.</p>
          </div>
          <input type="checkbox" checked={form.requireEmail} disabled={!canManage} onChange={e => setForm({ ...form, requireEmail: e.target.checked })} />
        </div>

        <div className="stg-toggle-row">
          <div>
            <strong>Enable customer store pickup</strong>
            <p>Displays configured pickup locations alongside home delivery at checkout.</p>
          </div>
          <input type="checkbox" checked={form.customerPickupEnabled} disabled={!canManage} onChange={e => setForm({ ...form, customerPickupEnabled: e.target.checked })} />
        </div>

        <div className="stg-toggle-row">
          <div>
            <strong>Enable discount & promo code entry</strong>
            <p>Shows the promotional code input box on `/checkout`.</p>
          </div>
          <input type="checkbox" checked={form.discountCodesEnabled} disabled={!canManage} onChange={e => setForm({ ...form, discountCodesEnabled: e.target.checked })} />
        </div>

        <div className="stg-toggle-row">
          <div>
            <strong>Require explicit Terms & Conditions acceptance</strong>
            <p>Adds a required confirmation checkbox in Order Review before proceeding to payment.</p>
          </div>
          <input type="checkbox" checked={form.requireTermsAcceptance} disabled={!canManage} onChange={e => setForm({ ...form, requireTermsAcceptance: e.target.checked })} />
        </div>

        <div className="stg-toggle-row">
          <div>
            <strong>Marketing opt-in checkbox (never pre-checked)</strong>
            <p>Customers are never automatically enrolled in marketing communications (`marketingConsentDefaultOptIn = false`).</p>
          </div>
          <input type="checkbox" checked={form.showMarketingConsent} disabled={!canManage} onChange={e => setForm({ ...form, showMarketingConsent: e.target.checked })} />
        </div>
      </section>
    </SettingsWorkspaceShell>
  );
}

/* =========================================================
   MODULE N — /admin/settings/customers
   ========================================================= */
export function CustomerSettingsView({ initialSettings }: { initialSettings: SystemSettingsState }) {
  const { settings, pending, feedback, error, mutate } = useSettingsMutation(initialSettings);
  const canManage = useCan('settings.manage');
  const [form, setForm] = useState(settings.customers);
  const dirty = JSON.stringify(form) !== JSON.stringify(settings.customers);

  return (
    <SettingsWorkspaceShell
      title="Customer account settings"
      description="Control customer registration availability, verification rules and privacy workflows."
      dirty={dirty && canManage}
      saving={pending}
      onSave={() => mutate('save-customers', form, 'Customer account settings updated.')}
      onDiscard={() => setForm(settings.customers)}
      feedback={feedback}
      error={error}
    >
      <div className="an-notice">
        <Lock size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Strict customer / staff separation:</strong> Customer accounts are isolated from administrative roles and cannot become administrators through profile edits. Identity verification and password hashing execute exclusively in the backend auth service.
        </div>
      </div>

      <section className="stg-card">
        <div className="stg-toggle-row">
          <div><strong>Allow customer account registration (`/register`)</strong><p>Controls whether shoppers can open new customer accounts on the storefront.</p></div>
          <input type="checkbox" checked={form.registrationEnabled} disabled={!canManage} onChange={e => setForm({ ...form, registrationEnabled: e.target.checked })} />
        </div>
        <div className="stg-toggle-row">
          <div><strong>Allow guest checkout</strong><p>Synced with Checkout Settings; at least one of Registration or Guest Checkout must remain enabled.</p></div>
          <input type="checkbox" checked={form.guestCheckoutEnabled} disabled={!canManage} onChange={e => setForm({ ...form, guestCheckoutEnabled: e.target.checked })} />
        </div>
        <div className="stg-toggle-row">
          <div><strong>Prepare email verification requirement</strong><p>Requires transactional email integration in production; never simulates fake verification.</p></div>
          <input type="checkbox" checked={form.emailVerificationRequired} disabled={!canManage} onChange={e => setForm({ ...form, emailVerificationRequired: e.target.checked })} />
        </div>
        <div className="stg-toggle-row">
          <div><strong>Prepare SMS OTP phone verification</strong><p>Requires Tanzania SMS gateway integration in production.</p></div>
          <input type="checkbox" checked={form.phoneVerificationRequired} disabled={!canManage} onChange={e => setForm({ ...form, phoneVerificationRequired: e.target.checked })} />
        </div>
        <div className="stg-toggle-row">
          <div><strong>Allow customer account deletion requests</strong><p>Queues privacy deletion reviews while preserving statutory order financial ledgers.</p></div>
          <input type="checkbox" checked={form.allowAccountDeletionRequests} disabled={!canManage} onChange={e => setForm({ ...form, allowAccountDeletionRequests: e.target.checked })} />
        </div>
        <div className="stg-grid-2">
          <label className="catalog-field">
            <span>Minimum customer password length</span>
            <input type="number" min={8} max={64} value={form.passwordMinLength} disabled={!canManage} onChange={e => setForm({ ...form, passwordMinLength: Number(e.target.value) })} />
          </label>
        </div>
      </section>
    </SettingsWorkspaceShell>
  );
}

/* =========================================================
   MODULE P — /admin/settings/personalization
   ========================================================= */
export function PersonalizationSettingsView({
  initialSettings,
  locations,
}: {
  initialSettings: SystemSettingsState;
  locations: readonly InventoryLocation[];
}) {
  const { settings, pending, feedback, error, mutate } = useSettingsMutation(initialSettings);
  const canManagePersonalization = useCan('personalization.manage_settings');
  const canManageSettings = useCan('settings.manage');
  const canManage = canManagePersonalization || canManageSettings;
  const [form, setForm] = useState(settings.personalization);
  const dirty = JSON.stringify(form) !== JSON.stringify(settings.personalization);

  return (
    <SettingsWorkspaceShell
      title="Personalization settings"
      description="Configure jersey name & number printing defaults, validation limits, QC rules and facility routing."
      dirty={dirty && canManage}
      saving={pending}
      onSave={() => mutate('save-personalization', form, 'Personalization configuration saved.')}
      onDiscard={() => setForm(settings.personalization)}
      feedback={feedback}
      error={error}
    >
      <section className="stg-card">
        <div className="stg-toggle-row">
          <div>
            <strong>Enable jersey personalization service on storefront</strong>
            <p>Pausing disables custom printing on storefront product pages without deleting existing print jobs or altering historical order fees.</p>
          </div>
          <input type="checkbox" checked={form.enabled} disabled={!canManage} onChange={e => setForm({ ...form, enabled: e.target.checked })} />
        </div>

        <div className="stg-grid-3">
          <label className="catalog-field">
            <span>Default printing price (TZS)</span>
            <input type="number" min={0} step={500} value={form.defaultFee} disabled={!canManage} onChange={e => setForm({ ...form, defaultFee: Number(e.target.value) })} />
            <small>Preserves TZS 5,000 default; product-specific overrides remain intact.</small>
          </label>
          <label className="catalog-field">
            <span>Maximum name length</span>
            <input type="number" min={1} max={24} value={form.maxNameLength} disabled={!canManage} onChange={e => setForm({ ...form, maxNameLength: Number(e.target.value) })} />
          </label>
          <label className="catalog-field">
            <span>Production prep target (hours)</span>
            <input type="number" min={1} max={168} value={form.prepTargetHours} disabled={!canManage} onChange={e => setForm({ ...form, prepTargetHours: Number(e.target.value) })} />
          </label>
          <label className="catalog-field">
            <span>Minimum shirt number</span>
            <input type="number" min={0} max={99} value={form.minNumber} disabled={!canManage} onChange={e => setForm({ ...form, minNumber: Number(e.target.value) })} />
          </label>
          <label className="catalog-field">
            <span>Maximum shirt number</span>
            <input type="number" min={0} max={99} value={form.maxNumber} disabled={!canManage} onChange={e => setForm({ ...form, maxNumber: Number(e.target.value) })} />
          </label>
          <label className="catalog-field">
            <span>Primary printing facility</span>
            <select value={form.facilityLocationId} disabled={!canManage} onChange={e => setForm({ ...form, facilityLocationId: e.target.value })}>
              {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
        </div>

        <label className="catalog-field">
          <span>Allowed characters rule</span>
          <input type="text" value={form.allowedCharacters} disabled={!canManage} onChange={e => setForm({ ...form, allowedCharacters: e.target.value })} />
        </label>

        <div className="stg-toggle-row">
          <div>
            <strong>Require mandatory quality-control checklist before packing</strong>
            <p>Ensures spelling, number alignment and garment condition are verified on every printed kit.</p>
          </div>
          <input type="checkbox" checked={form.requireQualityControl} disabled={!canManage} onChange={e => setForm({ ...form, requireQualityControl: e.target.checked })} />
        </div>
      </section>
    </SettingsWorkspaceShell>
  );
}
