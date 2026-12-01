export type SupportLink = { label: string; href: string };
export type ContentSection = { id: string; title: string; body: readonly string[]; link?: SupportLink };
export type InformationPage = { title: string; kicker: string; intro: string; notice?: string; sections: readonly ContentSection[] };

const contact: SupportLink = { label: 'Contact JerseyTZ', href: '/contact' };
const tracking: SupportLink = { label: 'Track an order', href: '/track-order' };

export const delivery: InformationPage = {
  title: 'Delivery information', kicker: 'Customer service',
  intro: 'What to check before planning delivery to an address in Tanzania.',
  notice: 'Delivery coverage, charges and time estimates are pending confirmation.',
  sections: [
    { id: 'dar-es-salaam', title: 'Dar es Salaam', body: ['At checkout, choose Dar es Salaam and your district. Add the ward and a nearby landmark if they help identify the address. Selecting an address does not confirm delivery.'] },
    { id: 'other-regions', title: 'Other regions', body: ['Use the region and district selectors for addresses outside Dar es Salaam. Delivery availability will depend on the destination and the delivery options JerseyTZ confirms.'] },
    { id: 'zanzibar', title: 'Zanzibar', body: ['The address form includes Zanzibar regions, districts and shehia. Delivery to Unguja and Pemba remains pending confirmation.'] },
    { id: 'charges', title: 'Delivery charges', body: ['Your checkout estimate covers jerseys and selected printing. Final delivery charges depend on the destination and the rates JerseyTZ confirms.'], link: { label: 'Review your bag', href: '/bag' } },
    { id: 'timing', title: 'Estimated delivery times', body: ['Delivery estimates depend on the destination, the delivery method and when the order is ready for dispatch. Estimates are pending confirmation.'] },
    { id: 'processing', title: 'Order processing', body: ['Check the size and edition in your bag before continuing. Order preparation times are pending.'] },
    { id: 'personalization', title: 'Personalized jersey processing', body: ['Check the spelling and jersey number in your bag. Printing adds a preparation step. Processing times for printed jerseys are pending.'] },
    { id: 'tracking', title: 'Tracking your order', body: ['The tracking page is available to explore. Live tracking requires a confirmed order and verified access.'], link: tracking },
  ],
};

export const returns: InformationPage = {
  title: 'Returns and exchanges', kicker: 'Customer service',
  intro: 'Find out which details to have ready when asking about a jersey.',
  notice: 'Return and exchange terms, eligibility, deadlines and refund timing are pending business and legal review.',
  sections: [
    { id: 'eligibility', title: 'Return and exchange eligibility', body: ['JerseyTZ will publish eligibility criteria and request instructions before opening live orders.'] },
    { id: 'incorrect-or-damaged', title: 'Incorrect or damaged items', body: ['Keep your order reference and a description of the issue. Photos can help explain damage or show that the jersey differs from the order. Share them through a confirmed support channel when available.'] },
    { id: 'size', title: 'Size exchanges', body: ['Check the size and edition on your order. When shopping for a different fit, measure a jersey you already wear comfortably and use the brand’s verified chart when available.'], link: { label: 'Read the size guide', href: '/size-guide' } },
    { id: 'personalization', title: 'Personalized jerseys', body: ['Eligibility for personalized jerseys is pending review. If you need help with a print issue, keep the requested name and number so you can describe what differs.'] },
    { id: 'refunds', title: 'Refund processing', body: ['The refund process, available refund methods and timing will be published once live order and payment operations are configured.'] },
    { id: 'assistance', title: 'Requesting assistance', body: ['Have your order reference, the jersey name and the issue ready when support opens.'], link: contact },
  ],
};

export const paymentInformation: InformationPage = {
  title: 'Payment information', kicker: 'Customer service',
  intro: 'See how JerseyTZ displays prices and what is available in the checkout preview.',
  notice: 'Live payments are unavailable. The checkout preview cannot charge you or place an order.',
  sections: [
    { id: 'prices', title: 'Prices in Tanzanian shillings', body: ['Prices are displayed in TZS. When you select printing, checkout itemizes the printing charge. Delivery is marked pending until rates are configured.'] },
    { id: 'mobile-money', title: 'Mobile money', body: ['Future mobile money options may include M-Pesa, Airtel Money, Mixx by Yas and HaloPesa, depending on the payment provider JerseyTZ configures. Confirmed methods will appear at checkout.'] },
    { id: 'cards', title: 'Card and other payment methods', body: ['Card payments and any additional methods depend on a confirmed integration. JerseyTZ’s checkout preview has no card entry form.'] },
    { id: 'authorization', title: 'Payment authorization', body: ['When mobile money is available, authorize the payment through the provider’s own prompt. Keep your PIN and verification codes private.'], link: { label: 'Read checkout help', href: '/help#payments' } },
    { id: 'unknown-status', title: 'Checking a payment', body: ['When live payments open, verify an unresolved payment before starting another attempt. The payment status page requires verified access.'], link: contact },
  ],
};

export const privacy: InformationPage = {
  title: 'Privacy', kicker: 'Policy draft',
  intro: 'A summary of how the storefront preview handles information.',
  notice: 'Draft for business and legal review. The approved privacy policy is pending.',
  sections: [
    { id: 'browser-storage', title: 'What your browser keeps', body: ['The bag stores selected jerseys, sizes and any printing details in local storage. The wishlist stores saved product identifiers. Recent searches store a short list of catalogue terms that can be cleared from the search overlay.'] },
    { id: 'checkout', title: 'Checkout and contact forms', body: ['Checkout keeps region, district and ward selections in session storage. Contact and street details stay in the open page or navigation session and clear on refresh. The contact form validates locally and cannot send a message.'] },
    { id: 'accounts', title: 'Accounts and payments', body: ['Live account creation, sign-in, payment and order lookup are unavailable. Auth previews do not create customer sessions.'] },
    { id: 'cookies', title: 'Cookies and analytics', body: ['The storefront code does not configure an analytics provider or advertising cookies. Hosting services may process routine request data. Hosting, retention, and data-handling disclosures are pending review.'] },
    { id: 'help', title: 'Privacy questions', body: ['The approved policy will identify the responsible business and explain how to make a privacy request.'], link: contact },
  ],
};

export const terms: InformationPage = {
  title: 'Terms', kicker: 'Policy draft',
  intro: 'The current scope of the JerseyTZ storefront preview.',
  notice: 'Draft for business and legal review. The approved terms of sale are pending.',
  sections: [
    { id: 'catalogue', title: 'Catalogue and pricing', body: ['The catalogue lets you browse football jerseys and compare sample prices, sizes and printing options. Availability is subject to confirmed inventory when online orders open.'] },
    { id: 'ordering', title: 'Orders and payment', body: ['The bag and checkout let you review selections. They cannot place or pay for a live order. The approved purchase and cancellation process will be published before ordering opens.'], link: { label: 'Read payment information', href: '/payment-information' } },
    { id: 'delivery', title: 'Delivery and returns', body: ['Coverage, prices and timing for delivery are pending. Return, exchange and refund terms are also pending review.'], link: { label: 'Read returns and exchanges', href: '/returns' } },
    { id: 'support', title: 'Support and business information', body: ['Business and support details will be published once confirmed.'], link: contact },
  ],
};

export const informationPages = {
  delivery, returns, 'payment-information': paymentInformation, privacy, terms,
} as const;

export type Faq = { question: string; answer: string; link?: SupportLink; keywords?: string };
export type FaqCategory = { id: string; title: string; entries: readonly Faq[] };

export const faqCategories: readonly FaqCategory[] = [
  { id: 'orders', title: 'Orders', entries: [
    { question: 'How do I place an order?', answer: 'Choose a jersey and size, then add it to your bag. You can review the items and enter details in checkout. Live ordering is currently unavailable.', link: { label: 'Open your bag', href: '/bag' } },
    { question: 'Can I change my order?', answer: 'You can edit quantities, sizes and printing in the bag before checkout. Changes to placed orders will depend on the confirmed order support process.' },
    { question: 'How can I track my order?', answer: 'Try the order tracking page. Live order updates require a confirmed order and verified access.', link: tracking },
  ] },
  { id: 'delivery', title: 'Delivery', entries: [
    { question: 'How are delivery charges calculated?', answer: 'When rates are configured, charges can depend on your region, district and delivery method. The checkout preview marks delivery as pending.', link: { label: 'Delivery information', href: '/delivery' }, keywords: 'shipping cost Zanzibar Dar es Salaam' },
  ] },
  { id: 'payments', title: 'Payments', entries: [
    { question: 'Which payment methods are supported?', answer: 'Live payment methods are unavailable in the preview. Confirmed mobile money or card options will appear at checkout once enabled.', link: { label: 'Payment information', href: '/payment-information' } },
  ] },
  { id: 'returns', title: 'Returns and exchanges', entries: [
    { question: 'Can I exchange a jersey?', answer: 'Exchange eligibility, including size exchanges and personalized jerseys, is pending policy review.', link: { label: 'Returns and exchanges', href: '/returns' } },
  ] },
  { id: 'sizes', title: 'Jersey sizes and fit', entries: [
    { question: 'How do I choose my jersey size?', answer: 'Measure your chest and waist, and use a verified manufacturer chart for the exact jersey and edition when available. The product page shows the available size labels.', link: { label: 'Size guide', href: '/size-guide' }, keywords: 'fit measurements adult youth' },
  ] },
  { id: 'personalization', title: 'Personalization', entries: [
    { question: 'Can I personalize my jersey?', answer: 'If a product offers printing, choose it on the product page and enter your name and number. The bag shows the selected print and fee so you can check the details.', keywords: 'custom print name number' },
  ] },
  { id: 'accounts', title: 'Customer accounts', entries: [
    { question: 'Do I need an account to shop?', answer: 'You can browse, save jerseys and try checkout as a guest. Live customer accounts are currently unavailable.', link: { label: 'Explore jerseys', href: '/shop' } },
  ] },
  { id: 'products', title: 'Product information', entries: [
    { question: 'Where can I find jersey details?', answer: 'Open a jersey’s product page to see the season, listed edition, available size labels and any printing options. Stock is unverified in the catalogue preview.', link: { label: 'Browse the catalogue', href: '/shop' } },
  ] },
];
