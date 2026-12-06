/**
 * The words the app shell added (palette, shortcuts, group panel, rail).
 *
 * shortcut: English only for ta/hi/ar (they read the English), kept out of
 * i18n.ts so the four-language interface is not touched while other branches
 * edit it; translate when the strings settle.
 */
import type { Language } from '@/i18n';

const en = {
  search: 'Search',
  searchHint: 'Search or jump to…',
  paletteTitle: 'Search and commands',
  palettePlaceholder: 'Search groups, people, expenses, or type a command',
  paletteEmpty: 'Nothing matches. Try a group, a person or an expense name.',
  paletteLoading: 'Loading your groups…',
  headActions: 'Actions',
  headGroups: 'Groups',
  headPeople: 'People',
  headExpenses: 'Expenses',
  headGoTo: 'Go to',
  inGroup: 'in {group}',
  settleUp: 'Settle up',
  more: 'More',
  moreLabel: 'More for this group',
  collapseRail: 'Collapse sidebar',
  expandRail: 'Expand sidebar',
  recentGroups: 'Recent groups',
  mainNav: 'Main',
  shortcutsTitle: 'Keyboard shortcuts',
  shortcutsHint: 'Shortcuts',
  scAddExpense: 'Add an expense',
  scNewGroup: 'New group',
  scPalette: 'Search and commands',
  scHelp: 'Show this list',
  scGoHome: 'Go to Overview',
  scGoGroups: 'Go to Groups',
  scGoFriends: 'Go to Friends',
  scGoActivity: 'Go to Activity',
  scGoSettings: 'Go to Settings',
  scThen: 'then',
  prefTitle: 'Keyboard shortcuts',
  prefBody: 'Single-key shortcuts like A for a new expense. Ctrl or Cmd+K always works.',
  whoPays: 'Who pays whom',
  allSquare: 'Everyone is square',
  members: 'Members',
  quickStats: 'At a glance',
  totalSpent: 'Total spent',
  expenses: 'Expenses',
  tabPeople: 'People',
  tabSpending: 'Spending',
  emptyGroupsAction: 'Start a group',
  loadingApp: 'Loading your account',
};

export type ShellStrings = typeof en;

export function shellStrings(_language: Language): ShellStrings {
  return en;
}
