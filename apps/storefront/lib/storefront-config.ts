export type SupportChannel = Readonly<
  { kind: 'email'; label: string; address: string } |
  { kind: 'telephone' | 'whatsapp'; label: string; phone: string }
>;

export const storefrontConfig: Readonly<{
  name: string;
  market: string;
  supportChannels: readonly SupportChannel[];
  newArrivalWindowDays?: number;
}> = {
  name: 'JerseyTZ',
  market: 'Tanzania',
  supportChannels: [],
};

export const editorialRoutes = {
  collections: '/collections',
  'new-arrivals': '/new-arrivals',
  'retro-jerseys': '/retro-jerseys',
} as const;

export const photoCredits = 'https://github.com/kennethsimon/jerseytz/blob/main/public/images/README.md#bundled-storefront-photographs';

export function supportHref(channel: SupportChannel) {
  if (channel.kind === 'email') return `mailto:${channel.address}`;
  if (channel.kind === 'telephone') return `tel:${channel.phone}`;
  return `https://wa.me/${channel.phone.replace(/\D/g, '')}`;
}
