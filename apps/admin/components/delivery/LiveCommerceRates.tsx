'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { districtsFor, regions } from '@jerseytz/domain';
import { callStaffApi } from '../../lib/auth/browser-client';
import { formatPrice } from '../../lib/commerce';
import { Field, PageHeading, Section } from '../catalogue/Controls';

export type CommerceRate = {
  id: string;
  name: string;
  region: string;
  district: string;
  amountTzs: number;
  active: boolean;
};

export function LiveCommerceRates({ rates, error }: { rates: CommerceRate[]; error?: string }) {
  const [region, setRegion] = useState('');
  const [district, setDistrict] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const router = useRouter();
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    const result = await callStaffApi('/admin/delivery/commerce-rates', {
      method: 'POST',
      body: { region, district, name, amountTzs: Number(amount) },
    });
    setPending(false);
    setMessage(
      result.ok
        ? 'Delivery rate saved.'
        : result.errorMessage || 'Delivery rate could not be saved.',
    );
    if (result.ok) router.refresh();
  }
  return (
    <>
      <PageHeading title="Delivery rates" back={{ label: 'Delivery', href: '/admin/delivery' }} />
      {error && (
        <p role="alert" className="catalog-feedback catalog-alert">
          {error}
        </p>
      )}
      <section className="admin-panel catalog-table-panel">
        <div className="admin-table-scroll">
          <table className="admin-table catalog-table">
            <thead>
              <tr>
                <th>Rate</th>
                <th>Region</th>
                <th>District</th>
                <th>Amount</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {rates.map(rate => (
                <tr key={rate.id}>
                  <th>{rate.name}</th>
                  <td>{regions.find(place => place.id === rate.region)?.label}</td>
                  <td>
                    {districtsFor(rate.region).find(place => place.id === rate.district)?.label ??
                      'All districts'}
                  </td>
                  <td>{formatPrice(rate.amountTzs)}</td>
                  <td>
                    <button
                      className="catalog-button"
                      onClick={() => {
                        setName(rate.name);
                        setRegion(rate.region);
                        setDistrict(rate.district);
                        setAmount(String(rate.amountTzs));
                      }}
                    >
                      Edit amount
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rates.length && <p className="catalog-muted">No delivery rates are configured.</p>}
        </div>
      </section>
      <form onSubmit={event => void save(event)}>
        <Section title="Configure a rate">
          <Field label="Rate name">
            <input
              value={name}
              onChange={event => setName(event.target.value)}
              required
              maxLength={120}
            />
          </Field>
          <Field label="Region">
            <select
              required
              value={region}
              onChange={event => {
                setRegion(event.target.value);
                setDistrict('');
              }}
            >
              <option value="">Select region</option>
              {regions.map(place => (
                <option key={place.id} value={place.id}>
                  {place.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="District">
            <select value={district} onChange={event => setDistrict(event.target.value)}>
              <option value="">All districts</option>
              {districtsFor(region).map(place => (
                <option key={place.id} value={place.id}>
                  {place.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Amount in TZS">
            <input
              type="number"
              min="0"
              max="10000000"
              value={amount}
              onChange={event => setAmount(event.target.value)}
              required
            />
          </Field>
          {message && <p role="status">{message}</p>}
          <button
            type="submit"
            className="catalog-button catalog-primary"
            disabled={pending || !!error}
          >
            Save rate
          </button>
        </Section>
      </form>
    </>
  );
}
