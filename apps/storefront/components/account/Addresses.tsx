'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { MapPin, Plus, X } from 'lucide-react';
import { callCustomerApi } from '../../lib/auth/browser-client';
import {
  normalizeTanzaniaPhone,
  validateDeliveryAddress,
  type TanzanianPhone,
} from '../../lib/checkout/model';
import { districtsFor, regions, wardsFor } from '../../lib/checkout/tanzania';
import type { AddressInput, CustomerAddress } from '../../lib/account/model';
import { DraftField } from '../checkout/DraftField';
import { LocationField } from '../checkout/LocationField';

const emptyAddress = {
  label: '',
  recipient: '',
  phone: '',
  region: '',
  district: '',
  ward: '',
  street: '',
  building: '',
  landmark: '',
  instructions: '',
};

function locationNames({ region, district, ward }: AddressInput) {
  return [
    wardsFor(region, district).find(option => option.id === ward)?.label,
    districtsFor(region).find(option => option.id === district)?.label,
    regions.find(option => option.id === region)?.label,
  ]
    .filter(Boolean)
    .join(', ');
}

type AddressFields = typeof emptyAddress;
type AddressErrors = Partial<Record<keyof AddressFields, string>>;
type AddressAction = { mode: 'edit' | 'delete'; address?: CustomerAddress };

function AddressDialog({
  action,
  close,
  save,
  remove,
}: {
  action: AddressAction;
  close: () => void;
  save: (address: AddressInput) => Promise<void> | void;
  remove: () => Promise<void> | void;
}) {
  const { mode, address } = action;
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<AddressFields>(address ?? emptyAddress);
  const [errors, setErrors] = useState<AddressErrors>({});
  const districts = districtsFor(draft.region);
  const wards = wardsFor(draft.region, draft.district);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function update(key: keyof AddressFields, value: string) {
    if (draft[key] === value) return;
    setDraft(previous => ({
      ...previous,
      [key]: value,
      ...(key === 'region' ? { district: '', ward: '' } : key === 'district' ? { ward: '' } : {}),
    }));
    setErrors(previous => ({
      ...previous,
      [key]: undefined,
      ...(key === 'region'
        ? { district: undefined, ward: undefined }
        : key === 'district'
          ? { ward: undefined }
          : {}),
    }));
  }

  function field(name: keyof AddressFields) {
    return {
      name,
      submitName: false,
      value: draft[name],
      onChange: (value: string) => update(name, value),
      error: errors[name],
    };
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: AddressErrors = validateDeliveryAddress(draft);
    const phone = normalizeTanzaniaPhone(draft.phone);
    if (!draft.label.trim()) next.label = 'Enter a label for this address.';
    if (!draft.recipient.trim()) next.recipient = 'Enter the recipient’s name.';
    if (!phone) next.phone = 'Enter a valid Tanzanian phone number.';
    setErrors(next);
    if (!phone || Object.values(next).some(Boolean)) {
      requestAnimationFrame(() =>
        form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus(),
      );
      return;
    }
    await save({
      ...draft,
      label: draft.label.trim(),
      recipient: draft.recipient.trim(),
      street: draft.street.trim(),
      phone,
    });
    dialog.current?.close();
  }

  return (
    <dialog
      ref={dialog}
      className="shopping-drawer shopping-config-drawer account-address-dialog"
      aria-labelledby="address-title"
      onClose={close}
      onClick={event => {
        if (event.target === event.currentTarget) dialog.current?.close();
      }}
    >
      {mode === 'delete' ? (
        <div className="account-confirm">
          <header className="shopping-drawer-header">
            <h2 id="address-title">Delete address?</h2>
            <button
              type="button"
              className="icon"
              aria-label="Close"
              onClick={() => dialog.current?.close()}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </header>
          <p>Remove {address?.label} from your saved addresses?</p>
          <div>
            <button
              type="button"
              className="account-outline"
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </button>
            <button
              type="button"
              className="shopping-primary"
              onClick={async () => {
                await remove();
                dialog.current?.close();
              }}
            >
              Delete Address
            </button>
          </div>
        </div>
      ) : (
        <form ref={form} className="shopping-drawer-frame" noValidate onSubmit={submit}>
          <header className="shopping-drawer-header">
            <h2 id="address-title">{address ? 'Edit address' : 'Add address'}</h2>
            <button
              type="button"
              className="icon"
              aria-label="Close"
              onClick={() => dialog.current?.close()}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </header>
          <div className="account-address-fields checkout-fields">
            <DraftField
              {...field('label')}
              label="Address label"
              placeholder="Home or work"
              required
            />
            <DraftField
              {...field('recipient')}
              label="Recipient name"
              autoComplete="shipping name"
              required
            />
            <div className="checkout-field-wide">
              <DraftField
                {...field('phone')}
                label="Phone number"
                type="tel"
                autoComplete="shipping tel"
                required
              />
            </div>
            <LocationField
              id="account-region"
              label="Region"
              value={draft.region}
              options={regions}
              onChange={value => update('region', value)}
              placeholder="Search regions"
              required
              error={errors.region}
            />
            <LocationField
              id="account-district"
              label="District"
              value={draft.district}
              options={districts}
              onChange={value => update('district', value)}
              placeholder={draft.region ? 'Search districts' : 'Select a region first'}
              disabled={!draft.region}
              required
              error={errors.district}
            />
            {wards.length > 0 && (
              <LocationField
                id="account-ward"
                label="Ward / shehia"
                value={draft.ward}
                options={wards}
                onChange={value => update('ward', value)}
                placeholder="Search wards"
                error={errors.ward}
              />
            )}
            <DraftField
              {...field('street')}
              label="Street or area"
              autoComplete="shipping address-line1"
              required
            />
            <DraftField
              {...field('building')}
              label="Building or house"
              autoComplete="shipping address-line2"
            />
            <DraftField {...field('landmark')} label="Nearby landmark" />
            <div className="checkout-field-wide">
              <DraftField {...field('instructions')} label="Delivery instructions" multiline />
            </div>
          </div>
          <div className="shopping-drawer-actions">
            <button type="submit" className="shopping-primary">
              Save Address
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}

export function AccountAddresses({
  addresses,
  preview,
}: {
  addresses: readonly CustomerAddress[];
  preview: boolean;
}) {
  const router = useRouter();
  const [items, setItems] = useState(addresses);
  const [action, setAction] = useState<AddressAction>();
  const [notice, setNotice] = useState('');
  const addButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setItems(addresses);
  }, [addresses]);

  async function save(input: AddressInput) {
    const existing = action?.address;
    if (preview) {
      setItems(current =>
        existing
          ? current.map(item => (item.id === existing.id ? { ...existing, ...input } : item))
          : [...current, { ...input, id: crypto.randomUUID(), isDefault: current.length === 0 }],
      );
      setNotice(
        existing
          ? 'Preview address updated for this visit.'
          : 'Preview address added for this visit.',
      );
      return;
    }

    const res = await callCustomerApi<{
      id: string;
      label: string;
      recipient: string;
      phone: string;
      region: string;
      district: string;
      ward?: string;
      street: string;
      building?: string;
      landmark?: string;
      instructions?: string;
      isDefault: boolean;
    }>(existing ? `/account/addresses/${existing.id}` : '/account/addresses', {
      method: existing ? 'PATCH' : 'POST',
      body: input,
    });

    if (!res.ok || !res.data) {
      setNotice(res.errorMessage ?? 'Unable to save address right now.');
      return;
    }

    const savedAddr: CustomerAddress = {
      id: res.data.id,
      label: res.data.label,
      recipient: res.data.recipient,
      phone: res.data.phone as TanzanianPhone,
      region: res.data.region,
      district: res.data.district,
      ward: res.data.ward ?? '',
      street: res.data.street,
      building: res.data.building ?? '',
      landmark: res.data.landmark ?? '',
      instructions: res.data.instructions ?? '',
      isDefault: res.data.isDefault,
    };

    setItems(current =>
      existing
        ? current.map(item => (item.id === existing.id ? savedAddr : item))
        : [...current, savedAddr],
    );
    setNotice(existing ? 'Saved address updated.' : 'Saved address added.');
    router.refresh();
  }

  async function remove() {
    const target = action?.address;
    if (!target) return;

    if (preview) {
      setItems(current => {
        const remaining = current.filter(item => item.id !== target.id);
        return target.isDefault
          ? remaining.map((item, index) => ({ ...item, isDefault: index === 0 }))
          : remaining;
      });
      setNotice('Preview address deleted for this visit.');
      requestAnimationFrame(() => addButton.current?.focus());
      return;
    }

    const res = await callCustomerApi(`/account/addresses/${target.id}`, { method: 'DELETE' });
    if (!res.ok) {
      setNotice(res.errorMessage ?? 'Unable to delete address.');
      return;
    }
    setItems(current => {
      const remaining = current.filter(item => item.id !== target.id);
      return target.isDefault
        ? remaining.map((item, index) => ({ ...item, isDefault: index === 0 }))
        : remaining;
    });
    setNotice('Address deleted.');
    router.refresh();
    requestAnimationFrame(() => addButton.current?.focus());
  }

  async function makeDefault(id: string) {
    if (preview) {
      setItems(current => current.map(item => ({ ...item, isDefault: item.id === id })));
      setNotice('Default address changed for this preview.');
      requestAnimationFrame(() => document.getElementById(`address-card-${id}`)?.focus());
      return;
    }

    const res = await callCustomerApi(`/account/addresses/${id}/default`, {
      method: 'POST',
      body: {},
    });
    if (!res.ok) {
      setNotice(res.errorMessage ?? 'Unable to update default address.');
      return;
    }
    setItems(current => current.map(item => ({ ...item, isDefault: item.id === id })));
    setNotice('Default delivery address updated.');
    router.refresh();
    requestAnimationFrame(() => document.getElementById(`address-card-${id}`)?.focus());
  }

  return (
    <section>
      <header className="account-section-heading">
        <p>Manage the addresses you use for delivery.</p>
        <button
          type="button"
          className="shopping-primary"
          ref={addButton}
          onClick={() => {
            setAction({ mode: 'edit' });
            setNotice('');
          }}
        >
          Add New Address <Plus size={16} aria-hidden="true" />
        </button>
      </header>
      {notice && (
        <p className="account-feedback" role="status">
          {notice}
        </p>
      )}
      {!items.length ? (
        <div className="account-empty">
          <MapPin size={25} strokeWidth={1.55} aria-hidden="true" />
          <h3>No saved addresses.</h3>
          <p>Add an address to keep it ready for checkout.</p>
        </div>
      ) : (
        <ul className="account-addresses">
          {items.map(item => (
            <li
              key={item.id}
              className="account-address"
              id={`address-card-${item.id}`}
              tabIndex={-1}
            >
              <header>
                <h2>{item.label}</h2>
                {item.isDefault && <span>Default address</span>}
              </header>
              <address>
                <strong>{item.recipient}</strong>
                <p>{[item.street, item.building].filter(Boolean).join(' · ')}</p>
                <p>{locationNames(item)}</p>
                {item.landmark && <p>Landmark · {item.landmark}</p>}
                <p>{item.phone}</p>
                {item.instructions && <p>{item.instructions}</p>}
              </address>
              <div className="account-address-actions">
                <button
                  type="button"
                  className="account-text"
                  aria-label={`Edit ${item.label}`}
                  onClick={() => setAction({ mode: 'edit', address: item })}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="account-text"
                  aria-label={`Delete ${item.label}`}
                  onClick={() => setAction({ mode: 'delete', address: item })}
                >
                  Delete
                </button>
                {!item.isDefault && (
                  <button
                    type="button"
                    className="account-text"
                    aria-label={`Set ${item.label} as default`}
                    onClick={() => makeDefault(item.id)}
                  >
                    Set as Default
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {action && (
        <AddressDialog
          action={action}
          close={() => setAction(undefined)}
          save={save}
          remove={remove}
        />
      )}
    </section>
  );
}
