export const permissionModules = [
  ['catalogue', 'Catalogue'],
  ['inventory', 'Inventory'],
  ['orders', 'Orders'],
  ['personalization', 'Personalization'],
  ['fulfillment', 'Fulfillment & delivery'],
  ['customers', 'Customers'],
  ['support', 'Customer support'],
  ['payments', 'Payments'],
  ['refunds', 'Refunds'],
  ['marketing', 'Marketing & discounts'],
  ['cms', 'Storefront CMS'],
  ['analytics', 'Analytics & reports'],
  ['administration', 'Staff & roles'],
  ['system', 'System & settings'],
] as const;

export type PermissionModuleId = (typeof permissionModules)[number][0];
export type PermissionActionKind = 'view' | 'create' | 'edit' | 'delete' | 'special';
export type LocationAccessMode = 'all' | 'selected';

export const PERMISSION_IDS = [
  // Catalogue (11)
  'products.read',
  'products.create',
  'products.update',
  'products.archive',
  'products.delete',
  'products.manage_pricing',
  'products.view_cost',
  'collections.manage',
  'teams.manage',
  'leagues.manage',
  'brands.manage',
  // Inventory (8)
  'inventory.read',
  'inventory.adjust',
  'inventory.receive',
  'inventory.transfer',
  'inventory.count',
  'inventory.approve_adjustment',
  'inventory.view_cost',
  'inventory.export',
  // Orders (7)
  'orders.read',
  'orders.create',
  'orders.update',
  'orders.cancel',
  'orders.manage_status',
  'orders.apply_discount',
  'orders.export',
  // Personalization (5)
  'personalization.read',
  'personalization.assign',
  'personalization.process',
  'personalization.quality_control',
  'personalization.manage_settings',
  // Fulfillment (5)
  'fulfillment.read',
  'fulfillment.prepare',
  'fulfillment.dispatch',
  'fulfillment.update_tracking',
  'fulfillment.manage_exceptions',
  // Customers (6)
  'customers.read',
  'customers.create',
  'customers.update',
  'customers.export',
  'customers.manage_segments',
  'customers.manage_consent',
  // Support (5)
  'support.read',
  'support.create',
  'support.respond',
  'support.assign',
  'support.close',
  // Payments (4)
  'payments.read',
  'payments.record_manual',
  'payments.reconcile',
  'payments.export',
  // Refunds (4)
  'refunds.read',
  'refunds.request',
  'refunds.approve',
  'refunds.process',
  // Marketing (7)
  'discounts.read',
  'discounts.create',
  'discounts.update',
  'discounts.publish',
  'campaigns.manage',
  'subscribers.read',
  'subscribers.export',
  // Storefront CMS (6)
  'cms.read',
  'cms.edit',
  'cms.publish',
  'cms.restore_revision',
  'media.upload',
  'media.delete',
  // Analytics (6)
  'analytics.read',
  'analytics.view_financials',
  'analytics.view_profit',
  'analytics.view_customer_data',
  'reports.create',
  'reports.export',
  // Administration (7)
  'staff.read',
  'staff.invite',
  'staff.update',
  'staff.suspend',
  'roles.read',
  'roles.manage',
  'audit_logs.read',
  // System (7)
  'settings.read',
  'settings.manage',
  'security.manage',
  'integrations.manage',
  'maintenance.manage',
  'data.export',
  'data.delete',
] as const;

export type GranularPermission = (typeof PERMISSION_IDS)[number];
