import type { CustomerSafeSupportTicket, TicketCategory, TicketStatus } from '@jerseytz/contracts';

export function maskPhone(phone: string): string | undefined {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 4 ? `•••• ••• ${digits.slice(-3)}` : undefined;
}

export function maskEmail(email: string): string | undefined {
  const [user, domain] = email.split('@');
  if (!user || !domain) return undefined;
  return `${user[0]}•••@${domain}`;
}

export function escapeFormulaSafeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const guarded = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(guarded)) {
    return `"${guarded.replace(/"/g, '""')}"`;
  }
  return guarded;
}

export function projectCustomerSafeTicket(ticket: {
  id: string;
  reference: string;
  orderReference: string;
  subject: string;
  category: TicketCategory;
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  messages: readonly {
    id: string;
    at: string;
    kind: 'customer' | 'staff-reply' | 'internal-note' | 'system';
    author: string;
    body: string;
  }[];
}): CustomerSafeSupportTicket {
  return {
    id: ticket.id,
    reference: ticket.reference,
    orderReference: ticket.orderReference,
    subject: ticket.subject,
    category: ticket.category,
    status: ticket.status,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    resolvedAt: ticket.resolvedAt,
    messages: ticket.messages.filter(
      (msg): msg is CustomerSafeSupportTicket['messages'][number] => msg.kind !== 'internal-note',
    ),
  };
}
