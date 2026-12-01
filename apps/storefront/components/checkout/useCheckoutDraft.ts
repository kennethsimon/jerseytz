'use client';

import { useEffect, useState } from 'react';
import { emptyDraft, type Draft } from '../../lib/checkout/model';
import { regions, districtsFor, wardsFor } from '../../lib/checkout/tanzania';
import { emptyPayment, type PaymentSelection } from './PaymentOptions';

const key = 'jerseytz-checkout-location-v1';
// Navigation keeps typed contact, street and payment selection in this tab's memory only.
let inMemoryDraft: Draft | undefined;
let inMemoryMethodId = '';
let inMemoryPayment: PaymentSelection = emptyPayment;

export function resetCheckoutSession() {
  inMemoryDraft = undefined;
  inMemoryMethodId = '';
  inMemoryPayment = emptyPayment;
}

export function useCheckoutDraft() {
  const [draft, setDraft] = useState(emptyDraft);
  const [methodId, setMethodIdState] = useState('');
  const [payment, setPaymentState] = useState<PaymentSelection>(emptyPayment);
  const [draftReady, setDraftReady] = useState(false);

  useEffect(() => {
    let saved = inMemoryDraft;
    if (!saved) {
      try {
        const data: unknown = JSON.parse(sessionStorage.getItem(key) ?? 'null');
        if (data && typeof data === 'object' && 'region' in data && typeof data.region === 'string') {
          const region = regions.some(option => option.id === data.region) ? data.region : '';
          const district = 'district' in data && typeof data.district === 'string' &&
            districtsFor(region).some(option => option.id === data.district) ? data.district : '';
          const ward = 'ward' in data && typeof data.ward === 'string' &&
            wardsFor(region, district).some(option => option.id === data.ward) ? data.ward : '';
          saved = { ...emptyDraft, region, district, ward };
        }
      } catch { /* A blocked or corrupt storage entry should not prevent checkout. */ }
    }
    if (saved) setDraft(saved);
    if (inMemoryMethodId) setMethodIdState(inMemoryMethodId);
    if (inMemoryPayment.kind) setPaymentState(inMemoryPayment);
    setDraftReady(true);
  }, []);

  function change(next: Draft) {
    inMemoryDraft = next;
    setDraft(next);
    try {
      const { region, district, ward } = next;
      sessionStorage.setItem(key, JSON.stringify({ region, district, ward }));
    } catch { /* Keep the in-memory draft. */ }
  }

  function setMethodId(next: string) {
    inMemoryMethodId = next;
    setMethodIdState(next);
  }

  function setPayment(next: PaymentSelection) {
    inMemoryPayment = next;
    setPaymentState(next);
  }

  return { draft, change, methodId, setMethodId, payment, setPayment, draftReady };
}
