/**
 * Family and Couple groups on the web: everyone joins with their own Waves
 * account and a phone number verified by a code (migration
 * 20270408090000_family_verified_members). Nobody is added by name alone, so
 * these screens invite a phone number instead.
 *
 * English first (the standing rule for this phase): Tamil, Hindi and Arabic
 * carry the English as a placeholder until the translation pass. Owed:
 * every key in this file.
 */

export interface GroupsFamilyStrings {
  /** The one-line reason a number is needed. */
  whyNumber: string;
  addTitle: string;
  addCoupleTitle: string;
  phoneLabel: string;
  /** Under the field: how a number without a country code is read. */
  phoneHint: string;
  sendInvite: string;
  sending: string;
  /** {phone} */
  invitedOnWaves: string;
  /** {phone} */
  invitedShare: string;
  /** {phone} */
  alreadyInvited: string;
  alreadyMember: string;
  self: string;
  coupleFull: string;
  tooManyPending: string;
  notFamily: string;
  needsCountryCode: string;
  inviteFailed: string;
  /** The group link, ready to copy and send. */
  linkLabel: string;
  copyLink: string;
  copied: string;
  /** {group} {link} {phone} */
  shareMessage: string;
  copyMessage: string;
  pendingTitle: string;
  cancelInvite: string;
  /** {phone} */
  cancelInviteA11y: string;
  coupleNoRoom: string;
  refusalNeedsAccount: string;
  refusalNeedsPhone: string;
  /** The person making or joining a family needs a verified number first. */
  needsPhoneTitle: string;
  needsPhoneBody: string;
  /** New group: the people step. */
  peopleTitle: string;
  peopleCoupleTitle: string;
  peopleHint: string;
  addNumber: string;
  /** {phone} */
  removeNumber: string;
  coupleOneOnly: string;
  /** {n} */
  invitesSent: string;
  invitesLater: string;
  /** Joining by link. */
  joinNeedsPhoneTitle: string;
  joinNeedsPhoneBody: string;
  /** Group settings: changing the type to Family or Couple. {names} */
  typeBlockedPlaceholders: string;
  typeBlockedUnverified: string;
}

export const groupsFamilyEn: GroupsFamilyStrings = {
  whyNumber: 'Family members join with their own Waves account, so everyone sees the same money.',
  addTitle: 'Invite a family member',
  addCoupleTitle: 'Invite your partner',
  phoneLabel: 'Their phone number',
  phoneHint: 'Include the country code, like +91, if they live in another country.',
  sendInvite: 'Invite by phone number',
  sending: 'Sending…',
  invitedOnWaves: '{phone} is on Waves. They will see your invite in the app and can join.',
  invitedShare:
    'Invite saved for {phone}. Send them the group link so they can sign up with that number and join.',
  alreadyInvited: '{phone} is already invited.',
  alreadyMember: 'That number is already in this group.',
  self: 'That is your own number.',
  coupleFull: 'A couple is two people, and this one is full.',
  tooManyPending: 'Too many invites are waiting. Cancel some first.',
  notFamily: 'Only family and couple groups invite by phone number.',
  needsCountryCode: 'Add the country code to the number, like +91.',
  inviteFailed: 'Could not send the invite. Check your connection and try again.',
  linkLabel: 'Group link',
  copyLink: 'Copy link',
  copied: 'Copied',
  shareMessage:
    'Join {group} on Waves: {link}\nSign up with your phone number ({phone}) and you can join.',
  copyMessage: 'Copy message',
  pendingTitle: 'Invited, waiting to join',
  cancelInvite: 'Cancel',
  cancelInviteA11y: 'Cancel the invite to {phone}',
  coupleNoRoom: 'A couple is two people. Cancel the waiting invite to ask somebody else.',
  refusalNeedsAccount:
    'Family and couple groups only have people with their own Waves account. Invite them by phone number instead.',
  refusalNeedsPhone:
    'Family members need a Waves account with a verified phone number. Add and verify yours in the Waves app, then try again.',
  needsPhoneTitle: 'Verify your phone number first',
  needsPhoneBody:
    'Family and couple groups are for people with their own Waves account and a verified phone number. Add your number in the Waves app (Settings, Your account), then come back.',
  peopleTitle: 'Who is in your family?',
  peopleCoupleTitle: 'Who is your partner?',
  peopleHint:
    'Add their phone numbers. Each gets an invite and joins with their own Waves account.',
  addNumber: 'Add',
  removeNumber: 'Remove {phone}',
  coupleOneOnly: 'A couple is you and one other person.',
  invitesSent: 'Invites sent: {n}.',
  invitesLater:
    'The group is made, but some invites did not go. Send them from the group’s People page.',
  joinNeedsPhoneTitle: 'This group needs a verified phone number',
  joinNeedsPhoneBody:
    'Family and couple groups are for people with their own Waves account and a verified phone number. Add your number in the Waves app (Settings, Your account), then open this link again.',
  typeBlockedPlaceholders:
    'This group cannot become a family or couple while it has people added by name: {names}. Remove them, or ask them to join with their own account, first.',
  typeBlockedUnverified:
    'Everyone in a family or couple group needs a verified phone number, and somebody here has not added one yet. Ask each member to verify their number in the Waves app, then try again.',
};

// Placeholders until the translation pass (English-first phase).
export const groupsFamilyTa: GroupsFamilyStrings = groupsFamilyEn;
export const groupsFamilyHi: GroupsFamilyStrings = groupsFamilyEn;
export const groupsFamilyAr: GroupsFamilyStrings = groupsFamilyEn;

/** For `friendlyError`, which has no hook to read the strings through. */
export const groupsFamilyByLanguage: Record<string, GroupsFamilyStrings> = {
  en: groupsFamilyEn,
  ta: groupsFamilyTa,
  hi: groupsFamilyHi,
  ar: groupsFamilyAr,
};
