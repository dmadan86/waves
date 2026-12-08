export type BarTab = 'home' | 'team' | 'payments' | 'vendors' | 'more';

// Mirrors BAR_SCREEN in apps/mobile/src/lib/companyTab.ts: Pending sits on Home, clients and
// the rest of the sales screens live under More (the web bar has no Clients tab).
const TAB_OF: Readonly<Record<string, BarTab>> = {
  '': 'home',
  pending: 'home',
  team: 'team',
  statement: 'team',
  payments: 'payments',
  wages: 'payments',
  vendors: 'vendors',
  more: 'more',
  budgets: 'more',
  clients: 'more',
  inquiries: 'more',
  followups: 'more',
  tickets: 'more',
  bills: 'more',
  details: 'more',
  import: 'more',
  export: 'more',
  files: 'more',
  storage: 'more',
  settings: 'more',
  calendar: 'more',
  activity: 'more',
  upcoming: 'more',
};

/** Which bar tab a business page belongs to, by its first path segment; null for entry forms. */
export function barTabFor(pathname: string, base: string): BarTab | null {
  if (pathname !== base && !pathname.startsWith(`${base}/`)) return null;
  const first = pathname.slice(base.length).split('/')[1] ?? '';
  return TAB_OF[first] ?? null;
}
