export const contactSubjects = [
  'General inquiry', 'Product information', 'Order assistance', 'Delivery',
  'Returns and exchanges', 'Personalization', 'Other',
] as const;

export type ContactSubject = typeof contactSubjects[number];
export type ContactRequest = Readonly<{
  fullName: string;
  email: string;
  phone?: string;
  subject: ContactSubject;
  orderReference?: string;
  message: string;
}>;
