/**
 * Centralised notification + money copy (TDR §7.1), en / ta / hi / ar / de / id.
 * Tone rule from ADR-010: friendly vasool, never collection-agency.
 * `{placeholders}` are substituted by the caller.
 *
 * Arabic arrived in the app four screens before it arrived here, and the gap
 * was silent: `copyFor('ar')` fell through `?? en` and sent English to somebody
 * whose whole app was in Arabic. A fallback that cannot be seen from the call
 * site is a fallback that ships. The tables are the same ones the app
 * speaks, and `LanguageCode` is what makes adding another a compile error here
 * rather than a surprise on somebody's lock screen.
 */

import { de } from './copy.de';
import { id } from './copy.id';

export enum LanguageCode {
  En = 'en',
  Ta = 'ta',
  Hi = 'hi',
  Ar = 'ar',
  De = 'de',
  Id = 'id',
}

export enum NotificationKind {
  ExpenseAdded = 'expense_added',
  ExpenseEdited = 'expense_edited',
  ExpenseDeleted = 'expense_deleted',
  YouOwe = 'you_owe',
  SettlementInitiated = 'settlement_initiated',
  SettlementConfirmRequest = 'settlement_confirm_request',
  SettlementConfirmed = 'settlement_confirmed',
  /**
   * The two ends ADR-007 calls "deliberate mirror images, one per party": the
   * payer withdrawing a claim while it is still pending, and the payee's answer
   * to a payment they never received. Both exist so that neither party can
   * silently erase the other's record — which needs the other party to be told,
   * or "silently" is exactly what it stays.
   */
  SettlementCancelled = 'settlement_cancelled',
  SettlementDisputed = 'settlement_disputed',
  Nudge = 'nudge',
  GhostClaimed = 'ghost_claimed',
  GroupInviteAccepted = 'group_invite_accepted',
  DigestDaily = 'digest_daily',
  /**
   * The two reminders that run for the length of a trip. Asked at breakfast
   * about yesterday and at the end of the day about today, because a ledger is
   * only as good as the habit of adding to it, and the habit needs prompting
   * while the receipts still exist.
   */
  TripNudgeMorning = 'trip_nudge_morning',
  TripNudgeEvening = 'trip_nudge_evening',
  /**
   * Somebody saying an expense is wrong. Worded as a correction rather than an
   * accusation on purpose (ADR-010): the common case is a genuine mistake, and
   * copy that treats it as a dispute makes a fight out of a typo.
   */
  ExpenseDisputed = 'expense_disputed',
  ExpenseDisputeResolved = 'expense_dispute_resolved',
  /**
   * Somebody saying they are the "Ravi" already listed in a group, and an
   * admin answering (ADR-006). Approving hands over every share and settlement
   * already filed under that name, which is why it is asked rather than taken.
   */
  GhostClaimRequested = 'ghost_claim_requested',
  GhostClaimApproved = 'ghost_claim_approved',
  GhostClaimDeclined = 'ghost_claim_declined',
  /**
   * The other direction (link_placeholder_member): an admin says a placeholder
   * is you. Only you can accept, so it is asked; the admin hears the answer.
   * `MemberLinked` is the merge case — you were already in the group, and the
   * placeholder's history has just been folded onto you.
   */
  MemberLinkRequested = 'member_link_requested',
  MemberLinkAccepted = 'member_link_accepted',
  MemberLinkDeclined = 'member_link_declined',
  MemberLinked = 'member_linked',
  /**
   * Somebody added you to a group by your email or number, and you already
   * have an account (the clone flow's "notify the people who are on Waves").
   * A tap, not a claim request: you are already in.
   */
  GroupAdded = 'group_added',
  /**
   * Somebody wants to add you to a group and you already have an account.
   * Joining is yours to accept: Join / Decline, on the invite screen.
   */
  GroupInvite = 'group_invite',
  /**
   * An admin took you out of a group. Your past expenses stay in its history;
   * a fresh invite is the way back in.
   */
  MemberRemoved = 'member_removed',
  /**
   * A device that has never signed in on this account just did. The one
   * notification here that is a *security* notice rather than ledger news:
   * it is the only way somebody learns their account was opened somewhere they
   * are not, and it is the mail they will look for afterwards. So unlike
   * everything else on this list it ignores the "email me" preference and is
   * never held back because a push landed — see `waves_claim_email_notifications`.
   */
  NewDeviceLogin = 'new_device_login',
  /**
   * Monday morning: what the past week came to. Same template as the daily
   * digest (which has no producer), a different cadence and its own kind so
   * either can be turned on without the other.
   */
  DigestWeekly = 'digest_weekly',
  /**
   * One notification when somebody finishes importing a batch of expenses into a
   * group you are in. Per-expense notices stay off for an import (a spreadsheet
   * of old bills is not news, row by row); this is the single line that says
   * balances in the group just changed. Pushed under the "involves me" switch,
   * and not at all to somebody who muted the group.
   */
  GroupImport = 'group_import',
  /** Rent received, recorded in a couple/home group's rentals. No amount in the wording: those spaces keep lock screens generic. */
  RentRecorded = 'rent_recorded',
  FamilyReminder = 'family_reminder',
  Resplit = 'resplit',
  /** Company mode: leave, claims, payments, tasks, calendar, estimates, complaints, vendors. */
  CompanyLeaveRequested = 'company_leave_requested',
  CompanyLeaveApproved = 'company_leave_approved',
  CompanyLeaveRejected = 'company_leave_rejected',
  CompanyClaimSubmitted = 'company_claim_submitted',
  CompanyClaimApproved = 'company_claim_approved',
  CompanyClaimRejected = 'company_claim_rejected',
  CompanyClaimReimbursed = 'company_claim_reimbursed',
  CompanyPayment = 'company_payment',
  CompanyPaymentUndone = 'company_payment_undone',
  CompanyTaskAssigned = 'company_task_assigned',
  CompanyTaskDone = 'company_task_done',
  CompanyTaskBlocked = 'company_task_blocked',
  CompanyEvent = 'company_event',
  CompanyEstimateAccepted = 'company_estimate_accepted',
  CompanyEstimateDeclined = 'company_estimate_declined',
  CompanyBillPaid = 'company_bill_paid',
  CompanyTicketAssigned = 'company_ticket_assigned',
  CompanyTicketResolved = 'company_ticket_resolved',
  CompanyVendorPayment = 'company_vendor_payment',
  CompanyVendorOrder = 'company_vendor_order',
  CompanyVendorBillSubmitted = 'company_vendor_bill_submitted',
  CompanyVendorBillConfirmed = 'company_vendor_bill_confirmed',
  CompanyVendorBillRejected = 'company_vendor_bill_rejected',
  CompanyVendorBillReply = 'company_vendor_bill_reply',
  CompanyVendorBillRemind = 'company_vendor_bill_remind',
  CompanyVendorPaymentReceived = 'company_vendor_payment_received',
  CompanyVendorPaymentVoided = 'company_vendor_payment_voided',
  CompanyVendorPaymentDisputed = 'company_vendor_payment_disputed',
  CompanyVendorOrderAccepted = 'company_vendor_order_accepted',
  CompanyVendorOrderRejected = 'company_vendor_order_rejected',
  CompanyVendorOrderDelivered = 'company_vendor_order_delivered',
  /** Waves Business: staff closed the order of a vendor without a login. */
  CompanyVendorOrderReceived = 'company_vendor_order_received',
  CompanyVendorBillDue = 'company_vendor_bill_due',
  CompanyVendorBillOverdue = 'company_vendor_bill_overdue',
  CompanyVendorBillsSummary = 'company_vendor_bills_summary',
}

/**
 * The wrapping around a notification when it goes out as mail (TDR §7.3).
 *
 * The sentence itself is not here — an email says exactly what the inbox and
 * the push say, from `notifications` above, because they are the same
 * notification arriving by a different door. What an email needs on top is a
 * button, and the two lines at the bottom that a push has no room for and no
 * need of: why this arrived, and how to stop it.
 */
export interface EmailChrome {
  /** Button on a settlement mail — the one thing the recipient can act on. */
  readonly confirmAction: string;
  /** Button on everything else. */
  readonly openAction: string;
  readonly why: string;
  /**
   * The footer reason on a campaign mail, which has no group to name. A
   * promotion reaches somebody because they use Waves, not because of anything
   * that happened in a ledger — saying so is what keeps it honest and out of
   * spam.
   */
  readonly promoReason: string;
  /**
   * The footer reason on a security mail. It names no group and offers no way
   * out, because there is not one: an account cannot opt out of being told it
   * was signed into. Kept separate from `why` so that difference is a string
   * somebody translated, not a missing `{group}` placeholder.
   */
  readonly securityReason: string;
  /** Button on a security mail — straight to the list of signed-in devices. */
  readonly securityAction: string;
  /** The pill above a security mail's headline, so it reads as one at a glance. */
  readonly securityBadge: string;
  /**
   * The lead under a sign-in alert's headline. The "it was me" half comes
   * first because it is the common case; the push body carries the other half.
   */
  readonly securityLead: string;
  /** Labels on the sign-in alert's detail rows. */
  readonly securityDevice: string;
  readonly securitySystem: string;
  readonly securityTime: string;
  /** Under the button: where the devices list lives, for somebody not tapping it. */
  readonly securityManage: string;
  /**
   * The footer reason on a digest, which has no group to name — it is a summary
   * of all of them. Without it `why` interpolates its `{group}` placeholder with
   * the fallback and produces "You are getting this because of Waves on Waves",
   * which is what shipped for one day.
   */
  readonly digestReason: string;
  readonly digestBadge: string;
  /** `{brand}` is the word shown on the yellow highlight. */
  readonly digestHeadline: string;
  readonly digestLead: string;
  readonly digestExpenses: string;
  readonly digestSpent: string;
  readonly unsubscribe: string;
  readonly signature: string;
  /** In place of the button when there is no web address to link to. Waves Business only. */
  readonly openInApp: string;
  /** Where the email switch is in the app, beside the unsubscribe link. Waves Business only. */
  readonly stopInApp: string;
}

export interface CopyStrings {
  readonly money: {
    readonly owedToYou: string;
    readonly youOwe: string;
    readonly settled: string;
    readonly netPositive: string;
    readonly netNegative: string;
  };
  readonly notifications: Readonly<Record<NotificationKind, { title: string; body: string }>>;
  /**
   * What a sentence says when the row left a fact out: an expense saved with
   * no description, or a 1:1 group nobody named. Without these the reader got
   * the template itself — "{description} · ₹100.00 in {group}".
   */
  /** "{amount} of {owed}": a part payment in a notice. */
  readonly partialOf: string;
  readonly notificationFallbacks: { readonly description: string; readonly group: string };
  readonly email: EmailChrome;
}

/** The family reminder push carries no content: title and body are the same fixed line. */
const sameText = (text: string): { title: string; body: string } => ({ title: text, body: text });

const en: CopyStrings = {
  money: {
    owedToYou: 'You are owed {amount}',
    youOwe: 'You owe {amount}',
    settled: 'All settled',
    netPositive: 'You are owed {amount} overall',
    netNegative: 'Your balance is {amount}',
  },
  partialOf: '{amount} of {owed}',
  notificationFallbacks: { description: 'An expense', group: 'your group' },
  notifications: {
    [NotificationKind.ExpenseAdded]: {
      title: '{actor} added an expense',
      body: '{description} · {amount} in {group}',
    },
    [NotificationKind.ExpenseEdited]: {
      title: '{actor} edited an expense',
      body: '{description} in {group}',
    },
    [NotificationKind.ExpenseDeleted]: {
      title: '{actor} removed an expense',
      body: '{description} in {group}',
    },
    [NotificationKind.YouOwe]: { title: 'You owe {amount}', body: '{description} in {group}' },
    [NotificationKind.SettlementInitiated]: {
      title: '{actor} paid you {amount}',
      body: 'Tap to confirm you received it',
    },
    [NotificationKind.SettlementConfirmRequest]: {
      title: '{actor} says they paid you {amountOf}',
      body: 'Confirm so your balance stays right',
    },
    [NotificationKind.SettlementConfirmed]: {
      title: 'Settled with {actor}',
      body: '{amount} in {group}',
    },
    [NotificationKind.SettlementCancelled]: {
      title: '{actor} withdrew a payment',
      body: '{amount} in {group} is owed again',
    },
    [NotificationKind.SettlementDisputed]: {
      title: '{actor} has not received it',
      body: '{amount} in {group} — check with them',
    },
    [NotificationKind.Nudge]: {
      title: 'A gentle nudge from {actor}',
      body: '{amount} pending in {group}',
    },
    [NotificationKind.GhostClaimed]: {
      title: '{actor} joined {group}',
      body: 'Their past expenses are now linked',
    },
    [NotificationKind.GroupInviteAccepted]: { title: '{actor} joined {group}', body: 'Say hello' },
    [NotificationKind.DigestDaily]: {
      title: 'Today in {group}',
      body: '{count} updates · your balance is {amount}',
    },
    [NotificationKind.TripNudgeMorning]: {
      title: 'Anything from yesterday?',
      body: 'Add what you spent on {group} while you still remember it',
    },
    [NotificationKind.TripNudgeEvening]: {
      title: 'Before you forget',
      body: 'What did you pay for today on {group}?',
    },
    [NotificationKind.ExpenseDisputed]: {
      title: '{actor} thinks something is off',
      body: '{description} in {group} — take a look',
    },
    [NotificationKind.ExpenseDisputeResolved]: {
      title: 'Your correction was answered',
      body: '{description} in {group}',
    },
    [NotificationKind.GhostClaimRequested]: {
      title: 'Someone wants to join {group}',
      body: 'They say they are {name}. Nothing changes until you confirm.',
    },
    [NotificationKind.GhostClaimApproved]: {
      title: 'You are in {group}',
      body: 'Everything already filed under {name} is yours',
    },
    [NotificationKind.GhostClaimDeclined]: {
      title: 'Not confirmed',
      body: '{group} did not confirm that place. You can still join as yourself.',
    },
    [NotificationKind.MemberLinkRequested]: {
      title: '{actor} says you are {name} in {group}',
      body: 'Accept to take that place and what is filed under it. Not you? Say so.',
    },
    [NotificationKind.MemberLinkAccepted]: {
      title: '{actor} confirmed they are {name}',
      body: 'Everything filed under that name in {group} is theirs now.',
    },
    [NotificationKind.MemberLinkDeclined]: {
      title: '{actor} says they are not {name}',
      body: '{name} in {group} stays as it is.',
    },
    [NotificationKind.MemberLinked]: {
      title: 'Everything under {name} is yours now',
      body: 'An admin of {group} said that was you.',
    },
    [NotificationKind.GroupAdded]: {
      title: '{actor} added you to {group}',
      body: 'Tap to open the group',
    },
    [NotificationKind.GroupInvite]: {
      title: '{actor} wants to add you to {group}',
      body: 'Tap to join or decline',
    },
    [NotificationKind.MemberRemoved]: {
      title: 'You were removed from {group}',
      body: 'Your past expenses stay in the group history',
    },
    [NotificationKind.NewDeviceLogin]: {
      title: 'New sign-in on {device}',
      body: 'If this was not you, sign that device out and change how you sign in.',
    },
    [NotificationKind.DigestWeekly]: {
      title: 'Your week on Waves',
      body: '{count} expenses · {amount}',
    },
    [NotificationKind.Resplit]: {
      title: '{actor} moved your expense shares',
      body: '{actor} moved your share of {count} expenses in {group} to the other members. Your balance there is now {amount}.',
    },
    [NotificationKind.RentRecorded]: {
      title: '{actor} recorded rent received',
      body: '{group}',
    },
    [NotificationKind.FamilyReminder]: sameText('You have a new reminder'),
    [NotificationKind.GroupImport]: {
      title: '{actor} imported expenses',
      body: '{count} expenses added to {group}',
    },
    [NotificationKind.CompanyLeaveRequested]: {
      title: '{name} asked for leave',
      body: 'Tap to review in {group}',
    },
    [NotificationKind.CompanyLeaveApproved]: {
      title: 'Your leave was approved',
      body: '{group}',
    },
    [NotificationKind.CompanyLeaveRejected]: {
      title: 'Your leave was declined',
      body: '{group}',
    },
    [NotificationKind.CompanyClaimSubmitted]: {
      title: '{name} submitted an expense',
      body: '{amount} · {description}',
    },
    [NotificationKind.CompanyClaimApproved]: {
      title: 'Your expense was approved',
      body: '{amount} · {description}',
    },
    [NotificationKind.CompanyClaimRejected]: {
      title: 'Your expense was declined',
      body: '{amount} · {description}',
    },
    [NotificationKind.CompanyClaimReimbursed]: {
      title: 'You were reimbursed {amount}',
      body: 'Paid back in {group}',
    },
    [NotificationKind.CompanyPayment]: {
      title: 'A payment was recorded for you',
      body: '{amount} · {group}',
    },
    [NotificationKind.CompanyPaymentUndone]: {
      title: 'A payment to you was undone',
      body: '{description}',
    },
    [NotificationKind.CompanyTaskAssigned]: {
      title: 'You were given a task',
      body: '{description}',
    },
    [NotificationKind.CompanyTaskDone]: {
      title: 'A task was finished',
      body: '{description}',
    },
    [NotificationKind.CompanyTaskBlocked]: {
      title: 'A task is blocked',
      body: '{description}',
    },
    [NotificationKind.CompanyEvent]: {
      title: 'Calendar: {description}',
      body: 'You are included · {group}',
    },
    [NotificationKind.CompanyEstimateAccepted]: {
      title: 'Estimate accepted',
      body: '{description} · {amount}',
    },
    [NotificationKind.CompanyEstimateDeclined]: {
      title: 'Estimate declined',
      body: '{description} · {amount}',
    },
    [NotificationKind.CompanyBillPaid]: {
      title: 'A bill was paid in full',
      body: '{description} · {amount}',
    },
    [NotificationKind.CompanyTicketAssigned]: {
      title: 'A complaint was assigned to you',
      body: '{description}',
    },
    [NotificationKind.CompanyTicketResolved]: {
      title: 'Your complaint was resolved',
      body: '{description}',
    },
    [NotificationKind.CompanyVendorPayment]: {
      title: 'A payment was recorded for you',
      body: '{amount} · {group}',
    },
    [NotificationKind.CompanyVendorOrder]: {
      title: 'You have a new order',
      body: '{group}',
    },
    [NotificationKind.CompanyVendorBillSubmitted]: {
      title: '{name} sent a bill',
      body: '{amount} · waiting for you to confirm',
    },
    [NotificationKind.CompanyVendorBillConfirmed]: {
      title: 'Your bill was confirmed',
      body: '{amount} · {group}',
    },
    [NotificationKind.CompanyVendorBillRejected]: {
      title: 'Your bill was declined',
      body: '{amount} · {note}',
    },
    [NotificationKind.CompanyVendorBillReply]: {
      title: '{name} replied about a declined bill',
      body: '{note}',
    },
    [NotificationKind.CompanyVendorBillRemind]: {
      title: '{name} is asking about a bill',
      body: '{amount} · still unpaid',
    },
    [NotificationKind.CompanyVendorPaymentReceived]: {
      title: '{name} received the payment',
      body: '{amount}',
    },
    [NotificationKind.CompanyVendorPaymentVoided]: {
      title: 'A payment to you was cancelled',
      body: '{amount} · {group}',
    },
    [NotificationKind.CompanyVendorPaymentDisputed]: {
      title: '{name} says a payment was not received',
      body: '{amount} · {note}',
    },
    [NotificationKind.CompanyVendorOrderAccepted]: {
      title: '{name} accepted your order',
      body: 'Order #{count}',
    },
    [NotificationKind.CompanyVendorOrderRejected]: {
      title: '{name} declined your order',
      body: 'Order #{count}',
    },
    [NotificationKind.CompanyVendorOrderDelivered]: {
      title: '{name} delivered your order',
      body: 'Order #{count}',
    },
    [NotificationKind.CompanyVendorOrderReceived]: {
      title: '{name} marked your order as received',
      body: 'Order #{count}',
    },
    [NotificationKind.CompanyVendorBillDue]: {
      title: "{name}'s bill is due tomorrow",
      body: '{amount} · {group}',
    },
    [NotificationKind.CompanyVendorBillOverdue]: {
      title: "{name}'s bill is overdue",
      body: '{amount} · {count} day(s) late',
    },
    [NotificationKind.CompanyVendorBillsSummary]: {
      title: '{count} vendor bills need attention',
      body: 'Due soon or overdue in {group}',
    },
  },
  email: {
    confirmAction: 'Confirm you received it',
    openAction: 'Open Waves',
    why: 'You are getting this because of {group} on Waves.',
    promoReason: 'You are getting this because you use Waves.',
    securityReason: 'You are getting this because somebody signed in to your Waves account.',
    securityAction: 'Review your devices',
    securityBadge: 'Account security',
    securityLead:
      'We noticed a new sign-in to your Waves account. If this was you, there is nothing to do. If it was not, sign that device out and change how you sign in.',
    securityDevice: 'Device',
    securitySystem: 'Operating system',
    securityTime: 'Time',
    securityManage:
      'You can see and sign out every device on your account in Waves › Settings › Devices.',
    digestReason: 'You are getting this because you turned on the weekly digest.',
    digestBadge: 'Weekly Digest',
    digestHeadline: 'Your week on {brand}',
    digestLead: "Here's a quick summary of your expenses from the past week.",
    digestExpenses: 'expenses',
    digestSpent: 'total spent',
    unsubscribe: 'Stop emails like this',
    signature: 'Waves',
    openInApp: 'Open the Waves app on your phone to see this.',
    stopInApp:
      'To stop these emails, open Waves › Settings › Notifications and turn off “Email me at all”.',
  },
};

const ta: CopyStrings = {
  money: {
    owedToYou: 'உங்களுக்கு {amount} வர வேண்டும்',
    youOwe: 'நீங்கள் {amount} தர வேண்டும்',
    settled: 'எல்லாம் சரி',
    netPositive: 'மொத்தம் உங்களுக்கு {amount} வர வேண்டும்',
    netNegative: 'உங்கள் பாக்கி {amount}',
  },
  partialOf: '{owed} இல் {amount}',
  notificationFallbacks: { description: 'ஒரு செலவு', group: 'உங்கள் குழு' },
  notifications: {
    [NotificationKind.ExpenseAdded]: {
      title: '{actor} ஒரு செலவைச் சேர்த்தார்',
      body: '{description} · {amount} ({group})',
    },
    [NotificationKind.ExpenseEdited]: {
      title: '{actor} செலவைத் திருத்தினார்',
      body: '{description} ({group})',
    },
    [NotificationKind.ExpenseDeleted]: {
      title: '{actor} செலவை நீக்கினார்',
      body: '{description} ({group})',
    },
    [NotificationKind.YouOwe]: {
      title: 'நீங்கள் {amount} தர வேண்டும்',
      body: '{description} ({group})',
    },
    [NotificationKind.SettlementInitiated]: {
      title: '{actor} உங்களுக்கு {amount} அனுப்பியுள்ளார்',
      body: 'கிடைத்ததா என உறுதிப்படுத்தவும்',
    },
    [NotificationKind.SettlementConfirmRequest]: {
      title: '{actor} {amountOf} கொடுத்ததாகச் சொல்கிறார்',
      body: 'உறுதிப்படுத்தினால் பாக்கி சரியாக இருக்கும்',
    },
    [NotificationKind.SettlementConfirmed]: {
      title: '{actor} உடன் தீர்ந்தது',
      body: '{amount} ({group})',
    },
    [NotificationKind.SettlementCancelled]: {
      title: '{actor} பணப் பதிவை விலக்கிக் கொண்டார்',
      body: '{group} இல் {amount} மீண்டும் பாக்கி',
    },
    [NotificationKind.SettlementDisputed]: {
      title: '{actor} அதைப் பெறவில்லை',
      body: '{group} இல் {amount} — அவரிடம் சரிபாருங்கள்',
    },
    [NotificationKind.Nudge]: {
      title: '{actor} இடமிருந்து ஒரு நினைவூட்டல்',
      body: '{group} இல் {amount} பாக்கி',
    },
    [NotificationKind.GhostClaimed]: {
      title: '{actor} {group} இல் இணைந்தார்',
      body: 'பழைய செலவுகள் இணைக்கப்பட்டன',
    },
    [NotificationKind.GroupInviteAccepted]: {
      title: '{actor} {group} இல் இணைந்தார்',
      body: 'வரவேற்கலாம்',
    },
    [NotificationKind.DigestDaily]: {
      title: 'இன்று {group} இல்',
      body: '{count} புதுப்பிப்புகள் · பாக்கி {amount}',
    },
    [NotificationKind.TripNudgeMorning]: {
      title: 'நேற்று ஏதாவது இருக்கா?',
      body: 'நினைவிருக்கும் போதே {group} செலவுகளைச் சேர்க்கவும்',
    },
    [NotificationKind.TripNudgeEvening]: {
      title: 'மறப்பதற்கு முன்',
      body: 'இன்று {group} இல் என்ன செலவு செய்தீர்கள்?',
    },
    [NotificationKind.ExpenseDisputed]: {
      title: '{actor} ஏதோ தவறு என்கிறார்',
      body: '{description} ({group}) — பார்க்கவும்',
    },
    [NotificationKind.ExpenseDisputeResolved]: {
      title: 'உங்கள் திருத்தத்திற்கு பதில் வந்தது',
      body: '{description} ({group})',
    },
    [NotificationKind.GhostClaimRequested]: {
      title: '{group} இல் சேர ஒருவர் கேட்கிறார்',
      body: 'தாங்கள் {name} என்கிறார். நீங்கள் உறுதி செய்யும் வரை எதுவும் மாறாது.',
    },
    [NotificationKind.GhostClaimApproved]: {
      title: 'நீங்கள் {group} இல் சேர்ந்துவிட்டீர்கள்',
      body: '{name} பெயரில் ஏற்கனவே பதிவானவை அனைத்தும் இப்போது உங்களுடையவை',
    },
    [NotificationKind.GhostClaimDeclined]: {
      title: 'உறுதி செய்யப்படவில்லை',
      body: '{group} அந்த இடத்தை உறுதி செய்யவில்லை. நீங்களாகவே சேரலாம்.',
    },
    [NotificationKind.MemberLinkRequested]: {
      title: '{group} இல் நீங்கள்தான் {name} என்கிறார் {actor}',
      body: 'ஏற்றுக்கொண்டால் அந்த இடமும் அதன் பதிவுகளும் உங்களுடையதாகும். நீங்கள் இல்லையா? சொல்லுங்கள்.',
    },
    [NotificationKind.MemberLinkAccepted]: {
      title: 'தாங்கள்தான் {name} என {actor} உறுதி செய்தார்',
      body: '{group} இல் அந்தப் பெயரில் பதிவானவை அனைத்தும் இப்போது அவருடையவை.',
    },
    [NotificationKind.MemberLinkDeclined]: {
      title: 'தாங்கள் {name} இல்லை என்கிறார் {actor}',
      body: '{group} இல் {name} அப்படியே இருக்கும்.',
    },
    [NotificationKind.MemberLinked]: {
      title: '{name} பெயரில் உள்ளவை அனைத்தும் இப்போது உங்களுடையவை',
      body: '{group} குழுவின் நிர்வாகி அது நீங்கள்தான் என்றார்.',
    },
    [NotificationKind.GroupAdded]: {
      title: '{actor} உங்களை {group} இல் சேர்த்தார்',
      body: 'குழுவைத் திறக்கத் தட்டவும்',
    },
    [NotificationKind.GroupInvite]: {
      title: '{group} இல் உங்களைச் சேர்க்க {actor} விரும்புகிறார்',
      body: 'சேர அல்லது மறுக்கத் தட்டவும்',
    },
    [NotificationKind.MemberRemoved]: {
      title: 'நீங்கள் {group} இலிருந்து நீக்கப்பட்டீர்கள்',
      body: 'உங்கள் கடந்த செலவுகள் குழுவின் வரலாற்றில் இருக்கும்',
    },
    [NotificationKind.NewDeviceLogin]: {
      title: '{device} இல் புதிய உள்நுழைவு',
      body: 'இது நீங்கள் இல்லையென்றால், அந்தச் சாதனத்தை வெளியேற்றி உள்நுழையும் முறையை மாற்றவும்.',
    },
    [NotificationKind.DigestWeekly]: {
      title: 'Waves-இல் உங்கள் வாரம்',
      body: '{count} செலவுகள் · {amount}',
    },
    [NotificationKind.Resplit]: {
      title: '{actor} உங்கள் செலவுப் பங்குகளை மாற்றினார்',
      body: '{group} இல் {count} செலவுகளில் உங்கள் பங்கை மற்ற உறுப்பினர்களுக்கு {actor} மாற்றினார். அங்கு உங்கள் இருப்பு இப்போது {amount}.',
    },
    [NotificationKind.RentRecorded]: {
      title: '{actor} வாடகை பெறப்பட்டதைப் பதிவு செய்தார்',
      body: '{group}',
    },
    [NotificationKind.FamilyReminder]: sameText('உங்களுக்கு ஒரு புதிய நினைவூட்டல் உள்ளது'),
    [NotificationKind.GroupImport]: {
      title: '{actor} செலவுகளை இறக்குமதி செய்தார்',
      body: '{group} இல் {count} செலவுகள் சேர்க்கப்பட்டன',
    },
    [NotificationKind.CompanyLeaveRequested]: {
      title: '{name} விடுப்பு கேட்டுள்ளார்',
      body: '{group} இல் பார்க்க தட்டவும்',
    },
    [NotificationKind.CompanyLeaveApproved]: {
      title: 'உங்கள் விடுப்பு ஒப்புக்கொள்ளப்பட்டது',
      body: '{group}',
    },
    [NotificationKind.CompanyLeaveRejected]: {
      title: 'உங்கள் விடுப்பு நிராகரிக்கப்பட்டது',
      body: '{group}',
    },
    [NotificationKind.CompanyClaimSubmitted]: {
      title: '{name} செலவைச் சமர்ப்பித்தார்',
      body: '{amount} · {description}',
    },
    [NotificationKind.CompanyClaimApproved]: {
      title: 'உங்கள் செலவு ஒப்புக்கொள்ளப்பட்டது',
      body: '{amount} · {description}',
    },
    [NotificationKind.CompanyClaimRejected]: {
      title: 'உங்கள் செலவு நிராகரிக்கப்பட்டது',
      body: '{amount} · {description}',
    },
    [NotificationKind.CompanyClaimReimbursed]: {
      title: 'உங்களுக்கு {amount} திரும்ப வழங்கப்பட்டது',
      body: '{group} இல் செலுத்தப்பட்டது',
    },
    [NotificationKind.CompanyPayment]: {
      title: 'உங்களுக்கான கட்டணம் பதிவானது',
      body: '{amount} · {group}',
    },
    [NotificationKind.CompanyPaymentUndone]: {
      title: 'உங்களுக்கான ஒரு கட்டணம் ரத்து செய்யப்பட்டது',
      body: '{description}',
    },
    [NotificationKind.CompanyTaskAssigned]: {
      title: 'உங்களுக்கு ஒரு பணி வழங்கப்பட்டது',
      body: '{description}',
    },
    [NotificationKind.CompanyTaskDone]: {
      title: 'ஒரு பணி முடிந்தது',
      body: '{description}',
    },
    [NotificationKind.CompanyTaskBlocked]: {
      title: 'ஒரு பணி தடைப்பட்டுள்ளது',
      body: '{description}',
    },
    [NotificationKind.CompanyEvent]: {
      title: 'நாட்காட்டி: {description}',
      body: 'நீங்களும் இதில் உள்ளீர்கள் · {group}',
    },
    [NotificationKind.CompanyEstimateAccepted]: {
      title: 'மதிப்பீடு ஏற்கப்பட்டது',
      body: '{description} · {amount}',
    },
    [NotificationKind.CompanyEstimateDeclined]: {
      title: 'மதிப்பீடு நிராகரிக்கப்பட்டது',
      body: '{description} · {amount}',
    },
    [NotificationKind.CompanyBillPaid]: {
      title: 'ஒரு பில் முழுமையாகச் செலுத்தப்பட்டது',
      body: '{description} · {amount}',
    },
    [NotificationKind.CompanyTicketAssigned]: {
      title: 'உங்களுக்கு ஒரு புகார் ஒதுக்கப்பட்டது',
      body: '{description}',
    },
    [NotificationKind.CompanyTicketResolved]: {
      title: 'உங்கள் புகார் தீர்க்கப்பட்டது',
      body: '{description}',
    },
    [NotificationKind.CompanyVendorPayment]: {
      title: 'உங்களுக்கான கட்டணம் பதிவானது',
      body: '{amount} · {group}',
    },
    [NotificationKind.CompanyVendorOrder]: {
      title: 'உங்களுக்குப் புதிய ஆர்டர் வந்துள்ளது',
      body: '{group}',
    },
    [NotificationKind.CompanyVendorBillSubmitted]: {
      title: '{name} ஒரு பில் அனுப்பினார்',
      body: '{amount} · உங்கள் உறுதிக்காகக் காத்திருக்கிறது',
    },
    [NotificationKind.CompanyVendorBillConfirmed]: {
      title: 'உங்கள் பில் உறுதி செய்யப்பட்டது',
      body: '{amount} · {group}',
    },
    [NotificationKind.CompanyVendorBillRejected]: {
      title: 'உங்கள் பில் நிராகரிக்கப்பட்டது',
      body: '{amount} · {note}',
    },
    [NotificationKind.CompanyVendorBillReply]: {
      title: '{name} நிராகரிக்கப்பட்ட பில் பற்றிப் பதிலளித்தார்',
      body: '{note}',
    },
    [NotificationKind.CompanyVendorBillRemind]: {
      title: '{name} ஒரு பில் பற்றிக் கேட்கிறார்',
      body: '{amount} · இன்னும் செலுத்தப்படவில்லை',
    },
    [NotificationKind.CompanyVendorPaymentReceived]: {
      title: '{name} கட்டணத்தைப் பெற்றார்',
      body: '{amount}',
    },
    [NotificationKind.CompanyVendorPaymentVoided]: {
      title: 'உங்களுக்கான கட்டணம் ரத்து செய்யப்பட்டது',
      body: '{amount} · {group}',
    },
    [NotificationKind.CompanyVendorPaymentDisputed]: {
      title: 'கட்டணம் கிடைக்கவில்லை என {name} கூறுகிறார்',
      body: '{amount} · {note}',
    },
    [NotificationKind.CompanyVendorOrderAccepted]: {
      title: '{name} உங்கள் ஆர்டரை ஏற்றார்',
      body: 'ஆர்டர் #{count}',
    },
    [NotificationKind.CompanyVendorOrderRejected]: {
      title: '{name} உங்கள் ஆர்டரை நிராகரித்தார்',
      body: 'ஆர்டர் #{count}',
    },
    [NotificationKind.CompanyVendorOrderDelivered]: {
      title: '{name} உங்கள் ஆர்டரை வழங்கினார்',
      body: 'ஆர்டர் #{count}',
    },
    [NotificationKind.CompanyVendorOrderReceived]: {
      title: '{name} உங்கள் ஆர்டர் பெறப்பட்டதாகக் குறித்தார்',
      body: 'ஆர்டர் #{count}',
    },
    [NotificationKind.CompanyVendorBillDue]: {
      title: '{name} பில் நாளை செலுத்த வேண்டியது',
      body: '{amount} · {group}',
    },
    [NotificationKind.CompanyVendorBillOverdue]: {
      title: '{name} பில் தாமதமாகிவிட்டது',
      body: '{amount} · {count} நாள் தாமதம்',
    },
    [NotificationKind.CompanyVendorBillsSummary]: {
      title: '{count} விற்பனையாளர் பில்களுக்குக் கவனம் தேவை',
      body: '{group} இல் விரைவில் அல்லது தாமதமாக',
    },
  },
  email: {
    confirmAction: 'கிடைத்தது என உறுதிப்படுத்தவும்',
    openAction: 'Waves-ஐத் திறக்கவும்',
    why: 'Waves-இல் {group} காரணமாக இந்த மின்னஞ்சல் வந்துள்ளது.',
    promoReason: 'நீங்கள் Waves-ஐப் பயன்படுத்துவதால் இந்த மின்னஞ்சல் வந்துள்ளது.',
    securityReason: 'உங்கள் Waves கணக்கில் யாரோ உள்நுழைந்ததால் இந்த மின்னஞ்சல் வந்துள்ளது.',
    securityAction: 'உங்கள் சாதனங்களைப் பார்க்கவும்',
    securityBadge: 'கணக்குப் பாதுகாப்பு',
    securityLead:
      'உங்கள் Waves கணக்கில் புதிய உள்நுழைவு நடந்துள்ளது. இது நீங்கள் என்றால், எதுவும் செய்ய வேண்டியதில்லை. இல்லையென்றால், அந்தச் சாதனத்தை வெளியேற்றி உள்நுழையும் முறையை மாற்றவும்.',
    securityDevice: 'சாதனம்',
    securitySystem: 'இயக்க முறைமை',
    securityTime: 'நேரம்',
    securityManage:
      'உங்கள் கணக்கில் உள்ள எல்லாச் சாதனங்களையும் Waves › அமைப்புகள் › சாதனங்கள் இல் பார்த்து வெளியேற்றலாம்.',
    digestReason: 'வாராந்திர சுருக்கத்தை நீங்கள் இயக்கியதால் இந்த மின்னஞ்சல் வந்துள்ளது.',
    digestBadge: 'வாராந்திர சுருக்கம்',
    digestHeadline: '{brand}-இல் உங்கள் வாரம்',
    digestLead: 'கடந்த வாரத்தின் உங்கள் செலவுகளின் சுருக்கம் இங்கே.',
    digestExpenses: 'செலவுகள்',
    digestSpent: 'மொத்த செலவு',
    unsubscribe: 'இதுபோன்ற மின்னஞ்சல்களை நிறுத்தவும்',
    signature: 'Waves',
    openInApp: 'இதைப் பார்க்க உங்கள் ஃபோனில் Waves செயலியைத் திறக்கவும்.',
    stopInApp:
      'இந்த மின்னஞ்சல்களை நிறுத்த, Waves › அமைப்புகள் › அறிவிப்புகள் சென்று “மின்னஞ்சல் அனுப்பவும்” என்பதை அணைக்கவும்.',
  },
};

const hi: CopyStrings = {
  money: {
    owedToYou: 'आपको {amount} मिलने हैं',
    youOwe: 'आपको {amount} देने हैं',
    settled: 'सब हिसाब बराबर',
    netPositive: 'कुल मिलाकर आपको {amount} मिलने हैं',
    netNegative: 'आपकी बाकी {amount} है',
  },
  partialOf: '{owed} में से {amount}',
  notificationFallbacks: { description: 'एक खर्च', group: 'आपका ग्रुप' },
  notifications: {
    [NotificationKind.ExpenseAdded]: {
      title: '{actor} ने खर्च जोड़ा',
      body: '{description} · {amount} ({group})',
    },
    [NotificationKind.ExpenseEdited]: {
      title: '{actor} ने खर्च बदला',
      body: '{description} ({group})',
    },
    [NotificationKind.ExpenseDeleted]: {
      title: '{actor} ने खर्च हटाया',
      body: '{description} ({group})',
    },
    [NotificationKind.YouOwe]: { title: 'आपको {amount} देने हैं', body: '{description} ({group})' },
    [NotificationKind.SettlementInitiated]: {
      title: '{actor} ने आपको {amount} भेजे',
      body: 'मिलने की पुष्टि करें',
    },
    [NotificationKind.SettlementConfirmRequest]: {
      title: '{actor} कहते हैं उन्होंने {amountOf} भेजे',
      body: 'पुष्टि करें ताकि बाकी सही रहे',
    },
    [NotificationKind.SettlementConfirmed]: {
      title: '{actor} के साथ हिसाब बराबर',
      body: '{amount} ({group})',
    },
    [NotificationKind.SettlementCancelled]: {
      title: '{actor} ने भुगतान वापस लिया',
      body: '{group} में {amount} फिर से बाकी है',
    },
    [NotificationKind.SettlementDisputed]: {
      title: '{actor} को यह नहीं मिला',
      body: '{group} में {amount} — उनसे पुष्टि करें',
    },
    [NotificationKind.Nudge]: {
      title: '{actor} की ओर से एक याद',
      body: '{group} में {amount} बाकी',
    },
    [NotificationKind.GhostClaimed]: {
      title: '{actor} {group} में शामिल हुए',
      body: 'पुराने खर्च जुड़ गए',
    },
    [NotificationKind.GroupInviteAccepted]: {
      title: '{actor} {group} में शामिल हुए',
      body: 'नमस्ते कहें',
    },
    [NotificationKind.DigestDaily]: {
      title: 'आज {group} में',
      body: '{count} अपडेट · बाकी {amount}',
    },
    [NotificationKind.TripNudgeMorning]: {
      title: 'कल का कुछ बाकी है?',
      body: 'याद रहते ही {group} के खर्च जोड़ दें',
    },
    [NotificationKind.TripNudgeEvening]: {
      title: 'भूलने से पहले',
      body: 'आज {group} में आपने किस चीज़ का भुगतान किया?',
    },
    [NotificationKind.ExpenseDisputed]: {
      title: '{actor} को कुछ गड़बड़ लग रहा है',
      body: '{description} ({group}) — देख लें',
    },
    [NotificationKind.ExpenseDisputeResolved]: {
      title: 'आपके सुधार का जवाब आया',
      body: '{description} ({group})',
    },
    [NotificationKind.GhostClaimRequested]: {
      title: '{group} में कोई शामिल होना चाहता है',
      body: 'उनका कहना है कि वे {name} हैं। आपकी पुष्टि तक कुछ नहीं बदलेगा।',
    },
    [NotificationKind.GhostClaimApproved]: {
      title: 'आप {group} में हैं',
      body: '{name} के नाम पर जो कुछ पहले से दर्ज है, वह अब आपका है',
    },
    [NotificationKind.GhostClaimDeclined]: {
      title: 'पुष्टि नहीं हुई',
      body: '{group} ने वह जगह पक्की नहीं की। आप अपने नाम से शामिल हो सकते हैं।',
    },
    [NotificationKind.MemberLinkRequested]: {
      title: '{actor} का कहना है कि {group} में {name} आप हैं',
      body: 'स्वीकार करें तो वह जगह और उसके नाम दर्ज सब कुछ आपका हो जाएगा। आप नहीं हैं? बता दें।',
    },
    [NotificationKind.MemberLinkAccepted]: {
      title: '{actor} ने पुष्टि की कि वे {name} हैं',
      body: '{group} में उस नाम पर दर्ज सब कुछ अब उनका है।',
    },
    [NotificationKind.MemberLinkDeclined]: {
      title: '{actor} कहते हैं कि वे {name} नहीं हैं',
      body: '{group} में {name} जैसा है वैसा ही रहेगा।',
    },
    [NotificationKind.MemberLinked]: {
      title: '{name} के नाम दर्ज सब कुछ अब आपका है',
      body: '{group} के एडमिन ने कहा कि वह आप ही हैं।',
    },
    [NotificationKind.GroupAdded]: {
      title: '{actor} ने आपको {group} में जोड़ा',
      body: 'ग्रुप खोलने के लिए टैप करें',
    },
    [NotificationKind.GroupInvite]: {
      title: '{actor} आपको {group} में जोड़ना चाहते हैं',
      body: 'जुड़ने या मना करने के लिए टैप करें',
    },
    [NotificationKind.MemberRemoved]: {
      title: 'आपको {group} से हटा दिया गया',
      body: 'आपके पिछले खर्च ग्रुप के इतिहास में बने रहेंगे',
    },
    [NotificationKind.NewDeviceLogin]: {
      title: '{device} पर नया साइन-इन',
      body: 'अगर यह आप नहीं थे, तो उस डिवाइस को साइन आउट करें और साइन-इन का तरीका बदलें।',
    },
    [NotificationKind.DigestWeekly]: {
      title: 'Waves पर आपका हफ़्ता',
      body: '{count} ख़र्च · {amount}',
    },
    [NotificationKind.Resplit]: {
      title: '{actor} ने आपके खर्चों के हिस्से बाँटे',
      body: '{actor} ने {group} में {count} खर्चों का आपका हिस्सा बाकी सदस्यों में बाँट दिया। वहाँ आपका बैलेंस अब {amount} है।',
    },
    [NotificationKind.RentRecorded]: {
      title: '{actor} ने किराया मिलना दर्ज किया',
      body: '{group}',
    },
    [NotificationKind.FamilyReminder]: sameText('आपके पास एक नया रिमाइंडर है'),
    [NotificationKind.GroupImport]: {
      title: '{actor} ने ख़र्च इम्पोर्ट किए',
      body: '{group} में {count} ख़र्च जुड़े',
    },
    [NotificationKind.CompanyLeaveRequested]: {
      title: '{name} ने छुट्टी माँगी',
      body: '{group} में देखने के लिए टैप करें',
    },
    [NotificationKind.CompanyLeaveApproved]: {
      title: 'आपकी छुट्टी मंज़ूर हुई',
      body: '{group}',
    },
    [NotificationKind.CompanyLeaveRejected]: {
      title: 'आपकी छुट्टी नामंज़ूर हुई',
      body: '{group}',
    },
    [NotificationKind.CompanyClaimSubmitted]: {
      title: '{name} ने खर्च जमा किया',
      body: '{amount} · {description}',
    },
    [NotificationKind.CompanyClaimApproved]: {
      title: 'आपका खर्च मंज़ूर हुआ',
      body: '{amount} · {description}',
    },
    [NotificationKind.CompanyClaimRejected]: {
      title: 'आपका खर्च नामंज़ूर हुआ',
      body: '{amount} · {description}',
    },
    [NotificationKind.CompanyClaimReimbursed]: {
      title: 'आपको {amount} वापस मिले',
      body: '{group} में चुकाया गया',
    },
    [NotificationKind.CompanyPayment]: {
      title: 'आपके लिए भुगतान दर्ज हुआ',
      body: '{amount} · {group}',
    },
    [NotificationKind.CompanyPaymentUndone]: {
      title: 'आपके लिए एक भुगतान वापस ले लिया गया',
      body: '{description}',
    },
    [NotificationKind.CompanyTaskAssigned]: {
      title: 'आपको एक काम मिला',
      body: '{description}',
    },
    [NotificationKind.CompanyTaskDone]: {
      title: 'एक काम पूरा हुआ',
      body: '{description}',
    },
    [NotificationKind.CompanyTaskBlocked]: {
      title: 'एक काम अटका है',
      body: '{description}',
    },
    [NotificationKind.CompanyEvent]: {
      title: 'कैलेंडर: {description}',
      body: 'आप शामिल हैं · {group}',
    },
    [NotificationKind.CompanyEstimateAccepted]: {
      title: 'अनुमान स्वीकार हुआ',
      body: '{description} · {amount}',
    },
    [NotificationKind.CompanyEstimateDeclined]: {
      title: 'अनुमान अस्वीकार हुआ',
      body: '{description} · {amount}',
    },
    [NotificationKind.CompanyBillPaid]: {
      title: 'एक बिल पूरा चुकाया गया',
      body: '{description} · {amount}',
    },
    [NotificationKind.CompanyTicketAssigned]: {
      title: 'आपको एक शिकायत सौंपी गई',
      body: '{description}',
    },
    [NotificationKind.CompanyTicketResolved]: {
      title: 'आपकी शिकायत सुलझ गई',
      body: '{description}',
    },
    [NotificationKind.CompanyVendorPayment]: {
      title: 'आपके लिए भुगतान दर्ज हुआ',
      body: '{amount} · {group}',
    },
    [NotificationKind.CompanyVendorOrder]: {
      title: 'आपके पास नया ऑर्डर है',
      body: '{group}',
    },
    [NotificationKind.CompanyVendorBillSubmitted]: {
      title: '{name} ने बिल भेजा',
      body: '{amount} · आपकी पुष्टि का इंतज़ार',
    },
    [NotificationKind.CompanyVendorBillConfirmed]: {
      title: 'आपके बिल की पुष्टि हुई',
      body: '{amount} · {group}',
    },
    [NotificationKind.CompanyVendorBillRejected]: {
      title: 'आपका बिल अस्वीकार हुआ',
      body: '{amount} · {note}',
    },
    [NotificationKind.CompanyVendorBillReply]: {
      title: '{name} ने अस्वीकृत बिल पर जवाब दिया',
      body: '{note}',
    },
    [NotificationKind.CompanyVendorBillRemind]: {
      title: '{name} एक बिल के बारे में पूछ रहे हैं',
      body: '{amount} · अभी भुगतान बाकी',
    },
    [NotificationKind.CompanyVendorPaymentReceived]: {
      title: '{name} को भुगतान मिल गया',
      body: '{amount}',
    },
    [NotificationKind.CompanyVendorPaymentVoided]: {
      title: 'आपके लिए भुगतान रद्द हुआ',
      body: '{amount} · {group}',
    },
    [NotificationKind.CompanyVendorPaymentDisputed]: {
      title: '{name} का कहना है कि भुगतान नहीं मिला',
      body: '{amount} · {note}',
    },
    [NotificationKind.CompanyVendorOrderAccepted]: {
      title: '{name} ने आपका ऑर्डर स्वीकार किया',
      body: 'ऑर्डर #{count}',
    },
    [NotificationKind.CompanyVendorOrderRejected]: {
      title: '{name} ने आपका ऑर्डर अस्वीकार किया',
      body: 'ऑर्डर #{count}',
    },
    [NotificationKind.CompanyVendorOrderDelivered]: {
      title: '{name} ने आपका ऑर्डर पहुँचा दिया',
      body: 'ऑर्डर #{count}',
    },
    [NotificationKind.CompanyVendorOrderReceived]: {
      title: '{name} ने आपके ऑर्डर को मिला हुआ चिह्नित किया',
      body: 'ऑर्डर #{count}',
    },
    [NotificationKind.CompanyVendorBillDue]: {
      title: '{name} का बिल कल देय है',
      body: '{amount} · {group}',
    },
    [NotificationKind.CompanyVendorBillOverdue]: {
      title: '{name} का बिल अतिदेय है',
      body: '{amount} · {count} दिन देर',
    },
    [NotificationKind.CompanyVendorBillsSummary]: {
      title: '{count} वेंडर बिलों पर ध्यान चाहिए',
      body: '{group} में जल्द देय या अतिदेय',
    },
  },
  email: {
    confirmAction: 'मिलने की पुष्टि करें',
    openAction: 'Waves खोलें',
    why: 'यह मेल Waves पर {group} की वजह से आया है।',
    promoReason: 'यह मेल इसलिए आया है क्योंकि आप Waves इस्तेमाल करते हैं।',
    securityReason: 'यह मेल इसलिए आया है क्योंकि किसी ने आपके Waves खाते में साइन इन किया।',
    securityAction: 'अपने डिवाइस देखें',
    securityBadge: 'खाते की सुरक्षा',
    securityLead:
      'आपके Waves खाते में एक नया साइन-इन हुआ है। अगर यह आप थे, तो कुछ करने की ज़रूरत नहीं। अगर नहीं, तो उस डिवाइस को साइन आउट करें और साइन-इन का तरीका बदलें।',
    securityDevice: 'डिवाइस',
    securitySystem: 'ऑपरेटिंग सिस्टम',
    securityTime: 'समय',
    securityManage: 'अपने खाते के सभी डिवाइस आप Waves › सेटिंग्स › डिवाइस में देख और साइन आउट कर सकते हैं।',
    digestReason: 'यह मेल इसलिए आया है क्योंकि आपने साप्ताहिक सारांश चालू किया है।',
    digestBadge: 'साप्ताहिक सारांश',
    digestHeadline: '{brand} पर आपका सप्ताह',
    digestLead: 'पिछले सप्ताह के आपके खर्चों का संक्षिप्त सारांश यह रहा।',
    digestExpenses: 'खर्चे',
    digestSpent: 'कुल खर्च',
    unsubscribe: 'ऐसे मेल बंद करें',
    signature: 'Waves',
    openInApp: 'इसे देखने के लिए अपने फ़ोन पर Waves ऐप खोलें।',
    stopInApp: 'ये ईमेल बंद करने के लिए Waves › सेटिंग्स › सूचनाएँ में “मुझे ईमेल भेजें” बंद करें।',
  },
};

const ar: CopyStrings = {
  money: {
    owedToYou: 'لك {amount}',
    youOwe: 'عليك {amount}',
    settled: 'تمت التسوية',
    netPositive: 'لك {amount} في المجمل',
    netNegative: 'باقيك {amount}',
  },
  partialOf: '{amount} من {owed}',
  notificationFallbacks: { description: 'مصروف', group: 'مجموعتك' },
  notifications: {
    [NotificationKind.ExpenseAdded]: {
      title: 'أضاف {actor} مصروفًا',
      body: '{description} · {amount} في {group}',
    },
    [NotificationKind.ExpenseEdited]: {
      title: 'عدّل {actor} مصروفًا',
      body: '{description} في {group}',
    },
    [NotificationKind.ExpenseDeleted]: {
      title: 'حذف {actor} مصروفًا',
      body: '{description} في {group}',
    },
    [NotificationKind.YouOwe]: { title: 'عليك {amount}', body: '{description} في {group}' },
    [NotificationKind.SettlementInitiated]: {
      title: 'دفع لك {actor} مبلغ {amount}',
      body: 'اضغط لتأكيد استلامه',
    },
    [NotificationKind.SettlementConfirmRequest]: {
      title: 'يقول {actor} إنه دفع لك {amountOf}',
      body: 'أكّد حتى يبقى باقيك صحيحًا',
    },
    [NotificationKind.SettlementConfirmed]: {
      title: 'تمت التسوية مع {actor}',
      body: '{amount} في {group}',
    },
    [NotificationKind.SettlementCancelled]: {
      title: 'تراجع {actor} عن دفعة',
      body: 'أصبح {amount} في {group} مستحقًا من جديد',
    },
    [NotificationKind.SettlementDisputed]: {
      title: 'لم يستلمها {actor}',
      body: '{amount} في {group} — تحقق معهم',
    },
    [NotificationKind.Nudge]: {
      title: 'تذكير لطيف من {actor}',
      body: '{amount} معلّقة في {group}',
    },
    [NotificationKind.GhostClaimed]: {
      title: 'انضم {actor} إلى {group}',
      body: 'رُبطت مصروفاته السابقة',
    },
    [NotificationKind.GroupInviteAccepted]: {
      title: 'انضم {actor} إلى {group}',
      body: 'ألقِ التحية',
    },
    [NotificationKind.DigestDaily]: {
      title: 'اليوم في {group}',
      body: '{count} تحديثات · باقيك {amount}',
    },
    [NotificationKind.TripNudgeMorning]: {
      title: 'هل بقي شيء من الأمس؟',
      body: 'أضف ما أنفقته على {group} ما دمت تتذكره',
    },
    [NotificationKind.TripNudgeEvening]: {
      title: 'قبل أن تنسى',
      body: 'ماذا دفعت اليوم في {group}؟',
    },
    [NotificationKind.ExpenseDisputed]: {
      title: 'يرى {actor} أن هناك خطأً',
      body: '{description} في {group} — ألقِ نظرة',
    },
    [NotificationKind.ExpenseDisputeResolved]: {
      title: 'وصل ردّ على تصحيحك',
      body: '{description} في {group}',
    },
    [NotificationKind.GhostClaimRequested]: {
      title: 'أحدهم يريد الانضمام إلى {group}',
      body: 'يقول إنه {name}. لا يتغيّر شيء حتى تؤكّد.',
    },
    [NotificationKind.GhostClaimApproved]: {
      title: 'أنت الآن في {group}',
      body: 'كل ما سُجّل باسم {name} صار لك',
    },
    [NotificationKind.GhostClaimDeclined]: {
      title: 'لم يتم التأكيد',
      body: 'لم تؤكّد {group} ذلك المكان. ما زال بإمكانك الانضمام باسمك.',
    },
    [NotificationKind.MemberLinkRequested]: {
      title: '{actor} يقول إنك {name} في {group}',
      body: 'اقبل لتأخذ ذلك المكان وما سُجّل باسمه. لست أنت؟ قل ذلك.',
    },
    [NotificationKind.MemberLinkAccepted]: {
      title: '{actor} أكّد أنه {name}',
      body: 'كل ما سُجّل بذلك الاسم في {group} صار له الآن.',
    },
    [NotificationKind.MemberLinkDeclined]: {
      title: '{actor} يقول إنه ليس {name}',
      body: '{name} في {group} يبقى كما هو.',
    },
    [NotificationKind.MemberLinked]: {
      title: 'كل ما تحت اسم {name} صار لك الآن',
      body: 'قال مشرف {group} إن ذلك أنت.',
    },
    [NotificationKind.GroupAdded]: {
      title: 'أضافك {actor} إلى {group}',
      body: 'اضغط لفتح المجموعة',
    },
    [NotificationKind.GroupInvite]: {
      title: 'يريد {actor} إضافتك إلى {group}',
      body: 'اضغط للانضمام أو الرفض',
    },
    [NotificationKind.MemberRemoved]: {
      title: 'تمت إزالتك من {group}',
      body: 'تبقى مصروفاتك السابقة في سجل المجموعة',
    },
    [NotificationKind.NewDeviceLogin]: {
      title: 'تسجيل دخول جديد على {device}',
      body: 'إن لم تكن أنت، فسجّل خروج ذلك الجهاز وغيّر طريقة دخولك.',
    },
    [NotificationKind.DigestWeekly]: {
      title: 'أسبوعك على Waves',
      body: '{count} مصروفات · {amount}',
    },
    [NotificationKind.Resplit]: {
      title: 'نقل {actor} حصصك من المصاريف',
      body: 'نقل {actor} حصتك من {count} مصاريف في {group} إلى الأعضاء الآخرين. رصيدك هناك الآن {amount}.',
    },
    [NotificationKind.RentRecorded]: {
      title: '{actor} سجّل استلام الإيجار',
      body: '{group}',
    },
    [NotificationKind.FamilyReminder]: sameText('لديك تذكير جديد'),
    [NotificationKind.GroupImport]: {
      title: 'استورد {actor} مصروفات',
      body: 'أُضيفت {count} مصروفات إلى {group}',
    },
    [NotificationKind.CompanyLeaveRequested]: {
      title: 'طلب {name} إجازة',
      body: 'اضغط للمراجعة في {group}',
    },
    [NotificationKind.CompanyLeaveApproved]: {
      title: 'تمت الموافقة على إجازتك',
      body: '{group}',
    },
    [NotificationKind.CompanyLeaveRejected]: {
      title: 'تم رفض إجازتك',
      body: '{group}',
    },
    [NotificationKind.CompanyClaimSubmitted]: {
      title: 'قدّم {name} مصروفًا',
      body: '{amount} · {description}',
    },
    [NotificationKind.CompanyClaimApproved]: {
      title: 'تمت الموافقة على مصروفك',
      body: '{amount} · {description}',
    },
    [NotificationKind.CompanyClaimRejected]: {
      title: 'تم رفض مصروفك',
      body: '{amount} · {description}',
    },
    [NotificationKind.CompanyClaimReimbursed]: {
      title: 'تم تعويضك {amount}',
      body: 'تم السداد في {group}',
    },
    [NotificationKind.CompanyPayment]: {
      title: 'تم تسجيل دفعة لك',
      body: '{amount} · {group}',
    },
    [NotificationKind.CompanyPaymentUndone]: {
      title: 'تم التراجع عن دفعة لك',
      body: '{description}',
    },
    [NotificationKind.CompanyTaskAssigned]: {
      title: 'أُسندت إليك مهمة',
      body: '{description}',
    },
    [NotificationKind.CompanyTaskDone]: {
      title: 'تم إنجاز مهمة',
      body: '{description}',
    },
    [NotificationKind.CompanyTaskBlocked]: {
      title: 'مهمة متعثرة',
      body: '{description}',
    },
    [NotificationKind.CompanyEvent]: {
      title: 'التقويم: {description}',
      body: 'أنت مشمول · {group}',
    },
    [NotificationKind.CompanyEstimateAccepted]: {
      title: 'تم قبول عرض السعر',
      body: '{description} · {amount}',
    },
    [NotificationKind.CompanyEstimateDeclined]: {
      title: 'تم رفض عرض السعر',
      body: '{description} · {amount}',
    },
    [NotificationKind.CompanyBillPaid]: {
      title: 'تم سداد فاتورة بالكامل',
      body: '{description} · {amount}',
    },
    [NotificationKind.CompanyTicketAssigned]: {
      title: 'أُسندت إليك شكوى',
      body: '{description}',
    },
    [NotificationKind.CompanyTicketResolved]: {
      title: 'تم حل شكواك',
      body: '{description}',
    },
    [NotificationKind.CompanyVendorPayment]: {
      title: 'تم تسجيل دفعة لك',
      body: '{amount} · {group}',
    },
    [NotificationKind.CompanyVendorOrder]: {
      title: 'لديك طلب جديد',
      body: '{group}',
    },
    [NotificationKind.CompanyVendorBillSubmitted]: {
      title: 'أرسل {name} فاتورة',
      body: '{amount} · بانتظار تأكيدك',
    },
    [NotificationKind.CompanyVendorBillConfirmed]: {
      title: 'تم تأكيد فاتورتك',
      body: '{amount} · {group}',
    },
    [NotificationKind.CompanyVendorBillRejected]: {
      title: 'تم رفض فاتورتك',
      body: '{amount} · {note}',
    },
    [NotificationKind.CompanyVendorBillReply]: {
      title: 'ردّ {name} على فاتورة مرفوضة',
      body: '{note}',
    },
    [NotificationKind.CompanyVendorBillRemind]: {
      title: '{name} يسأل عن فاتورة',
      body: '{amount} · لم تُدفع بعد',
    },
    [NotificationKind.CompanyVendorPaymentReceived]: {
      title: 'استلم {name} الدفعة',
      body: '{amount}',
    },
    [NotificationKind.CompanyVendorPaymentVoided]: {
      title: 'أُلغيت دفعة لك',
      body: '{amount} · {group}',
    },
    [NotificationKind.CompanyVendorPaymentDisputed]: {
      title: 'يقول {name} إنه لم يستلم دفعة',
      body: '{amount} · {note}',
    },
    [NotificationKind.CompanyVendorOrderAccepted]: {
      title: 'قبل {name} طلبك',
      body: 'الطلب #{count}',
    },
    [NotificationKind.CompanyVendorOrderRejected]: {
      title: 'رفض {name} طلبك',
      body: 'الطلب #{count}',
    },
    [NotificationKind.CompanyVendorOrderDelivered]: {
      title: 'سلّم {name} طلبك',
      body: 'الطلب #{count}',
    },
    [NotificationKind.CompanyVendorOrderReceived]: {
      title: 'حدّد {name} طلبك كمستلَم',
      body: 'الطلب #{count}',
    },
    [NotificationKind.CompanyVendorBillDue]: {
      title: 'فاتورة {name} مستحقة غدًا',
      body: '{amount} · {group}',
    },
    [NotificationKind.CompanyVendorBillOverdue]: {
      title: 'فاتورة {name} متأخرة',
      body: '{amount} · متأخرة {count} يوم',
    },
    [NotificationKind.CompanyVendorBillsSummary]: {
      title: '{count} فواتير موردين تحتاج انتباهك',
      body: 'مستحقة قريبًا أو متأخرة في {group}',
    },
  },
  email: {
    confirmAction: 'أكّد استلامك للمبلغ',
    openAction: 'افتح Waves',
    why: 'وصلك هذا البريد بسبب {group} في Waves.',
    promoReason: 'وصلك هذا البريد لأنك تستخدم Waves.',
    securityReason: 'وصلك هذا البريد لأن أحدهم سجّل الدخول إلى حسابك في Waves.',
    securityAction: 'راجع أجهزتك',
    securityBadge: 'أمان الحساب',
    securityLead:
      'لاحظنا تسجيل دخول جديدًا إلى حسابك في Waves. إن كان هذا أنت، فلا داعي لفعل شيء. وإن لم يكن، فسجّل خروج ذلك الجهاز وغيّر طريقة دخولك.',
    securityDevice: 'الجهاز',
    securitySystem: 'نظام التشغيل',
    securityTime: 'الوقت',
    securityManage: 'يمكنك رؤية كل الأجهزة على حسابك وتسجيل خروجها من Waves › الإعدادات › الأجهزة.',
    digestReason: 'وصلك هذا البريد لأنك فعّلت الملخص الأسبوعي.',
    digestBadge: 'الملخص الأسبوعي',
    digestHeadline: 'أسبوعك على {brand}',
    digestLead: 'إليك ملخصًا سريعًا لمصروفاتك خلال الأسبوع الماضي.',
    digestExpenses: 'مصروفات',
    digestSpent: 'إجمالي المصروف',
    unsubscribe: 'أوقف هذه الرسائل',
    signature: 'Waves',
    openInApp: 'افتح تطبيق Waves على هاتفك لرؤية ذلك.',
    stopInApp: 'لإيقاف هذه الرسائل، افتح Waves › الإعدادات › الإشعارات وأوقف «راسلني بالبريد».',
  },
};

export const COPY: Readonly<Record<LanguageCode, CopyStrings>> = {
  [LanguageCode.En]: en,
  [LanguageCode.Ta]: ta,
  [LanguageCode.Hi]: hi,
  [LanguageCode.Ar]: ar,
  [LanguageCode.De]: de,
  [LanguageCode.Id]: id,
};

/** Which app a mail or push speaks for. Both use the same tables. */
export type NotifyingApp = 'waves' | 'business';

export function appNameOf(app: NotifyingApp): string {
  return app === 'business' ? 'Waves Business' : 'Waves';
}

/** Lines about the login, which both apps share: it stays a "Waves account". */
const ACCOUNT_LINES: ReadonlySet<string> = new Set(['securityReason', 'securityLead']);

/** The same table with the app called Waves Business. Only our own templates are touched, never a person's words. */
function forBusiness<T>(node: T): T {
  if (typeof node === 'string') return node.replaceAll('Waves', appNameOf('business')) as T;
  return Object.fromEntries(
    Object.entries(node as Record<string, unknown>).map(([key, value]) => [
      key,
      ACCOUNT_LINES.has(key) ? value : forBusiness(value),
    ]),
  ) as T;
}

const BUSINESS_COPY = forBusiness(COPY);

export function copyFor(language: string, app: NotifyingApp = 'waves'): CopyStrings {
  const base = language.slice(0, 2).toLowerCase() as LanguageCode;
  const tables = app === 'business' ? BUSINESS_COPY : COPY;
  return tables[base] ?? tables[LanguageCode.En];
}

export function interpolate(template: string, values: Readonly<Record<string, string>>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
}
