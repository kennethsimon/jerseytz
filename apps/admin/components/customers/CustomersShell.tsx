'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  customerStatuses,
  ticketPriorities,
  ticketStatuses,
  type CustomersState,
  type CustomerStatus,
  type TicketPriority,
  type TicketStatus,
} from '../../lib/customers/model';

const cStatusLabel = new Map<string, string>(customerStatuses);
const tStatusLabel = new Map<string, string>(ticketStatuses);
const tPriorityLabel = new Map<string, string>(ticketPriorities);

export function CustomersSubnav({ openTicketsCount }: { openTicketsCount?: number }) {
  const path = usePathname();
  const items = [
    { href: '/admin/customers', label: 'Directory', exact: true },
    { href: '/admin/customers/segments', label: 'Segments' },
    { href: '/admin/support', label: 'Support inbox', badge: openTicketsCount },
  ];
  return <nav className="inv-subnav" aria-label="Customer sections">
    {items.map(item => {
      const active = item.exact
        ? path === item.href || (/^\/admin\/customers\/[^/]+/.test(path) && !path.startsWith('/admin/customers/segments') && path !== '/admin/customers/new')
        : path === item.href || path.startsWith(item.href + '/');
      return <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined}>
        {item.label}
        {item.badge !== undefined && item.badge > 0 && <span className="inv-subnav-badge">{item.badge}</span>}
      </Link>;
    })}
  </nav>;
}

export function CustomerStatusBadge({ status }: { status: CustomerStatus }) {
  const tone = status === 'active' ? 'success' : status === 'inactive' ? 'warning' : 'neutral';
  return <span className="admin-status" data-tone={tone}><i aria-hidden="true" />{cStatusLabel.get(status) ?? status}</span>;
}

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  const tone = status === 'resolved' || status === 'closed' ? 'success' : status === 'open' ? 'danger' : 'warning';
  return <span className="admin-status" data-tone={tone}><i aria-hidden="true" />{tStatusLabel.get(status) ?? status}</span>;
}

export function TicketPriorityBadge({ priority }: { priority: TicketPriority }) {
  const tone = priority === 'urgent' || priority === 'high' ? 'danger' : priority === 'normal' ? 'info' : 'neutral';
  return <span className="admin-status" data-tone={tone}><i aria-hidden="true" />{tPriorityLabel.get(priority) ?? priority}</span>;
}

export function useCustomersMutation(initial: CustomersState) {
  const [state, setState] = useState(initial);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const [duplicates, setDuplicates] = useState<{ id: string; reference: string; name: string; phone: string; email: string }[]>();
  const router = useRouter();

  async function mutate(action: string, payload: unknown, successMessage: string) {
    if (pending) return { ok: false as const, error: 'A save is already in progress.' };
    setPending(true);
    setNotice(undefined);
    setDuplicates(undefined);
    try {
      const response = await fetch('/admin-api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: state.revision, action, payload }),
      });
      const result = await response.json();
      if (!response.ok) {
        const message = result.error || 'Could not save customer changes.';
        setNotice({ text: message, error: true });
        if (result.duplicates) setDuplicates(result.duplicates);
        return { ok: false as const, error: message, duplicates: result.duplicates };
      }
      setState(result.customers);
      setNotice({ text: successMessage });
      router.refresh();
      return { ok: true as const, customers: result.customers as CustomersState, meta: result.meta as Record<string, string> | undefined };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Save failed.';
      setNotice({ text: message, error: true });
      return { ok: false as const, error: message };
    } finally {
      setPending(false);
    }
  }

  const feedback = notice && (
    <div className={`catalog-feedback ${notice.error ? 'catalog-alert' : ''}`} role={notice.error ? 'alert' : 'status'}>
      {notice.text}
    </div>
  );

  return { state, pending, feedback, duplicates, mutate, setDuplicates };
}
