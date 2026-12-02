import {
  PERMISSION_IDS,
  permissionModules,
  type GranularPermission,
  type LocationAccessMode,
  type PermissionActionKind,
  type PermissionModuleId,
} from '@jerseytz/contracts';

export {
  PERMISSION_IDS,
  permissionModules,
  type GranularPermission,
  type LocationAccessMode,
  type PermissionActionKind,
  type PermissionModuleId,
};

export type ExtendedLocationScopeMode = 'all' | 'selected' | 'none';

export type PermissionDefinition = {
  id: GranularPermission;
  module: PermissionModuleId;
  label: string;
  description: string;
  action: PermissionActionKind;
  dependsOn: readonly GranularPermission[];
  sensitive?: boolean;
  sensitiveConsequence?: string;
};

function def(
  id: GranularPermission,
  module: PermissionModuleId,
  label: string,
  description: string,
  action: PermissionActionKind,
  dependsOn: readonly GranularPermission[] = [],
  sensitiveConsequence?: string,
): PermissionDefinition {
  return {
    id,
    module,
    label,
    description,
    action,
    dependsOn,
    ...(sensitiveConsequence ? { sensitive: true, sensitiveConsequence } : {}),
  };
}

export const PERMISSION_REGISTRY: Readonly<Record<GranularPermission, PermissionDefinition>> = {
  // Catalogue (11)
  'products.read': def(
    'products.read',
    'catalogue',
    'View products',
    'Read product catalogue, variants, collections, teams, leagues and brands.',
    'view',
  ),
  'products.create': def(
    'products.create',
    'catalogue',
    'Create products',
    'Add new jersey products and size variants.',
    'create',
    ['products.read'],
  ),
  'products.update': def(
    'products.update',
    'catalogue',
    'Update products',
    'Edit jersey descriptions, photography, SKUs and metadata.',
    'edit',
    ['products.read'],
  ),
  'products.archive': def(
    'products.archive',
    'catalogue',
    'Archive products',
    'Archive discontinued seasonal kits.',
    'edit',
    ['products.read'],
  ),
  'products.delete': def(
    'products.delete',
    'catalogue',
    'Delete unused products',
    'Delete draft products with zero historical orders or stock.',
    'delete',
    ['products.read'],
    'Allows permanent removal of eligible draft catalogue entries.',
  ),
  'products.manage_pricing': def(
    'products.manage_pricing',
    'catalogue',
    'Manage selling prices',
    'Change storefront TZS retail prices and compare-at prices.',
    'special',
    ['products.read', 'products.update'],
    'Directly alters live customer jersey prices on the storefront.',
  ),
  'products.view_cost': def(
    'products.view_cost',
    'catalogue',
    'View & edit unit cost',
    'Inspect and record supplier unit costs on products.',
    'special',
    ['products.read'],
    'Exposes confidential supplier unit cost and margin figures.',
  ),
  'collections.manage': def(
    'collections.manage',
    'catalogue',
    'Manage collections',
    'Create and update manual and automated jersey collections.',
    'edit',
    ['products.read'],
  ),
  'teams.manage': def(
    'teams.manage',
    'catalogue',
    'Manage clubs & national teams',
    'Create and update football clubs and national teams.',
    'edit',
    ['products.read'],
  ),
  'leagues.manage': def(
    'leagues.manage',
    'catalogue',
    'Manage leagues',
    'Create and update football leagues.',
    'edit',
    ['products.read'],
  ),
  'brands.manage': def(
    'brands.manage',
    'catalogue',
    'Manage brands',
    'Create and update kit manufacturers and brands.',
    'edit',
    ['products.read'],
  ),

  // Inventory (8)
  'inventory.read': def(
    'inventory.read',
    'inventory',
    'View inventory',
    'Inspect stock balances, reservations, low-stock alerts and movement ledgers.',
    'view',
  ),
  'inventory.adjust': def(
    'inventory.adjust',
    'inventory',
    'Adjust stock quantities',
    'Record stock removals, corrections and damaged units.',
    'edit',
    ['inventory.read'],
    'Modifies physical on-hand stock quantities.',
  ),
  'inventory.receive': def(
    'inventory.receive',
    'inventory',
    'Receive incoming stock',
    'Log newly received supplier stock into assigned locations.',
    'create',
    ['inventory.read'],
  ),
  'inventory.transfer': def(
    'inventory.transfer',
    'inventory',
    'Transfer stock between locations',
    'Create and complete inter-warehouse or store transfers.',
    'special',
    ['inventory.read'],
  ),
  'inventory.count': def(
    'inventory.count',
    'inventory',
    'Perform stock counts',
    'Create and record physical cycle count sheets.',
    'edit',
    ['inventory.read'],
  ),
  'inventory.approve_adjustment': def(
    'inventory.approve_adjustment',
    'inventory',
    'Approve stock counts & adjustments',
    'Finalize stock counts and high-impact inventory reconciliations.',
    'special',
    ['inventory.read', 'inventory.adjust'],
    'Finalizes inventory balance changes across stock counts.',
  ),
  'inventory.view_cost': def(
    'inventory.view_cost',
    'inventory',
    'View inventory cost valuation',
    'View unit-cost stock valuation totals by warehouse/store.',
    'special',
    ['inventory.read'],
    'Exposes total capital tied up in jersey inventory at supplier cost.',
  ),
  'inventory.export': def(
    'inventory.export',
    'inventory',
    'Export inventory CSVs',
    'Download stock balances and movement history spreadsheets.',
    'special',
    ['inventory.read'],
  ),

  // Orders (7)
  'orders.read': def(
    'orders.read',
    'orders',
    'View orders',
    'Inspect customer orders, line snapshots, timelines and returns.',
    'view',
  ),
  'orders.create': def(
    'orders.create',
    'orders',
    'Create manual & draft orders',
    'Create walk-in, phone or WhatsApp orders.',
    'create',
    ['orders.read'],
  ),
  'orders.update': def(
    'orders.update',
    'orders',
    'Update orders',
    'Edit shipping notes, draft lines and return inspections.',
    'edit',
    ['orders.read'],
  ),
  'orders.cancel': def(
    'orders.cancel',
    'orders',
    'Cancel orders',
    'Cancel unfulfilled orders and release stock reservations.',
    'delete',
    ['orders.read', 'orders.manage_status'],
    'Releases stock reservations and may trigger customer refund review.',
  ),
  'orders.manage_status': def(
    'orders.manage_status',
    'orders',
    'Manage order statuses',
    'Transition order processing, return and operational states.',
    'edit',
    ['orders.read'],
  ),
  'orders.apply_discount': def(
    'orders.apply_discount',
    'orders',
    'Apply manual order discounts',
    'Apply custom price adjustments or promo codes on manual orders.',
    'special',
    ['orders.read', 'orders.create'],
    'Reduces payable order revenue on manual orders.',
  ),
  'orders.export': def(
    'orders.export',
    'orders',
    'Export orders',
    'Download order ledgers and packing summaries.',
    'special',
    ['orders.read'],
  ),

  // Personalization (5)
  'personalization.read': def(
    'personalization.read',
    'personalization',
    'View printing queue',
    'Inspect custom name & player number jersey printing jobs.',
    'view',
  ),
  'personalization.assign': def(
    'personalization.assign',
    'personalization',
    'Assign print jobs',
    'Assign printing operators and prioritize matchday jobs.',
    'edit',
    ['personalization.read'],
  ),
  'personalization.process': def(
    'personalization.process',
    'personalization',
    'Process jersey printing',
    'Start printing jobs and log production progress.',
    'edit',
    ['personalization.read'],
  ),
  'personalization.quality_control': def(
    'personalization.quality_control',
    'personalization',
    'Approve printing QC & rework',
    'Complete quality-check checklists or flag jersey rework.',
    'special',
    ['personalization.read', 'personalization.process'],
  ),
  'personalization.manage_settings': def(
    'personalization.manage_settings',
    'personalization',
    'Manage personalization settings',
    'Configure printing prices, character rules and prep targets.',
    'special',
    ['personalization.read'],
  ),

  // Fulfillment (5)
  'fulfillment.read': def(
    'fulfillment.read',
    'fulfillment',
    'View fulfillment & delivery',
    'View packing queues, delivery zones, rates and shipments.',
    'view',
  ),
  'fulfillment.prepare': def(
    'fulfillment.prepare',
    'fulfillment',
    'Pick & pack orders',
    'Verify packing checklists and mark orders ready to dispatch.',
    'edit',
    ['fulfillment.read'],
  ),
  'fulfillment.dispatch': def(
    'fulfillment.dispatch',
    'fulfillment',
    'Create & dispatch shipments',
    'Assign Dar riders or regional couriers and dispatch parcels.',
    'create',
    ['fulfillment.read', 'fulfillment.prepare'],
  ),
  'fulfillment.update_tracking': def(
    'fulfillment.update_tracking',
    'fulfillment',
    'Update tracking & delivery proof',
    'Record tracking numbers and proof-of-delivery confirmations.',
    'edit',
    ['fulfillment.read'],
  ),
  'fulfillment.manage_exceptions': def(
    'fulfillment.manage_exceptions',
    'fulfillment',
    'Manage delivery zones, rates & exceptions',
    'Configure Tanzania delivery rates and resolve failed deliveries.',
    'special',
    ['fulfillment.read'],
  ),

  // Customers (6)
  'customers.read': def(
    'customers.read',
    'customers',
    'View customers',
    'Inspect customer profiles, order history and addresses.',
    'view',
  ),
  'customers.create': def(
    'customers.create',
    'customers',
    'Create customer profiles',
    'Register new customer records in Admin.',
    'create',
    ['customers.read'],
  ),
  'customers.update': def(
    'customers.update',
    'customers',
    'Update customer profiles',
    'Edit customer details, notes, tags and addresses.',
    'edit',
    ['customers.read'],
  ),
  'customers.export': def(
    'customers.export',
    'customers',
    'Export customer data',
    'Download customer lists and spending CSV files.',
    'special',
    ['customers.read'],
    'Exports personally identifiable customer contact and spending data.',
  ),
  'customers.manage_segments': def(
    'customers.manage_segments',
    'customers',
    'Manage customer segments',
    'Create and edit rule-based customer segments.',
    'edit',
    ['customers.read'],
  ),
  'customers.manage_consent': def(
    'customers.manage_consent',
    'customers',
    'Manage marketing consent',
    'Update documented customer communication consent flags.',
    'special',
    ['customers.read', 'customers.update'],
  ),

  // Support (5)
  'support.read': def(
    'support.read',
    'support',
    'View support tickets',
    'Read customer inquiries and order support threads.',
    'view',
  ),
  'support.create': def(
    'support.create',
    'support',
    'Create support tickets',
    'Log new customer support cases on behalf of shoppers.',
    'create',
    ['support.read'],
  ),
  'support.respond': def(
    'support.respond',
    'support',
    'Respond to customers',
    'Send customer replies and record internal staff notes.',
    'edit',
    ['support.read'],
  ),
  'support.assign': def(
    'support.assign',
    'support',
    'Assign support tickets',
    'Route support tickets to specialists or departments.',
    'edit',
    ['support.read'],
  ),
  'support.close': def(
    'support.close',
    'support',
    'Resolve & close tickets',
    'Mark customer support inquiries resolved or closed.',
    'edit',
    ['support.read'],
  ),

  // Payments (4)
  'payments.read': def(
    'payments.read',
    'payments',
    'View payments',
    'View payment attempts, mobile money references and statuses.',
    'view',
  ),
  'payments.record_manual': def(
    'payments.record_manual',
    'payments',
    'Record manual payments',
    'Log verified cash, bank transfer or POS payments.',
    'create',
    ['payments.read'],
    'Marks orders paid based on manual staff verification.',
  ),
  'payments.reconcile': def(
    'payments.reconcile',
    'payments',
    'Reconcile gateway statements',
    'Import provider statements and resolve payment discrepancies.',
    'special',
    ['payments.read'],
    'Alters financial reconciliation states across payment ledgers.',
  ),
  'payments.export': def(
    'payments.export',
    'payments',
    'Export payment ledgers',
    'Export transaction and reconciliation CSV reports.',
    'special',
    ['payments.read'],
    'Exports payment references and financial settlement records.',
  ),

  // Refunds (4)
  'refunds.read': def(
    'refunds.read',
    'refunds',
    'View refunds',
    'Inspect requested, approved and completed customer refunds.',
    'view',
  ),
  'refunds.request': def(
    'refunds.request',
    'refunds',
    'Request refunds',
    'Initiate partial or full refund requests for review.',
    'create',
    ['refunds.read'],
  ),
  'refunds.approve': def(
    'refunds.approve',
    'refunds',
    'Approve or reject refunds',
    'Authorize pending customer refund requests.',
    'special',
    ['refunds.read'],
    'Authorizes outgoing TZS disbursements to customers.',
  ),
  'refunds.process': def(
    'refunds.process',
    'refunds',
    'Process & complete refunds',
    'Execute approved refunds and record external payout references.',
    'special',
    ['refunds.read', 'refunds.approve'],
    'Completes financial refund payouts and updates net revenue.',
  ),

  // Marketing (7)
  'discounts.read': def(
    'discounts.read',
    'marketing',
    'View discounts & campaigns',
    'Inspect promo codes, automatic discounts and campaigns.',
    'view',
  ),
  'discounts.create': def(
    'discounts.create',
    'marketing',
    'Create discounts',
    'Create draft discount codes and automatic promotions.',
    'create',
    ['discounts.read'],
  ),
  'discounts.update': def(
    'discounts.update',
    'marketing',
    'Update discounts',
    'Modify discount eligibility, limits and schedules.',
    'edit',
    ['discounts.read'],
  ),
  'discounts.publish': def(
    'discounts.publish',
    'marketing',
    'Activate & publish discounts',
    'Enable live promotional discounts at checkout.',
    'special',
    ['discounts.read', 'discounts.update'],
    'Activates live price reductions across storefront checkout.',
  ),
  'campaigns.manage': def(
    'campaigns.manage',
    'marketing',
    'Manage campaigns & flash sales',
    'Create and schedule matchday campaigns and flash sales.',
    'edit',
    ['discounts.read'],
  ),
  'subscribers.read': def(
    'subscribers.read',
    'marketing',
    'View newsletter subscribers',
    'View opted-in newsletter subscribers and consent timestamps.',
    'view',
  ),
  'subscribers.export': def(
    'subscribers.export',
    'marketing',
    'Export subscriber emails',
    'Download opted-in subscriber CSV lists.',
    'special',
    ['subscribers.read'],
    'Exports customer email addresses for external campaign tools.',
  ),

  // Storefront CMS (6)
  'cms.read': def(
    'cms.read',
    'cms',
    'View storefront CMS',
    'View homepage sections, banners, navigation, pages and SEO.',
    'view',
  ),
  'cms.edit': def(
    'cms.edit',
    'cms',
    'Edit CMS drafts',
    'Edit homepage drafts, banners, announcements, pages and SEO.',
    'edit',
    ['cms.read'],
  ),
  'cms.publish': def(
    'cms.publish',
    'cms',
    'Publish storefront changes',
    'Publish draft homepage layouts, navigation and pages live.',
    'special',
    ['cms.read', 'cms.edit'],
    'Immediately updates the public customer-facing JerseyTZ storefront.',
  ),
  'cms.restore_revision': def(
    'cms.restore_revision',
    'cms',
    'Restore CMS revisions',
    'Roll back storefront content to earlier revision snapshots.',
    'special',
    ['cms.read', 'cms.edit'],
  ),
  'media.upload': def(
    'media.upload',
    'cms',
    'Upload media assets',
    'Upload verified WebP, PNG, JPEG and SVG imagery.',
    'create',
    ['cms.read'],
  ),
  'media.delete': def(
    'media.delete',
    'cms',
    'Delete unused media',
    'Remove unreferenced assets from the media library.',
    'delete',
    ['cms.read'],
  ),

  // Analytics (6)
  'analytics.read': def(
    'analytics.read',
    'analytics',
    'View operational analytics',
    'View sales volume, product, team, geography and delivery analytics.',
    'view',
  ),
  'analytics.view_financials': def(
    'analytics.view_financials',
    'analytics',
    'View financial & payment reports',
    'Access financial summaries, gateway fees and reconciliation metrics.',
    'special',
    ['analytics.read'],
    'Exposes store-wide cash collection and refund totals.',
  ),
  'analytics.view_profit': def(
    'analytics.view_profit',
    'analytics',
    'View COGS & gross profit',
    'View historical COGS, gross profit and margin analytics.',
    'special',
    ['analytics.read', 'analytics.view_financials'],
    'Exposes confidential gross profit and margin performance.',
  ),
  'analytics.view_customer_data': def(
    'analytics.view_customer_data',
    'analytics',
    'View customer spending analytics',
    'Inspect individual customer spending rankings and cohorts.',
    'special',
    ['analytics.read'],
    'Exposes individual customer purchase rankings.',
  ),
  'reports.create': def(
    'reports.create',
    'analytics',
    'Create custom reports',
    'Build and save custom domain reports in the Reports Centre.',
    'create',
    ['analytics.read'],
  ),
  'reports.export': def(
    'reports.export',
    'analytics',
    'Export analytical CSVs',
    'Export authorized report tables to CSV.',
    'special',
    ['analytics.read'],
  ),

  // Administration (7)
  'staff.read': def(
    'staff.read',
    'administration',
    'View staff & invitations',
    'View employee directory, profiles and pending invitations.',
    'view',
  ),
  'staff.invite': def(
    'staff.invite',
    'administration',
    'Invite staff members',
    'Create, resend and revoke staff invitations.',
    'create',
    ['staff.read'],
    'Grants administrative workspace invitations to new recipients.',
  ),
  'staff.update': def(
    'staff.update',
    'administration',
    'Update staff & role assignments',
    'Edit staff profiles, assigned locations and non-owner roles.',
    'edit',
    ['staff.read'],
    'Modifies employee role assignments and warehouse/store access.',
  ),
  'staff.suspend': def(
    'staff.suspend',
    'administration',
    'Suspend, reactivate & archive staff',
    'Suspend or archive employee accounts.',
    'special',
    ['staff.read', 'staff.update'],
    'Immediately suspends or restores employee administrative access.',
  ),
  'roles.read': def(
    'roles.read',
    'administration',
    'View roles & permissions',
    'Inspect role templates, custom roles and permission matrices.',
    'view',
  ),
  'roles.manage': def(
    'roles.manage',
    'administration',
    'Create & edit roles',
    'Create custom roles and edit configurable role permissions.',
    'special',
    ['roles.read'],
    'Changes permission grants across all staff assigned to a role.',
  ),
  'audit_logs.read': def(
    'audit_logs.read',
    'administration',
    'View administrative activity logs',
    'Inspect recorded administrative audit events and diffs.',
    'view',
  ),

  // System (7)
  'settings.read': def(
    'settings.read',
    'system',
    'View store settings',
    'View general, business, localization, tax, order and checkout settings.',
    'view',
  ),
  'settings.manage': def(
    'settings.manage',
    'system',
    'Manage store & commerce settings',
    'Update store, tax, order, checkout, feature and notification settings.',
    'edit',
    ['settings.read'],
    'Alters core store configuration, tax rules and checkout policies.',
  ),
  'security.manage': def(
    'security.manage',
    'system',
    'Manage security policies',
    'Configure session timeouts, MFA policies and login protection rules.',
    'special',
    ['settings.read'],
    'Modifies administrative security and session policies.',
  ),
  'integrations.manage': def(
    'integrations.manage',
    'system',
    'Manage integrations',
    'Configure payment, analytics, storage and messaging integration metadata.',
    'special',
    ['settings.read'],
    'Controls external provider endpoints, environments and webhooks.',
  ),
  'maintenance.manage': def(
    'maintenance.manage',
    'system',
    'Manage store availability & maintenance',
    'Toggle browsing-only, checkout-disabled or maintenance mode.',
    'special',
    ['settings.read'],
    'Can pause live storefront checkout or place the store into maintenance mode.',
  ),
  'data.export': def(
    'data.export',
    'system',
    'Export bulk operational datasets',
    'Download bulk datasets and sanitized store configuration.',
    'special',
    ['settings.read'],
    'Exports bulk business records from the Data Management workspace.',
  ),
  'data.delete': def(
    'data.delete',
    'system',
    'Manage data retention policies',
    'Configure archive and log retention schedules.',
    'delete',
    ['settings.read'],
    'Governs retention windows for administrative logs and expired invitations.',
  ),
};

export type RoleType = 'system-owner' | 'default-template' | 'custom';

export type RoleRecord = {
  id: string;
  name: string;
  slug: string;
  description: string;
  type: RoleType;
  protected: boolean;
  archived: boolean;
  locationScope: LocationAccessMode;
  permissions: GranularPermission[];
  updatedAt: string;
};

export function isValidPermissionId(value: string): value is GranularPermission {
  return Object.hasOwn(PERMISSION_REGISTRY, value);
}

export function normalizePermissionsWithDependencies(
  raw: readonly GranularPermission[],
): GranularPermission[] {
  const set = new Set<GranularPermission>();
  const visit = (perm: GranularPermission) => {
    if (!PERMISSION_REGISTRY[perm] || set.has(perm)) return;
    set.add(perm);
    for (const dep of PERMISSION_REGISTRY[perm].dependsOn) {
      visit(dep);
    }
  };
  for (const p of raw) visit(p);
  return PERMISSION_IDS.filter(id => set.has(id));
}

export function findMissingPermissionDependencies(
  raw: readonly GranularPermission[],
): { permission: GranularPermission; missing: GranularPermission }[] {
  const held = new Set(raw);
  const issues: { permission: GranularPermission; missing: GranularPermission }[] = [];
  for (const p of raw) {
    const meta = PERMISSION_REGISTRY[p];
    if (!meta) continue;
    for (const dep of meta.dependsOn) {
      if (!held.has(dep)) issues.push({ permission: p, missing: dep });
    }
  }
  return issues;
}

const byModule = (mod: PermissionModuleId): GranularPermission[] =>
  PERMISSION_IDS.filter(id => PERMISSION_REGISTRY[id].module === mod);

export function buildDefaultRoles(nowIso = '2026-11-01T00:00:00.000Z'): RoleRecord[] {
  const mk = (
    id: string,
    name: string,
    description: string,
    type: RoleType,
    isProtected: boolean,
    locationScope: LocationAccessMode,
    perms: readonly GranularPermission[],
  ): RoleRecord => ({
    id,
    name,
    slug: id,
    description,
    type,
    protected: isProtected,
    archived: false,
    locationScope,
    permissions: normalizePermissionsWithDependencies(perms),
    updatedAt: nowIso,
  });

  return [
    mk(
      'role-owner',
      'Store Owner',
      'Complete store control across commerce, finance, staff, security and ownership governance.',
      'system-owner',
      true,
      'all',
      PERMISSION_IDS,
    ),
    mk(
      'role-admin',
      'Administrator',
      'Full operational, financial, staff and store configuration access excluding protected owner removal.',
      'default-template',
      true,
      'all',
      PERMISSION_IDS.filter(p => p !== 'data.delete'),
    ),
    mk(
      'role-store-manager',
      'Store Manager',
      'Daily store operations across catalogue, inventory, orders, fulfillment, personalization, support and operational analytics.',
      'default-template',
      false,
      'all',
      [
        ...byModule('catalogue').filter(p => p !== 'products.delete'),
        ...byModule('inventory'),
        ...byModule('orders'),
        ...byModule('personalization'),
        ...byModule('fulfillment'),
        'customers.read',
        'customers.create',
        'customers.update',
        'customers.manage_segments',
        ...byModule('support'),
        'payments.read',
        'payments.record_manual',
        'refunds.read',
        'refunds.request',
        'discounts.read',
        'subscribers.read',
        'cms.read',
        'analytics.read',
        'reports.create',
        'reports.export',
        'staff.read',
        'settings.read',
      ],
    ),
    mk(
      'role-catalogue-manager',
      'Catalogue Manager',
      'Manages products, collections, clubs, national teams, leagues, brands, pricing and product photography.',
      'default-template',
      false,
      'all',
      [...byModule('catalogue'), 'inventory.read', 'media.upload', 'cms.read'],
    ),
    mk(
      'role-inventory-manager',
      'Inventory Manager',
      'Controls stock balances, receipts, adjustments, physical stock counts and location transfers.',
      'default-template',
      false,
      'selected',
      ['products.read', ...byModule('inventory'), 'fulfillment.read', 'analytics.read'],
    ),
    mk(
      'role-sales-rep',
      'Sales Representative',
      'Creates walk-in / WhatsApp manual orders, assists customers and records manual store payments.',
      'default-template',
      false,
      'selected',
      [
        'products.read',
        'inventory.read',
        'orders.read',
        'orders.create',
        'orders.update',
        'orders.apply_discount',
        'customers.read',
        'customers.create',
        'customers.update',
        'payments.read',
        'payments.record_manual',
        'discounts.read',
        'support.read',
        'support.create',
        'support.respond',
      ],
    ),
    mk(
      'role-personalization-operator',
      'Personalization Operator',
      'Processes custom & player jersey printing jobs and executes quality-control checks.',
      'default-template',
      false,
      'selected',
      [
        'orders.read',
        'personalization.read',
        'personalization.process',
        'personalization.quality_control',
      ],
    ),
    mk(
      'role-fulfillment-officer',
      'Fulfillment Officer',
      'Prepares, packs and dispatches paid jersey orders and manages courier tracking & exceptions.',
      'default-template',
      false,
      'selected',
      [
        'orders.read',
        'orders.manage_status',
        'inventory.read',
        'personalization.read',
        ...byModule('fulfillment'),
      ],
    ),
    mk(
      'role-finance-officer',
      'Finance Officer',
      'Manages payments, gateway statement reconciliation, refunds and financial/profit reporting.',
      'default-template',
      false,
      'all',
      [
        'orders.read',
        'orders.export',
        'products.read',
        'products.view_cost',
        'inventory.read',
        'inventory.view_cost',
        'inventory.export',
        ...byModule('payments'),
        ...byModule('refunds'),
        'analytics.read',
        'analytics.view_financials',
        'analytics.view_profit',
        'reports.create',
        'reports.export',
        'settings.read',
      ],
    ),
    mk(
      'role-marketing-manager',
      'Marketing Manager',
      'Manages discounts, matchday campaigns, flash sales, newsletter subscribers and Storefront CMS.',
      'default-template',
      false,
      'all',
      [
        'products.read',
        'collections.manage',
        'customers.read',
        'customers.manage_segments',
        ...byModule('marketing'),
        ...byModule('cms'),
        'analytics.read',
        'reports.export',
      ],
    ),
    mk(
      'role-customer-support',
      'Customer Support',
      'Handles customer inquiries, support tickets, order tracking assistance and refund requests.',
      'default-template',
      false,
      'all',
      [
        'orders.read',
        'orders.update',
        'customers.read',
        'customers.update',
        'customers.manage_consent',
        ...byModule('support'),
        'fulfillment.read',
        'refunds.read',
        'refunds.request',
      ],
    ),
    mk(
      'role-analyst',
      'Analyst',
      'Read-only access to operational analytics and standard business reports without financial/PII exports.',
      'default-template',
      false,
      'all',
      ['products.read', 'inventory.read', 'analytics.read', 'reports.create'],
    ),
  ];
}

export const LEGACY_PERMISSION_MAP: Readonly<Record<string, readonly GranularPermission[]>> = {
  'dashboard:read': [],
  'catalogue:read': ['products.read'],
  'catalogue:write': [
    'products.create',
    'products.update',
    'collections.manage',
    'teams.manage',
    'leagues.manage',
    'brands.manage',
  ],
  'inventory:read': ['inventory.read'],
  'inventory:write': [
    'inventory.adjust',
    'inventory.receive',
    'inventory.transfer',
    'inventory.count',
  ],
  'orders:read': ['orders.read'],
  'orders:write': [
    'orders.create',
    'orders.update',
    'orders.manage_status',
    'personalization.process',
    'fulfillment.prepare',
  ],
  'customers:read': ['customers.read', 'support.read'],
  'customers:write': [
    'customers.create',
    'customers.update',
    'support.create',
    'support.respond',
    'customers.manage_segments',
  ],
  'customers:analytics': ['analytics.view_customer_data', 'customers.export'],
  'payments:read': ['payments.read', 'refunds.read'],
  'payments:write': [
    'payments.record_manual',
    'payments.reconcile',
    'refunds.request',
    'refunds.approve',
    'refunds.process',
  ],
  'delivery:read': ['fulfillment.read'],
  'delivery:write': [
    'fulfillment.prepare',
    'fulfillment.dispatch',
    'fulfillment.update_tracking',
    'fulfillment.manage_exceptions',
  ],
  'marketing:read': ['discounts.read', 'subscribers.read'],
  'marketing:write': [
    'discounts.create',
    'discounts.update',
    'discounts.publish',
    'campaigns.manage',
  ],
  'subscribers:export': ['subscribers.export'],
  'cms:read': ['cms.read'],
  'cms:write': ['cms.edit'],
  'cms:publish': ['cms.publish', 'cms.restore_revision'],
  'media:write': ['media.upload', 'media.delete'],
  'seo:write': ['cms.edit'],
  'analytics:read': ['analytics.read'],
  'finance:read': ['analytics.view_financials', 'analytics.view_profit', 'payments.reconcile'],
  'reports:read': ['analytics.read'],
  'reports:write': ['reports.create', 'reports.export'],
};

export const ROUTE_REQUIRED_PERMISSIONS: readonly {
  prefix: string;
  anyOf: readonly GranularPermission[];
}[] = [
  { prefix: '/admin/orders', anyOf: ['orders.read'] },
  { prefix: '/admin/fulfillment', anyOf: ['fulfillment.read', 'orders.read'] },
  { prefix: '/admin/products', anyOf: ['products.read'] },
  { prefix: '/admin/collections', anyOf: ['products.read', 'collections.manage'] },
  { prefix: '/admin/teams', anyOf: ['products.read', 'teams.manage'] },
  { prefix: '/admin/leagues', anyOf: ['products.read', 'leagues.manage'] },
  { prefix: '/admin/brands', anyOf: ['products.read', 'brands.manage'] },
  { prefix: '/admin/inventory', anyOf: ['inventory.read'] },
  { prefix: '/admin/customers', anyOf: ['customers.read'] },
  { prefix: '/admin/support', anyOf: ['support.read'] },
  { prefix: '/admin/personalization', anyOf: ['personalization.read'] },
  { prefix: '/admin/delivery', anyOf: ['fulfillment.read'] },
  { prefix: '/admin/payments/refunds', anyOf: ['refunds.read', 'payments.read'] },
  { prefix: '/admin/payments', anyOf: ['payments.read'] },
  { prefix: '/admin/discounts', anyOf: ['discounts.read'] },
  { prefix: '/admin/marketing/subscribers', anyOf: ['subscribers.read', 'discounts.read'] },
  { prefix: '/admin/marketing', anyOf: ['discounts.read', 'campaigns.manage'] },
  { prefix: '/admin/storefront/media', anyOf: ['cms.read', 'media.upload'] },
  { prefix: '/admin/storefront', anyOf: ['cms.read'] },
  {
    prefix: '/admin/analytics/finance',
    anyOf: ['analytics.view_financials', 'analytics.view_profit'],
  },
  { prefix: '/admin/analytics/customers', anyOf: ['analytics.view_customer_data'] },
  { prefix: '/admin/analytics/payments', anyOf: ['analytics.view_financials', 'payments.read'] },
  { prefix: '/admin/analytics', anyOf: ['analytics.read'] },
  { prefix: '/admin/reports/custom', anyOf: ['reports.create'] },
  { prefix: '/admin/reports', anyOf: ['analytics.read'] },
  { prefix: '/admin/settings/staff', anyOf: ['staff.read'] },
  { prefix: '/admin/settings/roles', anyOf: ['roles.read'] },
  { prefix: '/admin/settings/permissions', anyOf: ['roles.read'] },
  { prefix: '/admin/settings/activity', anyOf: ['audit_logs.read'] },
  { prefix: '/admin/settings/security', anyOf: ['security.manage', 'settings.read'] },
  { prefix: '/admin/settings/integrations', anyOf: ['integrations.manage', 'settings.read'] },
  { prefix: '/admin/settings/maintenance', anyOf: ['maintenance.manage', 'settings.read'] },
  { prefix: '/admin/settings/data', anyOf: ['data.export', 'data.delete', 'settings.read'] },
  {
    prefix: '/admin/settings',
    anyOf: ['settings.read', 'staff.read', 'roles.read', 'audit_logs.read'],
  },
  { prefix: '/admin/profile', anyOf: [] },
];

export function canAccessRoute(
  path: string,
  heldPermissions: ReadonlySet<GranularPermission>,
): boolean {
  if (path === '/admin' || path.startsWith('/admin/profile')) return true;
  let matched: { prefix: string; anyOf: readonly GranularPermission[] } | undefined;
  for (const rule of ROUTE_REQUIRED_PERMISSIONS) {
    if (path === rule.prefix || path.startsWith(`${rule.prefix}/`)) {
      if (!matched || rule.prefix.length > matched.prefix.length) {
        matched = rule;
      }
    }
  }
  if (!matched) return true;
  if (matched.anyOf.length === 0) return true;
  return matched.anyOf.some(p => heldPermissions.has(p));
}

/**
 * Evaluates explicit permission requirements with fail-closed semantics:
 * - An empty `allOf` / `anyOf` constraint passed to a guarded endpoint denies access
 *   unless `allowAnyAuthenticatedStaff: true` is explicitly specified.
 */
export function satisfiesPermissionPolicy(
  heldPermissions: ReadonlySet<GranularPermission>,
  requirement: {
    allOf?: readonly GranularPermission[];
    anyOf?: readonly GranularPermission[];
    allowAnyAuthenticatedStaff?: boolean;
  },
): boolean {
  if (requirement.allowAnyAuthenticatedStaff) {
    return true;
  }
  const hasAllOf = Boolean(requirement.allOf && requirement.allOf.length > 0);
  const hasAnyOf = Boolean(requirement.anyOf && requirement.anyOf.length > 0);
  if (!hasAllOf && !hasAnyOf) {
    // Default-deny when an endpoint accidentally passes empty permission arrays
    return false;
  }
  if (hasAllOf && !requirement.allOf!.every(perm => heldPermissions.has(perm))) {
    return false;
  }
  if (hasAnyOf && !requirement.anyOf!.some(perm => heldPermissions.has(perm))) {
    return false;
  }
  return true;
}

/**
 * Evaluates location-scoped authorization:
 * - 'all' grants global location access.
 * - 'selected' grants access ONLY to explicitly listed non-empty location codes/IDs.
 * - 'none' (or missing/empty assignments under 'selected') denies location access.
 */
export function evaluateLocationScopeAccess(
  scope: {
    mode: ExtendedLocationScopeMode;
    assignedLocationIds: readonly string[];
  },
  requestedLocationId: string,
): boolean {
  const cleanRequested = requestedLocationId.trim();
  if (!cleanRequested) return false;
  if (scope.mode === 'all') return true;
  if (scope.mode === 'none') return false;
  if (scope.assignedLocationIds.length === 0) return false;
  return scope.assignedLocationIds.includes(cleanRequested);
}

/**
 * Prevents horizontal and vertical privilege escalation when assigning or editing roles:
 * - Only Store Owners (`isOwner === true`) may assign or modify `system-owner` or `protected` roles.
 * - No staff member may grant a role containing permissions they do not themselves hold.
 */
export function evaluateRoleDelegation(
  actor: {
    isOwner: boolean;
    permissions: ReadonlySet<GranularPermission>;
  },
  targetRole: {
    type: RoleType;
    protected: boolean;
    permissions: readonly GranularPermission[];
  },
): { allowed: true } | { allowed: false; reason: string } {
  if (targetRole.type === 'system-owner' && !actor.isOwner) {
    return {
      allowed: false,
      reason: 'Only an active Store Owner can assign or modify Store Owner privileges.',
    };
  }
  if (targetRole.protected && !actor.isOwner) {
    return {
      allowed: false,
      reason: 'Only an active Store Owner can assign or modify protected administrative roles.',
    };
  }
  if (!actor.isOwner) {
    const escalated = targetRole.permissions.filter(perm => !actor.permissions.has(perm));
    if (escalated.length > 0) {
      return {
        allowed: false,
        reason: `Cannot delegate permissions not held by your account (${escalated.slice(0, 3).join(', ')}).`,
      };
    }
  }
  return { allowed: true };
}

/**
 * Evaluates whether an administrative actor can modify, suspend, revoke sessions, or reset MFA
 * on a target staff member.
 */
export function evaluateStaffHierarchyGuard(
  actor: { id: string; isOwner: boolean },
  target: { id: string; isOwner: boolean },
  action: 'update-roles' | 'suspend' | 'disable' | 'reset-mfa' | 'revoke-sessions',
): { allowed: true } | { allowed: false; reason: string } {
  if (actor.id === target.id && action !== 'revoke-sessions') {
    return {
      allowed: false,
      reason: `Staff members cannot perform "${action}" on their own account.`,
    };
  }
  if (target.isOwner && !actor.isOwner) {
    return {
      allowed: false,
      reason: 'Only an active Store Owner may modify, suspend, or reset MFA for a Store Owner.',
    };
  }
  return { allowed: true };
}
