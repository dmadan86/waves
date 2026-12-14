/**
 * The calm mode's navigation: the dock's place label and the "Everything" menu (which tile goes
 * where). Pure, so a test can prove nothing the old tab bars and Personal ⋮ menu reached is lost.
 * The words live in i18n (`t.calmScreens.every[key]`); routes here are existing screens only.
 */

import type { PlanningSegment } from '@/lib/openPlanning';
import { PERSONAL_MENU } from '@/lib/personalMenu';

export type EverythingKey =
  | 'spending'
  | 'transactions'
  | 'budgets'
  | 'recurring'
  | 'goals'
  | 'loans'
  | 'bills'
  | 'calendar'
  | 'bigBills'
  | 'recap'
  | 'accounts'
  | 'importStatement'
  | 'categories'
  | 'rentals'
  | 'vehicles'
  | 'kids'
  | 'investments'
  | 'groups'
  | 'friends'
  | 'family'
  | 'reminders'
  | 'dates'
  | 'review'
  | 'settleUp'
  | 'newGroup'
  | 'business'
  | 'claims'
  | 'wages'
  | 'ask'
  | 'voice'
  | 'scan'
  | 'privacy'
  | 'credits'
  | 'settings';

export type EverythingTarget =
  | { kind: 'route'; href: string }
  | { kind: 'planning'; segment: PlanningSegment }
  | { kind: 'tab'; href: string }
  | { kind: 'scan' }
  | { kind: 'voice' }
  | { kind: 'ask' };

export interface EverythingTile {
  key: EverythingKey;
  icon: string;
  /** The tile's tint family (a theme tint name). */
  tint: 'sky' | 'mint' | 'peach' | 'lilac' | 'coral';
  target: EverythingTarget;
  /** Which count badge, if any, this tile carries. */
  badge?: 'review' | 'bills' | 'reminders' | 'claims';
}

export type EverythingGroup = 'money' | 'people' | 'work' | 'waves';

const route = (
  key: EverythingKey,
  icon: string,
  tint: EverythingTile['tint'],
  href: string,
  badge?: EverythingTile['badge'],
): EverythingTile => ({ key, icon, tint, target: { kind: 'route', href }, badge });
const planning = (
  key: EverythingKey,
  icon: string,
  tint: EverythingTile['tint'],
  segment: PlanningSegment,
): EverythingTile => ({ key, icon, tint, target: { kind: 'planning', segment } });

export interface EverythingContext {
  /** Family spaces (home groups) the viewer is in. */
  family: readonly { id: string; name: string }[];
  /** Companies the viewer is in; wages opens the first. */
  companies: readonly { id: string; name: string; role: string | null }[];
}

/** The menu's sections in page order, for this viewer. Empty ones are dropped. */
export function buildEverything(
  ctx: EverythingContext,
): readonly { group: EverythingGroup; tiles: EverythingTile[] }[] {
  const family = ctx.family[0];
  const admin = ctx.companies.find((c) => c.role === 'admin' || c.role === 'manager');
  const sections: { group: EverythingGroup; tiles: EverythingTile[] }[] = [
    {
      group: 'money',
      tiles: [
        route('spending', 'card-outline', 'sky', '/personal/spending'),
        route('transactions', 'swap-horizontal-outline', 'sky', '/personal/transactions'),
        planning('budgets', 'pie-chart-outline', 'mint', 'budgets'),
        planning('recurring', 'repeat-outline', 'mint', 'recurring'),
        route('goals', 'flag-outline', 'lilac', '/personal/forecast'),
        planning('loans', 'business-outline', 'peach', 'loans'),
        route('bills', 'receipt-outline', 'coral', '/personal/upcoming', 'bills'),
        route('calendar', 'calendar-outline', 'sky', '/personal/calendar'),
        route('bigBills', 'newspaper-outline', 'coral', '/personal/bigbills'),
        route('recap', 'bar-chart-outline', 'sky', '/personal/recap'),
        route('accounts', 'wallet-outline', 'peach', '/personal/accounts'),
        route('importStatement', 'download-outline', 'mint', '/personal/import'),
        route('categories', 'pricetags-outline', 'lilac', '/settings/categories?space=personal'),
        route('rentals', 'home-outline', 'mint', '/rentals'),
        route('vehicles', 'car-outline', 'coral', '/vehicles'),
        route('kids', 'school-outline', 'lilac', '/kids'),
        route('investments', 'trending-up-outline', 'mint', '/investments'),
      ],
    },
    {
      group: 'people',
      tiles: [
        route('groups', 'people-outline', 'sky', '/groups'),
        {
          key: 'friends',
          icon: 'person-outline',
          tint: 'peach',
          target: { kind: 'tab', href: '/(tabs)/friends' },
        },
        ...(family ? [route('family', 'heart-outline', 'coral', `/group/${family.id}`)] : []),
        ...(family
          ? [
              route(
                'reminders',
                'notifications-outline',
                'peach',
                `/reminders?space=${family.id}`,
                'reminders',
              ),
            ]
          : []),
        route('dates', 'gift-outline', 'coral', '/dates'),
        {
          key: 'review',
          icon: 'file-tray-outline',
          tint: 'lilac',
          target: { kind: 'tab', href: '/captures' },
          badge: 'review',
        },
        route('settleUp', 'checkmark-circle-outline', 'mint', '/settle-up'),
        route('newGroup', 'person-add-outline', 'sky', '/new-group'),
      ],
    },
    {
      group: 'work',
      tiles: [
        route('business', 'briefcase-outline', 'lilac', '/companies'),
        route('claims', 'document-text-outline', 'mint', '/personal/claims', 'claims'),
        ...(admin
          ? [route('wages', 'cash-outline', 'sky', `/group/${admin.id}/company-wages`)]
          : []),
      ],
    },
    {
      group: 'waves',
      tiles: [
        { key: 'ask', icon: 'sparkles', tint: 'sky', target: { kind: 'ask' } },
        { key: 'voice', icon: 'mic-outline', tint: 'sky', target: { kind: 'voice' } },
        { key: 'scan', icon: 'scan-outline', tint: 'coral', target: { kind: 'scan' } },
        route('privacy', 'lock-closed-outline', 'mint', '/settings/backup'),
        route('credits', 'flash-outline', 'peach', '/settings/credits'),
        route('settings', 'settings-outline', 'sky', '/profile'),
      ],
    },
  ];
  return sections.filter((s) => s.tiles.length > 0);
}

/** Personal ⋮ menu keys that now live in Everything under another name (a guard test reads this). */
export const MENU_KEY_TO_TILE: Readonly<
  Record<(typeof PERSONAL_MENU)[number]['key'], EverythingKey>
> = {
  vehicles: 'vehicles',
  kids: 'kids',
  rentals: 'rentals',
  investments: 'investments',
  budgets: 'budgets',
  loans: 'loans',
  calendar: 'calendar',
  bigBills: 'bigBills',
  import: 'importStatement',
  claims: 'claims',
  categories: 'categories',
  dates: 'dates',
  settings: 'settings',
};

/** A tile matches a search when its label (already localized) contains the text. */
export function matchesEverything(label: string, query: string, locale?: string): boolean {
  const q = query.trim().toLocaleLowerCase(locale);
  return q === '' || label.toLocaleLowerCase(locale).includes(q);
}

export type DockPlace =
  | { kind: 'today' }
  | { kind: 'group'; id: string }
  | { kind: 'groups' }
  | { kind: 'personal' }
  | { kind: 'loans' }
  | { kind: 'other' };

/** What the dock's left button names, from the route alone. */
export function dockPlace(segments: readonly string[], id?: string): DockPlace {
  const [root, second] = segments;
  if (root === 'personal' && second === 'loans') return { kind: 'loans' };
  if (root === '(tabs)' && second === 'me') return { kind: 'today' };
  if (root === 'group' && id) return { kind: 'group', id };
  if (
    root === 'groups' ||
    (root === '(tabs)' && (second === 'index' || second === 'friends' || second === undefined))
  )
    return { kind: 'groups' };
  if (['personal', 'rentals', 'vehicles', 'kids', 'investments'].includes(root ?? ''))
    return { kind: 'personal' };
  return { kind: 'other' };
}
