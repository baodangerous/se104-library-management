import { NAV_ITEMS, type NavPageId } from '../features/workspace/layout/navConfig';
import type { PortalTabId } from '../types/portal';

export type HashRoute =
  | { area: 'login' }
  | { area: 'portal'; tab: PortalTabId; bookId?: string }
  | { area: 'workspace'; page: NavPageId; circulationMode?: 'borrow' | 'return' };

const PORTAL_TABS: PortalTabId[] = [
  'home',
  'catalog',
  'news',
  'majors',
  'services',
  'about',
];

export function parseHashRoute(hash: string): HashRoute {
  const clean = hash.replace(/^#\/?/, '').trim();
  if (!clean) return { area: 'portal', tab: 'home' };

  if (clean.split('?')[0] === 'login') return { area: 'login' };

  if (clean.startsWith('book/')) {
    const bookId = decodeURIComponent(clean.slice('book/'.length)).trim();
    return { area: 'portal', tab: 'catalog', bookId: bookId || undefined };
  }

  if (clean.startsWith('staff/')) {
    const rawPage = clean.slice('staff/'.length).split('?')[0];
    const mapped = rawPage === 'circ' || rawPage === 'loans' || rawPage === 'returns'
      ? 'circulation'
      : rawPage === 'reader-registrations' ? 'readers'
        : rawPage === 'reader-account' ? 'account-profile' : rawPage;
    const item = NAV_ITEMS.find(({ id }) => id === mapped);
    if (item) return {
      area: 'workspace',
      page: item.id,
      ...(rawPage === 'returns' ? { circulationMode: 'return' as const } : {}),
    };
    return { area: 'workspace', page: 'dashboard' };
  }

  if (PORTAL_TABS.includes(clean as PortalTabId)) {
    return { area: 'portal', tab: clean as PortalTabId };
  }

  return { area: 'portal', tab: 'home' };
}

export function setHashRoute(path: string): void {
  if (typeof window === 'undefined') return;
  const target = path.startsWith('#') ? path : `#/${path.replace(/^\//, '')}`;
  if (window.location.hash !== target) {
    window.location.hash = target;
  }
}


