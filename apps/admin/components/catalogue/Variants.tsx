'use client';

import { useContext, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { sizes, type Size } from '../../lib/commerce';
import type { Variant } from '../../lib/catalogue/model';
import { BackendCatalogueContext } from './catalogue-context';
import { Amount, Check, ConfirmDialog, Field } from './Controls';

export function Variants({
  values,
  slug,
  change,
}: {
  values: Variant[];
  slug: string;
  change: (values: Variant[]) => void;
}) {
  const backend = useContext(BackendCatalogueContext);
  const available = sizes.filter(size => !values.some(row => row.size === size));
  const [size, setSize] = useState('');
  const [remove, setRemove] = useState<Variant>();
  const [bulk, setBulk] = useState<'price' | 'quantity'>();
  const [amount, setAmount] = useState<number | null>(null);
  const sku = (size: Size) => `${slug.toUpperCase() || 'JERSEY'}-${size}`;
  function update(id: string, patch: Partial<Variant>) {
    change(values.map(row => (row.id === id ? { ...row, ...patch } : row)));
  }
  function add(sizes: readonly Size[]) {
    change([
      ...values,
      ...sizes.map(size => ({
        id: crypto.randomUUID(),
        size,
        sku: sku(size),
        barcode: '',
        price: null,
        quantity: null,
        threshold: 4,
        active: true,
        tracked: false,
      })),
    ]);
    setSize('');
  }
  function editBulk(field: 'price' | 'quantity') {
    setAmount(field === 'quantity' ? 0 : null);
    setBulk(field);
  }
  return (
    <>
      <div className="catalog-actions catalog-variant-toolbar">
        <Field label="Add a size">
          <select value={size} onChange={event => setSize(event.target.value)}>
            <option value="">Select size</option>
            {available.map(size => (
              <option key={size}>{size}</option>
            ))}
          </select>
        </Field>
        <button
          className="catalog-button"
          type="button"
          disabled={!available.includes(size as Size)}
          onClick={() => add([size as Size])}
        >
          <Plus size={15} />
          Add size
        </button>
        <button
          className="catalog-button"
          type="button"
          disabled={!available.length}
          onClick={() => add(available)}
        >
          Add all sizes
        </button>
        {values.length > 0 && (
          <>
            <button className="catalog-button" type="button" onClick={() => editBulk('price')}>
              Bulk price
            </button>
            {!backend && (
              <button className="catalog-button" type="button" onClick={() => editBulk('quantity')}>
                Bulk quantity
              </button>
            )}
            <button
              className="catalog-button"
              type="button"
              disabled={!slug}
              onClick={() => change(values.map(row => ({ ...row, sku: sku(row.size) })))}
            >
              Generate SKUs
            </button>
          </>
        )}
      </div>
      {!values.length ? (
        <p className="catalog-muted">Add the sizes you intend to sell.</p>
      ) : (
        <div
          className="admin-table-scroll catalog-variant-scroll"
          tabIndex={0}
          role="region"
          aria-label="Size variants, scrollable table"
        >
          <table className="admin-table catalog-variants">
            <thead>
              <tr>
                {[
                  'Size',
                  'SKU',
                  'Barcode',
                  'Price override',
                  'Quantity',
                  'Low-stock threshold',
                  'Track stock',
                  'Active',
                  'Remove',
                ].map(label => (
                  <th key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {values.map(row => (
                <tr key={row.id}>
                  <th scope="row">{row.size}</th>
                  <td>
                    <input
                      aria-label={`${row.size} SKU`}
                      value={row.sku}
                      required
                      maxLength={120}
                      onChange={event => update(row.id, { sku: event.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`${row.size} barcode`}
                      value={row.barcode}
                      maxLength={120}
                      onChange={event => update(row.id, { barcode: event.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      aria-label={`${row.size} price override`}
                      step="1"
                      min="0"
                      value={row.price ?? ''}
                      onChange={event =>
                        update(row.id, {
                          price: event.target.value === '' ? null : event.target.valueAsNumber,
                        })
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      aria-label={`${row.size} quantity`}
                      step="1"
                      min="0"
                      required={!backend && row.tracked}
                      value={row.quantity ?? ''}
                      disabled={backend || !row.tracked}
                      onChange={event =>
                        update(row.id, {
                          quantity: event.target.value === '' ? null : event.target.valueAsNumber,
                        })
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      aria-label={`${row.size} low-stock threshold`}
                      step="1"
                      min="0"
                      required
                      value={Number.isNaN(row.threshold) ? '' : row.threshold}
                      onChange={event => update(row.id, { threshold: event.target.valueAsNumber })}
                    />
                  </td>
                  <td>
                    <Check
                      label={`Track ${row.size}`}
                      checked={row.tracked}
                      onChange={tracked =>
                        update(row.id, { tracked, quantity: tracked ? (row.quantity ?? 0) : null })
                      }
                    />
                  </td>
                  <td>
                    <Check
                      label={`${row.size} active`}
                      checked={row.active}
                      onChange={active => update(row.id, { active })}
                    />
                  </td>
                  <td>
                    <button
                      className="admin-icon"
                      type="button"
                      aria-label={`Remove size ${row.size}`}
                      onClick={() => setRemove(row)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {remove && (
        <ConfirmDialog
          title={`Remove size ${remove.size}?`}
          action="Remove variant"
          danger
          cancel={() => setRemove(undefined)}
          confirm={() => {
            change(values.filter(row => row.id !== remove.id));
            setRemove(undefined);
          }}
        >
          <p>This size will be removed when you save the product.</p>
        </ConfirmDialog>
      )}
      {bulk && (
        <ConfirmDialog
          title={bulk === 'price' ? 'Set all variant prices' : 'Set all variant quantities'}
          action="Apply to variants"
          cancel={() => setBulk(undefined)}
          confirm={() => {
            if (
              amount !== null &&
              (!Number.isSafeInteger(amount) || amount < 0 || amount > 1_000_000_000)
            )
              return;
            if (bulk === 'quantity' && amount === null) return;
            change(
              values.map(row =>
                bulk === 'price'
                  ? { ...row, price: amount }
                  : { ...row, tracked: true, quantity: amount },
              ),
            );
            setBulk(undefined);
          }}
        >
          <Amount
            label={bulk === 'price' ? 'Price override in TZS' : 'Quantity per variant'}
            value={amount}
            onChange={setAmount}
            optional={bulk === 'price'}
          />
          <p>
            {bulk === 'price'
              ? 'Leave blank to clear the price override for every size.'
              : 'This activates inventory tracking for every size.'}
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
