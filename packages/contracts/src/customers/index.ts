export const ticketCategories = [
  ['order-inquiry', 'Order inquiry'],
  ['delivery-issue', 'Delivery issue'],
  ['payment-issue', 'Payment issue'],
  ['incorrect-size', 'Size or exchange inquiry'],
  ['personalization-issue', 'Personalization issue'],
  ['damaged-product', 'Damaged product'],
  ['return-request', 'Return request'],
  ['account-issue', 'Account issue'],
  ['general-inquiry', 'General inquiry'],
] as const;

export type TicketCategory = (typeof ticketCategories)[number][0];
export type TicketStatus = 'open' | 'in-progress' | 'waiting-on-customer' | 'resolved' | 'closed';

/**
 * Customer-safe support message projection — never includes 'internal-note' messages.
 */
export type CustomerSafeSupportMessage = {
  id: string;
  at: string;
  kind: 'customer' | 'staff-reply' | 'system';
  author: string;
  body: string;
};

/**
 * Customer-safe support ticket projection — strips internal notes, priority, and staff assignment.
 */
export type CustomerSafeSupportTicket = {
  id: string;
  reference: string;
  orderReference: string;
  subject: string;
  category: TicketCategory;
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  messages: CustomerSafeSupportMessage[];
};
