import {
  BarChart3, Boxes, CircleHelp, CreditCard, FileChartColumn, Image, Layers3, LayoutDashboard, ListChecks, Megaphone, Paintbrush,
  Percent, Settings, ShieldCheck, Shirt, ShoppingBag, Tag, Trophy, Truck, Users, Volleyball, type LucideIcon,
} from 'lucide-react';

type NavItem = { label: string; icon: LucideIcon; href?: string };
type NavGroup = { label: string; items: readonly NavItem[] };

export const navigation: readonly NavGroup[] = [
  { label: 'Workspace', items: [
    { label: 'Overview', icon: LayoutDashboard, href: '/admin' },
    { label: 'Orders', icon: ShoppingBag, href: '/admin/orders' }, { label: 'Products', icon: Shirt, href: '/admin/products' },
    { label: 'Inventory', icon: Boxes, href: '/admin/inventory' }, { label: 'Customers', icon: Users, href: '/admin/customers' },
  ] },
  { label: 'Catalogue', items: [
    { label: 'Collections', icon: Layers3, href: '/admin/collections' }, { label: 'Clubs & teams', icon: Volleyball, href: '/admin/teams' },
    { label: 'Leagues', icon: Trophy, href: '/admin/leagues' }, { label: 'Brands', icon: Tag, href: '/admin/brands' },
  ] },
  { label: 'Commerce', items: [
    { label: 'Personalization', icon: Paintbrush, href: '/admin/personalization' }, { label: 'Delivery', icon: Truck, href: '/admin/delivery' }, { label: 'Payments', icon: CreditCard, href: '/admin/payments' },
  ] },
  { label: 'Growth', items: [
    { label: 'Discounts', icon: Percent, href: '/admin/discounts' },
    { label: 'Campaigns', icon: Megaphone, href: '/admin/marketing' },
    { label: 'Storefront content', icon: Layers3, href: '/admin/storefront' },
    { label: 'Media library', icon: Image, href: '/admin/storefront/media' },
  ] },
  { label: 'Insights', items: [
    { label: 'Analytics', icon: BarChart3, href: '/admin/analytics' },
    { label: 'Reports', icon: FileChartColumn, href: '/admin/reports' },
  ] },
  { label: 'Administration', items: [
    { label: 'Customer support', icon: CircleHelp, href: '/admin/support' },
    { label: 'Staff & permissions', icon: ShieldCheck, href: '/admin/settings/staff' },
    { label: 'Activity logs', icon: ListChecks, href: '/admin/settings/activity' },
    { label: 'Settings', icon: Settings, href: '/admin/settings' },
  ] },
];
