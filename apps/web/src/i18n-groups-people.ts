/** Strings for web parity batch 4: member lifecycle (claims, departed re-split). */

export interface GroupsPeopleStrings {
  claimsTitle: string;
  claimsBody: string;
  approve: string;
  decline: string;
  thisIsMe: string;
  claimAsked: string;
  claimDone: string;
  claimDeclined: string;
  claimHasHistory: string;
  claimTaken: string;
  claimGone: string;
  claimFailed: string;
  leftTitle: string;
  departedTitle: string;
  departedIntro: string;
  modeKeep: string;
  modeShare: string;
  modeProportion: string;
  modeEqual: string;
  modeLabel: string;
  selectAll: string;
  apply: string;
  applying: string;
  nothingToResplit: string;
  applied: string;
  undo: string;
  undone: string;
  shareOfBill: string;
  backToMembers: string;
  notFound: string;
  resplitBlocked: string;
}

export const groupsPeopleEn: GroupsPeopleStrings = {
  claimsTitle: 'Asking to take a place',
  claimsBody: '{who} says they are {name}.',
  approve: 'Approve',
  decline: 'Decline',
  thisIsMe: 'This is me',
  claimAsked: 'Asked an admin to confirm this is you.',
  claimDone: 'Done. This place is now yours.',
  claimDeclined: 'Declined.',
  claimHasHistory: 'Your own place already has bills on it, so it cannot be moved.',
  claimTaken: 'Somebody already took this place.',
  claimGone: 'This place is no longer available.',
  claimFailed: 'Could not send that. Try again.',
  leftTitle: 'Left the group',
  departedTitle: "{name}'s bills",
  departedIntro: '{name} has left. Choose what happens to their share of each bill.',
  modeKeep: 'Leave as is',
  modeShare: 'Share their part equally',
  modeProportion: 'Share their part in proportion',
  modeEqual: 'Split the whole bill equally',
  modeLabel: 'What to do with their share',
  selectAll: 'Select all',
  apply: 'Re-split {count} bills',
  applying: 'Re-splitting…',
  nothingToResplit: 'No bills have a share to move.',
  applied: 'Re-split {count} bills.',
  undo: 'Undo',
  undone: 'Restored {count} bills.',
  shareOfBill: 'Their share: {amount}',
  backToMembers: 'Back to members',
  notFound: 'This person is not in the group.',
  resplitBlocked: 'Only an admin can re-split.',
};
