'use client';

import { useEffect, useState } from 'react';
import { emptyDraft, type Draft } from '../../lib/checkout/model';
import { regions, districtsFor, wardsFor } from '../../lib/checkout/tanzania';

const key = 'jerseytz-checkout-location-v1';
// Navigation keeps typed contact and street details in this tab's memory only.
let inMemoryDraft: Draft | undefined;

export function useCheckoutDraft() {
  const [draft, setDraft] = useState(emptyDraft);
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

  return { draft, change, draftReady };
}
