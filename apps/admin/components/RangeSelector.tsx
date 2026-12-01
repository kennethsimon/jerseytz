'use client';

import { useState, useTransition } from 'react';
import { CalendarDays, ChevronDown, LoaderCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { ranges, type Range } from '../lib/dashboard';

export function RangeSelector({ range }: { range: Range }) {
  const router = useRouter();
  const [choice, setChoice] = useState<string>(range.id);
  const [pending, startTransition] = useTransition();

  return <label className="admin-date-control">
    {pending ? <LoaderCircle size={16} className="admin-spin" aria-hidden="true" /> : <CalendarDays size={16} aria-hidden="true" />}
    <span className="admin-sr-only">Date range</span>
    <select value={pending ? choice : range.id} aria-busy={pending} onChange={event => {
      const next = event.currentTarget.value;
      setChoice(next);
      startTransition(() => router.push(next === '30d' ? '/admin' : `/admin?range=${next}`, { scroll: false }));
    }}>{ranges.map(option => <option value={option.id} key={option.id}>{option.label}</option>)}</select>
    <ChevronDown size={15} aria-hidden="true" />
  </label>;
}
