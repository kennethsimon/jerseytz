import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { initialCatalogue } from '../lib/catalogue/model.ts';
import { publishedCatalogue } from '../lib/catalogue/public.ts';
import { initialCustomersState } from '../lib/customers/model.ts';
import { initialDeliveryState } from '../lib/delivery/model.ts';
import { DEFAULT_LOCATION_ID, initialInventory } from '../lib/inventory/model.ts';
import { initialMarketingState } from '../lib/marketing/model.ts';
import { initialOrdersState } from '../lib/orders/model.ts';
import { createOrder } from '../lib/orders/operations.ts';
import { initialPaymentsState } from '../lib/payments/model.ts';
import { initialStorefrontCmsState } from '../lib/storefront/model.ts';
import {
  calculateConfiguredTax,
  canStaffAccessLocation,
  effectiveInvitationStatus,
  initialSystemSettingsState,
  redactSensitiveValues,
  resolveStaffPermissions,
  toPublicStoreConfiguration,
} from '../lib/settings/model.ts';
import { buildOperationalNotifications } from '../lib/settings/notifications.ts';
import {
  acceptPreviewInvitationAsStaff,
  appendActivityEvent,
  createStaffInvitation,
  DEFAULT_OWNER_ACTOR,
  deleteOrArchiveRole,
  duplicateRole,
  exportSanitizedConfigurationJson,
  exportStaffCsv,
  markNotificationsRead,
  revokeStaffInvitation,
  saveRole,
  setStaffAccountStatus,
  SettingsError,
  updateBusinessInformation,
  updateCheckoutSettings,
  updateCustomerSettings,
  updateFeatureConfiguration,
  updateGeneralSettings,
  updateIntegrationConfig,
  updateLocalizationSettings,
  updateMaintenanceConfiguration,
  updateNotificationPreferences,
  updateOrderSettings,
  updatePersonalizationSettings,
  updatePersonalProfile,
  updateStaffMember,
  updateTaxSettings,
} from '../lib/settings/operations.ts';
import {
  canAccessRoute,
  findMissingPermissionDependencies,
  normalizePermissionsWithDependencies,
} from '../lib/settings/permissions.ts';
import { localSettingsRepository } from '../lib/settings/repository.ts';

test('roles, permission dependencies, least-privilege defaults, route RBAC & location-based access', () => {
  let state = initialSystemSettingsState();

  // 1. Custom role defaults to least privilege (0 permissions when none passed)
  const created = saveRole(state, DEFAULT_OWNER_ACTOR, {
    name: 'Kit Room Assistant',
    description: 'Assists with stock counting at assigned warehouse',
    locationScope: 'selected',
  });
  state = created.state;
  assert.equal(created.role.type, 'custom');
  assert.equal(created.role.permissions.length, 0);

  // 2. Strict dependency validation rejects missing upstream dependency
  assert.throws(
    () =>
      saveRole(state, DEFAULT_OWNER_ACTOR, {
        id: created.role.id,
        name: 'Kit Room Assistant',
        permissions: ['products.manage_pricing'],
        strictDependencies: true,
      }),
    SettingsError,
  );
  assert.equal(findMissingPermissionDependencies(['products.manage_pricing']).length, 2); // products.read, products.update

  // 3. Editing role auto-resolves dependencies when strictDependencies is omitted
  const updated = saveRole(state, DEFAULT_OWNER_ACTOR, {
    id: created.role.id,
    name: 'Kit Room Assistant',
    locationScope: 'selected',
    permissions: ['inventory.count', 'personalization.quality_control'],
  });
  state = updated.state;
  assert.deepEqual(
    updated.role.permissions,
    normalizePermissionsWithDependencies(['inventory.count', 'personalization.quality_control']),
  );
  assert.equal(updated.role.permissions.includes('inventory.read'), true);
  assert.equal(updated.role.permissions.includes('personalization.read'), true);
  assert.equal(updated.role.permissions.includes('personalization.process'), true);

  // 4. Duplicate role
  const duplicated = duplicateRole(state, DEFAULT_OWNER_ACTOR, updated.role.id, 'Kit Room Lead');
  state = duplicated.state;
  assert.equal(duplicated.role.name, 'Kit Room Lead');
  assert.deepEqual(duplicated.role.permissions, updated.role.permissions);

  // 5. Route authorization & navigation hiding + sensitive report/export route restrictions
  const printStaff = state.staff.find(s => s.id === 'staff-print');
  assert.ok(printStaff);
  const printPerms = resolveStaffPermissions(printStaff, state.roles);

  assert.equal(canAccessRoute('/admin/personalization', printPerms), true);
  assert.equal(canAccessRoute('/admin/orders', printPerms), true);
  // Unauthorized sections hidden / denied:
  assert.equal(canAccessRoute('/admin/payments', printPerms), false);
  assert.equal(canAccessRoute('/admin/analytics/finance', printPerms), false);
  assert.equal(canAccessRoute('/admin/analytics/customers', printPerms), false);
  assert.equal(canAccessRoute('/admin/settings/staff', printPerms), false);
  assert.equal(printPerms.has('customers.export'), false);
  assert.equal(printPerms.has('analytics.view_financials'), false);

  // Finance officer CAN access finance analytics, CANNOT access customer PII rankings or staff roles
  const finStaff = state.staff.find(s => s.id === 'staff-finance');
  const finPerms = resolveStaffPermissions(finStaff, state.roles);
  assert.equal(canAccessRoute('/admin/analytics/finance', finPerms), true);
  assert.equal(canAccessRoute('/admin/analytics/customers', finPerms), false);
  assert.equal(canAccessRoute('/admin/settings/roles', finPerms), false);

  // 6. Location-based access restrictions
  assert.equal(canStaffAccessLocation(printStaff, state.roles, DEFAULT_LOCATION_ID), true);
  assert.equal(canStaffAccessLocation(printStaff, state.roles, 'loc-arusha-warehouse'), false);
  const ownerStaff = state.staff.find(s => s.id === 'staff-owner');
  assert.equal(canStaffAccessLocation(ownerStaff, state.roles, 'loc-arusha-warehouse'), true);
});

test('invitations lifecycle, staff management, last-owner protection, self-elevation guard & role deletion guard', () => {
  let state = initialSystemSettingsState();
  const validLocs = [DEFAULT_LOCATION_ID, 'loc-masaki-store'];

  // 1. Create development staff invitation
  const invRes = createStaffInvitation(
    state,
    DEFAULT_OWNER_ACTOR,
    {
      firstName: 'Hassan',
      lastName: 'K',
      email: 'hassan@jerseytz.local',
      roleId: 'role-fulfillment-officer',
      locationAccessMode: 'selected',
      assignedLocationIds: ['loc-masaki-store'],
      primaryLocationId: 'loc-masaki-store',
    },
    validLocs,
    '2026-11-10T10:00:00.000Z',
  );
  state = invRes.state;
  assert.equal(invRes.invitation.isDevelopmentPreview, true);
  assert.equal(invRes.invitation.emailDeliveryStatus, 'provider-unconfigured');
  assert.equal(effectiveInvitationStatus(invRes.invitation, '2026-11-11T10:00:00.000Z'), 'pending');
  // Expires after 72h default
  assert.equal(effectiveInvitationStatus(invRes.invitation, '2026-11-20T10:00:00.000Z'), 'expired');

  // 2. Revoke invitation
  const revRes = revokeStaffInvitation(state, DEFAULT_OWNER_ACTOR, invRes.invitation.id, 'Position filled');
  state = revRes.state;
  assert.equal(revRes.invitation.status, 'revoked');

  // 3. Create & activate second invitation into staff member
  const inv2 = createStaffInvitation(
    state,
    DEFAULT_OWNER_ACTOR,
    {
      firstName: 'Grace',
      lastName: 'M',
      email: 'grace@jerseytz.local',
      roleId: 'role-analyst',
      locationAccessMode: 'all',
      assignedLocationIds: [DEFAULT_LOCATION_ID],
    },
    validLocs,
    '2026-11-20T09:00:00.000Z',
  );
  state = inv2.state;
  const activated = acceptPreviewInvitationAsStaff(state, DEFAULT_OWNER_ACTOR, inv2.invitation.id, '2026-11-20T10:00:00.000Z');
  state = activated.state;
  assert.equal(activated.member.status, 'active');

  // 4. Change staff role, suspend & reactivate (deny-by-default when suspended!)
  const roleChanged = updateStaffMember(
    state,
    DEFAULT_OWNER_ACTOR,
    { staffId: activated.member.id, roleId: 'role-marketing-manager' },
    validLocs,
  );
  state = roleChanged.state;
  assert.equal(roleChanged.member.roleId, 'role-marketing-manager');

  const suspended = setStaffAccountStatus(state, DEFAULT_OWNER_ACTOR, activated.member.id, 'suspended', 'Temporary leave');
  state = suspended.state;
  assert.equal(resolveStaffPermissions(suspended.member, state.roles).size, 0); // Deny by default!

  const reactivated = setStaffAccountStatus(state, DEFAULT_OWNER_ACTOR, activated.member.id, 'active');
  state = reactivated.state;
  assert.ok(resolveStaffPermissions(reactivated.member, state.roles).has('discounts.publish'));

  // 5. Last Store Owner CANNOT be suspended, archived, or demoted!
  const secondAdminActor = { id: 'staff-manager', name: 'Kelvin Nyerere', roleLabel: 'Store Manager', isOwner: false };
  assert.throws(
    () => setStaffAccountStatus(state, secondAdminActor, 'staff-owner', 'suspended'),
    SettingsError,
  );
  // Even if another owner actor existed, when countActiveOwners === 1, demoting 'staff-owner' fails!
  assert.throws(
    () => updateStaffMember({ ...state }, { id: 'other-owner', name: 'System', roleLabel: 'Store Owner', isOwner: true }, { staffId: 'staff-owner', roleId: 'role-admin' }),
    SettingsError,
  );

  // 6. Staff CANNOT elevate their own privileges or widen their own location scope!
  assert.throws(
    () => updateStaffMember(state, secondAdminActor, { staffId: 'staff-manager', roleId: 'role-owner' }),
    SettingsError,
  );
  // Personal profile update strictly ignores any attempt to smuggle roleId/status
  const selfProf = updatePersonalProfile(state, 'staff-support', {
    firstName: 'Neema',
    lastName: 'Updated',
    jobTitle: 'Senior Support',
    // @ts-expect-error testing runtime self-elevation immunity
    roleId: 'role-owner',
  });
  assert.equal(selfProf.member.roleId, 'role-customer-support');

  // 7. Assigned roles CANNOT be deleted or archived without reassignment!
  const customAssigned = saveRole(state, DEFAULT_OWNER_ACTOR, { name: 'Pop-up Cashier', permissions: ['orders.read'] });
  state = customAssigned.state;
  state = updateStaffMember(state, DEFAULT_OWNER_ACTOR, { staffId: activated.member.id, roleId: customAssigned.role.id }).state;
  assert.throws(
    () => deleteOrArchiveRole(state, DEFAULT_OWNER_ACTOR, customAssigned.role.id, 'delete'),
    /Reassign them first/,
  );
  // Reassign back -> delete succeeds!
  state = updateStaffMember(state, DEFAULT_OWNER_ACTOR, { staffId: activated.member.id, roleId: 'role-analyst' }).state;
  state = deleteOrArchiveRole(state, DEFAULT_OWNER_ACTOR, customAssigned.role.id, 'delete');
  assert.equal(state.roles.some(r => r.id === customAssigned.role.id), false);
});

test('audit redaction, general/public settings boundary, tax snapshots, order prefix, checkout/feature rules & persistence', async () => {
  let state = initialSystemSettingsState();

  // 1. Audit log redacts sensitive keys recursively
  const event = appendActivityEvent(state, DEFAULT_OWNER_ACTOR, {
    category: 'security',
    action: 'test.redaction',
    resourceType: 'integration',
    resourceId: 'selcom',
    resourceLabel: 'Selcom',
    description: 'Attempted config update',
    before: { vendorId: 'V123', apiSecret: 'super-secret-value', nested: { webhookSecret: 'whsec_12345', pin: '9999' } },
    after: { token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9' },
  });
  assert.equal(event.before.vendorId, 'V123');
  assert.equal(event.before.apiSecret, '[REDACTED]');
  assert.equal(event.before.nested.webhookSecret, '[REDACTED]');
  assert.equal(event.before.nested.pin, '[REDACTED]');
  assert.equal(event.after.token, '[REDACTED]');
  assert.deepEqual(redactSensitiveValues({ passwordHash: 'abc', safeField: 'ok' }), { passwordHash: '[REDACTED]', safeField: 'ok' });

  // 2. General vs Private Business settings separation in toPublicStoreConfiguration
  state = updateGeneralSettings(state, DEFAULT_OWNER_ACTOR, {
    storeDisplayName: 'JerseyTZ Official',
    contactPhone: '+255712000111',
  });
  state = updateBusinessInformation(state, DEFAULT_OWNER_ACTOR, {
    registeredBusinessName: 'JerseyTZ Sports Ltd',
    registrationNumber: 'BRELA-998877',
    taxIdentificationNumber: 'TIN-111-222-333',
    privateContactEmail: 'legal@jerseytz.local',
  });

  const pub = toPublicStoreConfiguration(state);
  assert.equal(pub.storeDisplayName, 'JerseyTZ Official');
  assert.equal(pub.contactPhone, '+255712000111');
  assert.equal('registrationNumber' in pub, false);
  assert.equal('taxIdentificationNumber' in pub, false);
  assert.equal('privateContactEmail' in pub, false);

  // 3. Localization preserves TZS & historical order currency integrity; custom order prefix & immutable tax snapshots!
  state = updateLocalizationSettings(state, DEFAULT_OWNER_ACTOR, { thousandsSeparator: ' ', currencyDisplay: 'code-suffix' });
  assert.equal(state.localization.currencyCode, 'TZS');

  state = updateOrderSettings(state, DEFAULT_OWNER_ACTOR, { referencePrefix: 'DAR' });
  state = updateTaxSettings(state, DEFAULT_OWNER_ACTOR, {
    enabled: true,
    taxBasis: 'merchandise-after-discount',
    rules: [{ id: 'vat-18', name: 'VAT 18% Exclusive', ratePct: 18, inclusive: false, eligibleCategories: ['all'], effectiveFrom: '2026-01-01', active: true }],
  });

  const catalogue = initialCatalogue();
  const inv = initialInventory(catalogue);
  const p0 = catalogue.products[0]; // 65,000 TZS
  const taxAtPurchase = calculateConfiguredTax(
    { merchandiseAfterDiscount: p0.price, personalizationTotal: 0, deliveryFee: 5000 },
    state.taxes,
    '2026-11-20T12:00:00.000Z',
  );
  assert.equal(taxAtPurchase.applied, true);
  assert.equal(taxAtPurchase.taxAmount, Math.round(65_000 * 0.18));

  const ordCreated = createOrder(initialOrdersState(), inv, catalogue, {
    source: 'storefront',
    customer: { firstName: 'Salim', lastName: 'A', phone: '0712 345 678', email: '', isGuest: true },
    address: { method: 'Standard', region: 'Dar es Salaam', district: 'Ilala', ward: '', street: 'Samora', building: '', landmark: '', instructions: '', deliveryFee: 5000 },
    items: [{ id: 'i1', productId: p0.id, variantId: p0.variants[0].id, locationId: DEFAULT_LOCATION_ID, quantity: 1, priceAdjustment: 0, priceAdjustmentReason: '' }],
    discountTotal: 0,
    referencePrefix: state.orders.referencePrefix,
    taxSnapshot: {
      ruleName: taxAtPurchase.ruleName,
      ratePct: taxAtPurchase.ratePct,
      inclusive: taxAtPurchase.inclusive,
      amount: taxAtPurchase.taxAmount,
    },
  });
  const historicalOrderTotal = ordCreated.order.total;
  assert.ok(ordCreated.order.reference.startsWith('DAR-'));
  assert.equal(historicalOrderTotal, p0.price + 5000 + taxAtPurchase.taxAmount);

  // Changing tax rules later NEVER mutates the historical order's taxSnapshot or total!
  state = updateTaxSettings(state, DEFAULT_OWNER_ACTOR, { enabled: false, taxBasis: 'merchandise-after-discount', rules: [] });
  assert.equal(ordCreated.order.taxSnapshot?.amount, taxAtPurchase.taxAmount);
  assert.equal(ordCreated.order.total, historicalOrderTotal);

  // 4. Checkout, Customer, Personalization, Feature, Integration & Maintenance rules
  assert.throws(
    () => updateCheckoutSettings(state, DEFAULT_OWNER_ACTOR, { requirePhone: false }, { hasActiveMobileMoneyOrHomeDelivery: true }),
    SettingsError,
  );
  state = updateCheckoutSettings(state, DEFAULT_OWNER_ACTOR, { guestCheckoutEnabled: true, discountCodesEnabled: false });
  assert.equal(state.checkout.marketingConsentDefaultOptIn, false);
  assert.equal(state.features.discountCodes, false);

  assert.throws(
    () => updateCustomerSettings(state, DEFAULT_OWNER_ACTOR, { registrationEnabled: false, guestCheckoutEnabled: false }),
    SettingsError,
  );

  // Disabling personalization globally hides personalization on published storefront catalogue while preserving TZS 5,000 fee on product records!
  state = updatePersonalizationSettings(state, DEFAULT_OWNER_ACTOR, { enabled: false, defaultFee: 5000 });
  const pubCatDisabled = publishedCatalogue(catalogue, inv, {
    enabled: state.features.personalization && state.personalization.enabled,
    maxNameLength: state.personalization.maxNameLength,
    minNumber: state.personalization.minNumber,
    maxNumber: state.personalization.maxNumber,
  });
  assert.equal(pubCatDisabled.products.every(p => p.personalization === undefined), true);
  assert.equal(catalogue.products[0].personalization.fee, 5000); // Product fee untouched!

  // Integration rejects private secret fields in publicConfig & marks configured-unverified (never fake connected!)
  assert.throws(
    () => updateIntegrationConfig(state, DEFAULT_OWNER_ACTOR, { integrationId: 'selcom', enabled: true, environment: 'sandbox', publicConfig: { apiSecret: 'bad' } }),
    SettingsError,
  );
  state = updateIntegrationConfig(state, DEFAULT_OWNER_ACTOR, {
    integrationId: 'selcom',
    enabled: true,
    environment: 'sandbox',
    publicConfig: { vendorId: 'TILL12345', baseUrl: 'https://apigw.selcommobile.com' },
  });
  assert.equal(state.integrations.find(i => i.id === 'selcom')?.status, 'configured-unverified');

  // Feature dependency check & Maintenance mode
  assert.throws(
    () => updateFeatureConfiguration(state, DEFAULT_OWNER_ACTOR, { guestCheckout: false, customerRegistration: false }),
    SettingsError,
  );
  state = updateMaintenanceConfiguration(state, DEFAULT_OWNER_ACTOR, {
    availabilityMode: 'checkout-disabled',
    title: 'Inventory count in progress',
    message: 'Browsing and order tracking remain open.',
  });
  assert.equal(state.maintenance.availabilityMode, 'checkout-disabled');

  // Notifications generation & read tracking
  state = updateNotificationPreferences(state, DEFAULT_OWNER_ACTOR, state.notificationPreferences);
  const notifs = buildOperationalNotifications({
    catalogue,
    inventory: inv,
    orders: ordCreated.orders,
    customers: initialCustomersState(),
    payments: initialPaymentsState(),
    delivery: initialDeliveryState(),
    marketing: initialMarketingState(),
    storefront: initialStorefrontCmsState(),
    settings: state,
  });
  assert.ok(notifs.some(n => n.eventKey === 'order.created' && !n.read));
  state = markNotificationsRead(state, notifs.map(n => n.id));
  const notifsAfterRead = buildOperationalNotifications({
    catalogue,
    inventory: inv,
    orders: ordCreated.orders,
    customers: initialCustomersState(),
    payments: initialPaymentsState(),
    delivery: initialDeliveryState(),
    marketing: initialMarketingState(),
    storefront: initialStorefrontCmsState(),
    settings: state,
  });
  assert.equal(notifsAfterRead.every(n => n.read), true);

  // Sanitized exports & repository persistence
  const configJson = exportSanitizedConfigurationJson(state);
  assert.equal(configJson.includes('BRELA-998877'), false); // Private business info excluded from config export!
  const staffCsv = exportStaffCsv(state);
  assert.ok(staffCsv.includes('Amina Mwakasege'));

  const tempDir = await mkdtemp(join(tmpdir(), 'jerseytz-settings-test-'));
  try {
    const repo = localSettingsRepository(tempDir);
    const r0 = await repo.read();
    assert.equal(r0.revision, 0);
    const saved = await repo.mutate(0, () => ({ state: structuredClone(state) }));
    assert.equal(saved.settings.revision, 1);
    assert.equal(saved.settings.general.storeDisplayName, 'JerseyTZ Official');
    await assert.rejects(() => repo.mutate(0, st => ({ state: st })), /changed in another tab/);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});
