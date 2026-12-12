/**
 * The Personal ⋮ menu, as data. GUARD: the 2026-11 redesign (#2039) cut this menu to three rows
 * and the owner could no longer find cars, licence, rentals or investments. Every key below must
 * stay reachable from the ⋮ (test/personalMenu.test.ts). Add rows freely; never drop one.
 */
export type PersonalMenuKey =
  | 'vehicles'
  | 'kids'
  | 'rentals'
  | 'investments'
  | 'budgets'
  | 'loans'
  | 'calendar'
  | 'bigBills'
  | 'import'
  | 'claims'
  | 'categories'
  | 'dates'
  | 'settings';

/** In display order; `section` is the divider group: own, plan, tools, settings. */
export const PERSONAL_MENU: readonly { key: PersonalMenuKey; section: string }[] = [
  { key: 'vehicles', section: 'own' },
  { key: 'kids', section: 'own' },
  { key: 'rentals', section: 'own' },
  { key: 'investments', section: 'own' },
  { key: 'budgets', section: 'plan' },
  { key: 'loans', section: 'plan' },
  { key: 'calendar', section: 'plan' },
  { key: 'bigBills', section: 'plan' },
  // One row for every import (bank statement, another app or a spreadsheet, Money
  // Manager): the chooser at /personal/import keeps each of them one tap away.
  { key: 'import', section: 'tools' },
  { key: 'claims', section: 'tools' },
  { key: 'categories', section: 'tools' },
  { key: 'dates', section: 'tools' },
  { key: 'settings', section: 'settings' },
];
