/** Strings for web parity batch 4: group setup, settle and person depth. */

export interface GroupsDepthStrings {
  partialSave: string;
  retry: string;
  continueAnyway: string;
  descriptionLabel: string;
  tagLabel: string;
  colorLabel: string;
  colorDefault: string;
  emojiOwn: string;
  datesLabel: string;
  startLabel: string;
  endLabel: string;
  datesIncomplete: string;
  datesOrder: string;
  budgetLabel: string;
  budgetBody: string;
  templateLabel: string;
  templateNone: string;
  templateWeddingIn: string;
  templateWeddingWest: string;
  templateBirthday: string;
  templateOther: string;
  modeLabel: string;
  modeSplit: string;
  modeSplitBody: string;
  modePool: string;
  modePoolBody: string;
  photoLabel: string;
  photoUpload: string;
  photoRemove: string;
  photoPro: string;
  photoNeedsCloud: string;
  photoBusy: string;
  photoTooBig: string;
  muteLabel: string;
  muteBody: string;
  convertLabel: string;
  convertBody: string;
  convertRefused: string;
  cloneTitle: string;
  cloneLabel: string;
  cloneNone: string;
  cloneBody: string;
  addFromGroup: string;
  addFromGroupPick: string;
  addFromGroupDone: string;
  addFromGroupNone: string;
  historyHead: string;
  historyEmpty: string;
  historyLine: string;
  seeAll: string;
  showLess: string;
  statusConfirmed: string;
  statusWaiting: string;
  statusAuto: string;
  statusDisputed: string;
  confirmAll: string;
  confirmingAll: string;
  confirmAllAsk: string;
  simplifyOff: string;
  othersHead: string;
  othersBody: string;
  othersPays: string;
  recordFor: string;
  familySettles: string;
  proofAdd: string;
  proofView: string;
  proofRemove: string;
  proofBusy: string;
  proofFull: string;
  proofNeedsCloud: string;
  proofCount: string;
  personSettleIn: string;
  personAddExpense: string;
  personMerge: string;
  personTotal: string;
}

export const groupsDepthEn: GroupsDepthStrings = {
  partialSave:
    'The group was created, but some details or people did not save. Retry, or continue and add them in the group.',
  retry: 'Retry',
  continueAnyway: 'Continue to the group',
  descriptionLabel: 'What is this group for? (optional)',
  tagLabel: 'Short tag (optional)',
  colorLabel: 'Icon colour',
  colorDefault: 'Default',
  emojiOwn: 'Or type your own',
  datesLabel: 'Trip dates (optional)',
  startLabel: 'Starts',
  endLabel: 'Ends',
  datesIncomplete: 'Pick both a start and an end date, or leave both empty.',
  datesOrder: 'The end date is before the start date.',
  budgetLabel: 'Starting budget (optional)',
  budgetBody: 'The whole trip’s cap. Leave empty for none.',
  templateLabel: 'What kind of event?',
  templateNone: 'Not sure yet',
  templateWeddingIn: 'Indian wedding',
  templateWeddingWest: 'Western wedding',
  templateBirthday: 'Birthday',
  templateOther: 'Something else',
  modeLabel: 'How do you want to share?',
  modeSplit: 'Split it',
  modeSplitBody: 'Track who paid and who owes.',
  modePool: 'Share it',
  modePoolBody: 'One shared pot. Nobody owes anybody.',
  photoLabel: 'Cover photo',
  photoUpload: 'Choose a photo',
  photoRemove: 'Remove photo',
  photoPro: 'Group photos are a Pro feature. The emoji stays free.',
  photoNeedsCloud: 'Photos are not available in this browser yet.',
  photoBusy: 'Uploading…',
  photoTooBig: 'That photo is too large (10 MB at most).',
  muteLabel: 'Mute notifications for this group',
  muteBody: 'Only for you. Nobody else sees it.',
  convertLabel: 'Settle in the group currency',
  convertBody: 'Bills in other currencies count at their saved rate.',
  convertRefused: 'Add a rate to every foreign bill first, then turn this on.',
  cloneTitle: 'Start from an existing group',
  cloneLabel: 'Copy from',
  cloneNone: 'Start fresh',
  cloneBody:
    'Copies the name, icon, type, currency and the people. Bills and balances stay behind.',
  addFromGroup: 'Add people from another group',
  addFromGroupPick: 'Pick a group',
  addFromGroupDone: 'Added {n}.',
  addFromGroupNone: 'Everyone there is already here.',
  historyHead: 'Payment history',
  historyEmpty: 'No payments yet.',
  historyLine: '{from} paid {to}',
  seeAll: 'Show all',
  showLess: 'Show less',
  statusConfirmed: 'Confirmed',
  statusWaiting: 'Waiting',
  statusAuto: 'Confirmed automatically',
  statusDisputed: 'Disputed',
  confirmAll: 'Confirm all ({n})',
  confirmingAll: 'Confirming…',
  confirmAllAsk: 'Confirm all {n} payments as received?',
  simplifyOff: 'Simplify is off for this group, so each debt is shown as it really is.',
  othersHead: 'Between other people',
  othersBody: 'Debts between other people in this group. They settle it between themselves.',
  othersPays: '{from} pays {to}',
  recordFor: 'Record payment',
  familySettles: '{name} settles for your subgroup',
  proofAdd: 'Add proof',
  proofView: 'View proof',
  proofRemove: 'Remove proof',
  proofBusy: 'Uploading…',
  proofFull: 'You have used the free storage. Upgrade to add more.',
  proofNeedsCloud: 'Proof screenshots are not available in this browser yet.',
  proofCount: '{n} proof',
  personSettleIn: 'Settle in this group',
  personAddExpense: 'Add an expense with them',
  personMerge: 'Merge with another person',
  personTotal: 'Net across groups',
};
