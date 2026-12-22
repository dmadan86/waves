/** Strings for web parity batch 4 (groupsList): lists, activity, friends, home. */

export interface GroupsListStrings {
  sortLabel: string;
  sortMoney: string;
  sortName: string;
  sortRecent: string;
  settled: string;
  totalOwedToYou: string;
  totalYouOwe: string;
  dateFilter: string;
  groupFilter: string;
  allGroups: string;
  rangeFrom: string;
  rangeTo: string;
  presetAll: string;
  presetToday: string;
  presetMonth: string;
  presetDays7: string;
  presetDays30: string;
  presetRange: string;
  today: string;
  restore: string;
  restoring: string;
  restoreFailed: string;
  noMatches: string;
  remind: string;
  reminded: string;
  invite: string;
  notJoined: string;
  remindFailed: string;
  likelyDuplicates: string;
  keepName: string;
  hideBalance: string;
  showBalance: string;
  hiddenAmount: string;
  needsYou: string;
  collect: string;
  pay: string;
  pendingConfirm: string;
  youOweName: string;
  nameOwesYou: string;
}

export const groupsListEn: GroupsListStrings = {
  sortLabel: 'Sort by',
  sortMoney: 'Most money',
  sortName: 'Name',
  sortRecent: 'Recent',
  settled: 'Settled up',
  totalOwedToYou: 'Owed to you',
  totalYouOwe: 'You owe',
  dateFilter: 'Date',
  groupFilter: 'Group',
  allGroups: 'All groups',
  rangeFrom: 'From',
  rangeTo: 'To',
  presetAll: 'Any time',
  presetToday: 'Today',
  presetMonth: 'This month',
  presetDays7: 'Last 7 days',
  presetDays30: 'Last 30 days',
  presetRange: 'Pick dates',
  today: 'Today',
  restore: 'Restore',
  restoring: 'Restoring…',
  restoreFailed: 'Could not restore that expense. Try again.',
  noMatches: 'Nothing matches these filters.',
  remind: 'Remind',
  reminded: 'Reminded',
  invite: 'Invite',
  notJoined: 'Not on Waves yet',
  remindFailed: 'Could not send the reminder. Try again.',
  likelyDuplicates: 'Select likely duplicates ({count})',
  keepName: 'Keep this name',
  hideBalance: 'Hide balances',
  showBalance: 'Show balances',
  hiddenAmount: 'Hidden',
  needsYou: 'Needs you',
  collect: 'Collect',
  pay: 'Pay',
  pendingConfirm: 'A payment is waiting in {group}',
  youOweName: 'Pay {name}',
  nameOwesYou: 'Collect from {name}',
};
