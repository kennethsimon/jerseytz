import { DEFAULT_LOCATION_ID } from '../inventory/model.ts';
import {
  buildDefaultRoles,
  normalizePermissionsWithDependencies,
  type GranularPermission,
  type LocationAccessMode,
  type RoleRecord,
} from './permissions.ts';

export const staffStatuses = [
  ['active', 'Active'],
  ['invited', 'Invited'],
  ['suspended', 'Suspended'],
  ['archived', 'Archived'],
] as const;
export type StaffStatus = (typeof staffStatuses)[number][0];

export const staffDepartments = [
  'Management',
  'Operations',
  'Catalogue & Merchandising',
  'Warehouse & Inventory',
  'Personalization Studio',
  'Fulfillment & Dispatch',
  'Finance & Reconciliation',
  'Marketing & CMS',
  'Customer Support',
  'Retail Sales',
] as const;
export type StaffDepartment = (typeof staffDepartments)[number];

export type StaffPersonalPreferences = {
  language: 'en' | 'sw';
  timezone: string;
  dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'MMM D, YYYY';
  defaultAnalyticsPreset: '7d' | '30d' | '90d' | '365d';
  tableDensity: 'comfortable' | 'compact';
};

export type StaffMember = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  normalizedEmail: string;
  phone: string;
  avatarKey: string;
  jobTitle: string;
  department: string;
  roleId: string;
  additionalRoleIds: string[];
  locationAccessMode: LocationAccessMode;
  assignedLocationIds: string[];
  primaryLocationId: string;
  status: StaffStatus;
  mfaEnrolled: boolean;
  preferences: StaffPersonalPreferences;
  mutedNotificationEvents: string[];
  createdAt: string;
  updatedAt: string;
  lastActiveAt: string | null;
};

export function staffFullName(member: Pick<StaffMember, 'firstName' | 'lastName'>): string {
  return `${member.firstName} ${member.lastName}`.trim();
}

export const invitationStatuses = [
  ['pending', 'Pending'],
  ['accepted', 'Accepted'],
  ['expired', 'Expired'],
  ['revoked', 'Revoked'],
] as const;
export type InvitationStatus = (typeof invitationStatuses)[number][0];

export type StaffInvitation = {
  id: string;
  reference: string;
  firstName: string;
  lastName: string;
  email: string;
  normalizedEmail: string;
  phone: string;
  jobTitle: string;
  department: string;
  roleId: string;
  locationAccessMode: LocationAccessMode;
  assignedLocationIds: string[];
  primaryLocationId: string;
  message: string;
  status: InvitationStatus;
  isDevelopmentPreview: boolean;
  emailDeliveryStatus: 'preview-not-sent' | 'provider-unconfigured';
  createdAt: string;
  expiresAt: string;
  updatedAt: string;
  invitedByStaffId: string;
  invitedByName: string;
};

export function effectiveInvitationStatus(
  inv: StaffInvitation,
  nowIso = new Date().toISOString(),
): InvitationStatus {
  if (inv.status !== 'pending') return inv.status;
  const nowMs = Date.parse(nowIso);
  const expMs = Date.parse(inv.expiresAt);
  if (!Number.isNaN(expMs) && nowMs > expMs) return 'expired';
  return 'pending';
}

export const activityCategories = [
  ['catalogue', 'Catalogue'],
  ['inventory', 'Inventory'],
  ['orders', 'Orders'],
  ['personalization', 'Personalization'],
  ['fulfillment', 'Fulfillment'],
  ['payments', 'Payments'],
  ['refunds', 'Refunds'],
  ['marketing', 'Marketing'],
  ['cms', 'Storefront CMS'],
  ['staff', 'Staff & roles'],
  ['settings', 'Store settings'],
  ['security', 'Security'],
  ['maintenance', 'Maintenance'],
  ['data', 'Data management'],
] as const;
export type ActivityCategory = (typeof activityCategories)[number][0];

export type AdministrativeActivity = {
  id: string;
  reference: string;
  at: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  category: ActivityCategory;
  action: string;
  resourceType: string;
  resourceId: string;
  resourceLabel: string;
  description: string;
  outcome: 'success' | 'denied' | 'failed';
  reason: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
};

const SENSITIVE_AUDIT_KEY_PATTERN =
  /(?:password|passphrase|secret|token|pin|otp|api_?key|private_?key|webhook_?secret|access_?key|authorization|cookie|credential|cvv|pan|recovery_?code)/i;

/**
 * Recursively strips / redacts sensitive credential, secret, PIN, token, and password keys
 * so audit logs and configuration exports NEVER leak secrets.
 */
export function redactSensitiveValues(input: unknown): unknown {
  if (input === null || input === undefined) return input;
  if (Array.isArray(input)) return input.map(item => redactSensitiveValues(item));
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      if (SENSITIVE_AUDIT_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactSensitiveValues(val);
      }
    }
    return out;
  }
  if (
    typeof input === 'string' &&
    /^(?:sk_|pk_live_|whsec_|eyJ[A-Za-z0-9_-]{10,})/.test(input.trim())
  ) {
    return '[REDACTED]';
  }
  return input;
}

export type GeneralStoreSettings = {
  storeDisplayName: string;
  legalBusinessName: string;
  storeDescription: string;
  contactEmail: string;
  contactPhone: string;
  whatsappPhone: string;
  websiteUrl: string;
  defaultLanguage: 'en' | 'sw';
  defaultCurrency: 'TZS';
  timezone: 'Africa/Dar_es_Salaam';
  dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'MMM D, YYYY';
  timeFormat: '24h' | '12h';
  logoPrimary: string;
  logoAccent: string;
  adminBrandSubtitle: string;
  faviconKey: string;
  defaultSocialImage: string;
};

export type PrivateBusinessInformation = {
  registeredBusinessName: string;
  tradingName: string;
  registrationNumber: string;
  taxIdentificationNumber: string;
  country: string;
  region: string;
  district: string;
  streetAddress: string;
  postalInformation: string;
  privateContactEmail: string;
  privateContactPhone: string;
};

export type LocationExtendedCapability = {
  locationId: string;
  ward: string;
  contactPerson: string;
  operatingHours: string;
  supportsStorage: boolean;
  supportsFulfillment: boolean;
  supportsPickup: boolean;
  supportsPersonalization: boolean;
  supportsManualSales: boolean;
};

export type LocalizationSettings = {
  currencyName: string;
  currencyCode: 'TZS';
  currencyDisplay: 'code-space' | 'code-suffix';
  thousandsSeparator: ',' | '.' | ' ';
  country: string;
  timezone: 'Africa/Dar_es_Salaam';
  dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'MMM D, YYYY';
  timeFormat: '24h' | '12h';
  defaultLanguage: 'en' | 'sw';
  supportedLanguages: ('en' | 'sw')[];
};

export type TaxRule = {
  id: string;
  name: string;
  ratePct: number;
  inclusive: boolean;
  eligibleCategories: ('all' | 'club' | 'national' | 'retro' | 'training')[];
  effectiveFrom: string;
  active: boolean;
};

export type TaxSettings = {
  enabled: boolean;
  taxBasis:
    'merchandise-after-discount' | 'merchandise-plus-personalization' | 'subtotal-plus-delivery';
  rules: TaxRule[];
};

export type OrderTaxComputation = {
  applied: boolean;
  ruleId: string | null;
  ruleName: string | null;
  ratePct: number;
  inclusive: boolean;
  taxableAmount: number;
  taxAmount: number;
};

export function calculateConfiguredTax(
  params: {
    merchandiseAfterDiscount: number;
    personalizationTotal: number;
    deliveryFee: number;
    categories?: readonly string[];
  },
  taxSettings: TaxSettings,
  nowIso = new Date().toISOString(),
): OrderTaxComputation {
  if (!taxSettings.enabled) {
    return {
      applied: false,
      ruleId: null,
      ruleName: null,
      ratePct: 0,
      inclusive: true,
      taxableAmount: 0,
      taxAmount: 0,
    };
  }
  const nowMs = Date.parse(nowIso);
  const activeRule = taxSettings.rules.find(r => {
    if (!r.active || r.ratePct <= 0) return false;
    const effMs = Date.parse(r.effectiveFrom);
    if (!Number.isNaN(effMs) && effMs > nowMs) return false;
    if (r.eligibleCategories.includes('all') || !params.categories?.length) return true;
    return params.categories.some(cat => r.eligibleCategories.includes(cat as 'club'));
  });

  if (!activeRule) {
    return {
      applied: false,
      ruleId: null,
      ruleName: null,
      ratePct: 0,
      inclusive: true,
      taxableAmount: 0,
      taxAmount: 0,
    };
  }

  const base =
    taxSettings.taxBasis === 'subtotal-plus-delivery'
      ? Math.max(0, params.merchandiseAfterDiscount) +
        Math.max(0, params.personalizationTotal) +
        Math.max(0, params.deliveryFee)
      : taxSettings.taxBasis === 'merchandise-plus-personalization'
        ? Math.max(0, params.merchandiseAfterDiscount) + Math.max(0, params.personalizationTotal)
        : Math.max(0, params.merchandiseAfterDiscount);

  const taxAmount = activeRule.inclusive
    ? Math.round(base - base / (1 + activeRule.ratePct / 100))
    : Math.round(base * (activeRule.ratePct / 100));

  return {
    applied: true,
    ruleId: activeRule.id,
    ruleName: activeRule.name,
    ratePct: activeRule.ratePct,
    inclusive: activeRule.inclusive,
    taxableAmount: base,
    taxAmount,
  };
}

export type OrderModuleSettings = {
  referencePrefix: string;
  minDigits: number;
  defaultOrderSource: 'admin-manual' | 'whatsapp';
  requirePaymentBeforePersonalization: boolean;
  allowManualOrders: boolean;
  unpaidExpirationHours: number;
  reservationDurationMinutes: number;
  releaseReservationOnCancel: boolean;
  cancellationWindowHours: number;
  requireCancellationReason: boolean;
  defaultInternalNotePrompt: string;
};

export type CheckoutModuleSettings = {
  guestCheckoutEnabled: boolean;
  accountRequirement: 'optional' | 'required';
  requirePhone: boolean;
  requireEmail: boolean;
  requireWard: boolean;
  customerPickupEnabled: boolean;
  allowOrderNotes: boolean;
  requireTermsAcceptance: boolean;
  showMarketingConsent: boolean;
  marketingConsentDefaultOptIn: false; // Strictly false: never auto-enroll shoppers
  discountCodesEnabled: boolean;
};

export type CustomerModuleSettings = {
  registrationEnabled: boolean;
  guestCheckoutEnabled: boolean;
  emailVerificationRequired: boolean;
  phoneVerificationRequired: boolean;
  passwordMinLength: number;
  requireStrongPassword: boolean;
  allowAccountDeletionRequests: boolean;
};

export type PersonalizationModuleSettings = {
  enabled: boolean;
  defaultFee: number;
  maxNameLength: number;
  minNumber: number;
  maxNumber: number;
  supportedStyles: string[];
  allowedCharacters: string;
  prepTargetHours: number;
  requireQualityControl: boolean;
  reworkReasons: string[];
  facilityLocationId: string;
};

export type NotificationEventPreference = {
  eventKey: string;
  label: string;
  category: 'orders' | 'payments' | 'inventory' | 'support' | 'operations' | 'staff' | 'cms';
  inApp: boolean;
  email: boolean;
  sms: boolean;
  whatsapp: boolean;
  push: boolean;
};

export type IntegrationConnectionStatus =
  'not-configured' | 'incomplete' | 'configured-unverified' | 'connected' | 'error' | 'disabled';

export type IntegrationConfigRecord = {
  id: string;
  name: string;
  category: 'payments' | 'analytics' | 'storage' | 'communications' | 'delivery';
  purpose: string;
  environment: 'sandbox' | 'production';
  enabled: boolean;
  status: IntegrationConnectionStatus;
  publicConfig: Record<string, string>;
  secretEnvKeys: readonly string[];
  webhookEndpoint: string;
  capabilities: readonly string[];
  lastVerifiedAt: string | null;
  setupInstructions: string;
};

export type SecurityPolicySettings = {
  sessionDurationHours: number;
  idleTimeoutMinutes: number;
  passwordMinLength: number;
  mfaPolicy: 'optional' | 'owners-and-admins' | 'all-staff';
  maxLoginAttempts: number;
  lockoutMinutes: number;
  invitationExpiryHours: number;
  requireReauthForSensitiveActions: boolean;
};

export type FeatureFlagsConfiguration = {
  wishlist: boolean;
  customerRegistration: boolean;
  guestCheckout: boolean;
  personalization: boolean;
  discountCodes: boolean;
  flashSales: boolean;
  newsletter: boolean;
  customerPickup: boolean;
  cashOnDelivery: boolean;
};

export type StoreAvailabilityMode = 'open' | 'browsing-only' | 'checkout-disabled' | 'maintenance';

export type MaintenanceConfiguration = {
  availabilityMode: StoreAvailabilityMode;
  title: string;
  message: string;
  expectedReopenAt: string | null;
  supportContact: string;
};

export type DataRetentionSettings = {
  activityLogDays: number;
  notificationDays: number;
  expiredInvitationDays: number;
  archivedRecordDays: number;
};

export type SystemSettingsState = {
  revision: number;
  sequence: number;
  staff: StaffMember[];
  invitations: StaffInvitation[];
  roles: RoleRecord[];
  activities: AdministrativeActivity[];
  readNotificationIds: string[];
  general: GeneralStoreSettings;
  business: PrivateBusinessInformation;
  locationCapabilities: Record<string, LocationExtendedCapability>;
  localization: LocalizationSettings;
  taxes: TaxSettings;
  orders: OrderModuleSettings;
  checkout: CheckoutModuleSettings;
  customers: CustomerModuleSettings;
  personalization: PersonalizationModuleSettings;
  notificationPreferences: NotificationEventPreference[];
  integrations: IntegrationConfigRecord[];
  security: SecurityPolicySettings;
  features: FeatureFlagsConfiguration;
  maintenance: MaintenanceConfiguration;
  dataRetention: DataRetentionSettings;
  updatedAt: string;
};

/**
 * Resolves effective granular permissions for an active staff member across their primary + additional roles.
 * Deny-by-default if suspended, invited, or archived.
 */
export function resolveStaffPermissions(
  member: StaffMember | null | undefined,
  roles: readonly RoleRecord[],
): Set<GranularPermission> {
  if (!member || member.status !== 'active') return new Set();
  const roleIdSet = new Set([member.roleId, ...member.additionalRoleIds]);
  const raw: GranularPermission[] = [];
  for (const role of roles) {
    if (!role.archived && roleIdSet.has(role.id)) {
      raw.push(...role.permissions);
    }
  }
  return new Set(normalizePermissionsWithDependencies(raw));
}

/**
 * Checks whether a staff member may operate on a given store/warehouse location.
 */
export function canStaffAccessLocation(
  member: StaffMember | null | undefined,
  roles: readonly RoleRecord[],
  locationId: string,
): boolean {
  if (!member || member.status !== 'active') return false;
  const primaryRole = roles.find(r => r.id === member.roleId);
  if (primaryRole?.type === 'system-owner') return true;
  if (member.locationAccessMode === 'all') return true;
  return member.assignedLocationIds.includes(locationId) || member.primaryLocationId === locationId;
}

export function initialSystemSettingsState(): SystemSettingsState {
  const created = '2026-11-01T08:00:00.000Z';
  const defaultPrefs: StaffPersonalPreferences = {
    language: 'en',
    timezone: 'Africa/Dar_es_Salaam',
    dateFormat: 'DD/MM/YYYY',
    defaultAnalyticsPreset: '30d',
    tableDensity: 'comfortable',
  };

  const roles = buildDefaultRoles(created);

  // Synthetic development staff accounts demonstrating ownership, operational roles & location scoping.
  // Explicitly non-credentialed preview records;lastActiveAt is null (never fabricated!).
  const staff: StaffMember[] = [
    {
      id: 'staff-owner',
      firstName: 'Amina',
      lastName: 'Mwakasege',
      email: 'owner.preview@jerseytz.local',
      normalizedEmail: 'owner.preview@jerseytz.local',
      phone: '',
      avatarKey: '',
      jobTitle: 'Founder & Managing Director',
      department: 'Management',
      roleId: 'role-owner',
      additionalRoleIds: [],
      locationAccessMode: 'all',
      assignedLocationIds: [DEFAULT_LOCATION_ID],
      primaryLocationId: DEFAULT_LOCATION_ID,
      status: 'active',
      mfaEnrolled: false,
      preferences: { ...defaultPrefs },
      mutedNotificationEvents: [],
      createdAt: created,
      updatedAt: created,
      lastActiveAt: null,
    },
    {
      id: 'staff-manager',
      firstName: 'Kelvin',
      lastName: 'Nyerere',
      email: 'operations.preview@jerseytz.local',
      normalizedEmail: 'operations.preview@jerseytz.local',
      phone: '',
      avatarKey: '',
      jobTitle: 'Operations Manager',
      department: 'Operations',
      roleId: 'role-store-manager',
      additionalRoleIds: [],
      locationAccessMode: 'all',
      assignedLocationIds: [DEFAULT_LOCATION_ID],
      primaryLocationId: DEFAULT_LOCATION_ID,
      status: 'active',
      mfaEnrolled: false,
      preferences: { ...defaultPrefs },
      mutedNotificationEvents: [],
      createdAt: created,
      updatedAt: created,
      lastActiveAt: null,
    },
    {
      id: 'staff-finance',
      firstName: 'Zainab',
      lastName: 'Hassan',
      email: 'finance.preview@jerseytz.local',
      normalizedEmail: 'finance.preview@jerseytz.local',
      phone: '',
      avatarKey: '',
      jobTitle: 'Finance & Reconciliation Lead',
      department: 'Finance & Reconciliation',
      roleId: 'role-finance-officer',
      additionalRoleIds: [],
      locationAccessMode: 'all',
      assignedLocationIds: [DEFAULT_LOCATION_ID],
      primaryLocationId: DEFAULT_LOCATION_ID,
      status: 'active',
      mfaEnrolled: false,
      preferences: { ...defaultPrefs },
      mutedNotificationEvents: [],
      createdAt: created,
      updatedAt: created,
      lastActiveAt: null,
    },
    {
      id: 'staff-print',
      firstName: 'Daniel',
      lastName: 'Komba',
      email: 'printing.preview@jerseytz.local',
      normalizedEmail: 'printing.preview@jerseytz.local',
      phone: '',
      avatarKey: '',
      jobTitle: 'Kit Personalization Specialist',
      department: 'Personalization Studio',
      roleId: 'role-personalization-operator',
      additionalRoleIds: [],
      locationAccessMode: 'selected',
      assignedLocationIds: [DEFAULT_LOCATION_ID],
      primaryLocationId: DEFAULT_LOCATION_ID,
      status: 'active',
      mfaEnrolled: false,
      preferences: { ...defaultPrefs },
      mutedNotificationEvents: [],
      createdAt: created,
      updatedAt: created,
      lastActiveAt: null,
    },
    {
      id: 'staff-support',
      firstName: 'Neema',
      lastName: 'Mushi',
      email: 'support.preview@jerseytz.local',
      normalizedEmail: 'support.preview@jerseytz.local',
      phone: '',
      avatarKey: '',
      jobTitle: 'Customer Experience Coordinator',
      department: 'Customer Support',
      roleId: 'role-customer-support',
      additionalRoleIds: [],
      locationAccessMode: 'all',
      assignedLocationIds: [DEFAULT_LOCATION_ID],
      primaryLocationId: DEFAULT_LOCATION_ID,
      status: 'active',
      mfaEnrolled: false,
      preferences: { ...defaultPrefs },
      mutedNotificationEvents: [],
      createdAt: created,
      updatedAt: created,
      lastActiveAt: null,
    },
  ];

  const notificationPreferences: NotificationEventPreference[] = [
    {
      eventKey: 'order.created',
      label: 'New customer order placed',
      category: 'orders',
      inApp: true,
      email: false,
      sms: false,
      whatsapp: false,
      push: false,
    },
    {
      eventKey: 'payment.confirmed',
      label: 'Payment confirmed',
      category: 'payments',
      inApp: true,
      email: false,
      sms: false,
      whatsapp: false,
      push: false,
    },
    {
      eventKey: 'payment.failed_or_review',
      label: 'Payment failed or requires reconciliation review',
      category: 'payments',
      inApp: true,
      email: false,
      sms: false,
      whatsapp: false,
      push: false,
    },
    {
      eventKey: 'refund.pending_approval',
      label: 'Pending customer refund approval',
      category: 'payments',
      inApp: true,
      email: false,
      sms: false,
      whatsapp: false,
      push: false,
    },
    {
      eventKey: 'inventory.low_or_out',
      label: 'Low-stock or out-of-stock jersey variants',
      category: 'inventory',
      inApp: true,
      email: false,
      sms: false,
      whatsapp: false,
      push: false,
    },
    {
      eventKey: 'support.ticket_open',
      label: 'Open customer support inquiry',
      category: 'support',
      inApp: true,
      email: false,
      sms: false,
      whatsapp: false,
      push: false,
    },
    {
      eventKey: 'personalization.queue_alert',
      label: 'Personalization rework or delayed print job',
      category: 'operations',
      inApp: true,
      email: false,
      sms: false,
      whatsapp: false,
      push: false,
    },
    {
      eventKey: 'delivery.exception',
      label: 'Shipment delivery exception',
      category: 'operations',
      inApp: true,
      email: false,
      sms: false,
      whatsapp: false,
      push: false,
    },
    {
      eventKey: 'staff.invitation_pending',
      label: 'Pending staff invitation',
      category: 'staff',
      inApp: true,
      email: false,
      sms: false,
      whatsapp: false,
      push: false,
    },
    {
      eventKey: 'cms.issue_detected',
      label: 'Storefront CMS or scheduled campaign alert',
      category: 'cms',
      inApp: true,
      email: false,
      sms: false,
      whatsapp: false,
      push: false,
    },
  ];

  const integrations: IntegrationConfigRecord[] = [
    {
      id: 'selcom',
      name: 'Selcom Payment Gateway',
      category: 'payments',
      purpose:
        'Tanzania M-Pesa, Airtel Money, Mixx by Yas, HaloPesa and Visa/Mastercard collection.',
      environment: 'sandbox',
      enabled: false,
      status: 'not-configured',
      publicConfig: { vendorId: '', baseUrl: 'https://apigw.selcommobile.com' },
      secretEnvKeys: ['SELCOM_API_KEY', 'SELCOM_API_SECRET', 'SELCOM_WEBHOOK_SECRET'],
      webhookEndpoint: '/api/webhooks/payments/selcom',
      capabilities: ['Mobile money push (USSD)', 'Card checkout', 'Signed webhook callbacks'],
      lastVerifiedAt: null,
      setupInstructions:
        'Provision API credentials in Selcom Merchant Portal and store private secrets in the NestJS backend environment.',
    },
    {
      id: 'snippe',
      name: 'Snippe Payments',
      category: 'payments',
      purpose: 'Tanzanian mobile money collection and payout disbursement adapter.',
      environment: 'sandbox',
      enabled: false,
      status: 'not-configured',
      publicConfig: { merchantCode: '' },
      secretEnvKeys: ['SNIPPE_SECRET_KEY', 'SNIPPE_WEBHOOK_SECRET'],
      webhookEndpoint: '/api/webhooks/payments/snippe',
      capabilities: ['Mobile money collection', 'Refund payouts', 'Idempotent webhooks'],
      lastVerifiedAt: null,
      setupInstructions:
        'Configure Snippe merchant keys on the backend server; frontend never receives private keys.',
    },
    {
      id: 'azampay',
      name: 'AzamPay',
      category: 'payments',
      purpose: 'AzamPesa and multi-network mobile money checkout.',
      environment: 'sandbox',
      enabled: false,
      status: 'not-configured',
      publicConfig: { appName: 'JerseyTZ', clientId: '' },
      secretEnvKeys: ['AZAMPAY_CLIENT_SECRET', 'AZAMPAY_TOKEN_KEY'],
      webhookEndpoint: '/api/webhooks/payments/azampay',
      capabilities: ['MNO checkout', 'Bank checkout', 'Callback verification'],
      lastVerifiedAt: null,
      setupInstructions:
        'Register callback URL and store client secret in server-only environment configuration.',
    },
    {
      id: 'posthog',
      name: 'PostHog Product Analytics',
      category: 'analytics',
      purpose: 'Privacy-sanitized storefront conversion funnel and search behaviour events.',
      environment: 'production',
      enabled: false,
      status: 'not-configured',
      publicConfig: { host: 'https://eu.i.posthog.com', projectKeyHint: '' },
      secretEnvKeys: ['POSTHOG_PERSONAL_API_KEY'],
      webhookEndpoint: '',
      capabilities: ['26-event taxonomy', 'PII scrubbing', '6-step funnel schema'],
      lastVerifiedAt: null,
      setupInstructions:
        'Set NEXT_PUBLIC_POSTHOG_KEY and NEXT_PUBLIC_POSTHOG_HOST; server query integration requires POSTHOG_PERSONAL_API_KEY.',
    },
    {
      id: 'cloudflare-r2',
      name: 'Cloudflare R2 Media Storage',
      category: 'storage',
      purpose: 'S3-compatible object storage and CDN delivery for jersey photography and banners.',
      environment: 'production',
      enabled: false,
      status: 'not-configured',
      publicConfig: { bucketName: '', publicCdnOrigin: '' },
      secretEnvKeys: ['R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_ACCOUNT_ID'],
      webhookEndpoint: '',
      capabilities: ['Signed upload URLs', 'Immutable asset keys', 'WebP delivery'],
      lastVerifiedAt: null,
      setupInstructions:
        'Connect R2 bucket credentials in the NestJS media service; local dev stores uploads in the workspace media folder.',
    },
    {
      id: 'transactional-email',
      name: 'Transactional Email (SMTP / Resend)',
      category: 'communications',
      purpose: 'Order confirmations, staff invitation links and customer support replies.',
      environment: 'production',
      enabled: false,
      status: 'not-configured',
      publicConfig: { fromAddress: '', replyTo: '' },
      secretEnvKeys: ['EMAIL_PROVIDER_API_KEY'],
      webhookEndpoint: '/api/webhooks/email/events',
      capabilities: ['Order receipts', 'Single-use staff invites', 'Password reset links'],
      lastVerifiedAt: null,
      setupInstructions:
        'Verify sending domain DNS (SPF/DKIM) and supply EMAIL_PROVIDER_API_KEY on the backend.',
    },
    {
      id: 'sms-gateway',
      name: 'Tanzania SMS Gateway (Beem / NextSMS)',
      category: 'communications',
      purpose: 'Dispatch alerts, pickup readiness and OTP phone verification across TZ networks.',
      environment: 'production',
      enabled: false,
      status: 'not-configured',
      publicConfig: { senderId: 'JERSEYTZ' },
      secretEnvKeys: ['SMS_API_KEY', 'SMS_SECRET_KEY'],
      webhookEndpoint: '/api/webhooks/sms/dlr',
      capabilities: ['TCRA sender ID', 'Delivery receipts', 'Dispatch notifications'],
      lastVerifiedAt: null,
      setupInstructions: 'Register approved TCRA sender ID and configure backend SMS credentials.',
    },
    {
      id: 'whatsapp-business',
      name: 'WhatsApp Business Cloud API',
      category: 'communications',
      purpose: 'Opted-in order tracking updates and customer support messaging.',
      environment: 'production',
      enabled: false,
      status: 'not-configured',
      publicConfig: { phoneNumberId: '' },
      secretEnvKeys: ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_APP_SECRET'],
      webhookEndpoint: '/api/webhooks/whatsapp',
      capabilities: ['Template notifications', 'Webhook signature verification'],
      lastVerifiedAt: null,
      setupInstructions:
        'Configure Meta Cloud API system user token and app secret on the backend.',
    },
    {
      id: 'courier-dispatch',
      name: 'Courier & Regional Bus Logistics',
      category: 'delivery',
      purpose: 'Dar es Salaam rider dispatch and upcountry parcel waybill tracking.',
      environment: 'production',
      enabled: true,
      status: 'configured-unverified',
      publicConfig: { mode: 'Manual & internal dispatch ledger' },
      secretEnvKeys: [],
      webhookEndpoint: '',
      capabilities: ['Dar es Salaam zones', 'Regional Tanzania rates', 'Proof of delivery'],
      lastVerifiedAt: null,
      setupInstructions:
        'Managed directly via JerseyTZ Delivery Zones, Rates & Shipments; external 3PL APIs connect in the backend phase.',
    },
  ];

  return {
    revision: 0,
    sequence: 1000,
    staff,
    invitations: [],
    roles,
    activities: [],
    readNotificationIds: [],
    general: {
      storeDisplayName: 'JerseyTZ',
      legalBusinessName: '',
      storeDescription:
        'Authentic & fan-edition club, national team and retro football jerseys across Tanzania.',
      contactEmail: '',
      contactPhone: '',
      whatsappPhone: '',
      websiteUrl: 'http://127.0.0.1:3000',
      defaultLanguage: 'en',
      defaultCurrency: 'TZS',
      timezone: 'Africa/Dar_es_Salaam',
      dateFormat: 'DD/MM/YYYY',
      timeFormat: '24h',
      logoPrimary: 'JERSEYTZ',
      logoAccent: '.',
      adminBrandSubtitle: 'Store management',
      faviconKey: '/icon.svg',
      defaultSocialImage: '/images/campaign/hero-editorial.webp',
    },
    business: {
      registeredBusinessName: '',
      tradingName: 'JerseyTZ',
      registrationNumber: '',
      taxIdentificationNumber: '',
      country: 'Tanzania',
      region: 'Dar es Salaam',
      district: '',
      streetAddress: '',
      postalInformation: '',
      privateContactEmail: '',
      privateContactPhone: '',
    },
    locationCapabilities: {
      [DEFAULT_LOCATION_ID]: {
        locationId: DEFAULT_LOCATION_ID,
        ward: '',
        contactPerson: 'Warehouse Operations',
        operatingHours: 'Mon–Sat · 09:00–19:00 EAT',
        supportsStorage: true,
        supportsFulfillment: true,
        supportsPickup: true,
        supportsPersonalization: true,
        supportsManualSales: true,
      },
    },
    localization: {
      currencyName: 'Tanzanian Shilling',
      currencyCode: 'TZS',
      currencyDisplay: 'code-space',
      thousandsSeparator: ',',
      country: 'Tanzania',
      timezone: 'Africa/Dar_es_Salaam',
      dateFormat: 'DD/MM/YYYY',
      timeFormat: '24h',
      defaultLanguage: 'en',
      supportedLanguages: ['en'],
    },
    taxes: {
      enabled: false,
      taxBasis: 'merchandise-after-discount',
      rules: [],
    },
    orders: {
      referencePrefix: 'JTZ',
      minDigits: 4,
      defaultOrderSource: 'admin-manual',
      requirePaymentBeforePersonalization: true,
      allowManualOrders: true,
      unpaidExpirationHours: 24,
      reservationDurationMinutes: 60,
      releaseReservationOnCancel: true,
      cancellationWindowHours: 12,
      requireCancellationReason: true,
      defaultInternalNotePrompt: '',
    },
    checkout: {
      guestCheckoutEnabled: true,
      accountRequirement: 'optional',
      requirePhone: true,
      requireEmail: false,
      requireWard: false,
      customerPickupEnabled: true,
      allowOrderNotes: true,
      requireTermsAcceptance: false,
      showMarketingConsent: true,
      marketingConsentDefaultOptIn: false,
      discountCodesEnabled: true,
    },
    customers: {
      registrationEnabled: true,
      guestCheckoutEnabled: true,
      emailVerificationRequired: false,
      phoneVerificationRequired: false,
      passwordMinLength: 8,
      requireStrongPassword: true,
      allowAccountDeletionRequests: true,
    },
    personalization: {
      enabled: true,
      defaultFee: 5000,
      maxNameLength: 14,
      minNumber: 0,
      maxNumber: 99,
      supportedStyles: ['Official league style', 'Club cup font'],
      allowedCharacters: 'A–Z, 0–9, spaces, hyphens (-) and periods (.)',
      prepTargetHours: 24,
      requireQualityControl: true,
      reworkReasons: [
        'Spelling error',
        'Alignment offset',
        'Heat-press mark',
        'Incorrect number',
        'Garment flaw',
      ],
      facilityLocationId: DEFAULT_LOCATION_ID,
    },
    notificationPreferences,
    integrations,
    security: {
      sessionDurationHours: 12,
      idleTimeoutMinutes: 30,
      passwordMinLength: 12,
      mfaPolicy: 'owners-and-admins',
      maxLoginAttempts: 5,
      lockoutMinutes: 15,
      invitationExpiryHours: 72,
      requireReauthForSensitiveActions: true,
    },
    features: {
      wishlist: true,
      customerRegistration: true,
      guestCheckout: true,
      personalization: true,
      discountCodes: true,
      flashSales: true,
      newsletter: true,
      customerPickup: true,
      cashOnDelivery: true,
    },
    maintenance: {
      availabilityMode: 'open',
      title: 'Matchday preparation in progress',
      message:
        'JerseyTZ is temporarily updating our kit collection. Existing order tracking remains open.',
      expectedReopenAt: null,
      supportContact: '',
    },
    dataRetention: {
      activityLogDays: 365,
      notificationDays: 90,
      expiredInvitationDays: 30,
      archivedRecordDays: 730,
    },
    updatedAt: created,
  };
}

/**
 * Projects ONLY public, non-sensitive storefront configuration for customer-facing routes.
 * Never exposes private business registration/TIN, staff records, audit logs, or integration secrets.
 */
export type PublicStoreConfiguration = {
  storeDisplayName: string;
  storeDescription: string;
  contactEmail: string;
  contactPhone: string;
  whatsappPhone: string;
  logoPrimary: string;
  logoAccent: string;
  faviconKey: string;
  defaultSocialImage: string;
  currencyCode: 'TZS';
  timezone: 'Africa/Dar_es_Salaam';
  features: FeatureFlagsConfiguration;
  maintenance: MaintenanceConfiguration;
  checkout: CheckoutModuleSettings;
  customers: Pick<
    CustomerModuleSettings,
    'registrationEnabled' | 'guestCheckoutEnabled' | 'passwordMinLength'
  >;
  personalization: Pick<
    PersonalizationModuleSettings,
    'enabled' | 'defaultFee' | 'maxNameLength' | 'minNumber' | 'maxNumber' | 'allowedCharacters'
  >;
  taxes: TaxSettings;
};

export function toPublicStoreConfiguration(state: SystemSettingsState): PublicStoreConfiguration {
  return {
    storeDisplayName: state.general.storeDisplayName,
    storeDescription: state.general.storeDescription,
    contactEmail: state.general.contactEmail,
    contactPhone: state.general.contactPhone,
    whatsappPhone: state.general.whatsappPhone,
    logoPrimary: state.general.logoPrimary,
    logoAccent: state.general.logoAccent,
    faviconKey: state.general.faviconKey,
    defaultSocialImage: state.general.defaultSocialImage,
    currencyCode: 'TZS',
    timezone: 'Africa/Dar_es_Salaam',
    features: { ...state.features },
    maintenance: { ...state.maintenance },
    checkout: { ...state.checkout, marketingConsentDefaultOptIn: false },
    customers: {
      registrationEnabled:
        state.features.customerRegistration && state.customers.registrationEnabled,
      guestCheckoutEnabled: state.features.guestCheckout && state.checkout.guestCheckoutEnabled,
      passwordMinLength: state.customers.passwordMinLength,
    },
    personalization: {
      enabled: state.features.personalization && state.personalization.enabled,
      defaultFee: state.personalization.defaultFee,
      maxNameLength: state.personalization.maxNameLength,
      minNumber: state.personalization.minNumber,
      maxNumber: state.personalization.maxNumber,
      allowedCharacters: state.personalization.allowedCharacters,
    },
    taxes: structuredClone(state.taxes),
  };
}
