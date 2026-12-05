import type { Role } from '@shoppulse/shared';

export interface NavItem {
  to: string;
  label: string;
  roles: readonly Role[];
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Dashboard', roles: ['admin', 'analyst'] },
  { to: '/orders', label: 'Orders', roles: ['admin', 'analyst'] },
  { to: '/products', label: 'Products', roles: ['admin', 'analyst'] },
  { to: '/customers', label: 'Customers', roles: ['admin'] },
  { to: '/reports', label: 'Reports', roles: ['admin', 'analyst'] },
  { to: '/knowledge', label: 'Knowledge', roles: ['admin', 'analyst'] },
  { to: '/support', label: 'Support', roles: ['admin'] },
];

export function navItemsFor(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}
