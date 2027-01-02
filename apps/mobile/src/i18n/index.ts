/**
 * i18n from day one (TDR §11): en, ta, hi and now ar, with locale-aware money
 * and date formatting everywhere. Notification copy lives in
 * @waves/core/notifications so the server sends the same words.
 *
 * The phone's own language is the default and always will be. What sits on top
 * of it now is a choice — `LanguageProvider` in `./language` — because the
 * phone is one setting for one person and this app is used by people who read
 * one language and set their phone to another. Somebody in Chennai with an
 * English phone reads Tamil faster than they read English.
 *
 * Arabic is the first right-to-left language here, and it is more than a fourth
 * column of strings — the whole layout mirrors. React Native does that itself
 * when `I18nManager.isRTL` is true, and it decides that once, natively, at
 * launch. `extra.supportsRTL` in app.json is what lets the native side honour
 * it; `./language` is where the restart that a direction change needs is
 * explained rather than hidden.
 *
 * React Native mirrors more than it gets credit for: with
 * `doLeftAndRightSwapInRTL` — true by default — it swaps `left`/`right` in
 * styles, reverses `flexDirection: 'row'` and flips `textAlign`. So the
 * `marginLeft`s and `paddingRight`s scattered through this app are not bugs in
 * an RTL layout, and rewriting them to `marginStart`/`paddingEnd` would change
 * nothing at all.
 *
 * What it cannot mirror is an **icon**, because an icon is content rather than
 * layout. `chevron-forward` keeps pointing right in a screen that now runs the
 * other way, so "next" points backwards. `directionalIcon` in @waves/ui is the
 * fix, and every arrow in the app goes through it.
 */

import { wealthEn, type WealthStrings } from './wealth';
import { trustEn, type E2eeTrustStrings } from './e2eeTrust';
import { familyEn, familyPeopleEn, type FamilyPeopleStrings, type FamilyStrings } from './family';
import { askV2En, type AskV2Strings } from './askV2';
import { askWavesEn, type AskWavesStrings } from './askWaves';
import { vehiclesEn, type VehicleStrings } from './vehicles';
import { kidsEn, type KidsStrings } from './kids';
import { claimEn, type ClaimStrings } from './claim';
import { importReportEn, type ImportReportStrings } from './importReport';
import { loanTermsEn, type LoanTermsStrings } from './loanTerms';
import { remindersEn, type ReminderStrings } from './reminders';
import { photosEn, type PhotosStrings } from './photos';
import { forecastEn, type ForecastStrings } from './forecast';
import { recurringPayEn, type RecurringPayStrings } from './recurringPay';
import { personalToolsEn, type PersonalToolStrings } from './personalTools';
import { switcherEn, type SwitcherStrings } from './switcher';
import { reviewPromptEn, type ReviewPromptStrings } from './reviewPrompt';
import { voiceEntryEn, type VoiceEntryStrings } from './voiceEntry';
import { voicePacksEn, type VoicePacksStrings } from './voicePacks';
import { balancesSimpleEn, type BalancesSimpleStrings } from './balancesSimple';
import { askSessionsEn, type AskSessionsStrings } from './askSessions';
import { ledgerImportEn, type LedgerImportStrings } from './ledgerImport';
import { askChatEn, askResultsEn } from './askEn';
import { createContext, useContext } from 'react';
import type { ActivityText } from '@/lib/companyActivity';
import { getLocales } from 'expo-localization';

import {
  dialingCodeForCountry,
  railsFor,
  RailId,
  resolveCurrency,
  setDefaultLocale,
  setFallbackCurrency,
  type CategoryId,
  type CurrencyCode,
  type EventTemplateId,
  type FestivalId,
} from '@waves/core';

import { setDemoGroupName } from '@/demo/label';
import type { HomeHero } from '@/lib/homeHeroPure';

export enum Language {
  En = 'en',
  Ta = 'ta',
  Hi = 'hi',
  Ar = 'ar',
  De = 'de',
  Id = 'id',
}

/** Every language this app speaks, in the order the picker lists them. */
export const LANGUAGES: readonly Language[] = [
  Language.En,
  Language.Ta,
  Language.Hi,
  Language.Ar,
  Language.De,
  Language.Id,
];

/** The languages that read right to left. */
export const RTL_LANGUAGES: readonly Language[] = [Language.Ar];

/**
 * What each language calls itself, and what English calls it.
 *
 * The endonym leads. Somebody looking for their own language is scanning for
 * the shape of their own script, and "Tamil" written in Latin letters is not
 * that shape — it is the name of their language in a language they may not
 * read. The English gloss follows for everyone else.
 */
export const LANGUAGE_NAMES: Readonly<Record<Language, { own: string; english: string }>> = {
  [Language.En]: { own: 'English', english: 'English' },
  [Language.Ta]: { own: 'தமிழ்', english: 'Tamil' },
  [Language.Hi]: { own: 'हिन्दी', english: 'Hindi' },
  [Language.Ar]: { own: 'العربية', english: 'Arabic' },
  [Language.De]: { own: 'Deutsch', english: 'German' },
  [Language.Id]: { own: 'Bahasa Indonesia', english: 'Indonesian' },
};

export function isRtlLanguage(language: Language): boolean {
  return RTL_LANGUAGES.includes(language);
}

/**
 * The forms a phrase takes as its number changes.
 *
 * English has two and the app was written as though every language does:
 * `${n} expense${n === 1 ? '' : 's'}` appeared in nine files. That is not a
 * shortcut, it is a claim — that "one" and "not one" is the whole of it — and
 * it is false in three of the four languages here. Arabic has six categories
 * and treats 2, 11 and 100 differently; Tamil and Hindi do not build plurals by
 * suffix at all, so the English trick produces a word that does not exist.
 *
 * `other` is the only required form because it is the only one every language
 * uses. `Intl.PluralRules` decides which of the rest apply, so a table that
 * fills in `one` and `other` is correct English and correct Tamil, and a table
 * that fills in all six is correct Arabic.
 */
export interface PluralForms {
  readonly zero?: string;
  readonly one?: string;
  readonly two?: string;
  readonly few?: string;
  readonly many?: string;
  readonly other: string;
}

/**
 * The dictation failure messages, threaded into `dictationError` from the caller.
 *
 * `dictationError` lives in `lib/dictation.ts`, deliberately free of React so it
 * can be tested without a device — so it cannot reach `useStrings` itself. The
 * screen that owns the mic passes this in, the same way the other non-hook
 * helpers here receive their strings.
 */
export interface DictationErrorStrings {
  readonly notAllowed: string;
  readonly noSpeech: string;
  readonly audioBusy: string;
  readonly network: string;
  readonly languageNotSupported: string;
  readonly stopped: string;
}

/**
 * The plural rules for the four languages Waves speaks, written out.
 *
 * `Intl.PluralRules` is not in the Hermes build this app ships on. It is not
 * merely inaccurate there — the constructor throws, so every plural in the app
 * silently fell through to the `other` form and the home screen read "across 1
 * groups". A `catch` that turns a missing API into the wrong word is worse than
 * no plural support at all, because nothing about it looks broken in a test.
 *
 * These are CLDR's rules for the cardinal case, which is all this is used for.
 * A language Waves does not speak still gets the one/other rule, which is right
 * for most European languages and no worse than the old behaviour anywhere.
 */
function selectRule(locale: string, count: number): Intl.LDMLPluralRule | null {
  const language = locale.toLowerCase().split(/[-_]/)[0];

  if (language === 'ar') {
    const mod100 = count % 100;
    if (count === 0) return 'zero';
    if (count === 1) return 'one';
    if (count === 2) return 'two';
    if (mod100 >= 3 && mod100 <= 10) return 'few';
    if (mod100 >= 11 && mod100 <= 99) return 'many';
    return 'other';
  }

  // Tamil and Hindi both take `one` for exactly one. Hindi also takes it for 0,
  // which English does not — "0 बदलाव है" is right and "0 changes" is too.
  if (language === 'hi') return count === 0 || count === 1 ? 'one' : 'other';
  if (language === 'en' || language === 'ta' || language === 'de') {
    return count === 1 ? 'one' : 'other';
  }
  // Indonesian has one form for every number.
  if (language === 'id') return 'other';

  // A language Waves does not speak. Let Intl answer if it can.
  return null;
}

/**
 * Picks the form and puts the number in it.
 *
 * `{n}` is replaced with the count formatted for the locale, not with
 * `String(count)` — an Egyptian Arabic locale writes ١٢ and a phrase that says
 * "12" beside Arabic words is a phrase in two number systems.
 */
export function plural(locale: string, count: number, forms: PluralForms): string {
  // Our own rules first, Intl only for a language we do not ship. Asking the
  // platform about the languages we already know the answer for makes the
  // wording depend on which Android build somebody happens to be holding.
  let rule = selectRule(locale, count);
  if (rule === null) {
    try {
      rule = new Intl.PluralRules(locale).select(count);
    } catch {
      rule = count === 1 ? 'one' : 'other';
    }
  }

  let shown = String(count);
  try {
    shown = new Intl.NumberFormat(locale).format(count);
  } catch {
    // A locale Intl will not take is not a reason to render nothing.
  }

  return (forms[rule] ?? forms.other).replaceAll('{n}', shown);
}

/**
 * Copy for Ask Waves' big lists: the summary card in the chat and the full
 * results screen behind its "See all". English first (2026-09-20 phase): Tamil,
 * Hindi and Arabic translate the sentences; the headline words wait for the catch-up pass.
 * Kept in this file, not its own module, to stay out of the cold-start budget.
 */
export interface AskResultsStrings {
  /** The summary card's breakdown headings. */
  byWhere: string;
  byCategory: string;
  latest: string;
  /** {n}: every row the question matched. */
  seeAll: string;
  personal: string;
  /** {n}: how many groups are folded together. */
  otherGroups: string;
  /** {n}: how many categories are folded together. */
  otherCategories: string;
  /** The bucket's chevron, read aloud: "Open Goa trip". {name} */
  open: string;
  /** {n} */
  expenses: PluralForms;
  /** {from} – {to} */
  range: string;
  title: string;
  search: string;
  all: string;
  allCategories: string;
  sources: string;
  categories: string;
  noMatchTitle: string;
  noMatchBody: string;
  clearFilters: string;
  badTitle: string;
  badBody: string;
  emptyTitle: string;
  emptyBody: string;
  backToChat: string;
  /** Under a group row's amount when it is my share of a bigger bill. */
  yourShare: string;
  /** The results screen's way into the group it is filtered to. */
  openGroup: string;
}

export interface UiStrings {
  e2eeTrust: E2eeTrustStrings;
  wealth: WealthStrings;
  family: FamilyStrings;
  familyPeople: FamilyPeopleStrings;
  vehicles: VehicleStrings;
  kids: KidsStrings;
  importReport: ImportReportStrings;
  askV2: AskV2Strings;
  askWaves: AskWavesStrings;
  askResults: AskResultsStrings;
  personalTools: PersonalToolStrings;
  forecast: ForecastStrings;
  recurringPay: RecurringPayStrings;
  loanTerms: LoanTermsStrings;
  reminders: ReminderStrings;
  /** A group's Photos tab (A88). English in every language until the translation pass. */
  photos: PhotosStrings;
  claim: ClaimStrings;
  /** Bringing history from another app: benefits and the switcher bonus. */
  switcher: SwitcherStrings;
  /** The one-time "Enjoying Waves?" ask. */
  reviewPrompt: ReviewPromptStrings;
  voiceEntry: VoiceEntryStrings;
  voicePacks: VoicePacksStrings;
  /** The simplified Balances tab: your cards, everyone, between others, history. */
  balancesSimple: BalancesSimpleStrings;
  /** Ask Waves day sessions: the history sheet and a past day's read-only view. */
  askSessions: AskSessionsStrings;
  ledgerImport: LedgerImportStrings;
  calendar: {
    title: string;
    today: string;
    upcoming: string;
    comingUp: string;
    seeAll: string;
    agendaFor: string;
    nothingPlanned: string;
    filterAll: string;
    filterLeave: string;
    filterMoney: string;
    filterWork: string;
    filterBirthdays: string;
    add: string;
    addHoliday: string;
    addEvent: string;
    recordLeave: string;
    requestLeave: string;
    myDates: string;
    kindHoliday: string;
    kindLeave: string;
    kindWage: string;
    kindVendorBill: string;
    kindCustomerBill: string;
    kindAdvance: string;
    kindTask: string;
    kindEvent: string;
    kindBirthday: string;
    kindAnniversary: string;
    birthdayOf: string;
    anniversaryOf: string;
    overdue: string;
    overdueItems: PluralForms;
    totalDue: string;
    nothingDue: string;
    nothingOverdue: string;
    nothingUpcoming: string;
    leaveCasual: string;
    leaveSick: string;
    leaveOther: string;
    halfDay: string;
    statusPending: string;
    statusApproved: string;
    statusRejected: string;
    dayCount: string;
    oneDay: string;
    holidayName: string;
    holidayTitle: string;
    holidayPlaceholder: string;
    eventTitle: string;
    eventTime: string;
    eventPeople: string;
    eventEveryone: string;
    eventSite: string;
    eventDate: string;
    eventTimeLabel: string;
    eventSiteLabel: string;
    eventOptional: string;
    eventTitlePlaceholder: string;
    eventSearch: string;
    eventSelected: string;
    eventCreate: string;
    eventSave: string;
    person: string;
    startDate: string;
    endDate: string;
    reason: string;
    note: string;
    leaveType: string;
    save: string;
    cancel: string;
    approve: string;
    reject: string;
    withdraw: string;
    remove: string;
    decisionNote: string;
    decisionTitle: string;
    /** Toasts after the decision sheet; {name} is the person. */
    leaveApprovedToast: string;
    leaveRejectedToast: string;
    errName: string;
    errTitle: string;
    errRange: string;
    errHalfDay: string;
    errOverlap: string;
    errWindow: string;
    errBeforeJoined: string;
    errPeople: string;
    errTime: string;
    errDate: string;
    errBirthday: string;
    birthday: string;
    datesTitle: string;
    datesSubtitle: string;
    joinedLabel: string;
    selectDate: string;
    birthDay: string;
    birthMonth: string;
    joinedOn: string;
    showBirthday: string;
    showBirthdayHint: string;
    clear: string;
    paidHolidays: string;
    paidHolidaysHint: string;
    paidLeave: string;
    paidLeaveHint: string;
    leavePolicy: string;
    leavePolicyHint: string;
    leavePolicyRow: string;
    leaveTypeAdd: string;
    leaveTypeEdit: string;
    leaveTypeName: string;
    leaveAccrual: string;
    leaveCarry: string;
    leaveCarryHint: string;
    leaveCarryCap: string;
    leaveAnnualCap: string;
    leaveNoLimit: string;
    leavePaid: string;
    leavePaidHint: string;
    leaveOverdraw: string;
    leaveOverdrawHint: string;
    leaveActive: string;
    leaveParked: string;
    leaveNone: string;
    leavePerMonth: string;
    leaveCarries: string;
    leaveResets: string;
    leaveErrName: string;
    leaveErrAccrual: string;
    leaveErrCap: string;
    leaveRemoveTitle: string;
    leaveRemoveBody: string;
    leaveTypeNone: string;
    leaveLeft: string;
    leaveAfter: string;
    /** A count of leave days, "1 day" / "2.5 days": the {n} in the lines below. */
    leaveDayCount: PluralForms;
    leaveDaysSelected: string;
    leaveDaysAvailable: string;
    leaveBalances: string;
    leaveEarned: string;
    leaveTaken: string;
    leaveRequested: string;
    upcomingTimeOff: string;
    leaveOverBalance: string;
    leaveCannotApprove: string;
    wageRuleNote: string;
    holidayOnDay: string;
    leaveOnDay: string;
    pendingLeaveTitle: PluralForms;
    suspendedNote: string;
  };
  greeting: string;
  /** "across N groups" on the dashboard total. Plural so it never reads
   *  "across 1 groups". */
  acrossGroups: PluralForms;
  youAreOwed: string;
  youOwe: string;
  allSettled: string;
  yourGroups: string;
  allGroups: string;
  homeToday: {
    needsYou: string;
    nothingNeeds: string;
    pay: string;
    remind: string;
    remindName: string;
    review: string;
    markPaid: string;
    reminded: string;
    dueOn: string;
    owesYou: string;
    youOweName: string;
    owesYouSub: string;
    youOweSub: string;
    reviewTitle: string;
    addReminder: string;
    /** Quick action on All groups: open the join-by-code/QR screen. */
    joinGroupShort: string;
    spaces: string;
    family: string;
    myMoney: string;
    thisMonthYou: string;
    /** Last row of All groups; `{n}` is how many are archived. */
    archivedRow: string;
    /** One-time offer on a settled, quiet group; `{name}` is the group. */
    archiveSuggest: string;
    keep: string;
    addSpace: string;
    personal: string;
    justMe: string;
    leftMonth: string;
    spentMonth: string;
    savings: string;
    cash: string;
    savedMonth: string;
    valueNow: string;
    addTile: string;
    toolInvestments: string;
    leftPool: string;
    spentPool: string;
    billDue: string;
    seeAll: string;
    startMine: string;
    startMineSub: string;
    startSplit: string;
    startSplitSub: string;
    startHome: string;
    startHomeSub: string;
    people: string;
    all: string;
  };
  /** Friends screen section header, over the friends list. */
  yourFriends: string;
  /** Title of the full groups screen — plainer than "All groups", which read like a database view. */
  groupsTitle: string;
  /** Placeholder in the groups search field. */
  searchGroups: string;
  /** Empty result when a search matches no group. */
  noGroupsMatch: string;
  /** Body under "No groups yet" on the groups screen, with its Create-group button. */
  noGroupsBody: string;
  /** The "show every category" chip at the head of the group filter strip. */
  filterAll: string;
  /** A small tag on a just-created group row. */
  tagNew: string;
  /** Spoken after a group's name when someone else has done something in it
   *  since the reader last opened it — the words for the row's small dot. */
  groupNewActivity: string;
  newGroup: string;
  /** The Activity screen's own title, still used there (it moved off the bar
   *  onto a dashboard hero control, `app/activity.tsx`). */
  activity: string;
  friends: string;
  /** The bar's Review tab — the drafts inbox that replaced Activity there.
   *  Short on purpose; a tab has room for one word, and a screen reader is
   *  handed the waiting count separately (see `AppTabBar`). */
  review: string;
  /** The Friends list sort menu — the header, and its three keys. */
  sort: {
    by: string;
    amount: string;
    date: string;
    name: string;
  };
  /** The "add a person" quick IOU screen, reached from the Friends header. */
  addPerson: {
    title: string;
    subtitle: string;
    nameLabel: string;
    namePlaceholder: string;
    amountLabel: string;
    directionQuestion: string;
    theyOweMe: string;
    iOweThem: string;
    noteLabel: string;
    notePlaceholder: string;
    paidWith: string;
    payCash: string;
    payCredit: string;
    payDebit: string;
    payForex: string;
    save: string;
    couldNotRecord: string;
  };
  profile: string;
  home: string;
  addExpense: string;
  /** The dashboard's primary quick-add circle (→ capture). Pairs with newGroup. */
  newExpense: string;
  scanBill: string;
  settleUp: string;
  simplify: string;
  whoPaysWhom: string;
  expenses: string;
  balances: string;
  paidBy: string;
  splitEqually: string;
  description: string;
  save: string;
  pendingConfirmation: string;
  toConfirm: string;
  overallOwed: string;
  overallOwe: string;
  payViaUpi: string;
  paidInCash: string;
  bankOther: string;
  perExpense: string;
  /** Settle button when a rail hands off to a payment app — "Pay via UPI". */
  payViaRail: string;
  /** The settle sheet's headline, either direction. */
  youPayName: string;
  namePaysYou: string;
  /** The muted note under the settle button, either direction. */
  settleConfirmYouPay: string;
  settleConfirmTheyPay: string;
  members: string;
  /** "3 members" under a group. `members` on its own is a heading, not a count. */
  memberCount: PluralForms;
  /** Header: members who left the group but still have a balance. */
  memberLeftCount: string;
  /** Drafts waiting against a group — caught, not yet an expense. */
  draftCount: PluralForms;
  notJoinedYet: string;
  /** Reminding someone who is not on Waves (no account, so no push). */
  ghostRemind: {
    /** {name} {amount} {group} {link} */
    message: string;
    /** No join link could be made: the same, without it. {name} {amount} {group} */
    messageNoLink: string;
    /** Joins the last of several amounts: "€25 and ₹2,952". */
    and: string;
    /** Between the others: "a, b and c". */
    comma: string;
  };
  /** The Remind sheet: how this reminder should go. */
  remindSheet: {
    /** {name} */
    title: string;
    /** {amount} */
    owes: string;
    waves: string;
    notOnWaves: string;
    whatsapp: string;
    sms: string;
    share: string;
    lastUsed: string;
    nudgedToday: string;
  };
  /** Which amount a row's tap or Pay is about, when a person has several. */
  settlePickAmount: string;
  scansLeft: string;
  simplifyOn: string;
  simplifyOff: string;
  /** The two explainer lines on the who-pays-whom screen. */
  simplifySuggestBody: string;
  simplifyPairwiseBody: string;
  /** "3 payments" badge over the transfer list. */
  simplifyPaymentsCount: PluralForms;
  /** "{from} pays {to}" — a sentence, so it reads right-to-left too. */
  simplifyPaysWhom: string;
  /** The two headings that split the reader's own payments from everybody
   *  else's. Shown only when there is something on both sides. */
  simplifyYourPayments: string;
  simplifyOtherPayments: string;
  freeForever: string;
  nothingYet: string;
  nothingYetBody: string;
  /** A list failed to load — shown in place of the empty state so a network
   *  error never reads as "you have nothing". */
  loadError: string;
  loadErrorBody: string;
  couldNotSave: string;
  couldNotScan: string;
  retry: string;
  whatFor: string;
  spending: string;
  byCategory: string;
  byMonth: string;
  /** Caption under the total: `{currency}` is the code. Two moods, one shape. */
  totalIn: string;
  nothingIn: string;
  /** Under the month chart — says the columns are a way in, not just a picture. */
  tapMonthForDays: string;
  spendTotal: string;
  spendInCurrency: string;
  spendVsLast: string;
  spendDonutTotal: string;
  spendTopCategories: string;
  spendSeeAll: string;
  spendShowLess: string;
  spendLastMonths: string;
  spendSeeDays: string;
  spendPickMonth: string;
  spendPickCurrency: string;
  nothingToChart: string;
  /** The ten categories of TDR §8, in the language the phone is set to. */
  categories: Record<CategoryId, string>;
  /**
   * The three cards before sign-in. They were literals in `Onboarding.tsx`
   * until Arabic arrived — which meant the very first screen of an app being
   * launched in the Gulf was in English, and told the reader about rupees and
   * UPI apps. The first screen is the worst place to be somewhere else.
   */
  onboarding: readonly { title: string; body: string }[];
  /** The first-run flow (`app/start.tsx`). */
  firstRun: {
    stepOf: string;
    skip: string;
    nameTitle: string;
    nameHint: string;
    namePlaceholder: string;
    addPhoto: string;
    continue: string;
    hi: string;
    intentTitle: string;
    intentHint: string;
    intents: { trip: string; flat: string; family: string; work: string; own: string };
    suggested: { trip: string; flat: string; family: string };
    voiceTitle: string;
    voiceHint: string;
    sample: string;
    holdToSpeak: string;
    listening: string;
    notHeard: string;
    micOff: string;
    heardTitle: string;
    people: string;
    notSaved: string;
    done: string;
    typeInstead: string;
    signedInWith: string;
    helloTitle: string;
    yourName: string;
    clearName: string;
    allWeNeed: string;
    looksRight: string;
    changePhoto: string;
    intentEyebrow: string;
    demoGroup: string;
    pageOf: string;
    intentSub: { trip: string; flat: string; family: string; work: string; own: string };
    story: {
      addEyebrow: string;
      addTitle: string;
      addBody: string;
      voicePlan: string;
      addAlt: string;
      youSaid: string;
      said: string;
      wavesWrote: string;
      dinner: string;
      todayPaid: string;
      splitWays: string;
      you: string;
      scan: string;
      say: string;
      type: string;
      askEyebrow: string;
      askTitle: string;
      askBody: string;
      askPlan: string;
      askAlt: string;
      question: string;
      fromPhone: string;
      owedBy: string;
      chipSpend: string;
      chipBiggest: string;
      askField: string;
      fewEyebrow: string;
      fewTitle: string;
      fewBody: string;
      fewAlt: string;
      trip: string;
      debts: string;
      payments: string;
      everyoneOwes: string;
      youPay: string;
      pays: string;
      linkEyebrow: string;
      linkTitle: string;
      linkBody: string;
      linkAlt: string;
      chatMsg: string;
      friday: string;
      sentTo: string;
      whatSees: string;
      paidFor: string;
      yourShare: string;
      payName: string;
      allPaid: string;
      privEyebrow: string;
      privTitle: string;
      privBody: string;
      privAlt: string;
      control: string;
      rowLock: string;
      rowExport: string;
      rowDelete: string;
      syncTitle: string;
      syncSub: string;
      invitedOnly: string;
      flat4b: string;
      spEyebrow: string;
      spTitle: string;
      spBody: string;
      spBodyHome: string;
      spAltHome: string;
      spAlt: string;
      personal: string;
      family: string;
      business: string;
      spentMonth: string;
      feesDue: string;
      claimsApprove: string;
    };
  };
  plan: string;
  /** Trip places: a list of located expenses that hands off to the OS maps app. */
  tripMap: {
    title: string;
    empty: string;
    emptyBody: string;
    openInMaps: string;
  };
  /** The plan header's "day N" section marker. `{n}` is the current day. */
  dayNumber: string;
  /** Trip carousel card: which day of the trip today is. `{day}`/`{total}`. */
  tripDay: string;
  planned: string;
  spent: string;
  overBudget: string;
  underBudget: string;
  /** Trip insights: burn-rate forecast, fairness nudges, post-trip recap. */
  tripInsights: {
    forecast: string;
    /** Projected end-of-trip total. */
    projectedTotal: string;
    onTrack: string;
    fairness: string;
    /** `{name}` has fronted `{percent}`% of the trip. */
    paidShare: string;
    evenlyMatched: string;
    /** Suggest `{name}` picks up the next bill. */
    nextUp: string;
    recap: string;
    recapSubtitle: string;
    total: string;
    perDay: string;
    biggestBill: string;
    mostSpentOn: string;
    paidMost: string;
    /** `{n}` expenses, singular for one. */
    expenseCount: PluralForms;
    noneYet: string;
    categoryBudgets: string;
    budget: string;
    budgetHint: string;
    budgetSpent: string;
  };
  /** Event organizer (docs/event-organizer.md): templates, sub-event tagging,
   *  the per-sub-event budget and vendor-deposit tracking on an Event group. */
  eventOrganizer: {
    templateLabel: string;
    /** Placeholder of the own-template name field, and the label for removing a remembered one. */
    customTemplatePlaceholder: string;
    customTemplateRemove: string;
    templateNames: Record<EventTemplateId, string>;
    /** The short event-kind word on a group's type tag. */
    tagNames: Record<EventTemplateId, string>;
    /** Title, info label and body of the Event date-range editor. */
    eventDatesTitle: string;
    aboutEventDates: string;
    eventDatesBody: string;
    subEventLabel: string;
    /** The chip that clears a chosen sub-event back to "untagged". */
    noSubEvent: string;
    depositLabel: string;
    depositOn: string;
    depositOff: string;
    balanceDueLabel: string;
    balanceDueDateLabel: string;
    /** Section title for the per-sub-event budget bars. */
    budgetTitle: string;
    upcomingPaymentsTitle: string;
    /** A deposit's balance with no due date typed yet. */
    dueWhenever: string;
    /** Details row for a deposit: what has been paid so far (the expense amount). */
    advancePaid: string;
    fullyPaid: string;
    balanceDueBy: string;
    /** Details row value: the balance and when it is due; {amount}, {date}. */
    balanceDueValue: string;
    overdueCount: PluralForms;
    vendorsTab: string;
    vendorsAdvancesPaid: string;
    vendorsBalanceDue: string;
    paidOffCount: string;
    filterAll: string;
    filterDue: string;
    filterOverdue: string;
    paidOff: string;
    allSubEvents: string;
    statusOverdue: string;
    statusDue: string;
    dueOn: string;
    overdueSince: string;
    dueSoonOn: string;
    paidBy: string;
    payBalance: string;
    payBalanceFor: string;
    vendorsEmptyTitle: string;
    vendorsEmptyBody: string;
    vendorsFilteredEmpty: string;
    planSubtitle: string;
    planOverall: string;
    noBudgetSet: string;
    statLeft: string;
    statOver: string;
    percentUsed: string;
    addEventBudget: string;
    vendorNameLabel: string;
    vendorNamePlaceholder: string;
    vendorNamePrompt: string;
    saveWithoutName: string;
    addVendor: string;
    searchVendors: string;
    filterBySubEvent: string;
    unnamedVendor: string;
    nothingDue: string;
    viewAll: string;
  };
  /** Display labels for a template's sub-event ids (`@waves/core`'s
   *  `EVENT_TEMPLATES`) — `mehendi`, `sangeet`, … Loosely typed rather than a
   *  closed union, so a template gaining a sub-event id later is a missing
   *  translation, never a type error that blocks every other string. */
  eventSubEvents: Record<string, string>;
  /** Trip album (shared photos). */
  /** Expense attachments (images on a bill, group- or party-visible). */
  attachments: {
    title: string;
    add: string;
    chooseVisibility: string;
    /** Group-visible option label. */
    everyone: string;
    /** Party-only option label. */
    payersOnly: string;
    remove: string;
    removeConfirm: string;
  };
  /** A payment proof on a settlement, visible to its two parties only. */
  proof: {
    /** Section label. */
    title: string;
    /** Payer's action to attach a proof image. */
    add: string;
    /** Payer card heading; {name} is the payee. */
    youPaid: string;
    /** Payer card subtitle while the payee has not confirmed; {name} is the payee. */
    awaiting: string;
    /** Payee's cue that a proof is attached to view before confirming. */
    view: string;
    remove: string;
    removeConfirm: string;
    /** Payer card: replace an attached proof. */
    replace: string;
    /** Label under the proof tile. */
    tile: string;
    /** Muted lead above the payee name on the pending card. */
    youPaidLabel: string;
    /** Status line on the pending card. */
    waiting: string;
    /** Paid date line; {date} is the day the money moved. */
    paidOn: string;
    /** Second-line status while the payee has not confirmed. */
    awaitingShort: string;
    /** Compact action: ask the payee to confirm. */
    remind: string;
    /** Screen-reader label for Remind; {name} is the payee. */
    remindA11y: string;
    /** Replaces Remind after one went out; {ago} is one of the ago strings. */
    reminded: string;
    /** {n} minutes ago, short. */
    agoMinutes: string;
    /** {n} hours ago, short. */
    agoHours: string;
    /** {n} days ago, short. */
    agoDays: string;
    /** The reminder could not be sent. */
    remindFailed: string;
    /** WhatsApp / share text to a payee not on Waves; {name} payee, {amount}, {group}, {date}. */
    remindMessage: string;
    /** Compact action: add another proof image. */
    addShort: string;
    /** Full-screen viewer heading; {n} of {total}. */
    viewerTitle: string;
    /** Accessibility label for the paid-date control. */
    changeDate: string;
  };
  /** The comment thread on an expense. */
  comments: {
    /** Section label. */
    title: string;
    /** Bold title of the empty state ("No comments yet"). */
    emptyTitle: string;
    /** Subtitle under the empty-state title, inviting the first comment. */
    empty: string;
    /** Composer placeholder. */
    placeholder: string;
    /** Send-button accessibility label. */
    post: string;
    edit: string;
    /** Accessibility label for the inline edit field. */
    editLabel: string;
    delete: string;
    deleteConfirm: string;
    /** Appended after a comment that was changed. */
    edited: string;
    /** Flag/report a comment (any member). */
    report: string;
    /** Clear a report (admin). */
    resolve: string;
    /** Author label for the current user's own comment. */
    you: string;
    couldNotPost: string;
    couldNotDelete: string;
    /** Reveal the previous page of older comments (a count is appended). */
    showEarlier: string;
    /** Launcher button (a "+") that opens the comment editor sheet. */
    addComment: string;
    /** Title of the editor bottom sheet when writing a new comment. */
    editorTitle: string;
    /** Formatting-toolbar accessibility labels. */
    bold: string;
    italic: string;
    strike: string;
    bulletList: string;
  };
  /** The image audit on an expense — who added/removed a receipt or attachment. */
  imageAudit: {
    /** Section header. */
    title: string;
    /** One line per event; `{name}` is the actor (or "someone"). */
    receiptAdded: string;
    receiptRemoved: string;
    attachmentAdded: string;
    attachmentRemoved: string;
    /** A tag on a party-only attachment's line. */
    partyOnly: string;
    /** Remove-the-kept-bill control + its confirm and failure. */
    removeReceipt: string;
    removeReceiptConfirm: string;
    couldNotRemove: string;
  };
  /** The unified receipts gallery on an expense (multiple images, per-image privacy). */
  receipts: {
    /** Section label + generic image a11y. */
    title: string;
    /** The add tile / add sheet title. */
    add: string;
    /** Add-source choices. */
    scan: string;
    choosePhoto: string;
    /** Under the add-receipt row: tap is the camera, hold is the library. */
    addHint: string;
    /** Lock-badge label on a private image. */
    privateTag: string;
    remove: string;
    removeConfirm: string;
    couldNotAdd: string;
    /** The photo could not even be saved on the device — nothing was queued. */
    couldNotKeep: string;
    /** Upload states shown on a receipt tile and under the gallery: in the air,
     *  saved but not sent yet, and sent-and-refused/failed. */
    sending: string;
    waitingToSend: string;
    notSent: string;
    /** What a failed upload means, for the tile's tap: a transient failure the
     *  app will retry by itself, and a refusal that needs the person to act. */
    notSentBody: string;
    notSentBlockedBody: string;
    /** Retry an unsent receipt now. */
    tryAgain: string;
    /** Viewer counter, e.g. "2 of 5" — `{index}` and `{total}`. */
    counter: string;
    /** Save-to-device action + outcomes. */
    download: string;
    saved: string;
    couldNotSave: string;
  };
  /** The receipt markup editor (pen + text over an image). */
  annotate: {
    title: string;
    pen: string;
    addText: string;
    undo: string;
    clear: string;
    textPlaceholder: string;
    couldNotSave: string;
  };
  /** The receipt adjust editor (rotate + crop, bakes new pixels). */
  adjust: {
    title: string;
    rotateLeft: string;
    rotateRight: string;
    reset: string;
    couldNotSave: string;
  };
  /** Trip budgets. */
  budgets: string;
  overallBudget: string;
  myBudget: string;
  budgetAmount: string;
  shareWithGroup: string;
  budgetPrivate: string;
  saveBudget: string;
  clearBudget: string;
  budgetLeft: string;
  nothingPlannedYet: string;
  planEmptyBody: string;
  whatIsPlanned: string;
  /** Screen-reader hint on a day heading, which is that day's add button. */
  addPlanHint: string;
  add: string;
  cancel: string;
  whichGroup: string;
  skip: string;
  next: string;
  getStarted: string;
  /**
   * The two words on the account screen that have to be in the reader's own
   * language even when the app is in the wrong one — because "Language" is what
   * somebody who has opened the app in a language they cannot read is hunting
   * for, and a row labelled in that same unreadable language is no help at all.
   */
  language: string;
  upgrade: string;
  /** The dashboard menu's Upgrade row while on the automatic Pro trial. */
  upgradeTrial: PluralForms;
  /**
   * The words that are on almost every screen.
   *
   * "Back" appeared as an English literal in nineteen files, "Close" in seven.
   * Translating each one where it stood would have meant nineteen chances to
   * write a different word for the same button, so they live here once. Nothing
   * belongs in this group unless it is genuinely the same word everywhere —
   * a label that means something slightly different on two screens is two
   * labels, and sharing it is how translations go subtly wrong.
   */
  common: {
    /** The app's name — a wordmark, the same in every locale (not translated). */
    appName: string;
    /** Toast after a save: the group made; with its name; the expense added ({what} = "Dinner · ₹1,200"); edited; queued while offline. */
    groupCreated: string;
    groupCreatedNamed: string;
    expenseAdded: string;
    expenseUpdated: string;
    savedOffline: string;
    back: string;
    /** Screen-reader names of the calculator keypad keys. */
    keypadDelete: string;
    keypadPlus: string;
    keypadMinus: string;
    keypadMultiply: string;
    keypadDivide: string;
    keypadPoint: string;
    /** Spoken name of the amount text field ("Amount 250 INR"). */
    amountField: string;
    /** The way past the door without an account — the Skip pill on the gateway. */
    skip: string;
    /** Generic 'Loading…' — the spoken label a skeleton screen carries. */
    loading: string;
    undo: string;
    close: string;
    cancel: string;
    cancelled: string;
    remindingName: string;
    reminderSent: string;
    markedPaid: string;
    save: string;
    edit: string;
    remove: string;
    delete: string;
    share: string;
    done: string;
    /** Accessibility prefix for a disclosure's info toggle — "About {title}". */
    about: string;
    guest: string;
    name: string;
    yourName: string;
    emailOrPhone: string;
    notFound: string;
    goBack: string;
    ok: string;
    /**
     * A 429 from an edge function, said without a number.
     *
     * The server knows exactly how many seconds are left and sends them in
     * `Retry-After`; these two sentences deliberately do not repeat it. A
     * countdown in a sentence needs plural agreement, and Arabic has six forms
     * where English has two — so a template with `{seconds}` in it is either
     * wrong in Arabic or a plural table for a message nobody should be seeing
     * twice. The client picks between them on the length of the wait.
     */
    tooFastMoment: string;
    tooFastLater: string;
  };
  /** Getting the whole ledger out, in full and for free (ADR-012). */
  exportData: {
    exportFailed: string;
    title: string;
    everythingFree: string;
    noPaywall: string;
    explain: string;
    format: string;
    json: string;
    csv: string;
    pdf: string;
    whatToExport: string;
    allMyGroups: string;
    preparing: string;
    action: string;
    ready: string;
    webNote: string;
    shareTitle: string;
  };
  /**
   * A per-group export to PDF or Excel, reached from the group's ••• menu. A
   * client-side statement built from the local mirror — distinct from the
   * account-wide data export under Settings.
   */
  groupExport: {
    creditUsage: string;
    /** Overflow-menu row + screen title. */
    menu: string;
    title: string;
    intro: string;
    subtitle: string;
    /** The format picker. */
    formatLabel: string;
    pdf: string;
    excel: string;
    pdfHint: string;
    excelHint: string;
    /** The "Include" checklist. */
    includeLabel: string;
    includeBalances: string;
    includeBalancesHint: string;
    includeExpenses: string;
    includeExpensesHint: string;
    includeSettlements: string;
    includeSettlementsHint: string;
    /** Action + busy + success. */
    generate: string;
    preparing: string;
    ready: string;
    shareTitle: string;
    webNote: string;
    /** Shown when this build's native binary predates expo-print. */
    updateNeeded: string;
    exportFailed: string;
    /** Document header + summary band. */
    documentTitle: string;
    generatedOn: string;
    totalSpent: string;
    membersLabel: string;
    expensesLabel: string;
    settlementsLabel: string;
    balancesTitle: string;
    membersTitle: string;
    noneYet: string;
    deletedTag: string;
    footer: string;
    /** Table + sheet column headers. */
    colDate: string;
    colDescription: string;
    colCategory: string;
    colPaidBy: string;
    colAmount: string;
    colParticipants: string;
    colFrom: string;
    colTo: string;
    colMethod: string;
    colStatus: string;
    colMember: string;
    colRole: string;
    colBalance: string;
    colDirection: string;
    colCount: string;
    colDisplay: string;
    colCurrency: string;
    colDeleted: string;
    colJoined: string;
    /** Excel sheet names. */
    sheetSummary: string;
    sheetExpenses: string;
    sheetSettlements: string;
    sheetBalances: string;
    sheetMembers: string;
    /** Summary-sheet field labels. */
    fieldGroup: string;
    fieldType: string;
    fieldCurrency: string;
    fieldGeneratedOn: string;
    fieldMembers: string;
    fieldExpenses: string;
    fieldSettlements: string;
    fieldTotalSpent: string;
    /** Balance directions. */
    owed: string;
    owes: string;
    settled: string;
    /** Roles + ghost standing + booleans. */
    roleAdmin: string;
    roleMember: string;
    notJoined: string;
    yes: string;
    no: string;
    /** Group-type labels, for the header line. */
    types: {
      trip: string;
      home: string;
      event: string;
      friends: string;
      other: string;
    };
    /** Settlement-method labels. */
    methods: {
      upi: string;
      cash: string;
      bank: string;
      other: string;
    };
  };
  /** The three app-icon shortcuts, read on a long-press of the Waves icon. */
  shortcut: {
    add: string;
    scan: string;
    voice: string;
  };
  /** Settings > App updates: is this build running an over-the-air update. */
  otaUpdates: {
    row: string;
    intro: string;
    running: string;
    builtIn: string;
    overTheAir: string;
    channel: string;
    runtime: string;
    check: string;
    checking: string;
    downloading: string;
    upToDate: string;
    upToDateTitle: string;
    current: string;
    latest: string;
    ready: string;
    restart: string;
    failed: string;
    unavailable: string;
    /** The root banner once an update has downloaded in the background. */
    bannerTitle: string;
    bannerBody: string;
    bannerRestart: string;
    bannerRestartA11y: string;
    bannerDismiss: string;
    /** The App updates screen: installed version, store update, improvements. */
    build: string;
    updatedOn: string;
    storeTitle: string;
    storeAvailable: string;
    storeUpdate: string;
    storeCurrent: string;
    improvementsTitle: string;
    improvementsHint: string;
    technical: string;
    updateId: string;
  };
  /** Settings > Pending changes: every queued change, with why it is waiting. */
  pendingChanges: {
    row: string;
    intro: string;
    empty: string;
    created: string;
    attempts: string;
    lastError: string;
    blockedBy: string;
    stuck: string;
    retry: string;
    retryAll: string;
    discard: string;
    discardTitle: string;
    discardBody: string;
    copy: string;
    copied: string;
    headline: PluralForms;
    allSynced: string;
    notSynced: string;
    needsLook: string;
    refusedNote: string;
    waiting: string;
    status: string;
    stuckShort: string;
    copyHint: string;
  };
  dates: {
    title: string;
    upcoming: string;
    addDate: string;
    empty: string;
    inDays: PluralForms;
    today: string;
    yearsAtWork: PluralForms;
    kinds: Record<
      'my_birthday' | 'anniversary' | 'work_anniversary' | 'family_birthday' | 'other',
      string
    >;
    titles: {
      myBirthday: string;
      anniversary: string;
      workAnniversary: string;
      birthdayOf: string;
      other: string;
    };
    actions: { giftCollection: string; setBudget: string; updatePay: string; planBudget: string };
    giftGroupName: string;
    festivals: Record<FestivalId, string>;
    editNew: string;
    editExisting: string;
    name: string;
    namePlaceholder: string;
    day: string;
    month: string;
    sinceYear: string;
    privacyMine: string;
    privacyFamily: string;
    shareLabel: string;
    shareComing: string;
    save: string;
    remove: string;
    festivalsTitle: string;
    festivalsHint: string;
    heroTitle: string;
    heroHint: string;
    notifTitle: string;
    reminder: {
      from: string;
      notThisTime: string;
      birthday: PluralForms;
      anniversary: PluralForms;
      work: PluralForms;
      named: PluralForms;
      today: { birthday: string; anniversary: string; work: string; named: string };
      ask: { birthday: string; anniversary: string; work: string; named: string };
    };
  };
  recent: {
    title: string;
    intro: string;
    countLabel: string;
    /** `{count}` interpolated with the chosen size. */
    countOption: string;
    watchHint: string;
  };
  /** Light, dark, or follow the phone. */
  theme: {
    title: string;
    light: string;
    dark: string;
    lightHint: string;
    darkHint: string;
    /** "Currently {scheme}" — the phone's own setting, on the follow-phone row. */
    currently: string;
    /** Settings-row subtitle when following the phone. */
    followingPhone: string;
    footnote: string;
  };
  /** The scene behind the Home and Personal heroes, and its picker. */
  heroScene: {
    title: string;
    auto: string;
    autoHint: string;
    footnote: string;
    names: Record<HomeHero, string>;
    hints: Record<HomeHero, string>;
  };
  /** Which networks sync may use, and what the banner says while it waits. */
  twoStep: {
    row: string;
    rowHint: string;
    title: string;
    bannerVerify: string;
    bannerVerifyGeneric: string;
    wrongCode: string;
    locked: string;
    updateWaves: string;
    tryLater: string;
    checkFailed: string;
    verified: string;
    verifyFirst: string;
    newPhoneTitle: string;
    newPhoneBody: string;
    codeLabel: string;
    continue: string;
    checkAgain: string;
    confirmPrompt: string;
    showCode: string;
    yourCode: string;
    newCodeIn: string;
    codeHint: string;
    authenticatorTitle: string;
    authenticatorOn: string;
    authenticatorSteps: string;
    copyKey: string;
    copied: string;
    openAuthenticator: string;
    noAuthenticatorApp: string;
    confirm: string;
    addAuthenticator: string;
    replaceAuthenticator: string;
    requireTitle: string;
    requireHint: string;
    requireConfirmTitle: string;
    requireConfirmBody: string;
    requireConfirmOld: string;
    requireOn: string;
    requireOffTitle: string;
    requireOffBody: string;
    requireOff: string;
    peopleTitle: string;
    approve: string;
    decline: string;
    approveTitle: string;
    declineTitle: string;
    approveBody: string;
    declineBody: string;
    resetTitle: string;
    resetBody: string;
    reset: string;
    newPhoneRow: string;
    memberOn: string;
    moreFor: string;
  };
  sync: {
    refusal: {
      twoStep: string;
      companyGroup: string;
      adminOnly: string;
      notMember: string;
      archived: string;
      notFound: string;
      conflict: string;
      guestExpired: string;
      memberLeft: string;
      companySlot: string;
      generic: string;
    };
    title: string;
    wifi: string;
    wifiHint: string;
    cellular: string;
    cellularHint: string;
    both: string;
    bothHint: string;
    footnote: string;
    /** Screen-reader suffix on the chosen network row ("Wi‑Fi, selected"). */
    selected: string;
    /** Banner while holding the queue for Wi‑Fi. */
    waitingWifi: string;
    /** Banner while holding the queue for mobile data. */
    waitingCellular: string;
    discardTitle: string;
    discardBody: string;
    stuckExplain: string;
    /** Screen-reader hint on the header's red sync mark, which opens the
     *  account-wide banner carrying retry and discard. */
    openDetail: string;
  };
  /** The app lock, the delay before it asks again, and the way out. */
  spacePrivacy: {
    lockOfferTitle: string;
    lockOfferBody: string;
    lockOfferYes: string;
    lockOfferNo: string;
    onlyMeTitle: string;
    onlyMeHint: string;
    savedToPersonal: string;
    aiConsentTitle: string;
    aiConsentBody: string;
    aiConsentStrip: string;
    aiConsentAllow: string;
    aiConsentNotNow: string;
    aiDeclined: string;
  };
  lock: {
    subtitle: string;
    requireShort: string;
    requireHint: string;
    askAgainShort: string;
    reopenShort: string;
    footnoteShort: string;
    title: string;
    requireBiometrics: string;
    appLock: string;
    askTitle: string;
    askYes: string;
    askFingerprint: string;
    askFace: string;
    unlockPrompt: string;
    unlockFallback: string;
    turnOnPrompt: string;
    turnOffPrompt: string;
    askFaceAndroid: string;
    askPasscode: string;
    unsupported: string;
    allowScreenshots: string;
    allowScreenshotsHint: string;
    askAgainAfter: string;
    graceImmediate: string;
    graceSeconds: PluralForms;
    graceMinutes: PluralForms;
    signOut: string;
    signOutQuestion: string;
    signOutGuestWarning: string;
    signOutReassure: string;
    staySignedIn: string;
    learnMore: string;
    learnTitle: string;
    learnTransit: string;
    learnRest: string;
    learnLimits: string;
    accountTitle: string;
    accountSub: string;
    email: string;
    phone: string;
    verified: string;
    addContact: string;
    devicesSub: string;
    activeNow: string;
    seeAll: string;
    dataTitle: string;
    dataSub: string;
    backupOn: string;
    backupNever: string;
    hideAmounts: string;
    hideAmountsHint: string;
    deleteRow: string;
    deleteHint: string;
  };
  /** Home's reminder for a permission that is off and matters (`lib/permissionReminders`). */
  /** The Speak widget intro sheet (`components/widgetIntro`) and its Settings row. */
  widgetIntro: {
    title: string;
    body: string;
    addWidget: string;
    notNow: string;
    dontShowAgain: string;
    done: string;
    stepsTitle: string;
    stepsAndroid: readonly string[];
    stepsIos: readonly string[];
    /** What the person says in the film. */
    spoken: string;
    /** The expense row the film saves. */
    rowTitle: string;
    filmLabel: string;
    settingsRow: string;
    settingsHint: string;
  };
  permissionReminder: {
    notifications: { title: string; body: string; missing: string };
    location: { title: string; body: string; missing: string };
    mic: { title: string; body: string; missing: string };
    turnOn: string;
    openSettings: string;
  };
  /** The page shown for a link the app has no screen for. */
  lostPage: {
    title: string;
    body: string;
    action: string;
  };
  /** The wall in front of the two things a guest account cannot hold: the
   *  private ledger and the bank-message reader. Both keep their data under an
   *  identity (the ledger syncs to the server, owner-only, not end-to-end
   *  encrypted; bank messages stay on this phone) a guest has no way back into, so the honest answer
   *  is to ask for one before either is opened, not after. */
  signInWall: {
    title: string;
    /** Why the private ledger asks. */
    personalBody: string;
    /** The way out: linking an email or a phone to this guest account. */
    cta: string;
  };
  /** The sheet behind Sign out: what leaves the phone with the account, and
   *  the two things you can do about it before you go. */
  signOutSheet: {
    /** Callout title above the guest warning in `lock.signOutGuestWarning`. */
    guestTitle: string;
    /** "Signed in as {email}" — the line under the sheet's title, so the
     *  account being left is named rather than assumed. Omitted for a guest,
     *  who has no address. */
    signedInAs: string;
    /** Said when the queue is empty and every photo has been sent. Scoped to
     *  the ledger on purpose: the backup-key row can appear beside it, and a
     *  reassurance that claimed *everything* comes back would then contradict
     *  the line right under it. */
    allSafeBody: string;
    /** Said when something on this device has not reached the account. It
     *  points at the rows below it, so it must never be shown without them. */
    atRiskBody: string;
    /** The rows under that line. `otherUnsent` counts queued changes to shared
     *  groups (its detail line names them), `personalUnsent` the private
     *  records on the Personal tab, `refused` the ones the server turned down,
     *  which will never go on their own, `receiptsUnsent` the photos still only
     *  on the phone, and `draftsUnsent` the forms somebody had started but
     *  never submitted — those live in the drafts table, which the sign-out
     *  wipe deletes. */
    otherUnsent: PluralForms;
    personalUnsent: PluralForms;
    refused: PluralForms;
    /** Why a refusal is not waiting for a better signal. */
    refusedHint: string;
    /** Shown on the door after the server ended this phone's session. */
    sessionLost: string;
    receiptsUnsent: PluralForms;
    draftsUnsent: PluralForms;
    /** Drafts made from bank messages. They never sync, so this phone holds
     *  the only copy and sign-out deletes it. */
    smsDraftsOnPhone: PluralForms;
    /** The backup recovery key, which this device holds and sign-out forgets.
     *  Not part of the unsent work: it is lost even when everything has synced,
     *  so its row is shown whether or not anything is queued. */
    backupKeyTitle: string;
    backupKeyWarning: string;
    /** Shown when nothing can be sent right now — offline, or on a connection
     *  the sync setting does not allow. */
    offlineHint: string;
    syncNow: string;
    syncing: string;
    /** Sending finished with something still queued. */
    syncFailed: string;
    /** Writes everything on the device to a file and opens the share sheet. */
    copyNow: string;
    copying: string;
    copyFailed: string;
    /** Said beside the copy button when receipt photos are unsent: the file is
     *  JSON and does not carry image bytes. */
    copyExcludesPhotos: string;
    /** "Saved {file}" — `{file}` is the file name. */
    copySaved: string;
    /** Title on the system share sheet. */
    copyShareTitle: string;
  };
  /** The devices screen and the free-tier two-device cap. */
  /** The connected-apps screen: AI assistants authorised over OAuth, and revoking them. */
  connectedApps: {
    title: string;
    row: string;
    rowHint: string;
    /** The Settings row's hint once the list has loaded: how many are connected. */
    rowCount: PluralForms;
    rowNone: string;
    intro: string;
    connectedOn: string;
    disconnect: string;
    confirmTitle: string;
    confirmBody: string;
    disconnected: string;
    couldNotDisconnect: string;
    emptyTitle: string;
    emptyBody: string;
    emptyLink: string;
    scopeProfile: string;
    scopeEmail: string;
    scopePhone: string;
    scopeOther: string;
    unnamed: string;
  };
  devices: {
    couldNotSignOut: string;
    signedOutElsewhere: string;
    title: string;
    subtitle: string;
    infoFree: string;
    infoPaid: string;
    infoBody: string;
    learnMore: string;
    learnTitle: string;
    learnBody: string;
    activeTitle: string;
    otherTitle: string;
    sortBy: string;
    sortLast: string;
    sortName: string;
    addDevice: string;
    addTitle: string;
    addBody: string;
    signOutAllTitle: string;
    thisDevice: string;
    signedOut: string;
    lastActive: string;
    signOutOthers: string;
    eraseOthers: string;
    eraseOthersHint: string;
    signOutOthersHint: string;
    signedOutOthers: PluralForms;
    onlyThisDevice: string;
    historyNote: string;
    row: string;
    rowHint: string;
    gateTitle: string;
    /** The count strip in the gate: how many are signed in against the cap. */
    gateCount: string;
    /** The count card: "{active} devices", "{limit} allowed", and the sentence under them. */
    gateDevices: string;
    gateAllowed: string;
    gateDetail: string;
    gateBody: string;
    gateAction: string;
    gateDismiss: string;
  };
  yourData: {
    title: string;
    rowHint: string;
    exportSection: string;
    importSection: string;
    exportHint: string;
    importHint: string;
  };
  /** The account screen and its three faces. */
  account: {
    facePaying: string;
    faceSettings: string;
    /** The app's own settings, named apart from a business's settings where both are offered. */
    appSettings: string;
    faceMore: string;
    nothingSettledYet: string;
    saved: string;
    displayName: string;
    /** One line in the name editor: who sees it. */
    displayNameHint: string;
    /** The heading over the account list. */
    detailsTitle: string;
    /** One line in the address editor: why it is asked for. */
    addressHint: string;
    regionTitle: string;
    currencyLabel: string;
    currencyFromCountry: string;
    currencyChosen: string;
    countryRequired: string;
    addressTitle: string;
    addressOptional: string;
    addressPlaceholder: string;
    you: string;
    guestAccount: string;
    guestAccountBody: string;
    addYourDetails: string;
    /** Title of the sheet that changes your profile photo. */
    updatePhoto: string;
    /** The line under it: the sheet offers ways to add one. */
    updatePhotoBody: string;
    chooseNewPhoto: string;
    /** Take a new one with the camera, rather than picking a saved one. */
    takeNewPhoto: string;
    /** Pick one already on the phone. */
    chooseFromLibrary: string;
    /** Take the current photo away, leaving initials. */
    removePhoto: string;
    howPeoplePayYou: string;
    yourRailDetails: string;
    handleWrong: string;
    railLinkNote: string;
    railManualNote: string;
    nothingToAdd: string;
    sectionAccount: string;
    sectionHelp: string;
    sectionPreferences: string;
    sectionSecurity: string;
    sectionData: string;
    sectionBackup: string;
    contactUs: string;
    suggestFeature: string;
    proHint: string;
    aiKeysRow: string;
    aiKeysHint: string;
    planRow: string;
    upgradeHint: string;
    yourAccount: string;
    yourAccountHint: string;
    finishTitle: string;
    finishName: string;
    finishNameHint: string;
    finishPhoto: string;
    finishPhotoHint: string;
    finishContact: string;
    finishContactHint: string;
    finishCountry: string;
    finishCountryHint: string;
    finishPayment: string;
    finishPaymentHint: string;
    notifications: string;
    notificationsHint: string;
    importSplitwise: string;
    themeRow: string;
    purposesRow: string;
    purposesFootnote: string;
    dollarRow: string;
    dollarAsk: string;
    dollarFootnote: string;
    languageFollowingPhone: string;
    languageRestartHint: string;
    languageRestartHintBack: string;
    restartTitle: string;
    restartNow: string;
    restartBannerMirror: string;
    restartNowMirror: string;
    restartNowUnmirror: string;
    restartBannerUnmirror: string;
    languageFooterNote: string;
    lockNoBiometrics: string;
    lockOn: string;
    lockOff: string;
    signOutGuestHint: string;
    signOutHint: string;
  };
  /** Bring your own model key — held on the device, used on your own account. */
  aiKeys: {
    title: string;
    intro: string;
    onDevice: string;
    keyLabel: string;
    getKey: string;
    test: string;
    testing: string;
    valid: string;
    invalid: string;
    unreachable: string;
    saved: string;
    /** Shown when a keystore read or write fails — never the raw error. */
    storeError: string;
    /** Badge on the one connected provider. */
    configured: string;
    /** Badge when the connected key is switched off. */
    pausedBadge: string;
    /** Small-caps label above the provider picker. */
    chooseProvider: string;
    /** The single-key rule, said once near the picker. */
    oneKey: string;
    /** Shown when the picked provider is not the connected one; {provider} is the connected one. */
    replaceNote: string;
    removeConfirmTitle: string;
    removeConfirmBody: string;
    /** The access line: paid, on your own key, or off until one of those. */
    accessPaid: string;
    accessByok: string;
    /** Key present but switched off. */
    accessPaused: string;
    /** Key on but the token ceiling is reached. */
    accessOverlimit: string;
    accessLocked: string;
    footnote: string;
    /** The connected key's controls. */
    useKey: string;
    modelLabel: string;
    limitLabel: string;
    noLimit: string;
    /** '{used}' tokens spent, no ceiling. */
    usedTokens: string;
    /** '{used}' of '{limit}' tokens spent. */
    usedOfLimit: string;
    resetUsage: string;
  };
  /** The assistant's own chrome: intro card, Free teaser, typed composer. */
  assistant: {
    introBody: string;
    introAction: string;
    /** `{question}` is one of the teaser questions below. */
    teaserLine: string;
    teaserPlace: string;
    teaserReceipt: string;
    teaserPayment: string;
    teaserCta: string;
    teaserDismiss: string;
    composerPlaceholder: string;
    composerLabel: string;
    composerSend: string;
    composerTypeInstead: string;
    composerUseMic: string;
    proSheetTitle: string;
    proSheetBody: string;
    proSheetCta: string;
    proSheetLater: string;
    planRowTitle: string;
    planRowPill: string;
    personalScope: string;
    openPersonalAssistant: string;
    completeRow: string;
    completeRowHint: string;
    completeSheetTitle: string;
    completePaid: string;
    completePlace: string;
    completeAdd: string;
    /** The 4th "Try saying…" example, in quotes like its siblings. */
    tryWhoOwes: string;
  };
  companyActivity: {
    title: string;
    you: string;
    youObj: string;
    all: string;
    money: string;
    attendance: string;
    tasks: string;
    people: string;
    vendors: string;
    today: string;
    yesterday: string;
    showOlder: string;
    subtitle: string;
    searchActivity: string;
    filter: string;
    empty: string;
    statusPresent: string;
    statusHalf: string;
    statusAbsent: string;
    expense: string;
    expenseFor: string;
    allowance: string;
    allowanceFor: string;
    advance: string;
    wages: string;
    reimbursed: string;
    cashReturned: string;
    companyPaid: string;
    approved: string;
    rejected: string;
    attendanceOne: string;
    attendanceMany: string;
    taskAssigned: string;
    taskDone: string;
    taskBlocked: string;
    joined: string;
    joinedManager: string;
    added: string;
    markedNotEmployed: string;
    left: string;
    vendorBill: string;
    vendorBillPending: string;
    vendorBillRejected: string;
    vendorPayment: string;
    vendorAdvance: string;
    vendorReceived: string;
    estimateCreated: string;
    billCreated: string;
    billPaid: string;
    /** Short bold title per row; the sentence goes underneath. */
    heads: Readonly<Record<ActivityText, string>>;
    /** The pill beside each day: "3 activities". */
    dayCount: PluralForms;
  };
  companyDocs: {
    title: string;
    estimate: string;
    bill: string;
    all: string;
    estimates: string;
    bills: string;
    unpaid: string;
    syncing: string;
    draft: string;
    sent: string;
    accepted: string;
    declined: string;
    part_paid: string;
    paid: string;
    newEstimate: string;
    newBill: string;
    customer: string;
    phone: string;
    date: string;
    description: string;
    qty: string;
    rate: string;
    amount: string;
    addItem: string;
    removeItem: string;
    discount: string;
    notes: string;
    subtotal: string;
    total: string;
    payments: string;
    amountLeft: string;
    dueDate: string;
    noDueDate: string;
    overdue: string;
    dueOn: string;
    remind: string;
    markReceived: string;
    upiTitle: string;
    upiScan: string;
    upiCopy: string;
    upiShare: string;
    upiAdd: string;
    billTo: string;
    estimateFor: string;
    recordPayment: string;
    sharePdf: string;
    convert: string;
    edit: string;
    delete: string;
    save: string;
    empty: string;
    notFound: string;
    linkedBill: string;
    linkedEstimate: string;
    footer: string;
    nameError: string;
    itemsError: string;
    itemError: string;
    tax: string;
    addTax: string;
    taxName: string;
    taxRate: string;
    removeTax: string;
    taxNumber: string;
    taxError: string;
    discountError: string;
    totalError: string;
    below_paidError: string;
    paymentNotRecorded: string;
    amountError: string;
    overError: string;
    failed: string;
    deleteTitle: string;
    deleteBody: string;
    unpaidTotal: string;
    searchLabel: string;
    searchPlaceholder: string;
    addLabel: string;
    docsCount: string;
    billsCount: string;
    noDocsTitle: string;
    noDocsBody: string;
    createBill: string;
    createEstimate: string;
    noMatch: string;
    billSubtitle: string;
    estimateSubtitle: string;
    selectCustomer: string;
    pickClient: string;
    billDate: string;
    currency: string;
    itemsCount: string;
    rateEach: string;
    notesOptional: string;
    paymentStatus: string;
    saveShare: string;
    createdBy: string;
    acceptedBy: string;
    declinedBy: string;
    activity: string;
    nextAction: string;
    add: string;
    duplicate: string;
    print: string;
    markSent: string;
    paymentEvt: string;
    viewAll: string;
    showLess: string;
    editEstimate: string;
    editBill: string;
    saveChanges: string;
    preview: string;
    estimateNo: string;
    billNo: string;
    status: string;
    detailsTitle: string;
  };
  company: {
    attendanceTitle: string;
    attendanceMine: string;
    attendanceEmpty: string;
    attendancePresent: string;
    attendanceHalf: string;
    attendanceAbsent: string;
    attendanceMarkAll: string;
    approveAllShown: string;
    approveAllTitle: string;
    approveAllSkipped: string;
    approvedMany: string;
    reviewedMany: string;
    sentToReview: string;
    rejectedOne: string;
    swipeApprove: string;
    swipeReject: string;
    attendancePresentCount: string;
    earnedWeekDays: string;
    earnedWeekHours: string;
    shareSlip: string;
    payslipTitle: string;
    payslipEmployee: string;
    payslipPeriod: string;
    payslipPaidOn: string;
    payslipDays: string;
    payslipWages: string;
    payslipAllowances: string;
    payslipGross: string;
    payslipAdvanceCut: string;
    payslipDeductions: string;
    payslipNet: string;
    payslipPaidNow: string;
    payslipStillDue: string;
    payslipFooter: string;
    attendanceTotal: string;
    attendanceDaily: string;
    attendanceWeekly: string;
    attendanceMonthly: string;
    attendanceSearch: string;
    attendanceDepartment: string;
    workToday: string;
    attendanceNote: string;
    attendanceNotePlaceholder: string;
    attendanceHalfDay: string;
    attendanceMark: string;
    attendanceClear: string;
    attendanceVsYesterday: string;
    attendanceFilters: string;
    attendanceStatus: string;
    attendanceNotMarked: string;
    attendancePickDate: string;
    attendanceMore: string;
    attendanceDailyView: string;
    attendanceWeeklyView: string;
    attendanceMonthlyView: string;
    attendanceSetStatus: string;
    attendanceMarkAllAbsent: string;
    attendanceOnLeave: string;
    attendanceLeaveApplied: string;
    attendanceLeave: string;
    attendanceSaving: string;
    attendanceMember: string;
    attendanceMarkHoliday: string;
    attendanceHolidayEdit: string;
    attendancePrevious: string;
    attendanceNext: string;
    attendanceSaved: string;
    attendanceOverwriteTitle: string;
    attendanceOverwriteBody: string;
    attendanceNoMatch: string;
    attendanceNoMatchBody: string;
    attendanceClearFilters: string;
    attendanceMarkShownBody: string;
    attendanceTasks: PluralForms;
    attendanceSubtitle: PluralForms;
    attendanceSummary: PluralForms;
    attendancePreviousMonth: string;
    attendanceNextMonth: string;
    tabDetails: string;
    editEmployee: string;
    changeEmploymentType: string;
    deleteEmployee: string;
    deleteEmployeeTitle: string;
    deleteEmployeeBody: string;
    deleteHasHistory: string;
    statusActive: string;
    attendanceMonthTitle: string;
    daysPresent: string;
    daysPresentIn: string;
    viewReport: string;
    viewFullAttendance: string;
    birthdayJoining: string;
    addBirthdayJoining: string;
    joiningDate: string;
    detailPhone: string;
    detailEmail: string;
    detailMileage: string;
    workTitle: string;
    departments: string;
    department: string;
    departmentNone: string;
    departmentAdd: string;
    departmentRename: string;
    departmentRemove: string;
    departmentActions: string;
    departmentNameError: string;
    departmentsNone: string;
    departmentOwner: string;
    departmentEmpty: string;
    /** Remove a department that still has people: what happens to them. {name} is the department. */
    departmentRemoveBody: PluralForms;
    workSubtitle: string;
    workSearch: string;
    workTotal: string;
    workAllTasks: string;
    workDueToday: string;
    workCompleted: string;
    workInProgress: string;
    workPending: string;
    workAll: string;
    workMineTasks: string;
    workTeam: string;
    workFilter: string;
    workTime: string;
    workNoTime: string;
    workMine: string;
    workEmpty: string;
    workByDate: string;
    workByPerson: string;
    workByStatus: string;
    workOverdue: string;
    workPriority: string;
    workPrioNormal: string;
    workPrioUrgent: string;
    workPrioVeryUrgent: string;
    workLateOn: string;
    workOpenN: string;
    workDoneN: string;
    workSiteFilter: string;
    workNoTasks: string;
    workNoTasksHint: string;
    workNoMatch: string;
    workNoneForYou: string;
    workShowTeam: string;
    workBlockedInTeam: string;
    workExport: string;
    workExportRange: string;
    workThisWeek: string;
    workThisMonth: string;
    workCustom: string;
    workFrom: string;
    workTo: string;
    workReportType: string;
    workRepList: string;
    workRepPerson: string;
    workRepSite: string;
    workRepOverdue: string;
    workExportSub: string;
    /** Under the title of the business statement export. */
    exportStatementSub: string;
    exportPayments: string;
    exportTasks: string;
    workFileFormat: string;
    workGenerate: string;
    workRepListSub: string;
    workRepPersonSub: string;
    workRepSiteSub: string;
    workRepOverdueSub: string;
    workColNumber: string;
    workColTitle: string;
    workColDate: string;
    workColStatus: string;
    workColOpen: string;
    workColTotal: string;
    workCompletion: string;
    workDaysLate: string;
    workProBadge: string;
    workAdd: string;
    workEdit: string;
    workTitleField: string;
    workPerson: string;
    workSite: string;
    workNoSite: string;
    workTodo: string;
    workDoing: string;
    workDone: string;
    workHeaderSub: string;
    workTasksN: string;
    workBlocked: string;
    workReason: string;
    workNote: string;
    workDue: string;
    workNotesOptional: string;
    workDueDate: string;
    workDueTime: string;
    workRepeat: string;
    workRemove: string;
    workStatus: string;
    workUpdateStatus: string;
    workAddNote: string;
    workPreviousDay: string;
    workNextDay: string;
    workSeeAll: string;
    workSaveError: string;
    taskDescription: string;
    taskDescriptionHint: string;
    taskAssignTo: string;
    taskResponsible: string;
    taskHelpers: string;
    taskHelpersNone: string;
    taskHelpersMax: string;
    taskAssignTitle: string;
    taskAssignN: string;
    workAlsoOn: string;
    taskPeople: PluralForms;
    taskDeadline: string;
    taskPhotoLabel: string;
    taskAddPhoto: string;
    taskVoiceTitle: string;
    taskVoiceBody: string;
    taskSave: string;
    taskNeedTitle: string;
    taskNeedPeople: string;
    taskBadDay: string;
    taskPhotoFailed: string;

    tab: string;
    listTitle: string;
    listSubtitle: string;
    currentCompany: string;
    myStatement: string;
    summary: string;
    employees: string;
    invite: string;
    addEntry: string;
    periodMonth: string;
    periodLast: string;
    periodAll: string;
    balance: string;
    companyOwesYou: string;
    youOweCompany: string;
    settled: string;
    companyOwesName: string;
    nameOwesCompany: string;
    companyOwesAll: string;
    employeesOweAll: string;
    owedTo: string;
    owedBy: string;
    addEmployee: string;
    addEmployeeBody: string;
    employeeId: string;
    employeeIdOptional: string;
    addEmployeeId: string;
    employeeIdTaken: string;
    fromPastCompany: string;
    fromPastCompanyBody: string;
    pastSearch: string;
    pastEmpty: string;
    pastAddSelected: string;
    pastFrom: string;
    pastLoadFailed: string;
    welcomeEmployee: string;
    welcomeAdmin: string;
    brought: string;
    expenses: string;
    bata: string;
    advances: string;
    wages: string;
    paidOut: string;
    returned: string;
    byCategory: string;
    entries: string;
    none: string;
    noEmployees: string;
    /** Empty People tab for a new company: title and one helper line above Add employee. */
    noEmployeesTitle: string;
    noEmployeesHelper: string;
    pending: string;
    rejected: string;
    kExpense: string;
    kAllowance: string;
    kAdvance: string;
    kWages: string;
    kWriteoff: string;
    leaveCompanyOwes: string;
    leaveTheyOwe: string;
    leaveAllSettled: string;
    leaveSettleNow: string;
    leaveWriteOff: string;
    leaveWriteOffTitle: string;
    leaveWriteOffBody: string;
    undoReasonLabel: string;
    leaveWriteOffConfirm: string;
    leaveReasonTitle: string;
    leaveReasonResigned: string;
    leaveReasonJobOver: string;
    leaveReasonRemoved: string;
    leaveReasonAbsconded: string;
    leaveReasonDeceased: string;
    leaveReasonOther: string;
    writeoffTooHigh: string;
    undoPayment: string;
    undoTitle: string;
    undoBody: string;
    undoDone: string;
    undoLaterDepends: string;
    undoNotAllowed: string;
    undoReasonRequired: string;
    undoFailed: string;
    restoreTitle: string;
    restoreHint: string;
    salaryPayment: string;
    tabOverview: string;
    overviewTasks: string;
    tabManagers: string;
    tabBudgets: string;
    tabPayments: string;
    tabMyTeam: string;
    barPeople: string;
    barPending: string;
    barMore: string;
    barTeam: string;
    teamTabTasks: string;
    moreBudgets: string;
    moreStatements: string;
    moreRules: string;
    agentsTitle: string;
    agentsAllow: string;
    agentsAllowHint: string;
    agentsApproval: string;
    agentsApprovalHint: string;
    agentsConnected: string;
    agentsEmpty: string;
    agentsActivity: string;
    agentsActivityEmpty: string;
    agentsRevoke: string;
    agentsActions: string;
    agentsLastUsed: string;
    agentsNeverUsed: string;
    companyRulesTitle: string;
    moreSettings: string;
    moreSettingsHint: string;
    tileCurrency: string;
    tileDetails: string;
    tileBranding: string;
    tileBrandingHint: string;
    pendingNone: string;
    pendingNoneBody: string;
    pendingVendorBills: string;
    pendingUnpaidBills: string;
    pendingBlockedTasks: string;
    pendingUnmarked: string;
    countsLine: string;
    teamLine: string;
    pillOwner: string;
    /** Employee and manager views: the section listing the company owners, and the line under each name. */
    ownersTitle: string;
    ownersHint: string;
    statOwes: string;
    statPending: string;
    statPaidMonth: string;
    statVsLast: string;
    statAdvances: string;
    statEmployeesN: string;
    qaInvite: string;
    qaHierarchy: string;
    qaBudgets: string;
    qaRecord: string;
    qaAddReminder: string;
    overviewActiveToday: string;
    overviewPresent: string;
    overviewAbsent: string;
    overviewUnmarked: string;
    ovBell: string;
    overviewOnLeave: string;
    ovAttendance: string;
    ovPickDate: string;
    ovVsLast: string;
    ovTaskDone: string;
    ovEscAdvance: string;
    ovEscExpense: string;
    ovEscPool: string;
    ovEscBill: string;
    ovEscAbsent: string;
    ovEscBlocked: string;
    ovAgoNow: string;
    ovAgoMin: string;
    ovAgoHour: string;
    ovAgoDay: string;
    ovAllClearBody: string;
    ovAttention: string;
    ovTodayOverview: string;
    ovPresentOf: string;
    ovAllMarked: string;
    ovMarkAttendance: string;
    ovComingUp: string;
    ovOverdue: string;
    ovBlocked: string;
    ovPendingPayments: string;
    ovNothingToPay: string;
    ovNoPaymentsYet: string;
    ovNoAdvancesOut: string;
    ovPayrollRun: string;
    ovPaidMonth: string;
    ovAdvances: string;
    ovCrore: string;
    ovAllClear: string;
    ovPaymentsPendingN: PluralForms;
    ovAttendanceToday: string;
    ovSeeAll: string;
    ovEmptyTitle: string;
    ovEmptyBody: string;
    ovEditLayout: string;
    ovLayoutHint: string;
    ovResetLayout: string;
    ovHiddenCards: string;
    ovHideCard: string;
    ovAddCard: string;
    ovMoveUp: string;
    ovMoveDown: string;
    ovReorderCard: string;
    ovAlwaysFirst: string;
    ovCardAttendance: string;
    ovCardMoney: string;
    ovCardAttention: string;
    ovCardUpcoming: string;
    ovCardActivity: string;
    ovCardBudget: string;
    ovCardStats: string;
    ovCardQuick: string;
    ovCardWorkday: string;
    ovCardTeam: string;
    greetMorning: string;
    greetAfternoon: string;
    greetEvening: string;
    ovGlance: string;
    ovTilePayments: string;
    ovTileTasks: string;
    ovTileAdvances: string;
    ovNeedBlockedN: PluralForms;
    ovNeedApproveN: PluralForms;
    ovNeedTotal: string;
    ovNeedOverdueN: PluralForms;
    ovNeedDue: string;
    ovCardGlance: string;
    ovCardNeeds: string;
    ovCardMoneyActions: string;
    ovCardComingUp: string;
    ovCdTasksN: PluralForms;
    ovCdThisWeek: string;
    ovCdApprovalsN: PluralForms;
    ovCdWaiting: string;
    ovAddBill: string;
    ovCreateInvoice: string;
    overviewNoOwes: string;
    overviewNoPaid: string;
    overviewNoAdvances: string;
    qaAddTask: string;
    tkAll: string;
    tkLater: string;
    tkCompleted: string;
    tkScheduled: string;
    tkNext: string;
    tkQuick: string;
    tkUpload: string;
    tkAddClient: string;
    tkAddVendor: string;
    tkSites: PluralForms;
    tkMore: string;
    tkNone: string;
    tkMenu: string;
    tkViewAll: string;

    tasksCount: PluralForms;
    attHalfDay: string;
    attNotMarked: string;
    noBudgetSet: string;
    employmentType: string;
    empTypeFullTime: string;
    empTypePartTime: string;
    empTypeContractor: string;
    empTypeNone: string;
    qaAddEmployee: string;
    searchEmployees: string;
    filterEmployees: string;
    peopleSortName: string;
    peopleShowAdmins: string;
    empFilterAll: string;
    viewStatement: string;
    notEmployed: string;
    markNotEmployed: string;
    markEmployed: string;
    employmentHint: string;
    employmentDate: string;
    employmentNote: string;
    employmentPool: string;
    employmentIdTaken: string;
    employmentBlocked: string;
    employmentDenied: string;
    employmentFailed: string;
    employmentInvalidDate: string;
    employeeIdInUseBy: string;
    restoreWithoutId: string;
    pickNewId: string;
    newEmployeeId: string;
    employeeOptions: string;
    noEmployeesMatch: string;
    qaAdvance: string;
    qaAsk: string;
    promoTitle: string;
    promoBody: string;
    hierTitle: string;
    viewAll: string;
    ownersControl: string;
    nameYou: string;
    needsOtherOwner: string;
    secondOwnerTitle: string;
    secondOwnerHint: string;
    secondOwnerFrom: string;
    secondOwnerFromHint: string;
    voiceAdd: string;
    voiceCurrency: string;
    voiceNotYet: string;
    voicePendingNone: string;
    voicePendingReview: string;
    voicePendingMine: string;
    voiceEntryCard: string;
    voiceAttendanceCard: string;
    voiceWhenToday: string;
    voiceWhenYesterday: string;
    voiceAskAmount: string;
    voiceAskWho: string;
    voiceAskUnknown: string;
    voiceAskWhich: string;
    voiceOwnerOnly: string;
    voiceConfirm: string;
    voiceSaved: string;
    voiceSpendAll: string;
    voiceSpendAllCat: string;
    voiceSpendMine: string;
    voiceSpendMineCat: string;
    voiceSpendNone: string;
    voiceSpendTop: string;
    paymentSettings: string;
    dailyRateHint: string;
    mileageRateHint: string;
    policiesHint: string;
    recordPayment: string;
    recordPaymentBody: string;
    totalPaid: string;
    totalPending: string;
    paymentsSubtitle: string;
    recentTransactions: string;
    viewPending: string;
    addExpenseAction: string;
    recordBill: string;
    advanceTo: string;
    paymentTo: string;
    paymentFrom: string;
    wagesTo: string;
    cashReturnedBy: string;
    expandNamed: string;
    collapseNamed: string;
    expandAll: string;
    collapseAll: string;
    payWagesBody: string;
    gaveMoneyBody: string;
    recentPayments: string;
    paymentsNoneBody: string;
    addSiteBody: string;
    budgetsNone: string;
    budgetsNoneBody: string;
    setBudget: string;
    setBudgetBody: string;
    assignManager: string;
    assignManagerBody: string;
    trackSpending: string;
    trackSpendingBody: string;
    createBudget: string;
    phoneOptional: string;
    emailOptional: string;
    fullNameRequired: string;
    phoneHelper: string;
    emailHelper: string;
    roleEmployee: string;
    nameAloneBody: string;
    fromContacts: string;
    fromContactsBody: string;
    budgetPerMonth: string;
    teamCount: string;
    recentTitle: string;
    recentNone: string;
    yourBudget: string;
    givenOut: string;
    budgetLeft: string;
    budgetAdjusted: string;
    askTitle: string;
    askSent: string;
    budgetRequests: string;
    managersNone: string;
    paymentsNone: string;
    yourManager: string;
    yourOwners: string;
    wagesThisMonth: string;
    spentLabel: string;
    advancesLabel: string;
    termAdvanceBody: string;
    termBataBody: string;
    termPendingBody: string;
    myEntries: string;
    statusPending: string;
    statusOkTag: string;
    statusPaid: string;
    switchCompany: string;
    employeeCount: PluralForms;
    managerCount: PluralForms;
    ownerCount: PluralForms;
    overallControl: string;
    switchCompanyBody: string;
    createCompanyNew: string;
    newTitle: string;
    /** New group link to the company create screen, for people about to make a "Company 1" group. */
    forWork: string;
    createCompany: string;
    nameLabel: string;
    /** The settings edit sheet, for a business. */
    editBusiness: string;
    businessDescription: string;
    businessDescriptionPlaceholder: string;
    namePlaceholder: string;
    manageCompanies: string;
    companySettings: string;
    /** Group settings, for a business: the exit menu, its dialogs and the actions section say "business", not "group". */
    bizActions: string;
    bizMuteSub: string;
    bizArchive: string;
    bizArchiveQuestion: string;
    bizArchiveBody: string;
    bizLeave: string;
    bizLeaveHint: string;
    bizLeaveQuestion: string;
    bizLeaveBody: string;
    bizDelete: string;
    bizDeleteQuestion: string;
    reportsToOwners: string;
    allocateNow: string;
    menuExport: string;
    gaveMoney: string;
    theySpent: string;
    iSpent: string;
    paidWagesVerb: string;
    hasOfYours: string;
    youOweName: string;
    youHaveOfCompany: string;
    shareWhatsApp: string;
    threadEmpty: string;
    addPerson: string;
    moreOptions: string;
    wageFormula: string;
    canPayPeople: string;
    canPayPeopleHint: string;
    employeeDetails: string;
    permissions: string;
    setDailyRate: string;
    kAllocation: string;
    kPoolReturn: string;
    kPoolAdjustment: string;
    noSite: string;
    cashLeft: string;
    cashWithManagers: string;
    giveCash: string;
    takeBack: string;
    correctCash: string;
    reasonRequired: string;
    poolReasonHint: string;
    payWages: string;
    wagesSheetTitle: string;
    periodThisWeek: string;
    periodLastWeek: string;
    wagesToPay: string;
    giveAdvance: string;
    wageRateTitle: string;
    willSend: string;
    /** Shown instead of willSend while the phone is online and the save is on its way. */
    sendingNow: string;
    balanceOwesCompany: string;
    balanceCompanyOwes: string;
    wagesAdvanceCut: string;
    wagesAdvanceLeft: string;
    wagesBataIn: string;
    wagesDays: string;
    wagesFixedAmount: string;
    wagesNeedTerms: string;
    wagesRecord: string;
    wagesDone: string;
    wagesNoTeam: string;
    correctThis: string;
    correctionNote: string;
    wagesHistory: string;
    tilesHint: string;
    advanceLeft: string;
    frozenNote: string;
    companiesEmpty: string;
    wagesPaidTag: string;
    wagesSetPay: string;
    wagesSubtitle: string;
    wagesTeam: string;
    wagesWorkingDays: string;
    wagesTotal: string;
    wagesAll: string;
    wagesPresent: string;
    wagesLeave: string;
    wagesAbsent: string;
    wagesDailyTag: string;
    wagesFixedTag: string;
    wagesRateTimesDays: string;
    wagesHours: string;
    wagesPerPiece: string;
    wagesMonthly: string;
    wagesQuantity: string;
    wagesUnit: string;
    wagesRateField: string;
    wagesHoursTimes: string;
    wagesPiecesTimes: string;
    wagesOtPlus: string;
    wagesOtHours: string;
    wagesOtRate: string;
    wagesRecovery: string;
    wagesAddDeduction: string;
    wagesDeductionFor: string;
    wagesDeductionAmount: string;
    wagesRound: string;
    wagesPayNow: string;
    wagesDueIn: string;
    wagesDueTag: string;
    wagesPayDue: string;
    wagesLeftTag: string;
    wagesSavePay: string;
    wagesLineInvalid: string;
    attendanceHoursTitle: string;
    attendanceHoursWorked: string;
    attendanceOtWorked: string;
    attendanceHoursTag: string;
    attendanceOtTag: string;
    attendanceMarkFirst: string;
    wagesSelected: string;
    /** Confirm before recording a wage run. {n} people, {amount} total. */
    wagesConfirmTitle: PluralForms;
    /** Under the confirm, when the status filter hides people who are left out. */
    wagesConfirmHidden: PluralForms;
    wagesProgress: string;
    wagesPartial: string;
    wagesTotalPayout: string;
    wagesPayDate: string;
    wagesPayAction: string;
    wagesAddMember: string;
    wagesManageRates: string;
    wagesManageRatesSub: string;
    wagesGross: string;
    wagesPaidFromPool: string;
    sites: string;
    addSite: string;
    suspendedBanner: string;
    reportCompany: string;
    reportTitle: string;
    reportBody: string;
    reportFraud: string;
    reportIllegal: string;
    reportHarassment: string;
    reportWages: string;
    reportOther: string;
    reportPlaceholder: string;
    reportSend: string;
    reportSent: string;
    reportLimit: string;
    reportFailed: string;
    suspendedReadOnly: string;
    siteName: string;
    siteBudget: string;
    siteSpent: string;
    siteSpentOnly: string;
    siteLeft: string;
    siteOver: string;
    makeManager: string;
    makeEmployee: string;
    reportsTo: string;
    owners: string;
    manager: string;
    historyMoves: string;
    moveTeamFirst: string;
    yourTeam: string;
    sitesOf: string;
    wageGrossLabel: string;
    wageCutLabel: string;
    wageNetLabel: string;
    kReimbursement: string;
    kCashReturned: string;
    companyPayer: string;
    companyPaidDirect: string;
    companyPaidPoolHint: string;
    companySpentMonth: string;
    catMaterials: string;
    catRepairs: string;
    catRent: string;
    catUtilities: string;
    catEquipment: string;
    catFuel: string;
    catTransport: string;
    catTravel: string;
    catFood: string;
    catOffice: string;
    catOther: string;
    amountToPay: string;
    expensesPending: PluralForms;
    pendingForPayment: string;
    selectAllBtn: string;
    receiptOne: string;
    readyToSettle: string;
    readyBody: string;
    sendWhatsApp: string;
    markPaid: string;
    tileAddSub: string;
    tileHistory: string;
    tileHistorySub: string;
    tileSummary: string;
    tileSummarySub: string;
    detailPrivacyTitle: string;
    detailPrivacyBody: string;
    callEmployee: string;
    catStay: string;
    kindGive: string;
    kindSubGive: string;
    kindSubSpent: string;
    kindSubWages: string;
    kindSubAllowance: string;
    paidBy: string;
    selectPerson: string;
    notesLabel: string;
    notePh: string;
    addReceipt: string;
    todayDate: string;
    tagAll: string;
    tagViewAll: string;
    tagNew: string;
    tagNamePh: string;
    tagAdd: string;
    tagsTitle: string;
    tagsShared: string;
    tagRename: string;
    tagHide: string;
    tagShow: string;
    tagAddedBy: string;
    tagsSearch: string;
    industryTitle: string;
    industryConstruction: string;
    industryTransport: string;
    industryFieldSales: string;
    packAdd: string;
    packAdded: string;
    savedAnother: string;
    addAnother: string;
    doneBtn: string;
    moreOpen: string;
    qtyPh: string;
    tagsCancel: string;
    tagSave: string;
    formKind: string;
    formEmployee: string;
    formAmount: string;
    formDays: string;
    formRate: string;
    formTotal: string;
    formDate: string;
    today: string;
    yesterday: string;
    pickDate: string;
    formNote: string;
    formCategory: string;
    payTo: string;
    returnFrom: string;
    wagesTyped: string;
    wagesDaysRate: string;
    wagesWeekly: string;
    save: string;
    needRate: string;
    needAmount: string;
    removeEntry: string;
    removeTitle: string;
    removeBody: string;
    dailyRate: string;
    rateNotSet: string;
    rateTitle: string;
    rateInvalid: string;
    rateHint: string;
    share: string;
    couldNotSave: string;
    privacyEmployee: string;
    privacyAdmin: string;
    daysAt: string;
    forPerson: string;
    kMileage: string;
    formDistance: string;
    formRatePerKm: string;
    formFrom: string;
    formTo: string;
    mileageAt: string;
    needDistance: string;
    formDistanceMi: string;
    formRatePerMile: string;
    mileageAtMi: string;
    needDistanceMi: string;
    needMileageRateMi: string;
    mileageRateMi: string;
    distanceUnit: string;
    distanceUnitKm: string;
    distanceUnitMi: string;
    unitKm: string;
    unitMi: string;
    distanceUnitHint: string;
    needMileageRate: string;
    mileageRate: string;
    gstSection: string;
    vendor: string;
    gstin: string;
    gstinBad: string;
    invoiceNo: string;
    gstRate: string;
    gstAmount: string;
    gstBefore: string;
    gstTooBig: string;
    gstTotal: string;
    policiesTitle: string;
    policyReceipt: string;
    policyLimit: string;
    policyWarn: string;
    policyBlock: string;
    policyAddReceipt: string;
    policyAddLimit: string;
    policyHintReceipt: string;
    policyHintLimit: string;
    policyBlocked: string;
    policyFlagged: string;
    /** Employee's entry: the receipt rule wants a bill, none attached yet. */
    billDue: string;
    /** Reviewer's list: the same entry. */
    noBillYet: string;
    perDay: string;
    perMonth: string;
    capitalTitle: string;
    capitalLeft: string;
    capitalSet: string;
    capitalAdd: string;
    capitalTakeOut: string;
    capitalHint: string;
    capAdd: string;
    capAddHint: string;
    capRule: string;
    capDay: string;
    cap3Days: string;
    capWeek: string;
    capMonth: string;
    capYear: string;
    capEveryN: string;
    capDaysLabel: string;
    capPerDay: string;
    capPerDays: string;
    capPerWeek: string;
    capPerMonth: string;
    capPerYear: string;
    capUseToday: string;
    capUseWeek: string;
    capUseMonth: string;
    capUseYear: string;
    capUseDays: string;
    capUsage: string;
    capOver: string;
    capHintFlag: string;
    capSetUp: string;
    select: string;
    selectAllDue: string;
    payCount: string;
    payCredits: string;
    payTotal: string;
    payExternal: string;
    reimbursedOn: string;
    payAlreadyOne: string;
    payAlreadyMany: string;
    payNeedMore: string;
    payUpTo: string;
    payNone: string;
    dupHint: string;
    payTitle: string;
    policyEditorHint: string;
    policyNone: string;
    policyRemove: string;
    policyRemoveBody: string;
    policyLimitLabel: string;
    editEntry: string;
    awaiting: string;
    approve: string;
    reject: string;
    rejectTitle: string;
    rejectHint: string;
    statusApproved: string;
    reviewNote: string;
    approvalsTitle: string;
    approvalsHint: string;
    photos: string;
    takePhoto: string;
    choosePhoto: string;
    removePhoto: string;
    removePhotoTitle: string;
    photoFailed: string;
    photoPrivacy: string;
    introPrivacy: string;
    defaultRateRow: string;
    defaultRateHint: string;
    logoRow: string;
    logoUpload: string;
    logoLink: string;
    logoLinkPlaceholder: string;
    logoUse: string;
    logoRemove: string;
    logoSaved: string;
    /** Screen-reader name of the tappable company logo. */
    changeLogo: string;
    logoLater: string;
    logoLocked: string;
    /** The company asks for two-step and this session has not verified it yet. */
    logoTwoStep: string;
    /** The link under logoTwoStep that opens two-step. */
    logoTwoStepVerify: string;
    logoSyncing: string;
    logoErrEmpty: string;
    logoErrInvalid: string;
    logoErrNotHttps: string;
    logoErrBlocked: string;
    logoErrTimeout: string;
    logoErrNetwork: string;
    logoErrHttp: string;
    logoErrNotImage: string;
    logoErrSvg: string;
    logoErrTooLarge: string;
    logoErrRedirects: string;
    logoErrDecode: string;
    currencyRow: string;
    pendingApprovals: string;
    colType: string;
    colReview: string;
    notCounted: string;
    exportAction: string;
  };
  companyTickets: {
    title: string;
    tOpen: string;
    tEscalated: string;
    tResolved: string;
    newComplaint: string;
    editComplaint: string;
    emptyTitle: string;
    emptyBody: string;
    emptyTab: string;
    seeAll: string;
    noneForClient: string;
    clientLabel: string;
    noClient: string;
    pickClient: string;
    searchClients: string;
    titlePh: string;
    detailsPh: string;
    priority: string;
    pLow: string;
    pNormal: string;
    pHigh: string;
    pUrgent: string;
    assignedTo: string;
    assignTo: string;
    you: string;
    someone: string;
    owner: string;
    save: string;
    log: string;
    dueIn: string;
    overdue: string;
    escalatedTo: string;
    escalated: string;
    unitM: string;
    unitH: string;
    unitD: string;
    call: string;
    whatsapp: string;
    reassign: string;
    actStart: string;
    actResolve: string;
    actReopen: string;
    actClose: string;
    resolveTitle: string;
    resolvePh: string;
    solved: string;
    stOpen: string;
    stInProgress: string;
    stResolved: string;
    stClosed: string;
    timeline: string;
    tileOverdue: string;
    tileDue: string;
    tileDays: PluralForms;
    tabComments: string;
    emptyList: string;
    tabDetails: string;
    dueOn: string;
    createdOn: string;
    evCreated: string;
    evAssigned: string;
    evStarted: string;
    evReopened: string;
    evEscalated: string;
    evBy: string;
    commentPh: string;
    send: string;
    edit: string;
    remove: string;
    removeConfirm: string;
    more: string;
    notFound: string;
    hubOverdue: string;
    hubOpen: string;
    hubNone: string;
  };
  companyClients: {
    title: string;
    toReceive: string;
    search: string;
    statTotal: string;
    statActive: string;
    statFollowUp: string;
    statInactive: string;
    newInquiry: string;
    subtitle: string;
    fUnpaid: string;
    quickActions: string;
    createQuote: string;
    createBill: string;
    quotesN: string;
    billsN: string;
    open: string;
    sortRecent: string;
    sortName: string;
    kClients: string;
    kInquiries: string;
    kQuotes: string;
    kInvoices: string;
    kOutstanding: string;
    tAll: string;
    tInquiries: string;
    tQuotes: string;
    tInvoices: string;
    sortBy: string;
    sortUpdated: string;
    sortAmount: string;
    filterTitle: string;
    fStatus: string;
    fDate: string;
    rAll: string;
    rMonth: string;
    rQuarter: string;
    stUnpaid: string;
    stPartPaid: string;
    stPaid: string;
    fClear: string;
    addClient: string;
    createInvoice: string;
    addLabel: string;
    docInquiry: string;
    docQuote: string;
    docInvoice: string;
    today: string;
    daysAgo: string;
    emptyTitle: string;
    emptyBody: string;
    noMatches: string;
    itemsN: string;
    itemN: string;
    statusDue: string;
    statusPaid: string;
    sortLabel: string;
    editClient: string;
    bannerToday: string;
    bannerOverdue: string;
    bannerNone: string;
    more: string;
    fAll: string;
    fInquiry: string;
    fQuoted: string;
    fClient: string;
    fLost: string;
    empty: string;
    emptyFilter: string;
    stInquiry: string;
    stQuoted: string;
    stClient: string;
    stLost: string;
    srcWalkIn: string;
    srcCall: string;
    srcWhatsapp: string;
    srcReferral: string;
    srcOther: string;
    namePh: string;
    phonePh: string;
    needPh: string;
    cameFrom: string;
    followUp: string;
    fuToday: string;
    fuTomorrow: string;
    fuThreeDays: string;
    fuPick: string;
    fuNone: string;
    whoFollows: string;
    extra: string;
    expectedValue: string;
    addressPh: string;
    newInquirySub: string;
    customerDetails: string;
    inquiryDetails: string;
    needLabel: string;
    saveAnother: string;
    existingCustomer: string;
    viewHistory: string;
    useCustomer: string;
    notThisCustomer: string;
    lastActivity: string;
    historyCounts: string;
    emailPh: string;
    companyPh: string;
    category: string;
    selectCategory: string;
    catPlumbing: string;
    catElectrical: string;
    catCivil: string;
    catInteriors: string;
    catMaintenance: string;
    catOther: string;
    priority: string;
    prNormal: string;
    prUrgent: string;
    prHigh: string;
    notesOpt: string;
    notesPh: string;
    saveInquiry: string;
    save: string;
    followTitle: string;
    saveFailed: string;
    viaSource: string;
    follows: string;
    markWon: string;
    markLost: string;
    reopen: string;
    lostWhy: string;
    lostConfirmTitle: string;
    savedToast: string;
    lostConfirmBody: string;
    lostPrice: string;
    lostOther: string;
    lostSilent: string;
    lostSkip: string;
    tabActivity: string;
    tabBills: string;
    tabDocs: string;
    btnFollowUp: string;
    btnEstimate: string;
    btnMoney: string;
    btnInquiry: string;
    scheduleFollowUp: string;
    noFollowUpHint: string;
    call: string;
    whatsapp: string;
    overdueSince: string;
    dueAt: string;
    done: string;
    noFollowUp: string;
    addNote: string;
    notePh: string;
    noteSave: string;
    evCreated: string;
    evNote: string;
    fuOverdueDays: string;
    fuSubToday: string;
    fuSubOverdue: string;
    fuSubOn: string;
    howWent: string;
    outSpoke: string;
    outNoAnswer: string;
    outNotInterested: string;
    noteSpoke: string;
    noteNoAnswer: string;
    noteNotInterested: string;
    fuNotifTitle: string;
    inqTitle: string;
    inqNew: string;
    statInquiries: string;
    statWon: string;
    statRejected: string;
    statPayments: string;
    assignedN: string;
    assignTitle: string;
    assignHint: string;
    assignSave: string;
    inqStOpen: string;
    inqStQuoted: string;
    inqStRejected: string;
    inqStWon: string;
    inqFormNew: string;
    inqFormEdit: string;
    inqFieldTitle: string;
    inqFieldDetails: string;
    inqFieldValue: string;
    inqFieldDate: string;
    inqSave: string;
    inqNone: string;
    inqDetails: string;
    inqAmount: string;
    inqDocs: string;
    inqNoDocs: string;
    inqCreateEstimate: string;
    inqReject: string;
    inqRejectWhy: string;
    inqReopen: string;
    inqEdit: string;
    inqRemove: string;
    inqRemoveConfirm: string;
    inqRejectedFor: string;
    inqNotFound: string;
    evFollowUp: string;
    evFollowUpDone: string;
    evReceipt: string;
    activityEmpty: string;
    billsEmpty: string;
    docsEmpty: string;
    owes: string;
    remove: string;
    removeConfirm: string;
    whenNext: string;
    nextTomorrow: string;
    nextWeek: string;
    nextNone: string;
    fuTitle: string;
    gOverdue: string;
    gToday: string;
    gWeek: string;
    gLater: string;
    mine: string;
    everyone: string;
    fuEmpty: string;
    fuSubtitle: string;
    fuUpcoming: string;
    fuEmptyTitle: string;
    fuEmptyBody: string;
    fuAdd: string;
    fuFromClient: string;
    fuFromClientSub: string;
    fuFromInquiry: string;
    fuFromInquirySub: string;
    hubMoneyIn: string;
    hubMoneyOut: string;
    hubTeam: string;
    hubBooks: string;
    hubNew: string;
    hubToReceive: string;
    hubToday: string;
    hubOpen: string;
    hubToPay: string;
    hubToApprove: string;
    hubPeople: string;
    hubNothing: string;
    hubFiles: string;
    hubSettings: string;
    hubDue: string;
    hubInSub: string;
    hubOutSub: string;
    hubTeamSub: string;
    hubBooksSub: string;
  };
  companyImport: {
    title: string;
    menuRow: string;
    menuRowSub: string;
    whatTitle: string;
    employees: string;
    employeesSub: string;
    clients: string;
    clientsSub: string;
    vendors: string;
    vendorsSub: string;
    sourceTitle: string;
    srcFile: string;
    srcFileSub: string;
    srcContacts: string;
    srcContactsSub: string;
    srcSheet: string;
    srcSheetSub: string;
    template: string;
    templateFailed: string;
    sheetPlaceholder: string;
    sheetGo: string;
    sheetBad: string;
    sheetPrivate: string;
    sheetTooBig: string;
    sheetNetwork: string;
    fileTooLarge: string;
    fileTooMany: string;
    fileEmpty: string;
    fileEncoding: string;
    fileUnreadable: string;
    noRows: string;
    columnsTitle: string;
    columnsHint: string;
    none: string;
    fName: string;
    fPhone: string;
    fEmployeeId: string;
    fDepartment: string;
    fManager: string;
    fJoinedOn: string;
    fDailyRate: string;
    fNeed: string;
    fSource: string;
    fAddress: string;
    fExpectedValue: string;
    fStage: string;
    fCategory: string;
    fOpeningBalance: string;
    previewTitle: string;
    cNew: string;
    cDup: string;
    cErr: string;
    importN: string;
    next: string;
    back: string;
    progress: string;
    resultTitle: string;
    resultLine: string;
    downloadErrors: string;
    done: string;
    pName: string;
    pPhone: string;
    pDate: string;
    pAmount: string;
    pNegative: string;
    pDupFile: string;
    pDupExisting: string;
    pFailed: string;
    wDept: string;
    wManager: string;
    wEmpId: string;
    wStage: string;
    warnLine: string;
    noAccess: string;
    errCsvRow: string;
    errCsvProblem: string;
    contactsAdded: string;
  };
  companyVendors: {
    subtitle: string;
    receipts: string;
    pendingN: string;
    receiptOne: string;
    receiptMany: string;
    periodMonth: string;
    periodLast: string;
    periodYear: string;
    periodAll: string;
    allVendors: string;
    pageSubtitle: string;
    totalOutstanding: string;
    toPayOne: string;
    toPayMany: string;
    viewPayments: string;
    allCategories: string;
    categoryFilter: string;
    pendingReview: string;
    photoPrivacy: string;
    historyEmpty: string;
    title: string;
    addVendor: string;
    name: string;
    phone: string;
    category: string;
    empty: string;
    youOwe: string;
    hasAdvance: string;
    settled: string;
    oweName: string;
    advanceName: string;
    settledName: string;
    companyOwes: string;
    yourAdvance: string;
    allSettled: string;
    addBill: string;
    recordPayment: string;
    bill: string;
    advance: string;
    payment: string;
    amount: string;
    date: string;
    note: string;
    /** The note row on a saved line (the form's label says optional; a saved note is just a note). */
    noteShown: string;
    dateHint: string;
    invalidDate: string;
    billHint: string;
    pending: string;
    confirmed: string;
    rejected: string;
    received: string;
    markReceived: string;
    invoiceNo: string;
    site: string;
    duplicateHint: string;
    editBill: string;
    notReceived: string;
    notReceivedWhy: string;
    notReceivedHint: string;
    vendorSays: string;
    reply: string;
    replyWhy: string;
    replyHint: string;
    yourReply: string;
    remind: string;
    reminded: string;
    /** Shown instead of Remind when today's per-vendor nudges are used up. */
    remindLimit: string;
    /** Vendor home title when nothing is due but a payment is marked Not received. */
    booksSettled: string;
    disputedNote: string;
    /** Instead of Remind when the bill is paid only by a payment marked Not received. */
    remindDisputed: string;
    send: string;
    history: string;
    pendingBills: string;
    confirm: string;
    reject: string;
    rejectWhy: string;
    rejectWrongAmount: string;
    rejectNotOurs: string;
    rejectNote: string;
    /** Under the box while it is empty: a decline needs a reason. */
    rejectNeedsReason: string;
    removeLogin: string;
    removeLoginBody: string;
    rejectSkip: string;
    more: string;
    invite: string;
    rename: string;
    delete: string;
    deleteConfirm: string;
    removeEntry: string;
    removeConfirm: string;
    withdraw: string;
    withdrawConfirm: string;
    notFound: string;
    inviteFailed: string;
    save: string;
    close: string;
    addTitle: string;
    addSubtitle: string;
    selectCategory: string;
    chooseCategory: string;
    scanQr: string;
    fromLink: string;
    wavesId: string;
    useLink: string;
    findId: string;
    helpScan: string;
    helpLink: string;
    helpId: string;
    linkPlaceholder: string;
    idPlaceholder: string;
    idHint: string;
    lookupFailed: string;
    allowCamera: string;
    or: string;
    enterManually: string;
    phoneOptional: string;
    /** Soft hint on the add-vendor form: another vendor already has this name. */
    nameTaken: string;
    categoryOptional: string;
    editVendor: string;
    vendorNameRequired: string;
    categories: string;
    addOrSelectCategory: string;
    selectOrAddCategories: string;
    addCategory: string;
    showMore: string;
    showLess: string;
    removeCategory: string;
    cancel: string;
    catMaterials: string;
    catCement: string;
    catElectrical: string;
    catPlumbing: string;
    catPainting: string;
    catHardware: string;
    catLabour: string;
    saveVendor: string;
    catSupplier: string;
    catContractor: string;
    catLandlord: string;
    catUtilities: string;
    catTransport: string;
    catOther: string;
    totalToPay: string;
    overdueCount: string;
    paidThisMonth: string;
    billsToReview: string;
    filterAll: string;
    filterToPay: string;
    filterToReview: string;
    search: string;
    emptyList: string;
    noMatch: string;
    statusOverdue: string;
    statusToReview: string;
    statusToPay: string;
    call: string;
    whatsapp: string;
    statement: string;
    vendorTitle: string;
    activityTab: string;
    billsTab: string;
    lastPaymentLabel: string;
    waitingSync: string;
    entryDetails: string;
    documents: string;
    transactions: string;
    outstanding: string;
    overdueLine: string;
    lastPayment: string;
    noPayments: string;
    noDocs: string;
    dueOn: string;
    dueDate: string;
    /** A bill's due date that falls before the bill's own date. */
    dueBeforeDate: string;
    method: string;
    mUpi: string;
    mBank: string;
    mCash: string;
    mOther: string;
    reference: string;
    proofPhoto: string;
    currentOutstanding: string;
    advanceWithVendor: string;
    remainingAfter: string;
    keptAsAdvance: string;
    recorded: string;
    paymentRecorded: string;
    /** Toasts after the business reviews a vendor's bill. */
    billConfirmedToast: string;
    billRejectedToast: string;
    receipt: string;
    receiptTitle: string;
    receiptFooter: string;
    companyLabel: string;
    vendorLabel: string;
    balanceAfter: string;
    statusLabel: string;
    sharePdf: string;
    viewTransaction: string;
    pdfFailed: string;
    statementTitle: string;
    balance: string;
    receiptsHeading: string;
    billPhotos: string;
    shareWhatsapp: string;
    amountLabel: string;
    dateLabel: string;
    quickFull: string;
    quickOverdue: string;
    stillToPay: string;
    paidBy: string;
    recordsNote: string;
    waitingVendor: string;
    /** Receipt: to the vendor's ledger. No name in it, so the full-width button never cuts it. */
    openVendorLedger: string;
    downloadPdf: string;
    advanceKind: string;
    paidTo: string;
    newOrder: string;
    ordersTab: string;
    orderTitle: string;
    editOrder: string;
    itemName: string;
    itemQty: string;
    itemUnit: string;
    itemPrice: string;
    addItem: string;
    removeItem: string;
    expectedDelivery: string;
    orderTotalItems: string;
    orderNotBill: string;
    sendOrder: string;
    orderSent: string;
    noOrders: string;
    createOrder: string;
    ordSent: string;
    ordAccepted: string;
    ordRejected: string;
    ordDelivered: string;
    ordCancelled: string;
    accept: string;
    markDelivered: string;
    goodsReceived: string;
    cancelOrder: string;
    cancelOrderConfirm: string;
    orderTimeline: string;
    unitBags: string;
    unitPieces: string;
    unitKg: string;
    unitLitres: string;
    unitMetres: string;
    unitOther: string;
    orderPdf: string;
    purchaseOrder: string;
    expectedOn: string;
    orderItems: string;
    orderTotal: string;
    itemsCount: string;
  };
  companySlot: {
    addRow: string;
    addRowHint: string;
    title: string;
    body: string;
    subscribe: string;
    restore: string;
    restored: string;
    noneFound: string;
    unavailable: string;
    pending: string;
    buyFailed: string;
    setupSlow: string;
    lapsedBanner: string;
    lapsedReadOnly: string;
    renew: string;
  };
  companyStorage: {
    addMore: string;
    packLine: string;
    packNote: string;
    packElsewhere: string;
    bought: string;
    pending: string;
    buyFailed: string;
    title: string;
    usedOfQuota: string;
    percentUsed: string;
    banner: string;
    note: string;
    full: string;
    loading: string;
  };
  companyFiles: {
    title: string;
    search: string;
    all: string;
    documents: string;
    images: string;
    sheets: string;
    others: string;
    links: string;
    upload: string;
    addLink: string;
    newFolder: string;
    folderItems: string;
    empty: string;
    emptyBody: string;
    emptyFolder: string;
    noMatches: string;
    open: string;
    rename: string;
    editLink: string;
    whoSees: string;
    openFailed: string;
    uploadFailed: string;
    tooBig: string;
    badType: string;
    storageFull: string;
    saveFailed: string;
    linkName: string;
    linkUrl: string;
    linkUrlBad: string;
    folderName: string;
    fileName: string;
    visEveryone: string;
    visManagers: string;
    visOwners: string;
    visEveryoneHint: string;
    visManagersHint: string;
    visOwnersHint: string;
    deleteFolderTitle: string;
    deleteFolderBody: string;
    deleteFileTitle: string;
    deleteFileBody: string;
    uploading: string;
    allFiles: string;
    listView: string;
    gridView: string;
    more: string;
  };
  companyDetails: {
    title: string;
    vendorDetails: string;
    myDetails: string;
    accountName: string;
    accountNumber: string;
    ifsc: string;
    upi: string;
    address: string;
    phone: string;
    email: string;
    gstin: string;
    pan: string;
    note: string;
    copied: string;
    shareAsText: string;
    edit: string;
    addDetails: string;
    empty: string;
    reveal: string;
    hide: string;
    updatedAgo: string;
    updated: string;
    bankChanged: string;
    noted: string;
    save: string;
    invalidField: string;
    saveFailed: string;
    bank: string;
    contact: string;
    subtitle: string;
    active: string;
    companyInfo: string;
    legalName: string;
    addMore: string;
    peopleAccess: string;
    teamMembers: string;
    businessSetup: string;
    billing: string;
    billingSub: string;
    preferences: string;
    preferencesSub: string;
  };
  hhome: {
    sharedNote: string;
    tabOverview: string;
    tabBills: string;
    tabUpcoming: string;
    tabIncome: string;
    thisMonth: string;
    spent: string;
    income: string;
    left: string;
    vsLast: string;
    addExpense: string;
    addBill: string;
    addIncome: string;
    upcomingTitle: string;
    upcomingEmpty: string;
    markPaid: string;
    recentTitle: string;
    noExpenses: string;
    allExpenses: string;
    billsTotal: string;
    billsEmpty: string;
    billsEmptyHint: string;
    addBillRow: string;
    dayEvery: string;
    billOptions: string;
    incomeTotal: string;
    incomeEmpty: string;
    incomeEmptyHint: string;
    addIncomeRow: string;
    incomeNote: string;
    kindSalary: string;
    kindPension: string;
    kindBusiness: string;
    kindRent: string;
    kindOther: string;
    incomeNewTitle: string;
    incomeEditTitle: string;
    whoQ: string;
    labelQ: string;
    labelPlaceholder: string;
    amountQ: string;
    dayQ: string;
    incomeNameQ: string;
    paydayEvery: string;
    saveIncome: string;
    removeIncome: string;
    addMember: string;
    memberName: string;
    memberHint: string;
    memberAdd: string;
    relPartner: string;
    relFather: string;
    relMother: string;
    relSon: string;
    relDaughter: string;
    relOther: string;
    pickTitle: string;
    pickSub: string;
    pickNext: string;
    pickDetails: string;
    pickWho: string;
    pickDay: string;
    estimateNote: string;
    perQuarter: string;
    perYear: string;
    pickSave: PluralForms;
    pickNeed: string;
    pickOne: string;
    presets: {
      rent: string;
      home_loan: string;
      electricity: string;
      water: string;
      gas: string;
      internet: string;
      mobile: string;
      streaming: string;
      building_fees: string;
      household_help: string;
      childcare_school: string;
      groceries: string;
      fuel: string;
      insurance: string;
      investment_contribution: string;
      milk: string;
      emi: string;
      maid_cook_driver: string;
      ott: string;
      petrol: string;
      society_maintenance: string;
      hoa: string;
      fuel_gas: string;
      council_tax: string;
      service_charge: string;
      strata: string;
      rates: string;
      dewa: string;
      chiller: string;
    };
  };
  household: {
    splitTitle: string;
    shareTitle: string;
    shareBody: string;
    settingsTitle: string;
    openBalancesNote: string;
    adminOnly: string;
    ourMonth: string;
    ofBudget: string;
    noBudget: string;
    leftOnTrack: string;
    overBy: string;
    whoPaid: string;
    whoPaidA11y: string;
    billPays: string;
    billPaysYou: string;
    everyWeek: string;
    everyTwoWeeks: string;
    twiceMonth: string;
    everyMonths: string;
    everyYear: string;
    billsTitle: string;
    budgetTitle: string;
    budgetMonthly: string;
    budgetHint: string;
    budgetSpent: string;
    budgetSave: string;
    budgetClear: string;
    budgetMenu: string;
    splitThisOne: string;
    splitThisOneHint: string;
    reminderAhead: string;
    reminderToday: string;
    reminderBody: string;
    moveKeep: string;
    movePrivacy: string;
    moveFailed: string;
    moveReceiptFailed: string;
    moveReceiptRetry: string;
    moveWithoutReceipt: string;
    switched: string;
  };
  groupRecurring: {
    title: string;
    sub: string;
    empty: string;
    emptyHint: string;
    repeat: string;
    never: string;
    startsNext: string;
    ends: string;
    endsNever: string;
    endsOn: string;
    pickEnd: string;
    next: string;
    lastAdded: string;
    paused: string;
    ended: string;
    pause: string;
    resume: string;
    stop: string;
    stopTitle: string;
    stopBody: string;
    edit: string;
    editTitle: string;
    editHint: string;
    save: string;
    amountLabel: string;
    addedToast: string;
    couldNotSave: string;
    rowCount: string;
    rowNone: string;
    voiceDone: string;
    offlineNote: string;
    nextOn: string;
    notesLabel: string;
    severalPayers: string;
    replacePayersTitle: string;
    replacePayersBody: string;
    replacePayersAction: string;
    splitKept: string;
    problemName: string;
    problemAmount: string;
    problemPeople: string;
    problemPayers: string;
    problemSplit: string;
    problemDates: string;
    currencyNote: string;
  };
  /** Speak-an-expense quick add, reached from the bar's mic. */
  /** The follow-ups and answers done on the voice screen itself (sheets, in-card UI). */
  inline: {
    close: string;
    groupLabel: string;
    peopleLabel: string;
    you: string;
    needSomeone: string;
    peopleCount: string;
    retry: string;
    splitTitle: string;
    splitConfirm: string;
    tripTitle: string;
    tripConfirm: string;
    attendanceTitle: string;
    attendanceSave: string;
    attendanceDone: string;
    movedDone: string;
    splitDone: string;
    itemizeTitle: string;
    itemizeHint: string;
    itemChipA11y: string;
    everyone: string;
    everyoneA11y: string;
    itemizeCharges: string;
    itemizeLeft: string;
    itemizeSave: string;
    itemizeDone: string;
    receiptThumb: string;
    attaching: string;
    attached: string;
    attachFailed: string;
    removeReceipt: string;
    removeFailed: string;
    receiptDone: string;
    loanSharing: string;
    loanShared: string;
    loanShareFailed: string;
    settleTitle: string;
    settleAllDone: string;
    settleRecorded: string;
    settleFailed: string;
    settleOthers: string;
    owesYou: string;
    youOwe: string;
    recordPayment: string;
    recordA11y: string;
    showAll: string;
    showLess: string;
    noMatches: string;
  };
  followUps: {
    added: string;
    wherePersonal: string;
    skip: string;
    dontAsk: string;
    done: string;
    yes: string;
    no: string;
    working: string;
    placeAsk: string;
    placeElse: string;
    receiptAsk: string;
    receiptScan: string;
    receiptPick: string;
    splitByItem: string;
    splitAsk: string;
    splitSomeone: string;
    paymentAsk: string;
    payCash: string;
    payUpi: string;
    payCard: string;
    payCredit: string;
    payDebit: string;
    tripAsk: string;
    tripMove: string;
    tripNo: string;
    attendanceAsk: string;
    attendanceEveryone: string;
    attendancePick: string;
    payerAsk: string;
    payerYes: string;
    payerNo: string;
    recurringAsk: string;
    recurringYes: string;
    duplicateAsk: string;
    duplicateSame: string;
    duplicateDifferent: string;
    currencyAsk: string;
    currencyKeep: string;
    categoryAsk: string;
    dateAsk: string;
    dateYes: string;
    dateNo: string;
    lendAsk: string;
    lendYes: string;
    lendNo: string;
    lendShare: string;
    wrapupAsk: string;
    wrapupYes: string;
    wrapupNo: string;
    workAsk: string;
    workYes: string;
    saved: string;
    savedWith: string;
    itemPlace: string;
    itemPayment: string;
    itemCategory: string;
    itemDate: string;
    itemPayer: string;
    itemCurrency: string;
    itemRecurring: string;
    itemLend: string;
    itemWork: string;
    removedDuplicate: string;
    handedOff: string;
    gotIt: string;
    couldNotUse: string;
    listening: string;
    stopListening: string;
    transcribing: string;
    micDenied: string;
    noSpeech: string;
    voiceFailed: string;
    turnsUsed: string;
    couldNotSave: string;
    reimbursableRow: string;
    reimbursableTag: string;
    settingsRow: string;
    settingsHint: string;
    resetRow: string;
    resetHint: PluralForms;
    resetDone: string;
    typingOffline: string;
  };
  /** The Speak-an-expense capture surface (voice.tsx, VoiceCapture). */
  voiceScreen: {
    askSomethingElse: string;
    /** Under the title while the screen is answering a question. */
    askSubtitle: string;
    biggestExpense: string;
    /** Under a long answer list: {n} more rows. */
    showMoreRows: string;
    /** After the count, in the answer's header: {amount}. */
    totalIs: string;
    sortByAmount: string;
    sortByDate: string;
    askWhoOwes: string;
    askWhoIOwe: string;
    headline: string;
    subline: string;
    statusReady: string;
    statusStarting: string;
    statusListening: string;
    statusProcessing: string;
    statusNoSpeech: string;
    statusNoAmount: string;
    statusQuestion: string;
    statusPermission: string;
    statusError: string;
    statusExpenseReady: string;
    statusCheck: string;
    statusSaving: string;
    statusSaved: string;
    micStart: string;
    micStop: string;
    micRetry: string;
    micBusy: string;
    hearing: string;
    youSaid: string;
    editHeard: string;
    suggestionsTitle: string;
    category: string;
    splitWith: string;
    justYou: string;
    addExpense: string;
    retry: string;
    openSettings: string;
    permissionBody: string;
    date: string;
    savedTitle: string;
    savedTo: string;
    savedForLater: string;
    stripSpeak: string;
    stripAdded: string;
    stripSaved: string;
    /** The Added tab with nothing added yet. */
    addedEmpty: string;
    added: string;
    splitEqually: string;
    youPaid: string;
    chipGroup: string;
    chipSplit: string;
    chipReceipt: string;
    chipNote: string;
    unclearTitle: string;
    unclearQuestion: string;
    unclearPlaceholder: string;
    unclearDrafts: string;
    savedSettled: string;
    savedReminded: string;
    savedMembers: string;
    addAnother: string;
    nothingToDelete: string;
    done: string;
    splitEquallyWith: string;
    paidByName: string;
    paidByLabel: string;
    splitLabel: string;
    equallyPeople: string;
    sharesPeople: string;
    percentPeople: string;
    amountsPeople: string;
    payersPeople: string;
    splitDifferently: string;
    splitSheetSubtitle: string;
    totalAmount: string;
    splitEquallyTitle: string;
    splitByAmount: string;
    splitByPercentage: string;
    eachShare: string;
    selectMembers: string;
    membersSelected: string;
    splitType: string;
    byAmount: string;
    byPercentage: string;
    payerChip: string;
    nextExpense: string;
    expensesTitle: string;
    editAll: string;
    doneEditing: string;
    totalLabel: string;
    splitMenu: string;
    splitCustom: string;
    saveToGroup: string;
    includeExpense: string;
    adToCreateGroup: string;
    whichPerson: string;
    details: string;
    addAll: string;
    actCreateGroup: string;
    actRecordPayment: string;
    actRemind: string;
    actAddPerson: string;
    actSave: string;
    /** The disabled button when nothing was understood. */
    actNone: string;
    /** The assistant line above the cards: {name}, {names}, {currency}. */
    replyCreateGroup: string;
    replyCreateGroupSolo: string;
    replyOne: string;
    replyAnd: string;
    doneGroup: string;
    doneExpense: string;
    donePayment: string;
    doneGeneric: string;
    stepAddFirstExpense: string;
    /** On a person in a new group: "from {group}", "new", and the pick-list's last row. */
    personFrom: string;
    personNew: string;
    personNewPerson: string;
  };
  voice: {
    /** Mic label + screen title. */
    speakExpense: string;
    /** Read after the mic's label: the hold shortcut, said once, for everybody. */
    micHint: string;
    /** Shown under the mic while a finger is held on the bar's button. */
    slideToCancel: string;
    /** The button for several actions at once: "Do all {n}". */
    actDoAll: PluralForms;
    /** The assistant line above several cards. */
    replyMany: PluralForms;
    doneMany: PluralForms;
    /** The answer list's header count. */
    answerCount: PluralForms;
    /** Name span in the heard line: {word} as said, {name} as matched. */
    heardSpan: string;
    /** Sheet title for fixing a heard name: {word} as said. */
    heardPick: string;
    title: string;
    /** Under the title: what this screen does. */
    subtitle: string;
    prompt: string;
    example: string;
    /** "Try saying…" and three things to say, under the mic. The blanks are
     *  filled per country and from the reader's own groups (`lib/voiceExamples`).
     *  The sentences stay English in every language: speech is recognised in
     *  English and the parser's "split with" / "just for me" are English. */
    trySaying: string;
    /** {amount} of groceries filed to {group}. */
    tryGroup: string;
    /** Dinner for {amount} split with {a} and {b}. */
    trySplit: string;
    /** A coffee for {amount} kept to the personal ledger. */
    tryJustMe: string;
    /** A trip group's name made from a place: "{place} trip". */
    tripName: string;
    tapToSpeak: string;
    /** Miss recovery headline: heard, but no amount landed. */
    noAmount: string;
    /** Miss recovery headline: nothing intelligible was heard at all. */
    missedNothing: string;
    /** The status line under the mic on a miss: the mic itself is the retry. */
    tapToRetry: string;
    /** Offer to install the on-device model when the network engine hears audio
     *  but returns nothing (its recogniser is broken on this device). */
    tryAgain: string;
    chooseGroup: string;
    /** '{note}' is the spoken description. */
    heard: string;
    anExpense: string;
    noGroups: string;
    makeGroup: string;
    unavailable: string;
    /** The review step for one or more heard expenses. */
    review: string;
    saveTo: string;
    /** The "Save to" sheet: the pinned inbox chip, the confirm button, and the two tab searches. */
    saveForLater: string;
    saveHere: string;
    searchGroups: string;
    searchPeopleShort: string;
    /** The action on the destination row that opens the picker sheet. */
    change: string;
    /** '{name}' is the spoken group name. */
    newGroupNamed: string;
    thinking: string;
    /** '{n}' is how many expenses will be saved. */
    save: PluralForms;
    /** The brief confirmation after a save, shown wherever the reader lands.
        '{n}' is how many were written. */
    savedCount: PluralForms;
    /** The Save button when no group is chosen: the batch is kept as a draft
        (the capture inbox) rather than written into a group. */
    saveDraft: string;
    /** Shown when the reader tries to leave the review with a draft whose rows
        do not all carry an amount — the batch is held rather than part-saved. */
    draftNeedsAmounts: string;
    /** The destination-picker section for assigning to an individual person. */
    people: string;
    /** The row that adds a brand-new person (a 1:1 IOU) by name. */
    addPerson: string;
    addPersonPlaceholder: string;
    /** The two destination tabs in the "Save to" picker. */
    groupsTab: string;
    peopleTab: string;
    /** A private personal expense — no group, nobody to split with. */
    justMe: string;
    /** The People-tab box that both filters contacts and adds a new person. */
    searchPeople: string;
    /** The row that adds a typed name to the selection. '{name}' is the name. */
    addNamed: string;
    /** The People tab with nobody to show yet. */
    noPeople: string;
    /** The People-tab confirm button — with people picked, and with none. */
    confirmPeople: string;
    selectPeople: string;
    /** The auto-act countdown banner when a confident command is about to write
        itself. '{amount}' and '{group}' are the spend and its destination. */
    autoAdding: string;
    /** The auto-act banner for a spoken new group. '{name}' is its name. */
    autoCreating: string;
    /** The auto-act banner for a spoken settle-up. '{amount}' and '{name}'. */
    autoSettling: string;
    /** The auto-act banner for a spoken reminder/nudge. '{name}' is the person. */
    autoReminding: string;
    /** The auto-act banner for a spoken "add X to a group". '{name}' (one or
        several, comma-joined) and '{group}'. */
    autoAddingPerson: string;
    /** The button on the auto-act banner that cancels the pending write. */
    autoUndo: string;
    /** Paid by label on the review. */
    paidBy: string;
    /** The speaker, in a list of people. */
    youLabel: string;
    /** Summary: exact amounts. {names} is a comma list with amounts. */
    splitExact: string;
    /** Summary: percentages. {names} is a comma list with percentages. */
    splitPercent: string;
    /** Summary: the whole amount on one person. {names}. */
    splitFullOn: string;
    /** Prompt when nobody could be matched as the payer. */
    whoPaid: string;
    /** Question: a spoken name nobody matched. {name}. */
    whoUnknown: string;
    /** Question: one member fits a heard name but not surely enough to fill in. {name}. */
    didYouMean: string;
    /** The one-tap confirm beside "Did you mean …?". */
    didYouMeanYes: string;
    /** Question: two or three members fit a heard name. {names} is a comma list, {last} the last. */
    whichOf: string;
    /** Callout: the spoken group name fits several. */
    whichGroup: string;
    /** Callout: no group has that name. {name}. */
    noGroupNamed: string;
    /** Chooser: a spoken amount heard two ways. {a} and {b} are formatted amounts. */
    amountWhich: string;
    /** Chooser: a share with nobody counted. {amount} appears twice. */
    amountTotalOrEach: string;
    /** Answer: the amount is the whole bill. {amount}. */
    amountTotal: string;
    /** Answer: the amount is each person's share. {amount}. */
    amountEach: string;
    /** Chooser: a bare "dollars" with no dollar group to settle it. */
    whichDollars: string;
    /** Answer: US dollars. */
    usDollars: string;
    /** Answer: Australian dollars. */
    audDollars: string;
    /** Callout: a payer other than you needs a group. {name}. */
    needGroupForPayer: string;
    /** Callout: a split needs a group. */
    needGroupForSplit: string;
    /** Callout: the heard split does not add up. */
    splitInvalid: string;
    /** The tap a linked-in command needs before it writes: a link never acts on its own. */
    autoConfirm: string;
    /** The header of the read-only answer to a spoken balance question. */
    ansTitle: string;
    /** A person balance answer. '{name}' and '{amount}'. */
    ansTheyOweYou: string;
    ansYouOwe: string;
    /** A person with nothing outstanding. '{name}'. */
    ansSettled: string;
    /** A group balance answer. '{group}' and '{amount}'. */
    owedTitle: string;
    oweTitle: string;
    owedSubtitle: string;
    aiResult: string;
    owedTotal: string;
    oweTotal: string;
    owesYou: string;
    youOweName: string;
    owesAmount: string;
    youOweAmount: string;
    nobodyOwes: string;
    youOweNobody: string;
    ansGroupOwed: string;
    ansGroupOwe: string;
    /** A square group. '{group}'. */
    ansGroupSettled: string;
    /** A spoken name that matched no contact. '{name}'. */
    ansNoPerson: string;
    /** On-device money answers ("how much did I spend on food"): {amount} {when} {category} {count} {what} {date} {left} {limit} {over} {group} {month} {year}. */
    sqSumAll: string;
    sqSumCat: string;
    sqNothingAll: string;
    sqNothingCat: string;
    sqBiggest: string;
    sqCountAll: string;
    sqCountCat: string;
    sqBudgetLeft: string;
    sqBudgetOver: string;
    sqNoBudgetCat: string;
    sqNoBudgetAny: string;
    sqSetOne: string;
    sqOverall: string;
    sqNoGroup: string;
    sqShow: string;
    sqAnd: string;
    sqInGroup: string;
    sqWhenToday: string;
    sqWhenYesterday: string;
    sqWhenThisWeek: string;
    sqWhenLastWeek: string;
    sqWhenThisMonth: string;
    sqWhenLastMonth: string;
    sqWhenThisYear: string;
    sqWhenLastYear: string;
    sqWhenLast7: string;
    sqWhenLast30: string;
    sqWhenInMonth: string;
    sqWhenInYear: string;
    sqWhenRange: string;
    sqChipToday: string;
    sqChipYesterday: string;
    sqChipThisWeek: string;
    sqChipLastWeek: string;
    sqChipThisMonth: string;
    sqChipLastMonth: string;
    sqChipThisYear: string;
    sqChipLastYear: string;
    sqChipLast7: string;
    sqChipLast30: string;
    /** Shown while the advanced voice agent reads the clip. */
    agentUnderstanding: string;
    agentHeard: string;
    agentEdit: string;
    agentDone: string;
    agentCouldNotRun: string;
    agentProblem: string;
    /** After the assistant asks something: speak the answer. */
    agentAnswer: string;
    agentTypePlaceholder: string;
    agentTypeSend: string;
    agentTypeMic: string;
    agentOtherGroup: string;
    agentSearchGroups: string;
    agentNoGroupMatch: string;
    agentNothingToDo: string;
    agentQuotaLeft: string;
    agentTrialQuotaLeft: string;
    /** The same, with the day the pool closes. */
    agentTrialQuotaLeftUntil: string;
    confirmUnderstood: string;
    confirmEditHint: string;
    confirmEditAll: string;
    confirmAmount: string;
    confirmPaidFor: string;
    confirmJustMe: string;
    confirmWhichGroup: string;
    confirmNewGroup: string;
    confirmOtherGroup: string;
    confirmChooseAll: string;
    confirmNote: string;
    confirmNotePlaceholder: string;
    confirmAdd: string;
    confirmClear: string;
    confirmPersonMissing: string;
    confirmPickGroup: string;
    confirmNeedAmount: string;
    confirmHeardNow: string;
    confirmGroupLabel: string;
    confirmDescription: string;
    confirmCategory: string;
    confirmDate: string;
    confirmNoteLabel: string;
    confirmNoteHint: string;
    confirmToday: string;
    confirmYesterday: string;
    /** Cloud voice switched off in Settings. */
    agentQuotaFallback: string;
    /** Card text (the next ones too): {placeholders} are filled in. */
    agentAdd: string;
    agentPaid: string;
    agentYou: string;
    agentSplitEqual: string;
    agentNotSplit: string;
    agentSplitExact: string;
    agentSplitPercent: string;
    agentSplitShares: string;
    agentJustYou: string;
    agentIncome: string;
    agentBill: string;
    agentDue: string;
    agentSettle: string;
    agentRemind: string;
    agentCreateGroup: string;
    agentWithPeople: string;
    agentAddMember: string;
    agentUnknownGroup: string;
    agentUnknownPerson: string;
  };
  voiceRecorder: {
    row: string;
    rowHint: string;
    title: string;
    consentTitle: string;
    consentBody: string;
    consentNames: string;
    consentAgree: string;
    labelField: string;
    labelPlaceholder: string;
    backgroundField: string;
    accentField: string;
    bgEnglish: string;
    bgTamil: string;
    bgHindi: string;
    bgArabic: string;
    bgOther: string;
    accentIndian: string;
    accentSouthIndian: string;
    accentNorthIndian: string;
    accentGulf: string;
    accentBritish: string;
    accentAmerican: string;
    accentOther: string;
    startSession: string;
    resumeSession: string;
    newSession: string;
    progress: string;
    tapToRecord: string;
    tapToStop: string;
    listening: string;
    saving: string;
    next: string;
    reRecord: string;
    skip: string;
    finish: string;
    allDone: string;
    shareRecordings: string;
    deleteAll: string;
    deleteTitle: string;
    deleteBody: string;
    deleteConfirm: string;
    cancel: string;
    sharing: string;
    shareUnavailable: string;
    shareFailed: string;
    unavailable: string;
    micDenied: string;
    noSpeech: string;
    onDeviceOn: string;
    onDeviceOff: string;
    saved: string;
    traps: string;
  };
  /**
   * The on-device speech models, and the one screen that manages them.
   *
   * On Android the models are a separate download the phone owns; until one is
   * there the mic falls back to the network recogniser, which is dead on some
   * OEM ROMs. This screen brings that download inside the app instead of asking
   * somebody to go hunting through Android settings for it.
   */
  /** Consent to send voice to third-party AI, and its Settings row. */
  /** Rewarded ads for Free (docs/ads.md): the sheet at the voice and scan limits. {count} is filled in. */
  credits: {
    sheetTitle: string;
    sheetLeft: string;
    sheetHelp: string;
    sheetWatch: string;
    sheetAdded: string;
    sheetBalance: string;
    sheetFull: string;
    sheetFullBody: string;
    sheetGap: string;
    sheetUnavailable: string;
    sheetRetry: string;
    sheetPro: string;
    sheetProSubtitle: string;
    sheetVoice: string;
    sheetPrice: string;
    sheetLater: string;
    sheetStatusEmpty: string;
    sheetWatchSub: string;
    sheetStatusHas: string;
    sheetMiniScans: string;
    sheetMiniScansSub: string;
    sheetMiniAds: string;
    sheetMiniAdsSub: string;
    sheetMiniDevices: string;
    sheetMiniDevicesSub: string;
    sheetContinue: string;
    title: string;
    balance: PluralForms;
    usedOne: string;
    used: string;
    offer: string;
    watch: string;
    tomorrow: string;
    later: string;
    full: string;
    unavailable: string;
    earn: string;
    voice: string;
    scan: string;
    export: string;
    group: string;
    price: PluralForms;
    yourCredits: string;
    yourCreditsHint: string;
    watchSub: string;
    proSub: string;
    getPro: string;
    howUsed: string;
    learnMore: string;
    voiceSub: string;
    scanSub: string;
    exportSub: string;
    groupSub: string;
    buyTitle: string;
    popular: string;
    buy: string;
    neverExpire: string;
    neverExpireSub: string;
    nextAt: string;
    paidNote: string;
    help: string;
  };
  adGates: {
    title: string;
    groupBody: string;
    exportBody: string;
    watchBtn: string;
    proLink: string;
    failedTitle: string;
    failedBody: string;
    groupRetryBtn: string;
    exportRetryBtn: string;
    /** Shown instead of failedTitle when an ad blocker or blocking Private DNS stopped the ad. */
    blockedTitle: string;
    /** Shown instead of failedBody when an ad blocker or blocking Private DNS stopped the ad. */
    blockedBody: string;
    /** Optional credit offer after using an offline pass. */
    creditOfferTitle: string;
    creditOfferBody: string;
    creditUsedToast: string;
    offlineCappedGroup: string;
    offlineCappedExport: string;
  };
  rewardedAds: {
    outOfCredits: string;
    watchShort: string;
    goPro: string;
    balance: string;
    perAdVoice: string;
    watchWithCount: string;
    upgradeBody: string;
    dailyLimit: string;
    adLabel: string;
    removeAds: string;
    voiceTitle: string;
    scanTitle: string;
    voiceBody: string;
    scanBody: string;
    watch: string;
    tryAgain: string;
    upgrade: string;
    notNow: string;
    done: string;
    preparing: string;
    confirming: string;
    creditedVoice: string;
    creditedScan: string;
    pending: string;
    closedEarly: string;
    noFill: string;
    offline: string;
    consent: string;
    unavailable: string;
    error: string;
    footnote: string;
    /** Privacy screen row (shown only to people who can be offered ads). */
    adChoicesRow: string;
    adChoicesHint: string;
    adChoicesNone: string;
  };
  voiceConsent: {
    title: string;
    subtitle: string;
    step1Title: string;
    step1Body: string;
    step2Title: string;
    step2Body: string;
    step3Title: string;
    step3Body: string;
    allow: string;
    notNow: string;
    learnMore: string;
    row: string;
    toggle: string;
    languagesRow: string;
    languagesHint: string;
  };
  /** Corrections and undo after the assistant saves an expense. */
  corrections: {
    changedAmount: string;
    changedDate: string;
    changedName: string;
    changedCurrency: string;
    changedGroup: string;
    changedPayer: string;
    personalName: string;
    undo: string;
    restore: string;
    removed: string;
    restored: string;
    undone: string;
    change: string;
    unchanged: string;
    couldNotUndo: string;
    undoLoanSettled: string;
    couldNotChange: string;
    needsConnection: string;
    couldNotUse: string;
    undoA11y: string;
    restoreA11y: string;
    updated: string;
  };
  /** Notification preferences, and what the phone will and will not allow. */
  notifications: {
    title: string;
    importantTitle: string;
    pushSub: string;
    emailSub: string;
    neverSpam: string;
    onThisPhone: string;
    offOnPhone: string;
    permissionOn: string;
    permissionOff: string;
    permissionUnset: string;
    granted: string;
    denied: string;
    undetermined: string;
    asking: string;
    turnOn: string;
    pushSection: string;
    involvesMe: string;
    involvesMeBody: string;
    settlementRequests: string;
    settlementRequestsBody: string;
    nudges: string;
    nudgesBody: string;
    digest: string;
    digestBody: string;
    companyUpdates: string;
    companyUpdatesBody: string;
    /** The weekly email is not a push notification, so it gets its own section. */
    emailSection: string;
    emailAll: string;
    emailAllBody: string;
    weeklyEmail: string;
    weeklyEmailBody: string;
    failDenied: string;
    /** Settings row status, from the phone's permission: on / not asked / refused. */
    rowOn: string;
    rowOff: string;
    rowOffInPhone: string;
    failUnsupported: string;
    failNotSignedIn: string;
    failNotConfigured: string;
    failSaveFailed: string;
    footnote: string;
    /**
     * The one group on this screen our servers never see: reminders this phone
     * raises itself, out of what it already holds. Its own section because "we
     * send you this" and "your phone reminds you" are different promises, and
     * because this one keeps working with no signal and no push credentials.
     */
    localSection: string;
    savedForLater: string;
    savedForLaterBody: string;
    planBills: string;
    planBillsBody: string;
    planRecap: string;
    planRecapBody: string;
    planDaily: string;
    planDailyBody: string;
    plan: {
      title: string;
      bill: string;
      billCovered: string;
      billHidden: string;
      weekLess: string;
      weekMore: string;
      weekPlain: string;
      weekHidden: string;
      monthLeft: string;
      monthOver: string;
      monthHidden: string;
      daily: string;
      dailyHidden: string;
      forecast: string;
    };
  };
  /** Attaching an email or phone to the account you already have (ADR-006). */
  /** The ask to add a phone number, shown after sign-in until one is linked. */
  phonePrompt: {
    title: string;
    body: string;
    discoveryHint: string;
    add: string;
    later: string;
    sendCode: string;
    codeSent: string;
    didntReceive: string;
    retry: string;
    retryIn: string;
    confirm: string;
    changeNumber: string;
    done: string;
    doneAction: string;
  };
  /** The in-app update bar above the navigation. */
  storeUpdate: {
    available: string;
    downloading: string;
    readyTitle: string;
    ready: string;
    downloadingAction: string;
    restart: string;
    notNow: string;
  };
  contact: {
    unlink: string;
    unlinkPhoneTitle: string;
    unlinkPhoneBody: string;
    unlinkEmailTitle: string;
    unlinkEmailBody: string;
    unlinkFrom: string;
    relinkFrom: string;
    onlyWayIn: string;
    addAnother: string;
    title: string;
    securityTitle: string;
    securitySub: string;
    linkedAccounts: string;
    personalDetails: string;
    signedIn: string;
    guestBody: string;
    memberBody: string;
    email: string;
    phone: string;
    alreadyAdded: string;
    emailAddress: string;
    phoneNumber: string;
    emailPlaceholder: string;
    phonePlaceholder: string;
    codeEmailed: string;
    codeTexted: string;
    verificationCode: string;
    confirm: string;
    sendCodeEmail: string;
    sendCodePhone: string;
    /** Why a text code could not be sent or checked, by what the person can do. */
    phoneErrors: {
      invalidNumber: string;
      tooMany: string;
      unavailable: string;
      network: string;
      invalidCode: string;
      expired: string;
    };
    useDifferent: string;
    added: string;
    signInMethodsTitle: string;
    signInMethodsBody: string;
    link: string;
    /**
     * The spoken label for one provider's Link button. The visible pill says
     * only "Link", which is right beside the name and wrong on its own: with
     * two providers listed, a screen reader would otherwise announce two
     * identical buttons. `{provider}` is the brand name, never translated.
     */
    linkProvider: string;
    linked: string;
    footnote: string;
    /** Shown when a guest is sent here by a limit rather than arriving on their own. */
    gateTitle: string;
    gateGroupBody: string;
    gateExpiredBody: string;
    /** A guest sent here from an invite: make the account, then the join finishes. */
    gateJoinBody: string;
  };
  /** Entry copy — the signed-out screens (phone, verify-email, guest intro,
      gateway legal) and the push soft-ask. Kept translatable and RTL-safe. */
  entry: {
    /** The phone step's placeholder and its one line on privacy. */
    phonePlaceholder: string;
    phoneNote: string;
    verifyPhoneTitle: string;
    verifyPhoneBody: string;
    resendCode: string;
    checkInboxTitle: string;
    checkInboxBody: string;
    checkInboxBodyNoEmail: string;
    linkResent: string;
    notConfirmedYet: string;
    confirmedContinue: string;
    resendLink: string;
    /** The email OTP screen (see `app/verify-email`). */
    emailCodeTitle: string;
    emailCodeBody: string;
    resendIn: string;
    resendLimit: string;
    changeEmail: string;
    guestIntroTitle: string;
    guestIntroBody: string;
    /** Carries `{terms}` and `{privacy}` placeholders — the two linked words. */
    agreeTerms: string;
    termsWord: string;
    privacyWord: string;
    notifyTitle: string;
    notifyBody: string;
    notifyEnable: string;
    /** Carries a `{group}` placeholder — the group somebody just joined. */
    notifyJoinBody: string;
    notifyNotNow: string;
    clear: string;
    continueLabel: string;
  };
  /** The one-time coach-mark tour over Home (see `lib/tour`). */
  tour: {
    badge: string;
    next: string;
    done: string;
    replay: string;
    introTitle: string;
    introBody: string;
    balanceTitle: string;
    balanceBody: string;
    groupTitle: string;
    groupBody: string;
    expenseTitle: string;
    expenseBody: string;
    doneTitle: string;
    doneBody: string;
  };
  /** The welcome and the ways in (ADR-006: nobody registers to split a bill). */
  signIn: {
    /** The door's floating example cards. */
    chipRent: string;
    chipTrip: string;
    chipDinner: string;
    /** The door's line under the headline, and its divider's capitalised form. */
    heroTagline: string;
    orContinueWithCap: string;
    tagline: string;
    splitAnything: string;
    welcomeBody: string;
    startNow: string;
    haveAccount: string;
    /** The muted question before the "Log in" link on the sign-up welcome. */
    haveAccountPrompt: string;
    /** The muted question before the "Create account" link on the login welcome. */
    newHerePrompt: string;
    welcomeBack: string;
    keepOnNextPhone: string;
    guestAddWay: string;
    signInHowever: string;
    sendMeACode: string;
    useAPassword: string;
    phoneNumber: string;
    sendCode: string;
    codeSentTo: string;
    enterCodeTitle: string;
    verify: string;
    differentNumber: string;
    identifier: string;
    identifierPlaceholder: string;
    password: string;
    passwordHint: string;
    addToAccount: string;
    createAccount: string;
    signInAction: string;
    switchToSignIn: string;
    switchToSignUp: string;
    continueGoogle: string;
    signInGoogle: string;
    continueApple: string;
    signInApple: string;
    orSignInWith: string;
    /** The word on the hairline between the provider buttons and the form. */
    or: string;
    /** The email path, named beside "Continue with Google" so the ways in read
     *  as one list rather than a list and an exception. */
    continueEmail: string;
    /** Phone as its own top-level way in on the auth screens. */
    continuePhone: string;
    /** Spoken labels for the reveal toggle on the password field. */
    showPassword: string;
    hidePassword: string;
    continueGuest: string;
    guestFootnote: string;
    /** The passwordless email-code way in, and the recovery link beside the
        password field. */
    passwordShort: string;
    emailAddress: string;
    emailMeACode: string;
    textMeACode: string;
    /** The seam above the icon tiles (Google, Apple, phone). */
    orContinueWith: string;
    /** The one muted line under each door's title. */
    loginSubline: string;
    signupSubline: string;
    /** One-word captions under the icon tiles; the spoken label is the full sentence. */
    providerGoogle: string;
    providerApple: string;
    providerPhone: string;
    providerEmail: string;
    /** Carries {value} — the address the code was mailed to. */
    emailCodeSentTo: string;
    resendCode: string;
    /** Carries {s} — seconds left on the one-minute resend cool-down. */
    resendIn: string;
    usePasswordInstead: string;
    /** Shown when the email-code or forgot-password link is tapped with no
        address typed, since both mail to whatever is in the field. */
    enterEmailFirst: string;
    enterEmailOrPhoneFirst: string;
    /** Fallback when a sign-in attempt fails with nothing a person can act on. */
    couldNotSignIn: string;
    /** What `phone-verify` refused with, by its error code. */
    phoneServerErrors: {
      tooMany: string;
      alreadyUsed: string;
      notVerified: string;
      unavailable: string;
      misconfigured: string;
      phoneTaken: string;
    };
    /** A guest tried to add a Google/Apple login that already has its own
        Waves account. Carries {provider}. */
    accountTakenTitle: string;
    accountTakenBody: string;
    /** What stays behind on the guest account. */
    accountTakenNote: string;
    switchAccount: string;
    stayGuest: string;
    restartToMirror: string;
    restartToUnmirror: string;
  };
  /** The three tabs, and the inbox behind the bell. */
  tabs: {
    guestBanner: string;
    guestBannerBody: string;
    guestDaysLeft: PluralForms;
    guestReadOnly: string;
    addYourDetails: string;
    loadingGroups: string;
    noGroups: string;
    noGroupsBody: string;
    activityEmptyBody: string;
    quickActions: string;
    viewMore: string;
    fromContacts: string;
    addFromContacts: string;
    /** Title of the header `+` menu and its primary empty-state button — the
        umbrella verb over add-a-person / from-contacts / scan. */
    addSomeone: string;
    /** The hero pill's label, beside a person-plus glyph. */
    friendShort: string;
    /** The Friends screen with nobody in it yet — not the same state as being
        square with people you do have, which is `allSquare` below. */
    noFriends: string;
    noFriendsBody: string;
    /** Friends list search box (shown once the list is long) and its no-match line. */
    searchFriends: string;
    noFriendMatches: string;
    noFriendsInFilter: string;
    settledChip: string;
    allSquare: string;
    allSquareBody: string;
    owesYou: string;
    youOweThem: string;
    /** The friends balance card's two-column row, left side — "Owed to you"
     *  over the figure, the same shape Home's own card wears over "You lent". */
    owedToYouLabel: string;
    /** Either side of that same row's count, under the figure — "17 friends". */
    friendCount: PluralForms;
    /** Headline card label over the overall per-currency balances. */
    overall: string;
    /** Headline line when a currency's overall net is in your favour. */
    youAreOwed: string;
    nobodyOwesYou: string;
    youAreNotBehind: string;
    inOneGroup: string;
    acrossGroups: PluralForms;
    moreCurrencies: PluralForms;
    notJoined: string;
    group: string;
  };
  /** The dashboard hero carousel's action slides — the promo-style cards that
      sit in the swipe deck after the balance (scan a receipt, add a person). */
  spaces: {
    personal: string;
    personalBody: string;
    /** Subtitle of the Personal row: the viewer's own money space. */
    moneyBody: string;
    family: string;
    switchTitle: string;
    switchBody: string;
    switchedTo: string;
    createTitle: string;
    createBody: string;
    owner: string;
    manager: string;
    employee: string;
    vendor: string;
    pillLabel: string;
    pillSubtitle: string;
    makeDefault: string;
    removeDefault: string;
    defaultTag: string;
    activeTag: string;
    newByVoice: string;
    moveTo: string;
    moveTitle: string;
    moveBody: string;
    moveEmpty: string;
    movedTo: string;
    moveRetry: string;
    /** "{n} added by voice — review", the strip over a space's list. */
    addedByVoice: PluralForms;
  };
  dashHero: {
    scanTitle: string;
    scanBody: string;
    scanCta: string;
    inviteTitle: string;
    inviteBody: string;
    inviteCta: string;
    /** Net-slide labels: where you stand overall, owe↔owed folded in (the
     *  figure is shown absolute, so the direction lives in the label). */
    netOwed: string;
    netOwe: string;
    /** Gross-slide labels: the whole of one side, before the net folds the
     *  two together. Only ever shown for the side the net figure omits. */
    owedToYou: string;
    owedByYou: string;
    /** Balance-deck slide label: your spend so far in the current month. */
    monthSpent: string;
    /** The hero greeting over the name: "Hi, {name}". */
    hi: string;
    /** Time-of-day line under the greeting. */
    morning: string;
    afternoon: string;
    evening: string;
    /** A11y labels for the balance eye toggle. */
    hideBalance: string;
    showBalance: string;
  };
  /** Settings › Delete my data: the warning, the pills and the stat labels. */
  deleteForm: {
    heroTitle: string;
    staysPill: string;
    subscriptionTitle: string;
    subscriptionBody: string;
    goesPill: string;
    cannotRecover: string;
    statGroups: string;
    balancesLoading: string;
    balancesError: string;
    statExpenses: string;
    statSettlements: string;
    statUnsettled: string;
    statCurrencies: PluralForms;
  };
  /** Settings › Export your data: the promise card, the tiles and the included note. */
  exportForm: {
    freeBadge: string;
    jsonSub: string;
    csvSub: string;
    pdfSub: string;
    everything: string;
    everythingSub: string;
    oneGroup: string;
    oneGroupSub: string;
    includedTitle: string;
    includedBody: string;
    exportAction: string;
    pickGroup: string;
  };
  /** Settings › Receiving payments: header lines and the country card. */
  receiving: {
    title: string;
    subtitle: string;
    howSub: string;
    change: string;
    settlesWith: string;
    other: string;
  };
  /** The Activity screen: its subtitle, filter chips and row menu. */
  departedExpenses: {
    all: string;
    adminOnly: string;
    offlineRetry: string;
    youLent: string;
    youOwe: string;
    selectAll: string;
    dateNewest: string;
    dateOldest: string;
    amountSort: string;
    equalShare: string;
    customShare: string;
    paidBy: string;
    selectedShares: string;
    splitOthers: string;
    expenseCount: PluralForms;
    isOwed: PluralForms;
    title: string;
    owed: PluralForms;
    equal: PluralForms;
    perEach: string;
    splitAmong: PluralForms;
    custom: PluralForms;
    keep: string;
    shareEqually: string;
    paid: PluralForms;
    settle: string;
    confirm: PluralForms;
    dialog: string;
    onlyViewer: string;
    onlyViewerDialog: string;
    bannerTitle: string;
    decideFor: string;
    banner: PluralForms;
    decide: string;
    keepAsIs: string;
    offline: string;
    memberRow: string;
    activity: PluralForms;
    activityUndone: string;
    undo: string;
    modeTitle: string;
    otherWays: string;
    modeKeep: string;
    modeKeepHint: string;
    modeShare: string;
    modeShareHint: string;
    modeProportion: string;
    modeProportionHint: string;
    modeEqual: string;
    modeEqualHint: string;
    modeChange: string;
    nobodyLeft: string;
    previewDialog: string;
    previewMore: string;
    resplitSub: PluralForms;
    resplitInfo: string;
    resplitInfoBody: string;
    settledBanner: string;
    stillOwes: string;
    stillOwed: string;
    sumRe: string;
    sumTotal: string;
    sumYours: string;
    searchExpenses: string;
    totalLine: string;
    eachPill: string;
    yourSharePill: string;
    showAll: PluralForms;
    undoNote: string;
  };
  activityScreen: {
    /** Names an expense with no description and no category: "Added an expense". */
    anExpense: string;
    subtitle: string;
    noneForFilter: string;
    /** "Imported {n} expenses": the feed row for one import into a group. */
    importedHeadline: PluralForms;
    /** The same event as a sentence, from the reader's side: "{who} imported {n} expenses". */
    importedSentence: PluralForms;
    importUndoneHeadline: string;
    /** "{who} undid an import". */
    importUndoneSentence: string;
    /** "Rent received {amount}": a Family group's rentals. */
    rentRecordedHeadline: string;
    /** "{who} recorded rent received {amount}". */
    rentRecordedSentence: string;
    /**
     * The group's own settings and people changing (`group_updated`,
     * `member_*`, `claimed`, `merged`): each a verb-first headline with
     * `{name}`-style holes, and `sentence` putting `{who}` in front of
     * `{event}` for the spoken label ("{who} {event}", "{who} ने {event}").
     */
    group: {
      renamed: string;
      nameCleared: string;
      description: string;
      type: string;
      datesSet: string;
      datesCleared: string;
      tag: string;
      tagCleared: string;
      currency: string;
      convertOn: string;
      convertOff: string;
      cover: string;
      currencyAdded: string;
      currencyRemoved: string;
      rateChanged: string;
      archived: string;
      unarchived: string;
      simplifyOn: string;
      simplifyOff: string;
      budget: string;
      budgetCleared: string;
      stops: string;
      families: string;
      familiesSetup: string;
      familiesAdded: string;
      familiesRemoved: string;
      familiesCleared: string;
      changed: string;
      memberAdded: string;
      memberRemoved: string;
      memberLeft: string;
      madeAdmin: string;
      madeMember: string;
      claimed: string;
      merged: string;
      sentence: string;
    };
  };
  /** Create a new group: header line, field labels and examples, row subtitles. */
  newGroupForm: {
    title: string;
    headerSub: string;
    tagline: string;
    nameExample: string;
    whatFor: string;
    descriptionExample: string;
    addFriendsSub: string;
    addContacts: string;
    personPlaceholder: string;
    groupType: string;
    groupTypeSub: string;
    datesSub: string;
    budgetSub: string;
    ratesSub: string;
    tripCurrency: string;
    addCurrency: string;
    simplifySub: string;
    suggested: string;
    descriptionLabel: string;
    optional: string;
    seeAll: string;
    moreOptions: string;
  };
  /** The Save an expense screen's row subtitles, header line and receipt / location tiles. */
  captureForm: {
    headerSub: string;
    category: string;
    categorySub: string;
    paidWithSub: string;
    groupSub: string;
    dateSub: string;
    receiptSub: string;
    browse: string;
    optional: string;
    addLocationSub: string;
    pickOnMapSub: string;
    searchCurrency: string;
    recentlyUsed: string;
    allCurrencies: string;
    noCurrencyMatch: string;
  };
  /** The dashboard: the balance card, the action tiles and the groups list. */
  homeDash: {
    creditsTitle: string;
    getCredits: string;
    creditOne: string;
    creditMany: string;
    creditReward: string;
    creditPro: string;
    totalOwed: string;
    totalOwe: string;
    totalSettled: string;
    downloadingGroups: string;
    spentThisMonth: string;
    vsLastMonth: string;
    periodOverall: string;
    periodMonth: string;
    youLent: string;
    youOwe: string;
    settleUp: string;
    newGroup: string;
    createGroup: string;
    scanQrCode: string;
    joinLinkOrCode: string;
    addExpense: string;
    reports: string;
    settleTitle: string;
    settleEmpty: string;
    settleSubtitle: string;
    settleSquareBody: string;
    settleAllDone: string;
    settleAllDoneBody: string;
    settleCreate: string;
    settleScan: string;
    settleInvite: string;
    /** "{members} · Last activity {when}" under a group's name. */
    settleMeta: string;
    settleAllGroups: string;
    /** "Across 4 groups", under each side of the balance card. */
    acrossGroups: PluralForms;
    /** "From 3 people", under each side of the Friends balance card. */
    acrossPeople: PluralForms;
    /** "To 2 people", under the To pay tile. */
    toPeople: PluralForms;
    /** Hero label, tiles and the muted lines for other currencies. */
    withPeople: string;
    toCollect: string;
    toPay: string;
    allSettled: string;
    /** "Also owed {amount}" / "Also owe {amount}". */
    alsoOwed: string;
    alsoOwe: string;
  };
  /** The rotating "did you know" tips card on the dashboard — one useful,
   *  app-specific hint at a time, dismissible for good. */
  tips: {
    label: string;
    action: string;
    voiceTitle: string;
    voiceBody: string;
    splitTitle: string;
    splitBody: string;
    remindTitle: string;
    remindBody: string;
    offlineTitle: string;
    offlineBody: string;
    scanTitle: string;
    scanBody: string;
  };
  /** Merging same-person guests into one on the Friends screen (irreversible). */
  mergePeople: {
    entry: string;
    title: string;
    subtitle: string;
    empty: string;
    emptyTitle: string;
    backToFriends: string;
    nameLabel: string;
    namePlaceholder: string;
    /** Caption under the name field while it still holds the suggested name,
     *  so a pre-filled name reads as a default rather than a decision. */
    nameSuggested: string;
    /** Spoken label for the tick beside a guest we hold contact details for. */
    hasContact: string;
    /** Row line for a guest whose membership is still only in the local queue. */
    pendingTag: string;
    /** Why the merge is held while one of the picked people has not synced. */
    pendingBlocked: string;
    /** A picked contact's name fitted several guests, so none was ticked.
     *  `{name}` is the contact's name. */
    contactAmbiguous: string;
    /** Names everybody being folded, in the irreversibility dialog.
     *  `{people}` is the comma-joined list. */
    warningWho: string;
    /** Draws the rest of the mergeable roster. `{n}` is how many are hidden. */
    showAllGuests: PluralForms;
    warningTitle: string;
    warningBody: string;
    cta: string;
    selected: PluralForms;
    merged: string;
    errorTooFew: string;
    errorNotMergeable: string;
    errorNameRequired: string;
    errorNotSignedIn: string;
    /** The merge's kept number was refused: no country code, or not a number. */
    errorPhoneInvalid: string;
    /** The merge's kept email was refused: not an address. */
    errorEmailInvalid: string;
    errorGeneric: string;
    /** The sheet that shares a group join link per group the merged person is in. */
    inviteSheetTitle: string;
    /** `{name}` is the merged person's name. */
    inviteSheetBody: string;
    /** Share a join link for one group in that sheet. */
    inviteShare: string;
    /** Caption under the merged name, on the confirm hero. */
    heroCaption: string;
    /** Header over the list of people currently in the merge. `{n}` is the count. */
    peopleHeader: PluralForms;
    /** Button that assigns the merged person a real contact (names the merge). */
    addPerson: string;
    /** That button's label once a contact is linked. `{name}` is the contact. */
    assignedTo: string;
    /** Empty state of the add sheet when every mergeable guest is already in. */
    noMoreGuests: string;
    /** Contextual card on Friends when duplicate guests exist, inviting a merge. */
    hint: string;
    /** Slim strip on Friends naming how many likely-duplicate guests were spotted
     *  (same name across groups). `{n}` is the count. */
    duplicates: PluralForms;
    /** The pinned footer button, e.g. "Merge 3 people". `{n}` is the live count. */
    mergeCount: PluralForms;
    /** Section label over the suggested duplicate sets. */
    likelyDuplicates: string;
    /** Section label over the hand-picked roster, under the suggestions. */
    pickYourself: string;
    /** Reason line: the sets share a name. */
    reasonSameName: string;
    /** Reason line: the sets share a number. `{phone}` is that number. */
    reasonSamePhone: string;
    /** Reason line: the sets share an email. `{email}` is that address. */
    reasonSameEmail: string;
    /** Joins the signal and the reach: `{signal}` then `{groups}`. */
    reasonJoin: string;
    /** How many groups somebody (or a set) turns up in. `{n}` is the count. */
    groupCount: PluralForms;
    /** Spoken label of a suggestion's Merge pill. `{people}` is their names. */
    mergeSetLabel: string;
    /** The selection bar's count, e.g. "2 picked". */
    picked: PluralForms;
    /** The selection bar while only one person is picked. */
    pickTwo: string;
    /** Spoken label of the search icon that opens the roster filter. */
    searchLabel: string;
    /** Placeholder in that filter. */
    searchPlaceholder: string;
    /** The roster filter matched nobody. */
    noMatches: string;
    /** Title of the confirm sheet: which name the merged person keeps. */
    keepWhichTitle: string;
    /** Caption under {@link keepWhichTitle}. */
    keepWhichBody: string;
    /** Label over the free-text name field in that sheet. */
    otherName: string;
    /** "Keep which details?" section labels: the name, the number, the email. */
    keepName: string;
    keepPhone: string;
    keepEmail: string;
    /** The choice that keeps no number / no email on the merged person. */
    noPhone: string;
    noEmail: string;
    /** Placeholder of the free-text number / email field in that sheet. */
    otherPhone: string;
    otherEmail: string;
    /** The hand-pick section's label when there are no suggestions above it. */
    pickPeople: string;
  };
  /** Group photos are a paid feature; the cover emoji stays free for everyone. */
  /**
   * The word for each drawn group mark (see `components/GroupMark.tsx`). A mark
   * is a picture, and a picture announces nothing: this is what a screen reader
   * says in its place, and what the cover picker labels each tile with.
   */
  groupMarks: {
    beach: string;
    mountain: string;
    tent: string;
    plane: string;
    car: string;
    boat: string;
    home: string;
    building: string;
    bed: string;
    key: string;
    receipt: string;
    coins: string;
    plate: string;
    pizza: string;
    bowl: string;
    coffee: string;
    cake: string;
    drinks: string;
    party: string;
    gift: string;
    heart: string;
    ball: string;
    star: string;
    people: string;
    bag: string;
    gamepad: string;
    more: string;
  };
  /** The icon-and-colour sheet behind a group's mark (`components/CoverEmojiPicker.tsx`). */
  groupIconPicker: {
    categories: {
      travel: string;
      home: string;
      food: string;
      events: string;
      friends: string;
      work: string;
      sport: string;
      money: string;
      other: string;
    };
    colour: string;
    defaultColour: string;
    searchPlaceholder: string;
    noMatches: string;
    quick: {
      food: string;
      travel: string;
      home: string;
      friends: string;
      shopping: string;
      event: string;
      car: string;
      wallet: string;
      game: string;
      other: string;
    };
    colours: {
      lilac: string;
      pink: string;
      peach: string;
      coral: string;
      butter: string;
      mint: string;
      sage: string;
      sky: string;
      indigo: string;
      teal: string;
      berry: string;
      slate: string;
      iris: string;
      blue: string;
      aqua: string;
      green: string;
      yellow: string;
      orange: string;
    };
  };
  groupPhoto: {
    paidHint: string;
  };
  /**
   * The quick expense sheet: the fastest path from "I just paid for something"
   * to a saved expense. An amount, a currency, a place to put it, and nothing
   * else — everything the full form asks about is one tap away through
   * `advanced`, beside the heading, which carries what has already been typed
   * rather than asking for it twice.
   */
  quickExpense: {
    notePlaceholder: string;
    /** The camera button beside the note field. */
    addReceipt: string;
    /** The in-app receipt camera: shutter, flash toggle, gallery button, and
     *  the line shown when camera access is refused and the library opens. */
    receiptShutter: string;
    receiptFlash: string;
    receiptGallery: string;
    receiptCameraDenied: string;
    /** The attached receipt's chip: the "x" that drops it before saving. */
    removeReceipt: string;
    title: string;
    /** Under the title, naming what the sheet is for in one line. */
    subtitle: string;
    /** The "Category (optional)" label, and the dropdown pill's fallback
     *  before anything is chosen. */
    category: string;
    /** The "(optional)" that follows the category label, said separately so
     *  it can be drawn in a quieter weight than the label itself. */
    categoryOptional: string;
    /** The dropdown pill's spoken form. {category} is what it currently shows. */
    /** The circular row's last glyph: the rest of the catalog, in a sheet. */
    moreCategories: string;
    /** The short link beside "Where does it go?" — opens the full form's own
     *  split editor, the one place this sheet's always-equal split can be
     *  changed. */
    splitLink: string;
    /** Above the row of recent destinations. */
    where: string;
    /** Opens the full Groups/People picker the voice review already uses —
     *  everywhere the five chips could not fit. */
    otherPlaces: string;
    /** Beside the heading: leaves for the full form, carrying the amount,
     *  currency and place. Named for what is on the other side rather than for
     *  the leaving, because it is the same expense either way. */
    advanced: string;
    /** Its spoken form, which can afford the sentence a header-sized button
     *  cannot. */
    advancedLong: string;
    save: string;
    /** Under the chips, so the split is never a surprise: shared equally, and
     *  the reader paid it. {count} is how many people share it, reader included. */
    splitEqually: string;
    /** The private ledger — not a group, and not a split. */
    justMe: string;
    /** Nothing to suggest yet, so the picker is the way through. */
    noPlacesYet: string;
    /** Under Save when the amount is in a currency the group has pinned a rate
     *  for: it converts with the group's own number, so the figure counted is
     *  worked out rather than typed. {currency} and {group}. */
    atGroupRate: string;
    /** Under Save when the currency is not the group's and no rate is pinned:
     *  it saves anyway, in the currency it was paid in, and counts towards the
     *  group once somebody gives it a rate. {currency} and {group}. */
    keptInCurrency: string;
    /** Under Save when there is nobody to record as the payer, so what gets
     *  written is a draft rather than an expense. Says what will happen
     *  instead of what is wrong: the sheet never refuses. {group}. */
    keptForGroup: string;
    /** Under Save when the private ledger is the destination: no split, no
     *  payer, nobody owes anybody. */
    onlyYouPersonal: string;
    justMeHint: string;
    /** The button beside Save: keeps the amount against the chosen group
     *  without becoming an expense. Always offered, and the only thing offered
     *  when the currency is not the group's — nothing is converted for you
     *  (ADR-003), so an expense cannot be written without a rate. Short because
     *  it shares its line with Save. */
    saveDraft: string;
    /** Its spoken form, which says what "Draft" is short for. */
    saveDraftLong: string;

    /** The stepper either side of the amount. {amount} is what one tap is
     *  worth, which changes with the size of the figure. */
    stepUp: string;
    stepDown: string;
    /** The unit pill beside the figure. {currency} is the code it shows. */
    pickCurrency: string;
    again: string;
  };
  /** Captures (A34): an expense caught before it has a group, kept in a personal inbox. */
  captures: {
    fromWatch: string;
    fromWidget: string;
    watchWaitingTitle: string;
    watchWaitingBody: string;
    /**
     * The reader's own state, which replaced the paragraph of instructions that
     * used to sit at the top of Review. An instruction is what you show somebody
     * you are about to make work; when the app is doing the work the honest
     * object is a state. Only ever shown while something really is watching.
     */
    watching: string;
    /**
     * The two piles Review is cut into: what the app is sure of, and what it
     * read but was not certain about. Sections, not tabs — see lib/reviewFeed.ts.
     * The `…Count` forms are the spoken name of each heading, count and all.
     */
    sectionReady: string;
    /**
     * The two errands Review sorts: what the app found, and what you added.
     *
     * `tabFound` is kept as the spoken, longer form of the same idea, for the
     * places that describe the pile in a sentence rather than label it.
     */
    tabFound: string;
    /** The first Review tab: rows read from an imported bank statement. */
    tabStatements: string;
    tabAdded: string;
    amountUnknown: string;
    /** The hero's line over the count of drafts still waiting to be filed. */
    heroWaiting: string;
    /** The hero's figure when nothing is waiting. */
    heroCaughtUp: string;
    /** One question for a whole ticked pile, rather than one question each. */
    dismissManyConfirm: PluralForms;
    /** Turns the tick boxes on, so several drafts can be placed at once. */
    select: string;
    sectionLook: string;
    readyCount: PluralForms;
    lookCount: PluralForms;
    /** The chip on a row with no destination to name. It asks; it never guesses. */
    whichGroup: string;
    /** The one gesture, in words. Also the ⋯ sheet's first row when it applies.
     *  "File to" read as a noun — a document — rather than as the verb it was
     *  meant to be; the other three dictionaries had been saying "add to" all
     *  along, so English was the odd one out rather than the standard. */
    fileTo: string;
    fileAllSuggested: string;
    /**
     * The other gesture: a credit-card bill, a transfer to yourself, rent nobody
     * splits. An inbox you can only add from fills with noise and gets abandoned.
     */
    notAnExpense: string;
    notAnExpenseDone: string;
    /**
     * The zero state, which is the state Review is trying to reach — it is the
     * app's list of questions, and a good week is one where it has none.
     */
    /** An empty tab while the other tab still has something waiting. */
    emptyTabTitle: string;
    /** `{tab}` is the other tab's name. */
    emptyTabWaiting: PluralForms;
    /** Switches to the other tab; `{tab}` is its name. */
    emptyTabShow: string;
    nothingNeedsYou: string;
    filedThisWeek: PluralForms;
    title: string;
    captureCta: string;
    paidWith: string;
    payCash: string;
    payCredit: string;
    payDebit: string;
    payForex: string;
    payUpi: string;
    /** The "paid with" row's answer when nobody has said — a real answer, not a
     *  blank, for the one field capture lets stand undecided. */
    paidNotSaid: string;
    group: string;
    decideLater: string;
    groupPickerTitle: string;
    groupPickerBody: string;
    /** Warned before the choice: the private ledger keeps amounts, not images. */
    justMeDropsPhoto: string;
    groupSectionCurrentTrip: string;
    groupSectionRecent: string;
    groupSectionAll: string;
    splitLaterHint: string;
    currencyLabel: string;
    /** Spoken label for the amount stepper. */
    amountUp: string;
    amountDown: string;
    currencyPickerTitle: string;
    newTitle: string;
    editTitle: string;
    edit: string;
    emptyBody: string;
    /** Phrases inside `emptyBody` drawn heavier. Missing from the text, nothing is emphasised. */
    emptyEmphasisLead: string;
    heroSubtitle: string;
    heroSubtitleSorted: string;
    savedPersonal: string;
    savedReview: string;
    savedNoPhoto: string;
    openSaved: string;
    emptyEmphasisPhoto: string;
    amount: string;
    description: string;
    descriptionPlaceholder: string;
    category: string;
    date: string;
    receipt: string;
    addReceipt: string;
    previewReceipt: string;
    reading: string;
    notSynced: string;
    /** The collapsible voice-batch row: its "{n} expenses" title and the
     *  expand/collapse control's accessibility labels. */
    batchExpenses: PluralForms;
    expandBatch: string;
    collapseBatch: string;
    /** One-line hint under a voice batch, so a person knows the folded row can be
     *  assigned whole or opened to handle each spend on its own. */
    batchHint: string;
    /** Confirm body when deleting a whole voice batch at once. */
    deleteBatch: string;
    deleteBatchConfirm: PluralForms;
    /** The batch ⋯ can also place the whole cluster in one group at once: the
     *  menu item, the confirmation once they land, and — because a queued write
     *  can refuse — what is said when only some of them made it. */
    assignBatch: string;
    assignedBatch: PluralForms;
    /** A pile of drafts filed into the private ledger — the "Just me" destination. */
    placedInPersonal: PluralForms;
    assignBatchSomeFailed: PluralForms;
    /** Nothing was left to place — another device had already placed them. */
    assignBatchAlreadyDone: string;
    assign: string;
    /** Chip label on a pre-aimed row: "Add to {name}" (the group it was tagged for). */
    addTo: string;
    assignTitle: string;
    /** The assign sheet's own way to the editor: a pencil beside the amount
     *  it is about to place, so fixing a wrong field never has to mean
     *  backing out to the row's ⋯ first. Shown as a short pill ("Edit
     *  expense") and, with `{item}` replaced by the draft's own name, as the
     *  tap target's screen-reader label. Hidden when more than one draft is
     *  riding on the sheet — there is no single expense left to edit. */
    assignEditExpense: string;
    assignEditExpenseFor: string;
    assignSearch: string;
    assignNew: string;
    justMePersonal: string;
    /** The Review bar's button label: the full words (justMePersonal) are its spoken label. */
    justMePersonalShort: string;
    assignNewBody: string;
    assignNoMatch: string;
    noGroups: string;
    delete: string;
    /** Accessibility label for the row's ⋯ overflow, which holds edit and delete. */
    moreActions: string;
    deleteConfirm: string;
    unassigned: string;
    unassignedBody: PluralForms;
    itemizedTitle: string;
    itemCount: PluralForms;
    couldNotRead: string;
    openingCamera: string;
    savedOnDevice: string;
    couldNotSave: string;
    save: string;
    /**
     * The reminder this phone sets for itself when drafts have been waiting a
     * day. It says how many are waiting and nothing else: a lock screen is
     * readable without unlocking the phone, so no amount, no note and no
     * category may ever be interpolated into either of these.
     */
    /**
     * The title says what the thing *is* and never how many. The count rides on
     * the notification's own badge (`captureNudge/schedule`, Android's
     * `setNumber`, iOS's app badge) the way Gmail's does, and again in the body
     * where there is room to say what it counts. A title carrying the figure
     * spent its width on it and then truncated — "You saved 147 expenses for
     * l…" — which is the worst of both.
     */
    nudgeTitle: string;
    nudgeBody: PluralForms;
    /** The evening check-in, on a day the app has not been opened. Asks; never
     *  claims anything about what was spent, because the phone does not know. */
    checkInTitle: string;
    checkInBody: string;
    /** The compact hero's top-right glyphs. Search opens Bank messages, which
     *  is where Review's own search field already lives (`captures/sms`);
     *  filter opens a small sheet holding whichever of "look now" / "from a
     *  message" this phone's hero used to show inline, now that the row only
     *  has room for two round buttons. */
    /** The pill over the first day heading: "Sort by: {option}", and the
     *  sheet it opens, headed by the plain form of the same question. */
    sortByLabel: string;
    sortTitle: string;
    sortNewest: string;
    sortOldest: string;
    sortAmount: string;
  };
  /** Attaching where a spend happened (A43): the opt-in control on the expense
   *  forms and the tappable place on the expense detail. */
  location: {
    label: string;
    /** The Location row when the pin has no place name. */
    pinnedOnMap: string;
    add: string;
    adding: string;
    remove: string;
    blocked: string;
    unavailable: string;
    openSettings: string;
    openMap: string;
    /** Open the map picker to nudge an existing pin. */
    adjust: string;
    /** Choose a spot on the map by hand (when you are not there). */
    pick: string;
    /** The map picker's header. */
    pickerTitle: string;
    /** How to use the picker — tap to move the pin. */
    pickerHint: string;
    /** Snap the picker to the device's current position (asks permission). */
    useCurrentLocation: string;
    /** Confirm the picked point. */
    usePlace: string;
    /** Accessibility labels for the picker's zoom controls. */
    zoomIn: string;
    zoomOut: string;
  };
  /** The custom expense-tag catalog (extends TDR §8): the create/edit sheet and
   *  the Settings manager. Built-in category labels stay in `categories`. */
  tags: {
    /** Settings menu row + manager screen title. */
    manageTitle: string;
    manageSubtitle: string;
    settingsRow: string;
    newTag: string;
    editTag: string;
    namePlaceholder: string;
    iconLabel: string;
    colourLabel: string;
    yourTags: string;
    builtinSection: string;
    noCustomTags: string;
    reorderHint: string;
    dragHandle: string;
    hide: string;
    show: string;
    deleteConfirm: string;
    saveTag: string;
  };
  /** Backing up scanned receipts to the user's own cloud drive (Drive/Dropbox/OneDrive). */
  storage: {
    usedLabel: string;
    perksTitle: string;
    perkUnlimited: string;
    perkUnlimitedSub: string;
    perkBackup: string;
    perkBackupSub: string;
    perkDevices: string;
    perkDevicesSub: string;
    row: string;
    rowHint: string;
    title: string;
    usedOfCap: string;
    percentUsed: string;
    freeBody: string;
    unlimited: string;
    unlimitedBody: string;
    full: string;
    /** A receipt somebody else kept: only they, or a group admin, may replace it. */
    notUploader: string;
    upgrade: string;
  };
  /**
   * Copying the private "Me" ledger to the person's own Google Drive, and
   * getting it back on a new phone. WhatsApp's chat-backup screen applied to a
   * ledger: back up now, how often, which account, over which network — and the
   * 64-character key without which none of it opens again.
   */
  backup: {
    title: string;
    subtitle: string;
    benefitPrivate: string;
    benefitEncrypted: string;
    benefitRestore: string;
    /** The top card's three-word trust row, before Drive is linked. */
    trustPrivate: string;
    trustEncrypted: string;
    trustRestore: string;
    /** The top card's last-backup line once Drive is linked. `{when}` is date, time and age. */
    lastNever: string;
    lastOk: string;
    lastFailed: string;
    lastFailedSince: string;
    tryAgain: string;
    /** The automatic-backup switch. */
    autoTitle: string;
    /** The Wi‑Fi-only switch's line under its title. */
    wifiOnlySub: string;
    /** The Restore row's line under its title. */
    restoreRowSub: string;
    /** The closing note: what the encryption does and does not promise, per tier. */
    safeTitleStandard: string;
    safeBodyStandard: string;
    safeTitleExtra: string;
    safeBodyExtra: string;
    frequencySub: string;
    freqOffSub: string;
    freqDailySub: string;
    freqWeeklySub: string;
    freqMonthlySub: string;
    networkSub: string;
    networkWifiSub: string;
    networkAnySub: string;
    /** The settings-row label. */
    row: string;
    /** The promise the screen leads with, in whichever form is true. The
     *  Standard one must not borrow the Extra one's claim about Google: on
     *  Standard the key is in the Google account the backup goes to. */
    introStandard: string;
    introExtra: string;
    /** The header's info button, and the sheet it opens — where the two
     *  paragraphs above now live. They are the promise and may not be dropped,
     *  but they answer "how does this work", which is asked once. */
    aboutLabel: string;
    aboutTitle: string;
    /** Shown when this build carries no Drive OAuth client id. */
    unavailable: string;

    /** The card at the top, which wears one of four faces: still reading the
     *  stored state, not set up, set up but never run, and running. The sealed
     *  line is the promise repeated where the good news is. */
    statusChecking: string;
    statusOff: string;
    statusReady: string;
    /** The card on a linked phone that holds nothing yet — a new phone, where
     *  the only sensible button is the one that brings the ledger back. */
    statusFresh: string;
    /** That button. */
    restoreNow: string;
    statusOn: string;
    statusSealedStandard: string;
    statusSealedExtra: string;
    /** How much of the setup is left, under "Not backing up yet". */
    stepsLeft: PluralForms;

    /** The checklist that stands in for the controls until a backup can run. */
    setupSection: string;
    /** "{done} of {total}" — the checklist's own progress. */
    setupProgress: string;
    /** The state word on a step already taken. */
    stepDone: string;
    stepAccountTitle: string;
    stepAccountBody: string;
    stepKeyTitle: string;
    stepKeyBody: string;
    stepSaveTitle: string;
    stepSaveBody: string;

    accountSection: string;
    connect: string;
    connectFailed: string;
    disconnect: string;
    disconnectTitle: string;
    /** What unlinking costs — different in each tier, and neither is true of
     *  the other. Relinking is also the deliberate way back from Extra. */
    disconnectBodyStandard: string;
    disconnectBodyExtra: string;

    backUpNow: string;
    phaseCollecting: string;
    phaseSealing: string;
    phaseUploading: string;
    notificationPreparing: string;
    notificationPreparingBody: string;
    notificationUploading: string;
    notificationUploadingBody: string;
    notificationComplete: string;
    notificationCompleteBody: string;
    notificationFailed: string;
    notificationFailedBody: string;
    notificationPaused: string;
    notificationPausedBody: string;
    notificationCancelled: string;
    backgroundHint: string;
    interruptedHint: string;
    backedUp: PluralForms;
    filesBackedUp: PluralForms;
    filesNotSent: PluralForms;
    filesRestored: PluralForms;
    filesNotRestored: PluralForms;
    backupFailed: string;
    failReconnect: string;
    failFull: string;
    failNetwork: string;
    /** Under a button held down by some other in-flight action on the screen. */
    busy: string;

    never: string;
    /** "{date} · {size}" — when the last backup landed, and how big it was. */
    lastLine: string;

    frequencySection: string;
    freqOff: string;
    freqDaily: string;
    freqWeekly: string;
    freqMonthly: string;
    /** Why "daily" means "daily, when you open the app". */
    frequencyNote: string;
    /** Said next to a schedule that is set and cannot yet run. */
    frequencyBlocked: string;

    networkSection: string;
    networkWifi: string;
    networkAny: string;

    keySection: string;
    keyIntro: string;
    keyPresent: string;
    /** The keystore would not give the key back, or would not take one. */
    keyUnreadable: string;
    keySaveFailed: string;
    /** `{code}` is the support code of a failed backup step. */
    errorCode: string;
    keyCreate: string;
    keyShow: string;
    keyEnter: string;
    keyTitle: string;
    keyWarning: string;
    keyCopy: string;
    keyCopied: string;
    keyConfirm: string;
    keyEnterTitle: string;
    keyEnterBody: string;
    keyEnterPlaceholder: string;
    keyEnterInvalid: string;
    keyEnterSave: string;
    /** The three things a 64-character field owes whoever is typing into it. */
    keyEnterPaste: string;
    keyEnterHint: string;
    keyEnterWhat: string;
    keyEnterWhatBody: string;

    restoreSection: string;
    restoreIntro: string;
    restoreCheck: string;
    restoreFound: PluralForms;
    /** "Backed up {date}" — the found backup's own date. */
    restoreFrom: string;
    restoreNothingNew: string;
    restoreConfirm: string;
    restoreDone: PluralForms;
    restoreFailed: string;
    restoreWrongKey: string;
    /** The sheet for a backup that was found and will not open from here — the
     *  fork stated before the attempt, not a failure reported after it. */
    restoreFoundTitle: string;
    restoreIsExtra: string;
    /** Why a restore is blocked when this phone holds no key. Emphatically
     *  not "create one": a new key cannot open an old backup, and making
     *  one would let the next run overwrite that backup. */
    restoreNeedsKey: string;

    /** The dashboard's one-time offer to bring a backup back after a fresh
     *  sign-in (`lib/backup/restorePrompt`). The body has two forms because an
     *  unlinked phone is about to be handed a Google consent sheet and must be
     *  told so; the tap is the same either way. `restorePromptWhere` is what
     *  makes declining cheap — it names where restore lives afterwards. */
    restorePromptTitle: string;
    restorePromptBody: string;
    restorePromptBodyLink: string;
    /** Spoken label for the primary, which reads only "Restore my data". */
    restorePromptRestoreLabel: string;
    restorePromptLater: string;
    restorePromptLaterLabel: string;
    restorePromptWhere: string;
    /** Restore-or-replace choice, wrong-key line, start-fresh action. */
    keyWrongForBackup: string;
    overwriteTitle: string;
    overwriteBody: string;
    overwriteRestore: string;
    overwriteReplace: string;
    startFresh: string;
    /** The daily "back up" reminder on Home. */
    reminderTitle: string;
    reminderBodyNever: string;
    reminderBodyStale: string;
    reminderAction: string;
    reminderLater: string;
    /** The three cells of the reminder's feature strip — one short label each. */
    reminderFeatureSafe: string;
    reminderFeatureDevices: string;
    reminderFeatureQuick: string;

    /** Why a run did nothing. Each one is a different way out. */
    refusedNotConnected: string;
    refusedNoKey: string;
    /** The found backup is under extra protection and only its key opens it. */
    refusedNeedsKey: string;
    /** A standard backup whose escrowed key has gone from the Drive folder. */
    refusedKeyLost: string;
    refusedOffline: string;
    refusedNetwork: string;
    mobileDataTitle: string;
    mobileDataBody: string;
    mobileDataConfirm: string;
    refusedAuth: string;
    refusedNoBackup: string;
    refusedBusy: string;
    refusedE2eeLoading: string;

    /** Extra protection: the opt-in tier, last on the screen and set apart. */
    extraSection: string;
    extraOn: string;
    extraOff: string;
    extraFootnoteOff: string;
    extraFootnoteOn: string;
    /** The pitch: benefit, then mechanism, then who is locked out. No warning
     *  here — that belongs beside the key, on the screen after this one. */
    extraPitchTitle: string;
    extraPitchBenefit: string;
    extraPitchMechanism: string;
    extraPitchAdversary: string;
    extraTurnOn: string;
    /** What it means once it is on, and why there is no switch back. */
    extraOnTitle: string;
    extraOnBody: string;
    extraNoWayBack: string;
    /** The key, shown on the way in, with the consent gate under it. */
    extraKeyTitle: string;
    extraKeyBody: string;
    /** "{n} records will be locked behind this key" — what is at stake. */
    extraCovers: PluralForms;
    /** Asserted in the past tense, and it names who cannot help. */
    extraConsent: string;
    extraTurningOn: string;
    extraFailed: string;

    /** Screen-reader suffix on a chosen option row. */
    selected: string;
  };
  /** A group: its screen, its settings, and the ways out of it. */
  group: {
    notFound: string;
    /** Group screen expense filters. */
    filterAll: string;
    filterMine: string;
    filterOthers: string;
    allMonths: string;
    viewByDate: string;
    viewByPerson: string;
    filterTitle: string;
    filterSheetTitle: string;
    filterApply: string;
    filterReset: string;
    filterShow: string;
    filterMonth: string;
    filterGroupBy: string;
    billCount: PluralForms;
    searchExpenses: string;
    expenseButton: string;
    noExpenseMatches: string;
    clearExpenseSearch: string;
    membersLabel: string;
    notFoundBody: string;
    notFoundArchived: string;
    /** The not-found screen's actions and its help card. */
    notFoundRetry: string;
    notFoundHome: string;
    notFoundHelpTitle: string;
    notFoundHelp: string;
    loading: string;
    settings: string;
    more: string;
    confirmReceived: string;
    /** The group hero's pill, beside its "+" glyph. Screen readers still hear `addExpense`. */
    heroExpense: string;
    /** A group row's standing, said small under its amount — the short form of
     *  youAreOwed / youOwe / allSettled. */
    rowOwed: string;
    rowYouOwe: string;
    rowSettled: string;
    /** Heading over an incoming settlement claim; `{name}` is the payer. */
    saysTheyPaidYou: string;
    /** The claim heading with the auto-confirm countdown folded in: `{name}` is
     *  the payer, `{window}` the localized "N days to confirm". */
    saysTheyPaidYouWindow: string;
    daysToConfirm: PluralForms;
    /** Summary of many incoming claims: "{n} person/people say they paid you". */
    peopleSaidPaid: PluralForms;
    /** Opens the full pending list; `{count}` is how many claims. */
    reviewClaims: string;
    /** The pending-confirmations screen: title, per-count subtitle, bulk action. */
    pendingTitle: string;
    claimsCount: PluralForms;
    confirmAll: string;
    /** Prompt body for Confirm all; `{count}` is how many. */
    confirmAllBody: string;
    autoConfirms: string;
    activityEmptyBody: string;
    photoUpdated: string;
    nameOptional: string;
    groupName: string;
    /** The group's own sentence about itself, under its name on both the create
     *  and the settings screen. Optional, capped at GROUP_DESCRIPTION_MAX. */
    descriptionOptional: string;
    groupDescription: string;
    descriptionPlaceholder: string;
    /** The cover sheet, reached by tapping the group's mark: pick one of the
     *  drawn marks, put a photo from the phone in its place (a Pro feature),
     *  or drop a photo already set. */
    changeCover: string;
    chooseIcon: string;
    chooseIconHint: string;
    usePhotoHint: string;
    photoIsPaid: string;
    removePhoto: string;
    removePhotoHint: string;
    simplifyDebts: string;
    simplifyDebtsBody: string;
    /** Group settings: the per-group mute switch, and what it does. */
    muteNotifications: string;
    muteNotificationsBody: string;
    simplifyDebtsHint: string;
    createdOn: string;
    changePill: string;
    editGroup: string;
    editGroupHint: string;
    groupDetails: string;
    simplifyDebtsSub: string;
    muteSub: string;
    addMembers: string;
    membersTitle: string;
    inviteToGroup: string;
    inviteToGroupHint: string;
    groupActions: string;
    dataSection: string;
    exitActions: string;
    exitActionsHint: string;
    archiveHintShort: string;
    deleteHintShort: string;
    adminTitle: string;
    openMember: string;
    memberMenu: string;
    coverSubtitle: string;
    coverTabIcon: string;
    coverTabPhoto: string;
    chooseIconStep: string;
    chooseColourStep: string;
    seeAll: string;
    membersHint: string;
    bringThingsIn: string;
    importMessages: string;
    importMessagesHint: string;
    importSplitwise: string;
    importSplitwiseHint: string;
    archiveGroup: string;
    leaveGroup: string;
    /** One line under each of the three exit actions, naming the scope of what
     *  it does: your own list, only you, or everybody in the group. */
    archiveHint: string;
    leaveHint: string;
    deleteHint: string;
    settleFirst: string;
    settleFirstBody: string;
    /** Toast after leaving a group; {name} = group name. */
    leftToast: string;
    leaveQuestion: string;
    leaveBody: string;
    /** Leaving a group in which you are the only member. */
    leaveLastOwner: string;
    /** Leaving while this phone still holds changes for the group the server has not taken yet. */
    leaveUnsent: string;
    leaveLastBody: string;
    settleFirstBalance: string;
    leaveAnyway: string;
    settleFirstSettle: string;
    settleFirstBalanceLabel: string;
    settleFirstClose: string;
    leave: string;
    /** Toast after archiving a group, with Undo; {name} = group name. */
    unarchivedToast: string;
    archivedToast: string;
    archiveQuestion: string;
    archiveBody: string;
    archive: string;
    /** Delete a group for everyone (A49) — admin-only, settled or not. */
    deleteGroup: string;
    deleteQuestion: string;
    deleteBody: string;
    delete: string;
    /** The delete confirmation when balances are still open. The intro heads a
     *  list of `deleteOwesWho` rows (`{from}` owes `{to}`, with the amount drawn
     *  beside it as money rather than folded into the sentence), the count
     *  closes it when there are more than the dialog shows, and the warning says
     *  what is actually being thrown away and for whom. The hint is the same
     *  point made in one line under the button, before it is ever tapped. */
    deleteUnsettledIntro: string;
    deleteOwesWho: string;
    deleteMoreDebts: PluralForms;
    deleteUnsettledWarning: string;
    deleteUnsettledHint: string;
    /** The confirm button when there are open balances to lose. */
    deleteAnyway: string;
    /** The RPC's NOT_ADMIN refusal, in case a non-admin ever reaches it. */
    deleteAdminOnly: string;
    /** The archived-groups screen, its empty state, and the way back. */
    archivedTitle: string;
    archivedEmpty: string;
    archivedEmptyBody: string;
    /** Under the title on the archived screen's scene. */
    archivedSubtitle: string;
    unarchive: string;
    /** Subtitle under Unarchive on a group's own settings screen. */
    unarchiveHint: string;
    /** Caption on an archived row — `{date}` is when it was archived. */
    archivedOn: string;
    nobodyOwes: string;
    spendLine: string;
    spendLineFamily: string;
    recordedNotMoved: string;
    /** Payee's reject action on an incoming "they paid you" claim, and its prompt. */
    rejectSettlement: string;
    rejectTitle: string;
    /** `{name}` is the payer who recorded the payment. */
    rejectBody: string;
    rejectConfirm: string;
    /** Payer's action to withdraw a payment they recorded, and its prompt. */
    /** Toast after confirming a payment you received. */
    paymentConfirmedToast: string;
    /** `{name}` is the payer who withdrew the payment before it was confirmed. */
    paymentWithdrawnToast: string;
    cancelSettlement: string;
    /** Section label above the suggested repayments on the Balances tab. */
    /** Balances tab of a group with no expenses and no payments yet. */
    noBalancesYet: string;
    paymentsToSettle: string;
    /** Section label above the member balance rows. */
    everyonesBalance: string;
    cancelTitle: string;
    /** `{name}` is the payee who would have confirmed. */
    cancelBody: string;
    cancelConfirm: string;
    /** The dismiss button on both prompts — leaves the settlement untouched. */
    keep: string;
    /** The drafts kept against this group, above its ledger: money caught but
     *  not yet an expense, usually because a rate is still missing. */
    draftsHere: string;
    /** One line under the heading. {count} is how many are waiting. */
    draftsHereHint: string;
  };
  /** The people in a group, and the link that brings more in. */
  people: {
    invite: string;
    aloneTitle: string;
    aloneHelper: string;
    addSomeone: string;
    namePlaceholder: string;
    contactPlaceholder: string;
    /** Shown when a number was typed with no country code and none can be read
     *  from the region — the one friendly ask, never a raw internal code. */
    phoneNeedsCountryCode: string;
    yetToJoin: PluralForms;
    sendInviteLink: string;
    memberNotFound: string;
    memberNotFoundBody: string;
    memberNotSaved: string;
    memberNotSavedBody: string;
    memberRefused: string;
    memberRefusedRetry: string;
    memberRefusedRemove: string;
    memberRefusedRemoveTitle: string;
    memberRefusedRemoveBody: string;
    admin: string;
    role: string;
    makeAdmin: string;
    removeAdmin: string;
    /** Compact member page: the role row's label, which opens the toggle
     *  rather than naming the action outright. */
    manageRole: string;
    /** That row's subtitle when the member is an admin today. */
    currentRoleAdmin: string;
    makeAdminTitle: string;
    makeAdminBody: string;
    makeMemberBody: string;
    makeMemberTitle: string;
    makeAdminAction: string;
    makeMemberAction: string;
    /** That row's subtitle when the member is a plain member today. */
    currentRoleMember: string;
    /** Company member page, owner only: role actions and the confirm copy for each. */
    currentRole: string;
    companyMakeOwner: string;
    companyMakeOwnerTitle: string;
    companyMakeOwnerBody: string;
    companyMakeManager: string;
    companyMakeManagerTitle: string;
    companyMakeManagerBody: string;
    companyMakeEmployee: string;
    companyMakeEmployeeTitle: string;
    companyMakeEmployeeBody: string;
    roleRefusedLastOwner: string;
    roleRefusedVendor: string;
    roleRefusedGuest: string;
    /** Member page: the admin-only row that takes somebody out of the group. */
    removeFromGroup: string;
    /** That row's subtitle. */
    removeFromGroupHint: string;
    /** Confirm sheet title; `{name}` is the person. */
    /** Toast after removing someone from a group. */
    removedToast: string;
    removeConfirmTitle: string;
    /** Confirm sheet body; `{name}` is the person. */
    removeConfirmBody: string;
    /** Prefixed to the body when the person owes; `{name}`, `{amount}`. */
    removeConfirmBodyCompany: string;
    removeStillOwes: string;
    /** Prefixed to the body when the person is owed; `{name}`, `{amount}`. */
    removeIsOwed: string;
    adminNote: string;
    adminNeedsAccount: string;
    you: string;
    memberName: string;
    /** Member detail: label over their per-currency outlay (currency exposure),
     *  and the compact page's "Total paid" summary tile. */
    paidAcross: string;
    /** Heading over what this person put into this group. */
    inThisGroup: string;
    /** How many expenses they are part of. */
    expensesLabel: string;
    /** Heading over role and blocking. */
    manageTitle: string;
    /** The compact member page's two-tile card: paid and expense count. */
    groupSummary: string;
    /** That card's link to the group's own spending breakdown. */
    viewDetails: string;
    /** The compact member page's secondary button — opens the group's
     *  existing invite/QR share sheet. */
    shareGroup: string;
    /** The expense list's sort pill, newest-first (the default) and oldest-first. */
    sortNewestFirst: string;
    sortOldestFirst: string;
    /** Said when a typed UPI handle is not a handle. */
    upiInvalid: string;
    ghostNote: string;
    upiForGroup: string;
    upiForGroupNote: string;
    /** The same row where UPI is not the local rail. */
    payForGroup: string;
    payForGroupNote: string;
    inviteTitle: string;
    /** The whole explanation the join link gets — one plain sentence. */
    /** The trust line under the invite card. Carries `{group}`. */
    inviteTrust: string;
    /** "3 people already here" on the invite card. */
    inviteMembersHere: PluralForms;
    /** The primary action: hand the code and the link to somebody. */
    shareInvite: string;
    /** Short label of the last tile in the share row (opens the picture and the OS sheet). */
    shareMore: string;
    inviteLink: string;
    /** Caption over the invite QR code. */
    scanToJoin: string;
    /** Caption over the invite QR: "Scan this QR code to join the {type}". */
    scanToJoinType: string;
    /** Shared invite image: bold line over the QR. */
    cardScanTitle: string;
    /** Shared invite image: line under it, "{type}" is trip/home/event/friends/group. */
    cardScanSubtitle: string;
    /** Shared invite image: divider between the QR and the link. */
    cardOr: string;
    /** Shared invite image: heading of the link box. */
    cardJoinLink: string;
    /** Shared invite image: the (decorative) copy pill. */
    cardCopy: string;
    /** Shared invite image: footer, first point. */
    cardNoApp: string;
    /** Shared invite image: footer, second point. */
    cardJoinFast: string;
    /** Shared invite image: footer, third point. */
    cardStartSplitting: string;
    /** Line under the invite title. */
    inviteSubtitle: string;
    companyInviteSubtitle: string;
    companyScanToJoin: string;
    companyShareMessage: string;
    companyCardScanSubtitle: string;
    companyCardStart: string;
    /** The pill that opens the members screen: "5 members". */
    inviteMembersPill: PluralForms;
    /** Label on the divider above the channel buttons. */
    shareVia: string;
    whatsapp: string;
    shareAnotherWay: string;
    /** The clipboard item on the invite screen's share row. */
    copyLink: string;
    createLink: string;
    /** Admin button after someone was removed: their old link no longer lets them back in. */
    newLink: string;
    newLinkConfirm: string;
    removedHint: string;
    /** removedHint for a business: someone left it, and the link is the way back. */
    companyRemovedHint: string;
    expires: string;
    usesBadge: string;
    shareMessage: string;
    emailSubject: string;
    hideContacts: string;
    browseContacts: string;
    addSomeoneBody: string;
    browseContactsBody: string;
    shareInviteBody: string;
    orAddManually: string;
    contactOptional: string;
    addToGroupButton: string;
    /** The line under "From your contacts", saying which book is read. */
    fromContactsHint: string;
    /** The way in for somebody who joins themselves: link or QR. */
    shareJoinLink: string;
    shareJoinLinkHint: string;
    /** The rule between the invite tiles and the by-name fields. */
    orByName: string;
    /** Short label for the phone-contacts entry point. */
    contacts: string;
    /** Reminding somebody who owes you to settle, gently (ADR-010). */
    remind: string;
    reminded: string;
    remindedToday: string;
    /** A reminder that did not go — not a load failure. */
    remindFailed: string;
    /** Spoken hint on a tappable person row: where the tap goes. */
    seeSharedGroups: string;
    /** Entry-point row and screen heading for adding people out of one of the
     *  user's other groups — the "same five friends, a new trip" case. */
    fromAnotherGroup: string;
    /** The line under that row, saying what pressing it does. */
    fromAnotherGroupHint: string;
    /** Spoken only, on a pickable row: which group this person came from.
     *  Carries `{group}`. */
    fromGroupLabel: string;
    /** Empty state on the "from another group" screen — nobody to offer
     *  because there is no other group yet. */
    noOtherGroupsTitle: string;
    searchPeopleInGroups: string;
    noOtherGroupsBody: string;
  };
  /** One person's profile, finding a person, and your own say in both. */
  person: {
    title: string;
    you: string;
    /** Opens the person's photo full-screen. Read aloud, never drawn. */
    viewPhoto: string;
    /** Owed in one group, owing in another, and the two cancel: square overall
     *  even though the groups below each carry a figure. */
    squareOverall: string;
    sharedGroups: PluralForms;
    contact: string;
    phone: string;
    email: string;
    paidVia: string;
    /** They have an account but keep contact private. Carries `{name}`. */
    contactWithheld: string;
    /** They allow it, but there is genuinely nothing on the account. */
    noContact: string;
    /** A ghost — no account, so no contact to withhold or to show. */
    notOnWaves: string;
    inviteA11y: string;
    remindA11y: string;
    settleUpA11y: string;
    call: string;
    message: string;
    copy: string;
    copied: string;
    notFound: string;
    notFoundBody: string;
    findTitle: string;
    findHint: string;
    findPlaceholder: string;
    findExamples: string;
    findAction: string;
    findNoMatch: string;
    /** Deliberately covers "nobody uses that" and "they opted out" in one
     *  sentence, because the server refuses to tell the two apart. */
    findNoMatchBody: string;
    findRateLimited: string;
    alreadyShared: string;
    /** The Settings row that opens the discovery screen. */
    discoveryRow: string;
    discoveryRowHint: string;
    discoveryTitle: string;
    discoveryIntro: string;
    discoveryPhone: string;
    discoveryPhoneHint: string;
    discoveryEmail: string;
    discoveryEmailHint: string;
    visibilityTitle: string;
    visibilityGroups: string;
    visibilityGroupsHint: string;
    visibilityNobody: string;
    visibilityNobodyHint: string;
    discoveryFootnote: string;
    contactInfo: string;
    paymentHistory: string;
    paymentHistoryBody: string;
    viewAllGroups: string;
    viewAllGroupsBody: string;
    /** Person page: starts a new expense split between you and this person. */
    addExpense: string;
    addExpenseBody: string;
    /** Person page: one list of bills with them across every shared group. */
    history: string;
    /** Friends settle-up picker title. */
    settlePickTitle: string;
    total: string;
    /** Said beside an amount that is the group simplified suggestion rather than the direct balance. */
    afterSimplifying: string;
    onWaves: string;
    moreOptions: string;
    mergeWith: string;
    pairSubtitle: string;
    /** Carries `{on}` and `{all}`: some of the shared groups simplify, some do not. */
    simplifyMixed: string;
    /** Under a Settle up card whose total spans several groups, each settled in its own. */
    settleOneByOne: string;
    settlePayment: string;
    or: string;
    viewDetails: string;
    fullLedger: string;
    fullLedgerBody: string;
    pickGroupTitle: string;
    pickGroupBody: string;
  };
  /** Adding and editing an expense, and reading one off a bill. */
  expense: {
    draftRestored: string;
    draftDiscard: string;
    sameSplitAsLastTime: string;
    /** `{name}` left the group; the split no longer includes them. */
    leftNotIncluded: string;
    /** Typed amounts name someone who left: re-check before saving. */
    leftRecheckAmounts: string;
    /** The server left someone who had since left the group off a bill this phone sent. */
    leftOutAfterSync: string;
    resetLastSplit: string;
    edit: string;
    chooseWhoPaid: string;
    /** Hint under a disabled Save when the amount is still zero. */
    saveNeedsAmount: string;
    /** Hint under a disabled Save when nobody is selected to split. */
    saveNeedsWho: string;
    editingKeepsVersion: string;
    splitByItem: string;
    scanBillTitle: string;
    scanBillBody: string;
    scan: string;
    reading: string;
    scanReconciles: string;
    scanCheckTotal: string;
    /** Scan card, when the group has filled its free receipt cap (admin knob). */
    capReachedTitle: string;
    capReachedBody: string;
    capUpgrade: string;
    capAddStorage: string;
    /** Attaching a bill from the gallery, and viewing a kept one (E1/E2). */
    attach: string;
    attachReceiptA11y: string;
    viewReceipt: string;
    receiptAttached: string;
    receiptTitle: string;
    /** Viewer states when the local file is gone but a backup may exist. */
    receiptMissingTitle: string;
    receiptMissingOtherDevice: string;
    /** Has a {provider} placeholder — the personal cloud it was backed up to. */
    receiptMissingCloud: string;
    /** Sharing a Drive-stored bill with the group, explicit opt-in (E3). */
    shareReceiptTitle: string;
    shareReceiptBody: string;
    shareReceiptNeedsStorage: string;
    /** The scanned-bill card and the receipt hand-off on the group screen. */
    aBill: string;
    splitBillA11y: string;
    receiptClaimedNone: PluralForms;
    receiptClaimedSome: string;
    photoNotUploaded: string;
    scanReadItemsCta: PluralForms;
    descriptionPlaceholder: string;
    howToSplit: string;
    /** Travel split presets, shown on trip groups. */
    presets: {
      title: string;
      nights: string;
      car: string;
      ride: string;
      treat: string;
      nightsTitle: string;
      nightsHint: string;
      nightUnit: string;
      carTitle: string;
      carRiders: string;
      carFuel: string;
      carDriver: string;
      rideTitle: string;
      rideHint: string;
      treatTitle: string;
      treatHint: string;
      apply: string;
    };
    equally: string;
    shares: string;
    percent: string;
    /** The fourth way to split: type each person's amount yourself. */
    exactly: string;
    /** The amount field beside one person in an exact split. `{name}` is theirs. */
    exactShareLabel: string;
    /** A shares field with more than two decimal places — half a share is fine, a third decimal is not. */
    sharesDecimalPlaces: string;
    splitBetween: string;
    ofCount: string;
    /** The link over the people list that ticks everyone in. */
    selectAll: string;
    saveChanges: string;
    /** Bottom-bar Save on a new expense — more than a bare "Save". */
    saveExpense: string;
    duplicateLine: string;
    addAnyway: string;
    /** Compact receipt actions under the amount. */
    scanReceipt: string;
    addPhoto: string;
    /** The collapsible that folds category, payment, location and FX away. */
    moreDetails: string;
    fewerDetails: string;
    /** Split summary, outcome-first: "You paid · split equally with everyone". */
    youPaid: string;
    splitEquallyEveryone: string;
    /** Bottom-bar preview for an even split: "3 people owe ₹200 each". */
    oweEach: PluralForms;
    notFound: string;
    notFoundBody: string;
    deleteQuestion: string;
    deleteBody: string;
    deleted: string;
    /** An expense nobody described, shown when it has no category to fall back on. */
    /** Toast after deleting an expense, with Undo. */
    deletedToast: string;
    /** Toast after restoring a deleted expense. */
    restoredToast: string;
    /** Under How to split, when you are the only member. */
    aloneInvite: string;
    /** Toast when deleting fails. */
    deleteFailed: string;
    /** Toast when restoring fails. */
    restoreFailed: string;
    untitled: string;
    /** "Asha paid" under a row. The name comes first in English and may not elsewhere. */
    paidByName: string;
    /** "Asha paid ₹1,200" — the row's subtitle, so the total is not lost when
     *  the amount column switches to what the expense did to *your* balance. */
    paidByNameAmount: string;
    /** Summary line for a bill several people put money into. `{n}` is the
     *  number of payers. */
    paidByCount: PluralForms;
    /** Under a participant who also put money in: what they paid, and their
     *  share of the bill. `{paid}` and `{share}` are formatted amounts. */
    paidAndShare: string;
    /** Resets every payer to an even share of the bill. */
    splitPaidEvenly: string;
    /** `{amount}` of the bill is not accounted for yet — by any payer, or by
     *  any share in an exact split. The sentence fits both sides. */
    paidLeftToAssign: string;
    /** `{amount}` more than the bill has been claimed — by the payers, or by
     *  the shares of an exact split. */
    paidOverAssigned: string;
    /** Turns the payer row into a several-people-paid one. */
    paidBySeveral: string;
    /** Collapses the payer row back to a single person. */
    paidByOne: string;
    /** Asked before a saved several-payer bill is collapsed to one, because the
     *  other payers' recorded amounts go with it. `{name}` is who is kept. */
    collapsePayersTitle: string;
    collapsePayersBody: string;
    collapsePayersConfirm: string;
    /** The label over an expense row's own effect on your balance: money you put
     *  in beyond your share, and your share of money somebody else put in. */
    youLent: string;
    youBorrowed: string;
    /** A foreign bill with no rate yet, where the direction would go on a ledger row. */
    noRateShort: string;
    /** An expense you neither paid for nor have a share of. */
    notInvolved: string;
    /** The short pill captions on a ledger row's right side (the long forms above
     *  stay as the spoken label). */
    pillBorrowed: string;
    pillLent: string;
    settledShort: string;
    notInSplit: string;
    /** Detail-screen banner title when you are not a party to the bill. */
    notInvolvedTitle: string;
    /** The small tag beside the total; the title and body are its spoken label. */
    notInvolvedChip: string;
    /** Detail-screen banner body: this bill does not touch your balance. */
    notInvolvedBody: string;
    /** "edited twice" — the count is edits, so it starts at one. */
    editedTimes: PluralForms;
    /** "In 4 expenses" over the list on a member. */
    inCount: PluralForms;
    whoOwesWhat: string;
    /** What a screen reader hears on one "who owes what" row, now that the row
     *  is a single button to that person: their name and what this bill does to
     *  them. Third person on purpose — the row is about them, not about you. */
    rowOwes: string;
    rowOwed: string;
    rowSquare: string;
    /** Labels on the expense detail card: the group it belongs to, its date, and
     *  how it was split. */
    detailGroup: string;
    detailDate: string;
    /** The time-of-day row beside the date, and its empty state. */
    detailSplit: string;
    /** Spoken hint on an expense-screen fact that opens a pop-up to change it. */
    detailTapHint: string;
    /** The escape from a one-field pop-up to the full edit screen. */
    fullEditor: string;
    /** Shown in the "paid by" pop-up on a bill several people paid for. */
    severalPayersHint: string;
    /** The Paid by pop-up when several people paid. */
    peoplePaid: PluralForms;
    splitAcrossPayments: string;
    viewDetails: string;
    hideDetails: string;
    /** Title of the amount pop-up on the expense screen. */
    amountTitle: string;
    history: string;
    restore: string;
    deleteAction: string;
    duplicateAction: string;
    splitEqually: string;
    exactAmounts: string;
    byPercentage: string;
    byShares: string;
    withAdjustments: string;
    itemized: string;
    /** The two faces of the expense page: its breakdown, and its edit history. */
    detailsTab: string;
    /** "Note" — the full typed description on the detail screen, shown when the
     *  one-line hero heading could not have conveyed all of it. */
    note: string;
    /** "Created by Asha" / "Edited by Ravi" — the head of one audit entry. */
    createdByName: string;
    editedByName: string;
    /** Calm notice to the person whose offline edit was replaced by a later one. */
    replacedEdit: string;
    /** What others did since the reader last opened the group (highlighted rows). */
    fresh: {
      new: string;
      edited: string;
      /** Screen-reader words appended to a highlighted row. */
      newA11y: string;
      editedA11y: string;
      /** Detail-screen tag: "New · by Ravi" / "Edited · by Ravi". */
      newBy: string;
      editedBy: string;
      /** "3 new" pill that scrolls to the first one. */
      count: string;
      jump: string;
    };
    /** Shown, quietly, on an edit that saved without changing anything we can see. */
    noChanges: string;
    /** Field names on the edit-history audit, each shown as old → new. */
    audit: {
      amount: string;
      description: string;
      category: string;
      split: string;
      date: string;
      location: string;
      payers: string;
      /** The reader's own side of the bill, in the edit history. */
      yourShare: string;
      participants: string;
      /** Placeholder for a field that was empty on one side (e.g. no location). */
      none: string;
      /** Fields the audit used to skip: a note, how it was paid, time of day, receipt, deposit, sub-event. */
      notes: string;
      paymentMethod: string;
      time: string;
      receipt: string;
      receiptAttached: string;
      receiptReplaced: string;
      depositOff: string;
      depositOn: string;
      /** `{amount}` and `{date}` are filled by the screen. */
      depositOwing: string;
      depositOwingOn: string;
      subEvent: string;
      splitDetails: string;
      /** "Paid to" — who outside the group the money went to. */
      payee: string;
      /** The work / reimbursable tag switched on or off. */
      reimbursable: string;
    };
    /**
     * "Paid to": who outside the group the money went to (a landlord, a rental
     * firm, a maid). Free text on the expense, never part of the split.
     */
    payee: {
      label: string;
      /** One line under the sheet title. */
      hint: string;
      placeholder: string;
      /** The row's faint value while none is set. */
      add: string;
      clear: string;
      /** Heading over the payees this group used before. */
      used: string;
      /** The tail of a ledger row's subtitle: "You paid ₹1,000 · to {payee}". */
      to: string;
    };
    /** "Work expense (to claim)": a tag on a group expense the spender will claim back. */
    reimbursable: {
      /** The row on the add / edit form and the expense detail. */
      row: string;
      /** The small chip on a ledger row. */
      chip: string;
      yes: string;
      no: string;
    };
  };
  /** Starting a group, joining one by link, and the odds and ends around both. */
  misc: {
    settleYouOweTotal: string;
    settleOwedTotal: string;
    settlePickPayee: string;
    settlePickPayer: string;
    settleClearsAll: string;
    settleAllOwed: string;
    settleLeftOver: string;
    settleSimpleOwed: string;
    settleSimpleOwe: string;
    settleSimpleSettled: string;
    settleSimpleEven: string;
    settleOwesYou: string;
    settleYouOweHeading: string;
    settlePay: string;
    settleReceivedTitle: string;
    settleReceivedBody: string;
    settleReceivedConfirm: string;
    settleMarkPaidTitle: string;
    settleMarkPaidBody: string;
    settleMarkPaidConfirm: string;
    settleConfirmReceivedBody: string;
    settleConfirmPaidTitle: string;
    settleConfirmPaidBody: string;
    settleConfirmPaidYou: string;
    settleConfirmYouPaid: string;
    settleLeft: string;
    settleAmountOver: string;
    settleConfirmPaidYes: string;
    settleRemindA11y: string;
    settlePayA11y: string;
    settleRecord: string;
    settleRecordA11y: string;
    settleMarkPaidA11y: string;
    settleReceivedHint: string;
    settleSeeAll: string;
    settleHideAll: string;
    settleBetweenOthers: string;
    settleHistory: string;
    settleHistoryPaid: string;
    settleNoHistory: string;
    settlePaymentsCount: PluralForms;
    settleBetweenOthersSub: string;
    paymentsToMake: string;
    balanceSortAmount: string;
    balanceSortName: string;
    sortPill: string;
    sortAmountHigh: string;
    sortAmountLow: string;
    settleInOneGo: string;
    balanceSimplified: string;
    balanceIsOwed: string;
    balanceOwesYou: string;
    balanceOwes: string;
    balanceSettled: string;
    settleOweYouTitle: string;
    settleYouOweTitle: string;
    settleStatusPending: string;
    settleTapReceived: string;
    settleLeftOwes: string;
    settleTapPaid: string;
    /** Toast after a payment is recorded from the Balances tab. */
    paymentRecordedToast: string;
    /** Toast on landing in a group just joined by invite; {name} = group name. */
    joinedToast: string;
    settlePendingTitle: string;
    settlePendingBody: string;
    settleFilterAll: string;
    couldNotAddGeneric: string;
    tryAgainMoment: string;
    couldNotJoin: string;
    rateFetchFailed: string;
    newGroupPlaceholder: string;
    scanToJoin: string;
    scanHint: string;
    scanDenied: string;
    scanInvalid: string;
    scanRebuild: string;
    /** Title on the pre-permission "ask" screen. The `[bracketed]` part is drawn in brand purple. */
    scanAskTitle: string;
    scanAskSubtitle: string;
    /** The gradient pill that requests camera permission. */
    scanAskAllow: string;
    /** The divider word between the gradient pill and the paste-a-link pill. */
    scanAskOr: string;
    scanAskFeatureSecureTitle: string;
    scanAskFeatureSecureBody: string;
    scanAskFeatureFastTitle: string;
    scanAskFeatureFastBody: string;
    scanAskFeatureNoDataTitle: string;
    scanAskFeatureNoDataBody: string;
    scanDeniedTitle: string;
    scanCameraFailedTitle: string;
    scanCameraFailed: string;
    scanModelTitle: string;
    scanModelBody: string;
    scanModelFailed: string;
    scanModelRetry: string;
    scanFound: string;
    scanViewfinder: string;
    scanTorchOn: string;
    scanTorchOff: string;
    scanPasteLink: string;
    scanFromPhotos: string;
    scanPhotoNoQr: string;
    joinWithCode: string;
    groupsSubtitle: string;
    filterOwed: string;
    filterOwe: string;
    sortGroupsTitle: string;
    sortRecent: string;
    sortAmount: string;
    sortName: string;
    scanPasteTitle: string;
    scanPasteBody: string;
    scanPastePlaceholder: string;
    scanPasteAction: string;
    scanPasteInvalid: string;
    scanAnother: string;
    personName: string;
    createGroup: string;
    linkExpired: string;
    linkExpiredBody: string;
    linkMissingCode: string;
    claimDeclinedTitle: string;
    claimDeclinedBody: string;
    linkNoLongerWorks: string;
    linkNoLongerWorksBody: string;
    linkNetworkTitle: string;
    linkNetworkBody: string;
    goToWaves: string;
    joinFreeBadge: string;
    joinFeatureQuickTitle: string;
    joinFeatureQuickBody: string;
    joinFeatureAccountTitle: string;
    joinFeatureAccountBody: string;
    joinFeatureTogetherTitle: string;
    joinFeatureTogetherBody: string;
    isOneOfTheseYou: string;
    /** The line under a group's name on the invite landing screen. */
    peopleSplitting: PluralForms;
    /** "3 people" — a bare count of people, used mid-sentence. */
    peopleCount: PluralForms;
    /** Confirmation after adding contacts to a group. `{count}` is a peopleCount. */
    contactsAdded: string;
    /** Error when one or more contacts could not be added. */
    couldNotAdd: string;
    /** Partial add-contacts failure, carrying why the server refused. `{reason}`. */
    couldNotAddSome: string;
    unnamed: string;
    joinAndClaim: string;
    joinGroup: string;
    joinCompanyLine: string;
    joinCompany: string;
    /** Join screen, for someone already in it: the button opens it instead. */
    joinOpenCompany: string;
    joinOpenGroup: string;
    joinCompanyAddTitle: string;
    joinCompanyAddBody: string;
    joinCompanyPrivateTitle: string;
    joinCompanyPrivateBody: string;
    joinCompanyTeamTitle: string;
    joinCompanyTeamBody: string;
    /** Invite screen, signed out: the two ways in. */
    joinSignUp: string;
    joinLogIn: string;
    /** Why joining needs an account; `{group}` is the group's name. */
    joinAccountWhy: string;
    /** A guest opening an invite: upgrade the account they have, then join. */
    joinGuestUpgrade: string;
    joinGuestWhy: string;
    /** The server refused a guest join (an older screen, or a race). */
    joinAccountRequired: string;
    joinRemoved: string;
    joinNotEmployed: string;
    joinRemovedCompany: string;
    joinLeftCompany: string;
    /** A vendor link opened by an account already in that business. */
    joinVendorForMember: string;
    joinVendorAddTitle: string;
    joinVendorAddBody: string;
    joinVendorTeamTitle: string;
    joinVendorTeamBody: string;
    joinLeft: string;
    /** Calm line when an admin removed you and the group left this phone. */
    removedFromGroup: string;
    fromYourContacts: string;
    continueWith: string;
    noAddress: string;
    addToWhichGroup: string;
    addThemAllToWhichGroup: string;
    startAGroup: string;
    pickDifferentPeople: string;
    /** The way out of the contact picker for somebody not in the address book. */
    someoneNotInContacts: string;
    /** On a group row in "which group?": how many of the people picked are in it. */
    alreadyInCount: PluralForms;
    /** That row when every single person picked is already a member. */
    everyoneAlreadyIn: string;
    /** Appended to the added-count when some were skipped for already being there. */
    alreadyThereSkipped: PluralForms;
    someone: string;
    /** After the name of somebody who left or was removed, wherever the past names them. */
    memberLeft: string;
    /** Badges on a cross-group activity row: its group is archived, or no
     *  longer on this device (left or deleted). */
    archivedGroup: string;
    unavailableGroup: string;
    offlineSaved: string;
    /** The mark on a row that is saved here but has not reached the server. */
    notSentYet: string;
    offlineWithCount: PluralForms;
    cantReachServer: PluralForms;
    /** Server unreachable but nothing is queued — no count to quote. */
    cantReachServerIdle: string;
    /** A network call failed for a reason that is not worth quoting (the raw
     *  transport error is internal noise). Said on foreground actions like
     *  signing in, where "saved here" does not apply. */
    connectionProblem: string;
    /** Shown on a 429 from the one-time-code buttons — the request was fine,
        there were just too many in a short window. */
    tooManyTries: string;
    /** The same, when the server names the wait: `{s}` is seconds. */
    tooManyTriesWait: string;
    syncingCount: PluralForms;
    notAnAmount: string;
    notARate: string;
    paidAnotherCurrency: string;
    whatIWasCharged: string;
    askingRate: string;
    getTodaysRate: string;
    micPermission: string;
    micBlocked: string;
    /** Our short explainer shown before any system permission dialog. */
    permission: {
      continue: string;
      notNow: string;
      openSettings: string;
      /** Appended when the system will no longer ask. */
      blocked: string;
      kinds: Record<
        'mic' | 'contacts' | 'notifications' | 'location' | 'camera' | 'photos',
        { title: string; body: string }
      >;
    };
    dictationFailed: string;
    /** Every way dictation can end, in words — threaded into `dictationError`. */
    dictationErrors: DictationErrorStrings;
    stopDictating: string;
    dictateNote: string;
    updateWaves: string;
    alreadyUpdated: string;
    update: string;
    updateNow: string;
    newVersion: string;
    notNow: string;
    changeGroupPhoto: string;
    addGroupPhoto: string;
    changeYourPhoto: string;
    addYourPhoto: string;
    followMyPhone: string;
    currentlyLanguage: string;
    rightToLeft: string;
    // Settle payment alerts, trip dates, currency-rate note,
    // dictation status, country picker, update footer, campaign popup,
    // insights note, members note, and the CSV currency mismatch.
    withLabel: string;
    settleNoDetailsTitle: string;
    settleNoDetailsBody: string;
    settleRailFallback: string;
    settlePayTitle: string;
    settlePayBody: string;
    settleSendTo: string;
    recordYes: string;
    recordNo: string;
    recordIt: string;
    tripDatesTitle: string;
    aboutTripDates: string;
    tripDatesBody: string;
    bankRateNote: string;
    listening: string;
    /** The mic was tapped and is opening; turns into `listening` once audio is captured. */
    micStarting: string;
    whereSettle: string;
    youHaveVersion: string;
    versionAvailable: string;
    gotIt: string;
    copied: string;
    tapToCopy: string;
    insightsLiveNote: string;
    nameAloneBody: string;
    noUpiYet: string;
    noPaymentYet: string;
    csvCurrencyMismatch: string;
    // CurrencyRate: the rate methods, labels and notes that were literals.
    rateFetchFailedSuffix: string;
    settlesInHint: string;
    howDoYouKnowRate: string;
    todaysRate: string;
    statementAmountLabel: string;
    amountChargedIn: string;
    fxOneEquals: string;
    fxRateFromTo: string;
    convertedApprox: string;
    rateStoredNote: string;
    rateSourceEcb: string;
    rateSourceImplied: string;
    rateSourceYou: string;
    noRateNote: string;
    // The update wall's fallback body and the banner's title.
    versionStoppedBody: string;
    newWavesOut: string;
    wavesVersionOut: string;
  };
  /** Pasting bank messages in, and what can be made of them (TDR §10). */
  smsImport: {
    /** Note under a candidate whose date was inferred, not read from the text. */
    dateNotInMessage: string;
    /** The second reason a row is not pre-ticked; the first is `dateNotInMessage`. */
    hardToRead: string;
  };
  /**
   * The Bank messages screen: its own place, separate from Review.
   *
   * Review is the list of questions waiting on a person. This is the stream the
   * phone reads for itself — searched, narrowed by date, ticked in batches. The
   * two were one screen and should not have been.
   */
  /** "Ask Waves" (Me tab): a question, answered from a digest of your own ledger. */
  askCard: {
    shortSpent: string;
    shortPrevious: string;
    title: string;
    pro: string;
    placeholder: string;
    speak: string;
    chipUp: string;
    chipWhere: string;
    chipSubs: string;
    chipBiggest: string;
    chipMonth: string;
    chipOwed: string;
    followUp: string;
    close: string;
    retry: string;
    freeLine: string;
    tryPro: string;
  };
  spendingAsk: {
    title: string;
    tileSub: string;
    sub: string;
    ledgerNote: string;
    period: string;
    periodLast: string;
    thisMonth: string;
    lastMonth: string;
    q1: string;
    q2: string;
    q3: string;
    placeholder: string;
    send: string;
    asking: string;
    counter: string;
    facts: string;
    subscriptions: string;
    subscriptionsHint: string;
    monthly: string;
    weekly: string;
    yearly: string;
    lastCharge: string;
    yourQuestion: string;
    askAnother: string;
    aiAnswer: string;
    basedOnData: string;
    tileSpent: string;
    tilePrevious: string;
    tileChange: string;
    tileCategory: string;
    tileMerchant: string;
    lower: string;
    higher: string;
    vsPrevious: string;
    failed: string;
    rate: string;
    unavailable: string;
    quota: string;
    paywallTitle: string;
    paywallBody: string;
    unlock: string;
    back: string;
  };
  askChat: {
    title: string;
    pro: string;
    ai: string;
    newChat: string;
    emptyTitle: string;
    emptyBody: string;
    placeholder: string;
    send: string;
    thinking: string;
    chipsLabel: string;
    chipMonth: string;
    chipWhere: string;
    chipOwed: string;
    chipDues: string;
    chipBudget: string;
    chipBiggest: string;
    chipToday: string;
    chipUp: string;
    followLastMonth: string;
    followThisMonth: string;
    followLastWeek: string;
    followThisWeek: string;
    followYesterday: string;
    followToday: string;
    followLastYear: string;
    followThisYear: string;
    followShowAll: string;
    followAddExpense: string;
    followWhoOwesMe: string;
    followWhoIOwe: string;
    higher: string;
    lower: string;
    same: string;
    whereText: string;
    restSlice: string;
    uncategorised: string;
    donutCaption: string;
    budgetSpent: string;
    budgetLeft: string;
    budgetOver: string;
    peopleOwed: string;
    peopleOwe: string;
    peopleAll: string;
    allSettled: string;
    owesYou: string;
    youOwe: string;
    settleUp: string;
    remind: string;
    listText: string;
    more: string;
    duesText: string;
    noDues: string;
    dueToday: string;
    dueTomorrow: string;
    dueIn: string;
    overdue: string;
    proTitle: string;
    proCompareBody: string;
    noMatchTitle: string;
    noMatchBody: string;
    seePro: string;
    householdNote: string;
    helpful: string;
    notHelpful: string;
    improveRow: string;
    improveHint: string;
    actionCreateGroup: string;
    actionCreateGroupWith: string;
    actionAddMember: string;
    actionAddMemberLatest: string;
    actionExpense: string;
    actionExpenseFor: string;
    actionInGroup: string;
    actionSettle: string;
    actionSettleAmount: string;
    actionRemind: string;
    actionIncome: string;
    actionIncomeFrom: string;
    actionBill: string;
    actionAnd: string;
    actionNote: string;
    actionReview: string;
  };
  allActions: {
    title: string;
    subtitle: string;
    open: string;
    search: string;
    noMatch: string;
    chipAll: string;
    chipPersonal: string;
    chipFamily: string;
    chipGroups: string;
    chipCompany: string;
    quick: string;
    quickSub: string;
    personal: string;
    personalSub: string;
    family: string;
    groups: string;
    groupsSub: string;
    company: string;
    voiceTitle: string;
    voiceSub: string;
    tiles: {
      addExpense: string;
      scanBill: string;
      voice: string;
      askAi: string;
      transactions: string;
      budgets: string;
      recurring: string;
      loans: string;
      calendar: string;
      bigBills: string;
      spending: string;
      recap: string;
      rentals: string;
      vehicles: string;
      kids: string;
      investments: string;
      accounts: string;
      credits: string;
      sharedRentals: string;
      familyGroup: string;
      dates: string;
      newGroup: string;
      addFriend: string;
      settleUp: string;
      groups: string;
      review: string;
      entries: string;
      attendance: string;
      wages: string;
      work: string;
      clients: string;
      vendors: string;
      bills: string;
      payments: string;
      tickets: string;
      files: string;
      team: string;
      statements: string;
    };
  };
  statementImport: {
    title: string;
    tileSub: string;
    intro: string;
    chooseFile: string;
    choosePhoto: string;
    supported: string;
    consent: string;
    pdfNotYet: string;
    freeNote: string;
    freeFirst: string;
    freeFirstUpsell: string;
    previewsLeft: string;
    noPreviewsLeft: string;
    reading: string;
    readingPage: string;
    passwordTitle: string;
    passwordHint: string;
    passwordLabel: string;
    passwordSubmit: string;
    wrongPassword: string;
    previewHeading: string;
    previewLocked: string;
    unlock: string;
    summary: string;
    moneyOut: string;
    moneyIn: string;
    noteBalance: string;
    noteLow: string;
    noteLikelyDup: string;
    notePossibleDup: string;
    noteNoDate: string;
    add: string;
    added: string;
    enriched: string;
    openReview: string;
    another: string;
    tickAll: string;
    untickAll: string;
    errUnreadable: string;
    errEmpty: string;
    errTooLarge: string;
    errUnknown: string;
    errTooManyRows: string;
    errQuota: string;
    errUnavailable: string;
    errRate: string;
    errDense: string;
    errRefused: string;
    errExpired: string;
    errGeneric: string;
    errFreePhoto: string;
    errNothingFound: string;
    errPdfNotPdf: string;
    errPdfTooManyPages: string;
    errOpenFile: string;
    errUpdateApp: string;
    dateAmbiguous: string;
    orderDmy: string;
    orderMdy: string;
    readAsOther: string;
    currencyChange: string;
  };
  smsInbox: {
    /** Ticking rows and doing something with them. */
    selected: PluralForms;
    selectAll: string;
    selectNone: string;
  };
  /** Splitting one bill line by line, on one phone or several. */
  itemize: {
    title: string;
    notAMember: string;
    invalidTaxOrTip: string;
    defaultDescription: string;
    sharedNow: string;
    splittingTogether: string;
    splittingTogetherNote: string;
    everyoneHasAPhone: string;
    handOverNote: string;
    sharing: string;
    splitTogether: string;
    whatWasTheBillFor: string;
    descriptionPlaceholder: string;
    descriptionLabel: string;
    addALine: string;
    itemPlaceholder: string;
    itemName: string;
    itemAmount: string;
    unclaimed: string;
    splitWays: PluralForms;
    taxAndTipNote: string;
    taxRow: string;
    tipRow: string;
    taxAmount: string;
    tipAmount: string;
    total: string;
    someone: string;
    waitingForLines: string;
    addTheLines: string;
    stillUnclaimed: PluralForms;
    tapWhoHadEach: string;
    taxAndTipShared: string;
    /** Scanning a bill from the itemize screen, and its editable lines. */
    scanTitle: string;
    scanBody: string;
    scanReadItems: PluralForms;
    scanCheckLines: string;
    problemNoItems: string;
    /** Receipt check problems; {label} is the line as read off the bill. */
    problemNegativeLine: string;
    problemLowConfidence: string;
    problemDoesNotReconcile: string;
    carriedOver: string;
    notYours: string;
    itemFallback: string;
    removeItem: string;
    oldEntryKept: string;
    hadItem: string;
  };
  /** Importing expenses into an existing group from a spreadsheet, CSV or Splitwise file. */
  groupImport: {
    /** The group ⋯ menu entry, and the title of the screen. */
    menu: string;
    /** Secondary link on an empty group. */
    emptyLink: string;
    /** Header: "Import into {group}". */
    titleNamed: string;
    /** The small line over the group's name on the first step: "Import into". */
    titleLead: string;
    sourceIntro: string;
    sourceFileTitle: string;
    sourceFileHint: string;
    sourceSplitwiseTitle: string;
    sourceSplitwiseHint: string;
    sourceShotTitle: string;
    sourceShotHint: string;
    proBadge: string;
    seeExamples: string;
    nothingAdded: string;
    /** The line under `nothingAdded` on the first step. */
    nothingAddedBody: string;
    reading: string;
    parsing: string;
    /** Uses {mb}. */
    errTooLarge: string;
    /** Uses {n}. */
    errTooMany: string;
    errEmpty: string;
    errEncoding: string;
    errUnreadable: string;
    errNoColumns: string;
    errNoRows: string;
    upsellTitle: string;
    upsellBody: string;
    seePlans: string;
    useCsv: string;
    examplesTitle: string;
    exTabSimple: string;
    exTabSplit: string;
    exTabSplitwise: string;
    exSimple: string;
    exSplit: string;
    exSplitwise: string;
    headersNote: string;
    shareTemplate: string;
    copyExample: string;
    copied: string;
    templateShareTitle: string;
    templateFailed: string;
    columnsTitle: string;
    columnsHint: string;
    /** A column with no heading: "Column {n}". */
    columnFallback: string;
    /** Sheet title: "What is {header}?". */
    chooseColumn: string;
    colDate: string;
    colDescription: string;
    colAmount: string;
    colCurrency: string;
    colPaidBy: string;
    colSplit: string;
    colCategory: string;
    colType: string;
    colPerson: string;
    colIgnore: string;
    dateOrderTitle: string;
    dateDayFirst: string;
    dateMonthFirst: string;
    /** Uses {raw} and {date}. */
    dateReadsAs: string;
    decimalTitle: string;
    previewTitle: string;
    previewUnreadable: string;
    needAmount: string;
    continueLabel: string;
    peopleTitle: string;
    peopleHint: string;
    matchedByName: string;
    chooseWho: string;
    addAsNew: string;
    addRestAsNew: string;
    /** Uses {names}. */
    mergeWarning: string;
    /** Sheet title: "Who is {name}?". */
    whoIsName: string;
    /** Spoken: "{name} is {who}. Tap to change.". */
    personMapped: string;
    reviewTitle: string;
    summaryExpenses: PluralForms;
    summarySettlements: PluralForms;
    summaryNewPeople: PluralForms;
    summaryOtherCurrency: PluralForms;
    /** Uses {from} and {to}. */
    summaryRange: string;
    summaryLeft: PluralForms;
    changesTitle: string;
    changesNote: string;
    /** The last line of the balance list when more people changed than it shows. */
    changesMore: PluralForms;
    filterAll: string;
    filterAttention: string;
    filterWont: string;
    filterDuplicates: string;
    noneHere: string;
    ctaExpenses: PluralForms;
    ctaItems: PluralForms;
    ctaNothing: string;
    /** Uses {who}. */
    rowPaid: string;
    /** Uses {who} and {n}. */
    rowSplit: PluralForms;
    /** Uses {from} and {to}. */
    rowSettlement: string;
    /** Uses {description}, {date} and {amount}. */
    duplicateOf: string;
    /** Uses {currency}. */
    foreignNote: string;
    stateWont: string;
    stateDuplicate: string;
    stateAttention: string;
    editHint: string;
    edited: string;
    editTitle: string;
    fieldDescription: string;
    fieldAmount: string;
    fieldDate: string;
    fieldPayer: string;
    fieldSplit: string;
    fieldCategory: string;
    everyone: string;
    categoryNone: string;
    resetRow: string;
    invalidAmount: string;
    invalidDate: string;
    committing: string;
    /** Uses {done} and {total}. */
    rowsProgress: string;
    waitingTitle: string;
    waitingHint: string;
    failedTitle: string;
    partialNote: string;
    tryAgain: string;
    /** Uses {group}. */
    resultImported: PluralForms;
    resultSettlements: PluralForms;
    resultPeople: PluralForms;
    resultInvite: string;
    resultLeftOut: PluralForms;
    openGroup: string;
    undo: string;
    undoing: string;
    undoneTitle: PluralForms;
    undoHint: string;
    undoEdited: string;
    undoExpired: string;
    undoNotAllowed: string;
    undoFailed: string;
  };
  /** Bringing a ledger in from Splitwise or from Waves's own export. */
  importLedger: {
    anExistingGroup: string;
    anExistingGroupHint: string;
    chooseGroup: string;
    tapToChange: string;
    importFailed: string;
    splitwiseTitle: string;
    ledgerTitle: string;
    /** Help-sheet step: where a Splitwise export is produced. */
    splitwiseHowTo: string;
    /** Help-sheet step: where a Waves export is produced. */
    wavesHowTo: string;
    bringHistory: string;
    free: string;
    ledgerHowTo: string;
    chooseFile: string;
    /** Source-picker options on the import screen. */
    fromSplitwise: string;
    fromOther: string;
    chosenFile: string;
    chooseDifferentFile: string;
    whichGroup: string;
    groupNumber: string;
    whichOneIsYou: string;
    isThisYou: string;
    tapYourName: string;
    weThinkYou: string;
    thisIsMe: string;
    thisIsMeFor: string;
    personIsYou: string;
    notInFile: string;
    pickYouFirst: string;
    tapTagToLink: string;
    personIsMapped: string;
    addAsNew: string;
    newPerson: string;
    importedGroup: string;
    rowsLeftOut: string;
    rowsLeftOutNote: string;
    fileWide: string;
    rowNumber: string;
    /** A row that could not be read (a date, cost or amount that is not a number). */
    problemUnreadable: string;
    /** A row whose people's amounts do not sum to its total. */
    problemDoesNotBalance: string;
    problemUnknownCurrency: string;
    problemDuplicatePerson: string;
    problemNonPositiveCost: string;
    problemNoPeople: string;
    problemNoRows: string;
    problemNotAnExport: string;
    problemNewerFormat: string;
    problemAmbiguousDate: string;
    problemMixedDates: string;
    problemTooManyDecimals: string;
    problemRefund: string;
    problemUnknownPerson: string;
    problemSplitMismatch: string;
    problemPercentNot100: string;
    problemTooManyRows: string;
    problemFileTooLarge: string;
    problemEncoding: string;
    problemLikelyDuplicate: string;
    problemLowConfidence: string;
    problemNotAnExpense: string;
    problemPayerEstimated: string;
    problemUnexpectedSettlement: string;
    whereItGoes: string;
    aNewGroup: string;
    namedAfterFile: string;
    importing: string;
    importCount: PluralForms;
    chooseWhoIs: string;
    chooseWhoArePlural: PluralForms;
    imported: string;
    openTheGroup: string;
    importedCount: PluralForms;
    expenseCount: PluralForms;
    settlementCount: PluralForms;
    settlementsPending: PluralForms;
    peopleCount: PluralForms;
    peopleAdded: PluralForms;
    rowsSkipped: PluralForms;
    andMore: string;
    fromWavesNote: string;
    fromSplitwiseNote: string;
    otherCurrenciesNote: string;
    /** A Waves export that parsed but held no groups to bring in. */
    noGroupsInFile: string;
    /** Rejects the import when the person marked "me" is not in the target group. */
    couldNotFindYou: string;
    /** Shown while the picked file is being read off disk. */
    reading: string;
    /** Shown while the file's rows are being parsed into a preview. */
    parsing: string;
    /** Shown while the parsed rows are being written to the group. */
    importingCount: PluralForms;
    /** Default group name for a Splitwise import, since the CSV carries none. */
    splitwiseGroupName: string;
    /** Home-screen banner while a background import runs — carries the group name. */
    importingNamed: string;
    /** Home-screen banner once a background import has landed the group. */
    addedNamed: string;
    /** Title of the header help sheet on the import screen. */
    helpTitle: string;
    /** Hint on the "A new group" row, now the name is editable below it. */
    nameItBelow: string;
    /** Banner title when an import is parked offline, awaiting a connection. */
    waitingNamed: string;
    /** Banner sub line under a parked import — the reassurance it will land. */
    waitingHint: string;
    /** Help-sheet line: what happens to an import started with no connection. */
    helpOffline: string;
    /** Shown when a second import is started while one is already in progress. */
    alreadyImporting: string;
  };
  /** Picking people, a country, and the dates a trip runs between. */
  pickers: {
    contactsDeniedTitle: string;
    contactsDenied: string;
    openSettings: string;
    contactsUnavailableTitle: string;
    contactsUnavailable: string;
    tryAgain: string;
    searchContacts: string;
    contactCount: PluralForms;
    clearSearch: string;
    nobodyHere: string;
    noContactMatches: string;
    noneHasEmailOrNumber: string;
    onlyPickedAreSent: string;
    jumpToLetter: string;
    country: string;
    /** Title of the phone dialing-code picker sheet. */
    dialCodeTitle: string;
    /** Search field placeholder in the dialing-code picker. */
    searchCountry: string;
    settlesWith: string;
    notSet: string;
    notSetRails: string;
    countryNote: string;
    starts: string;
    ends: string;
    /**
     * Shown in place of the end date while the end is still being chosen, so
     * the half that is waiting says what the next tap does rather than sitting
     * blank beside the start that has just been picked.
     */
    pickEnd: string;
    /** How long a chosen range is, counting both of its end days. */
    dayCount: PluralForms;
    dailyReminders: string;
    breakfast: string;
    endOfDay: string;
    clearDates: string;
    /** Under the title of the dates sheet. */
    datesSheetSubtitle: string;
    startDate: string;
    endDate: string;
    /** "{n} days selected" under the calendar. */
    daysSelected: PluralForms;
    noDatesSelected: string;
    saveDates: string;
    nobodyPickedYet: string;
    personCount: PluralForms;
    alreadyAddedName: string;
    alreadyInGroup: string;
    /** Heading over the contacts you have already written into a group. */
    splitWithBefore: string;
    /** A contact who is already in exactly one of your groups: "Already in {group}". */
    knownInGroup: string;
    /** A contact who is in several of them. */
    knownInGroups: PluralForms;
    /** iOS 18's partial contacts grant — said out loud so a short list is not a lie. */
    contactsLimited: string;
    removeName: string;
    remindZoneNote: string;
    useMyTimezone: string;
    /** The compact contact-picker's subtitle, under its hero title. */
    fromYourContactsSubtitle: string;
    /** The compact picker's filter pills — "All (907)". */
    filterAll: string;
    filterSelected: string;
    /** The compact picker's bottom strip: "{n} people selected". */
    peopleSelectedCount: PluralForms;
    /** Drops everyone ticked, from the compact picker's bottom strip. */
    clearAllSelected: string;
    /** The compact picker's confirm button: "Add {n} people to Waves". */
    addPeopleToWaves: PluralForms;
  };
  /** The Activity feed's date-range filter — narrowing a long feed to a span. */
  activityFilter: {
    /** Icon-button accessibility label and the range sheet's title. */
    open: string;
    /** The start-of-range field. */
    from: string;
    /** The end-of-range field. */
    to: string;
    /** Commits the picked range and closes the sheet. */
    apply: string;
    /** Drops the range and restores the full feed. */
    clear: string;
    /** Accessibility label on the active-range chip's ✕. */
    clearFilter: string;
    /** Empty state when a range is active but nothing falls in it. */
    today: string;
    last7: string;
    last30: string;
    thisMonth: string;
    noneTitle: string;
    noneBody: string;
  };
  /** The Activity feed's kind filters, collapsible day sections and two-tone row headlines. */
  activityFeed: {
    /** Filter chips: every event, then one kind each. */
    all: string;
    added: string;
    edited: string;
    deleted: string;
    split: string;
    /** A chip with its count, e.g. "Added (24)". `{label}` is the chip, `{n}` the count. */
    chipCount: string;
    /** The count at the end of a day's header bar. */
    dayCount: PluralForms;
    /** Spoken on a day header: what tapping it does. */
    dayToggleHint: string;
    /** A row's headline in the language's word order; the `{verb}` part is coloured. */
    headline: string;
    verbAdded: string;
    verbEdited: string;
    verbDeleted: string;
    verbSplit: string;
    verbResplit: string;
    /** Undoing a re-split ("Undid re-split"). */
    verbUndid: string;
    /** A member taken out of, or leaving, the group. */
    verbRemoved: string;
    nounExpense: string;
    nounExpenses: string;
    nounMember: string;
    nounResplit: string;
    /** What a bill row is, leading its sub-line: "Expense · Lunch · Goa trip". */
    rowExpense: string;
    /** Who did it, ending a row's sub-line: "by {who}". */
    by: string;
    /** A chip that matches nothing in the feed (or the picked dates). */
    noneTitle: string;
    noneBody: string;
    showAll: string;
    /** Empty Activity: the second way in, by speaking. */
    addWithVoice: string;
  };
  /** The door where a paid tier would be, and what stays free. */
  upgradeScreen: {
    promise: string;
    moreScans: string;
    moreScansBody: string;
    biggerTransfers: string;
    biggerTransfersBody: string;
    nothingToBuy: string;
    nothingToBuyBody: string;
    whatWouldCost: string;
    whatNeverWill: string;
    whatNeverWillBody: string;
    plansTitle: string;
    plansBody: string;
    seePlans: string;
    onPlan: string;
    plansPromise: string;
    manageSubscription: string;
    whatCosts: string;
  };
  /** The Purchases settings screen (`/settings/purchases`). */
  purchases: {
    title: string;
    row: string;
    rowHint: string;
    link: string;
    proMonthly: string;
    proYearly: string;
    status: {
      active: string;
      trial: string;
      renewsOff: string;
      billingIssue: string;
      expired: string;
      refunded: string;
      promo: string;
    };
    test: string;
    renews: string;
    ends: string;
    ended: string;
    promoUntil: string;
    billingIssueLine: string;
    changePlan: string;
    manageOnAndroid: string;
    manageOnIphone: string;
    receiptsNotePlay: string;
    receiptsNoteApple: string;
    help: string;
    getReceipt: string;
    orderId: string;
    contactSupport: string;
    copied: string;
    emptyTitle: string;
    emptyBody: string;
    seePlans: string;
    googlePlay: string;
    appStore: string;
  };
  /**
   * The paywall (`/paywall`, behind the `paywall` route flag): the Pro
   * card priced from the store through RevenueCat, a monthly/yearly switch
   * once yearly plans exist, and the restore-purchases row both stores require.
   */
  paywall: {
    title: string;
    proTitle: string;
    proTagline: string;
    proBadge: string;
    /** The Pro card's badge on the automatic Pro trial. */
    trialBadge: PluralForms;
    /** The CTA that buys Pro during the trial. */
    keepPro: string;
    featureScans: string;
    featureDevices: string;
    featureTransfers: string;
    featureVoice: string;
    perMonth: string;
    perYear: string;
    monthlyTab: string;
    yearlyTab: string;
    yearlySave: string;
    renewNote: string;
    loading: string;
    unavailable: string;
    retry: string;
    subscribe: string;
    subscribing: string;
    currentPlan: string;
    alreadySubscribed: string;
    purchased: string;
    restore: string;
    restoring: string;
    restoredSuccess: string;
    restoredNothing: string;
    purchasePending: string;
    genericError: string;
    terms: string;
    heroTitle: string;
    heroSubtitle: string;
    continueWith: string;
    noPlans: string;
    freeTitle: string;
    freeGroups: string;
    freeExpenses: string;
    freeBalances: string;
    freeVoice: string;
    alwaysFree: string;
    redeemTitle: string;
    redeemHint: string;
    privacy: string;
  };
  /**
   * The simplified plan screen (`/settings/upgrade`): two cards (Free and Pro)
   * with a single purchase CTA and a period toggle.
   */
  planScreen: {
    /** Free card header: "Free · ₹0" */
    freeCardTitle: string;
    /** Free card subtitle */
    freeCardSubtitle: string;
    /** Free feature: unlimited expenses and splits */
    freeFeatureExpenses: string;
    /** Free feature: balances and settle up */
    freeFeatureBalances: string;
    /** Free feature: N scans a month (use {scans} placeholder) */
    freeFeatureScans: string;
    /** Free feature: N AI voice commands a month (use {commands} placeholder) */
    freeFeatureVoice: string;
    /** Free feature: ads with optional video for extras */
    freeFeatureAds: string;
    /** Pro card subtitle: "Everything in Free, plus:" */
    proCardSubtitle: string;
    /** Pro feature: no ads */
    proFeatureNoAds: string;
    /** Pro feature: N scans a month (use {scans} placeholder) */
    proFeatureScans: string;
    /** Pro feature: N AI voice commands a month (use {commands} placeholder) */
    proFeatureVoice: string;
    /** Pro feature: use on N devices (use {devices} placeholder) */
    proFeatureDevices: string;
    /** CTA buy button: "Get Pro · {price}/{period}" */
    ctaGetPro: string;
    /** CTA when already on Pro */
    alreadyPro: string;
    /** Small link: "Have a code?" */
    haveCode: string;
    /** Screen title */
    title: string;
    /** Hero eyebrow line */
    heroEyebrow: string;
    /** Hero heading */
    heroTitle: string;
    /** Hero body copy */
    heroBody: string;
    /** Free card price line */
    freePrice: string;
    /** Free card caption */
    freeCaption: string;
  };
  /**
   * Typing in a promotion code.
   *
   * Every refusal gets its own sentence. "That did not work" for a code that
   * has expired, one that is used up and one that was mistyped sends somebody
   * to check the wrong thing three times.
   */
  promo: {
    clear: string;
    row: string;
    rowHint: string;
    title: string;
    intro: string;
    placeholder: string;
    redeem: string;
    granted: string;
    grantedBody: string;
    unknownCode: string;
    expired: string;
    exhausted: string;
    alreadyRedeemed: string;
    couldNotRedeem: string;
  };
  /**
   * Invite your friends: the personal link and what it has earned. A useful part
   * of sharing expenses, not a game; days of Pro follow real use, never an
   * install, a rating or a review.
   */
  referral: {
    row: string;
    unavailable: string;
    rowHint: string;
    title: string;
    headline: string;
    body: string;
    share: string;
    shareMessage: string;
    creditsEarned: string;
    /** "{n} of {cap} friends rewarded" */
    rewardedCaption: string;
    pending: PluralForms;
    capReached: string;
    loadError: string;
    haveCode: string;
    apply: string;
    /** Label above the user's own invite code. */
    yourCode: string;
    /** Accessibility label of the copy button. */
    copyCode: string;
    /** Shown briefly after the code was copied. */
    codeCopied: string;
    applied: string;
    unknownCode: string;
    ownCode: string;
    alreadyUsed: string;
    notNew: string;
    couldNotApply: string;
  };
  /**
   * Taking over a place somebody already holds in a group, and an admin
   * agreeing to it (ADR-006). Worded as a request throughout, because that is
   * what it now is: approving hands over every expense filed under that name.
   */
  /** Your timeline: every expense across groups, as a day-by-day list and a map. */
  timeline: {
    fullScreen: string;
    exitFullScreen: string;
    title: string;
    viewTimeline: string;
    viewMap: string;
    rangeTitle: string;
    rangeAll: string;
    range7: string;
    range30: string;
    range90: string;
    groupTitle: string;
    allGroups: string;
    onlyMine: string;
    youLent: string;
    youBorrowed: string;
    addedLater: string;
    empty: string;
    emptyBody: string;
    backToFocus: string;
    noPlaceTitle: string;
    noPlaceBody: string;
    noPins: string;
    noPinsBody: string;
    mapUnavailable: string;
    focusNoPlace: string;
    replay: string;
    stop: string;
    soFar: string;
    dayTotal: string;
    entryRow: string;
    entryRowValue: string;
    seeOnMap: string;
    openExpense: string;
    quietFor: PluralForms;
    noPlaceCount: PluralForms;
    stops: PluralForms;
  };
  /** Subgroups inside a group ("families" in code): the settings screen, the split choice, the balances lens. */
  families: {
    countsAsChild: string;
    countsAsAdult: string;
    empty: string;
    emptyBody: string;
    eachFamilyPays: string;
    same: string;
    bySize: string;
    shareStatement: string;
    shareStatementBody: string;
    couldNotShare: string;

    title: string;
    rowHint: string;
    summary: PluralForms;
    people: PluralForms;
    onTheirOwn: string;
    newFamily: string;
    namePlaceholder: string;
    nameHint: string;
    rename: string;
    deleteFamily: string;
    deleteBody: string;
    addToFamily: string;
    moveTo: string;
    removeFromFamily: string;
    head: string;
    makeHead: string;
    whoFor: string;
    adminOnly: string;
    splitBy: string;
    byPeople: string;
    byFamilies: string;
    byFamily: string;
    /** Group header for a family member who is not its settler: "{name} settles for your subgroup". */
    settlesForYou: string;
    /** Group header verdicts for a family's settler, who carries the family's balance. */
    familyOwes: string;
    familyIsOwed: string;
    byPerson: string;
    partOf: string;
    couldNotSave: string;
    /** Shown when the server rejects a families save because another admin edited them first. */
    changedElsewhere: string;
    subtitle: string;
    members: PluralForms;
    settlesWith: string;
    newFamilyBody: string;
    renameBody: string;
    deleteRowBody: string;
    addTo: string;
    whoIsIn: string;
    create: string;
    /** The card on a group of four or more that has no subgroups yet. */
    promptTitle: string;
    promptBody: string;
  };
  claims: {
    askToJoinAs: string;
    needsConfirming: string;
    waitingTitle: string;
    waitingBody: string;
    joinAsNewInstead: string;
    /** The join prompt's explicit "none of these" choice. */
    imNew: string;
    requestsTitle: string;
    saysTheyAre: string;
    approve: string;
    decline: string;
    decideFailed: string;
    alreadyDecided: string;
    placeTaken: string;
    theyAreAlreadyIn: string;
    /** "This is me": a member taking the placeholder added for them. */
    thisIsMe: string;
    thisIsMeHint: string;
    thisIsMeConfirmTitle: string;
    thisIsMeConfirmBody: string;
    thisIsMeConfirmBodyAdmin: string;
    thisIsMeAsked: string;
    thisIsMeDone: string;
    thisIsMeFailed: string;
    youHaveHistory: string;
    theyHaveHistory: string;
  };
  /**
   * "Link to a Waves user": an admin saying which real person a placeholder is
   * (link_placeholder_member). Merge when they are already here; ask them
   * when they are not. And the card the person asked sees.
   */
  link: {
    /** A placeholder row on Members: not on Waves yet, and a tap links it. */
    placeholderTap: string;
    /** The admin merge suggestion: {who} {name} */
    mergeSuggestTitle: string;
    mergeSuggestNo: string;
    row: string;
    rowHint: string;
    pickGroupBody: string;
    waiting: string;
    waitingHint: string;
    cancelAsk: string;
    sheetTitle: string;
    sheetHint: string;
    inThisGroup: string;
    peopleYouKnow: string;
    searchPlaceholder: string;
    noMatches: string;
    notFound: string;
    searching: string;
    lookUp: string;
    mergeConfirmTitle: string;
    mergeConfirmBody: string;
    mergeExpenses: PluralForms;
    mergeAction: string;
    mergeDone: string;
    askConfirmTitle: string;
    askConfirmBody: string;
    askAction: string;
    askSent: string;
    failed: string;
    guest: string;
    thatIsYou: string;
    rateLimited: string;
    notAllowed: string;
    /** NOT_ALLOWED for a member this phone has but the server may not. */
    notSavedYet: string;
    cardTitle: string;
    cardBody: string;
    cardHint: string;
    accept: string;
    notMe: string;
    accepted: string;
    declined: string;
    needsAccount: string;
    placeTaken: string;
    empty: string;
    /** Screen title over every ask waiting on me. */
    screenTitle: string;
    /** Somebody added me to a group: I must Join (accept) or Decline. */
    inviteTitle: string;
    /** {who} {group} */
    inviteBody: string;
    inviteHint: string;
    join: string;
    decline: string;
    /** {group} */
    joined: string;
    inviteDeclined: string;
    /** Member list: a placeholder whose person has been asked, or said no. */
    invitedWaiting: string;
    invitedDeclined: string;
  };
  /** The rest: one or two strings each, from a dozen screens. */
  /** Feedback, the policy screens, and erasure. */
  blocked: {
    row: string;
    rowHint: string;
    title: string;
    emptyTitle: string;
    emptyBody: string;
    note: string;
    action: string;
    unblock: string;
    confirmTitle: string;
    confirmBody: string;
    badge: string;
  };
  /** Settings → Privacy → Network activity: the on-device list of connections. */
  netlog: {
    row: string;
    rowHint: string;
    title: string;
    explainer: string;
    empty: string;
    emptyFiltered: string;
    today: string;
    yesterday: string;
    filterAll: string;
    clear: string;
    clearTitle: string;
    clearBody: string;
    clearConfirm: string;
    statusFailed: string;
    statusOffline: string;
    /** Spoken label for a row: time, call, status. */
    rowLabel: string;
    statusOk: string;
    /** The one summary row for background sync; `{n}` is the count in the last 7 days. */
    syncSummary: PluralForms;
    /** Under it: when the latest sync was, `{time}`. */
    syncLast: string;
    /** What each call is named; an unknown host is shown as it is. */
    calls: Record<
      | 'exchangeRate'
      | 'statement'
      | 'screenshot'
      | 'receipt'
      | 'voice'
      | 'upload'
      | 'signIn'
      | 'analytics'
      | 'purchases'
      | 'crashReport'
      | 'sessionReplay'
      | 'mapTiles'
      | 'google'
      | 'appStore'
      | 'accountDelete'
      | 'exportData'
      | 'invite'
      | 'connectedApps'
      | 'serverRequest',
      string
    >;
    purposes: {
      sync: string;
      signIn: string;
      analytics: string;
      files: string;
      exchangeRates: string;
      serverTask: string;
      purchases: string;
      crashReports: string;
      sessionReplay: string;
      google: string;
      maps: string;
      other: string;
    };
    servicesTitle: string;
    usedFor: string;
    dataLabel: string;
    svc: Record<
      | 'supabase'
      | 'files'
      | 'purchases'
      | 'sentry'
      | 'firebase'
      | 'drive'
      | 'clarity'
      | 'maps'
      | 'ads'
      | 'appStore',
      { purpose: string; data: string }
    >;
    builtinNote: string;
    unseenNote: string;
  };
  privacy: {
    exportMine: string;
    row: string;
    rowHint: string;
    title: string;
    storeTitle: string;
    storeBody: string;
    protectTitle: string;
    protectBody: string;
    choicesTitle: string;
    choicesBody: string;
    couldNotSave: string;
    analyticsTitle: string;
    analyticsBody: string;
    sessionReplayRow: string;
    servicesTitle: string;
    servicesBody: string;
    retentionTitle: string;
    retentionBody: string;
    controlsSection: string;
    blockedNone: string;
    sessionReplayHint: string;
    policySection: string;
    dataSection: string;
    supportRow: string;
    supportRowHint: string;
    /** Carries `{date}` — when this policy text last changed. */
    lastUpdated: string;
    /** A collapsed policy point's a11y hint, and its expanded counterpart. */
    expandLabel: string;
    collapseLabel: string;
    storeSummary: string;
    protectSummary: string;
    servicesSummary: string;
    analyticsSummary: string;
    retentionSummary: string;
    choicesSummary: string;
    deviceTitle: string;
    deviceSummary: string;
    deviceBody: string;
    licensesRow: string;
    licensesTitle: string;
    licensesIntro: string;
    /** Heading over the artwork credits, below the software list. */
    artworkTitle: string;
    licenseNote: string;
    previewGroups: PluralForms;
    previewExpenses: PluralForms;
    previewSettlements: PluralForms;
    previewOutstanding: string;
    feedbackRow: string;
    feedbackRowHint: string;
    feedbackTitle: string;
    feedbackHint: string;
    feedbackPlaceholder: string;
    feedbackSend: string;
    feedbackThanks: string;
    /** Under the thanks: what actually happens to what they just wrote. */
    feedbackThanksBody: string;
    /** Back to an empty form, for the thought that arrives straight after. */
    feedbackAnother: string;
    feedbackRating: string;
    feedbackRatingHint: string;
    /** A star's accessibility label, e.g. "3 stars". `{n}` is the star. */
    feedbackStarLabel: PluralForms;
    /** Read out on the chosen star: a second tap removes the rating. */
    feedbackStarClearHint: string;
    feedbackAttachNote: string;
    /** The card grid's heading: what a piece of feedback is about. */
    feedbackTopicsTitle: string;
    /**
     * The card labels, keyed by the slug the database stores. Adding a key here
     * means adding it to `FEEDBACK_TOPICS`, the `feedback_topics_known`
     * constraint and `waves_submit_feedback`'s filter — all four, or the card
     * is drawn and then silently dropped on the way in.
     */
    feedbackTopics: {
      splitting: string;
      receipts: string;
      voice: string;
      groups: string;
      speed: string;
      design: string;
      bug: string;
      idea: string;
    };
    /**
     * Storyset's free licence is free *with attribution*: the credit has to be
     * visible wherever the illustrations are, which is this screen.
     */
    feedbackArtCredit: string;
    kindGeneral: string;
    kindBug: string;
    kindIdea: string;
    deleteRow: string;
    deleteRowHint: string;
    deleteTitle: string;
    deleteIntro: string;
    deleteGoesTitle: string;
    deleteGoesBody: string;
    deleteStaysTitle: string;
    deleteStaysBody: string;
    deleteExportFirst: string;
    deleteWhyLabel: string;
    deleteWhyPlaceholder: string;
    deleteConfirmLabel: string;
    deleteConfirmWord: string;
    /** Account deletion refused: the only owner of a company that still has people in it. {name} is the company. */
    deleteLastOwnerCompany: string;
    /** Opens that company, to hand it over or delete it. */
    deleteOpenCompany: string;
    deleteButton: string;
    deleteWorking: string;
    deleteDone: string;
    deleteSummary: PluralForms;
  };
  clone: {
    pickTitle: string;
    pickIntro: string;
    nothingToClone: string;
    startFrom: string;
    star: string;
    unstar: string;
    copyOf: string;
    duplicateTitle: string;
    duplicateHint: string;
    startFromExisting: string;
    startFromExistingHint: string;
    favoriteTitle: string;
    favoriteHint: string;
    /** Favourite, on a business: nothing is cloned from one, so the star only orders the add-people-from-elsewhere list. */
    favoriteHintBusiness: string;
  };
  extras: {
    blankNameHint: string;
    tripBudgetOptional: string;
    tripWelcomeTitle: string;
    tripWelcomeBody: string;
    tripWelcomeAddDates: string;
    tripWelcomeSetBudget: string;
    tripWelcomeLater: string;
    groupKind: string;
    tripBudget: string;
    whatKindOfGroup: string;
    typeTrip: string;
    typeHome: string;
    typeEvent: string;
    typeFriends: string;
    typeOther: string;
    typeCompany: string;
    /** "Tag (optional)": the member's own short label for the group. */
    tagLabel: string;
    tagPlaceholder: string;
    tagSheetSubtitle: string;
    tagPopular: string;
    saveTag: string;
    tagChips: Record<
      | 'weekend'
      | 'roadTrip'
      | 'holiday'
      | 'officeOffsite'
      | 'birthday'
      | 'wedding'
      | 'family'
      | 'friends'
      | 'other',
      string
    >;
    groupTypeTitle: string;
    datesRow: string;
    groupTypeInfo: string;
    /** A few tap-to-fill tag ideas per group type. */
    tagSuggestions: Record<'trip' | 'home' | 'event' | 'friends' | 'other', readonly string[]>;
    addPeopleByName: string;
    ghostNote: string;
    claimHistoryNote: string;
    theirPastBecomesYours: string;
    lockedTitle: string;
    lockedBody: string;
    unlock: string;
    paidIn: string;
    iKnowTheRate: string;
    notAnAmountShort: string;
    oneChangeFailed: string;
    tryAgain: string;
    discardIt: string;
    needsUpdating: string;
    nothingIsLost: string;
    worthAMinute: string;
    theGroup: string;
    noGroupsYet: string;
    ghostShareNote: string;
    justMe: string;
    /** The footnote under the "just me" month drill-down. */
    yourShareNote: string;
    sms: string;
    email: string;
    paymentWentThrough: string;
    onlyIfCompleted: string;
    restAppliesOverall: string;
    couldNotReadImage: string;
    deliveryComesLater: string;
    perCurrencyNote: string;
    savedStraightAway: string;
  };
  errorBoundary: {
    title: string;
    body: string;
    action: string;
  };
  /** What the operator is currently saying to every running app: a newer build,
   *  a maintenance window, an incident, an announcement. The *shape* of each
   *  message is translated here; the operator's own words, when there are any,
   *  arrive from the server untranslated and are labelled with the language
   *  they were written in (`writtenIn`). */
  status: {
    /** Titles, one per kind. */
    maintenancePlanned: string;
    maintenanceNow: string;
    incident: string;
    announcement: string;
    /** Bodies composed from the window, with no operator text involved. */
    maintenanceFrom: string;
    maintenanceUntil: string;
    maintenanceSoon: string;
    incidentBody: string;
    /** The sentence that must be on every one of them. */
    keepGoing: string;
    /** "Written in English." — shown when the operator wrote in another language. */
    writtenIn: string;
    dismiss: string;
    /** Screen-reader announcement when the version wall takes the screen. */
    blockedAnnouncement: string;
  };
  /** A group's settle currency and the rates it converts foreign bills with —
   *  set once for the trip, overridable on a single bill (ADR-003, extended). */
  fx: {
    section: string;
    /** "Settle in {currency}": the switch that counts foreign bills in the
     *  group currency at each bill's own rate (ADR-003 amendment). */
    convertTitle: string;
    convertBody: string;
    /** "{n} {currency} bills need a rate first", by `plural()` on the count. */
    convertNeedsRates: PluralForms;
    /** The readiness check failed: say so, with a retry, rather than a dead switch. */
    convertReadinessError: string;
    /** A settlement already recorded in {currency}. */
    convertForeignSettlements: string;
    convertAdminOnly: string;
    convertLocked: string;
    /** Under a converted balance: "Includes {currencies} bills at their recorded rates". */
    convertedCaption: string;
    /** On a debt from a bill with no rate, in a group that converts. */
    noRateYet: string;
    addRateAction: string;
    /** "Add rate" on a bill the viewer cannot rewrite: whose it is, and a way to open it. */
    rateNotYoursTitle: string;
    rateNotYoursBody: string;
    openBill: string;
    settlesIn: string;
    settlesInHint: string;
    settlesInLocked: string;
    convertAllTitle: string;
    convertShort: string;
    /** The settings row listing the currencies pinned beside the group's own. */
    otherCurrencies: string;
    /** The currency picker's leading cards: the group's pinned currencies. */
    groupCurrencies: string;
    settleInShort: string;
    balancesIn: string;
    groupCurrencyLine: string;
    currencyOnly: string;
    tripRates: string;
    tripRatesBody: string;
    addRate: string;
    otherCurrenciesSubtitleTrip: string;
    otherCurrenciesSubtitleGroup: string;
    ratesInfoFetched: string;
    ratesInfoKept: string;
    editRate: string;
    newRate: string;
    removeRate: string;
    noRates: string;
    adminOnly: string;
    /** The direction switch on the rate editor: "1 {from} = … {to}". */
    swap: string;
    typeIt: string;
    /** The label above the rate input, e.g. "1 INR = ? VND". */
    oneEquals: string;
    /** The tier a bill's rate came from, said on the expense form. */
    tierTrip: string;
    /** The one quiet line under a foreign amount: "= {amount} in the group's money". */
    inGroupMoney: string;
    /** Where the rate on that line came from, in three plain words. */
    rateToday: string;
    rateYours: string;
    rateTrip: string;
    /** The line shown while no rate is set yet. */
    rateNotSet: string;
    /** The one sentence at the top of the rate sheet. */
    rateExplainer: string;
    rateMarket: string;
    sheetNeutral: string;
    sheetTitle: string;
    sheetLiveMarket: string;
    sheetUpdatedNow: string;
    sheetUpdatedMin: string;
    sheetUpdatedHour: string;
    sheetUpdatedDay: string;
    sheetReliable: string;
    sheetPreview: string;
    sheetAmountIn: string;
    sheetGetRate: string;
    sheetRefresh: string;
    /** Under the amount on a saved expense: "at 1 $ = ₹93.00". */
    viewAt: string;
    tierBill: string;
    /** The button that opens the full rate methods on an expense. */
    change: string;
    /** The quiet link that fills the rate in from today’s mid-market rate. */
    useTodaysRate: string;
    /** Shown where the rate line is while a rate is being fetched. */
    fetchingRate: string;
    /** The link after a failed fetch, and the retry button after a partial backfill. */
    retryRate: string;
    /** Only a rate from another day was on offer; it is from {date}. */
    staleRateFrom: string;
    /** Puts that older rate on the bill. */
    staleRateUse: string;
    /** A backfill skipped {n} bills that could only get a rate from another day (earliest {date}). */
    missingRatesStale: string;
    /** Runs the backfill again, accepting rates from other days. */
    missingRatesUseStale: string;
    /** "Add missing rates" banner. {n} is the number of bills without a rate. */
    /** Bold lead of the idle callout; the rest follows in muted type. */
    missingRatesLead: string;
    missingRatesRest: string;
    /** Short label on the callout's outlined pill. */
    missingRatesAddShort: string;
    missingRatesAction: string;
    /** {done} of {total}. */
    missingRatesProgress: string;
    /** {n} bills updated. */
    missingRatesDone: string;
    /** {n} updated, {failed} could not get a rate. */
    missingRatesPartial: string;
    /** Some bills are somebody else's to change. */
    missingRatesOthers: string;
    /** Says the number showing was fetched, not invented — the caption under a rate the app filled in. */
    todaysRate: string;
    /** Confirmation before a pinned rate is dropped. */
    removeConfirm: string;
    /** What a pinned rate does and does not touch. */
    appliesNote: string;
  };
  /** The private personal-finance ledger (A48): the "Me" tab and its screens —
   *  solo expenses/income, recurring rules, loans and monthly budgets. */
  /** Personal home: the daily ring, save tip and weekly / monthly recaps. */
  /** Personal Home verdict card: coverage, safe to spend, pace, nudge. */
  verdict: {
    thisMonth: string;
    onTrack: string;
    heading: string;
    over: string;
    noIncome: string;
    addIncome: string;
    safeToday: string;
    atThisPace: string;
    pace: string;
    paceUsual: string;
    soFar: string;
    soFarIncl: string;
    basedOn: PluralForms;
    lowHint: string;
    addExpense: string;
    groupShare: string;
    nudgeFix: string;
    nudgeOver: string;
    nudgeLighter: string;
    notNow: string;
    seeBreakdown: string;
    hideBreakdown: string;
    a11yPace: string;
    statementLine: string;
    uploadShort: string;
    addExpenseShort: string;
  };

  calm: {
    needsTitle: PluralForms;
    needsAttention: PluralForms;
    daysOverdue: PluralForms;
    showMore: string;
    showLess: string;
    allSet: string;
    remind: string;
    markReceived: string;
    markPaid: string;
    pickCategory: string;
    review: string;
    weekSpent: string;
    onTrack: string;
    overPace: string;
    paidOne: string;
    paidMany: PluralForms;
    whenToday: string;
    whenYesterday: string;
    rentTitle: string;
    rentOverdue: PluralForms;
    rentDueToday: string;
    uncatTitle: PluralForms;
    billDueToday: string;
    billOverdue: PluralForms;
    budgetUsed: string;
    budgetLeftDays: PluralForms;
    budgetLeft: string;
    budgetOver: string;
    budgetsPlanned: string;
    budgetsOfBudget: string;
    budgetsOverOne: string;
    budgetsOverTwo: string;
    budgetsOverOnly: string;
    budgetsLeft: string;
    spendingTitle: string;
    spendingBody: string;
    open: string;
    categories: string;
    manage: string;
    spentOfCap: string;
    rowOver: string;
    rowLeft: string;
    dueNow: string;
    rentCollected: string;
    rentCollectedHead: string;
    rentPaidCount: string;
    rentRowTitle: string;
    rentRowDue: string;
    rentRowDueToday: string;
    paidInFull: string;
    andMore: string;
    leaseEnds: string;
    leaseAway: PluralForms;
    renew: string;
    properties: string;
    manageProperties: string;
    collectedLabel: string;
    rentsPaid: string;
    propertyOne: string;
    propertyMany: string;
    dueToday: string;
    daysLeft: PluralForms;
    remindMessage: string;
    menuRentals: string;
    menuTransactions: string;
  };
  comingUp: {
    dueTitle: string;
    days30: string;
    days90: string;
    paymentsCount: PluralForms;
    alreadySetAside: string;
    otherCurrencies: string;
    seeCalendar: string;
    tagAuto: string;
    tagSetAside: string;
    tagRenew: string;
    tagOverdue: string;
    tagToday: string;
    bigTitle: string;
    bigSub: string;
    bigSetAside: string;
    onTrack: string;
    behind: string;
    bigEmptyHelp: string;
    thisMonth: string;
    inLabel: string;
    spentLabel: string;
    leftLabel: string;
    tileRentals: string;
    tileBudgets: string;
    calendarTitle: string;
    calendarSub: string;
    dayItems: PluralForms;
    filterAll: string;
    filterBills: string;
    filterLoans: string;
    filterRenewals: string;
    filterIncome: string;
    actPay: string;
    actMarkPaid: string;
    actRenew: string;
    actRemind: string;
    nothingThisMonth: string;
    nothingThisDay: string;
    nothingThisMonthHelp: string;
    bigScreenSub: string;
    bigNext12: string;
    setAsideEach: string;
    startSaving: string;
    savingOn: string;
    setAsideSoFar: string;
    byMonth: string;
    fundNote: string;
    nothingBig: string;
    addDueDate: string;
    addBigBill: string;
    examples: string;
    exInsurance: string;
    bigHeader: string;
    calendarHeader: string;
    exSchool: string;
    exTax: string;
    exVehicle: string;
    nextUp: string;
    dueCount: PluralForms;
    dueToday: string;
  };
  planMonth: {
    plannedThisMonth: string;
    subtitle: string;
    goingOutCentre: string;
    comingIn: string;
    goingOut: string;
    left: string;
    upcoming: string;
    all: string;
    paidThisMonth: string;
    showMore: string;
    other: string;
    donutLabel: string;
    nothingPlanned: string;
    byCategory: string;
    add: string;
    percentOfBudget: string;
    spent: string;
    budget: string;
    overBy: string;
  };
  period: {
    label: string;
    day: string;
    week: string;
    month: string;
    year: string;
    today: string;
    spentToday: string;
    spentWeek: string;
    spentMonth: string;
    spentYear: string;
    spentPast: string;
    vsDay: string;
    vsWeek: string;
    vsMonth: string;
    vsYear: string;
    deltaMore: string;
    deltaLess: string;
    budgetLeft: string;
    budgetOver: string;
    income: string;
    saved: string;
    topCategories: string;
    reports: string;
    entries: string;
    allTransactions: string;
    latest: string;
    nothing: string;
    emptyTitle: string;
    emptyBody: string;
    overallBudget: string;
    pctUsed: string;
    prev: string;
    next: string;
    pickDay: string;
    pickWeek: string;
    pickMonth: string;
    pickYear: string;
    unitDay: string;
    unitWeek: string;
    unitMonth: string;
    unitYear: string;
    thisDay: string;
    thisWeek: string;
    thisMonth: string;
    thisYear: string;
    done: string;
  };
  dashboard: {
    personalSubtitle: string;
    dueWeek: string;
    dueCount: PluralForms;
    history: string;
    plan: string;
    ask: string;
    myDates: string;
    leave: string;
    vendorBalance: string;
  };
  personalMenu: {
    reminders: string;
    settingsTitle: string;
    setup: string;
    setupHint: string;
    categoriesHint: string;
    lock: string;
    lockHint: string;
    background: string;
    backgroundHint: string;
    allActions: string;
  };
  moneyRows: {
    dueToday: string;
    dueIn: PluralForms;
    daysLate: PluralForms;
  };
  actionDescs: {
    transactions: string;
    budgets: string;
    recurring: string;
    loans: string;
    calendar: string;
    bigBills: string;
    spending: string;
    recap: string;
    rentals: string;
    vehicles: string;
    kids: string;
    investments: string;
    accounts: string;
    credits: string;
    sharedRentals: string;
    familyGroup: string;
    dates: string;
    newGroup: string;
    addFriend: string;
    settleUp: string;
    groups: string;
    review: string;
    entries: string;
    attendance: string;
    wages: string;
    work: string;
    clients: string;
    vendors: string;
    bills: string;
    payments: string;
    tickets: string;
    files: string;
    team: string;
    statements: string;
  };
  personalHome: {
    hi: string;
    completeProfile: string;
    profilePercent: string;
    space: string;
    sharedSpace: string;
    onlyYou: string;
    sharedSubtitle: string;
    groupFamily: string;
    switchSpace: string;
    search: string;
    reminders: string;
    settings: string;
    loan: string;
    reminder: string;
    spentAmount: string;
    budgetLine: string;
    leftChip: string;
    overChip: string;
    aDay: string;
    upcomingTitle: string;
    due: string;
    expected: string;
    thisWeek: string;
    laterThisMonth: string;
    later: string;
    nextMonth: string;
    dueOn: string;
    today: string;
    overdue: string;
    upcomingEmpty: string;
    recentTitle: string;
    toolLoans: string;
    toolTodo: string;
    toolReminders: string;
    toolMore: string;
    moreVoice: string;
    navHome: string;
    navPlanning: string;
    navReports: string;
    navAccounts: string;
    sectionHold: string;
    sectionTools: string;
    accountsSub: string;
    accBudgets: string;
    accLoans: string;
    accInvestments: string;
    accRentals: string;
    budgetsLine: PluralForms;
    budgetsNone: string;
    loansLine: PluralForms;
    loansNone: string;
    investedLine: string;
    investNone: string;
    rentalsLine: PluralForms;
    rentalsNone: string;
    moreCurrencies: string;
    vehiclesLine: PluralForms;
    vehiclesNext: PluralForms;
    vehiclesNone: string;
    reportsSub: string;
    addBill: string;
    emptyUpcomingTitle: string;
    emptyUpcomingHelp: string;
    emptyRecentTitle: string;
    emptyRecentHelp: string;
    inDays: PluralForms;
    filterAll: string;
    filterBills: string;
    filterReminders: string;
    upcomingSubtitle: string;
    itemsCount: PluralForms;
    emptyAllTitle: string;
    emptyAllBody: string;
    emptyBillsTitle: string;
    emptyBillsBody: string;
    emptyRemindersTitle: string;
    emptyRemindersBody: string;
    clearFilters: string;
    filterLabel: string;
    thisMonth: string;
    addReminder: string;
    markPaid: string;
    editBill: string;
    reminderTitle: string;
    reminderAmount: string;
    reminderDate: string;
    repeat: string;
    repeatNone: string;
    repeatMonthly: string;
    repeatYearly: string;
    monthMoney: string;
    recurringBills: string;
    stillDue: string;
    allPaid: string;
    loansEmis: string;
    stillOwe: string;
    creditCard: string;
    byCategory: string;
    categorize: string;
    uncategorized: string;
    billCount: PluralForms;
    cardCount: PluralForms;
    uncategorizedCount: PluralForms;
  };
  personalPlan: {
    leftToday: string;
    leftTodayShort: string;
    overToday: string;
    leftWeek: string;
    saveTitle: string;
    setLimit: string;
    review: string;
    notNow: string;
    tip: {
      overMedian: string;
      subscriptions: PluralForms;
      overBudget: string;
    };
    recap: {
      weekReady: string;
      monthReady: string;
      seeIt: string;
      weekTitle: string;
      monthTitle: string;
      youSpent: string;
      youSpentAmount: string;
      vsLess: string;
      vsMore: string;
      vsSame: string;
      vsNone: string;
      biggest: string;
      noSpend: string;
      nextBill: string;
      noBill: string;
      leftOver: string;
      overIncome: string;
      best: PluralForms;
      worst: PluralForms;
      trend: string;
      next: string;
      done: string;
      close: string;
      page: string;
    };
  };
  personalReceipt: {
    title: string;
    add: string;
    attached: string;
    saving: string;
    addTitle: string;
    camera: string;
    library: string;
    remove: string;
    removeTitle: string;
    removeBody: string;
    replace: string;
    private: string;
    unavailable: string;
    onAnotherPhone: string;
    couldNotAdd: string;
  };
  personalSetup: {
    title: string;
    privateLine: string;
    skip: string;
    cont: string;
    stepOf: string;
    nameIncome: string;
    nameHome: string;
    nameBills: string;
    nameEmi: string;
    nameEat: string;
    nameSavings: string;
    nameCap: string;
    incomeQ: string;
    incomeSalary: string;
    incomeBusiness: string;
    incomeFreelance: string;
    incomePension: string;
    incomeNone: string;
    incomeDetailsQ: string;
    homeQ: string;
    homeRent: string;
    homeEmi: string;
    hintEmi: string;
    homeNone: string;
    homeDetailsQ: string;
    billsQ: string;
    billElectricity: string;
    billMobile: string;
    billWifi: string;
    billGas: string;
    billHelp: string;
    billSchool: string;
    billSociety: string;
    hintSociety: string;
    hintHoa: string;
    hintServiceCharge: string;
    hintCouncilTax: string;
    hintStrata: string;
    hintRates: string;
    hintDewa: string;
    hintChiller: string;
    billInsurance: string;
    billSip: string;
    hintMaidCookDriver: string;
    hintSipChitFund: string;
    billsDetailsQ: string;
    loanQ: string;
    yes: string;
    no: string;
    loanTypeQ: string;
    loanCar: string;
    loanPersonal: string;
    loanGold: string;
    hintGoldLoan: string;
    loanEducation: string;
    loanCard: string;
    loanDetailsQ: string;
    emiLabel: string;
    monthsLeft: string;
    eatQ: string;
    eatRarely: string;
    eat12: string;
    eat34: string;
    eatMost: string;
    eatEachQ: string;
    eatMonthly: string;
    savingsQ: string;
    saveNone: string;
    saveUnder1: string;
    save1to3: string;
    save3to6: string;
    save6plus: string;
    capQ: string;
    capHint: string;
    amountLabel: string;
    dayLabel: string;
    incomeSub: string;
    billsSub: string;
    addExpense: string;
    removeBill: string;
    revealTitle: string;
    comingIn: string;
    fixedBills: string;
    freeToSpend: string;
    perDay: string;
    nextBillToday: string;
    doneBtn: string;
    finishCard: string;
    finishRow: string;
    fixedBillsCount: PluralForms;
    nextBillIn: PluralForms;
  };
  personal: {
    /** The Personal tab's first-visit intro cards, and their skip. */
    introCards: readonly { title: string; body: string }[];
    introSkip: string;
    addLoanSub: string;
    noLoansBody: string;
    loanAmount: string;
    loanForPlaceholder: string;
    pickName: string;
    all: string;
    transfers: string;
    transactionsSubtitle: string;
    otherCurrencies: string;
    chooseMonth: string;
    collapseDay: string;
    expandDay: string;
    searchTransactions: string;
    askByVoice: string;
    filterLabel: string;
    noEntriesMatch: string;
    noEntriesIn: string;
    noEntriesForFilter: string;
    clearFilters: string;
    addTransaction: string;
    filterCategory: string;
    clearFilter: string;
    txnCount: PluralForms;
    noBudgetsBody: string;
    addBudgetSub: string;
    budgetAboutMonth: string;
    tab: string;
    /** The Personal-mode bottom bar: the way back to shared money, and its destinations. */
    nav: {
      shared: string;
      overview: string;
      transactions: string;
      spending: string;
      recurring: string;
      voiceFab: string;
    };
    title: string;
    subtitle: string;
    /** The entry form: its header line, sections, note prompt and payment methods. */
    entryScreen: {
      expenseSub: string;
      incomeSub: string;
      category: string;
      source: string;
      viewAll: string;
      more: string;
      whatFor: string;
      notePlaceholder: string;
      paymentMethod: string;
      saveExpense: string;
      saveIncome: string;
      calculator: string;
      notSet: string;
      methods: Record<
        'cash' | 'upi' | 'instant_transfer' | 'card' | 'bank' | 'wallet' | 'other',
        string
      >;
    };
    /** The Personal tab's dashboard. */
    dash: {
      tagline: string;
      totalSpentThisMonth: string;
      totalSpentIn: string;
      vsMonth: string;
      available: string;
      monthlyBudget: string;
      budgetOf: string;
      spentShort: string;
      setBudget: string;
      setBudgetHint: string;
      /** No overall cap, but category budgets: how many, and the worst one over. */
      categoryBudgets: PluralForms;
      overBy: string;
      allWithin: string;
      topCategories: string;
      topCategoriesSubtitle: string;
      viewAll: string;
      /** The donut's centre: the month's spend, under its headline figure. */
      totalSpent: string;
      /** The category list's overflow row, aggregating everything past the top five. */
      others: string;
      recentExpenses: string;
      recentExpensesSubtitle: string;
      noExpenses: string;
      moneyTools: string;
      moneyToolsSubtitle: string;
      /** The money-tools grid's own tile copy — distinct from the fuller
       *  `recurringSub`/`loans` strings used elsewhere, kept one line each. */
      toolRecurringSub: string;
      toolLoansSub: string;
      toolBudgets: string;
      toolBudgetsSub: string;
      toolSpendingSub: string;
      toolCategories: string;
      toolCategoriesSub: string;
      perMonth: string;
      activeCount: string;
      noneYet: string;
      pickMonth: string;
      settings: string;
    };
    entryMissing: string;
    thisMonth: string;
    income: string;
    expenses: string;
    net: string;
    saved: string;
    overspent: string;
    savingsRate: string;
    prevMonth: string;
    nextMonth: string;
    today: string;
    yesterday: string;
    add: string;
    addExpense: string;
    addIncome: string;
    editIncome: string;
    editExpense: string;
    amount: string;
    note: string;
    notePlaceholder: string;
    date: string;
    category: string;
    save: string;
    recent: string;
    seeAll: string;
    empty: string;
    transactions: string;
    expense: string;
    incomeKind: string;
    recurring: string;
    recurringSub: string;
    eachMonth: string;
    monthTitle: string;
    leftLabel: string;
    noRecurringExpense: string;
    noRecurringIncome: string;
    monthSummary: string;
    moneyIn: string;
    moneyOut: string;
    aMonth: string;
    recurringBills: string;
    noMoreRecurring: string;
    recurringEmptyBody: string;
    addRecurringItem: string;
    pauseRecurring: string;
    resumeRecurring: string;
    deleteRecurringTitle: string;
    deleteRecurringBody: string;
    recurringFilterLabel: string;
    recurringMenuLabel: string;

    addRecurring: string;
    editRecurring: string;
    repeats: string;
    /** The "Repeats" row's answer when the entry happens once. */
    repeatsNever: string;
    weekly: string;
    monthly: string;
    yearly: string;
    every: string;
    nextDue: string;
    endDate: string;
    noEnd: string;
    autoPost: string;
    autoPostHint: string;
    activeHint: string;
    active: string;
    paused: string;
    due: string;
    postNow: string;
    noRecurring: string;
    loans: string;
    loansSub: string;
    loansTotal: string;
    loansNet: string;
    youOwe: string;
    youAreOwed: string;
    repaidOf: string;
    addReminderShort: string;
    editDetails: string;
    loanShareOwe: string;
    loanShareLent: string;
    loanReminderOwe: string;
    loanReminderLent: string;
    addLoan: string;
    editLoan: string;
    borrowed: string;
    lent: string;
    counterpart: string;
    counterpartPlaceholder: string;
    principal: string;
    outstanding: string;
    recordPayment: string;
    shareWith: string;
    shareTitle: string;
    shareBody: string;
    shareAction: string;
    shareWho: string;
    pickContact: string;
    visibleTo: string;
    settleUp: string;
    stopSharing: string;
    stopSharingBody: string;
    cannotStopSharing: string;
    shareFailed: string;
    shareToggle: string;
    deleteSharedBody: string;
    deleteLoanConfirm: string;
    deleteBudgetConfirm: string;
    savePayment: string;
    deleteSharedKept: string;
    closeLoan: string;
    markLoanClosed: string;
    reopenLoan: string;
    paidOff: string;
    closed: string;
    noLoans: string;
    budgets: string;
    budgetsSub: string;
    budgetsPlanSub: string;
    categoryBudgets: string;
    manageCategories: string;
    ofBudget: string;
    overBudgetAmount: string;
    leftAmount: string;
    addBudget: string;
    editBudget: string;
    overall: string;
    monthlyLimit: string;
    spent: string;
    left: string;
    over: string;
    noBudgets: string;
    noCategoryLimits: string;
    addLimit: string;
    /**
     * The line under the amount in the budget sheet: what this category has
     * actually cost over the last six months, so the cap being typed is a
     * decision rather than a guess. Four forms, because "₹0" where a total
     * should be reads as a broken screen rather than as "nothing" — and
     * because one month of spend is a total worth showing but not an average
     * worth claiming.
     */
    budgetContextNone: string;
    budgetContextNoneOverall: string;
    budgetContextTotal: string;
    budgetContextAverage: string;
    /** Opens the ledger filtered to this budget's category. */
    viewTransactions: string;
    viewMonthSpending: string;
    seePayments: string;
    payments: string;
    deleteInvestment: string;
    deleteRental: string;
    loanPayments: string;
    /** The − / + buttons beside the amount; the step is in the label,
     *  because a button that says only "lower" does not say by how much. */
    lowerLimit: string;
    raiseLimit: string;
    justMe: string;
    justMeHint: string;
    deleteConfirm: string;
    whereMoneyWent: string;
    tools: string;
    spentMoreThanLast: string;
    spentLessThanLast: string;
    spentSameAsLast: string;
    last3Months: string;
    upcoming: string;
    overBudget: string;
    overdue: string;
    tomorrow: string;
    privateNote: string;
    /**
     * The first-run state, shown in place of the month once the ledger has
     * hydrated with nothing in it at all: no entries, no recurring rules, no
     * loans, no budgets. A dashboard of zeroes is a chore with no reason
     * attached, so the screen says what the section is for instead.
     */
    introTitle: string;
    introBody: string;
    /** Where income came from — the built-in sources in @waves/core. */
    sources: {
      salary: string;
      business: string;
      freelance: string;
      rent: string;
      interest: string;
      dividends: string;
      investment: string;
      pension: string;
      bonus: string;
      commission: string;
      royalties: string;
      refund: string;
      gift: string;
      benefit: string;
      other: string;
    };
    source: string;
    sourcesTitle: string;
    /** The named repeat patterns. */
    fortnightly: string;
    twiceAMonth: string;
    quarterly: string;
    halfYearly: string;
    everyNMonths: string;
    monthsInterval: string;
    firstDay: string;
    secondDay: string;
    dayOfMonth: string;
    startsOn: string;
    splitRow: string;
    splitTitle: string;
    /** One scheduled occurrence, and what became of it. */
    received: string;
    missed: string;
    expected: string;
    stillExpected: string;
    dueThisMonth: string;
    nothingDue: string;
    markReceived: string;
    markPaid: string;
    recordReceipt: string;
    recordPaid: string;
    history: string;
    historySub: string;
    noHistory: string;
    paid: string;
    paidOn: string;
    receivedOn: string;
    expectedOn: string;
    openEntry: string;
    ofExpected: string;
    everySince: string;
    seeHistory: string;
    yearSummary: string;
    yearEntries: PluralForms;
    markedDone: string;
    startsOnHint: string;
    /**
     * The Spending screen: one month split three ways, over a six-month chart.
     * `everyday` is the third row — what was actually decided this month, once
     * the bills are out — and reads "Spending" like the screen it is on.
     */
    spendingSub: string;
    spendingEmpty: string;
    spendingEmptyBody: string;
    billsAndSubs: string;
    /** The Spending card's row lines: what each figure is. */
    incomeSub: string;
    billsSub: string;
    everydaySub: string;
    everyday: string;
    /**
     * Never "saved", and never "left for savings". The app cannot see a savings
     * account; all it knows is that some money was not spent. `leftOverHint`
     * says so out loud, under the figure, every time.
     */
    leftOver: string;
    leftOverHint: string;
    /** Under a Bills row of zero, because a recurring rule cannot yet say that
     *  it is a bill and somebody with rent to pay deserves to know why. */
    noBillsMarked: string;
    earned: string;
    last6Months: string;
    includeBills: string;
    byCategory: string;
    includeBillsHint: string;
    /** Nothing is converted (ADR-003), so a ledger in more than one currency is
     *  told which one it is reading. {currency} and {others}. */
    onlyCurrency: string;
  };
  /** The marketplace of installable category and income-source packs. */
  packs: {
    title: string;
    subtitle: string;
    browse: string;
    browseHint: string;
    installed: string;
    install: string;
    installing: string;
    uninstall: string;
    uninstallTitle: string;
    uninstallBody: string;
    includes: PluralForms;
    added: PluralForms;
    alreadyHave: string;
    empty: string;
    emptyBody: string;
    offline: string;
    retry: string;
    notFound: string;
    askTitle: string;
    askBody: string;
    askPlaceholder: string;
    askSend: string;
    askSent: string;
    expenseSide: string;
    incomeSide: string;
  };
  /** The client-side demo trip a brand-new account sees before it has any
   *  group of its own — the "Demo" pill, the group's banner, the
   *  write-blocked sheet, and Settings' own remove row. See `@/demo`. */
  demo: {
    /** The small pill on the demo group's card and on each demo friend's row. */
    badge: string;
    /** The demo group's display name, wherever a group name is shown. */
    groupName: string;
    /** One-line subtitle on the demo group's row. */
    rowSubtitle: string;
    /** The banner across the top of the demo group's own screen. */
    bannerTitle: string;
    /** The destructive row — the group's ••• menu and Settings alike. */
    removeAction: string;
    /** Settings' own subtitle under `removeAction`. */
    removeHint: string;
    removeConfirmTitle: string;
    removeConfirmBody: string;
    removeConfirmCta: string;
    /** The sheet shown instead of saving, the moment a demo write is
     *  attempted — add expense, settle up, add a member, edit, invite. */
    gateTitle: string;
    gateBody: string;
    gateCreateGroup: string;
    gateKeepExploring: string;
  };
}

const en: UiStrings = {
  e2eeTrust: trustEn,
  wealth: wealthEn,
  family: familyEn,
  familyPeople: familyPeopleEn,
  vehicles: vehiclesEn,
  kids: kidsEn,
  importReport: importReportEn,
  askV2: askV2En,
  askWaves: askWavesEn,
  askResults: askResultsEn,
  personalTools: personalToolsEn,
  forecast: forecastEn,
  recurringPay: recurringPayEn,
  loanTerms: loanTermsEn,
  reminders: remindersEn,
  photos: photosEn,
  claim: claimEn,
  switcher: switcherEn,
  reviewPrompt: reviewPromptEn,
  voiceEntry: voiceEntryEn,
  voicePacks: voicePacksEn,
  balancesSimple: balancesSimpleEn,
  askSessions: askSessionsEn,
  ledgerImport: ledgerImportEn,
  calendar: {
    title: 'Calendar',
    today: 'Today',
    upcoming: 'Upcoming',
    comingUp: 'Coming up',
    seeAll: 'See all',
    agendaFor: 'Agenda · {date}',
    nothingPlanned: 'Nothing planned',
    filterAll: 'All',
    filterLeave: 'Leave & holidays',
    filterMoney: 'Money',
    filterWork: 'Work & events',
    filterBirthdays: 'Birthdays',
    add: 'Add',
    addHoliday: 'Holiday',
    addEvent: 'Event',
    recordLeave: 'Record leave',
    requestLeave: 'Request leave',
    myDates: 'My birthday & joining date',
    kindHoliday: 'Holiday',
    kindLeave: 'Leave',
    kindWage: 'Wages due',
    kindVendorBill: 'Vendor bill',
    kindCustomerBill: 'Customer bill unpaid',
    kindAdvance: 'Advance outstanding',
    kindTask: 'Work',
    kindEvent: 'Event',
    kindBirthday: 'Birthday',
    kindAnniversary: 'Work anniversary',
    birthdayOf: "{name}'s birthday",
    anniversaryOf: '{name} · {n} years',
    overdue: 'Overdue',
    overdueItems: { one: '{n} item overdue', other: '{n} items overdue' },
    totalDue: 'Total due {amount}',
    nothingDue: 'Nothing due',
    nothingOverdue: 'Nothing overdue',
    nothingUpcoming: 'Nothing upcoming',
    leaveCasual: 'Casual',
    leaveSick: 'Sick',
    leaveOther: 'Other',
    halfDay: 'Half day',
    statusPending: 'Pending',
    statusApproved: 'Approved',
    statusRejected: 'Rejected',
    dayCount: '{n} days',
    oneDay: '1 day',
    holidayName: 'Holiday name',
    holidayTitle: 'Add holiday',
    holidayPlaceholder: 'e.g. Diwali, office holiday',
    eventTitle: 'Event title',
    eventTime: 'Time, optional',
    eventPeople: 'People involved',
    eventEveryone: 'Everyone',
    eventSite: 'Site, optional',
    eventDate: 'Date',
    eventTimeLabel: 'Time',
    eventSiteLabel: 'Site',
    eventOptional: '(optional)',
    eventTitlePlaceholder: 'e.g. Site visit, Team meeting',
    eventSearch: 'Search people…',
    eventSelected: 'Selected: {n}',
    eventCreate: 'Create event',
    eventSave: 'Save event',
    person: 'Person',
    startDate: 'From',
    endDate: 'To',
    reason: 'Reason, optional',
    note: 'Note, optional',
    leaveType: 'Type',
    save: 'Save',
    cancel: 'Cancel',
    approve: 'Approve',
    reject: 'Reject',
    withdraw: 'Withdraw request',
    remove: 'Remove',
    decisionNote: 'Add a note, optional',
    decisionTitle: 'Leave request',
    leaveApprovedToast: 'Leave approved for {name}',
    leaveRejectedToast: 'Leave declined for {name}',
    errName: 'Enter a name',
    errTitle: 'Enter a title',
    errRange: 'End date must be on or after the start',
    errHalfDay: 'Half day is for a single day',
    errOverlap: 'This overlaps other leave for the person',
    errWindow: 'Pick a date within the allowed range',
    errBeforeJoined: 'Leave can start from the joining date, {date}. Pick a day on or after it.',
    errPeople: 'Pick at least one person from your team',
    errTime: 'Use a time like 14:30',
    errDate: 'Enter a valid date',
    errBirthday: 'Enter a real day and month',
    birthday: 'Birthday',
    datesTitle: 'Birthday & Joining Date',
    datesSubtitle: 'Keep these dates to remember and celebrate',
    joinedLabel: 'Joining date (optional)',
    selectDate: 'Select date',
    birthDay: 'Day',
    birthMonth: 'Month',
    joinedOn: 'Joining date, optional',
    showBirthday: 'Show my birthday to colleagues',
    showBirthdayHint: 'Off by default. Only the day and month are saved, never the year.',
    clear: 'Clear',
    paidHolidays: 'Paid holidays',
    paidHolidaysHint: 'Holidays count as paid days in wage runs.',
    paidLeave: 'Paid sick/casual leave',
    paidLeaveHint: 'Approved sick and casual leave counts as paid days. Other leave is unpaid.',
    leavePolicy: 'Leave policy',
    leavePolicyHint: 'Casual, sick and other leave: how much each person earns every month.',
    leavePolicyRow: 'Casual, sick and other leave each person earns',
    leaveTypeAdd: 'Add leave type',
    leaveTypeEdit: 'Edit leave type',
    leaveTypeName: 'Name',
    leaveAccrual: 'Days earned per month (0 to 5, halves ok)',
    leaveCarry: 'Carry forward to next year',
    leaveCarryHint:
      'Unused days move into the next year. Off: they reset when the new leave year starts.',
    leaveCarryCap: 'Carry forward at most (days)',
    leaveAnnualCap: 'Earn at most per year (days)',
    leaveNoLimit: 'No limit',
    leavePaid: 'Paid leave',
    leavePaidHint: 'Counts as a paid day in wages',
    leaveOverdraw: 'Allow going below zero',
    leaveOverdrawHint: 'Off: a request beyond the balance cannot be approved.',
    leaveActive: 'In use',
    leaveParked: 'Not in use',
    leaveNone: 'No leave types yet. The owner can add them here.',
    leavePerMonth: '{n} a month',
    leaveCarries: 'carries forward',
    leaveResets: 'resets every year',
    leaveErrName: 'Give it a name.',
    leaveErrAccrual: 'Days per month must be 0 to 5 in steps of 0.5.',
    leaveErrCap: 'Limits must be a number of days, or empty for no limit.',
    leaveRemoveTitle: 'Remove {name}?',
    leaveRemoveBody:
      'Nobody will be able to request this leave type any more. To keep it for existing balances, turn it off instead.',
    leaveTypeNone: 'Other (not counted)',
    leaveLeft: '{n} left',
    leaveAfter: '{n} left after this',
    leaveDayCount: { one: '{n} day', other: '{n} days' },
    leaveDaysSelected: '{n} selected',
    leaveDaysAvailable: '{n} available',
    leaveBalances: 'Leave balance',
    leaveEarned: 'Earned',
    leaveTaken: 'Taken',
    leaveRequested: 'Requested',
    upcomingTimeOff: 'Upcoming time off',
    leaveOverBalance: 'Only {n} left in {type}. This request is longer.',
    leaveCannotApprove: 'Cannot approve: only {n} left in {type}.',
    wageRuleNote:
      'Wage days follow attendance. Holidays count as paid days when Paid holidays is on; approved leave counts as absent unless paid leave is on.',
    holidayOnDay: 'Holiday: {name}',
    leaveOnDay: 'On leave',
    pendingLeaveTitle: {
      one: '{n} leave request to decide',
      other: '{n} leave requests to decide',
    },
    suspendedNote: 'This business is paused. The calendar is read-only.',
  },
  greeting: 'Hello',
  acrossGroups: { one: 'across {n} group', other: 'across {n} groups' },
  youAreOwed: 'You are owed',
  youOwe: 'You owe',
  allSettled: 'All settled',
  yourGroups: 'Your groups',
  allGroups: 'All groups',
  homeToday: {
    needsYou: 'Needs your attention',
    dueOn: 'Due {date}',
    nothingNeeds: 'Nothing needs you today',
    pay: 'Pay',
    remind: 'Remind',
    remindName: 'Remind {name}',
    review: 'Review',
    markPaid: 'Mark paid',
    reminded: 'Reminded',
    owesYou: '{name} owes you {amount}',
    youOweName: 'You owe {name} {amount}',
    owesYouSub: 'Owes you {amount}',
    youOweSub: 'You owe {amount}',
    reviewTitle: 'Items to review: {n}',
    addReminder: 'Add a reminder',
    spaces: 'Groups',
    family: 'Family',
    myMoney: 'My money',
    thisMonthYou: 'This month · you',
    archivedRow: 'Archived ({n})',
    archiveSuggest: "Archive {name}? It's settled and quiet.",
    keep: 'Keep',
    joinGroupShort: 'Join group',
    addSpace: 'Add a space',
    personal: 'Personal',
    justMe: 'Just me',
    leftMonth: 'left this month',
    spentMonth: 'Spent this month',
    savings: 'Savings',
    cash: 'Cash',
    savedMonth: 'Saved this month',
    valueNow: 'Current value',
    addTile: 'Add',
    toolInvestments: 'Investments',
    leftPool: 'left in pool',
    spentPool: 'spent this month',
    billDue: 'bill due {date}',
    seeAll: 'See all',
    startMine: 'My money',
    startMineSub: 'Track your own spending',
    startSplit: 'Split with friends',
    startSplitSub: 'Trips, flats and dinners',
    startHome: 'Run the home',
    startHomeSub: 'Shared bills and budget',
    people: 'People',
    all: 'All',
  },
  yourFriends: 'Your friends',
  groupsTitle: 'Groups',
  searchGroups: 'Search groups',
  noGroupsMatch: 'No groups match your search',
  noGroupsBody: 'Create a group for a trip, rent, dinner — anything you split.',
  filterAll: 'All',
  tagNew: 'New',
  groupNewActivity: 'new activity',
  newGroup: 'New group',
  activity: 'Activity',
  friends: 'Friends',
  review: 'Review',
  sort: { by: 'Sort by', amount: 'Amount', date: 'Recent activity', name: 'Name' },
  addPerson: {
    title: 'Add a person',
    subtitle: 'Track what someone owes you — nobody needs the app, and no group to set up.',
    nameLabel: 'Their name',
    namePlaceholder: 'e.g. Alex',
    amountLabel: 'Amount',
    directionQuestion: 'Which way?',
    theyOweMe: 'They owe me',
    iOweThem: 'I owe them',
    noteLabel: 'Note (optional)',
    notePlaceholder: 'What is it for?',
    paidWith: 'Paid with',
    payCash: 'Cash',
    payCredit: 'Credit',
    payDebit: 'Debit',
    payForex: 'Forex',
    save: 'Record it',
    couldNotRecord: 'Could not record this. Please try again.',
  },
  profile: 'Account',
  home: 'Home',
  addExpense: 'Add expense',
  newExpense: 'New expense',
  scanBill: 'Scan bill',
  settleUp: 'Settle up',
  simplify: 'Simplify',
  whoPaysWhom: 'Who pays whom',
  expenses: 'Expenses',
  balances: 'Balances',
  paidBy: 'Paid by',
  splitEqually: 'Split equally',
  description: 'What was it for?',
  save: 'Save expense',
  pendingConfirmation: 'pending confirmation',
  toConfirm: 'To confirm',
  overallOwed: 'you are owed overall',
  overallOwe: 'your balance to pay',
  payViaUpi: 'Pay via UPI',
  paidInCash: 'Paid in cash',
  bankOther: 'Bank / other',
  perExpense: 'Apply to specific expenses',
  payViaRail: 'Pay via {rail}',
  youPayName: 'You pay {name}',
  namePaysYou: '{name} pays you',
  settleConfirmYouPay: '{name} gets asked to confirm. Nothing changes hands through Waves.',
  settleConfirmTheyPay: 'You will be asked to confirm once they mark it paid.',
  members: 'Members',
  memberCount: { one: '{n} member', other: '{n} members' },
  memberLeftCount: '{n} left',
  draftCount: { one: '{n} draft', other: '{n} drafts' },
  notJoinedYet: 'Not on Waves yet',
  ghostRemind: {
    message:
      'Hi {name}, a reminder: you owe {amount} in {group} on Waves. Join to see the details and settle up: {link}',
    messageNoLink: 'Hi {name}, a reminder: you owe {amount} in {group} on Waves.',
    and: 'and',
    comma: ', ',
  },
  remindSheet: {
    title: 'Remind {name}',
    owes: '{amount} owed',
    waves: 'Notify in Waves',
    notOnWaves: 'Not on Waves yet',
    whatsapp: 'WhatsApp',
    sms: 'SMS',
    share: 'Share…',
    lastUsed: 'Last used',
    nudgedToday: 'Already reminded today · try again tomorrow',
  },
  settlePickAmount: 'Which amount?',
  scansLeft: 'scans left',
  simplifyOn: 'Simplify on',
  simplifyOff: 'Simplify off',
  simplifySuggestBody:
    'Waves suggests the fewest payments that settle the group. The real who-owes-whom ledger underneath is never rewritten.',
  simplifyPairwiseBody: 'Showing the actual pairwise ledger, exactly as the expenses created it.',
  simplifyPaymentsCount: { one: '{n} payment', other: '{n} payments' },
  simplifyPaysWhom: '{from} pays {to}',
  simplifyYourPayments: 'Your payments',
  simplifyOtherPayments: 'Between other people',
  freeForever: 'Unlimited and free, forever',
  nothingYet: 'Nothing here yet',
  nothingYetBody: 'Add your first expense and the maths takes care of itself.',
  loadError: "Couldn't load this",
  loadErrorBody: 'Check your connection and pull to refresh, or try again.',
  couldNotSave: 'Could not save this. Please try again.',
  couldNotScan: 'Could not scan this bill. Enter the details yourself.',
  retry: 'Try again',
  whatFor: 'What kind of expense',
  spending: 'Spending',
  byCategory: 'Where it went',
  byMonth: 'Month by month',
  totalIn: 'total in {currency}',
  nothingIn: 'nothing in {currency}',
  tapMonthForDays: 'Tap a month to see its days.',
  spendTotal: 'Total spending',
  spendInCurrency: 'in {currency}',
  spendVsLast: 'vs last month',
  spendDonutTotal: 'Total',
  spendTopCategories: 'Top categories',
  spendSeeAll: 'See all',
  spendShowLess: 'Show less',
  spendLastMonths: 'Last {n} months',
  spendSeeDays: 'See the days in {month}',
  spendPickMonth: 'Choose a month',
  spendPickCurrency: 'Choose a currency',
  nothingToChart: 'Add a few expenses and this fills in.',
  categories: {
    food: 'Food & drink',
    groceries: 'Groceries',
    travel: 'Travel',
    stay: 'Stay',
    shopping: 'Shopping',
    entertainment: 'Fun',
    home: 'Home & bills',
    health: 'Health',
    gifts: 'Gifts',
    other: 'Other',
  },
  plan: 'Plan',
  tripMap: {
    title: 'Places',
    empty: 'No places yet',
    emptyBody: 'Add a location to an expense to see it here.',
    openInMaps: 'Open in Maps',
  },
  dayNumber: 'day {n}',
  tripDay: 'Day {day} of {total}',
  planned: 'Planned',
  spent: 'Spent',
  overBudget: 'over',
  underBudget: 'under',
  tripInsights: {
    forecast: 'On this pace',
    projectedTotal: 'Projected total',
    onTrack: 'On track',
    fairness: 'Fairness',
    paidShare: '{name} has fronted {percent}% of the trip',
    evenlyMatched: 'Everyone’s chipping in evenly',
    nextUp: '{name} could pick up the next one',
    recap: 'Trip recap',
    recapSubtitle: 'How the trip added up',
    total: 'Total',
    perDay: 'Per day',
    biggestBill: 'Biggest bill',
    mostSpentOn: 'Most spent on',
    paidMost: 'Fronted the most',
    expenseCount: { one: '{n} expense', other: '{n} expenses' },
    noneYet: 'Nothing to recap yet',
    categoryBudgets: 'Category budgets',
    budget: 'Trip budget',
    budgetHint: 'What the whole trip should cost.',
    budgetSpent: '{spent} of {budget} spent',
  },
  eventOrganizer: {
    templateLabel: 'Event template',
    customTemplatePlaceholder: 'e.g. Housewarming',
    customTemplateRemove: 'Remove',
    eventDatesTitle: 'Event dates',
    aboutEventDates: 'About event dates',
    eventDatesBody:
      'While the event is on, everybody gets a nudge to add what they spent — at breakfast about yesterday, and at the end of the day about today. Nobody is asked about a day they have already added to.',
    tagNames: {
      wedding_in: 'Wedding',
      wedding_west: 'Wedding',
      birthday: 'Birthday',
      other: 'Event',
    },
    templateNames: {
      wedding_in: 'Wedding (Indian)',
      wedding_west: 'Wedding (Western)',
      birthday: 'Birthday party',
      other: 'Other',
    },
    subEventLabel: 'Sub-event',
    noSubEvent: 'None',
    depositLabel: 'Vendor deposit',
    depositOn: 'Yes',
    depositOff: 'No',
    balanceDueLabel: 'Balance due',
    balanceDueDateLabel: 'Due date',
    budgetTitle: 'Event budget',
    upcomingPaymentsTitle: 'Upcoming payments',
    dueWhenever: 'Due date not set',
    advancePaid: 'Advance paid',
    fullyPaid: 'Fully paid',
    balanceDueBy: 'by {date}',
    balanceDueValue: '{amount} · due {date}',
    overdueCount: { one: '{n} overdue', other: '{n} overdue' },
    vendorsTab: 'Vendors',
    vendorsAdvancesPaid: 'Advances paid',
    vendorsBalanceDue: 'Balance still due',
    paidOffCount: '{n} paid off',
    filterAll: 'All',
    filterDue: 'Due',
    filterOverdue: 'Overdue',
    paidOff: 'Paid off',
    allSubEvents: 'All sub-events',
    statusOverdue: 'Overdue',
    statusDue: 'Due',
    dueOn: 'Due {date}',
    overdueSince: 'Overdue since {date}',
    dueSoonOn: 'Due soon · {date}',
    paidBy: 'Paid by {name}',
    payBalance: 'Pay balance',
    payBalanceFor: 'Pay balance to {vendor}',
    vendorsEmptyTitle: 'No vendor advances yet',
    vendorsEmptyBody: 'Add vendors to track advances, payments and balances for this group.',
    vendorsFilteredEmpty: 'Nothing matches this filter.',
    planSubtitle: 'Plan and track your budget',
    planOverall: 'Overall',
    noBudgetSet: 'No budget set',
    statLeft: 'Left',
    statOver: 'Over',
    percentUsed: '{n}% of plan used',
    addEventBudget: 'Add event budget',
    vendorNameLabel: 'Vendor name',
    vendorNamePlaceholder: 'Who did you pay? e.g. Royal Caterers',
    vendorNamePrompt: 'Add who you paid so this shows under the right vendor.',
    saveWithoutName: 'Save without name',
    addVendor: 'Add vendor',
    searchVendors: 'Search vendors',
    filterBySubEvent: 'Filter by sub-event',
    unnamedVendor: 'Unnamed vendor',
    nothingDue: 'Nothing due right now',
    viewAll: 'View all',
  },
  eventSubEvents: {
    engagement: 'Engagement',
    mehendi: 'Mehendi',
    haldi: 'Haldi',
    sangeet: 'Sangeet',
    wedding: 'Wedding',
    reception: 'Reception',
    bachelor_party: 'Bachelor/ette party',
    rehearsal_dinner: 'Rehearsal dinner',
    ceremony: 'Ceremony',
    venue_decor: 'Venue & decor',
    catering: 'Catering & cake',
    entertainment: 'Entertainment',
    favors: 'Favors & gifts',
  },
  attachments: {
    title: 'Attachments',
    add: 'Add attachment',
    chooseVisibility: 'Who can see this?',
    everyone: 'Everyone in the group',
    payersOnly: 'Only people on this bill',
    remove: 'Remove attachment',
    removeConfirm: 'Remove this attachment?',
  },
  proof: {
    title: 'Payment proof',
    add: 'Add payment proof',
    youPaid: 'You paid {name}',
    awaiting: 'Waiting for {name} to confirm',
    view: 'View payment proof',
    remove: 'Remove proof',
    removeConfirm: 'Remove this payment proof?',
    replace: 'Replace payment proof',
    tile: 'Proof',
    youPaidLabel: 'You paid',
    waiting: 'Waiting for confirmation',
    paidOn: 'Paid on {date}',
    awaitingShort: 'Waiting for confirmation',
    remind: 'Remind',
    remindA11y: 'Remind {name} to confirm this payment',
    reminded: 'Reminded {ago}',
    agoMinutes: '{n}m ago',
    agoHours: '{n}h ago',
    agoDays: '{n}d ago',
    remindFailed: 'Could not send the reminder. Try again.',
    remindMessage:
      'Hi {name}, I paid you {amount} for {group} on {date}. Please confirm it in Waves.',
    addShort: 'Add proof',
    viewerTitle: 'Proof {n} of {total}',
    changeDate: 'Change the date paid',
  },
  comments: {
    title: 'Comments',
    emptyTitle: 'No comments yet',
    empty: 'Start the conversation.',
    placeholder: 'Add a comment…',
    post: 'Post comment',
    edit: 'Edit',
    editLabel: 'Edit your comment',
    delete: 'Delete',
    deleteConfirm: 'Delete this comment?',
    edited: 'edited',
    report: 'Report',
    resolve: 'Resolve',
    you: 'You',
    couldNotPost: "Couldn't post that — try again.",
    couldNotDelete: "Couldn't delete that — try again.",
    showEarlier: 'Show earlier comments',
    addComment: 'Add a comment',
    editorTitle: 'Write a comment',
    bold: 'Bold',
    italic: 'Italic',
    strike: 'Strikethrough',
    bulletList: 'Bullet list',
  },
  imageAudit: {
    title: 'Image history',
    receiptAdded: '{name} added the receipt',
    receiptRemoved: '{name} removed the receipt',
    attachmentAdded: '{name} added an attachment',
    attachmentRemoved: '{name} removed an attachment',
    partyOnly: 'Private',
    removeReceipt: 'Remove receipt',
    removeReceiptConfirm: 'Remove this receipt? The change is recorded.',
    couldNotRemove: "Couldn't remove that — try again.",
  },
  receipts: {
    title: 'Receipts',
    add: 'Add receipt',
    scan: 'Scan',
    choosePhoto: 'Choose photo',
    addHint: 'Tap to scan · Hold to choose a photo',
    privateTag: 'Private',
    remove: 'Remove',
    removeConfirm: 'Remove this receipt? The change is recorded.',
    couldNotAdd: "Couldn't add that — try again.",
    couldNotKeep: "Couldn't keep that photo on your phone — try again.",
    sending: 'Sending…',
    waitingToSend: 'Waiting to send',
    notSent: "Didn't send",
    notSentBody:
      "This receipt is saved on your phone and hasn't been sent yet. It will keep trying on its own, or you can try again now.",
    notSentBlockedBody:
      "This receipt was refused, so it hasn't been sent. It is still saved on your phone.",
    tryAgain: 'Try again',
    counter: '{index} of {total}',
    download: 'Save to device',
    saved: 'Saved to your device.',
    couldNotSave: "Couldn't save the image — try again.",
  },
  annotate: {
    title: 'Markup',
    pen: 'Pen',
    addText: 'Add text',
    undo: 'Undo',
    clear: 'Clear',
    textPlaceholder: 'Add a note',
    couldNotSave: "Couldn't save the markup — try again.",
  },
  adjust: {
    title: 'Adjust',
    rotateLeft: 'Rotate left',
    rotateRight: 'Rotate right',
    reset: 'Reset crop',
    couldNotSave: "Couldn't save the change — try again.",
  },
  budgets: 'Budgets',
  overallBudget: 'Overall',
  myBudget: 'My budget',
  budgetAmount: 'Amount',
  shareWithGroup: 'Share with group',
  budgetPrivate: 'Only me',
  saveBudget: 'Save',
  clearBudget: 'Clear',
  budgetLeft: 'left',
  nothingPlannedYet: 'Nothing planned yet',
  planEmptyBody: 'Add the days and what you mean to do. What it actually costs fills itself in.',
  whatIsPlanned: 'What are you doing?',
  addPlanHint: 'Opens a field to add a plan to this day',
  add: 'Add',
  cancel: 'Cancel',
  whichGroup: 'Which group is this for?',
  skip: 'Skip intro',
  next: 'Next',
  getStarted: 'Get started',
  language: 'Language',
  upgrade: 'Upgrade',
  upgradeTrial: { one: '{n} day of Pro left', other: '{n} days of Pro left' },
  common: {
    appName: 'Waves',
    groupCreated: 'Group created',
    groupCreatedNamed: '“{name}” created',
    expenseAdded: '{what} added',
    expenseUpdated: 'Expense updated',
    savedOffline: 'Saved — will sync when online',
    back: 'Back',
    keypadDelete: 'Delete',
    keypadPlus: 'Plus',
    keypadMinus: 'Minus',
    keypadMultiply: 'Times',
    keypadDivide: 'Divide by',
    keypadPoint: 'Decimal point',
    amountField: 'Amount',
    skip: 'Skip',
    loading: 'Loading…',
    undo: 'Undo',
    close: 'Close',
    cancel: 'Cancel',
    cancelled: 'Cancelled',
    remindingName: 'Reminding {name}…',
    reminderSent: 'Reminder sent to {name}',
    markedPaid: 'Marked {title} paid',
    save: 'Save',
    edit: 'Edit',
    remove: 'Remove',
    delete: 'Delete',
    share: 'Share',
    done: 'Done',
    about: 'About {title}',
    guest: 'Guest',
    name: 'Name',
    yourName: 'Your name',
    emailOrPhone: 'Email or phone number',
    notFound: 'Not found',
    goBack: 'Go back',
    ok: 'OK',
    tooFastMoment: 'That was a lot at once. Wait a moment and try again.',
    tooFastLater: 'That was a lot at once. Try again in a little while.',
  },
  firstRun: {
    stepOf: 'Step {n} of {total}',
    skip: 'Skip',
    nameTitle: 'What should friends call you?',
    nameHint: 'Shown on every bill you share.',
    namePlaceholder: 'Your name',
    addPhoto: 'Add a photo',
    continue: 'Continue',
    hi: 'Hi {name}',
    intentTitle: 'What brings you to Waves?',
    intentHint: 'Pick all that fit.',
    intents: {
      trip: 'A trip',
      flat: 'Flat or home',
      family: 'Family',
      own: 'Just my own money',
      work: 'Work or business',
    },
    suggested: { trip: 'Our trip', flat: 'Our flat', family: 'Family' },
    voiceTitle: 'Say it.\nWe\u2019ll write it.',
    voiceHint: 'Hold the button and read this:',
    sample: '\u201cDinner {amount} with Ravi and Asha\u201d',
    holdToSpeak: 'Hold to speak',
    listening: 'Listening\u2026',
    notHeard: 'Did not catch that. Hold and try again.',
    micOff: 'The microphone is off. You can type instead.',
    heardTitle: 'We heard',
    people: '{n} people',
    notSaved: 'Nothing was saved. This was just a try.',
    done: 'Done',
    typeInstead: 'I\u2019ll type',
    signedInWith: 'Signed in with {provider}',
    helloTitle: 'Hi {name}, what should friends call you?',
    yourName: 'Your name',
    clearName: 'Clear name',
    allWeNeed: 'That is all we need.',
    looksRight: 'Looks right, continue',
    changePhoto: 'Change photo',
    intentEyebrow: 'One question',
    demoGroup: 'Not sure yet? Try a demo group',
    pageOf: 'Page {n} of {total}',
    intentSub: {
      trip: 'Split as you go, settle up after',
      flat: 'Rent, bills and groceries',
      family: 'Everyone’s spending, one view',
      work: 'Claims, advances and team spend',
      own: 'Spending, budgets and dues',
    },
    story: {
      addEyebrow: 'Add by voice',
      addTitle: 'Say it.\nWaves writes it.',
      addBody: 'It hears the amount, the people and the split. You check it and tap Add.',
      voicePlan:
        'Basic voice is always free. AI voice: {free} commands a month on Free, {pro} on Pro.',
      addAlt:
        'Example: you say a dinner and who it is split with, and Waves writes the expense split equally.',
      youSaid: 'You said',
      said: '“Dinner {amount}, split with Asha and Ravi”',
      wavesWrote: 'Waves wrote this',
      dinner: 'Dinner',
      todayPaid: 'Today · Paid by you',
      splitWays: 'Split equally, {n} ways',
      you: 'You',
      scan: 'Scan',
      say: 'Say',
      type: 'Type',
      askEyebrow: 'Ask Waves',
      askTitle: 'Ask anything\nabout your money.',
      askBody: 'Who owes you, where it went, what is due. Answers come from what is on this phone.',
      askPlan:
        'Questions about your own entries are free. Advanced answers come with Pro, or use credits.',
      askAlt:
        'Example chat: you ask who owes you this month, and Waves answers from this phone with the people and amounts.',
      question: 'Who owes me this month?',
      fromPhone: 'From this phone',
      owedBy: 'owed to you by {n} people',
      chipSpend: 'This month’s spending',
      chipBiggest: 'Biggest expense',
      askField: 'Ask or tell Waves…',
      fewEyebrow: 'Trips and groups',
      fewTitle: 'Six debts in.\nThree payments out.',
      fewBody: 'Waves works out the fewest payments that settle everyone up.',
      fewAlt: 'Example: six debts between four friends become three payments.',
      trip: 'Lisbon trip',
      debts: '6 debts',
      payments: '3 payments',
      everyoneOwes: 'Everyone owes someone.',
      youPay: 'You pay {to}',
      pays: '{name} pays {to}',
      linkEyebrow: 'Inviting friends',
      linkTitle: 'Send one link.\nNo app needed.',
      linkBody:
        'Friends open it in a browser, see their share and pay with the app they already use.',
      linkAlt:
        'Example: you send one link in a chat, a friend opens it in a browser, sees their share and pays. Everyone ends up marked paid.',
      chatMsg: 'Friday dinner. Shares are here',
      friday: 'Friday dinner',
      sentTo: 'Sent to {n} friends',
      whatSees: 'What Tom sees in his browser',
      paidFor: '{name} paid {amount} for four',
      yourShare: 'Your share',
      payName: 'Pay {name}',
      allPaid: '3 of 3 paid',
      privEyebrow: 'Privacy',
      privTitle: 'Your data stays\nin your hands.',
      privBody: 'Only the groups you choose to share ever sync, and only with the people in them.',
      privAlt:
        'You stay in control: lock the app, export everything for free and delete your account whenever you want. Shared groups sync so everyone sees the same numbers.',
      control: 'You stay in control',
      rowLock: 'Locked with fingerprint or face',
      rowExport: 'Export everything, any time. Free.',
      rowDelete: 'Delete your account whenever you want',
      syncTitle: 'Shared groups sync',
      syncSub: 'So everyone sees the same numbers',
      invitedOnly: 'Only people you invite can see a group',
      flat4b: 'Flat 4B',
      spEyebrow: 'Spaces',
      spTitle: 'Each part of life\ngets its own space.',
      spBody: 'Personal, family, trips and work stay separate. Switch between them with one tap.',
      spBodyHome: 'Personal, family and trips stay separate. Switch between them with one tap.',
      spAltHome:
        'Example: three spaces side by side. Personal spending, a family bill due and a trip repayment.',
      spAlt:
        'Example: four spaces side by side. Personal spending, a family bill due, a trip repayment and business claims to approve.',
      personal: 'Personal',
      family: 'Family',
      business: 'Studio North',
      spentMonth: 'Spent this month',
      feesDue: 'School fees due Friday',
      claimsApprove: '3 claims to approve',
    },
  },
  onboarding: [
    {
      title: 'Split any expense',
      body: 'Track who paid and who owes — no account needed.',
    },
    {
      title: 'Invite with a link',
      body: 'Friends can join from a link, even without installing the app.',
    },
    {
      // "payment app", not "UPI app": this is the first screen somebody in Dubai
      // or São Paulo sees, and UPI means nothing there.
      title: 'Settle faster',
      body: "Send the exact amount to your payment app when it's time to pay.",
    },
  ],
  exportData: {
    exportFailed: 'Could not export your data. Please try again.',
    title: 'Export your data',
    everythingFree: 'Everything, always free',
    noPaywall: 'no paywall',
    explain:
      'JSON includes every version of every expense, who paid, who owed, settlements with their per-expense allocations, and the activity trail — enough to rebuild your ledger exactly. CSV is the spreadsheet view, including per-person settlement detail.',
    format: 'Format',
    json: 'JSON (lossless)',
    csv: 'CSV (spreadsheet)',
    pdf: 'PDF (printable)',
    whatToExport: 'What to export',
    allMyGroups: 'All my groups',
    preparing: 'Preparing…',
    action: 'Export',
    ready: 'Export ready',
    webNote: 'On web the file is written to the app cache; use a device to share it onward.',
    shareTitle: 'Your Waves export',
  },
  groupExport: {
    creditUsage: '⚡ Uses {cost} credits · you have {balance}',
    menu: 'Export',
    title: 'Export this group',
    intro:
      'Export balances, every expense and settlement as a PDF to read or an Excel workbook to crunch. Built on your device from what you already have, so it works offline.',
    subtitle: 'Get a complete statement of this group',
    formatLabel: 'Export format',
    pdf: 'PDF',
    excel: 'Excel',
    pdfHint: 'A clean, printable statement',
    excelHint: 'A detailed workbook for analysis',
    includeLabel: 'Include',
    includeBalances: 'Group balances',
    includeBalancesHint: 'Who owes whom',
    includeExpenses: 'All expenses',
    includeExpensesHint: 'With date, category and notes',
    includeSettlements: 'Settlements',
    includeSettlementsHint: 'Payments and settlements',
    generate: 'Generate',
    preparing: 'Preparing…',
    ready: 'Export ready',
    shareTitle: 'Group export',
    webNote: 'On web the file is written to the app cache; use a device to share it onward.',
    updateNeeded: 'Update the app to export to PDF.',
    exportFailed: 'Could not build the export. Please try again.',
    documentTitle: 'Group statement',
    generatedOn: 'Generated on',
    totalSpent: 'Total spent',
    membersLabel: 'Members',
    expensesLabel: 'Expenses',
    settlementsLabel: 'Settlements',
    balancesTitle: 'Balances',
    membersTitle: 'Members',
    noneYet: 'Nothing here yet',
    deletedTag: 'deleted',
    footer: 'Generated by Waves',
    colDate: 'Date',
    colDescription: 'Description',
    colCategory: 'Category',
    colPaidBy: 'Paid by',
    colAmount: 'Amount',
    colParticipants: 'Split between',
    colFrom: 'From',
    colTo: 'To',
    colMethod: 'Method',
    colStatus: 'Status',
    colMember: 'Member',
    colRole: 'Role',
    colBalance: 'Balance',
    colDirection: 'Standing',
    colCount: 'Count',
    colDisplay: 'Formatted',
    colCurrency: 'Currency',
    colDeleted: 'Deleted',
    colJoined: 'Joined',
    sheetSummary: 'Summary',
    sheetExpenses: 'Expenses',
    sheetSettlements: 'Settlements',
    sheetBalances: 'Balances',
    sheetMembers: 'Members',
    fieldGroup: 'Group',
    fieldType: 'Type',
    fieldCurrency: 'Currency',
    fieldGeneratedOn: 'Generated on',
    fieldMembers: 'Members',
    fieldExpenses: 'Expenses',
    fieldSettlements: 'Settlements',
    fieldTotalSpent: 'Total spent',
    owed: 'is owed',
    owes: 'owes',
    settled: 'settled up',
    roleAdmin: 'Admin',
    roleMember: 'Member',
    notJoined: 'Not joined yet',
    yes: 'Yes',
    no: 'No',
    types: {
      trip: 'Trip',
      home: 'Home',
      event: 'Event',
      friends: 'Friends',
      other: 'Group',
    },
    methods: {
      upi: 'UPI',
      cash: 'Cash',
      bank: 'Bank transfer',
      other: 'Other',
    },
  },
  shortcut: {
    add: 'Add an expense',
    scan: 'Scan a receipt',
    voice: 'Speak an expense',
  },
  otaUpdates: {
    row: 'App updates',
    intro: 'Small fixes can reach your phone without waiting for a store update.',
    running: 'Running',
    builtIn: 'Built-in',
    overTheAir: 'Over-the-air',
    channel: 'Channel',
    runtime: 'Runtime version',
    check: 'Check for updates',
    checking: 'Checking for updates…',
    downloading: 'Downloading the update…',
    upToDate: 'You have the latest version.',
    upToDateTitle: "You're up to date",
    latest: 'Latest version',
    current: 'Current version',
    ready: 'Update downloaded. Restart to use it.',
    restart: 'Restart now',
    failed: 'Could not check for updates. Try again later.',
    unavailable: 'Updates are not available in this build.',
    bannerTitle: 'Latest update ready',
    bannerBody: "Restart to use it. You'll come back right here.",
    bannerRestart: 'Restart',
    bannerRestartA11y: 'Restart Waves to use the latest update',
    bannerDismiss: 'Not now',
    build: 'Build',
    updatedOn: 'Updated',
    storeTitle: 'App version',
    storeAvailable: 'Version {version} is available',
    storeUpdate: 'Update',
    storeCurrent: 'Up to date',
    improvementsTitle: 'Latest improvements',
    improvementsHint: 'Small improvements that apply when you restart the app.',
    technical: 'Technical details',
    updateId: 'Update ID',
  },
  pendingChanges: {
    row: 'Pending changes',
    intro:
      'Changes saved on this phone that have not reached the server yet. Retry sends one again now; Discard removes it from this phone.',
    empty: 'Nothing is waiting. Every change has reached the server.',
    created: 'Made',
    attempts: 'Attempts',
    lastError: 'Last error',
    blockedBy: 'Waiting behind',
    stuck: 'Stuck: older than a day, not shown on screen',
    retry: 'Retry now',
    retryAll: 'Retry all',
    discard: 'Discard',
    discardTitle: 'Discard this change?',
    discardBody:
      'It is removed from this phone and never sent. What the server has will show instead.',
    copy: 'Copy report',
    copied: 'Report copied',
    headline: { one: '{n} change waiting to sync', other: '{n} changes waiting to sync' },
    allSynced: 'Everything is synced',
    notSynced: 'Sending soon',
    needsLook: 'Needs review',
    refusedNote: "This change can't be sent as it is. Try again, or discard it.",
    waiting: 'Waiting',
    status: 'Status',
    stuckShort: 'Older than a day, not shown on screen',
    copyHint: 'Copy details to share or troubleshoot',
  },
  dates: {
    title: 'Your dates',
    upcoming: 'Upcoming',
    addDate: 'Add a date',
    empty: "Add a birthday or anniversary and we'll remind you in time to plan.",
    inDays: { one: 'tomorrow', other: 'in {n} days' },
    today: 'today',
    yearsAtWork: { one: '{n} year at work', other: '{n} years at work' },
    kinds: {
      my_birthday: 'My birthday',
      anniversary: 'Anniversary',
      work_anniversary: 'Work anniversary',
      family_birthday: 'Family or friend',
      other: 'Other',
    },
    titles: {
      myBirthday: 'Your birthday',
      anniversary: 'Your anniversary',
      workAnniversary: 'Work anniversary',
      birthdayOf: "{name}'s birthday",
      other: '{name}',
    },
    actions: {
      giftCollection: 'Gift collection',
      setBudget: 'Set budget',
      updatePay: 'Update pay',
      planBudget: 'Plan a budget',
    },
    giftGroupName: "{name}'s birthday gift",
    festivals: {
      diwali: 'Diwali',
      holi: 'Holi',
      eid_al_fitr: 'Eid al-Fitr',
      eid_al_adha: 'Eid al-Adha',
      christmas: 'Christmas',
      pongal: 'Pongal',
      onam: 'Onam',
      raksha_bandhan: 'Raksha Bandhan',
      navratri: 'Navratri',
      thanksgiving: 'Thanksgiving',
      easter: 'Easter',
      lunar_new_year: 'Lunar New Year',
      hanukkah: 'Hanukkah',
      vesak: 'Vesak',
      mothers_day: "Mother's Day",
      fathers_day: "Father's Day",
      national_day: 'National Day',
      ramadan_start: 'Ramadan start',
    },
    editNew: 'Add a date',
    editExisting: 'Edit date',
    name: 'Name',
    namePlaceholder: 'Asha',
    day: 'Day',
    month: 'Month',
    sinceYear: 'Started in (optional)',
    privacyMine: 'Only you see this. We use it to remind you.',
    privacyFamily: 'These are your private notes. We never contact the people you add.',
    shareLabel: 'Show to people in my groups',
    shareComing: 'Coming soon',
    save: 'Save',
    remove: 'Delete this date',
    festivalsTitle: 'Festivals',
    festivalsHint:
      "Turn on the festivals you want reminders for. We'll notify you a few weeks in advance.",
    heroTitle: 'Never miss a special day',
    heroHint: "Add birthdays and anniversaries and we'll remind you in time.",
    notifTitle: 'A reminder from Waves',
    reminder: {
      from: 'From Waves',
      notThisTime: 'Not this time',
      birthday: {
        one: "{name}'s birthday is tomorrow.",
        other: "{name}'s birthday is in {n} days.",
      },
      anniversary: {
        one: 'Your anniversary is tomorrow.',
        other: 'Your anniversary is in {n} days.',
      },
      work: {
        one: 'Your work anniversary is tomorrow.',
        other: 'Your work anniversary is in {n} days.',
      },
      named: { one: '{name} is tomorrow.', other: '{name} is in {n} days.' },
      today: {
        birthday: "{name}'s birthday is today.",
        anniversary: 'Your anniversary is today.',
        work: 'Your work anniversary is today.',
        named: '{name} is today.',
      },
      ask: {
        birthday: 'Start a gift collection?',
        anniversary: 'Set aside a budget for dinner or a gift?',
        work: 'Time to update your pay?',
        named: 'Set aside a budget?',
      },
    },
  },
  recent: {
    title: 'Recent on your watch',
    intro: 'How many recent expenses your paired watch shows at a glance.',
    countLabel: 'Show',
    countOption: '{count} expenses',
    watchHint: 'This applies to the Apple Watch and Wear OS apps.',
  },
  theme: {
    title: 'Appearance',
    light: 'Light',
    dark: 'Dark',
    lightHint: 'The pale lavender canvas.',
    darkHint: 'Easier on the eyes at night.',
    currently: 'Currently {scheme}',
    followingPhone: 'Following your phone',
    footnote: 'Following your phone lets the app turn dark when your phone does.',
  },
  heroScene: {
    title: 'Background',
    auto: 'Automatic',
    autoHint: 'Changes with the time of day',
    footnote:
      'The scene behind Home and Personal. Your figures always sit on a solid surface, so they read the same in every scene.',
    names: {
      morning: 'Morning',
      afternoon: 'Afternoon',
      evening: 'Evening',
      sunset: 'Sunset',
      dusk: 'Dusk',
      night: 'Night',
      'late-morning': 'Late morning',
      rainy: 'Rainy',
      autumn: 'Autumn',
      spring: 'Spring',
    },
    hints: {
      morning: 'Fresh and calm start',
      afternoon: 'Bright and energetic',
      evening: 'Warm and relaxing',
      sunset: 'Vibrant and peaceful',
      dusk: 'Purple and quiet',
      night: 'Calm and focused',
      'late-morning': 'Bright and clear',
      rainy: 'Monsoon calm',
      autumn: 'Golden leaves',
      spring: 'Blossom season',
    },
  },
  twoStep: {
    row: 'Two-step login',
    rowHint: 'Codes for businesses that ask for them',
    title: 'Two-step login',
    bannerVerify: 'Verify two-step to keep working in {company}',
    bannerVerifyGeneric: 'Verify two-step to keep working',
    wrongCode: 'That code is not right.',
    locked: 'Too many tries. Please wait a while.',
    updateWaves: 'Please update Waves to continue.',
    tryLater: 'Could not do that. Try again in a moment.',
    checkFailed: 'Could not check this phone. Check your connection, then try again.',
    verified: 'Verified',
    verifyFirst: 'Verify two-step on this phone first.',
    newPhoneTitle: 'New phone',
    newPhoneBody: 'Enter the code from your other device, or ask your owner to approve this phone.',
    codeLabel: '6-digit code',
    continue: 'Continue',
    checkAgain: 'Check again',
    confirmPrompt: 'Confirm it is you',
    showCode: 'Show code',
    yourCode: 'Your code',
    newCodeIn: 'New code in {n}s',
    codeHint: 'Your business may ask for this code when you sign in on a new phone.',
    authenticatorTitle: 'Add an authenticator app',
    authenticatorOn: 'An authenticator app is set up.',
    authenticatorSteps:
      'Copy the key into your authenticator app, then type the 6-digit code it shows.',
    copyKey: 'Copy key',
    copied: 'Copied',
    openAuthenticator: 'Open in authenticator',
    noAuthenticatorApp: 'No authenticator app found. Copy the key instead.',
    confirm: 'Confirm',
    addAuthenticator: 'Add an authenticator app',
    replaceAuthenticator: 'Replace authenticator app',
    requireTitle: 'Require two-step login',
    requireHint: 'Everyone must verify on their phone before seeing business data.',
    requireConfirmTitle: 'Require two-step login?',
    requireConfirmBody: 'Everyone will need to verify two-step to open this business.',
    requireConfirmOld: 'They will need to update Waves: {names}.',
    requireOn: 'Turn on',
    requireOffTitle: 'Turn off two-step?',
    requireOffBody: 'Anyone with the business link will be able to open it without verifying.',
    requireOff: 'Turn off',
    peopleTitle: 'Two-step',
    approve: 'Approve',
    decline: 'Decline',
    approveTitle: "Approve {name}'s new phone?",
    declineTitle: "Decline {name}'s new phone?",
    approveBody:
      'They will be able to open the business on that phone. Their code moves to the new phone and the old phone stops working.',
    declineBody: 'That phone will not be let in.',
    resetTitle: 'Reset two-step for {name}?',
    resetBody:
      'Their codes and every verified session, including browsers, are removed in all businesses that require two-step. They set up the authenticator again and verify again.',
    reset: 'Reset two-step',
    newPhoneRow: 'New phone {platform}',
    memberOn: 'Two-step is on',
    moreFor: 'More actions for {name}',
  },
  sync: {
    refusal: {
      twoStep: 'Verify two-step on this phone, then this change will be saved.',
      companyGroup:
        "This is a business group, so this can't be added as a shared expense. Add it as a business entry instead.",
      adminOnly: 'Only the group admin can make this change.',
      notMember: "You're no longer in this group, so this change can't be saved.",
      archived: "This group was closed or deleted, so this change can't be saved.",
      notFound: "Something this change refers to was removed, so it can't be saved.",
      conflict: 'Someone else changed this at the same time. Review it and try again.',
      guestExpired: 'Your guest trial has ended. Sign up to keep saving.',
      memberLeft:
        'Someone in this split has left the group, so this change was not saved. Discard it, then make it again with the people who are still in.',
      companySlot:
        'An extra business needs its own subscription. Discard this one, then subscribe from Add business.',
      generic: "This change couldn't be saved. Review it, or discard it.",
    },
    title: 'Sync over',
    wifi: 'Wi‑Fi only',
    wifiHint: 'Sync only on Wi‑Fi. Never spends mobile data.',
    cellular: 'Mobile data only',
    cellularHint: 'Sync only on mobile data, never Wi‑Fi.',
    both: 'Wi‑Fi & mobile data',
    bothHint: 'Sync on whatever connection is up.',
    footnote: 'Changes are always saved on your phone. This only decides when they leave it.',
    selected: 'selected',
    waitingWifi: 'Saved — waiting for Wi‑Fi to sync.',
    waitingCellular: 'Saved — waiting for mobile data to sync.',
    discardTitle: 'Discard this change?',
    discardBody: 'It is only on this phone. Once discarded, it is gone.',
    stuckExplain:
      'Still saved on this phone — it just keeps failing to send. Try again, or let it go.',
    openDetail: 'Opens what needs your decision',
  },
  spacePrivacy: {
    lockOfferTitle: 'Lock Waves with your fingerprint?',
    lockOfferBody:
      'Your shared space holds money details. Lock Waves so only you can open it. You can change this anytime in Settings.',
    lockOfferYes: 'Turn on',
    lockOfferNo: 'Not now',
    onlyMeTitle: 'Only me',
    onlyMeHint: "Your partner won't see this",
    savedToPersonal: 'Saved to your Personal',
    aiConsentTitle: 'Send your spending summary to AI?',
    aiConsentBody:
      "To answer you, Waves sends a summary of your spending — totals by category and your repeating payments — to our AI provider. It isn't stored or used for training.",
    aiConsentStrip: 'Individual entries, notes and account numbers never leave Waves.',
    aiConsentAllow: 'Allow',
    aiConsentNotNow: 'Not now',
    aiDeclined: 'Okay. Waves did not send anything. You can allow it whenever you ask again.',
  },
  lock: {
    subtitle: 'Keep your information private and your account safe.',
    requireShort: 'App lock',
    requireHint: 'Use Face ID, fingerprint or device PIN to open the app.',
    askAgainShort: 'Ask again after you leave the app for this long.',
    reopenShort: 'Waves always asks after it has been fully closed.',
    footnoteShort: 'Your data is encrypted in transit and at rest on our servers.',
    title: 'Security',
    requireBiometrics: 'Require biometrics or a passcode',
    appLock: 'App lock',
    askTitle: 'Lock Waves for privacy?',
    askYes: 'Turn on App Lock',
    askFingerprint: 'Fingerprint',
    askFace: 'Face ID',
    unlockPrompt: 'Unlock Waves',
    unlockFallback: 'Use passcode',
    turnOnPrompt: 'Confirm to turn on app lock',
    turnOffPrompt: 'Confirm to turn off app lock',
    askFaceAndroid: 'Face unlock',
    askPasscode: 'Phone passcode',
    unsupported: 'No Face ID, fingerprint or screen lock is set up on this device.',
    allowScreenshots: 'Allow screenshots',
    allowScreenshotsHint: 'Off: screenshots and screen recordings of Waves come out blank.',
    askAgainAfter: 'Ask again after',
    graceImmediate: 'Straight away',
    graceSeconds: { one: 'After {n} second', other: 'After {n} seconds' },
    graceMinutes: { one: 'After a minute', other: 'After {n} minutes' },
    signOut: 'Sign out',
    signOutQuestion: 'Sign out?',
    signOutGuestWarning:
      'This is a guest account, so signing out leaves no way back into it. Add an email or phone number first if you want to keep it.',
    signOutReassure: 'You can sign back in whenever you like. Nothing is deleted.',
    staySignedIn: 'Stay signed in',
    learnMore: 'Learn more',
    learnTitle: 'How your data is protected',
    learnTransit:
      'Everything between the app and our servers travels over an encrypted (TLS) connection.',
    learnRest: 'Data stored on our servers is encrypted at rest by our hosting providers.',
    learnLimits:
      'This is not end-to-end encryption: synced data can be processed by our servers to run the app. App lock protects this phone only.',
    accountTitle: 'Account security',
    accountSub: 'Manage how you sign in and keep your account secure.',
    email: 'Email',
    phone: 'Phone number',
    verified: 'Verified',
    addContact: 'Add an email or phone number',
    devicesSub: 'Manage devices signed in to your account.',
    activeNow: 'Active now',
    seeAll: 'See all',
    dataTitle: 'Data & privacy',
    dataSub: 'Control your data and privacy settings.',
    backupOn: 'Last backed up {date}',
    backupNever: 'Not backed up yet',
    hideAmounts: 'Hide sensitive amounts',
    hideAmountsHint: 'Hides the figures on your Personal dashboard',
    deleteRow: 'Delete account',
    deleteHint: 'Permanently delete your account and data',
  },
  widgetIntro: {
    title: 'Add expenses without opening Waves',
    body: "Put the Speak widget on your home screen. Tap it, say 'Lunch 250', done.",
    addWidget: 'Add widget',
    notNow: 'Not now',
    dontShowAgain: "Don't show again",
    done: 'Done',
    stepsTitle: 'How to add it',
    stepsAndroid: [
      'Long-press an empty spot on your home screen',
      'Tap Widgets',
      'Find Waves',
      'Hold Speak and drop it on your home screen',
    ],
    stepsIos: [
      'Long-press an empty spot on your home screen',
      'Tap + in the top corner',
      'Search for Waves',
      'Pick Speak, then tap Add Widget',
    ],
    spoken: 'Lunch 250',
    rowTitle: 'Lunch',
    filmLabel:
      'A finger taps the Speak widget on a home screen, Waves listens to "Lunch 250", and the expense appears.',
    settingsRow: 'Home screen widget',
    settingsHint: 'Add expenses by voice without opening Waves',
  },
  permissionReminder: {
    notifications: {
      title: 'Notifications are off',
      body: 'Turn on notifications so you know when someone adds an expense or settles up',
      missing: "You'll miss settle-up requests and new expenses in your groups",
    },
    location: {
      title: 'Location is off',
      body: 'Turn location back on to keep tagging where you spend',
      missing: "New expenses won't show where you spent, so your places stay empty",
    },
    mic: {
      title: 'Microphone is off',
      body: 'Turn on the microphone to add expenses by speaking',
      missing: "You can't add expenses by voice until the microphone is on",
    },
    turnOn: 'Turn on',
    openSettings: 'Open settings',
  },
  lostPage: {
    title: "This page isn't available",
    body: 'The link may be old or the page may have moved.',
    action: 'Go home',
  },
  signInWall: {
    title: 'Add an account first',
    personalBody:
      'Your own ledger is kept under your account, and a guest account has no way back in — lose this phone and it is gone. Add an email or a phone number and it is yours to keep.',
    cta: 'Add an email or phone',
  },
  signOutSheet: {
    guestTitle: 'This account cannot be signed back into',
    signedInAs: 'Signed in as {email}',
    allSafeBody:
      "Every change on this device has reached your account. Signing out clears this phone's copy — sign back in and your ledger comes back.",
    atRiskBody:
      "Signing out clears this phone's copy. These have not reached your account yet, so they go with it:",
    otherUnsent: {
      one: '{n} change to your groups has not been sent',
      other: '{n} changes to your groups have not been sent',
    },
    personalUnsent: {
      one: '{n} personal record has not been sent',
      other: '{n} personal records have not been sent',
    },
    refused: {
      one: "{n} change hasn't synced",
      other: "{n} changes haven't synced",
    },
    refusedHint: 'Waiting longer will not send these. Save a copy to keep them.',
    sessionLost: 'You were signed out. Sign in again to keep syncing.',
    receiptsUnsent: {
      one: '{n} receipt photo is still only on this phone',
      other: '{n} receipt photos are still only on this phone',
    },
    draftsUnsent: {
      one: '{n} expense you were still typing',
      other: '{n} expenses you were still typing',
    },
    smsDraftsOnPhone: {
      one: '{n} bank-message draft is only on this phone',
      other: '{n} bank-message drafts are only on this phone',
    },
    backupKeyTitle: 'Your backup key is only on this device',
    backupKeyWarning:
      'Write it down before you go — without it nothing can open the backup on Drive again, not even you.',
    offlineHint: 'Nothing can be sent right now. Save a copy before you go.',
    syncNow: 'Sync now',
    syncing: 'Sending…',
    syncFailed: 'Could not send everything. Try again, or save a copy.',
    copyNow: 'Save a copy',
    copying: 'Preparing…',
    copyFailed: 'Could not make the file.',
    copyExcludesPhotos: 'A saved copy holds your records, not the photos themselves.',
    copySaved: 'Saved {file}',
    copyShareTitle: 'Your Waves data',
  },
  connectedApps: {
    title: 'Connected apps',
    row: 'Connected apps',
    rowHint: 'AI assistants that can reach your Waves',
    rowCount: { one: '{n} connected', other: '{n} connected' },
    rowNone: 'None connected',
    intro:
      'AI assistants you have allowed to use your Waves. Disconnect one and it loses access straight away.',
    connectedOn: 'Connected {when}',
    disconnect: 'Disconnect',
    confirmTitle: 'Disconnect {name}?',
    confirmBody: 'It loses access to your Waves straight away. You can connect it again later.',
    disconnected: '{name} disconnected.',
    couldNotDisconnect: 'Could not disconnect. Please try again.',
    emptyTitle: 'No connected apps',
    emptyBody: 'AI assistants you connect to Waves will show up here.',
    emptyLink: 'How to connect an assistant',
    scopeProfile: 'Your name and photo',
    scopeEmail: 'Your email address',
    scopePhone: 'Your phone number',
    scopeOther: 'Your Waves data',
    unnamed: 'Unnamed app',
  },
  devices: {
    couldNotSignOut: 'Could not sign out the other devices. Please try again.',
    signedOutElsewhere:
      'You were signed out because you logged out this device from another device.',
    title: 'Devices',
    subtitle: 'Manage devices signed in to your account',
    infoFree: 'Free plan allows {n} active devices at a time.',
    infoPaid: 'Your plan allows {n} active devices at a time.',
    infoBody: "A device you haven't used in a while stops counting automatically.",
    learnMore: 'Learn more',
    learnTitle: 'How device limits work',
    learnBody:
      'The free plan allows {free} active devices at a time and Pro allows {pro}. A device you have not used in {days} days stops counting on its own, and signing a device out frees its place straight away.',
    activeTitle: 'Active devices ({active}/{limit})',
    otherTitle: 'Other devices',
    sortBy: 'Sort by',
    sortLast: 'Last active',
    sortName: 'Name',
    addDevice: 'Add device',
    addTitle: 'Add another device',
    addBody:
      'Install Waves on the other device and sign in with the same email. It shows up here once it is signed in.',
    signOutAllTitle: 'Sign out of all other devices?',
    thisDevice: 'This device',
    signedOut: 'Signed out',
    lastActive: 'Last active {when}',
    signOutOthers: 'Log out all other devices',
    eraseOthers: 'Sign out and erase other devices',
    eraseOthersHint:
      'For a lost phone: also wipes the other devices. Changes on them that have not synced yet will be lost for good.',
    signOutOthersHint: 'Signs out every device except this one. They ask for a login next time.',
    signedOutOthers: {
      one: 'Signed out {n} other device.',
      other: 'Signed out {n} other devices.',
    },
    onlyThisDevice: 'This is the only device signed in.',
    historyNote: 'Showing the last three months.',
    row: 'Devices',
    rowHint: 'See where you are signed in',
    gateTitle: 'Signed in on too many devices',
    gateCount: '{active} devices · {limit} allowed',
    gateDevices: '{active} devices',
    gateAllowed: '{limit} allowed',
    gateDetail: "You're signed in on {active} devices, but your free plan allows {limit}.",
    gateBody:
      'The free plan covers {limit} devices at a time, and this account is over that. Log out the others to keep using Waves on this one.',
    gateAction: 'Log out other devices',
    gateDismiss: 'Not now',
  },
  yourData: {
    title: 'Your data',
    rowHint: 'Import or export your data',
    exportSection: 'Export',
    importSection: 'Import',
    exportHint: 'Save as JSON, CSV or PDF',
    importHint: 'Bring in a Splitwise CSV or Waves JSON file',
  },
  account: {
    facePaying: 'Paying',
    faceSettings: 'Settings',
    appSettings: 'App settings',
    faceMore: 'More',
    nothingSettledYet: 'Nothing settled yet',
    saved: 'Saved',
    displayName: 'Display name',
    displayNameHint: 'Everyone you share a group with sees this.',
    detailsTitle: 'Your details',
    addressHint: 'Never posted to. Kept for your own records.',
    regionTitle: 'Region',
    currencyLabel: 'Currency',
    currencyFromCountry: 'Set from your country',
    currencyChosen: 'Chosen by you',
    countryRequired: 'Pick your country to set your currency and payment options.',
    addressTitle: 'Address',
    addressOptional: 'Optional',
    addressPlaceholder: 'Street, city, postal code',
    you: 'You',
    guestAccount: 'Guest account',
    guestAccountBody:
      'Everything you have entered is already saved and yours. Add an email or phone number whenever you want to reach it from another phone — it keeps this account rather than starting a new one.',
    addYourDetails: 'Add your details',
    updatePhoto: 'Update photo',
    updatePhotoBody: 'Choose how you want to add your photo.',
    chooseNewPhoto: 'Choose a new one',
    takeNewPhoto: 'Take a photo',
    chooseFromLibrary: 'Choose from gallery',
    removePhoto: 'Remove photo',
    howPeoplePayYou: 'How people pay you',
    yourRailDetails: 'Your {rail} details',
    handleWrong: 'That does not look like {hint}.',
    railLinkNote: 'People settling with you get a one-tap payment. Waves never handles the money.',
    railManualNote:
      'People settling with you see this to pay you from their own bank app. Waves never handles the money.',
    nothingToAdd: 'Nothing to add — people will record what they paid you by hand.',
    sectionAccount: 'Account',
    sectionHelp: 'Help',
    sectionPreferences: 'Preferences',
    sectionSecurity: 'Security',
    sectionData: 'Privacy & security',
    sectionBackup: 'Data & backup',
    contactUs: 'Contact us',
    suggestFeature: 'Suggest a feature',
    proHint: 'Pro plan',
    aiKeysRow: 'Your AI keys',
    aiKeysHint: 'Bring your own OpenAI, Claude or Kimi key',
    planRow: 'Plan',
    upgradeHint: 'Free plan',
    yourAccount: 'Your account',
    yourAccountHint: 'Email, phone, or a linked account',
    finishTitle: 'Finish your profile · {done} of {total}',
    finishName: 'Add your name',
    finishNameHint: 'So friends know it’s you',
    finishPhoto: 'Add a photo',
    finishPhotoHint: 'Friends spot you faster in groups',
    finishContact: 'Add an email or phone',
    finishContactHint: 'Keeps your account safe if you change phones',
    finishCountry: 'Set your country',
    finishCountryHint: 'Picks your currency and payment apps',
    finishPayment: 'Add how you get paid',
    finishPaymentHint: 'UPI or PayPal, so friends can pay you back in one tap',
    notifications: 'Notifications',
    notificationsHint: 'Only what involves me',
    importSplitwise: 'Import your data',
    themeRow: 'Appearance',
    purposesRow: 'What you use Waves for',
    purposesFootnote:
      'Business tools show up when you pick work, or when you belong to a business. Nothing you have saved is ever removed.',
    dollarRow: 'Dollar ($) means',
    dollarAsk: 'Ask each time',
    dollarFootnote:
      'Applies when you type or say $, dollars or bucks. Naming one (A$, US dollars, AUD) always wins.',
    languageFollowingPhone: 'Following your phone — {language}',
    languageRestartHint: '{language} · reopen Waves to mirror it',
    languageRestartHintBack: '{language} · reopen Waves to turn the layout back',
    restartTitle: 'Close and open Waves again',
    restartNow: 'Restart Waves',
    restartNowMirror: 'Restart Waves now to mirror the layout?',
    restartNowUnmirror: 'Restart Waves now to turn the layout back?',
    restartBannerMirror:
      'The words have changed already. Mirroring the layout — the arrows, the sides everything sits on — is something the phone decides when the app starts, so it takes effect next time you open it.',
    restartBannerUnmirror:
      'The words have changed already. Turning the mirrored layout back the other way is something the phone decides when the app starts, so it takes effect next time you open it.',
    languageFooterNote:
      "Your phone's language is the default, and choosing one here only changes Waves. Amounts and dates still follow where you are — reading the app in Hindi in Dubai does not move you to India.",
    lockNoBiometrics: 'No Face ID, fingerprint or screen lock is set up on this device.',
    lockOn: 'App lock on · asks {when}',
    lockOff: 'App lock off · anyone holding your phone can open Waves',
    signOutGuestHint: 'This guest account lives on this device only',
    signOutHint: 'Nothing is deleted; sign back in whenever',
  },
  aiKeys: {
    title: 'Bring your own key',
    intro:
      'Add a model key now, ready for the AI features on the way — reading a receipt, turning what you say into an expense with the people and the split — so they run on your account, not ours.',
    onDevice: 'Encrypted on this phone. Never sent to Waves — only to the provider you pick.',
    keyLabel: 'API key',
    getKey: 'Get a key',
    test: 'Test',
    testing: 'Testing…',
    valid: 'Key works',
    invalid: 'That key was rejected',
    unreachable: "Couldn't reach {provider} — try again",
    saved: 'Saved',
    storeError: 'Something went wrong on this phone. Try again.',
    configured: 'In use',
    pausedBadge: 'Paused',
    chooseProvider: 'Provider',
    oneKey: 'One key at a time — saving a new one replaces the last.',
    replaceNote: 'Saving replaces your {provider} key.',
    removeConfirmTitle: 'Remove this key?',
    removeConfirmBody: 'It is deleted from this phone. You can paste it again any time.',
    accessPaid: 'Paid plan — the AI features will be covered.',
    accessByok: 'Key set — the AI features will use your account.',
    accessPaused: 'Key off — turn it on to use the AI features.',
    accessOverlimit: 'Token limit reached — raise it to keep using the AI features.',
    accessLocked: 'Add a key, or upgrade, for the AI features.',
    footnote: 'Nothing here leaves your phone except a request to the provider you picked.',
    useKey: 'Use this key',
    modelLabel: 'Model',
    limitLabel: 'Token limit',
    noLimit: 'No limit',
    usedTokens: '{used} tokens used',
    usedOfLimit: '{used} / {limit} tokens used',
    resetUsage: 'Reset',
  },
  assistant: {
    introBody:
      "I'll ask one or two quick things so the expense is complete. Skip anything; “Don't ask this again” mutes it for good.",
    introAction: 'Got it',
    teaserLine: 'Pro would ask: {question}',
    teaserPlace: 'Where was this?',
    teaserReceipt: 'Got a receipt?',
    teaserPayment: 'How did you pay?',
    teaserCta: 'See Pro',
    teaserDismiss: 'Dismiss',
    composerPlaceholder: 'Ask or add… e.g. 800 lunch with Anu',
    composerLabel: 'Type a command or a question',
    composerSend: 'Send',
    composerTypeInstead: 'Type instead',
    composerUseMic: 'Use the mic',
    proSheetTitle: 'Corrections by chat are Pro',
    proSheetBody:
      'Change an amount, date or place by typing it, and undo with one word. It comes with Pro.',
    proSheetCta: 'See Pro',
    proSheetLater: 'Not now',
    planRowTitle: 'Assistant follow-ups',
    planRowPill: 'AI',
    personalScope: 'Adding to Personal',
    openPersonalAssistant: 'Ask the assistant',
    completeRow: 'Complete this expense',
    completeRowHint: 'Add the place, how you paid or a receipt',
    completeSheetTitle: 'Complete this expense',
    completePaid: 'How you paid',
    completePlace: 'Place',
    completeAdd: 'Add',
    tryWhoOwes: '“Who owes me?”',
  },
  companyActivity: {
    title: 'Business activity',
    you: 'You',
    youObj: 'you',
    all: 'All',
    money: 'Money',
    attendance: 'Attendance',
    tasks: 'Tasks',
    people: 'People',
    vendors: 'Vendors & bills',
    today: 'Today',
    yesterday: 'Yesterday',
    showOlder: 'Show older',
    subtitle: 'Payments, bills, advances and more',
    searchActivity: 'Search activity',
    filter: 'Filter',
    empty: 'Nothing has happened yet',
    statusPresent: 'present',
    statusHalf: 'half day',
    statusAbsent: 'absent',
    expense: '{actor} added an expense',
    expenseFor: '{actor} added an expense for {name}',
    allowance: '{actor} added daily allowance',
    allowanceFor: '{actor} added daily allowance for {name}',
    advance: '{actor} gave {name} an advance',
    wages: '{actor} paid wages to {name}',
    reimbursed: '{actor} reimbursed {name}',
    cashReturned: '{actor} recorded cash returned by {name}',
    companyPaid: '{actor} recorded a business payment',
    approved: '{actor} approved the claim of {name}',
    rejected: '{actor} rejected the claim of {name}',
    attendanceOne: '{actor} marked {name} {status}',
    attendanceMany: '{actor} marked {count} people {status}',
    taskAssigned: "Task '{title}' assigned to {name}",
    taskDone: "Task '{title}' done by {name}",
    taskBlocked: "Task '{title}' blocked for {name}",
    joined: '{name} joined',
    joinedManager: '{name} joined as a manager',
    added: '{name} was added',
    markedNotEmployed: '{actor} marked {name} not employed',
    left: '{name} left',
    vendorBill: '{actor} added a bill from {vendor}',
    vendorBillPending: '{actor} added a bill from {vendor}, waiting for confirmation',
    vendorBillRejected: 'Bill from {vendor} was rejected',
    vendorPayment: '{actor} recorded a payment to {vendor}',
    vendorAdvance: '{actor} gave {vendor} an advance',
    vendorReceived: '{vendor} confirmed the payment',
    estimateCreated: '{actor} created estimate {number} for {customer}',
    billCreated: '{actor} created bill {number} for {customer}',
    billPaid: 'Bill {number} for {customer} was paid',
    heads: {
      expense: 'Expense added',
      expenseFor: 'Expense added',
      allowance: 'Daily allowance added',
      allowanceFor: 'Daily allowance added',
      advance: 'Advance given',
      wages: 'Wages paid',
      reimbursed: 'Reimbursed',
      cashReturned: 'Cash returned',
      companyPaid: 'Business payment',
      approved: 'Claim approved',
      rejected: 'Claim rejected',
      attendanceOne: 'Attendance updated',
      attendanceMany: 'Attendance updated',
      taskAssigned: 'Task assigned',
      taskDone: 'Task done',
      taskBlocked: 'Task blocked',
      joined: 'Joined',
      joinedManager: 'Manager joined',
      added: 'Person added',
      markedNotEmployed: 'Marked not employed',
      left: 'Left',
      vendorBill: 'Vendor bill',
      vendorBillPending: 'Vendor bill pending',
      vendorBillRejected: 'Vendor bill rejected',
      vendorPayment: 'Vendor payment',
      vendorAdvance: 'Vendor advance',
      vendorReceived: 'Payment confirmed',
      estimateCreated: 'Estimate created · {number}',
      billCreated: 'Bill created · {number}',
      billPaid: 'Bill paid · {number}',
    },
    dayCount: { one: '{n} activity', other: '{n} activities' },
  },
  companyDocs: {
    title: 'Estimates & Bills',
    estimate: 'Estimate',
    bill: 'Bill',
    all: 'All',
    estimates: 'Estimates',
    bills: 'Bills',
    unpaid: 'Unpaid',
    syncing: 'Syncing',
    draft: 'Draft',
    sent: 'Sent',
    accepted: 'Accepted',
    declined: 'Declined',
    part_paid: 'Part paid',
    paid: 'Paid',
    newEstimate: 'New estimate',
    newBill: 'New bill',
    customer: 'Customer name',
    phone: 'Phone (optional)',
    date: 'Date',
    description: 'Description',
    qty: 'Qty',
    rate: 'Rate',
    amount: 'Amount',
    addItem: 'Add item',
    removeItem: 'Remove item',
    discount: 'Discount (optional)',
    notes: 'Notes (optional)',
    subtotal: 'Subtotal',
    total: 'Total',
    payments: 'Payments received',
    amountLeft: 'Balance due',
    dueDate: 'Due date (optional)',
    noDueDate: 'No due date',
    overdue: 'Overdue',
    dueOn: 'Due {date}',
    remind: 'Remind on WhatsApp',
    markReceived: 'Mark received',
    upiTitle: 'Pay by UPI',
    upiScan: 'Scan to pay {amount}',
    upiCopy: 'Copy UPI ID',
    upiShare: 'Share',
    upiAdd: 'Add your UPI ID to show a payment QR',
    billTo: 'Bill to',
    estimateFor: 'Estimate for',
    recordPayment: 'Record payment',
    sharePdf: 'Share PDF',
    convert: 'Convert to bill',
    edit: 'Edit',
    delete: 'Delete',
    save: 'Save',
    empty: 'No documents yet',
    notFound: 'Document not found',
    linkedBill: 'View bill',
    linkedEstimate: 'View estimate',
    footer: 'This is not a tax invoice.',
    nameError: 'Enter a customer name (up to 120 characters).',
    itemsError: 'Add 1–50 items.',
    itemError: 'Enter a description, positive quantity and valid rate.',
    tax: 'Tax',
    addTax: 'Add tax',
    taxName: 'Tax name',
    taxRate: 'Tax rate, percent',
    removeTax: 'Remove tax',
    taxNumber: 'GSTIN',
    taxError: 'Enter a tax name and a rate from 0.01 to 100.',
    discountError: 'Discount must be less than the subtotal.',
    totalError: 'Enter a positive total within the allowed limit.',
    below_paidError: 'Total cannot be less than payments received.',
    amountError: 'Enter a positive payment amount.',
    overError: 'Amount exceeds the balance due.',
    paymentNotRecorded:
      'The bill was saved, but the payment was not recorded. Record it from here.',
    failed: 'Could not save. Please try again.',
    deleteTitle: 'Delete document?',
    deleteBody: 'This document will be removed.',
    unpaidTotal: '{amount} unpaid',
    searchLabel: 'Search',
    searchPlaceholder: 'Search by number, name or title',
    addLabel: 'New',
    docsCount: '{n} documents',
    billsCount: '{n} bills',
    noDocsTitle: 'No estimates or bills yet',
    noDocsBody: 'Create estimates, add bills, and track payments in one place.',
    createBill: 'Create Bill',
    createEstimate: 'Create Estimate',
    noMatch: 'Nothing matches',
    billSubtitle: 'Make an itemised bill and share',
    estimateSubtitle: 'Make an itemised estimate and share',
    selectCustomer: 'Select or add customer',
    pickClient: 'Pick a client',
    billDate: 'Bill date',
    currency: 'Currency',
    itemsCount: 'Items ({n})',
    rateEach: '{rate} each',
    notesOptional: 'Notes (optional)',
    paymentStatus: 'Payment status',
    saveShare: 'Save & share',
    createdBy: 'Created by',
    acceptedBy: 'Accepted by',
    declinedBy: 'Declined by',
    activity: 'Activity',
    nextAction: 'Next action',
    add: 'Add',
    duplicate: 'Duplicate',
    print: 'Print',
    markSent: 'Mark as sent',
    paymentEvt: 'Payment received',
    viewAll: 'View all',
    showLess: 'Show less',
    editEstimate: 'Edit estimate',
    editBill: 'Edit bill',
    saveChanges: 'Save changes',
    preview: 'Preview',
    estimateNo: 'Estimate no.',
    billNo: 'Bill no.',
    status: 'Status',
    detailsTitle: '{type} details',
  },
  company: {
    attendanceTitle: 'Attendance',
    attendanceMine: 'My attendance',
    attendanceEmpty: 'Add employees to get started.',
    attendancePresent: 'Present',
    attendanceHalf: 'Half',
    attendanceAbsent: 'Absent',
    attendanceMarkAll: 'Mark all present',
    approveAllShown: 'Approve all shown',
    approveAllTitle: 'Approve {n} requests, {amount}?',
    approveAllSkipped: '{n} need a closer look and are left out.',
    approvedMany: '{n} approved',
    reviewedMany: '{n} reviewed',
    sentToReview: 'Sent',
    rejectedOne: 'Rejected · {name}',
    swipeApprove: 'Approve',
    swipeReject: 'Reject',
    attendancePresentCount: '{n} present',
    earnedWeekDays: 'This week: {days} days, about {amount}',
    earnedWeekHours: 'This week: {hours} hours, about {amount}',
    shareSlip: 'Share slip',
    payslipTitle: 'Payslip',
    payslipEmployee: 'Employee',
    payslipPeriod: 'Period',
    payslipPaidOn: 'Paid on',
    payslipDays: 'Days worked',
    payslipWages: 'Wages',
    payslipAllowances: 'Allowances',
    payslipGross: 'Gross',
    payslipAdvanceCut: 'Advance recovered',
    payslipDeductions: 'Deductions',
    payslipNet: 'Net pay',
    payslipPaidNow: 'Paid now',
    payslipStillDue: 'Still due',
    payslipFooter: 'A record of wages paid, made with Waves.',
    attendanceTotal: 'Total',
    attendanceDaily: 'Daily',
    attendanceWeekly: 'Weekly',
    attendanceMonthly: 'Monthly',
    attendanceSearch: 'Search employees...',
    attendanceDepartment: 'Department',
    workToday: 'Today',
    attendanceNote: 'Add note',
    attendanceNotePlaceholder: 'Add a note (optional)',
    attendanceHalfDay: 'Half day',
    attendanceMark: 'Mark',
    attendanceClear: 'Clear',
    attendanceVsYesterday: '{delta} vs yesterday',
    attendanceFilters: 'Filters',
    attendanceStatus: 'Status',
    attendanceNotMarked: 'Not marked',
    attendancePickDate: 'Pick a date',
    attendanceMore: 'More options',
    attendanceDailyView: 'Daily view',
    attendanceWeeklyView: 'Weekly view',
    attendanceMonthlyView: 'Monthly view',
    attendanceSetStatus: 'Mark attendance',
    attendanceMarkAllAbsent: 'Mark all absent',
    attendanceOnLeave: 'On leave',
    attendanceLeaveApplied: 'Leave applied',
    attendanceLeave: 'Leave',
    attendanceSaving: 'Saving',
    attendanceMember: 'Member',
    attendanceMarkHoliday: 'Mark as holiday',
    attendanceHolidayEdit: 'Holiday: {name}',
    attendancePrevious: 'Previous',
    attendanceNext: 'Next',
    attendanceSaved: 'Saved',
    attendanceOverwriteTitle: 'Replace existing marks?',
    attendanceOverwriteBody: '{n} people already have a different mark for this day. Replace them?',
    attendanceNoMatch: 'No one matches',
    attendanceNoMatchBody: 'Your search or filters hide everyone. Clear them to see the team.',
    attendanceClearFilters: 'Clear filters',
    attendanceMarkShownBody:
      'This marks only the {n} people shown. Anyone hidden by your search or filters is left out.',
    attendanceTasks: { one: '{n} task', other: '{n} tasks' },
    attendanceSubtitle: { one: '{company} · {n} employee', other: '{company} · {n} employees' },
    attendanceSummary: { one: '{n} day present', other: '{n} days present' },
    attendancePreviousMonth: 'Previous month',
    attendanceNextMonth: 'Next month',
    tabDetails: 'Details',
    editEmployee: 'Edit employee',
    changeEmploymentType: 'Change employment type',
    deleteEmployee: 'Delete employee',
    deleteEmployeeTitle: 'Delete {name}?',
    deleteEmployeeBody:
      'They are removed from your team. Nothing is lost: they have no entries or attendance.',
    deleteHasHistory: 'Has history — mark as not employed instead',
    statusActive: 'Active',
    attendanceMonthTitle: 'Attendance ({month})',
    daysPresent: 'days present',
    daysPresentIn: 'Days present in {month}: {n}',
    viewReport: 'View report',
    viewFullAttendance: 'View full attendance',
    birthdayJoining: 'Birthday & Joining',
    addBirthdayJoining: 'Add birthday and joining date',
    joiningDate: 'Joining date',
    detailPhone: 'Phone',
    detailEmail: 'Email',
    detailMileage: 'Mileage rate',
    workTitle: 'Daily work',
    departments: 'Departments',
    department: 'Department',
    departmentNone: 'None',
    departmentAdd: 'Add department',
    departmentRename: 'Rename department',
    departmentRemove: 'Remove department',
    departmentActions: 'Department actions',
    departmentNameError: 'Enter a different department name.',
    departmentsNone: 'No departments yet',
    departmentOwner: 'Owner',
    departmentEmpty: 'No one in this department yet',
    departmentRemoveBody: {
      one: 'The 1 person in {name} will have no department.',
      other: 'The {n} people in {name} will have no department.',
    },
    workSubtitle: "Stay on top of your team's tasks and get things done.",
    workSearch: 'Search tasks, employees...',
    workTotal: 'Total tasks',
    workAllTasks: 'All tasks',
    workDueToday: 'Due today',
    workCompleted: 'Completed',
    workInProgress: 'In progress',
    workPending: 'Pending',
    workAll: 'All',
    workMineTasks: 'My tasks',
    workTeam: 'Team',
    workFilter: 'Filter',
    workTime: 'Time (HH:MM)',
    workNoTime: 'No time',
    workMine: 'My work today',
    workEmpty: 'No tasks for this day.',
    workByDate: 'By date',
    workByPerson: 'By person',
    workByStatus: 'By status',
    workOverdue: 'Overdue',
    workPriority: 'Priority',
    workPrioNormal: 'Normal',
    workPrioUrgent: 'Urgent',
    workPrioVeryUrgent: 'Very urgent',
    workLateOn: 'Late · {date}',
    workOpenN: '{n} open',
    workDoneN: 'Done · {n}',
    workSiteFilter: 'Site filter',
    workNoTasks: 'No tasks yet',
    workNoTasksHint: 'Add a task to assign work, set a due date and keep track easily.',
    workNoMatch: 'No tasks match "{q}"',
    workNoneForYou: 'No tasks for you',
    workShowTeam: 'Show team tasks',
    workBlockedInTeam: '{n} blocked in the team',
    workExport: 'Export report',
    workExportRange: 'Time period',
    workThisWeek: 'This week',
    workThisMonth: 'This month',
    workCustom: 'Custom',
    workFrom: 'From',
    workTo: 'To',
    workReportType: 'Report type',
    workRepList: 'Task list',
    workRepPerson: 'Per person',
    workRepSite: 'Per site',
    workRepOverdue: 'Overdue & completion',
    workExportSub: 'Get a report of your tasks in PDF or Excel.',
    exportStatementSub: 'Get a complete statement of this business',
    exportPayments: 'Payments',
    exportTasks: 'Tasks',
    workFileFormat: 'File format',
    workGenerate: 'Generate report',
    workRepListSub: 'All tasks with status',
    workRepPersonSub: 'Tasks by assignee',
    workRepSiteSub: 'Tasks by site/location',
    workRepOverdueSub: 'Overdue, completed & pending',
    workColNumber: '#',
    workColTitle: 'Task',
    workColDate: 'Date',
    workColStatus: 'Status',
    workColOpen: 'Open',
    workColTotal: 'Total',
    workCompletion: 'Completion rate',
    workDaysLate: 'Days late',
    workProBadge: 'Pro',
    workAdd: 'Add task',
    workEdit: 'Edit task',
    workTitleField: 'Task title',
    workPerson: 'Person',
    workSite: 'Site',
    workNoSite: 'No site',
    workTodo: 'To do',
    workDoing: 'In progress',
    workDone: 'Done',
    workHeaderSub: 'Site work, visits and follow-ups',
    workTasksN: '{n} tasks',
    workBlocked: 'Blocked',
    workReason: 'Why is it blocked?',
    workNote: 'Note',
    workDue: 'Due date & time',
    workNotesOptional: 'Notes (optional)',
    workDueDate: 'Due date',
    workDueTime: 'Due time',
    workRepeat: 'Repeat tomorrow',
    workRemove: 'Remove',
    workStatus: 'Status',
    workUpdateStatus: 'Update status',
    workAddNote: 'Add a note (optional)',
    workPreviousDay: 'Previous day',
    workNextDay: 'Next day',
    workSeeAll: 'See all',
    workSaveError: 'Could not save. Try again.',
    taskDescription: 'Task description',
    taskDescriptionHint: 'What do you want to do?',
    taskAssignTo: 'Assign to',
    taskResponsible: 'Responsible',
    taskHelpers: 'Also working on it (optional)',
    taskHelpersNone: 'Nobody',
    taskHelpersMax: 'Up to 5 people',
    taskAssignTitle: 'Assign to people',
    taskAssignN: 'Assign ({n})',
    workAlsoOn: 'Also on it: {names}',
    taskPeople: { one: '{n} person', other: '{n} people' },
    taskDeadline: 'Deadline (optional)',
    taskPhotoLabel: 'Attach photo (optional)',
    taskAddPhoto: 'Add Photo',
    taskVoiceTitle: 'Or just say it…',
    taskVoiceBody: 'Tap the mic to add your task by voice',
    taskSave: 'Save Task',
    taskNeedTitle: 'Write what needs to be done.',
    taskNeedPeople: 'Choose at least one person.',
    taskBadDay: 'Pick a deadline from today to a week ahead.',
    taskPhotoFailed: 'Tasks saved, but a photo did not upload. Tap Save Task to try it again.',

    tab: 'Business',
    listTitle: 'Your businesses',
    listSubtitle: 'Manage and switch between your businesses',
    currentCompany: 'Current business',
    myStatement: 'My statement',
    summary: 'Business summary',
    employees: 'Employees',
    invite: 'Invite employees',
    addEntry: 'Add entry',
    periodMonth: 'This month',
    periodLast: 'Last month',
    periodAll: 'All time',
    balance: 'Balance',
    companyOwesYou: 'Business owes you',
    youOweCompany: 'You owe the business',
    settled: 'All settled',
    companyOwesName: 'Business owes {name}',
    nameOwesCompany: '{name} owes the business',
    companyOwesAll: 'Business owes employees',
    employeesOweAll: 'Employees owe the business {amount}',
    owedTo: 'Business owes',
    owedBy: 'Owes business',
    addEmployee: 'Add employee',
    addEmployeeBody: 'Add people to your business. They can join now or later.',
    employeeId: 'Employee ID',
    employeeIdOptional: 'Employee ID (optional)',
    addEmployeeId: 'Add employee ID',
    employeeIdTaken: 'That employee ID is already used by someone else.',
    fromPastCompany: 'From another business',
    fromPastCompanyBody: 'Reuse people you manage elsewhere',
    pastSearch: 'Search by name or business',
    pastEmpty: 'No one to add from your other businesses.',
    pastAddSelected: 'Add {n} selected',
    pastFrom: 'From {companies}',
    pastLoadFailed: "Couldn't load your other businesses.",
    welcomeEmployee:
      'Add your fuel, travel and daily allowance here. Only you and the business admin can see your entries.',
    welcomeAdmin:
      'Invite your employees, then add entries and record advances and wages for them. Each employee sees only their own entries.',
    brought: 'Brought forward',
    expenses: 'Expenses',
    bata: 'Daily allowance',
    advances: 'Advances',
    wages: 'Wages paid',
    paidOut: 'Paid to employee',
    returned: 'Returned by employee',
    byCategory: 'Expenses by category',
    entries: 'Entries',
    none: 'Nothing recorded in this period',
    noEmployees: 'No employees yet. Invite them to start.',
    noEmployeesTitle: 'No employees yet',
    noEmployeesHelper: 'Add your team to track their expenses, attendance and wages.',
    pending: 'Waiting for approval',
    rejected: 'Rejected',
    kExpense: 'Expense',
    kAllowance: 'Daily allowance',
    kAdvance: 'Advance given',
    kWages: 'Wages paid',
    kWriteoff: 'Advance written off',
    leaveCompanyOwes: 'Business owes {amount}',
    leaveTheyOwe: 'They owe {amount}',
    leaveAllSettled: 'Nothing owed either way',
    leaveSettleNow: 'Settle now',
    leaveWriteOff: 'Write off',
    leaveWriteOffTitle: 'Write off what they owe',
    leaveWriteOffBody:
      'This clears the advance without any cash moving. It stays in the statement and cannot be undone.',
    undoReasonLabel: 'Reason (required)',
    leaveWriteOffConfirm: 'Write off {amount}',
    leaveReasonTitle: 'Why are they leaving?',
    leaveReasonResigned: 'Resigned',
    leaveReasonJobOver: 'Job is over',
    leaveReasonRemoved: 'Removed',
    leaveReasonAbsconded: 'Absconded',
    leaveReasonDeceased: 'Passed away',
    leaveReasonOther: 'Other',
    writeoffTooHigh: 'That is more than they owe.',
    undoPayment: 'Undo payment',
    undoTitle: 'Undo this payment?',
    undoBody:
      'The payment is voided and what it covered goes back to unpaid. The employee is told.',
    undoDone: 'Payment undone',
    undoLaterDepends: 'A later payment depends on this one. Undo the latest payment first.',
    undoNotAllowed: 'Only the owner can do this, or whoever made it within 24 hours.',
    undoReasonRequired: 'Write a reason first.',
    undoFailed: 'Could not finish this. Check your connection and try again.',
    restoreTitle: 'Past employees',
    restoreHint: 'Did they work here before? Mark them as working again, then send their invite.',
    salaryPayment: 'Salary payment',
    tabOverview: 'Overview',
    overviewTasks: 'Tasks',
    tabManagers: 'Managers',
    tabBudgets: 'Budgets',
    tabPayments: 'Payments',
    tabMyTeam: 'My team',
    barPeople: 'People',
    barPending: 'Pending',
    barMore: 'More',
    barTeam: 'Team',
    teamTabTasks: 'Tasks',
    moreBudgets: 'Budgets & sites',
    moreStatements: 'Statements & export',
    moreRules: 'Rules',
    agentsTitle: 'AI agents',
    agentsAllow: 'Allow AI agents',
    agentsAllowHint: 'People can connect Claude or ChatGPT to this business.',
    agentsApproval: 'Agent changes need approval',
    agentsApprovalHint: 'Expenses an agent adds wait for you to approve them.',
    agentsConnected: 'Connected',
    agentsEmpty: 'No agents connected. People connect from Claude/ChatGPT via Connect → Waves.',
    agentsActivity: 'Agent activity',
    agentsActivityEmpty: 'Nothing yet.',
    agentsRevoke: 'Revoke',
    agentsActions: 'Agent actions',
    agentsLastUsed: 'Last used {when}',
    agentsNeverUsed: 'Not used yet',
    companyRulesTitle: 'Business rules',
    moreSettings: 'More settings',
    moreSettingsHint: 'Attendance, expenses, estimates, invoices and more',
    tileCurrency: 'Currency',
    tileDetails: 'Details',
    tileBranding: 'Branding',
    tileBrandingHint: 'Logo',
    pendingNone: 'Nothing is waiting',
    pendingNoneBody: 'Claims and budget requests that need you show up here.',
    pendingVendorBills: '{n} vendor bills to confirm',
    pendingUnpaidBills: '{n} unpaid bills',
    pendingBlockedTasks: '{n} blocked tasks',
    pendingUnmarked: '{n} not marked today',
    countsLine: '{e} employees · {m} managers · {o} owners',
    teamLine: 'Your team · {employees}',
    pillOwner: 'Owner',
    ownersTitle: 'Owners',
    ownersHint: 'Runs the company: pay, roles and settings',
    statOwes: 'Business owes employees',
    statPending: '{n} pending payments',
    statPaidMonth: 'Total paid this month',
    statVsLast: '{pct}% vs last month',
    statAdvances: 'Total advances outstanding',
    statEmployeesN: '{n} employees',
    qaInvite: 'Invite employees',
    qaHierarchy: 'Manage hierarchy',
    qaBudgets: 'Allocate budgets',
    qaRecord: 'Record payment',
    qaAddReminder: 'Add reminder',
    overviewActiveToday: 'Active today',
    overviewPresent: 'Present',
    overviewAbsent: 'Absent',
    overviewUnmarked: 'Pending',
    ovBell: 'Notifications',
    overviewOnLeave: 'On leave',
    ovAttendance: 'Attendance',
    ovPickDate: 'Pick a day',
    ovVsLast: '{pct} vs last month',
    ovTaskDone: 'Mark done: {title}',
    ovEscAdvance: 'Advance request',
    ovEscExpense: 'Expense approval pending',
    ovEscPool: 'Fund request',
    ovEscBill: 'Vendor bill to confirm',
    ovEscAbsent: 'Attendance missed for {n} days',
    ovEscBlocked: 'Task blocked: {title}',
    ovAgoNow: 'Just now',
    ovAgoMin: '{n}m ago',
    ovAgoHour: '{n}h ago',
    ovAgoDay: '{n}d ago',
    ovAllClearBody: 'No pending tasks or urgent issues.',
    ovAttention: 'Needs your attention',
    ovTodayOverview: "Today's overview",
    ovPresentOf: '{n} of {total} present',
    ovAllMarked: 'All marked',
    ovMarkAttendance: 'Mark attendance',
    ovComingUp: 'Coming up',
    ovOverdue: 'Late',
    ovBlocked: 'Blocked',
    ovPendingPayments: 'Pending payments',
    ovNothingToPay: 'Nothing to pay',
    ovNoPaymentsYet: 'No payments yet this month',
    ovNoAdvancesOut: 'No advances out',
    ovPayrollRun: 'Payroll run',
    ovPaidMonth: 'Paid this month',
    ovAdvances: 'Outstanding advances',
    ovCrore: '{n} Cr',
    ovAllClear: 'All clear',
    ovPaymentsPendingN: { one: '{n} payment pending', other: '{n} payments pending' },
    ovAttendanceToday: "Today's attendance",
    ovSeeAll: 'See all',
    ovEmptyTitle: 'Add your first employee',
    ovEmptyBody: 'Invite people to see attendance, tasks and payments here.',
    ovEditLayout: 'Edit layout',
    ovLayoutHint: 'Hold ≡ and drag to reorder',
    ovResetLayout: 'Reset to default',
    ovHiddenCards: 'Hidden cards',
    ovHideCard: 'Hide {name}',
    ovAddCard: 'Add {name}',
    ovMoveUp: 'Move up',
    ovMoveDown: 'Move down',
    ovReorderCard: 'Reorder {name}',
    ovAlwaysFirst: 'Always first',
    ovCardAttendance: 'Attendance',
    ovCardMoney: 'Money',
    ovCardAttention: 'Needs attention',
    ovCardUpcoming: 'Coming up',
    ovCardActivity: 'Recent activity',
    ovCardBudget: 'Your budget',
    ovCardStats: 'Team stats',
    ovCardQuick: 'Quick actions',
    ovCardWorkday: 'Workday',
    ovCardTeam: 'My team',
    greetMorning: 'Good morning!',
    greetAfternoon: 'Good afternoon!',
    greetEvening: 'Good evening!',
    ovGlance: "Here's your business at a glance.",
    ovTilePayments: 'Payments due',
    ovTileTasks: 'Open tasks',
    ovTileAdvances: 'Advances outstanding',
    ovNeedBlockedN: { one: '{n} blocked task', other: '{n} blocked tasks' },
    ovNeedApproveN: { one: '{n} payment to approve', other: '{n} payments to approve' },
    ovNeedTotal: '{amount} total',
    ovNeedOverdueN: { one: '{n} overdue task', other: '{n} overdue tasks' },
    ovNeedDue: '{title} · Due {time}',
    ovCardGlance: 'At a glance',
    ovCardNeeds: 'Attention summary',
    ovCardMoneyActions: 'Money actions',
    ovCardComingUp: 'This week',
    ovCdTasksN: { one: '{n} due task', other: '{n} due tasks' },
    ovCdThisWeek: 'This week',
    ovCdApprovalsN: { one: '{n} to approve', other: '{n} to approve' },
    ovCdWaiting: 'Waiting for you',
    ovAddBill: 'Add bill',
    ovCreateInvoice: 'Create bill',
    overviewNoOwes: 'No amount owed',
    overviewNoPaid: 'Nothing paid yet',
    overviewNoAdvances: 'No advances',
    qaAddTask: 'Add task',
    tkAll: 'All',
    tkLater: 'Later',
    tkCompleted: 'Completed',
    tkScheduled: 'Scheduled',
    tkNext: "What's next",
    tkQuick: 'Quick actions',
    tkUpload: 'Upload file',
    tkAddClient: 'Add client',
    tkAddVendor: 'Add vendor',
    tkSites: { one: '{n} site', other: '{n} sites' },
    tkMore: '+{n}',
    tkNone: 'Nothing here',
    tkMenu: 'Task options',
    tkViewAll: 'View all',

    qaAddEmployee: 'Add employee',
    tasksCount: { one: '{n} task', other: '{n} tasks' },
    attHalfDay: 'Half day',
    attNotMarked: 'Not marked',
    noBudgetSet: 'No budget set',
    employmentType: 'Employment type',
    empTypeFullTime: 'Full-time',
    empTypePartTime: 'Part-time',
    empTypeContractor: 'Contractor',
    empTypeNone: 'Not set',
    searchEmployees: 'Search employees...',
    filterEmployees: 'Show employees',
    peopleSortName: 'Sort by name (A–Z)',
    peopleShowAdmins: 'Show admins',
    empFilterAll: 'All',
    viewStatement: 'View statement',
    notEmployed: 'Not employed',
    markNotEmployed: 'Mark as not employed',
    markEmployed: 'Mark as employed',
    employmentHint: "They won't get any new business updates. Their past entries stay.",
    employmentDate: 'Last working day',
    employmentNote: 'Short note (optional)',
    employmentPool: 'Settle their float first',
    employmentIdTaken: 'This employee ID is already in use',
    employmentBlocked: 'This business is suspended',
    employmentDenied: 'You cannot change this person’s employment status',
    employmentFailed: 'Could not update employment. Try again.',
    employmentInvalidDate: 'Enter a valid date (YYYY-MM-DD)',
    employeeIdInUseBy: '{id} is now used by {name}',
    restoreWithoutId: 'Restore without an ID',
    pickNewId: 'Pick a new ID',
    newEmployeeId: 'New employee ID',
    employeeOptions: 'Employee options',
    noEmployeesMatch: 'No employee matches',
    qaAdvance: 'Give advance',
    qaAsk: 'Ask owner for budget',
    promoTitle: 'Invite your team',
    promoBody:
      'Add employees, assign managers, and record salaries, advances and payments — all in one place.',
    hierTitle: 'Team hierarchy',
    viewAll: 'View all',
    ownersControl: '{n} owners · Overall control',
    nameYou: '{name} (You)',
    needsOtherOwner: 'Another owner must approve this.',
    secondOwnerTitle: 'Second owner approves',
    secondOwnerHint:
      'Large claims, and claims an owner raised, need a different owner to approve them.',
    secondOwnerFrom: 'Large from',
    secondOwnerFromHint:
      'Claims at or above this amount need a second owner. Leave empty for owner-raised claims only.',
    voiceAdd: 'Speak an expense',
    voiceCurrency: "Say the amount in {currency}, the business's currency.",
    voiceNotYet:
      'Voice adds your own expenses here. Add advances, wages, allowances and attendance from the business screen.',
    voicePendingNone: 'Nothing is waiting for approval.',
    voicePendingReview: 'Waiting for your approval: {count} · {amount}',
    voicePendingMine: 'Your entries waiting for approval: {count} · {amount}',
    voiceEntryCard: '{kind} {amount} to {name}, {when}',
    voiceAttendanceCard: '{name}: {status}, {when}',
    voiceWhenToday: 'today',
    voiceWhenYesterday: 'yesterday',
    voiceAskAmount: 'How much? Say it again with the amount.',
    voiceAskWho: 'Who is it for? Say it again with the name.',
    voiceAskUnknown: "I couldn't find {name} in your team. Say it again with the name as saved.",
    voiceAskWhich: 'Which one: {names}? Say it again with the full name.',
    voiceOwnerOnly: 'Only an owner records wages. Add an advance or bata instead.',
    voiceConfirm: 'Confirm',
    voiceSaved: 'Saved.',
    voiceSpendAll: 'Total spent: {amount} · {period}',
    voiceSpendAllCat: 'Total spent on {category}: {amount} · {period}',
    voiceSpendMine: 'You spent {amount} · {period}',
    voiceSpendMineCat: 'You spent {amount} on {category} · {period}',
    voiceSpendNone: 'No spending found · {period}',
    voiceSpendTop: '{name} spent the most: {amount} · {period}',
    paymentSettings: 'Payment settings',
    dailyRateHint: 'Use this for daily allowance calculations',
    mileageRateHint: 'Use this for travel reimbursements',
    policiesHint: 'Guidelines for your team',
    recordPayment: 'Record a payment',
    recordPaymentBody: 'Record salaries, advances or reimbursements.',
    totalPaid: 'Total paid',
    totalPending: 'Total pending',
    paymentsSubtitle: 'Track money in, out and outstanding',
    recentTransactions: 'Recent transactions',
    viewPending: 'View pending payments',
    addExpenseAction: 'Add expense',
    recordBill: 'Record bill',
    advanceTo: 'Advance to {name}',
    paymentTo: 'Payment to {name}',
    paymentFrom: 'Payment from {name}',
    wagesTo: 'Wages to {name}',
    cashReturnedBy: 'Cash returned by {name}',
    expandNamed: 'Expand {name}',
    collapseNamed: 'Collapse {name}',
    expandAll: 'Expand all',
    collapseAll: 'Collapse all',
    payWagesBody: 'Record salary for employees or managers',
    gaveMoneyBody: 'Record an advance or reimbursement',
    recentPayments: 'Recent payments',
    paymentsNoneBody: 'Record wages or money given to get started.',
    addSiteBody: 'Add sites or locations to organise budgets by place or department.',
    budgetsNone: 'No budgets yet',
    budgetsNoneBody: 'Create budgets for your sites and managers to track spending.',
    setBudget: 'Set budget',
    setBudgetBody: 'Set an amount for each site',
    assignManager: 'Assign to manager',
    assignManagerBody: 'Give a manager cash to hand out',
    trackSpending: 'Track spending',
    trackSpendingBody: 'See spent and what is left',
    createBudget: 'Create budget',
    phoneOptional: 'Phone number (optional)',
    emailOptional: 'Email (optional)',
    fullNameRequired: 'Full name *',
    phoneHelper: 'Share an invite link by WhatsApp or SMS',
    emailHelper: 'Share an invite link by email',
    roleEmployee: 'Employee',
    nameAloneBody:
      "A name alone is enough. They don't need the app or an email to be part of the business. When they join later, they can claim everything already recorded under their name.",
    fromContacts: 'From phone contacts',
    fromContactsBody: 'Find and add from your contacts',
    budgetPerMonth: 'Budget: {amount} / month',
    teamCount: '{n} employees',
    recentTitle: 'Recent activity',
    recentNone: 'Nothing yet',
    yourBudget: 'Your budget',
    givenOut: 'Given out',
    budgetLeft: 'Left',
    budgetAdjusted: 'Returned or adjusted {amount}',
    askTitle: 'Ask owner for budget',
    askSent: 'Request sent',
    budgetRequests: 'Budget requests',
    managersNone: 'No managers yet. Make an employee a manager.',
    paymentsNone: 'No payments yet',
    yourManager: 'Your manager: {name}',
    yourOwners: 'Your business owner',
    wagesThisMonth: 'Wages paid this month',
    spentLabel: 'Spent',
    advancesLabel: 'Advances',
    termAdvanceBody:
      'Advance: money given to an employee before it is spent or earned. It is taken back from wages or cleared by their expenses.',
    termBataBody: 'Bata: a fixed daily allowance paid on top of wages, for food or travel.',
    termPendingBody:
      'Pending: what is waiting on you, such as approvals, unpaid bills, blocked tasks and unmarked attendance.',
    myEntries: 'My entries',
    statusPending: 'Pending',
    statusOkTag: 'Approved',
    statusPaid: 'Paid',
    switchCompany: 'Switch business',
    employeeCount: { one: '{n} employee', other: '{n} employees' },
    managerCount: { one: '{n} manager', other: '{n} managers' },
    ownerCount: { one: '{n} owner', other: '{n} owners' },
    overallControl: 'Overall control',
    switchCompanyBody: 'Choose a business to manage',
    createCompanyNew: 'Create new',
    newTitle: 'New business',
    forWork: 'For work expenses? Create a business',
    createCompany: 'Create business',
    nameLabel: 'Business name',
    editBusiness: 'Edit business',
    businessDescription: 'Business description',
    businessDescriptionPlaceholder: 'What does this business do?',
    namePlaceholder: 'e.g. Bright Star Traders',
    manageCompanies: 'Manage businesses',
    companySettings: 'Business settings',
    bizActions: 'Business actions',
    bizMuteSub: 'Turn off notifications from this business',
    bizArchive: 'Archive business',
    bizArchiveQuestion: 'Archive this business?',
    bizArchiveBody:
      'It will be removed from your list, but nothing is deleted. Its people, payments and records are kept, and it can be unarchived later.',
    bizLeave: 'Leave business',
    bizLeaveHint: 'You step out, the business carries on',
    bizLeaveQuestion: 'Leave this business?',
    bizLeaveBody: 'Your past entries stay in the business history.',
    bizDelete: 'Delete business',
    bizDeleteQuestion: 'Delete this business?',
    reportsToOwners: 'Reports to the owners',
    allocateNow: 'Allocate budget',
    menuExport: 'Export',
    gaveMoney: 'Gave money',
    theySpent: 'They spent',
    iSpent: 'I spent',
    paidWagesVerb: 'Paid wages',
    hasOfYours: '{name} has {amount} of yours',
    youOweName: 'You owe {name} {amount}',
    youHaveOfCompany: 'You have {amount} of business money',
    shareWhatsApp: 'Send on WhatsApp',
    threadEmpty: 'Tap + to add the first one',
    addPerson: 'Add a person',
    moreOptions: 'More',
    wageFormula: '{gross} - advance {cut} = {net}',
    canPayPeople: 'Make manager',
    canPayPeopleHint:
      'A manager records payments and leads a team. Other employees can then report to them.',
    employeeDetails: 'Employee Details',
    permissions: 'Permissions',
    setDailyRate: 'Set daily rate',
    kAllocation: 'Cash given to manager',
    kPoolReturn: 'Cash taken back',
    kPoolAdjustment: 'Correction',
    noSite: 'No site',
    cashLeft: 'Cash left',
    cashWithManagers: 'Cash with managers',
    giveCash: 'Give cash',
    takeBack: 'Take back',
    correctCash: 'Correct',
    reasonRequired: 'Reason (required)',
    poolReasonHint: 'Write why. It is kept in the history.',
    payWages: 'Pay wages',
    wagesSheetTitle: 'Pay wages',
    periodThisWeek: 'This week',
    periodLastWeek: 'Last week',
    wagesToPay: 'To pay',
    giveAdvance: 'Give advance',
    wageRateTitle: 'Daily wage rate',
    willSend: 'Will send when online',
    sendingNow: 'Sending…',
    balanceOwesCompany: '{name} owes the business {amount}',
    balanceCompanyOwes: 'Business owes {name} {amount}',
    wagesAdvanceCut: 'Advance cut {amount}',
    wagesAdvanceLeft: 'Advance left {amount}',
    wagesBataIn: 'Daily allowance {amount} included',
    wagesDays: 'Days',
    wagesFixedAmount: 'Fixed amount',
    wagesNeedTerms: 'Add days and a rate, or a fixed amount',
    wagesRecord: 'Pay {n} · {amount}',
    wagesDone: 'Wages recorded',
    wagesNoTeam: 'Add people first.',
    correctThis: 'Correct this',
    correctionNote: 'Correction for wages paid on {date}',
    wagesHistory: 'Pay history',
    tilesHint: 'Advances: money given to you. Spent: what you paid for work and daily allowance.',
    advanceLeft: 'Advance left to recover: {amount}',
    frozenNote:
      'This is already paid, so it cannot be removed. To fix it, add a new entry for the difference.',
    companiesEmpty:
      "You are not in a business yet. Create one to keep your team's attendance, wages and bills in one place.",
    wagesPaidTag: 'Paid',
    wagesSetPay: 'Set pay',
    wagesSubtitle: 'Calculate and pay your team',
    wagesTeam: 'Team',
    wagesWorkingDays: 'Working days',
    wagesTotal: 'Total wages',
    wagesAll: 'All',
    wagesPresent: 'Present',
    wagesLeave: 'Leave',
    wagesAbsent: 'Absent',
    wagesDailyTag: 'Daily',
    wagesFixedTag: 'Fixed',
    wagesRateTimesDays: '{rate} × {n} days',
    wagesHours: 'Hours',
    wagesPerPiece: 'Per piece',
    wagesMonthly: 'Monthly',
    wagesQuantity: 'Quantity',
    wagesUnit: 'Unit (bricks, sq ft)',
    wagesRateField: 'Rate',
    wagesHoursTimes: '{rate} × {n} h',
    wagesPiecesTimes: '{rate} × {n} {unit}',
    wagesOtPlus: ' + {ot} h OT',
    wagesOtHours: 'Overtime hours',
    wagesOtRate: 'Overtime rate',
    wagesRecovery: 'Advance to take back (up to {max})',
    wagesAddDeduction: 'Add deduction',
    wagesDeductionFor: 'What for',
    wagesDeductionAmount: 'Amount',
    wagesRound: 'Round off (+ or −)',
    wagesPayNow: 'Pay now (blank = all)',
    wagesDueIn: 'Include wages due {amount}',
    wagesDueTag: '{amount} due',
    wagesPayDue: 'Pay {amount} due',
    wagesLeftTag: 'Left {date}',
    wagesSavePay: 'Save as their pay',
    wagesLineInvalid: 'Check this line: advance, deduction or round-off is too high',
    attendanceHoursTitle: 'Hours / Overtime',
    attendanceHoursWorked: 'Hours worked',
    attendanceOtWorked: 'Overtime hours',
    attendanceHoursTag: '{h} h',
    attendanceOtTag: '+{ot} h OT',
    attendanceMarkFirst: 'Mark present or half day first',
    wagesSelected: '{n} selected',
    wagesConfirmTitle: { one: 'Pay {n} person {amount}?', other: 'Pay {n} people {amount}?' },
    wagesConfirmHidden: {
      one: '{n} person hidden by the filter is not included.',
      other: '{n} people hidden by the filter are not included.',
    },
    wagesProgress: 'Paying {n} of {total}…',
    wagesPartial: '{paid} paid. {left} still unpaid: {names}. Tap Pay to send the rest.',
    wagesTotalPayout: 'Total payout',
    wagesPayDate: 'Date paid',
    wagesPayAction: 'Pay wages',
    wagesAddMember: 'Add member',
    wagesManageRates: 'Manage rates',
    wagesManageRatesSub: 'Daily / Fixed',
    wagesGross: 'Wages {amount}',
    wagesPaidFromPool: 'Paid from your cash',
    sites: 'Sites',
    addSite: 'Add a site',
    suspendedBanner:
      'This business is suspended by Waves. It is read-only for now. Contact hello@openwaves.ai.',
    reportCompany: 'Report this business',
    reportTitle: 'Report this business',
    reportBody:
      'Tell us what is wrong. Waves reviews every report. The business is not told who reported it.',
    reportFraud: 'Fraud',
    reportIllegal: 'Illegal activity',
    reportHarassment: 'Harassment',
    reportWages: 'Unpaid wages',
    reportOther: 'Something else',
    reportPlaceholder: 'What happened? (short)',
    reportSend: 'Send report',
    reportSent: 'Thanks. Waves will look into it.',
    reportLimit: 'You have sent several reports today. Try again tomorrow.',
    reportFailed: 'Could not send the report. Check your connection and try again.',
    suspendedReadOnly:
      'This business is suspended. You can view and export, but not add or change anything.',
    siteName: 'Site name',
    siteBudget: 'Budget (optional)',
    siteSpent: '{spent} of {budget}',
    siteSpentOnly: '{spent} spent',
    siteLeft: '{amount} left',
    siteOver: '{amount} over',
    makeManager: 'Make manager',
    makeEmployee: 'Make employee',
    reportsTo: 'Reports to',
    owners: 'Owners',
    manager: 'Manager',
    historyMoves: 'The new manager sees all past entries. The old manager no longer does.',
    moveTeamFirst: 'Move their team first',
    yourTeam: 'Your team',
    sitesOf: 'Sites',
    wageGrossLabel: 'Wages',
    wageCutLabel: 'Advance cut',
    wageNetLabel: 'Paid',
    kReimbursement: 'Reimbursement',
    kCashReturned: 'Cash returned',
    companyPayer: 'Business',
    companyPaidDirect: 'Business (paid directly)',
    companyPaidPoolHint: 'Paid from your cash pool',
    companySpentMonth: 'Business spent this month',
    catMaterials: 'Materials',
    catRepairs: 'Repairs',
    catRent: 'Rent',
    catUtilities: 'Utilities',
    catEquipment: 'Equipment',
    catFuel: 'Fuel',
    catTransport: 'Transport',
    catTravel: 'Travel',
    catFood: 'Food',
    catOffice: 'Office',
    catOther: 'Other',
    amountToPay: 'Amount to pay',
    expensesPending: { one: '{n} expense pending', other: '{n} expenses pending' },
    pendingForPayment: 'Pending for payment',
    selectAllBtn: 'Select all',
    receiptOne: '1 receipt',
    readyToSettle: 'Ready to settle',
    readyBody: 'Pay them your usual way, then mark as paid.',
    sendWhatsApp: 'Send on WhatsApp',
    markPaid: 'Mark as paid',
    tileAddSub: 'Record new expense',
    tileHistory: 'View all expenses',
    tileHistorySub: 'See full history',
    tileSummary: 'Employee summary',
    tileSummarySub: 'View this employee',
    detailPrivacyTitle: 'Employees see only their own entries.',
    detailPrivacyBody: 'They can add expenses and see their payment status.',
    callEmployee: 'Call',
    catStay: 'Stay',
    kindGive: 'Give money',
    kindSubGive: 'Advance / Reimburse',
    kindSubSpent: 'Record expense',
    kindSubWages: 'Salary / Payment',
    kindSubAllowance: 'Daily allowance',
    paidBy: 'Paid by',
    selectPerson: 'Select person',
    notesLabel: 'Notes (optional)',
    notePh: 'Add a note...',
    addReceipt: 'Add receipt or photo (optional)',
    todayDate: 'Today, {date}',
    tagAll: 'All tags',
    tagViewAll: 'View all',
    tagNew: 'New tag',
    tagNamePh: 'Tag name',
    tagAdd: 'Add',
    tagsTitle: 'Expense tags',
    tagsShared: 'Shared with everyone in the business',
    tagRename: 'Rename',
    tagHide: 'Hide',
    tagShow: 'Show',
    tagAddedBy: 'added by {name}',
    tagsSearch: 'Search tags',
    industryTitle: 'What kind of work?',
    industryConstruction: 'Construction',
    industryTransport: 'Transport & logistics',
    industryFieldSales: 'Field sales',
    packAdd: 'Add {n} tags',
    packAdded: 'All of these are already added',
    savedAnother: 'Saved',
    addAnother: 'Add another',
    doneBtn: 'Done',
    moreOpen: 'More',
    qtyPh: 'Quantity (optional)',
    tagsCancel: 'Cancel',
    tagSave: 'Save',
    formKind: 'Type',
    formEmployee: 'Employee',
    formAmount: 'Amount',
    formDays: 'Days',
    formRate: 'Daily rate',
    formTotal: 'Total',
    formDate: 'Date',
    today: 'Today',
    yesterday: 'Yesterday',
    pickDate: 'Pick date',
    formNote: 'Note (optional)',
    formCategory: 'Category',
    payTo: 'Paid to employee',
    returnFrom: 'Returned by employee',
    wagesTyped: 'Amount',
    wagesDaysRate: 'Days x rate',
    wagesWeekly: 'Weekly wage',
    save: 'Save entry',
    needRate: 'Enter days and a daily rate',
    needAmount: 'Enter an amount',
    removeEntry: 'Remove entry',
    removeTitle: 'Remove this entry?',
    removeBody: 'It stays in the history but no longer counts.',
    dailyRate: 'Daily allowance rate',
    rateNotSet: 'Not set',
    rateTitle: 'Daily allowance rate',
    rateInvalid: 'Enter an amount above zero.',
    rateHint: 'Used when daily allowance is added for {name}. It can be changed on each entry.',
    share: 'Share statement',
    couldNotSave: 'Could not save. Try again.',
    privacyEmployee: 'Only you and the business admins can see these entries.',
    privacyAdmin: 'Employees see only their own entries.',
    daysAt: '{days} days x {rate}',
    forPerson: 'for {name}',
    kMileage: 'Mileage',
    formDistance: 'Distance (km)',
    formRatePerKm: 'Rate per km',
    formFrom: 'From (optional)',
    formTo: 'To (optional)',
    mileageAt: '{km} km at {rate}/km',
    needDistance: 'Enter the distance in km',
    formDistanceMi: 'Distance (miles)',
    formRatePerMile: 'Rate per mile',
    mileageAtMi: '{km} mi at {rate}/mi',
    needDistanceMi: 'Enter the distance in miles',
    needMileageRateMi: 'Set a rate per mile',
    mileageRateMi: 'Mileage rate per mile',
    distanceUnit: 'Distance unit',
    distanceUnitKm: 'Kilometres',
    distanceUnitMi: 'Miles',
    unitKm: 'km',
    unitMi: 'mi',
    distanceUnitHint: 'Applies to new entries; old ones keep their unit',
    needMileageRate: 'Set a rate per km',
    mileageRate: 'Mileage rate per km',
    gstSection: 'GST and vendor (optional)',
    vendor: 'Vendor',
    gstin: 'GSTIN',
    gstinBad: 'Enter a valid 15-character GSTIN',
    invoiceNo: 'Invoice number',
    gstRate: 'GST rate',
    gstAmount: 'GST included',
    gstBefore: 'Before GST',
    gstTooBig: "GST can't be more than the amount",
    gstTotal: 'GST total',
    policiesTitle: 'Policy hints',
    policyReceipt: 'Receipt above {amount}',
    policyLimit: '{what} over {amount} a {period}',
    policyWarn: 'Warn',
    policyBlock: 'Block',
    policyAddReceipt: 'Receipt rule',
    policyAddLimit: 'Limit rule',
    policyHintReceipt: 'Over {limit}: add a receipt photo',
    policyHintLimit: 'Makes {actual} for the {period}; limit is {limit}',
    policyBlocked: 'Over the limit of {limit}. Lower the amount.',
    policyFlagged: 'Over policy',
    billDue: 'Bill due',
    noBillYet: 'No bill yet',
    perDay: 'day',
    perMonth: 'month',
    capitalTitle: 'Working capital',
    capitalLeft: '{left} left of {total}',
    capitalSet: 'Set working capital',
    capitalAdd: 'Add money',
    capitalTakeOut: 'Take out',
    capitalHint: 'The money the business has in hand. Spending reduces it.',
    capAdd: 'Spending cap',
    capAddHint: 'Warns when business spending passes an amount',
    capRule: 'Business spending over {amount} {period}',
    capDay: 'Day',
    cap3Days: '3 days',
    capWeek: 'Week',
    capMonth: 'Month',
    capYear: 'Year',
    capEveryN: 'Every N days',
    capDaysLabel: 'Number of days',
    capPerDay: 'a day',
    capPerDays: 'every {n} days',
    capPerWeek: 'a week',
    capPerMonth: 'a month',
    capPerYear: 'a year',
    capUseToday: 'today',
    capUseWeek: 'this week',
    capUseMonth: 'this month',
    capUseYear: 'this year',
    capUseDays: 'in the last {n} days',
    capUsage: '{used} of {limit} {period}',
    capOver: 'Over cap',
    capHintFlag: 'Business spending makes {actual} {period}; cap is {limit}',
    capSetUp: 'Set a spending cap',
    select: 'Select',
    selectAllDue: 'All due',
    payCount: '{count} selected',
    payCredits: 'Less advances and earlier payments {amount}',
    payTotal: 'Record payment of {amount}',
    payExternal: 'Payment already made outside Waves',
    reimbursedOn: 'Reimbursed on {date}',
    payAlreadyOne: '1 entry was already paid by {name}',
    payAlreadyMany: '{count} entries were already paid by {name}',
    payNeedMore: 'Selected claims are less than advances already paid',
    payUpTo: 'All due up to {date}',
    payNone: 'Nothing due to pay',
    dupHint: 'Looks like an entry you already added',
    payTitle: 'Pay what is due',
    policyEditorHint: 'Warn or block when an entry goes over',
    policyNone: 'No rules yet',
    policyRemove: 'Remove rule',
    policyRemoveBody: 'This rule stops applying to new entries straight away.',
    policyLimitLabel: 'Limit',
    editEntry: 'Entry',
    awaiting: 'Awaiting approval',
    approve: 'Approve',
    reject: 'Reject',
    rejectTitle: 'Reject this entry',
    rejectHint: 'Tell {name} why. They will see this note.',
    statusApproved: 'Approved',
    reviewNote: 'Note from admin',
    approvalsTitle: 'Require approval',
    approvalsHint:
      'New entries wait for an admin to approve them. Only approved entries count towards what is owed.',
    photos: 'Photos',
    takePhoto: 'Take photo',
    choosePhoto: 'Choose photo',
    removePhoto: 'Remove photo',
    removePhotoTitle: 'Remove this photo?',
    photoFailed: 'Could not add the photo. The entry is saved.',
    photoPrivacy: 'Only the employee and business admins can see these photos.',
    introPrivacy: 'Only you and the business admin can see your entries and photos.',
    defaultRateRow: 'Daily allowance rate',
    defaultRateHint: 'Optional. Used for every employee until you set theirs.',
    logoRow: 'Business logo',
    logoUpload: 'Upload',
    logoLink: 'Paste a logo link',
    logoLinkPlaceholder: 'https://example.com/logo.png',
    logoUse: 'Use this link',
    logoRemove: 'Remove logo',
    logoSaved: 'Logo updated',
    changeLogo: 'Change business logo',
    logoLater: 'Could not add the logo. Add it from business settings.',
    logoLocked: 'Only an admin can change the logo.',
    logoTwoStep: 'Verify with two-step on this phone to change the logo.',
    logoTwoStepVerify: 'Verify now',
    logoSyncing: 'Your business is still syncing. Try the logo again in a moment.',
    logoErrEmpty: 'Paste a link first.',
    logoErrInvalid: 'That does not look like a link.',
    logoErrNotHttps: 'The link must start with https://',
    logoErrBlocked: 'That link cannot be used.',
    logoErrTimeout: 'That link took too long to load.',
    logoErrNetwork: 'Could not reach that link.',
    logoErrHttp: 'That link did not open.',
    logoErrNotImage: "That link isn't an image.",
    logoErrSvg: 'SVG logos are not supported. Use a PNG, JPG or WebP link.',
    logoErrTooLarge: 'Too large. Use an image under 2 MB.',
    logoErrRedirects: 'That link redirects too many times.',
    logoErrDecode: 'Could not read that image.',
    currencyRow: 'Currency',
    pendingApprovals: 'Waiting for approval',
    colType: 'Type',
    colReview: 'Review note',
    notCounted: 'Not counted until approved',
    exportAction: 'Export',
  },
  companyTickets: {
    title: 'Complaints',
    tOpen: 'Open · {n}',
    tEscalated: 'Escalated · {n}',
    tResolved: 'Resolved · {n}',
    newComplaint: 'New complaint',
    editComplaint: 'Edit complaint',
    emptyTitle: 'No complaints yet',
    emptyBody:
      'Log a customer complaint and give it to someone. If it is not solved in time it moves up to their manager, then the owner.',
    emptyTab: 'Nothing here',
    seeAll: 'All',
    noneForClient: 'No complaints for this client',
    clientLabel: 'Client',
    noClient: 'No client',
    pickClient: 'Choose client',
    searchClients: 'Search clients',
    titlePh: 'What is the complaint?',
    detailsPh: 'Details (optional)',
    priority: 'Priority',
    pLow: 'Low',
    pNormal: 'Normal',
    pHigh: 'High',
    pUrgent: 'Urgent',
    assignedTo: 'Assigned to',
    assignTo: 'Assign to',
    you: 'You',
    someone: 'Someone',
    owner: 'the owner',
    save: 'Save',
    log: 'Log complaint',
    dueIn: 'Due in {t}',
    overdue: 'Overdue {t}',
    escalatedTo: 'Escalated to {name}',
    escalated: 'Escalated',
    unitM: '{n}m',
    unitH: '{n}h',
    unitD: '{n}d',
    call: 'Call',
    whatsapp: 'WhatsApp',
    reassign: 'Reassign',
    actStart: 'Start',
    actResolve: 'Resolve',
    actReopen: 'Reopen',
    actClose: 'Close',
    resolveTitle: 'How was it solved?',
    resolvePh: 'Short note for the record',
    solved: 'Solved: {note}',
    stOpen: 'Open',
    stInProgress: 'In progress',
    stResolved: 'Resolved',
    stClosed: 'Closed',
    timeline: 'Timeline',
    tileOverdue: 'Overdue by',
    tileDue: 'Due in',
    tileDays: { one: '{n} day', other: '{n} days' },
    tabComments: 'Comments ({n})',
    emptyList: 'Nothing here yet',
    tabDetails: 'Details',
    dueOn: 'Due',
    createdOn: 'Logged',
    evCreated: 'Logged · assigned to {name}',
    evAssigned: 'Assigned to {name}',
    evStarted: 'Started',
    evReopened: 'Reopened',
    evEscalated: 'Escalated to {name}',
    evBy: 'by {name}',
    commentPh: 'Add a comment',
    send: 'Send',
    edit: 'Edit',
    remove: 'Delete',
    removeConfirm: 'Delete this complaint?',
    more: 'More',
    notFound: 'This complaint is not available.',
    hubOverdue: '{n} overdue',
    hubOpen: '{n} open',
    hubNone: 'All on time',
  },
  companyClients: {
    title: 'Clients',
    toReceive: 'To receive',
    search: 'Search clients',
    statTotal: 'Total',
    statActive: 'Active',
    statFollowUp: 'Follow-up',
    statInactive: 'Inactive',
    newInquiry: 'New inquiry',
    subtitle: 'Track your clients, invoices & payments',
    fUnpaid: 'Unpaid',
    quickActions: 'Quick actions',
    createQuote: 'Create estimate',
    createBill: 'Create bill',
    quotesN: '{n} quotes',
    billsN: '{n} bills',
    open: 'Open',
    sortRecent: 'Recent',
    sortName: 'Name',
    kClients: 'Clients',
    kInquiries: 'Inquiries',
    kQuotes: 'Quotes',
    kInvoices: 'Invoices',
    kOutstanding: 'Outstanding',
    tAll: 'All ({n})',
    tInquiries: 'Inquiries ({n})',
    tQuotes: 'Quotes ({n})',
    tInvoices: 'Invoices ({n})',
    sortBy: 'Sort: {by}',
    sortUpdated: 'Last updated',
    sortAmount: 'Amount',
    filterTitle: 'Filter',
    fStatus: 'Status',
    fDate: 'Date',
    rAll: 'All time',
    rMonth: 'This month',
    rQuarter: 'Last 3 months',
    stUnpaid: 'Unpaid',
    stPartPaid: 'Part paid',
    stPaid: 'Paid',
    fClear: 'Clear',
    addClient: 'Add client',
    createInvoice: 'Create bill',
    addLabel: 'Add',
    docInquiry: 'Inquiry',
    docQuote: 'Quote',
    docInvoice: 'Invoice',
    today: 'Today',
    daysAgo: '{n}d ago',
    emptyTitle: 'No clients yet?',
    emptyBody: 'Add a client or create an inquiry to get started.',
    noMatches: 'No matches',
    itemsN: '{n} items',
    itemN: '{n} item',
    statusDue: 'Due',
    statusPaid: 'Paid',
    sortLabel: 'Sort',
    editClient: 'Edit client',
    bannerToday: '{n} follow-ups today',
    bannerOverdue: '{n} overdue',
    bannerNone: 'No follow-ups due',
    more: 'More options',
    fAll: 'All',
    fInquiry: 'Inquiries',
    fQuoted: 'Quoted',
    fClient: 'Clients',
    fLost: 'Lost',
    empty: 'No clients yet. Add the first inquiry.',
    emptyFilter: 'Nothing here yet.',
    stInquiry: 'Inquiry',
    stQuoted: 'Quoted',
    stClient: 'Client',
    stLost: 'Lost',
    srcWalkIn: 'Walk-in',
    srcCall: 'Phone call',
    srcWhatsapp: 'WhatsApp',
    srcReferral: 'Referral',
    srcOther: 'Other',
    namePh: 'Name',
    phonePh: 'Phone',
    needPh: 'What do they need?',
    cameFrom: 'Came from',
    followUp: 'Follow up',
    fuToday: 'Today',
    fuTomorrow: 'Tomorrow',
    fuThreeDays: 'In 3 days',
    fuPick: 'Pick',
    fuNone: 'None',
    whoFollows: 'Who follows up',
    extra: 'Expected value, address',
    expectedValue: 'Expected value',
    addressPh: 'Address',
    newInquirySub: 'Capture a new customer inquiry',
    customerDetails: 'Customer details',
    inquiryDetails: 'Inquiry details',
    needLabel: 'What do they need?',
    saveAnother: 'Save & Add Another',
    existingCustomer: 'Existing customer',
    viewHistory: 'View history',
    useCustomer: 'Use this customer',
    notThisCustomer: 'Not this customer',
    lastActivity: 'Last: {item}',
    historyCounts: '{inq} inquiries · {est} estimates · {bill} bills · {comp} complaints',
    emailPh: 'Email (optional)',
    companyPh: 'Company (optional)',
    category: 'Category',
    selectCategory: 'Select category',
    catPlumbing: 'Plumbing',
    catElectrical: 'Electrical',
    catCivil: 'Civil',
    catInteriors: 'Interiors',
    catMaintenance: 'Maintenance',
    catOther: 'Other',
    priority: 'Priority',
    prNormal: 'Normal',
    prUrgent: 'Urgent',
    prHigh: 'High',
    notesOpt: 'Notes (optional)',
    notesPh: 'Any additional information, notes or context...',
    saveInquiry: 'Save inquiry',
    save: 'Save',
    followTitle: 'Follow up with {name}',
    saveFailed: 'Could not save. Try again.',
    viaSource: 'via {source}',
    follows: '{name} follows',
    markWon: 'Mark won',
    markLost: 'Mark lost',
    reopen: 'Reopen',
    lostWhy: 'Why was it lost?',
    lostConfirmTitle: 'Mark {name} as lost?',
    savedToast: 'Client saved',
    lostConfirmBody:
      'The follow-up is closed and the client moves to Lost. You can reopen them later.',
    lostPrice: 'Too costly',
    lostOther: 'Chose someone else',
    lostSilent: 'No response',
    lostSkip: 'Other reason',
    tabActivity: 'Activity',
    tabBills: 'Estimates & bills',
    tabDocs: 'Documents',
    btnFollowUp: 'Follow-up',
    btnEstimate: 'Estimate',
    btnMoney: 'Money received',
    btnInquiry: 'Add inquiry',
    scheduleFollowUp: 'Schedule follow-up',
    noFollowUpHint: 'Keep the client engaged with a follow-up.',
    call: 'Call',
    whatsapp: 'WhatsApp',
    overdueSince: 'Follow-up overdue · {when}',
    dueAt: 'Follow-up · {when}',
    done: 'Done',
    noFollowUp: 'No follow-up planned',
    addNote: 'Add a note',
    notePh: 'Write a note',
    noteSave: 'Save note',
    evCreated: 'Inquiry added',
    evNote: 'Note',
    fuOverdueDays: '{n}d overdue',
    fuSubToday: 'Follow up today',
    fuSubOverdue: 'Overdue {n}d',
    fuSubOn: 'Follow up {when}',
    howWent: 'How did it go?',
    outSpoke: 'Spoke',
    outNoAnswer: 'No answer',
    outNotInterested: 'Not interested',
    noteSpoke: 'Follow-up: Spoke',
    noteNoAnswer: 'Follow-up: No answer',
    noteNotInterested: 'Follow-up: Not interested',
    fuNotifTitle: 'Follow-up due today',
    inqTitle: 'Inquiries',
    inqNew: 'New Inquiry',
    statInquiries: 'Inquiries',
    statWon: 'Won',
    statRejected: 'Rejected',
    statPayments: 'Payments',
    assignedN: 'Assigned ({n})',
    assignTitle: 'Who handles this client?',
    assignHint: 'The first person stays the main follow-up.',
    assignSave: 'Save',
    inqStOpen: 'Open',
    inqStQuoted: 'Quoted',
    inqStRejected: 'Rejected',
    inqStWon: 'Won',
    inqFormNew: 'New inquiry',
    inqFormEdit: 'Edit inquiry',
    inqFieldTitle: 'What do they need?',
    inqFieldDetails: 'Details (optional)',
    inqFieldValue: 'Expected value',
    inqFieldDate: 'Date',
    inqSave: 'Save',
    inqNone: 'No inquiries yet. Add the first one.',
    inqDetails: 'Details',
    inqAmount: 'Amount',
    inqDocs: 'Estimates and bills',
    inqNoDocs: 'Nothing quoted yet.',
    inqCreateEstimate: 'Create estimate',
    inqReject: 'Mark rejected',
    inqRejectWhy: 'Why was it rejected?',
    inqReopen: 'Reopen',
    inqEdit: 'Edit',
    inqRemove: 'Remove inquiry',
    inqRemoveConfirm: 'Remove this inquiry?',
    inqRejectedFor: 'Rejected: {reason}',
    inqNotFound: 'This inquiry is not available.',
    evFollowUp: 'Follow-up',
    evFollowUpDone: 'Follow-up done',
    evReceipt: 'Money received',
    activityEmpty: 'Nothing yet.',
    billsEmpty: 'No estimates or bills yet.',
    docsEmpty: 'Bill PDFs will appear here.',
    owes: '{amount} to receive',
    remove: 'Remove client',
    removeConfirm: 'Remove this client?',
    whenNext: 'When next?',
    nextTomorrow: 'Tomorrow',
    nextWeek: 'Next week',
    nextNone: 'No more follow-up',
    fuTitle: 'Follow-ups',
    gOverdue: 'Overdue',
    gToday: 'Today',
    gWeek: 'This week',
    gLater: 'Later',
    mine: 'Mine',
    everyone: 'All',
    fuEmpty: 'No follow-ups due. Add one from a client.',
    fuSubtitle: 'Keep track of client follow-ups',
    fuUpcoming: 'Upcoming',
    fuEmptyTitle: 'No follow-ups due',
    fuEmptyBody: 'Add a follow-up from a client inquiry, meeting or conversation to stay on track.',
    fuAdd: 'Add Follow-up',
    fuFromClient: 'Add from client',
    fuFromClientSub: 'Create a follow-up for an existing client',
    fuFromInquiry: 'Add from inquiry',
    fuFromInquirySub: 'Convert an inquiry into a follow-up',
    hubMoneyIn: 'Money in',
    hubMoneyOut: 'Money out',
    hubTeam: 'Team',
    hubBooks: 'Books & business',
    hubNew: 'NEW',
    hubToReceive: '{amount} to receive',
    hubToday: '{n} today',
    hubOpen: '{n} open',
    hubToPay: '{amount} to pay',
    hubToApprove: '{n} to approve',
    hubPeople: '{n} people',
    hubNothing: 'Nothing due',
    hubFiles: 'PDF & Excel',
    hubSettings: 'Business settings',
    hubDue: '{n} due',
    hubInSub: 'Track what you receive',
    hubOutSub: 'Manage expenses and payments',
    hubTeamSub: 'People, work and attendance',
    hubBooksSub: 'Records, reports and setup',
  },
  companyImport: {
    title: 'Import',
    menuRow: 'Import',
    menuRowSub: 'Employees, clients and vendors from a file, contacts or Google Sheets',
    whatTitle: 'What do you want to import?',
    employees: 'Employees',
    employeesSub: 'Name, phone, ID, joining date',
    clients: 'Clients & enquiries',
    clientsSub: 'Name, phone, requirement, status',
    vendors: 'Vendors',
    vendorsSub: 'Name, phone, category, opening balance',
    sourceTitle: 'Where is it?',
    srcFile: 'Excel or CSV file',
    srcFileSub: '.xlsx, .xls or .csv',
    srcContacts: 'Phone contacts',
    srcContactsSub: 'Pick people from your address book',
    srcSheet: 'Google Sheet link',
    srcSheetSub: 'Shared as Anyone with the link can view',
    template: 'Download template',
    templateFailed: 'Could not share the template.',
    sheetPlaceholder: 'Paste the share link',
    sheetGo: 'Read sheet',
    sheetBad: 'That is not a Google Sheets link.',
    sheetPrivate:
      'Waves cannot open this sheet. Share it as Anyone with the link can view, then try again.',
    sheetTooBig: 'That sheet is too large (5 MB at most).',
    sheetNetwork: 'Could not reach Google Sheets. Check your connection.',
    fileTooLarge: 'That file is too large (5 MB at most).',
    fileTooMany: 'Too many rows (2,000 at most).',
    fileEmpty: 'That file has nothing in it.',
    fileEncoding: 'Save the file as CSV UTF-8 and try again.',
    fileUnreadable: 'Could not read that file. Try saving it as CSV.',
    noRows: 'No rows found below the header.',
    columnsTitle: 'Match the columns',
    columnsHint: 'The first row is read as headers. Change a match if it is wrong.',
    none: 'Not in my file',
    fName: 'Name',
    fPhone: 'Phone',
    fEmployeeId: 'Employee ID',
    fDepartment: 'Department',
    fManager: 'Manager',
    fJoinedOn: 'Joining date',
    fDailyRate: 'Daily rate',
    fNeed: 'Requirement',
    fSource: 'Source',
    fAddress: 'Address',
    fExpectedValue: 'Expected value',
    fStage: 'Status',
    fCategory: 'Category',
    fOpeningBalance: 'Opening balance (to pay)',
    previewTitle: 'Check before importing',
    cNew: '{n} new',
    cDup: '{n} duplicates, skipped',
    cErr: '{n} with errors, skipped',
    importN: 'Import {n}',
    next: 'Continue',
    back: 'Back',
    progress: 'Adding {done} of {total}',
    resultTitle: 'Import finished',
    resultLine: '{added} added, {dups} skipped as duplicates, {errors} errors',
    downloadErrors: 'Download error rows',
    done: 'Done',
    pName: 'Name is missing',
    pPhone: 'Phone number is not valid',
    pDate: 'Date is not valid',
    pAmount: 'Amount is not valid',
    pNegative: 'Amount cannot be negative',
    pDupFile: 'Repeated in this file',
    pDupExisting: 'Already in your list',
    pFailed: 'Could not add this one. Try again.',
    wDept: 'Department not found, left blank',
    wManager: 'Manager not found, left blank',
    wEmpId: 'Employee ID already used, left blank',
    wStage: 'Status not recognised, added as client',
    warnLine: '{n} rows were added without some details.',
    noAccess: 'Only owners and managers can import.',
    errCsvRow: 'Row',
    errCsvProblem: 'Problem',
    contactsAdded: '{n} contacts picked',
  },
  companyVendors: {
    subtitle: 'Bills · Payments · Receipts',
    receipts: 'Receipts',
    pendingN: '{n} Pending',
    receiptOne: '{n} Receipt',
    receiptMany: '{n} Receipts',
    periodMonth: 'This month',
    periodLast: 'Last month',
    periodYear: 'This year',
    periodAll: 'All time',
    allVendors: 'All vendors',
    pageSubtitle: 'Manage your vendors and payments',
    totalOutstanding: 'Total outstanding',
    toPayOne: '{n} vendor to pay',
    toPayMany: '{n} vendors to pay',
    viewPayments: 'View payments',
    allCategories: 'All categories',
    categoryFilter: 'Filter by category',
    pendingReview: 'Pending review',
    photoPrivacy: 'Only people who can see this ledger line can see these photos.',
    historyEmpty: 'No entries yet',
    title: 'Vendors',
    addVendor: '+ Add vendor',
    name: 'Name',
    phone: 'Phone (optional)',
    category: 'Category (optional)',
    empty: 'No vendors yet',
    youOwe: 'You owe {amount}',
    hasAdvance: 'Has {amount} advance',
    settled: 'Settled',
    oweName: 'You owe {name} {amount}',
    advanceName: '{name} has {amount} advance',
    settledName: 'All settled with {name}',
    companyOwes: 'The business owes you {amount}',
    yourAdvance: 'You have {amount} advance with the business',
    allSettled: 'All settled',
    addBill: 'Add bill',
    recordPayment: 'Record payment',
    bill: 'Bill',
    advance: 'Advance',
    payment: 'Payment',
    amount: 'Amount',
    date: 'Date',
    note: 'Note (optional)',
    noteShown: 'Note',
    dateHint: 'YYYY-MM-DD',
    invalidDate: 'Enter a valid date',
    billHint: 'This bill counts once the business confirms it.',
    pending: 'Pending',
    confirmed: 'Confirmed',
    rejected: 'Rejected',
    received: 'Received',
    markReceived: 'Mark received',
    invoiceNo: 'Invoice number',
    site: 'Site',
    duplicateHint: 'A bill for {amount} on {date} is already recorded.',
    editBill: 'Edit bill',
    notReceived: 'Not received',
    notReceivedWhy: 'What happened to this payment?',
    notReceivedHint: 'Tell the business, for example "cash never came".',
    vendorSays: 'Vendor says',
    reply: 'Reply',
    replyWhy: 'Reply to the business',
    replyHint: 'One short reply. The business sees it with your declined bill.',
    yourReply: 'Your reply',
    remind: 'Remind',
    reminded: 'Reminded',
    remindLimit: 'Reminder limit reached for today. Try again tomorrow.',
    booksSettled: 'Nothing due in the books',
    disputedNote:
      'A payment you marked Not received still counts here until the business fixes it. They have been told.',
    remindDisputed:
      'A payment covering this bill is marked Not received. The business has been told, so there is no reminder to send.',
    send: 'Send',
    history: 'History',
    pendingBills: 'Bills awaiting confirmation',
    confirm: 'Confirm',
    reject: 'Reject',
    rejectWhy: 'Why reject this bill?',
    rejectWrongAmount: 'Wrong amount',
    rejectNotOurs: 'Not our order',
    rejectNote: 'Tell the vendor what is wrong',
    rejectNeedsReason: 'Pick a reason or type one. The vendor sees it.',
    removeLogin: 'Remove login',
    removeLoginBody:
      '{name} will lose access to this business. Their bills and payments stay in the business history. A new invite can bring them back.',
    rejectSkip: 'Skip',
    more: 'More options',
    invite: 'Invite vendor',
    rename: 'Rename',
    delete: 'Delete',
    deleteConfirm: 'Delete this vendor and their ledger?',
    removeEntry: 'Remove entry',
    removeConfirm: 'Remove this entry from the ledger?',
    withdraw: 'Withdraw',
    withdrawConfirm: 'Withdraw this pending bill?',
    notFound: 'Vendor unavailable',
    inviteFailed: 'Could not create an invite. Connect to the internet and try again.',
    save: 'Save',
    close: 'Close',
    addTitle: 'Add vendor',
    addSubtitle: 'Save a vendor to manage payments and bills',
    selectCategory: 'Select category',
    chooseCategory: 'Choose category (Optional)',
    scanQr: 'Scan QR',
    fromLink: 'From Link',
    wavesId: 'Waves ID',
    useLink: 'Use link',
    findId: 'Find',
    helpScan: 'Scan a payment QR or a QR shared by the vendor',
    helpLink: 'Paste a payment link or a phone number',
    helpId: 'Enter their email or phone to find them on Waves',
    linkPlaceholder: 'Paste link or phone number',
    idPlaceholder: 'Email or phone number',
    idHint: 'Enter a valid email or phone number',
    lookupFailed: "Couldn't read that. Fill in the details below.",
    allowCamera: 'Allow camera',
    or: 'OR',
    enterManually: 'Enter Manually',
    phoneOptional: 'Phone number (optional)',
    nameTaken:
      'A vendor with this name already exists. Check it is not the same one before adding.',
    categoryOptional: 'Category (optional)',
    editVendor: 'Edit vendor',
    vendorNameRequired: 'Vendor name *',
    categories: 'Categories',
    addOrSelectCategory: 'Add or select category',
    selectOrAddCategories: 'Select or add categories',
    addCategory: 'Add category',
    showMore: 'Show more',
    showLess: 'Show less',
    removeCategory: 'Remove {name}',
    cancel: 'Cancel',
    catMaterials: 'Materials',
    catCement: 'Cement',
    catElectrical: 'Electrical',
    catPlumbing: 'Plumbing',
    catPainting: 'Painting',
    catHardware: 'Hardware',
    catLabour: 'Labour',
    saveVendor: 'Save Vendor',
    catSupplier: 'Supplier',
    catContractor: 'Contractor',
    catLandlord: 'Landlord',
    catUtilities: 'Utilities',
    catTransport: 'Transport',
    catOther: 'Other',
    totalToPay: 'Total to pay',
    overdueCount: '{n} overdue',
    paidThisMonth: 'Paid this month',
    billsToReview: 'Bills to review',
    filterAll: 'All',
    filterToPay: 'To pay',
    filterToReview: 'To review',
    search: 'Search vendors',
    emptyList: 'No vendors yet.',
    noMatch: 'No vendors match.',
    statusOverdue: 'Overdue',
    statusToReview: 'To review',
    statusToPay: 'To pay',
    call: 'Call',
    whatsapp: 'WhatsApp',
    statement: 'Statement',
    vendorTitle: 'Vendor',
    activityTab: 'Activity',
    billsTab: 'Bills',
    lastPaymentLabel: 'Last payment',
    waitingSync: 'Waiting to sync',
    entryDetails: 'Entry details',
    documents: 'Documents',
    transactions: 'Transactions',
    outstanding: 'Outstanding',
    overdueLine: '{amount} overdue',
    lastPayment: 'Last payment {amount} · {date}',
    noPayments: 'No payments recorded yet.',
    noDocs: 'No documents yet.',
    dueOn: 'Due {date}',
    dueDate: 'Due date (optional)',
    dueBeforeDate: 'The due date cannot be before the bill date.',
    method: 'Method',
    mUpi: 'UPI',
    mBank: 'Bank transfer',
    mCash: 'Cash',
    mOther: 'Other',
    reference: 'Reference (optional)',
    proofPhoto: 'Proof photo (optional)',
    currentOutstanding: 'Current outstanding',
    advanceWithVendor: 'Advance with vendor',
    remainingAfter: 'Remaining after this: {amount}',
    keptAsAdvance: '{amount} will be kept as advance.',
    recorded: 'Recorded',
    paymentRecorded: 'Payment recorded',
    billConfirmedToast: 'Bill confirmed',
    billRejectedToast: 'Bill sent back with your reason',
    receipt: 'Receipt',
    receiptTitle: 'Payment receipt',
    receiptFooter: 'Payment recorded in Waves — not a bank confirmation or a tax invoice.',
    companyLabel: 'Business',
    vendorLabel: 'Vendor',
    balanceAfter: 'Balance after',
    statusLabel: 'Status',
    sharePdf: 'Share PDF',
    viewTransaction: 'View transaction',
    pdfFailed: 'Could not make the PDF.',
    statementTitle: 'Vendor statement',
    balance: 'Balance',
    receiptsHeading: 'Payment receipts',
    billPhotos: 'Bill photos',
    shareWhatsapp: 'Share on WhatsApp',
    amountLabel: 'Amount',
    dateLabel: 'Date',
    quickFull: 'Full {amount}',
    quickOverdue: 'Overdue {amount}',
    stillToPay: 'Still to pay after this: {amount}',
    paidBy: 'Paid by',
    recordsNote: "This records the payment in Waves. It doesn't send money.",
    waitingVendor: 'Recorded · waiting for vendor',
    openVendorLedger: "Open this vendor's transactions",
    downloadPdf: 'Download PDF',
    advanceKind: 'Advance',
    paidTo: 'paid to {name}',
    newOrder: 'New order',
    ordersTab: 'Orders',
    orderTitle: 'New material order',
    editOrder: 'Edit order',
    itemName: 'Item',
    itemQty: 'Qty',
    itemUnit: 'Unit',
    itemPrice: 'Price / unit',
    addItem: 'Add item',
    removeItem: 'Remove item',
    expectedDelivery: 'Expected delivery (optional)',
    orderTotalItems: 'Total · {n} items',
    orderNotBill: "An order doesn't add to what you owe. The vendor's bill does.",
    sendOrder: 'Send order',
    orderSent: 'Order sent',
    noOrders: 'No orders yet.',
    createOrder: 'Create order',
    ordSent: 'Sent',
    ordAccepted: 'Accepted',
    ordRejected: 'Rejected',
    ordDelivered: 'Delivered',
    ordCancelled: 'Cancelled',
    accept: 'Accept',
    markDelivered: 'Mark delivered',
    goodsReceived: 'Mark received',
    cancelOrder: 'Cancel order',
    cancelOrderConfirm: 'Cancel this order?',
    orderTimeline: 'Timeline',
    unitBags: 'Bags',
    unitPieces: 'Pieces',
    unitKg: 'kg',
    unitLitres: 'Litres',
    unitMetres: 'Metres',
    unitOther: 'Other',
    orderPdf: 'Purchase order PDF',
    purchaseOrder: 'Purchase order',
    expectedOn: 'Expected {date}',
    orderItems: 'Items',
    orderTotal: 'Total',
    itemsCount: '{n} items',
  },
  companySlot: {
    addRow: 'Add business',
    addRowHint: 'Your first business is free',
    title: 'Add another business',
    body: 'Your first business is free. Each extra business is {price}/month.',
    subscribe: 'Subscribe',
    restore: 'Restore',
    restored: 'Subscription restored.',
    noneFound: 'No active business subscription found.',
    unavailable:
      'Extra businesses cannot be bought in this version of the app. Update from the store and try again.',
    pending: 'Your purchase is waiting for approval. Add the business once it goes through.',
    buyFailed: 'Could not complete the purchase. You have not been charged.',
    setupSlow: 'Your subscription is still being confirmed. Try again in a minute.',
    lapsedBanner:
      "This business's subscription ended, so it is read-only. Nothing is deleted. Renew to edit again.",
    lapsedReadOnly:
      "This business's subscription ended. You can view and export, but not add or edit.",
    renew: 'Renew subscription',
  },
  companyStorage: {
    addMore: 'Add more storage',
    packLine: '{size} · {price}/month',
    packNote:
      'One pack per business; switch any time. If it ends, your photos stay and only new uploads stop.',
    packElsewhere:
      'This store account already pays for storage for another business. Cancel it there first, or buy from a different account.',
    bought: 'Thanks. Your space will update in a moment.',
    pending: 'Purchase pending. Storage updates once it completes.',
    buyFailed: 'Could not complete the purchase. Try again.',
    title: 'Storage',
    usedOfQuota: '{used} of {quota}',
    percentUsed: '{percent}% used',
    banner: 'Storage {percent}% full — add more',
    note: 'Photos on entries, bills and tasks count here. Nothing is ever deleted.',
    full: 'Business storage is full. The owner can add more in Settings.',
    loading: 'Could not load storage. Pull to retry.',
  },
  companyFiles: {
    title: 'Files',
    search: 'Search files…',
    all: 'All',
    documents: 'Documents',
    images: 'Images',
    sheets: 'Sheets',
    others: 'Others',
    links: 'Links',
    upload: 'Upload',
    addLink: 'Add link',
    newFolder: 'New folder',
    folderItems: '{n} items',
    empty: 'No files yet',
    emptyBody:
      'Upload documents, photos and sheets, or add a link, and choose who can see each one.',
    emptyFolder: 'This folder is empty',
    noMatches: 'Nothing matches',
    open: 'Open',
    rename: 'Rename',
    editLink: 'Edit link',
    whoSees: 'Who can see',
    openFailed: 'Could not open this file. Try again.',
    uploadFailed: 'Could not upload this file. Try again.',
    tooBig: 'This file is over 25 MB.',
    badType:
      'This kind of file cannot be uploaded. Use PDF, Word, Excel, PowerPoint, a photo, text or zip.',
    storageFull: 'Business storage is full. The owner can add more in Settings.',
    saveFailed: 'Could not save. Try again.',
    linkName: 'Name',
    linkUrl: 'Link (https://…)',
    linkUrlBad: 'Enter a web address starting with http or https.',
    folderName: 'Folder name',
    fileName: 'Name',
    visEveryone: 'Everyone',
    visManagers: 'Managers and owners',
    visOwners: 'Only owners',
    visEveryoneHint: 'All members of the business',
    visManagersHint: 'Hidden from employees',
    visOwnersHint: 'Hidden from managers and employees',
    deleteFolderTitle: 'Delete folder “{name}”?',
    deleteFolderBody: 'Everything inside it is deleted too.',
    deleteFileTitle: 'Delete “{name}”?',
    deleteFileBody: 'It is removed for everyone.',
    uploading: 'Uploading…',
    allFiles: 'All files',
    listView: 'List view',
    gridView: 'Grid view',
    more: 'More',
  },
  companyDetails: {
    title: 'Business details',
    vendorDetails: 'Vendor details',
    myDetails: 'My details',
    accountName: 'Account name',
    accountNumber: 'Account number',
    ifsc: 'IFSC',
    upi: 'UPI ID',
    address: 'Address',
    phone: 'Phone',
    email: 'Email',
    gstin: 'GSTIN',
    pan: 'PAN',
    note: 'Note',
    copied: 'Copied',
    shareAsText: 'Share as text',
    edit: 'Edit',
    addDetails: 'Add details',
    empty: 'No details added yet',
    reveal: 'Show full value',
    hide: 'Hide value',
    updatedAgo: 'Updated {when}{name}',
    updated: 'Updated',
    bankChanged: 'Bank details changed on {date} — confirm by phone before paying',
    noted: 'Noted',
    save: 'Save',
    invalidField: 'Enter a valid {field}',
    saveFailed: 'Could not save details',
    bank: 'Bank',
    contact: 'Contact',
    subtitle: 'Manage your business information and settings.',
    active: 'Active',
    companyInfo: 'Business information',
    legalName: 'Legal name',
    addMore: 'Add more details',
    peopleAccess: 'People & access',
    teamMembers: 'Team members',
    businessSetup: 'Business setup',
    billing: 'Billing & payments',
    billingSub: 'Payments, bills and statements',
    preferences: 'Preferences',
    preferencesSub: 'Notifications, currency and more',
  },
  hhome: {
    sharedNote: 'Only people in this group can see this',
    tabOverview: 'Overview',
    tabBills: 'Bills',
    tabUpcoming: 'Upcoming',
    tabIncome: 'Income',
    thisMonth: 'This month',
    spent: 'Spent',
    income: 'Income',
    left: 'Left',
    vsLast: 'vs last month',
    addExpense: 'Add expense',
    addBill: 'Add bill',
    addIncome: 'Add income',
    upcomingTitle: 'Upcoming',
    upcomingEmpty: 'Nothing due in the next 30 days.',
    markPaid: 'Mark paid',
    recentTitle: 'Recent expenses',
    noExpenses: 'No expenses yet this month.',
    allExpenses: 'All expenses',
    billsTotal: '{amount} a month in fixed bills',
    billsEmpty: 'No bills yet',
    billsEmptyHint:
      'Rent, electricity, Wi-Fi, school fees. Add them once and see what each month needs.',
    addBillRow: 'Add a bill',
    dayEvery: 'day {day} every month',
    billOptions: 'Options for {name}',
    incomeTotal: '{amount} a month planned',
    incomeEmpty: 'No income planned yet',
    incomeEmptyHint:
      'Add each person’s salary, pension or pocket money to see what is left each month.',
    addIncomeRow: 'Add income',
    incomeNote: 'A plan only. It never changes who owes whom.',
    kindSalary: 'Salary',
    kindPension: 'Pension',
    kindBusiness: 'Business',
    kindRent: 'Rent',
    kindOther: 'Other',
    incomeNewTitle: 'Add income',
    incomeEditTitle: 'Edit income',
    whoQ: 'Income received by',
    labelQ: 'Income type',
    labelPlaceholder: 'Salary',
    amountQ: 'Monthly income',
    dayQ: 'Payday',
    incomeNameQ: 'Income name',
    paydayEvery: '{day} of every month',
    saveIncome: 'Save income',
    removeIncome: 'Remove this income',
    addMember: 'Add family member',
    memberName: 'Name',
    memberHint: 'They can join later and take over their profile.',
    memberAdd: 'Add',
    relPartner: 'Partner',
    relFather: 'Father',
    relMother: 'Mother',
    relSon: 'Son',
    relDaughter: 'Daughter',
    relOther: 'Other',
    pickTitle: 'Add bills',
    pickSub: 'Tap everything your home pays for.',
    pickNext: 'Next',
    pickDetails: 'Amounts and dates',
    pickWho: 'Who pays',
    pickDay: 'Day of the month',
    estimateNote: 'A monthly estimate. Saved as a budget, not a bill.',
    perQuarter: 'every 3 months',
    perYear: 'every year',
    pickSave: { one: 'Add {n} bill', other: 'Add {n} bills' },
    pickNeed: 'Add an amount for each one.',
    pickOne: 'Pick at least one bill to continue.',
    presets: {
      rent: 'Rent',
      home_loan: 'Home loan payment',
      electricity: 'Electricity',
      water: 'Water',
      gas: 'Gas',
      internet: 'Internet',
      mobile: 'Mobile',
      streaming: 'Streaming',
      building_fees: 'Building fees',
      household_help: 'Household help',
      childcare_school: 'Childcare / school',
      groceries: 'Groceries',
      fuel: 'Fuel',
      insurance: 'Insurance',
      investment_contribution: 'Investment contribution',
      milk: 'Milk',
      emi: 'EMI',
      maid_cook_driver: 'Maid / cook / driver',
      ott: 'OTT',
      petrol: 'Petrol',
      society_maintenance: 'Society maintenance',
      hoa: 'HOA',
      fuel_gas: 'Gasoline',
      council_tax: 'Council tax',
      service_charge: 'Service charge',
      strata: 'Strata',
      rates: 'Rates',
      dewa: 'DEWA',
      chiller: 'Chiller',
    },
  },
  household: {
    splitTitle: 'Track who owes whom',
    shareTitle: 'Keep one shared pot',
    shareBody: 'Nobody owes anybody here.',
    settingsTitle: 'Shared pot',
    openBalancesNote: 'Open balances stay until settled.',
    adminOnly: 'Only an admin can change this.',
    ourMonth: 'Our {month}',
    ofBudget: 'of {amount} budget',
    noBudget: 'Set a monthly budget',
    leftOnTrack: '{amount} left · on track',
    overBy: '{amount} over',
    whoPaid: 'Who paid',
    whoPaidA11y: 'See who paid',
    billPays: '{name} pays · {when}',
    billPaysYou: 'You pay · {when}',
    everyWeek: 'every week',
    everyTwoWeeks: 'every 2 weeks',
    twiceMonth: 'twice a month',
    everyMonths: 'every {n} months',
    everyYear: 'every year',
    billsTitle: 'Shared bills',
    budgetTitle: 'Household budget',
    budgetMonthly: 'Monthly budget',
    budgetHint: 'What the household plans to spend each month.',
    budgetSpent: '{spent} of {budget} spent this month',
    budgetSave: 'Save',
    budgetClear: 'Remove budget',
    budgetMenu: 'Budget',
    splitThisOne: 'Split this one',
    splitThisOneHint: 'Paid from the shared pot. Nobody owes anybody.',
    reminderAhead: '{bill} is due in 3 days',
    reminderToday: '{bill} is due today',
    reminderBody: '{amount} · {group}',
    moveKeep: 'Keep private',
    movePrivacy: 'Your Personal stays private. Your partner can’t see it.',
    moveFailed: 'Could not move this. Nothing was changed.',
    moveReceiptFailed: 'Couldn’t move the receipt. Your entry is still here.',
    moveReceiptRetry: 'Try again',
    moveWithoutReceipt: 'Move without receipt',
    switched: 'Now sharing one pot',
  },
  groupRecurring: {
    title: 'Repeating',
    sub: 'Rent, bills and anything else that comes round on a schedule. Each one is added on its date, for everyone.',
    empty: 'Nothing repeating yet',
    emptyHint: 'Add an expense and turn on Repeat.',
    repeat: 'Repeat',
    never: 'Does not repeat',
    startsNext: 'Starts {date}',
    ends: 'Ends',
    endsNever: 'Never',
    endsOn: 'Ends {date}',
    pickEnd: 'Pick an end date',
    next: 'Next {date}',
    lastAdded: 'Last added {date}',
    paused: 'Paused',
    ended: 'Ended',
    pause: 'Pause',
    resume: 'Resume',
    stop: 'Stop repeating',
    stopTitle: 'Stop "{name}"?',
    stopBody: 'No more will be added. Expenses already added stay. This cannot be undone.',
    edit: 'Edit',
    editTitle: 'Edit repeating expense',
    editHint: 'Changes apply to future ones. Expenses already added stay as they are.',
    save: 'Save',
    amountLabel: 'Amount',
    addedToast: 'Repeats {freq} from {date}',
    couldNotSave: "Couldn't update. Try again.",
    rowCount: 'Repeating ({n})',
    rowNone: 'Repeating',
    voiceDone: 'Will repeat monthly',
    offlineNote: "Saved. It will start once you're back online.",
    nextOn: 'Next on',
    notesLabel: 'Notes',
    severalPayers: 'Several people paid. Their shares follow the amount.',
    replacePayersTitle: 'Change who paid?',
    replacePayersBody: 'This replaces the several payers with one person.',
    replacePayersAction: 'Replace',
    splitKept:
      'This split keeps its saved amounts. To change it, stop this one and make a new one.',
    problemName: 'Give it a name.',
    problemAmount: 'Enter an amount.',
    problemPeople: 'Pick who it is split with.',
    problemPayers: 'The payers do not add up to the amount.',
    problemSplit: 'The split does not add up to the amount.',
    problemDates: 'Check the dates: the end cannot be before the start.',
    currencyNote: 'Currency stays {currency}.',
  },
  inline: {
    close: 'Close',
    groupLabel: 'Group',
    peopleLabel: 'People',
    you: 'You',
    needSomeone: 'Pick at least one person.',
    peopleCount: '{count} sharing',
    retry: 'Try again',
    splitTitle: 'Split {amount}',
    splitConfirm: 'Split',
    tripTitle: 'Move to the trip',
    tripConfirm: 'Move here',
    attendanceTitle: 'Who was there?',
    attendanceSave: 'Save',
    attendanceDone: 'Updated who was there ✓',
    movedDone: 'Moved to {group} ✓',
    splitDone: 'Split with {names} ✓',
    itemizeTitle: 'Split by item',
    itemizeHint: 'Tap who had each item.',
    itemChipA11y: '{name} had {item}',
    everyone: 'Everyone',
    everyoneA11y: 'Everyone shared {item}',
    itemizeCharges: 'Tax and extras {amount} are shared by what each person had.',
    itemizeLeft: '{count} left to assign',
    itemizeSave: 'Save split',
    itemizeDone: 'Split by item ✓',
    receiptThumb: 'Receipt photo',
    attaching: 'Attaching…',
    attached: 'Attached ✓',
    attachFailed: "Couldn't attach the receipt.",
    removeReceipt: 'Remove',
    removeFailed: "Couldn't remove the receipt.",
    receiptDone: 'Receipt attached ✓',
    loanSharing: 'Sharing with {name}…',
    loanShared: 'Shared with {name} ✓ They can see it and settle it.',
    loanShareFailed: "Loan saved, but couldn't share it with {name}.",
    settleTitle: 'Settle up',
    settleAllDone: 'All settled up ✓',
    settleRecorded: 'Payment recorded ✓',
    settleFailed: "Couldn't record the payment.",
    settleOthers: '{count} more between other people',
    owesYou: '{name} owes you {amount}',
    youOwe: 'You owe {name} {amount}',
    recordPayment: 'Record payment',
    recordA11y: 'Record payment, {name}, {amount}',
    showAll: 'Show all ({count})',
    showLess: 'Show less',
    noMatches: 'Nothing to show.',
  },
  followUps: {
    added: 'Added {amount} to {where} ✓',
    wherePersonal: 'Personal',
    skip: 'Skip',
    dontAsk: "Don't ask this again",
    done: 'Done',
    yes: 'Yes',
    no: 'No',
    working: 'Updating…',
    placeAsk: 'Where was this?',
    placeElse: 'Somewhere else',
    receiptAsk: "Got a receipt? I'll keep it with the expense.",
    receiptScan: 'Scan',
    receiptPick: 'Pick photo',
    splitByItem: 'Split by item',
    splitAsk: 'Split it with anyone? You usually split {category} with {name}.',
    splitSomeone: 'Someone else',
    paymentAsk: 'How did you pay?',
    payCash: 'Cash',
    payUpi: 'UPI',
    payCard: 'Card',
    payCredit: 'Credit card',
    payDebit: 'Debit card',
    tripAsk: 'Was this for {trip}?',
    tripMove: 'Move to {trip}',
    tripNo: 'No, personal',
    attendanceAsk: 'Was everyone there?',
    attendanceEveryone: 'Everyone',
    attendancePick: 'Pick people',
    payerAsk: 'Did {name} pay for this?',
    payerYes: '{name} paid',
    payerNo: 'No, I did',
    recurringAsk: 'This looks monthly — repeat it every month?',
    recurringYes: 'Repeat monthly',
    duplicateAsk: '{name} already added {amount} “{description}” — same bill?',
    duplicateSame: 'Same, remove mine',
    duplicateDifferent: 'Different',
    currencyAsk: 'Was this in {currency}?',
    currencyKeep: 'Keep {currency}',
    categoryAsk: 'What kind of spend was this?',
    dateAsk: 'Was this yesterday?',
    dateYes: 'Yes, yesterday',
    dateNo: 'No, today',
    lendAsk: 'Should {name} pay you back?',
    lendYes: 'Yes, {name} owes me',
    lendNo: 'No, it was a gift',
    lendShare: 'Yes, and show it to {name}',
    wrapupAsk: '{trip} looks finished. Settle up now?',
    wrapupYes: 'Settle up',
    wrapupNo: 'Not yet',
    workAsk: 'Claim this from work?',
    workYes: 'Yes, tag it',
    saved: 'Saved ✓',
    savedWith: 'Saved with {items}',
    itemPlace: 'place',
    itemPayment: 'payment method',
    itemCategory: 'category',
    itemDate: 'date',
    itemPayer: 'payer',
    itemCurrency: 'currency',
    itemRecurring: 'monthly repeat',
    itemLend: 'loan',
    itemWork: 'work tag',
    removedDuplicate: 'Removed the duplicate',
    handedOff: 'Opened it for you',
    gotIt: 'Got it',
    couldNotUse: "I couldn't use that",
    listening: 'Listening…',
    stopListening: 'Done speaking',
    transcribing: 'Working it out…',
    micDenied: 'Microphone is off. Type your answer instead.',
    noSpeech: "Didn't catch that. Tap the mic to try again.",
    voiceFailed: "Couldn't hear that. Tap the mic to try again.",
    turnsUsed: "That's all the questions for this expense. Pick a choice.",
    couldNotSave: "Couldn't save that. Try again?",
    reimbursableRow: 'Work claim',
    reimbursableTag: 'Work',
    settingsRow: 'Follow-up questions',
    settingsHint: 'After the assistant adds an expense, it may ask a short question about it',
    resetRow: 'Ask muted questions again',
    resetHint: { one: '{n} muted', other: '{n} muted' },
    resetDone: 'Muted questions will be asked again',
    typingOffline: 'Typing needs a connection',
  },
  voiceScreen: {
    askSomethingElse: 'Ask something else',
    askSubtitle: 'Ask anything about your expenses',
    biggestExpense: 'Biggest expense',
    showMoreRows: 'Show {n} more',
    totalIs: 'Total {amount}',
    sortByAmount: 'Sort by amount',
    sortByDate: 'Sort by date',
    askWhoOwes: 'Who owes me?',
    askWhoIOwe: 'Who do I owe?',
    headline: 'Just say it naturally',
    subline: 'I’ll understand and organize it for you.',
    statusReady: 'Tap and speak',
    statusStarting: 'Getting the mic ready…',
    statusListening: "Stop talking and it's added",
    statusProcessing: 'Understanding your expense…',
    statusNoSpeech: 'Couldn’t hear that',
    statusNoAmount: 'Heard you, but no amount',
    statusQuestion: 'That’s a question. Watch a short video or go Pro to ask Waves.',
    statusPermission: 'Microphone access needed',
    statusError: 'Something went wrong',
    statusExpenseReady: 'Expense ready',
    statusCheck: 'Check one detail',
    statusSaving: 'Adding…',
    statusSaved: 'Added',
    micStart: 'Start listening',
    micStop: 'Stop listening',
    micRetry: 'Try again',
    micBusy: 'Working on it',
    hearing: 'Hearing',
    youSaid: 'You said',
    editHeard: 'Edit text',
    suggestionsTitle: 'Try saying something like:',
    category: 'Category',
    splitWith: 'Split with',
    justYou: 'Just you',
    addExpense: 'Add expense',
    retry: 'Try again',
    openSettings: 'Open settings',
    permissionBody: 'Allow microphone access to speak an expense, or type it instead.',
    date: 'Date',
    savedTitle: 'Added',
    savedTo: 'Added to {where}',
    savedForLater: 'Saved for later in Unassigned',
    stripSpeak: 'Speak',
    stripAdded: 'Done',
    stripSaved: 'Saved',
    addedEmpty: 'Nothing added yet. Speak an expense to see it here.',
    added: 'Added',
    splitEqually: 'split equally',
    youPaid: 'you paid',
    chipGroup: 'Group',
    chipSplit: 'Split',
    chipReceipt: '+ Receipt',
    chipNote: '+ Note',
    unclearTitle: 'Saved to finish later',
    unclearQuestion: 'How much was it? (optional)',
    unclearPlaceholder: 'Amount',
    unclearDrafts: "It's in your drafts on Home",
    savedSettled: 'Settled up with {name}',
    savedReminded: 'Reminder sent to {name}',
    savedMembers: 'Added {name} to {group}',
    addAnother: 'Add another',
    nothingToDelete:
      'Nothing added in this session to delete. To delete an older expense, open it.',
    done: 'Done',
    splitEquallyWith: 'Split equally with: {names}',
    paidByName: 'Paid by {name}',
    paidByLabel: 'Paid by',
    splitLabel: 'Split',
    equallyPeople: 'Equally · {count} people',
    sharesPeople: 'By shares · {count} people',
    percentPeople: 'By % · {count} people',
    amountsPeople: 'By amounts · {count} people',
    payersPeople: '{count} people',
    splitDifferently: 'Split differently',
    splitSheetSubtitle: 'Choose members and how to split',
    totalAmount: 'Total amount',
    splitEquallyTitle: 'Split equally',
    splitByAmount: 'Split by amount',
    splitByPercentage: 'Split by percentage',
    eachShare: '{amount} each',
    selectMembers: 'Select members',
    membersSelected: '{chosen} of {total} selected',
    splitType: 'Split type',
    byAmount: 'By amount',
    byPercentage: 'By percentage',
    payerChip: 'Payer',
    nextExpense: 'Next: {name}',
    expensesTitle: 'Expenses ({count})',
    editAll: 'Edit all',
    doneEditing: 'Done',
    totalLabel: 'Total',
    splitMenu: 'Split',
    splitCustom: 'Custom',
    saveToGroup: 'Save to group',
    includeExpense: 'Include {name}',
    adToCreateGroup: 'Watch the ad to create the group.',
    whichPerson: 'Which {name}?',
    details: 'Details',
    addAll: 'Add all',
    actCreateGroup: 'Create group',
    actRecordPayment: 'Record payment',
    actRemind: 'Send reminder',
    actAddPerson: 'Add person',
    actSave: 'Save',
    actNone: 'Nothing to do yet',
    replyCreateGroup: "I'll create {name} with {names}, in {currency}.",
    replyCreateGroupSolo: "I'll create {name}, in {currency}.",
    replyOne: "Here's what I'll do:",
    replyAnd: 'and',
    doneGroup: 'Done — {name} is ready.',
    doneExpense: 'Done — expense added.',
    donePayment: 'Done — payment recorded.',
    doneGeneric: 'Done.',
    stepAddFirstExpense: 'Add first expense',
    personFrom: 'from {group}',
    personNew: 'new',
    personNewPerson: 'New person',
  },
  voice: {
    speakExpense: 'Speak an expense',
    micHint: 'Tap to open, or hold and talk',
    slideToCancel: 'Slide to cancel',
    actDoAll: { one: 'Do all {n}', other: 'Do all {n}' },
    replyMany: { one: "I'll do {n} thing:", other: "I'll do {n} things:" },
    doneMany: { one: 'Done — {n} thing done.', other: 'Done — {n} things done.' },
    answerCount: { one: '{n} expense', other: '{n} expenses' },
    heardSpan: 'Heard {word}, matched {name}. Tap to change',
    heardPick: 'Who is “{word}”?',
    title: 'Tell Waves',
    subtitle: 'Add expenses, create groups, settle up — just say it.',
    prompt: 'Say what you spent',
    example: 'e.g. “add 500 to Goa trip”',
    trySaying: 'Try saying…',
    tryGroup: '“Groceries {amount} to {group}”',
    trySplit: '“Dinner {amount} split with {a} and {b}”',
    tryJustMe: '“Coffee {amount}, just for me”',
    tripName: '{place} trip',
    tapToSpeak: 'Tap to speak',
    noAmount: 'Didn’t catch an amount',
    missedNothing: 'Didn’t catch that',
    tapToRetry: 'Tap to try again',
    tryAgain: 'Try again',
    chooseGroup: 'Which group?',
    heard: 'Heard: {note}',
    anExpense: 'Expense',
    noGroups: 'Make a group first, then speak an expense into it.',
    makeGroup: 'New group',
    unavailable: 'Speech isn’t available on this phone.',
    review: 'Review',
    saveTo: 'Save to',
    saveForLater: 'Save for later',
    saveHere: 'Save here',
    searchGroups: 'Search groups…',
    searchPeopleShort: 'Search people…',
    change: 'Change',
    newGroupNamed: 'New group “{name}”',
    thinking: 'Making sense of that…',
    save: { one: 'Save {n} expense', other: 'Save {n} expenses' },
    savedCount: { one: '{n} expense saved', other: '{n} expenses saved' },
    saveDraft: 'Save to inbox',
    draftNeedsAmounts: 'Enter an amount for each expense, or remove it, to keep this draft.',
    people: 'People',
    addPerson: 'Add a person',
    addPersonPlaceholder: 'Their name',
    groupsTab: 'Groups',
    peopleTab: 'People',
    justMe: 'Just me',
    searchPeople: 'Search or add a person',
    addNamed: 'Add “{name}”',
    noPeople: 'No people yet — type a name to add one.',
    confirmPeople: 'Save with these',
    selectPeople: 'Pick who this is with',
    autoAdding: 'Adding {amount} to {group}',
    autoCreating: 'Creating {name}',
    autoSettling: 'Settling {amount} with {name}',
    autoReminding: 'Reminding {name}',
    autoAddingPerson: 'Adding {name} to {group}',
    autoUndo: 'Undo',
    paidBy: 'Paid by',
    youLabel: 'You',
    splitExact: 'Exact · {names}',
    splitPercent: 'By percent · {names}',
    splitFullOn: 'All on {names}',
    whoPaid: 'Who paid?',
    whoUnknown: 'Who is “{name}”?',
    didYouMean: 'Did you mean {name}?',
    didYouMeanYes: 'Yes',
    whichOf: '{names} or {last}?',
    whichGroup: 'Which group did you mean?',
    noGroupNamed: 'No group called “{name}”. Choose one.',
    amountWhich: 'Was that {a} or {b}?',
    amountTotalOrEach: '{amount} total or {amount} each?',
    amountTotal: '{amount} total',
    amountEach: '{amount} each',
    whichDollars: 'US or Australian dollars?',
    usDollars: 'US dollars',
    audDollars: 'Australian dollars',
    needGroupForPayer: 'Choose a group to record that {name} paid.',
    needGroupForSplit: 'Choose a group to apply this split.',
    splitInvalid: 'This split does not add up. Choose who shares to split it equally.',
    autoConfirm: 'Confirm',
    ansTitle: 'Balance',
    ansTheyOweYou: '{name} owes you {amount}',
    ansYouOwe: 'You owe {name} {amount}',
    ansSettled: "You're settled up with {name}",
    owedTitle: "Here's what you're owed",
    oweTitle: "Here's what you owe",
    owedSubtitle: 'Across your groups',
    aiResult: '✦ AI result',
    owedTotal: "Total you're owed",
    oweTotal: 'Total you owe',
    owesYou: '{name} owes you',
    youOweName: 'You owe {name}',
    owesAmount: '{name} owes {amount}',
    youOweAmount: 'You owe {name} {amount}',
    nobodyOwes: 'Nobody owes you right now',
    youOweNobody: "You don't owe anyone right now",
    ansGroupOwed: 'In {group}, you are owed {amount}',
    ansGroupOwe: 'In {group}, you owe {amount}',
    ansGroupSettled: "You're all settled up in {group}",
    ansNoPerson: "Couldn't find {name}",
    sqSumAll: 'You spent {amount} {when}',
    sqSumCat: 'You spent {amount} on {category} {when}',
    sqNothingAll: 'Nothing spent {when}',
    sqNothingCat: 'Nothing on {category} {when}',
    sqBiggest: 'Biggest: {amount} {what} on {date}',
    sqCountAll: 'Expenses {when}: {count}',
    sqCountCat: 'Expenses on {category} {when}: {count}',
    sqBudgetLeft: '{left} left of your {limit} {category} budget {when}',
    sqBudgetOver: '{over} over your {limit} {category} budget {when}',
    sqNoBudgetCat: 'No {category} budget set',
    sqNoBudgetAny: 'No overall budget set',
    sqSetOne: 'Set one',
    sqOverall: 'overall',
    sqNoGroup: "Couldn't find a group called {group}",
    sqShow: 'Show in Spending',
    sqAnd: '{a} and {b}',
    sqInGroup: 'in {group}',
    sqWhenToday: 'today',
    sqWhenYesterday: 'yesterday',
    sqWhenThisWeek: 'this week',
    sqWhenLastWeek: 'last week',
    sqWhenThisMonth: 'this month',
    sqWhenLastMonth: 'last month',
    sqWhenThisYear: 'this year',
    sqWhenLastYear: 'last year',
    sqWhenLast7: 'in the last 7 days',
    sqWhenLast30: 'in the last 30 days',
    sqWhenInMonth: 'in {month}',
    sqWhenInYear: 'in {year}',
    sqWhenRange: 'from {from} to {to}',
    sqChipToday: 'Today',
    sqChipYesterday: 'Yesterday',
    sqChipThisWeek: 'This week',
    sqChipLastWeek: 'Last week',
    sqChipThisMonth: 'This month',
    sqChipLastMonth: 'Last month',
    sqChipThisYear: 'This year',
    sqChipLastYear: 'Last year',
    sqChipLast7: 'Last 7 days',
    sqChipLast30: 'Last 30 days',
    agentUnderstanding: 'Understanding…',
    agentHeard: 'Heard',
    agentEdit: 'Edit',
    agentDone: 'Done',
    agentCouldNotRun: "Couldn't do that. Try again.",
    agentProblem: "Couldn't match this to your people or groups.",
    agentAnswer: 'Answer',
    agentTypePlaceholder: 'Type your answer',
    agentTypeSend: 'Send answer',
    agentTypeMic: 'Answer by voice',
    agentOtherGroup: 'Another group',
    agentSearchGroups: 'Search your groups',
    agentNoGroupMatch: 'No group by that name',
    agentNothingToDo: 'Nothing to add from that. Try again.',
    agentQuotaLeft: '{percent}% of your advanced commands left this month',
    agentTrialQuotaLeft: '{percent}% of your Pro trial commands left',
    agentTrialQuotaLeftUntil: '{percent}% of your trial voice commands left · until {date}',
    confirmUnderstood: 'I understood this',
    confirmEditHint: 'You can edit if something looks wrong.',
    confirmEditAll: 'Edit all',
    confirmAmount: 'Amount',
    confirmPaidFor: 'Paid for',
    confirmJustMe: 'Just me',
    confirmWhichGroup: 'Which group is this for?',
    confirmNewGroup: 'Create new group',
    confirmOtherGroup: 'Other group',
    confirmChooseAll: 'Choose from all groups',
    confirmNote: 'Note (optional)',
    confirmNotePlaceholder: 'What was it for?',
    confirmAdd: 'Add expense',
    confirmClear: 'Clear',
    confirmPersonMissing: "{name} isn't in this group",
    confirmPickGroup: 'Pick a group to add this to',
    confirmNeedAmount: 'Enter an amount',
    confirmHeardNow: 'Heard just now',
    confirmGroupLabel: 'Group',
    confirmDescription: 'Description',
    confirmCategory: 'Category',
    confirmDate: 'Date',
    confirmNoteLabel: 'Note',
    confirmNoteHint: 'Add a note (optional)',
    confirmToday: 'Today',
    confirmYesterday: 'Yesterday',
    agentQuotaFallback: 'Advanced voice limit reached this month. Using basic voice.',
    agentAdd: 'Add {amount}',
    agentPaid: '{name} paid',
    agentYou: 'You',
    agentSplitEqual: 'split equally with {names}',
    agentNotSplit: 'not split',
    agentSplitExact: 'split by amounts: {parts}',
    agentSplitPercent: 'split by percent: {parts}',
    agentSplitShares: 'split by shares: {parts}',
    agentJustYou: 'Just for you',
    agentIncome: 'Income {amount}',
    agentBill: 'Bill {amount}',
    agentDue: 'Due {date}',
    agentSettle: '{from} paid {to} {amount}',
    agentRemind: 'Remind {name} to settle',
    agentCreateGroup: 'Create group {name}',
    agentWithPeople: 'with {names}',
    agentAddMember: 'Add {name} to {group}',
    agentUnknownGroup: 'Unknown group',
    agentUnknownPerson: 'Unknown person',
  },
  voiceRecorder: {
    row: 'Voice test recorder',
    rowHint: 'Record test sentences to help improve recognition',
    title: 'Voice test recorder',
    consentTitle: 'Before you start',
    consentBody:
      'You will read about 40 short sentences aloud. Each one is saved as an audio file on this phone only. Nothing is uploaded: the recordings leave this phone only if you choose Share recordings at the end. They are used only to improve how well Waves recognises names and amounts.',
    consentNames:
      'Some sentences use the names of people in your own groups, so the recordings and the list of sentences will contain those names. Share them only with the team running the test.',
    consentAgree: 'I understand, continue',
    labelField: 'Speaker label',
    labelPlaceholder: 'e.g. Vivek · Tamil · Bangalore',
    backgroundField: 'Language background (optional)',
    accentField: 'Accent (optional)',
    bgEnglish: 'English',
    bgTamil: 'Tamil',
    bgHindi: 'Hindi',
    bgArabic: 'Arabic',
    bgOther: 'Other',
    accentIndian: 'Indian',
    accentSouthIndian: 'South Indian',
    accentNorthIndian: 'North Indian',
    accentGulf: 'Gulf',
    accentBritish: 'British',
    accentAmerican: 'American',
    accentOther: 'Other',
    startSession: 'Start recording',
    resumeSession: 'Continue session',
    newSession: 'Start a new session',
    progress: '{n} / {total}',
    tapToRecord: 'Tap to record',
    tapToStop: 'Tap to stop',
    listening: 'Listening. Stops after 2 seconds of silence.',
    saving: 'Saving…',
    next: 'Next',
    reRecord: 'Re-record',
    skip: 'Skip',
    finish: 'Finish',
    allDone: 'All done. Thank you!',
    shareRecordings: 'Share recordings',
    deleteAll: 'Delete all recordings',
    deleteTitle: 'Delete all recordings?',
    deleteBody: 'Every recording on this phone is removed. This cannot be undone.',
    deleteConfirm: 'Delete',
    cancel: 'Cancel',
    sharing: 'Preparing…',
    shareUnavailable: 'Sharing is not available on this phone.',
    shareFailed: 'Could not share the recordings.',
    unavailable: 'This build cannot record audio.',
    micDenied: 'Microphone access is needed to record.',
    noSpeech: 'Nothing heard. Try again.',
    onDeviceOn: "This phone's own recogniser also transcribes each take, on the phone.",
    onDeviceOff: 'This phone cannot transcribe saved audio, so only the audio is kept.',
    saved: 'Saved',
    traps: 'Read the sentence exactly as written.',
  },
  credits: {
    sheetTitle: 'Voice credits',
    sheetLeft: '{n} credits left',
    sheetHelp: 'Use credits for AI voice commands like add, split, or settle expenses.',
    sheetWatch: 'Watch ad · Get {n} credits',
    sheetAdded: '+{n} credits added!',
    sheetBalance: 'You now have {n} credits.',
    sheetFull: 'Credits full',
    sheetFullBody: 'You have {n} of {max} credits. Use some, then watch again.',
    sheetGap: 'Next ad in a minute',
    sheetUnavailable: 'Ads unavailable right now',
    sheetRetry:
      'An ad blocker, VPN or Private DNS can stop ads loading. Turn it off for Waves, or try again later.',
    sheetPro: 'No ads · {n} voice commands/month',
    sheetProSubtitle: 'No ads and {n} voice commands a month',
    sheetVoice: '{n} voice commands per month',
    sheetPrice: 'Go Pro – {price}/month',
    sheetLater: 'Maybe later',
    sheetStatusEmpty: "You've used this month's free voice credits.",
    sheetWatchSub: 'Watch a short ad to get more voice credits now.',
    sheetStatusHas: 'Ready for your next voice command.',
    sheetMiniScans: '{n} scans',
    sheetMiniScansSub: 'every month',
    sheetMiniAds: 'No ads',
    sheetMiniAdsSub: 'on Pro',
    sheetMiniDevices: '{n} devices',
    sheetMiniDevicesSub: 'on one account',
    sheetContinue: 'Continue',
    title: 'Credits',
    balance: {
      one: 'You have {n} credit',
      other: 'You have {n} credits',
    },
    usedOne: 'Used {n} credit',
    used: 'Used {n} credits',
    offer: 'Watch a short ad to earn +{n} credits.',
    watch: 'Watch ad +{n}',
    tomorrow: 'Come back tomorrow',
    later: 'Try again later',
    full: 'Wallet full',
    unavailable: 'Ads unavailable',
    earn: 'Credits never expire. Watch one ad to earn credits. Monthly free uses come first.',
    voice: 'AI voice',
    scan: 'Receipt scan',
    export: 'Export',
    group: 'Additional group',
    price: {
      one: '{n} credit',
      other: '{n} credits',
    },
    yourCredits: 'Your Credits',
    yourCreditsHint: 'Use credits for AI voice, receipt scan, exports and more.',
    watchSub: 'Watch a short ad to get {n} credits',
    proSub: 'No ads, more credits',
    getPro: 'Get Pro',
    howUsed: 'How credits are used',
    learnMore: 'Learn more',
    voiceSub: 'Add expenses using voice',
    scanSub: 'Scan and extract details',
    exportSub: 'Export to CSV or Excel',
    groupSub: 'Create and manage extra groups',
    buyTitle: 'Get more credits',
    popular: 'Popular',
    buy: 'Buy',
    neverExpire: 'Credits never expire',
    neverExpireSub: 'Use anytime. Monthly free uses are applied first.',
    nextAt: 'You can watch the next ad after {time}.',
    paidNote: 'You’re on Pro, so there are no ads. Your credits stay in your wallet.',
    help: 'Help',
  },
  adGates: {
    title: 'Watch a short ad',
    groupBody: 'Then you can create this group.',
    exportBody: 'Then you can export.',
    watchBtn: 'Watch ad',
    proLink: 'Get Pro for no ads',
    failedTitle: 'Couldn’t load the ad',
    failedBody: 'Then try again.',
    groupRetryBtn: 'Retry ad to create group',
    exportRetryBtn: 'Retry ad to export',
    blockedTitle: 'The ad seems blocked',
    blockedBody: 'Turn off ad blocking or Private DNS.',
    creditOfferTitle: 'Get a free group or export',
    creditOfferBody: 'Watch a short ad to earn 1 credit.',
    creditUsedToast: 'Used 1 free credit',
    offlineCappedGroup: 'Connect to the internet to create this group',
    offlineCappedExport: 'Connect to the internet to export',
  },
  rewardedAds: {
    outOfCredits: 'Out of credits',
    watchShort: 'Watch a short ad (+{count})',
    goPro: 'Go Pro',
    balance: 'You have {n} credits',
    perAdVoice: 'Each ad gives {count} more AI voice commands.',
    watchWithCount: 'Watch ad (+{count} commands)',
    upgradeBody: 'Get unlimited voice commands, no ads and more.',
    dailyLimit: 'Daily ad limit reached — try tomorrow',
    adLabel: 'Ad',
    removeAds: 'Remove ads',
    voiceTitle: 'Watch a short ad for {count} more AI voice commands',
    scanTitle: 'Watch a short ad for {count} more receipt scans',
    voiceBody:
      "You've used this month's free AI voice commands. Watch one short ad to get more now, or continue with basic voice.",
    scanBody:
      "You have used this month's free receipt scans. Watch one short ad to get more now, or add the items by hand, which is always free.",
    watch: 'Watch ad',
    tryAgain: 'Try again',
    upgrade: 'Upgrade to Pro',
    notNow: 'Not now',
    done: 'Done',
    preparing: 'Getting an ad ready…',
    confirming: 'Adding your reward…',
    creditedVoice: '{count} more AI voice commands added',
    creditedScan: '{count} more receipt scans added',
    pending: 'Thanks for watching. Your reward is on its way and will show up in a moment.',
    closedEarly: 'The ad was closed before the end, so no reward this time.',
    noFill: 'No ad is available right now. Please try again in a little while.',
    offline: 'You are offline. Connect to the internet and try again.',
    consent: 'Ads are off because of your privacy choice.',
    unavailable: 'Ads are not available in this version of Waves.',
    error: 'The ad could not load. Please try again.',
    footnote: 'Ads are never personalized and never shown on the settle-up screen. Pro has none.',
    adChoicesRow: 'Ad choices',
    adChoicesHint: 'Your privacy choices for ads',
    adChoicesNone: 'There are no ad privacy choices to change where you are.',
  },
  voiceConsent: {
    title: "Use Waves' advanced voice?",
    subtitle: 'Turn your speech into an expense quickly and easily.',
    step1Title: '1. Voice to text',
    step1Body: 'Your voice is sent to Deepgram to turn it into text.',
    step2Title: '2. Understand the expense',
    step2Body:
      'The text, with your group and member names and balances, goes to a language model (currently Google Gemini or Anthropic Claude, via OpenRouter) to work out the expense.',
    step3Title: '3. Your privacy is protected',
    step3Body:
      "Waves doesn't store the recording, and Deepgram is told not to use it for training. OpenRouter only sends the text to providers that don't store it or train on it.",
    allow: 'Allow',
    notNow: 'Not now',
    learnMore: 'Learn more about how voice works and our privacy',
    row: 'Advanced voice',
    toggle: 'Allow cloud voice',
    languagesRow: 'Languages I speak',
    languagesHint: 'Mix them in one sentence. For Pro voice only.',
  },
  /** Corrections and undo after the assistant saves an expense. */
  corrections: {
    changedAmount: 'Changed to {amount}',
    changedDate: 'Dated {date}',
    changedName: 'Renamed to {name}',
    changedCurrency: 'Now in {currency}',
    changedGroup: 'Moved to {where}',
    changedPayer: '{name} paid',
    personalName: 'Personal',
    undo: 'Undo',
    restore: 'Restore',
    removed: 'Removed {amount} {description}',
    restored: 'Restored ✓',
    undone: 'Undone ✓',
    change: 'Change',
    unchanged: 'Nothing to change',
    couldNotUndo: "Couldn't undo that. Try again?",
    undoLoanSettled:
      "Some of this loan has already been repaid in the group, so it can't be undone here. Settle the rest instead.",
    couldNotChange: "Couldn't change that. Try again?",
    needsConnection: 'Typing needs a connection',
    couldNotUse: "I couldn't use that",
    undoA11y: 'Undo {amount} {description}',
    restoreA11y: 'Restore {amount} {description}',
    updated: 'Updated ✓',
  },
  notifications: {
    title: 'Notifications',
    importantTitle: 'Only the important stuff',
    pushSub: 'Get notified on this device for the things that matter.',
    emailSub: 'Receive important updates in your inbox.',
    neverSpam:
      'Waves never emails you about routine expense activity. Only the six things you would actually want in your inbox, each unsubscribable on its own.',
    onThisPhone: 'Notifications on this phone',
    offOnPhone: 'Notifications are off on this phone',
    permissionOn:
      'This device is registered. Everything below still lands in your inbox whether or not a push gets through.',
    permissionOff:
      'Your phone is blocking them. Turn them back on in system settings for Waves — the inbox still has everything either way.',
    permissionUnset: 'Waves will only ask once, and only for the things you switch on below.',
    granted: 'On',
    denied: 'Off',
    undetermined: 'Not set',
    asking: 'Asking…',
    turnOn: 'Turn on notifications',
    pushSection: 'Push',
    involvesMe: 'Only what involves me',
    involvesMeBody:
      'Push when you owe, are owed, or are mentioned — not for every expense in every group.',
    settlementRequests: 'Settlement confirmations',
    settlementRequestsBody: 'When someone says they paid you, so your balance stays right.',
    nudges: 'Reminders',
    nudgesBody: 'A friendly nudge about money owed. At most one per person per day.',
    digest: 'Daily group summary',
    digestBody: 'Everything else, batched into one notification a day instead of a stream.',
    companyUpdates: 'Business updates',
    companyUpdatesBody:
      'Leave, expenses, payments, tasks, calendar and complaints in your business.',
    emailSection: 'By email',
    emailAll: 'Email me at all',
    emailAllBody:
      'Settlements, reminders and the weekly summary. Security alerts about a new sign-in arrive whatever this says.',
    weeklyEmail: 'Weekly email digest',
    weeklyEmailBody: 'Your net balance and pending confirmations, once a week. Off by default.',
    rowOn: 'On',
    rowOff: 'Off',
    rowOffInPhone: 'Off in phone settings',
    failDenied: 'Not enabled — you can turn it on in your phone settings later.',
    failUnsupported:
      'This device cannot receive push notifications. Everything still lands in Activity.',
    failNotSignedIn: 'Sign in first, so we know which phone is yours.',
    failNotConfigured:
      'Push is not set up in this build of Waves. Nothing you did — everything still lands in Activity.',
    failSaveFailed: 'Could not save this phone. Check your connection and try again.',
    footnote:
      'Email delivery is still to come. Everything here is also in your inbox, which is the record of what Waves has told you whether or not a notification arrived.',
    localSection: 'From this phone',
    savedForLater: 'Expenses saved for later',
    savedForLaterBody:
      'If one is still waiting for a group a day later, this phone reminds you in the evening. On a day you have not opened Waves at all, it asks instead whether anything needs splitting. Once a day at most, and only ever one of the two.',
    planBills: 'Bill reminders',
    planBillsBody: 'The evening before a bill of yours goes out.',
    planRecap: 'Weekly and monthly recap',
    planRecapBody: 'Sunday evening, and on the 1st of each month.',
    planDaily: 'Daily amount left',
    planDailyBody: 'A morning note with what is left for today.',
    plan: {
      title: 'Your plan',
      bill: '{name} of {amount} goes out tomorrow.',
      billCovered: "You're covered.",
      billHidden: 'A bill goes out tomorrow.',
      weekLess: 'Your week: {spent} spent, {delta} less than usual. Tap to see.',
      weekMore: 'Your week: {spent} spent, {delta} more than usual. Tap to see.',
      weekPlain: 'Your week: {spent} spent. Tap to see.',
      weekHidden: 'Your week is ready. Tap to see.',
      monthLeft: '{month} closed with {amount} left over.',
      monthOver: '{month} closed {amount} over your income.',
      monthHidden: 'Your month is ready. Tap to see.',
      daily: "{amount} left for today. You're on plan.",
      dailyHidden: 'Your plan for today is ready.',
      forecast: 'Add a few more expenses and your income so Waves can plan ahead for you.',
    },
  },
  phonePrompt: {
    title: 'Add your phone number',
    body: 'Friends find you on Waves by your number, so adding it is the quickest way into their groups. It is only used to find you and to sign in, and it is never shown to anyone.',
    discoveryHint: 'So friends can find you on Waves',
    add: 'Add phone number',
    later: 'Later',
    sendCode: 'Send code',
    codeSent: 'Enter the six-digit code we texted to {phone}',
    didntReceive: 'Didn’t receive the code?',
    retry: 'Retry',
    retryIn: 'Retry ({time})',
    confirm: 'Confirm',
    changeNumber: 'Change number',
    done: 'You are all set. Friends can now find you by your number.',
    doneAction: 'Done',
  },
  storeUpdate: {
    available: 'A new version is available',
    downloading: 'Downloading…',
    readyTitle: 'Update downloaded',
    ready: 'Restart to finish.',
    downloadingAction: 'Downloading',
    restart: 'Restart',
    notNow: 'Not now',
  },
  contact: {
    unlink: 'Unlink',
    unlinkPhoneTitle: 'Unlink this number?',
    unlinkPhoneBody:
      "You won't be able to sign in with it, and people won't find you by it. You can add a new number 7 days after unlinking.",
    unlinkEmailTitle: 'Unlink this email?',
    unlinkEmailBody:
      "You won't be able to sign in with it. You can add a new email 7 days after unlinking.",
    unlinkFrom: 'You can unlink this from {date}',
    relinkFrom: 'You can add a new one from {date}',
    onlyWayIn: 'Your only way to sign in, so it stays linked',
    addAnother: 'Add a way to sign in',
    title: 'Your account',
    securityTitle: 'Sign in & security',
    securitySub: 'Manage how you sign in to your account.',
    linkedAccounts: 'Linked accounts',
    personalDetails: 'Personal details',
    signedIn: 'Signed in',
    guestBody:
      'Everything you have entered is already saved and yours. Adding an email or phone number is only so you can get back to it from another phone.',
    memberBody: 'This account is reachable from any device you sign in on.',
    email: 'Email',
    phone: 'Phone',
    alreadyAdded: 'Already added: {value}',
    emailAddress: 'Email address',
    phoneNumber: 'Phone number',
    emailPlaceholder: 'you@example.com',
    phonePlaceholder: '{code} {local}',
    codeEmailed: 'Enter the six-digit code we emailed you',
    codeTexted: 'Enter the six-digit code we texted you',
    verificationCode: 'Verification code',
    confirm: 'Confirm',
    sendCodeEmail: 'Send me a code',
    sendCodePhone: 'Text me a code',
    phoneErrors: {
      invalidNumber: 'That phone number does not look right. Check the country code and digits.',
      tooMany: 'Too many attempts. Please wait a while before asking for another code.',
      unavailable: "Text codes aren't available right now. Please try again later or use email.",
      network: 'No connection. Check your internet and try again.',
      invalidCode: 'That code is not right. Check it and try again.',
      expired: 'That code has expired. Ask for a new one.',
    },
    useDifferent: 'Use a different one',
    added: 'Added. You can sign in with it on another phone now.',
    signInMethodsTitle: 'Ways to sign in',
    signInMethodsBody: 'Link an account and you can sign in with it next time, on any phone.',
    link: 'Link',
    linkProvider: 'Link {provider}',
    linked: 'Linked',
    footnote:
      'Waves never asks for this to let you in, and never shares it with anyone in your groups. People see the name you choose, nothing else.',
    gateTitle: 'Keep your account to carry on',
    gateGroupBody:
      "You're in a group as a guest. Add an email, phone or provider to start or join more — everything you've entered stays with you.",
    gateExpiredBody:
      'Your guest trial has ended, so the app is read-only for now. Add a way to sign in to keep adding — your groups and expenses are all still here.',
    gateJoinBody:
      'Add an email or phone to create your account. Then we take you back to the invite and add you to the group. Everything you have so far stays with you.',
  },
  entry: {
    phonePlaceholder: 'Phone number',
    phoneNote: 'We’ll only use your number for verification and account security.',
    verifyPhoneTitle: 'Verify your phone',
    verifyPhoneBody:
      'We send a one-time code to this number to sign you in. No password to remember.',
    resendCode: 'Resend code',
    checkInboxTitle: 'Check your inbox',
    checkInboxBody:
      'We sent a confirmation link to {email}. Open it to finish setting up your account, then come back.',
    checkInboxBodyNoEmail:
      'We sent you a confirmation link. Open it to finish setting up your account, then come back.',
    linkResent: 'A new link is on its way.',
    notConfirmedYet: 'Not confirmed yet. Open the link in the email, then tap continue.',
    confirmedContinue: "I've confirmed — continue",
    resendLink: 'Resend the link',
    emailCodeTitle: 'Enter the code',
    emailCodeBody: 'Enter the 6-digit code we sent to {email}.',
    resendIn: 'Resend available in {seconds}s',
    resendLimit: 'That is the most codes we can send. Check your spam, or try again later.',
    changeEmail: 'Wrong email? Change it',
    guestIntroTitle: 'Start splitting with {app}',
    guestIntroBody:
      'No account needed to begin. Split bills, track who owes what, and settle up — set up your account later and nothing you added is lost.',
    agreeTerms: 'By continuing you agree to our {terms} and {privacy}.',
    termsWord: 'Terms',
    privacyWord: 'Privacy Policy',
    notifyTitle: 'Turn on notifications',
    notifyBody:
      "We'll let you know when someone adds an expense, settles up, or invites you to a group. No spam.",
    notifyEnable: 'Enable',
    notifyJoinBody: 'Get notified when someone adds an expense in {group}, or settles up.',
    notifyNotNow: 'Not now',
    clear: 'Clear',
    continueLabel: 'Continue',
  },
  tour: {
    badge: 'Tour',
    next: 'Next',
    done: 'Done',
    replay: 'Take a tour',
    introTitle: 'Welcome to Waves',
    introBody: 'A quick look at where things live — your balances, and the two ways to add.',
    balanceTitle: 'Your balances, up top',
    balanceBody: 'Swipe the deck to see what you owe and what you are owed, per currency.',
    groupTitle: 'Start a group',
    groupBody: 'Make a group for a trip, a flat, or a night out — then split from there.',
    expenseTitle: 'Add an expense',
    expenseBody: 'Type a spend by hand, or use the mic in the bar to just say it.',
    doneTitle: 'You are all set',
    doneBody: 'That is the tour. You can replay it any time from the menu.',
  },
  signIn: {
    chipRent: 'House Rent',
    chipTrip: 'Trip to Bali',
    chipDinner: 'Dinner',
    heroTagline: 'Trips, dinners, household bills and more — together, made simple.',
    orContinueWithCap: 'Or continue with',
    tagline: 'Waves · what is left over',
    splitAnything: 'Shared. Split.\nSorted.',
    welcomeBody:
      'No account needed to start — add one later and everything you have entered comes with you.',
    startNow: 'Start now',
    haveAccount: 'I already have an account',
    haveAccountPrompt: 'Have an account?',
    newHerePrompt: 'New to Waves?',
    welcomeBack: 'Welcome back',
    keepOnNextPhone: 'Keep this account on your next phone',
    guestAddWay: 'Add a way to sign in, so this account is still yours on your next phone.',
    signInHowever: 'Sign in however you set it up.',
    sendMeACode: 'Send me a code',
    useAPassword: 'Email or password',
    phoneNumber: 'Phone number',
    sendCode: 'Send code',
    codeSentTo: 'Code sent to {value}',
    enterCodeTitle: 'Enter the code',
    verify: 'Verify',
    differentNumber: 'Use a different number',
    identifier: 'Email or phone number',
    identifierPlaceholder: 'alex@example.com or {code}…',
    password: 'Password',
    passwordHint:
      'Eight characters or more. A phrase you will remember beats a puzzle you will not.',
    addToAccount: 'Add this to my account',
    createAccount: 'Create account',
    signInAction: 'Sign in',
    switchToSignIn: 'Already have an account? Sign in',
    switchToSignUp: 'New here? Create an account',
    continueGoogle: 'Continue with Google',
    signInGoogle: 'Sign in with Google',
    continueApple: 'Continue with Apple',
    signInApple: 'Sign in with Apple',
    orSignInWith: 'or sign in with',
    or: 'or',
    continueEmail: 'Continue with email',
    continuePhone: 'Continue with phone',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    continueGuest: 'Continue as guest',
    guestFootnote:
      'Everything you have already added stays exactly where it is. This only adds a way to sign back in.',
    passwordShort: 'At least 8 characters',
    emailAddress: 'Email address',
    emailMeACode: 'Email me a code',
    textMeACode: 'Text me a code',
    orContinueWith: 'or continue with',
    loginSubline: 'Pick up your groups where you left them.',
    signupSubline: 'Split your first bill in under a minute.',
    providerGoogle: 'Google',
    providerApple: 'Apple',
    providerPhone: 'Phone',
    providerEmail: 'Email',
    emailCodeSentTo: 'We emailed a code to {value}',
    resendCode: 'Resend code',
    resendIn: 'Resend in {s}s',
    usePasswordInstead: 'Use a password instead',
    enterEmailFirst: 'Enter your email first',
    enterEmailOrPhoneFirst: 'Enter your email or phone number first',
    couldNotSignIn: 'Could not sign in. Please try again.',
    phoneServerErrors: {
      tooMany: 'That is too many sign-in attempts today. Try again tomorrow.',
      alreadyUsed: 'That code has already been used. Ask for a new one.',
      notVerified: 'We could not verify that sign-in. Ask for a new code.',
      unavailable: 'Could not sign you in just now. Try again in a moment.',
      misconfigured: 'Phone sign-in is not switched on right now. Try email instead.',
      phoneTaken: 'That number is already on another Waves account.',
    },
    accountTakenTitle: 'This {provider} account already has Waves',
    accountTakenBody: 'Switch to it and the groups you joined as a guest are joined again, as you.',
    accountTakenNote: 'Anything you added as a guest stays with the guest account.',
    switchAccount: 'Switch account',
    stayGuest: 'Stay as guest',
    restartToMirror: 'Close and open Waves once to mirror the layout.',
    restartToUnmirror: 'Close and open Waves once to turn the layout back.',
  },
  tabs: {
    guestBanner: 'You are using Waves as a guest',
    guestBannerBody:
      'Nothing is missing — everything you enter is saved and yours. Add an email or phone number whenever you want to reach it from another phone.',
    guestDaysLeft: {
      one: '{n} day left as a guest — sign up to keep going after that.',
      other: '{n} days left as a guest — sign up to keep going after that.',
    },
    guestReadOnly: 'Your guest trial has ended — the app is read-only. Sign up to keep adding.',
    addYourDetails: 'Add your details',
    loadingGroups: 'Loading your groups…',
    noGroups: 'No groups yet',
    noGroupsBody:
      'Start one for a trip, a flat, or the two of you. Adding expenses is free and unlimited, forever.',
    activityEmptyBody:
      'Every expense, edit, deletion and settlement lands here — for everyone in the group.',
    quickActions: 'Quick actions',
    viewMore: 'View more',
    fromContacts: 'From contacts',
    addFromContacts: 'Add from contacts',
    addSomeone: 'Add someone',
    friendShort: 'Add people',
    noFriends: 'Your circle starts here',
    noFriendsBody:
      'Add the people you share costs with. They do not need the app — a name is enough to start.',
    searchFriends: 'Search friends',
    noFriendMatches: 'No friend matches that name',
    noFriendsInFilter: 'Nobody here',
    settledChip: 'Settled',
    allSquare: 'All square',
    allSquareBody: 'Nobody owes you and you owe nobody. New balances show up here.',
    owesYou: 'Owes you',
    youOweThem: 'You owe',
    owedToYouLabel: 'Owed to you',
    friendCount: { one: '{n} friend', other: '{n} friends' },
    overall: 'Overall',
    youAreOwed: 'You’re owed',
    nobodyOwesYou: 'Nobody owes you anything right now.',
    youAreNotBehind: 'All settled up — you owe nobody right now.',
    inOneGroup: 'in one group',
    acrossGroups: { one: 'across {n} group', other: 'across {n} groups' },
    moreCurrencies: { one: '+{n} more currency', other: '+{n} more currencies' },
    notJoined: 'Not joined',
    group: 'Group',
  },
  spaces: {
    personal: 'Personal',
    personalBody: 'Friends, groups & expenses',
    moneyBody: 'Your own money',
    family: 'Family',
    switchTitle: 'Switch space',
    switchBody: 'Choose where you want to work',
    switchedTo: 'Switched to {name}',
    createTitle: 'Create a new business',
    createBody: 'Set up a business and invite people',
    owner: 'Owner',
    manager: 'Manager',
    employee: 'Employee',
    vendor: 'Vendor',
    pillLabel: 'Switch space',
    pillSubtitle: 'Choose where you want to work',
    makeDefault: 'Make default for voice',
    removeDefault: 'Remove default',
    defaultTag: 'Default',
    activeTag: 'Active',
    newByVoice: 'New by voice',
    moveTo: 'Move to…',
    moveTitle: 'Move to another space',
    moveBody: 'Pick where this belongs. Amount, date, note and bill come along.',
    moveEmpty: 'There is no other space to move to.',
    movedTo: 'Moved to {name}',
    moveRetry: 'Could not move it yet. Nothing changed. Try again.',
    addedByVoice: {
      one: '{n} added by voice — tap to check or change it',
      other: '{n} added by voice — tap any one to check or change it',
    },
  },
  dashHero: {
    scanTitle: 'Snap a receipt',
    scanBody: 'Scan a bill and the items fill themselves in — split it in seconds.',
    scanCta: 'Scan',
    inviteTitle: 'Settle up together',
    inviteBody: 'Add the people you share costs with and keep everyone square.',
    inviteCta: 'Add a person',
    netOwed: 'Net receivable',
    netOwe: 'Net payable',
    owedToYou: 'Receivables',
    owedByYou: 'Payables',
    monthSpent: 'Monthly spend',
    hi: 'Hi, {name}',
    morning: 'Good morning',
    afternoon: 'Good afternoon',
    evening: 'Good evening',
    hideBalance: 'Hide balance',
    showBalance: 'Show balance',
  },
  deleteForm: {
    heroTitle: 'This cannot be undone',
    staysPill: 'Remains in your groups',
    subscriptionTitle: 'Your subscription keeps renewing',
    subscriptionBody:
      'Deleting your account does not cancel it. Cancel it in your app store first, or the store keeps charging you.',
    goesPill: 'Permanently deleted',
    cannotRecover: 'Your data will be permanently deleted and cannot be recovered.',
    statGroups: 'Groups you are in',
    balancesLoading: 'Checking your balances...',
    balancesError: 'Could not check your balances. You can still delete, but check Friends first.',
    statExpenses: 'Expenses that will stay',
    statSettlements: 'Settlements with your name',
    statUnsettled: 'Unsettled balance',
    statCurrencies: { one: '{n} currency', other: '{n} currencies' },
  },
  exportForm: {
    freeBadge: 'Free. A short ad may play first.',
    jsonSub: '(lossless)',
    csvSub: '(spreadsheet)',
    pdfSub: '(print friendly)',
    everything: 'Export everything',
    everythingSub: 'Every group you are in, with all its expenses',
    oneGroup: 'One group',
    oneGroupSub: 'Selected group only',
    includedTitle: 'What’s included?',
    includedBody:
      'All expenses, who paid, who owed, settlements with their per-expense allocations, and the full activity trail.',
    exportAction: 'Export data',
    pickGroup: 'Which group?',
  },
  receiving: {
    title: 'Receiving payments',
    subtitle: 'Choose how your friends can pay you',
    howSub: 'Add your payment details so friends can settle up with you easily.',
    change: 'Change',
    settlesWith: 'Settles with {rails}',
    other: 'Other',
  },
  departedExpenses: {
    all: 'All',
    adminOnly: 'Only an admin can do this.',
    offlineRetry: 'You are offline. Reconnect and try again.',
    youLent: 'You lent to {name}',
    youOwe: 'You owe {name}',
    selectAll: 'Select all ({n})',
    dateNewest: 'Date (newest)',
    dateOldest: 'Date (oldest)',
    amountSort: 'Amount',
    equalShare: 'Split equally · their share {amount}',
    customShare: 'Custom split · their share {amount}',
    paidBy: 'Paid by {name}',
    selectedShares: '{n} selected · {amount} of their shares',
    splitOthers: 'Split among others',
    expenseCount: { one: '{n} expense', other: '{n} expenses' },
    isOwed: {
      one: '{name} is owed {amount} across {n} expense',
      other: '{name} is owed {amount} across {n} expenses',
    },

    title: "{name}'s expenses",
    owed: {
      one: '{name} owes {amount} across {n} expense',
      other: '{name} owes {amount} across {n} expenses',
    },
    equal: { one: 'Split equally ({n}) · {amount}', other: 'Split equally ({n}) · {amount}' },
    perEach: '+{amount} each',
    splitAmong: { one: 'Split among the other {n}', other: 'Split among the other {n}' },
    custom: { one: 'Custom splits ({n})', other: 'Custom splits ({n})' },
    keep: 'Keep',
    shareEqually: 'Share equally',
    paid: {
      one: '{name} paid ({n}) · still owed {amount}',
      other: '{name} paid ({n}) · still owed {amount}',
    },
    settle: 'Settle up with {name}',
    confirm: { one: 'Confirm {n} change', other: 'Confirm {n} changes' },
    dialog:
      "Move {name}'s {amount} to the other {n} members? Each owes about {perEach} more. {name}'s balance becomes {balance}. You can undo this for 7 days from Activity.",
    onlyViewer: 'You’d take on {amount}',
    onlyViewerDialog:
      "You’d take on {amount}. {name}'s balance becomes {balance}. You can undo this for 7 days from Activity.",
    bannerTitle: '{name} left the group',
    decideFor: 'Decide for {name}',
    banner: {
      one: '{n} expense needs a decision',
      other: '{n} expenses need a decision',
    },
    decide: 'Decide',
    keepAsIs: 'Keep as is',
    offline: 'Connect to the internet to move these expenses.',
    memberRow: "{name}'s expenses",
    activity: {
      one: 'Split {n} expense after {name} left',
      other: 'Split {n} expenses after {name} left',
    },
    activityUndone: 'Undid split after {name} left',
    undo: 'Undo',
    modeTitle: "What should happen to {name}'s share?",
    otherWays: 'Other ways to split it',
    modeKeep: 'Keep as is',
    modeKeepHint: '{name} still owes it. Nothing changes.',
    modeShare: 'Split their part equally',
    modeShareHint: "Only {name}'s part is shared out evenly among the others on the bill.",
    modeProportion: 'Split their part in proportion',
    modeProportionHint:
      'The others take it on in the same ratio as their own shares. 50% and 30% become 62.5% and 37.5%.',
    modeEqual: 'Split the whole bill equally',
    modeEqualHint: 'Everyone left on the bill pays the same.',
    modeChange: 'Change how this bill is split',
    nobodyLeft: 'Nobody else is on this bill, so there is no one to give their part to.',
    previewDialog:
      "Re-split {name}'s bills like this? Afterwards: {status}. You can undo this for 7 days from Activity.\n\n{preview}",
    previewMore: '…and {n} more',
    resplitSub: {
      one: "Re-split {name}'s bills with the {n} person still in",
      other: "Re-split {name}'s bills among the {n} people still in",
    },
    resplitInfo: 'How re-splitting works',
    resplitInfoBody:
      "{name}'s part of each bill is shared out equally among the others still on it. Bills {name} paid are left alone. Nothing is deleted, and you can undo it.",
    settledBanner: '{name} will be fully settled ({amount})',
    stillOwes: '{name} will still owe {amount}',
    stillOwed: '{name} will still be owed {amount}',
    sumRe: 'Re-splitting',
    sumTotal: 'Total amount',
    sumYours: 'Your share',
    searchExpenses: 'Search expenses',
    totalLine: 'Total: {amount}',
    eachPill: '{amount} each',
    yourSharePill: 'your share {amount}',
    showAll: { one: 'Show all {n} expense', other: 'Show all {n} expenses' },
    undoNote: 'You can undo this for {days} days from Activity',
  },
  activityScreen: {
    anExpense: 'Expense',
    subtitle: 'Your recent transactions and updates',
    noneForFilter: 'Nothing here for this filter yet.',
    importedHeadline: { one: 'Imported {n} expense', other: 'Imported {n} expenses' },
    importedSentence: { one: '{who} imported {n} expense', other: '{who} imported {n} expenses' },
    importUndoneHeadline: 'Import undone',
    importUndoneSentence: '{who} undid an import',
    rentRecordedHeadline: 'Rent received {amount}',
    rentRecordedSentence: '{who} recorded rent received {amount}',
    group: {
      renamed: 'Renamed the group to {name}',
      nameCleared: 'Cleared the group name',
      description: 'Changed the description',
      type: 'Changed the group type to {type}',
      datesSet: 'Set the dates to {range}',
      datesCleared: 'Cleared the dates',
      tag: 'Changed the tag to {tag}',
      tagCleared: 'Cleared the tag',
      currency: 'Changed the currency to {code}',
      convertOn: 'Turned on Convert to {code}',
      convertOff: 'Turned off Convert',
      cover: 'Changed the cover',
      currencyAdded: 'Added {code}',
      currencyRemoved: 'Removed {code}',
      rateChanged: 'Changed the {code} rate',
      archived: 'Archived the group',
      unarchived: 'Unarchived the group',
      simplifyOn: 'Turned on Fewer repayments',
      simplifyOff: 'Turned off Fewer repayments',
      budget: 'Set the budget to {amount}',
      budgetCleared: 'Cleared the budget',
      stops: 'Changed the trip stops',
      families: 'Changed the subgroups',
      familiesSetup: 'Set up the subgroups',
      familiesAdded: 'Added a subgroup',
      familiesRemoved: 'Removed a subgroup',
      familiesCleared: 'Removed all subgroups',
      changed: 'Changed the group settings',
      memberAdded: 'Added {name}',
      memberRemoved: 'Removed {name}',
      memberLeft: 'Left the group',
      madeAdmin: 'Made {name} an admin',
      madeMember: 'Made {name} a member',
      claimed: 'Claimed their place',
      merged: 'Merged {name} into one person',
      sentence: '{who} {event}',
    },
  },
  newGroupForm: {
    title: 'Create a group',
    headerSub: 'Start a group and share expenses together',
    tagline: 'Split expenses with friends, family or colleagues — in just a few steps.',
    nameExample: 'e.g. Bali Trip',
    whatFor: 'What is this group for?',
    descriptionExample: 'e.g. Weekend getaway',
    addFriendsSub: 'Add people to start sharing expenses',
    addContacts: 'Add contacts',
    personPlaceholder: 'Add name',
    groupType: 'Group type',
    groupTypeSub: 'Choose a type to personalize your group',
    datesSub: 'Set your travel dates (optional)',
    budgetSub: 'Set a budget for better tracking',
    ratesSub: 'Choose the currency for this trip',
    tripCurrency: 'Trip currency',
    addCurrency: 'Add a currency',
    simplifySub: 'Automatically minimize the number of payments',
    suggested: 'Suggested',
    descriptionLabel: 'Description (optional)',
    optional: '(optional)',
    seeAll: 'See all',
    moreOptions: 'More options',
  },
  captureForm: {
    headerSub: 'Record your spending in a few seconds',
    category: 'Category',
    categorySub: 'What kind of expense?',
    paidWithSub: 'How did you pay?',
    groupSub: 'Split with others?',
    dateSub: 'When did you spend?',
    receiptSub: 'Take a photo or choose from gallery',
    browse: 'Browse',
    optional: '(optional)',
    addLocationSub: 'Use current or search',
    pickOnMapSub: 'Select from map',
    searchCurrency: 'Search currency or country',
    recentlyUsed: 'Recently used',
    allCurrencies: 'All currencies',
    noCurrencyMatch: 'No currency matches',
  },
  homeDash: {
    creditsTitle: 'Credits',
    getCredits: 'Get credits',
    creditOne: '{n} credit',
    creditMany: '{n} credits',
    creditReward: 'Get {n} credits',
    creditPro: 'No ads, {n} voice/month',
    totalOwed: 'Total you are owed',
    totalOwe: 'Total you owe',
    totalSettled: 'You are all settled up',
    downloadingGroups: 'Downloading your groups · {loaded} of {total}',
    spentThisMonth: 'You spent this month',
    vsLastMonth: 'vs last month',
    periodOverall: 'Overall',
    periodMonth: 'This month',
    youLent: 'You lent',
    youOwe: 'You owe',
    settleUp: 'Settle up',
    newGroup: 'New group',
    createGroup: 'Create a group',
    scanQrCode: 'Scan a QR code',
    joinLinkOrCode: 'Join with a link or code',
    addExpense: 'Add expense',
    reports: 'Reports',
    settleTitle: 'Settle up in',
    settleEmpty: "You're square everywhere",
    settleSubtitle: 'Pick a group to view balances and settle up.',
    settleSquareBody: 'No pending balances across your groups.',
    settleAllDone: "You're all settled!",
    settleAllDoneBody: 'No balances to settle right now.',
    settleCreate: 'Create group',
    settleScan: 'Scan & add bill',
    settleInvite: 'Invite members',
    settleMeta: '{members} · {when}',
    settleAllGroups: 'All',
    acrossGroups: { one: 'Across {n} group', other: 'Across {n} groups' },
    acrossPeople: { one: 'From {n} person', other: 'From {n} people' },
    toPeople: { one: 'To {n} person', other: 'To {n} people' },
    withPeople: 'With people',
    toCollect: 'To collect',
    toPay: 'To pay',
    allSettled: 'All settled',
    alsoOwed: 'Also owed {amount}',
    alsoOwe: 'Also owe {amount}',
  },
  tips: {
    label: 'Tip',
    action: 'Show me',
    voiceTitle: 'Add by voice',
    voiceBody: 'Tap the mic and just say it — “dinner 800, split with Ravi”.',
    splitTitle: 'Split your way',
    splitBody: 'Tap the split on any expense to change shares — it doesn’t have to be equal.',
    remindTitle: 'A gentle nudge',
    remindBody: 'Send a reminder to whoever owes you, straight from the balance.',
    offlineTitle: 'Works offline',
    offlineBody: 'Add expenses with no signal — they sync the moment you’re back.',
    scanTitle: 'Scan a receipt',
    scanBody: 'Snap a bill and Waves fills in the items for you.',
  },
  mergePeople: {
    entry: 'Merge people',
    title: 'Merge people',
    subtitle: 'Same person added twice? Combine them.',
    empty: 'No guests to merge — only people without a Waves account can be merged.',
    emptyTitle: 'Nobody to merge',
    backToFriends: 'Back to Friends',
    nameLabel: 'Name for the merged person',
    namePlaceholder: 'e.g. Alex',
    nameSuggested: 'Suggested from the person you have details for. Tap to change.',
    hasContact: 'You have their contact details',
    pendingTag: 'Waiting to sync',
    pendingBlocked:
      'Someone in this merge hasn’t reached the server yet. You can merge them once this device is back online.',
    contactAmbiguous: 'More than one guest is called {name}. Pick the right one below.',
    warningWho: 'Merging: {people}',
    showAllGuests: { one: 'Show 1 more', other: 'Show {n} more' },
    warningTitle: 'This can’t be undone',
    warningBody:
      'Their separate balances are combined into one person for good. There’s no way to split them back apart.',
    cta: 'Merge',
    selected: { one: '{n} person selected', other: '{n} people selected' },
    merged: 'Merged into {name}',
    errorTooFew: 'Pick at least two people to merge.',
    errorNotMergeable: 'You can only merge guests you share a group with.',
    errorNameRequired: 'Give the merged person a name.',
    errorNotSignedIn: 'You’re signed out. Sign in and try the merge again.',
    errorPhoneInvalid: 'Add the country code to that number, like {code}.',
    errorEmailInvalid: 'That doesn’t look like an email address.',
    errorGeneric: 'Could not merge. Please try again.',
    inviteSheetTitle: 'Invite to groups',
    inviteSheetBody:
      'Share a join link for each group. {name} taps it to join and claim their place.',
    inviteShare: 'Share',
    heroCaption: 'They’ll appear as one person on Friends.',
    peopleHeader: { one: '{n} person to merge', other: '{n} people to merge' },
    addPerson: 'Assign to a contact',
    assignedTo: 'Assigned to {name}',
    noMoreGuests:
      'Everyone you can merge is already added. Add someone from your contacts instead.',
    hint: 'Seeing the same guest in more than one group? Merge the duplicates into one person.',
    duplicates: { one: '{n} possible duplicate', other: '{n} possible duplicates' },
    mergeCount: { one: 'Merge {n} person', other: 'Merge {n} people' },
    likelyDuplicates: 'Likely duplicates',
    pickYourself: 'Or pick yourself',
    reasonSameName: 'Same name',
    reasonSamePhone: 'Same phone {phone}',
    reasonSameEmail: 'Same email {email}',
    reasonJoin: '{signal} · {groups}',
    groupCount: { one: '{n} group', other: '{n} groups' },
    mergeSetLabel: 'Merge {people}',
    picked: { one: '{n} picked', other: '{n} picked' },
    pickTwo: 'Pick 2 or more',
    searchLabel: 'Search people',
    searchPlaceholder: 'Name, phone or email',
    noMatches: 'No one matches that search.',
    keepWhichTitle: 'Keep which details?',
    keepWhichBody: 'Everyone picked becomes one person with these details.',
    otherName: 'Or type a name',
    keepName: 'Name',
    keepPhone: 'Phone',
    keepEmail: 'Email',
    noPhone: 'No phone',
    noEmail: 'No email',
    otherPhone: 'Or type a number',
    otherEmail: 'Or type an email',
    pickPeople: 'Pick who to merge',
  },
  groupMarks: {
    beach: 'Beach',
    mountain: 'Mountains',
    tent: 'Camping',
    plane: 'Flight',
    car: 'Road trip',
    boat: 'Boat',
    home: 'Home',
    building: 'Apartment',
    bed: 'Stay',
    key: 'Rent',
    receipt: 'Bills',
    coins: 'Savings',
    plate: 'Meals',
    pizza: 'Pizza',
    bowl: 'Takeaway',
    coffee: 'Coffee',
    cake: 'Birthday',
    drinks: 'Drinks',
    party: 'Party',
    gift: 'Gift',
    heart: 'Heart',
    ball: 'Sport',
    star: 'Favourite',
    people: 'Friends',
    bag: 'Shopping',
    gamepad: 'Game',
    more: 'Other',
  },
  /** The icon-and-colour sheet behind a group's mark (`components/CoverEmojiPicker.tsx`). */
  groupIconPicker: {
    categories: {
      travel: 'Travel',
      home: 'Home',
      food: 'Food & drink',
      events: 'Events',
      friends: 'Friends & family',
      work: 'Work',
      sport: 'Sport & fun',
      money: 'Money',
      other: 'Other',
    },
    colour: 'Colour',
    defaultColour: 'Default',
    searchPlaceholder: 'Search icons',
    noMatches: 'No icon matches that',
    quick: {
      food: 'Food',
      travel: 'Travel',
      home: 'Home',
      friends: 'Friends',
      shopping: 'Shopping',
      event: 'Event',
      car: 'Car',
      wallet: 'Wallet',
      game: 'Game',
      other: 'Other',
    },
    colours: {
      lilac: 'Lilac',
      pink: 'Pink',
      peach: 'Peach',
      coral: 'Coral',
      butter: 'Butter',
      mint: 'Mint',
      sage: 'Sage',
      sky: 'Sky',
      indigo: 'Indigo',
      teal: 'Teal',
      berry: 'Berry',
      slate: 'Slate',
      iris: 'Indigo',
      blue: 'Blue',
      aqua: 'Aqua',
      green: 'Green',
      yellow: 'Yellow',
      orange: 'Orange',
    },
  },
  groupPhoto: {
    paidHint: 'Group photos are a Pro feature. Pick an icon, or upgrade to add a photo.',
  },
  quickExpense: {
    notePlaceholder: 'Add a note (optional)',
    addReceipt: 'Add receipt',
    receiptShutter: 'Take photo',
    receiptFlash: 'Flash',
    receiptGallery: 'Choose from gallery',
    receiptCameraDenied: 'Camera access is off, so pick a photo instead',
    removeReceipt: 'Remove receipt',
    title: 'Quick expense',
    subtitle: 'Add an expense and split it with friends',
    category: 'Category',
    categoryOptional: '(optional)',
    moreCategories: 'More',
    splitLink: 'Split equally',
    where: 'Where does it go?',
    otherPlaces: 'Others',
    advanced: 'Advanced',
    advancedLong: 'Advanced — open the full form with what you have entered',
    save: 'Save',
    splitEqually: 'Split equally between {count} · You paid',
    justMe: 'Just me',
    noPlacesYet: 'Pick where this belongs',
    atGroupRate: "Counted at {group}'s own rate for {currency}.",
    keptInCurrency: 'Saved in {currency}. Add a rate to count it towards {group}.',
    keptForGroup: 'Kept for {group} — open it to say who paid and how it splits.',
    justMeHint: 'Goes to your private ledger — not split, and not shared with anyone.',
    onlyYouPersonal: 'Only you · Personal',
    saveDraft: 'Draft',
    saveDraftLong: 'Keep as a draft',
    stepUp: 'Add {amount}',
    stepDown: 'Take off {amount}',
    pickCurrency: 'Currency, {currency}',
    again: 'Again',
  },
  captures: {
    fromWatch: 'Watch',
    fromWidget: 'Widget',
    watchWaitingTitle: 'Your watch expense is waiting',
    watchWaitingBody: 'Open Waves to add it.',
    watching: 'Not checked yet',
    sectionReady: 'Ready',
    tabFound: 'Found for you',
    tabStatements: 'Statements',
    tabAdded: 'Added by you',
    amountUnknown: 'Amount?',
    heroWaiting: 'Waiting on you',
    heroCaughtUp: 'All caught up',
    dismissManyConfirm: {
      one: 'Take this off your list?',
      other: 'Take all {n} off your list?',
    },
    select: 'Select',
    sectionLook: 'Worth a look',
    readyCount: { one: '{n} ready', other: '{n} ready' },
    lookCount: { one: '{n} worth a look', other: '{n} worth a look' },
    whichGroup: 'Which group?',
    fileTo: 'Add to {name}',
    fileAllSuggested: 'File {n} as suggested',
    notAnExpense: 'Not an expense',
    notAnExpenseDone: 'Taken off your list',
    emptyTabTitle: 'Nothing to review here',
    emptyTabWaiting: {
      one: '{n} expense is waiting in {tab}.',
      other: '{n} expenses are waiting in {tab}.',
    },
    emptyTabShow: 'Show {tab}',
    nothingNeedsYou: 'Nothing needs you',
    filedThisWeek: {
      one: '{n} payment from this week is already in its group.',
      other: '{n} payments from this week are already in their groups.',
    },
    title: 'Review',
    captureCta: 'Save an expense',
    paidWith: 'Paid with',
    payCash: 'Cash',
    payCredit: 'Credit card',
    payDebit: 'Debit card',
    payForex: 'Forex',
    payUpi: 'UPI',
    paidNotSaid: 'Not said',
    group: 'Group',
    decideLater: 'Decide later',
    groupPickerTitle: 'Add to a group',
    groupPickerBody:
      "Picking a group takes you there to say who paid and how it's split. Decide later leaves it just like this.",
    justMeDropsPhoto: 'Just me keeps the amount, not the bill photo.',
    groupSectionCurrentTrip: 'Current trip',
    groupSectionRecent: 'Recently used',
    groupSectionAll: 'All groups',
    splitLaterHint: "You'll choose who splits this, and how, when you add it to a group.",
    currencyLabel: 'Currency',
    amountUp: 'Add to the amount',
    amountDown: 'Take off the amount',
    currencyPickerTitle: 'Choose currency',
    newTitle: 'Save an expense',
    editTitle: 'Edit expense',
    edit: 'Edit',
    emptyBody:
      'Catch a spend the moment it happens — the amount, a note, a photo of the bill — and choose which group it belongs to later.',
    emptyEmphasisLead: 'Catch a spend the moment it happens',
    heroSubtitle: 'Saved expenses waiting for a group',
    heroSubtitleSorted: 'Saved expenses to review',
    savedPersonal: 'Saved to Personal',
    savedReview: 'Saved to Review',
    savedNoPhoto: 'Saved. The photo could not be uploaded.',
    openSaved: 'Open',
    emptyEmphasisPhoto: 'a photo of the bill',
    amount: 'Amount',
    description: 'What was it?',
    descriptionPlaceholder: 'Coffee, taxi, groceries…',
    category: 'What for?',
    date: 'Date',
    receipt: 'Receipt',
    addReceipt: 'Add receipt',
    previewReceipt: 'Preview the attached bill',
    reading: 'Reading…',
    notSynced: 'Not synced yet',
    batchExpenses: { one: '{n} expense', other: '{n} expenses' },
    expandBatch: 'Show the expenses',
    collapseBatch: 'Hide the expenses',
    batchHint: 'Assign together, or open to handle each',
    deleteBatch: 'Delete these expenses',
    deleteBatchConfirm: {
      one: 'Delete this expense?',
      other: 'Delete all {n} expenses in this batch?',
    },
    assignBatch: 'Add these to a group',
    assignedBatch: {
      one: '{n} expense added to {name}',
      other: '{n} expenses added to {name}',
    },
    placedInPersonal: {
      one: '{n} expense saved to Just me',
      other: '{n} expenses saved to Just me',
    },
    assignBatchSomeFailed: {
      one: '{n} could not be added, and is still saved for later.',
      other: '{n} could not be added, and are still saved for later.',
    },
    assignBatchAlreadyDone: 'These were already added somewhere else',
    assign: 'Add to group',
    addTo: 'Add to {name}',
    assignTitle: 'Add to a group',
    assignEditExpense: 'Edit expense',
    assignEditExpenseFor: 'Edit {item}',
    assignSearch: 'Search groups',
    assignNew: 'New group',
    justMePersonal: 'Just me (Personal)',
    justMePersonalShort: 'Just me',
    assignNewBody: 'Create one and add this to it',
    assignNoMatch: 'No groups match',
    noGroups: 'You have no groups yet. Make one first, then assign this to it.',
    delete: 'Delete',
    moreActions: 'More actions',
    deleteConfirm: 'Delete this saved expense? The amount and any bill photo go with it.',
    unassigned: 'Saved for later',
    unassignedBody: {
      one: '{n} expense waiting to be added',
      other: '{n} expenses waiting to be added',
    },
    itemizedTitle: 'Itemized',
    itemCount: {
      one: '{n} item',
      other: '{n} items',
    },
    couldNotRead: "Couldn't read this bill — enter the amount yourself.",
    openingCamera: 'Opening camera…',
    savedOnDevice: 'Saved on this device',
    couldNotSave: "Couldn't save this — please try again in a moment.",
    save: 'Save',
    nudgeTitle: 'Waiting on you',
    nudgeBody: {
      one: '{n} expense still needs a group. Tap to add it.',
      other: '{n} expenses still need a group. Tap to add them.',
    },
    checkInTitle: 'Anything to split today?',
    checkInBody: 'Add it now — it is harder to remember on Sunday.',
    sortByLabel: 'Sort by: {option}',
    sortTitle: 'Sort by',
    sortNewest: 'Newest',
    sortOldest: 'Oldest',
    sortAmount: 'Amount',
  },
  location: {
    label: 'Location',
    pinnedOnMap: 'Pinned on map',
    add: 'Add location',
    adding: 'Getting location…',
    remove: 'Remove location',
    blocked: 'Location is off for Waves. Turn it on in Settings to add a place.',
    unavailable: "Couldn't get a location just now — please try again.",
    openSettings: 'Open Settings',
    openMap: 'Open in maps',
    adjust: 'Adjust on map',
    pick: 'Pick on map',
    pickerTitle: 'Choose location',
    pickerHint: 'Tap the map to move the pin',
    useCurrentLocation: 'Use my current location',
    usePlace: 'Use this place',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
  },
  tags: {
    manageTitle: 'Tags & categories',
    manageSubtitle: 'Make your own tags, and hide or reorder the built-in ones.',
    settingsRow: 'Tags & categories',
    newTag: 'New tag',
    editTag: 'Edit tag',
    namePlaceholder: 'e.g. Client dinner',
    iconLabel: 'Icon',
    colourLabel: 'Colour',
    yourTags: 'Your tags',
    builtinSection: 'Built-in',
    noCustomTags: 'No tags of your own yet. Make one to sort spending your way.',
    reorderHint: 'Press and hold the handle, then drag to reorder.',
    dragHandle: 'Drag to reorder',
    hide: 'Hide',
    show: 'Show',
    deleteConfirm: 'Delete this tag? Past expenses keep it; it just leaves the list.',
    saveTag: 'Save tag',
  },
  storage: {
    usedLabel: 'Storage used',
    perksTitle: 'Upgrade to unlock more',
    perkUnlimited: 'Unlimited storage',
    perkUnlimitedSub: 'Keep all your photos and receipts',
    perkBackup: 'Automatic backup',
    perkBackupSub: 'Your data is always safe',
    perkDevices: 'Access from all devices',
    perkDevicesSub: 'View your data anywhere',
    row: 'Storage usage',
    rowHint: 'Photos & receipts in the cloud',
    title: 'Storage usage',
    usedOfCap: '{used} of {cap}',
    percentUsed: '{percent}% used',
    freeBody: 'Free accounts can store up to {cap} of photos and receipts. Upgrade for unlimited.',
    unlimited: 'Unlimited',
    unlimitedBody: 'Your plan includes unlimited photo and receipt storage.',
    full: 'You\u2019ve reached your free storage limit.',
    notUploader: 'Only the person who added this receipt, or a group admin, can replace it.',
    upgrade: 'Upgrade for unlimited',
  },
  backup: {
    title: 'Backup',
    subtitle: 'Keep your Me ledger safe and get it back anytime.',
    benefitPrivate: 'Your data stays private',
    benefitEncrypted: 'Encrypted and secure',
    benefitRestore: 'Easy to restore anytime',
    trustPrivate: 'Private',
    trustEncrypted: 'Encrypted',
    trustRestore: 'Easy to restore',
    lastNever: 'No backup yet',
    lastOk: 'Last backup: {when}',
    lastFailed: 'Last backup failed',
    lastFailedSince: 'Last backup failed. Last good one: {when}',
    tryAgain: 'Try again',
    autoTitle: 'Auto backup',
    wifiOnlySub: 'Back up only on Wi‑Fi (saves mobile data)',
    restoreRowSub: 'Get your data back from Google Drive',
    safeTitleStandard: 'Encrypted before it leaves your phone',
    safeBodyStandard:
      'Waves can’t read your backup. Its key is kept in your Google account, so anyone who can sign in to that account can open it.',
    safeTitleExtra: 'Safe & private',
    safeBodyExtra: 'Encrypted with a key only you hold. Neither Waves nor Google can read it.',
    frequencySub: 'Choose how often to back up your data.',
    freqOffSub: "You'll need to back up manually.",
    freqDailySub: 'Back up once every day.',
    freqWeeklySub: 'Back up once every week.',
    freqMonthlySub: 'Back up once every month.',
    networkSub: 'Choose the network to use for backups.',
    networkWifiSub: 'Recommended to save mobile data.',
    networkAnySub: 'Use mobile data when Wi‑Fi is not available.',
    row: 'Back up to Google Drive',
    introStandard:
      'Your private Me ledger, copied to a hidden folder in your own Google Drive and locked with a key kept there too — so a new phone signed in to the same Google account opens it by itself. Waves cannot read it. Anyone who can get into your Google account can.',
    introExtra:
      'Your private Me ledger, copied to your own Google Drive and locked with a key only you hold. Neither Waves nor Google can read it, and nothing opens it without your key.',
    aboutLabel: 'How this works',
    aboutTitle: 'How backup works',
    unavailable: 'Backup is not available in this build.',

    statusChecking: 'Checking…',
    statusOff: 'Not backing up yet',
    statusReady: 'Ready to back up',
    statusFresh: 'Nothing on this phone yet',
    restoreNow: 'Restore my data',
    statusOn: 'Backed up',
    statusSealedStandard: 'Locked with a key kept in your Google account',
    statusSealedExtra: 'Locked with a key only you have',
    stepsLeft: {
      one: '{n} step left',
      other: '{n} steps left',
    },

    setupSection: 'Finish setting up',
    setupProgress: '{done} of {total}',
    stepDone: 'Done',
    stepAccountTitle: 'Link your Google Drive',
    stepAccountBody: 'The backup goes to a private folder in your own Drive.',
    stepKeyTitle: 'Create your key',
    stepKeyBody: 'The 64 characters that lock the backup. Waves never sees them.',
    stepSaveTitle: 'Save your key',
    stepSaveBody: 'Write it down somewhere that is not this phone. Then backups can start.',

    accountSection: 'Google account',
    connect: 'Link Google Drive',
    connectFailed: 'Could not link that account. Try again.',
    disconnect: 'Unlink',
    disconnectTitle: 'Unlink Google Drive?',
    disconnectBodyStandard:
      'Automatic backups stop. The backup and its key stay in your Google Drive, and linking this account again brings both back.',
    disconnectBodyExtra:
      'Automatic backups stop and this phone forgets its key. The backup already on Drive stays there, and the key you wrote down still opens it.',

    backUpNow: 'Back up now',
    phaseCollecting: 'Gathering your records…',
    phaseSealing: 'Locking the backup…',
    phaseUploading: 'Uploading to Drive…',
    notificationPreparing: 'Waves · Preparing backup',
    notificationPreparingBody: 'Getting your data ready…',
    notificationUploading: 'Waves · Backing up',
    notificationUploadingBody: 'Uploading securely',
    notificationComplete: 'Waves · Backup complete',
    notificationCompleteBody: 'Your data is safely backed up.',
    notificationFailed: 'Waves · Backup couldn’t finish',
    notificationFailedBody: 'Tap to retry.',
    notificationPaused: 'Waves · Backup paused',
    notificationPausedBody: 'Waiting for an internet connection.',
    notificationCancelled: 'Waves · Backup cancelled',
    backgroundHint: 'You can continue using Waves.',
    interruptedHint: 'Backup could not finish. Tap Back up now to retry.',
    backedUp: {
      one: '{n} record backed up',
      other: '{n} records backed up',
    },
    filesBackedUp: {
      one: '{n} photo or document',
      other: '{n} photos and documents',
    },
    filesNotSent: {
      one: '{n} could not be sent and will be tried again',
      other: '{n} could not be sent and will be tried again',
    },
    filesRestored: {
      one: '{n} photo or document restored',
      other: '{n} photos and documents restored',
    },
    filesNotRestored: {
      one: '{n} could not be restored',
      other: '{n} could not be restored',
    },
    backupFailed: 'The backup did not finish. Try again in a moment.',
    failReconnect: 'Reconnect Google Drive',
    failFull: 'Your Google Drive is full',
    failNetwork: 'Check your internet',
    busy: 'Just a moment…',

    never: 'Never backed up',
    lastLine: '{date} · {size}',

    frequencySection: 'Automatic backup',
    freqOff: 'Off',
    freqDaily: 'Daily',
    freqWeekly: 'Weekly',
    freqMonthly: 'Monthly',
    frequencyNote: 'Automatic backups run when you open the app, not while it is closed.',
    frequencyBlocked: 'Nothing will be backed up on this schedule until the steps above are done.',

    networkSection: 'Back up over',
    networkWifi: 'Wi‑Fi only',
    networkAny: 'Wi‑Fi or mobile data',

    keySection: 'Your key',
    keyIntro:
      'The backup is locked with a 64-character key. Write it down: it is the only way to open the backup on a new phone, and nobody can give it back to you — not Waves, not Google.',
    keyPresent: 'This phone has your key',
    keyUnreadable: 'This phone could not read your key. Try again in a moment.',
    keySaveFailed: 'That key could not be saved on this phone. Try again in a moment.',
    errorCode: 'Code: {code}',
    keyCreate: 'Create a key',
    keyShow: 'Show my key',
    keyEnter: 'I already have a key',
    keyTitle: 'Your backup key',
    keyWarning: 'Save this somewhere safe. Lose it and the backup can never be opened.',
    keyCopy: 'Copy',
    keyCopied: 'Copied',
    keyConfirm: 'I have saved it',
    keyEnterTitle: 'Enter your backup key',
    keyEnterBody: 'The 64 characters from the phone that made the backup.',
    keyEnterPlaceholder: '64 characters',
    keyEnterInvalid: 'That is not a backup key. A key is 64 letters and digits.',
    keyEnterSave: 'Use this key',
    keyEnterPaste: 'Paste',
    keyEnterHint: '64 letters and digits, in 16 groups of four. Spaces and dashes are ignored.',
    keyEnterWhat: 'What is a backup key?',
    keyEnterWhatBody:
      'It is the 64 characters shown when extra protection was turned on, on the phone that made the backup. Without it that backup cannot be opened — not by us, and not by Google.',

    restoreSection: 'Restore',
    restoreIntro:
      'Bring records back from the Drive backup. Nothing already on this phone is changed or removed.',
    restoreCheck: 'Check for a backup',
    restoreFound: {
      one: '{n} record to bring back',
      other: '{n} records to bring back',
    },
    restoreFrom: 'Backed up {date}',
    restoreNothingNew: 'That backup holds nothing this phone is missing.',
    restoreConfirm: 'Restore',
    restoreDone: {
      one: '{n} record restored',
      other: '{n} records restored',
    },
    restoreFailed: 'Could not read that backup. Try again in a moment.',
    restoreWrongKey:
      'That key does not open this backup. Check it against the phone that made the backup — one wrong character is enough.',
    restoreFoundTitle: 'Backup found',
    restoreIsExtra:
      'This backup is under extra protection. Enter the key from the phone that made it. A new key will not open it.',
    restoreNeedsKey:
      'Enter the key from the phone that made this backup. A new key will not open it.',

    restorePromptTitle: 'Bring your records back?',
    restorePromptBody:
      'There is nothing on this phone yet. Your Google Drive backup can put your personal records back.',
    restorePromptBodyLink:
      'There is nothing on this phone yet. Link your Google Drive and Waves will put your personal records back.',
    restorePromptRestoreLabel: 'Restore my records from the Google Drive backup',
    restorePromptLater: 'Not now',
    restorePromptLaterLabel: 'Not now. Restore later from the Backup screen.',
    restorePromptWhere: 'You can do this later: tap the ••• menu on Home, then Backup.',
    keyWrongForBackup: "That key doesn't open your backup.",
    overwriteTitle: 'Drive already has a backup',
    overwriteBody:
      'Your Drive backup has {count} entries from {date}; this phone has {local}. Restore instead, or replace the backup (the old one is erased).',
    overwriteRestore: 'Restore instead',
    overwriteReplace: 'Replace backup',
    startFresh: 'Start fresh instead',
    reminderTitle: 'Back up your records',
    reminderBodyNever:
      'Your records are saved to your Waves account. A Drive backup adds a private second copy that you hold.',
    reminderBodyStale: 'Your last backup was over a day ago. Back up now to stay safe.',
    reminderAction: 'Back up now',
    reminderLater: 'Not now',
    reminderFeatureSafe: 'Safe',
    reminderFeatureDevices: 'Any device',
    reminderFeatureQuick: 'Quick',

    refusedNotConnected: 'Link a Google account first.',
    refusedNoKey: 'Create your backup key first.',
    refusedNeedsKey: 'That backup is under extra protection. Only its key opens it.',
    refusedKeyLost:
      'The key for that backup is no longer in your Google account, so it can no longer be opened.',
    refusedOffline: 'No connection. The backup will run when you are back online.',
    refusedNetwork: 'Waiting for Wi‑Fi. Change Back up over to use mobile data.',
    mobileDataTitle: "You're on mobile data",
    mobileDataBody: 'Back up anyway?',
    mobileDataConfirm: 'Back up anyway',
    refusedAuth: 'Google asked for the link again. Reconnect the account.',
    refusedNoBackup: 'There is no backup on this Drive account yet.',
    refusedBusy: 'A backup is already running.',
    refusedE2eeLoading: 'Encrypted data is still loading. Try again shortly.',

    extraSection: 'Extra protection',
    extraOn: 'On',
    extraOff: 'Off',
    extraFootnoteOff: 'Lock the backup with a key only you have, so not even Google can open it.',
    extraFootnoteOn:
      'This backup is locked with your key. Keep it safe — nobody can give it back to you.',
    extraPitchTitle: 'Lock your backup with a key only you have',
    extraPitchBenefit: 'Your backup stays safe even if somebody gets into your Google account.',
    extraPitchMechanism:
      'A 64-character key is made for you and shown once. You keep it, and so does this phone.',
    extraPitchAdversary: 'Nobody else can open the backup. Not Google, and not Waves.',
    extraTurnOn: 'Turn on',
    extraOnTitle: 'Extra protection is on',
    extraOnBody:
      'Your backup is locked with your key, and Google keeps no copy of it. Only a phone that has the key can open it.',
    extraNoWayBack:
      'There is no switch back. To return to the standard backup, unlink your Google account and link it again — that starts a fresh backup with a new key.',
    extraKeyTitle: 'Save your backup key',
    extraKeyBody:
      'This key locks your backup from now on, and it is shown only here. You will need it to restore on another phone.',
    extraCovers: {
      one: '{n} record will be locked behind this key',
      other: '{n} records will be locked behind this key',
    },
    extraConsent:
      'I have saved my key, and I understand that Waves cannot open this backup for me if I lose it.',
    extraTurningOn: 'Re-locking your backup…',
    extraFailed:
      'Extra protection could not be turned on. Your backup is unchanged. Try again in a moment.',

    selected: 'selected',
  },
  group: {
    notFound: 'Group not found',
    filterAll: 'All',
    filterMine: 'Mine',
    filterOthers: 'Others',
    allMonths: 'All months',
    viewByDate: 'By date',
    viewByPerson: 'By person',
    filterTitle: 'Filter',
    filterSheetTitle: 'Filter expenses',
    filterApply: 'Apply Filter',
    filterReset: 'Reset',
    filterShow: 'Show',
    filterMonth: 'Month',
    filterGroupBy: 'Group by',
    billCount: { one: '{n} bill', other: '{n} bills' },
    searchExpenses: 'Search expenses',
    noExpenseMatches: 'No expenses match',
    clearExpenseSearch: 'Clear search',
    membersLabel: 'Members',
    notFoundBody: 'It may have been archived, or you are no longer a member.',
    notFoundArchived: 'It may have been archived.',
    notFoundRetry: 'Try again',
    notFoundHome: 'Go to Home',
    notFoundHelpTitle: 'Need help?',
    notFoundHelp: 'Check the invite link or ask the group admin to share a new link.',
    loading: 'Loading…',
    settings: 'Group settings',
    more: 'More',
    confirmReceived: 'Confirm received',
    heroExpense: 'Expense',
    expenseButton: 'Expense',
    rowOwed: 'You are owed',
    rowYouOwe: 'You owe',
    rowSettled: 'Settled',
    saysTheyPaidYou: '{name} says they paid you',
    saysTheyPaidYouWindow: '{name} says they paid you ({window})',
    daysToConfirm: { one: '{n} day to confirm', other: '{n} days to confirm' },
    peopleSaidPaid: {
      one: '{n} person says they paid you',
      other: '{n} people say they paid you',
    },
    reviewClaims: 'Review {count}',
    pendingTitle: 'Pending confirmations',
    claimsCount: { one: '{n} claim', other: '{n} claims' },
    confirmAll: 'Confirm all',
    confirmAllBody: 'Mark all {count} payments as received?',
    autoConfirms: 'Auto-confirms in 7 days if nobody responds.',
    activityEmptyBody: 'Everything that happens here shows up in this feed.',
    photoUpdated: 'Photo updated',
    nameOptional: 'Name (optional)',
    groupName: 'Group name',
    descriptionOptional: 'Description (optional)',
    groupDescription: 'Group description',
    descriptionPlaceholder: 'What is this group for?',
    changeCover: 'Group cover',
    chooseIcon: 'Choose an icon',
    chooseIconHint: 'Pick an icon and a colour',
    usePhotoHint: 'A picture from this phone',
    photoIsPaid: 'Photos come with Pro',
    removePhoto: 'Remove photo',
    removePhotoHint: 'Go back to the icon',
    simplifyDebts: 'Fewer repayments',
    simplifyDebtsBody:
      'Suggest the fewest payments that settle the group. The real who-owes-whom ledger is never rewritten.',
    muteNotifications: 'Mute notifications',
    muteNotificationsBody:
      "Stop pushes about this group. You'll still see everything in the app, and no one else is told.",
    simplifyDebtsHint: 'Fewest payments to settle up',
    createdOn: 'Created {date}',
    changePill: 'Change',
    editGroup: 'Edit group',
    editGroupHint: 'Changes save automatically',
    groupDetails: 'Group details',
    simplifyDebtsSub: 'Suggests the minimum number of payments when settling',
    muteSub: 'Turn off group notifications',
    addMembers: 'Add members',
    membersTitle: 'Members ({n})',
    inviteToGroup: 'Invite to group',
    inviteToGroupHint: 'Share a link or QR so they can join easily',
    groupActions: 'Group actions',
    dataSection: 'Data',
    exitActions: 'Archive, leave or delete',
    exitActionsHint: 'Hide it, step out, or remove it',
    archiveHintShort: 'Hide from your list, can be unarchived',
    deleteHintShort: 'Permanently delete for everyone',
    adminTitle: 'Admin',
    openMember: 'Open member',
    memberMenu: 'Member options',
    coverSubtitle: 'Choose how your group looks',
    coverTabIcon: 'Icon & colour',
    coverTabPhoto: 'Photo',
    chooseIconStep: '1. Choose an icon',
    chooseColourStep: '2. Choose a colour',
    seeAll: 'See all',
    membersHint: 'Add people, rename, set UPI IDs',
    bringThingsIn: 'Bring things in',
    importMessages: 'Import from messages',
    importMessagesHint: 'Paste bank messages — read on this phone, confirmed by you',
    importSplitwise: 'Import a Splitwise export',
    importSplitwiseHint: 'Bring an old group’s history across',
    archiveGroup: 'Archive group',
    leaveGroup: 'Leave group',
    archiveHint: 'Off your list; nothing is deleted',
    leaveHint: 'You step out, the group carries on',
    deleteHint: 'Gone for everyone, with no undo',
    settleFirst: 'Settle up first',
    settleFirstBody:
      'You still have a balance in this group. Leaving now would strand it — settle up, then leave.',
    leftToast: 'You left {name}',
    leaveQuestion: 'Leave this group?',
    leaveBody: 'Your past expenses stay in the group history.',
    leaveLastOwner:
      'You are the only owner. Make someone else an owner first, so your team is not left without one.',
    leaveUnsent:
      'This group has changes that have not synced yet. Connect to the internet, let them sync, then leave.',
    leaveLastBody:
      'You are the only member. If you leave, nobody is left in this group and its history can no longer be opened.',
    settleFirstBalance: 'Your balance',
    leaveAnyway: 'Leave anyway',
    settleFirstSettle: 'Settle up',
    settleFirstBalanceLabel: 'Your balance is {amount}. Opens settle up.',
    settleFirstClose: 'Close',
    leave: 'Leave',
    unarchivedToast: '{name} restored',
    archivedToast: '{name} archived',
    archiveQuestion: 'Archive this group?',
    archiveBody:
      'It will be removed from your group list, but nothing is deleted. All expenses, payments and members are safely kept, and anyone can unarchive it later.',
    archive: 'Archive',
    deleteGroup: 'Delete group',
    deleteQuestion: 'Delete this group?',
    deleteBody: 'It goes for everyone in it, immediately, and this cannot be undone.',
    delete: 'Delete',
    deleteUnsettledIntro: 'This group is not settled. Right now:',
    deleteOwesWho: '{from} owes {to}',
    deleteMoreDebts: { one: 'and {n} more', other: 'and {n} more' },
    deleteUnsettledWarning:
      'Deleting it wipes that record for everyone in the group, not just for you. Nobody will be able to look up who owed what.',
    deleteUnsettledHint:
      'This group is not settled. Deleting it removes the record of who owes what for everyone.',
    deleteAnyway: 'Delete anyway',
    deleteAdminOnly: 'Only a group admin can delete this group.',
    archivedTitle: 'Archived groups',
    archivedEmpty: 'No archived groups yet',
    archivedEmptyBody:
      'When you archive a group, it will appear here. You can unarchive it anytime.',
    archivedSubtitle: "Groups you've archived are hidden from your main list. Nothing is deleted.",
    unarchive: 'Unarchive',
    unarchiveHint: 'Put it back on your list',
    archivedOn: 'Archived {date}',
    nobodyOwes: 'Nobody owes anybody in this group.',
    spendLine: 'Total {total} · your share {share}',
    spendLineFamily: 'Total {total} · your subgroup’s share {share}',
    recordedNotMoved: 'Recorded, not moved by Waves',
    rejectSettlement: 'Not received',
    rejectTitle: 'Say you didn’t get this?',
    rejectBody:
      '{name} recorded paying you. This clears the pending payment and doesn’t change any balance.',
    rejectConfirm: 'Reject',
    paymentConfirmedToast: 'Payment confirmed',
    paymentWithdrawnToast: '{name} withdrew this payment',
    cancelSettlement: 'Cancel payment',
    noBalancesYet: 'Nothing to settle yet. Add an expense and the balances show up here.',
    paymentsToSettle: 'Payments to settle',
    everyonesBalance: 'Group totals',
    cancelTitle: 'Cancel this payment?',
    cancelBody:
      'Removes the payment you recorded. {name} won’t be asked to confirm it, and no balance changes.',
    cancelConfirm: 'Remove',
    keep: 'Keep',
    draftsHere: 'Waiting to be finished',
    draftsHereHint: 'Kept for this group, not in the ledger yet.',
  },
  people: {
    invite: 'Invite',
    aloneTitle: 'Just you so far',
    aloneHelper: 'Invite the people you share costs with.',
    addSomeone: 'Add someone',
    namePlaceholder: 'e.g. Alex',
    contactPlaceholder: 'Email or phone, if you want to send them the link',
    phoneNeedsCountryCode: 'Add the country code to that number, like {code}.',
    yetToJoin: { one: '{n} yet to join', other: '{n} yet to join' },
    sendInviteLink: 'Send an invite link',
    memberNotFound: 'Member not found',
    memberNotFoundBody: 'They may have left the group.',
    memberNotSaved: 'Not saved yet',
    memberNotSavedBody:
      'Waves is still saving this person. Their options appear once they’re saved.',
    memberRefused: 'Couldn’t be added',
    memberRefusedRetry: 'Try again',
    memberRefusedRemove: 'Remove',
    memberRefusedRemoveTitle: 'Remove {name}?',
    memberRefusedRemoveBody: 'They were never added to the group, so nothing else changes.',
    admin: 'admin',
    role: 'Role',
    makeAdmin: 'Make admin',
    removeAdmin: 'Remove admin',
    manageRole: 'Manage role',
    currentRoleAdmin: 'Current role: Admin',
    makeAdminTitle: 'Make {name} an admin?',
    makeMemberTitle: 'Make {name} a member?',
    makeAdminAction: 'Make admin',
    makeAdminBody: 'Admins can edit the group and manage members.',
    makeMemberBody: '{name} will no longer be able to manage the group.',
    makeMemberAction: 'Make member',
    currentRoleMember: 'Current role: Member',
    currentRole: 'Current role: {role}',
    companyMakeOwner: 'Make owner',
    companyMakeOwnerTitle: 'Make {name} an owner?',
    companyMakeOwnerBody:
      'Owners can pay staff, change roles and settings, and delete the company.',
    companyMakeManager: 'Make manager',
    companyMakeManagerTitle: 'Make {name} a manager?',
    companyMakeManagerBody:
      'Managers can mark attendance, assign tasks and pay the people on their team.',
    companyMakeEmployee: 'Make employee',
    companyMakeEmployeeTitle: 'Make {name} an employee?',
    companyMakeEmployeeBody: 'They will see only their own work and pay.',
    roleRefusedLastOwner: 'A company needs at least one owner. Make someone else an owner first.',
    roleRefusedVendor:
      'A vendor cannot be given a role. Remove the vendor and invite them as staff instead.',
    roleRefusedGuest: 'This person has not joined yet, so they cannot be given a role.',
    removeFromGroup: 'Remove from group',
    removeFromGroupHint: 'They lose access. Their expenses stay in the history.',
    removedToast: '{name} removed',
    removeConfirmTitle: 'Remove {name}?',
    removeConfirmBody:
      '{name} will lose access to this group. Their expenses and balance stay in the group history. A new invite can bring them back.',
    removeConfirmBodyCompany:
      '{name} will lose access to this business. Their entries and balance stay in the business history. A new invite can bring them back.',
    removeStillOwes: '{name} still owes {amount}.',
    removeIsOwed: '{name} is owed {amount}.',
    adminNote: 'Admins can edit the group, manage members, and set the overall budget.',
    adminNeedsAccount: 'They have not joined yet. Only a member with an account can be an admin.',
    you: 'you',
    memberName: 'Member name',
    paidAcross: 'Total paid',
    inThisGroup: 'In this group',
    expensesLabel: 'Expenses',
    manageTitle: 'Manage',
    groupSummary: 'Group summary',
    viewDetails: 'View details',
    shareGroup: 'Share group',
    sortNewestFirst: 'Newest first',
    sortOldestFirst: 'Oldest first',
    upiInvalid: 'That does not look like a UPI ID.',
    ghostNote: 'This person holds real balances. When they join, they can claim this history.',
    upiForGroup: 'UPI ID for this group',
    upiForGroupNote:
      'Overrides your account UPI ID here only — useful when one group settles to a different account.',
    payForGroup: 'Payment details for this group',
    payForGroupNote:
      'Overrides your account details here only — useful when one group settles to a different account.',
    inviteTitle: 'Invite people',
    inviteTrust: 'Anyone with this link can join {group}, so share it with people you trust.',
    inviteMembersHere: { one: '{n} person already here', other: '{n} people already here' },
    shareInvite: 'Share invite',
    shareMore: 'More',
    inviteLink: 'Invite link',
    scanToJoin: 'Scan to join',
    scanToJoinType: 'Scan this QR code to join the {type}',
    cardScanTitle: 'Scan this QR code',
    cardScanSubtitle: 'to join the {type} on Waves',
    cardOr: 'or',
    cardJoinLink: 'Join using this link',
    cardCopy: 'Copy',
    cardNoApp: 'No app needed',
    cardJoinFast: 'Join in seconds',
    cardStartSplitting: 'Start splitting expenses',
    inviteSubtitle: 'Add friends and split the expense together',
    companyInviteSubtitle: 'Invite your team to the business',
    companyScanToJoin: 'Scan this QR code to join the business',
    companyShareMessage:
      'Join {group} on Waves to track expenses, leave and work together. Tap to join: {link}',
    companyCardScanSubtitle: 'to join the business on Waves',
    companyCardStart: 'Run your team on Waves',
    inviteMembersPill: { one: '{n} member', other: '{n} members' },
    shareVia: 'Share via',
    whatsapp: 'WhatsApp',
    shareAnotherWay: 'Share another way',
    copyLink: 'Copy link',
    createLink: 'Create an invite link',
    newLink: 'Create a new link',
    newLinkConfirm:
      'Create a new link? The old link stops working. Use it to invite back someone you removed.',
    removedHint:
      'Someone was removed from this group. The old link stops working for them: tap Create a new link to invite them back.',
    companyRemovedHint:
      'Someone left this business. The old link stops working for them: tap Create a new link to invite them back.',
    expires: 'expires {when}',
    usesBadge: '{count} uses',
    shareMessage: 'Join {group} on Waves to split expenses together. Tap to join: {link}',
    emailSubject: 'Join {group} on Waves',
    hideContacts: 'Hide contacts',
    browseContacts: 'Browse my contacts',
    addSomeoneBody: 'Add friends to start splitting expenses together.',
    browseContactsBody: 'Find and add from your phone contacts',
    shareInviteBody: 'Send a link to anyone',
    orAddManually: 'or add manually',
    contactOptional: 'Phone number or email (optional)',
    addToGroupButton: 'Add to group',
    fromContactsHint: 'Pick names out of this phone’s address book',
    shareJoinLink: 'Share a join link',
    shareJoinLinkHint: 'Send the link or show the QR — they join themselves',
    orByName: 'or add by name',
    contacts: 'Contacts',
    remind: 'Remind',
    reminded: 'Reminded',
    remindedToday: 'Nudged today',
    remindFailed: "Couldn't send the reminder",
    seeSharedGroups: 'Opens the groups you share with them',
    fromAnotherGroup: 'From another group',
    fromAnotherGroupHint: 'Add people already in one of your other groups',
    fromGroupLabel: 'From {group}',
    noOtherGroupsTitle: 'No other groups yet',
    searchPeopleInGroups: 'Search people',
    noOtherGroupsBody:
      'People from your other groups will show up here once you have more than one.',
  },
  person: {
    title: 'Profile',
    you: 'You',
    viewPhoto: 'View photo',
    squareOverall: 'Nothing owed either way — the groups below cancel out.',
    sharedGroups: { one: '{n} group in common', other: '{n} groups in common' },
    contact: 'Contact',
    phone: 'Phone',
    email: 'Email',
    paidVia: 'Gets paid at',
    contactWithheld: '{name} keeps their contact details to themselves.',
    noContact: 'No phone or email on this account.',
    notOnWaves: 'Not on Waves yet',
    inviteA11y: 'Invite {name} to Waves',
    remindA11y: 'Remind {name} to settle up',
    settleUpA11y: 'Settle up with {name}',
    call: 'Call',
    message: 'Message',
    copy: 'Copy',
    copied: 'Copied',
    notFound: 'Nothing to show',
    notFoundBody: 'You share no groups with this person any more.',
    findTitle: 'Find someone',
    findHint: 'Type the exact email address or phone number they use on Waves.',
    findPlaceholder: 'Email or phone',
    findExamples: 'For example:',
    findAction: 'Search',
    findNoMatch: 'No match',
    findNoMatchBody: 'Nobody uses that, or they have chosen not to be found by it.',
    findRateLimited: 'That is enough searching for today. Try again tomorrow.',
    alreadyShared: 'Already in a group with you',
    discoveryRow: 'How people find you',
    discoveryRowHint: 'Being searched for, and what group-mates can see',
    discoveryTitle: 'How people find you',
    discoveryIntro:
      'Somebody who already has your number or your address can look you up on Waves. Nobody can browse for you, and no search is ever by name.',
    discoveryPhone: 'Find me by my phone number',
    discoveryPhoneHint:
      'Only an exact match. Turning this off does not remove you from groups you are already in.',
    discoveryEmail: 'Find me by my email address',
    discoveryEmailHint: 'Only an exact match, and only the address on this account.',
    visibilityTitle: 'On your profile',
    visibilityGroups: 'People I share a group with',
    visibilityGroupsHint: 'They can see your phone and email on your profile.',
    visibilityNobody: 'Nobody',
    visibilityNobodyHint: 'Your phone and email stay hidden, even from group-mates.',
    discoveryFootnote:
      'Somebody who found you by typing your number will see that number — they already had it. None of this ever changes who owes what.',
    contactInfo: 'Contact information',
    paymentHistory: 'Payment history',
    paymentHistoryBody: 'View all transactions with {name}',
    viewAllGroups: 'View in all groups',
    viewAllGroupsBody: 'See where you both are added',
    addExpense: 'Add expense',
    addExpenseBody: 'Split a new expense, just you and {name}',
    history: 'History',
    settlePickTitle: 'Settle up with who?',
    total: 'Total',
    afterSimplifying: 'after simplifying',
    onWaves: 'On Waves',
    moreOptions: 'More options',
    mergeWith: 'Merge with another person',
    pairSubtitle: 'You and {name}',
    simplifyMixed: 'Simplify is on in {on} of {all} groups',
    settleOneByOne: 'Settle one group at a time',
    settlePayment: 'Settle this payment to balance up',
    or: 'OR',
    viewDetails: 'View details (optional)',
    fullLedger: 'Full ledger',
    fullLedgerBody: 'See all transactions between you and {name}.',
    pickGroupTitle: 'Choose a group',
    pickGroupBody: 'Each group keeps its own record.',
  },
  expense: {
    draftRestored: 'Restored what you typed',
    draftDiscard: 'Discard',
    sameSplitAsLastTime: 'Same split as last time',
    leftNotIncluded: '{name} left the group, so the split no longer includes them.',
    leftRecheckAmounts: '{name} left the group. Re-check the amounts, then save again.',
    leftOutAfterSync: 'Someone who left the group was left out of the split on a bill you saved.',
    resetLastSplit: 'Reset',
    edit: 'Edit expense',
    chooseWhoPaid: 'Choose who paid',
    saveNeedsAmount: 'Enter an amount to save',
    saveNeedsWho: 'Pick who’s splitting',
    editingKeepsVersion:
      'Editing keeps the old version. Everyone can see what changed, and it can be restored.',
    splitByItem: 'Split by item',
    scanBillTitle: 'Scan the bill',
    scanBillBody:
      'The total and the name of the place come out filled in. Check them — entering them by hand is always free.',
    scan: 'Scan',
    reading: 'Reading…',
    scanReconciles: 'Read the total off the bill. Check it, then split it however you like.',
    scanCheckTotal: 'Check the total against the bill before saving.',
    capReachedTitle: 'Receipt limit reached',
    capReachedBody:
      'This group has used its free receipts. Upgrade or add your own storage to keep scanning.',
    capUpgrade: 'Upgrade',
    capAddStorage: 'Add storage',
    attach: 'Attach',
    attachReceiptA11y: 'Attach a photo of the bill from your gallery',
    viewReceipt: 'View receipt',
    receiptAttached: 'Bill kept — tap to view',
    receiptTitle: 'Receipt',
    receiptMissingTitle: 'Receipt not on this device',
    receiptMissingOtherDevice:
      'This bill is saved on the device it was added from. Open the app there to see it.',
    receiptMissingCloud: 'This bill is backed up to your {provider}, not on this device.',
    shareReceiptTitle: 'Share receipt with group',
    shareReceiptBody:
      'Let everyone in the group open the bill from your own Drive. The image never touches Waves. Off by default.',
    shareReceiptNeedsStorage:
      'Back this receipt up to Google Drive first to share it with the group.',
    aBill: 'A bill',
    splitBillA11y: 'Split {merchant} by item',
    receiptClaimedNone: {
      one: '{n} line, nobody has claimed it yet. Tap what you had.',
      other: '{n} lines, nobody has claimed one yet. Tap what you had.',
    },
    receiptClaimedSome: '{claimed} of {items} lines claimed. Tap what you had.',
    photoNotUploaded: 'Saved, but the photo did not upload. You can add it by editing the expense.',
    scanReadItemsCta: {
      one: 'It read {n} item — split by item instead',
      other: 'It read {n} items — split by item instead',
    },
    descriptionPlaceholder: 'Beach shack dinner',
    howToSplit: 'How to split',
    presets: {
      title: 'Trip presets',
      nights: 'By nights',
      car: 'Car rental',
      ride: 'This ride',
      treat: 'My treat',
      nightsTitle: 'Split by nights',
      nightsHint: 'How many nights each person stayed',
      nightUnit: 'nights',
      carTitle: 'Car rental',
      carRiders: 'Who shared the car',
      carFuel: 'Fuel / tolls (optional)',
      carDriver: 'Driver pays nothing',
      rideTitle: 'This ride only',
      rideHint: 'Who was in it',
      treatTitle: 'My treat',
      treatHint: 'Who’s covering it',
      apply: 'Apply',
    },
    equally: 'Equally',
    exactly: 'Exact',
    exactShareLabel: "{name}'s share",
    sharesDecimalPlaces: 'Shares can have at most two decimal places.',
    shares: 'Shares',
    percent: 'Percent',
    splitBetween: 'Split between',
    ofCount: '{chosen} of {total}',
    selectAll: 'Select all',
    saveChanges: 'Save changes',
    saveExpense: 'Save expense',
    duplicateLine: 'Already added: {what}, {amount}, on this day.',
    addAnyway: 'Add anyway',
    scanReceipt: 'Scan receipt',
    addPhoto: 'Add photo',
    moreDetails: 'More details',
    fewerDetails: 'Fewer details',
    youPaid: 'You paid',
    splitEquallyEveryone: 'split equally with everyone',
    oweEach: { one: '{n} person owes {amount}', other: '{n} people owe {amount} each' },
    notFound: 'Expense not found',
    notFoundBody: 'It may have been deleted more than 30 days ago.',
    deleteQuestion: 'Delete this expense?',
    deleteBody:
      'It stops counting towards balances but stays in the activity feed, and anyone in the group can restore it for 30 days.',
    deleted: 'deleted',
    deletedToast: 'Expense deleted',
    restoredToast: 'Expense restored',
    aloneInvite: 'Nobody else is in this group yet. Invite friends to split with them.',
    deleteFailed: 'Could not delete the expense. Try again.',
    restoreFailed: 'Could not restore the expense. Try again.',
    untitled: 'Untitled',
    paidByName: '{name} paid',
    paidByNameAmount: '{name} paid {amount}',
    paidByCount: { one: '{n} person paid', other: '{n} people paid' },
    paidAndShare: 'paid {paid} · share {share}',
    splitPaidEvenly: 'Split evenly',
    paidLeftToAssign: '{amount} left to assign',
    paidOverAssigned: '{amount} too much',
    paidBySeveral: 'Several people paid',
    paidByOne: 'One person paid',
    collapsePayersTitle: 'Collapse to one payer?',
    collapsePayersBody:
      '{name} put in the most, so they will be recorded as paying the whole bill. The other payers and their amounts are removed.',
    collapsePayersConfirm: 'Collapse',
    youLent: 'you lent',
    youBorrowed: 'you borrowed',
    noRateShort: 'no rate yet',
    notInvolved: 'not involved',
    pillBorrowed: 'Borrowed',
    pillLent: 'Lent',
    settledShort: 'Settled',
    notInSplit: 'Not in split',
    notInvolvedTitle: "You're not in this split",
    notInvolvedChip: 'Not in this split',
    notInvolvedBody: "You're viewing this as a group member — nothing here touches your balance.",
    editedTimes: { one: 'edited once', other: 'edited {n} times' },
    inCount: { one: 'In {n} expense', other: 'In {n} expenses' },
    whoOwesWhat: 'Who owes what',
    rowOwes: '{name} owes {amount}',
    rowOwed: '{name} is owed {amount}',
    rowSquare: '{name} is square on this bill',
    detailGroup: 'Group',
    detailDate: 'Date',
    detailSplit: 'Split',
    detailTapHint: 'Double tap to change',
    fullEditor: 'Full editor',
    severalPayersHint: 'Several people paid for this. Change who paid what in the full editor.',
    peoplePaid: { one: '{n} person paid', other: '{n} people paid' },
    splitAcrossPayments: 'Split across several payments',
    viewDetails: 'View details',
    hideDetails: 'Hide details',
    amountTitle: 'Amount',
    history: 'History',
    restore: 'Restore this expense',
    deleteAction: 'Delete expense',
    duplicateAction: 'Duplicate expense',
    splitEqually: 'Split equally',
    exactAmounts: 'Exact amounts',
    byPercentage: 'By percentage',
    byShares: 'By shares',
    withAdjustments: 'With adjustments',
    itemized: 'Itemized',
    detailsTab: 'Details',
    note: 'Note',
    createdByName: 'Created by {name}',
    editedByName: 'Edited by {name}',
    replacedEdit: '{name} changed this bill after your edit. Your version is saved in its history.',
    fresh: {
      new: 'New',
      edited: 'Edited',
      newA11y: 'new',
      editedA11y: 'edited',
      newBy: 'New · by {name}',
      editedBy: 'Edited · by {name}',
      count: '{n} new',
      jump: 'Jump to the first new expense',
    },
    noChanges: 'Saved again, nothing changed',
    audit: {
      amount: 'Amount',
      description: 'Description',
      category: 'Category',
      split: 'Split',
      date: 'Date',
      location: 'Location',
      payers: 'Who paid',
      yourShare: 'Your balance',
      participants: 'People',
      none: 'None',
      notes: 'Note',
      paymentMethod: 'Paid with',
      time: 'Time',
      receipt: 'Receipt',
      receiptAttached: 'Attached',
      receiptReplaced: 'Replaced',
      depositOff: 'Not a deposit',
      depositOn: 'Deposit',
      depositOwing: '{amount} due',
      depositOwingOn: '{amount} due {date}',
      subEvent: 'Event part',
      splitDetails: 'Split details updated',
      payee: 'Paid to',
      reimbursable: 'Work expense',
    },
    payee: {
      label: 'Paid to',
      hint: 'Someone outside the group, like a landlord, a shop or a driver.',
      placeholder: 'e.g. Landlord',
      add: 'Add',
      clear: 'Clear',
      used: 'Used before',
      to: 'to {payee}',
    },
    reimbursable: {
      row: 'Work expense (to claim)',
      chip: 'Work',
      yes: 'Yes',
      no: 'No',
    },
  },
  misc: {
    settleYouOweTotal: 'You owe {amount} in this group',
    settleOwedTotal: "You're owed {amount} in this group",
    settlePickPayee: "Pay it to anyone the group owes. Under each name is what you'd pay them.",
    settlePickPayer: "Anyone who owes can pay you. Under each name is what they'd pay you.",
    settleClearsAll: 'This clears everything you owe here.',
    settleAllOwed: "That's everything you're owed here.",
    settleLeftOver: '{amount} left to settle with others.',
    settleSimpleOwed: "You're owed {amount}",
    settleSimpleOwe: 'You owe {amount}',
    settleSimpleSettled: 'All settled up 🎉',
    settleSimpleEven: "You're even in this group",
    settleOwesYou: 'Owes you',
    settleYouOweHeading: 'You owe',
    settlePay: 'Pay',
    settleReceivedTitle: 'Got {amount} from {name}?',
    settleReceivedBody: 'This records their payment in the group and updates the balances.',
    settleReceivedConfirm: 'Yes, received',
    settleMarkPaidTitle: 'Mark {amount} to {name} as paid?',
    settleMarkPaidBody:
      'This records your payment in the group and updates the balances. Only if you already paid them.',
    settleMarkPaidConfirm: 'Yes, I paid',
    settleConfirmReceivedBody:
      "This will record their payment in the group and update everyone's balances.",
    settleConfirmPaidTitle: 'Paid {name} {amount}?',
    settleConfirmPaidBody:
      "This will record your payment in the group and update everyone's balances.",
    settleConfirmPaidYou: 'Paid you',
    settleConfirmYouPaid: 'You paid',
    settleLeft: '{amount} left',
    settleAmountOver: 'More than the {amount} owed',
    settleConfirmPaidYes: 'Yes, paid',
    settleRemindA11y: 'Remind {name} about {amount}',
    settlePayA11y: 'Pay {name} {amount}',
    settleRecord: 'Record',
    settleRecordA11y: 'Record that {name} paid {amount}',
    settleMarkPaidA11y: 'Mark {amount} to {name} as paid',
    settleReceivedHint: 'Marks it as received',
    settleSeeAll: 'See all',
    settleHideAll: 'Show less',
    settleBetweenOthers: 'Between others',
    settleHistory: 'History',
    settleHistoryPaid: '{from} paid {to}',
    settleNoHistory: 'No payments yet',
    settlePaymentsCount: { one: 'across {n} payment', other: 'across {n} payments' },
    settleBetweenOthersSub: 'Payments between group members (doesn’t affect your balance)',
    paymentsToMake: 'Payments to make',
    balanceSortAmount: 'Sort by amount',
    balanceSortName: 'Sort by name',
    sortPill: 'Sort: {label}',
    sortAmountHigh: 'Amount high',
    sortAmountLow: 'Amount low',
    settleInOneGo: 'Settle in one go',
    balanceSimplified: 'Simplified',
    balanceIsOwed: 'is owed',
    balanceOwesYou: 'owes you',
    balanceOwes: 'owes',
    balanceSettled: 'settled',
    settleOweYouTitle: 'People who owe you',
    settleYouOweTitle: 'People you owe',
    settleStatusPending: 'pending',
    settleTapReceived: 'Tap to mark received',
    settleLeftOwes: 'Left the group · still owes you',
    settleTapPaid: 'Tap to mark paid',
    paymentRecordedToast: 'Payment recorded',
    joinedToast: 'You joined {name}',
    settlePendingTitle: 'Payment pending',
    settlePendingBody: 'This payment is already marked and waiting to be confirmed.',
    settleFilterAll: 'All',
    couldNotAddGeneric: 'Could not add everyone. Please try again.',
    tryAgainMoment: 'Please try again in a moment.',
    couldNotJoin: 'Could not open this invite. Please try again.',
    rateFetchFailed: 'Could not fetch the rate',
    newGroupPlaceholder: 'Name this group',
    scanToJoin: 'Scan to join',
    scanHint: "Point at a group's invite QR code",
    scanDenied: 'Camera access is off. Turn it on in Settings to scan.',
    scanInvalid: 'That is not a Waves invite code.',
    scanRebuild: 'Update the app to scan invite codes.',
    scanAskTitle: 'Scan invite [QR code]',
    scanAskSubtitle: 'Join a group instantly by scanning the QR code from your friend.',
    scanAskAllow: 'Allow camera',
    scanAskOr: 'or',
    scanAskFeatureSecureTitle: 'Secure',
    scanAskFeatureSecureBody: 'Invite codes only',
    scanAskFeatureFastTitle: 'Fast',
    scanAskFeatureFastBody: 'Join instantly',
    scanAskFeatureNoDataTitle: 'No data shared',
    scanAskFeatureNoDataBody: 'Stays on this phone',
    scanDeniedTitle: 'The camera is switched off',
    scanCameraFailedTitle: 'The camera would not start',
    scanCameraFailed:
      'Another app may be using it. Close this and try again, or paste the invite link instead.',
    scanModelTitle: 'Getting the scanner ready',
    scanModelBody: 'This takes a moment the first time. You can paste the invite link instead.',
    scanModelFailed:
      'The scanner could not get ready. Check your connection and try again, or paste the invite link.',
    scanModelRetry: 'Try again',
    scanFound: 'Invite code found',
    scanViewfinder: 'Camera viewfinder. Point it at an invite QR code — it reads by itself.',
    scanTorchOn: 'Turn the light on',
    scanTorchOff: 'Turn the light off',
    scanPasteLink: 'Paste a link instead',
    scanFromPhotos: 'Upload QR from photos',
    scanPhotoNoQr: 'Could not find a QR code in that photo.',
    joinWithCode: 'Join with a code or QR',
    groupsSubtitle: 'All your groups in one place',
    filterOwed: "I'm owed",
    filterOwe: 'I owe',
    sortGroupsTitle: 'Sort groups',
    sortRecent: 'Recent activity',
    sortAmount: 'Amount',
    sortName: 'Name',
    scanPasteTitle: 'Paste an invite link',
    scanPasteBody: 'If the link came through a chat on this phone, paste it here.',
    scanPastePlaceholder: 'Paste the invite link',
    scanPasteAction: 'Open invite',
    scanPasteInvalid:
      'That is not a Waves invite link. Paste the whole link, including the code at the end.',
    scanAnother: 'Scan another code',
    personName: "Person's name",
    createGroup: 'Create group',
    linkExpired: 'This link has expired',
    linkExpiredBody:
      'Ask whoever sent it for a fresh one — links expire so they cannot be passed around forever.',
    linkMissingCode: 'This link is missing its invite code',
    claimDeclinedTitle: 'This place was not confirmed',
    claimDeclinedBody:
      'The group did not confirm that place. Ask them to send the invite link again, then open it to join as yourself.',
    linkNoLongerWorks: 'This link no longer works',
    linkNoLongerWorksBody:
      'It may have expired, been switched off or already been used. Ask whoever sent it for a new one.',
    linkNetworkTitle: 'Could not open this link',
    linkNetworkBody: 'Check your connection and try again.',
    goToWaves: 'Go to Waves',
    joinFreeBadge: 'Free to join',
    joinFeatureQuickTitle: 'Quick join',
    joinFeatureQuickBody: 'Start tracking expenses instantly',
    joinFeatureAccountTitle: 'Your own account',
    joinFeatureAccountBody: 'Your expenses stay yours',
    joinFeatureTogetherTitle: 'Split together',
    joinFeatureTogetherBody: 'Keep everyone on the same page',
    isOneOfTheseYou: 'Are you one of these?',
    peopleSplitting: {
      one: '{n} person is splitting expenses here',
      other: '{n} people are splitting expenses here',
    },
    peopleCount: { one: '{n} person', other: '{n} people' },
    contactsAdded: '{count} added. Pick somebody else, or go back.',
    couldNotAdd: 'Could not add {names}.',
    couldNotAddSome: 'Could not add everyone. {reason}',
    unnamed: 'Unnamed',
    joinAndClaim: 'Join and claim my history',
    joinGroup: 'Join this group',
    joinCompanyLine: "Your team's business on Waves",
    joinCompany: 'Join this business',
    joinOpenCompany: 'Open business',
    joinOpenGroup: 'Open group',
    joinCompanyAddTitle: 'Add entries',
    joinCompanyAddBody: 'Expenses, leave and work',
    joinCompanyPrivateTitle: 'Private',
    joinCompanyPrivateBody: 'Only you and the admin see yours',
    joinCompanyTeamTitle: 'One team',
    joinCompanyTeamBody: 'Everyone on the same page',
    joinSignUp: 'Sign up to join',
    joinLogIn: 'Log in',
    joinAccountWhy:
      'Create a free account to join {group} so your expenses stay yours on every device.',
    joinGuestUpgrade: 'Create an account to join',
    joinGuestWhy:
      'You are using Waves as a guest. Create a free account to join {group}. Everything you have so far comes with you.',
    joinAccountRequired:
      'You need an account to join this group. Sign up or log in, then open the link again.',
    joinRemoved: 'You were removed from this group. Ask an admin for a new invite.',
    joinNotEmployed:
      'You are not marked as working here. Ask the owner to mark you as working again.',
    joinRemovedCompany: 'You were removed from this business. Ask an admin for a new invite.',
    joinLeftCompany: 'You left this business. Ask an admin for a new invite link.',
    joinVendorForMember:
      "You're already in this business with this account, so it can't also be the vendor's login. Ask the owner to send the vendor link to the vendor's own account.",
    joinVendorAddTitle: 'Send bills',
    joinVendorAddBody: 'Bills and payments with the business',
    joinVendorTeamTitle: 'One ledger',
    joinVendorTeamBody: 'You and the business see the same balance',
    joinLeft: 'You left this group. Ask a member to send you a new invite link.',
    removedFromGroup: 'You are no longer in {group}.',
    fromYourContacts: 'From your contacts',
    continueWith: 'Continue with',
    noAddress: 'No address',
    addToWhichGroup: 'Add to which group?',
    addThemAllToWhichGroup: 'Add them all to which group?',
    startAGroup: 'Start a group',
    pickDifferentPeople: 'Pick different people',
    someoneNotInContacts: 'Someone not in your contacts',
    alreadyInCount: { one: '{n} of them is already here', other: '{n} of them are already here' },
    everyoneAlreadyIn: 'Everyone you picked is already here',
    alreadyThereSkipped: {
      one: '{n} was already in that group.',
      other: '{n} were already in that group.',
    },
    someone: 'Someone',
    memberLeft: '(left)',
    archivedGroup: 'Archived',
    unavailableGroup: 'Unavailable',
    notSentYet: 'Not sent yet',
    offlineWithCount: {
      one: 'Offline — {n} change saved on this phone',
      other: 'Offline — {n} changes saved on this phone',
    },
    cantReachServer: {
      one: "Can't reach the server — {n} change saved here, waiting to send",
      other: "Can't reach the server — {n} changes saved here, waiting to send",
    },
    cantReachServerIdle: "Can't reach the server — everything here is saved",
    connectionProblem: 'Check your connection and try again.',
    tooManyTries: 'Too many attempts. Wait a minute and try again.',
    tooManyTriesWait: 'Too many attempts. Try again in {s} seconds.',
    syncingCount: { one: 'Sending {n} change…', other: 'Sending {n} changes…' },
    offlineSaved: 'Offline — everything here is saved on this phone',
    notAnAmount: 'That does not look like an amount',
    notARate: 'That does not look like a rate',
    paidAnotherCurrency: 'Paid in another currency',
    whatIWasCharged: 'What I was charged',
    askingRate: 'Asking…',
    getTodaysRate: 'Get today’s {from}→{to} rate',
    micPermission: 'Waves needs permission to use the microphone.',
    micBlocked: 'Microphone access is off for Waves. You can turn it on in Settings.',
    permission: {
      continue: 'Continue',
      notNow: 'Not now',
      openSettings: 'Open settings',
      blocked: 'Turn it on in Settings.',
      kinds: {
        mic: {
          title: 'Use your microphone',
          body: 'Waves listens only while you speak an expense, to turn it into an entry.',
        },
        contacts: {
          title: 'Find your friends',
          body: 'Waves reads your contacts only to help you pick people to split with.',
        },
        notifications: {
          title: 'Stay in the loop',
          body: 'Get reminders and updates about your groups.',
        },
        location: {
          title: 'Add where you spent',
          body: 'Waves attaches a place to an expense only when you ask it to.',
        },
        camera: {
          title: 'Use your camera',
          body: 'Take a photo of a receipt or a profile picture.',
        },
        photos: {
          title: 'Use your photos',
          body: 'Pick a picture from your library for a receipt or profile.',
        },
      },
    },
    dictationFailed: 'Dictation could not start. Type the note instead.',
    dictationErrors: {
      notAllowed: 'Waves needs permission to use the microphone. You can turn it on in Settings.',
      noSpeech: 'Did not catch anything. Tap the mic and speak again.',
      audioBusy: 'The microphone is busy. Close anything else that is recording and try again.',
      network: 'Speech recognition needs a connection on this phone. Type the note instead.',
      languageNotSupported: 'This phone cannot recognise that language yet. Type the note instead.',
      stopped: 'Dictation stopped. Type the note instead.',
    },
    stopDictating: 'Stop dictating',
    dictateNote: 'Dictate the note',
    updateWaves: 'Update Waves',
    alreadyUpdated: 'I have already updated',
    update: 'Update',
    updateNow: 'Update now',
    newVersion: 'New version',
    notNow: 'Not now',
    changeGroupPhoto: 'Change group photo',
    addGroupPhoto: 'Add a group photo',
    changeYourPhoto: 'Change your photo',
    addYourPhoto: 'Add a photo',
    followMyPhone: 'Follow my phone',
    currentlyLanguage: 'Currently {language}',
    rightToLeft: 'right to left',
    withLabel: 'With',
    settleNoDetailsTitle: 'No {rail} details yet',
    settleNoDetailsBody:
      "{name} hasn't added how they're paid. Settle in cash, or ask them to add it.",
    settleRailFallback: 'payment',
    settlePayTitle: 'Pay {name}',
    settlePayBody: '{rail}\n{handle}\n\nThen come back and record it.',
    settleSendTo: 'Send to',
    recordYes: 'Yes, record it',
    recordNo: 'No',
    recordIt: 'Record it',
    tripDatesTitle: 'Trip dates',
    aboutTripDates: 'About trip dates',
    tripDatesBody:
      'While the trip is on, everybody gets a nudge to add what they spent — at breakfast about yesterday, and at the end of the day about today. Nobody is asked about a day they have already added to.',
    bankRateNote: 'Your bank’s rate, markup included — this is what your statement says.',
    listening: 'Listening…',
    micStarting: 'Starting…',
    whereSettle: 'Where does this group settle?',
    youHaveVersion: 'You have {installed}',
    versionAvailable: ' · {latest} is available',
    gotIt: 'Got it',
    copied: 'Copied',
    tapToCopy: 'Tap the button to copy',
    insightsLiveNote:
      'Live expenses only — an edited expense counts at what it now says, and a deleted one does not count at all. Amounts are never converted between currencies.',
    nameAloneBody:
      'A name alone is enough — nobody needs the app, or an email, to be part of the split. An address just means you can send them the link. When they join later they can claim everything already recorded under their name.',
    noUpiYet: 'no UPI ID yet',
    noPaymentYet: 'no payment details yet',
    csvCurrencyMismatch:
      'This file is in {fileCur} and this group keeps its money in {groupCur}. Importing it would need a rate for every row, and the file does not carry one — start a {fileCur} group for it instead.',
    rateFetchFailedSuffix: ' — you can type the rate instead',
    settlesInHint: 'This group settles in {currency}',
    howDoYouKnowRate: 'This group settles in {currency}. How do you know the rate?',
    todaysRate: 'Today’s rate',
    statementAmountLabel: 'Amount on your statement, in {currency}',
    amountChargedIn: 'Amount charged in {currency}',
    fxOneEquals: '1 {from} = ? {to}',
    fxRateFromTo: 'Rate from {from} to {to}',
    convertedApprox: '≈ {amount} in {currency}',
    rateStoredNote:
      'Rate {rate} from {source}. Stored with the expense, so this converts the same way later.',
    rateSourceEcb: 'the ECB',
    rateSourceImplied: 'your statement',
    rateSourceYou: 'you',
    noRateNote:
      'Without a rate the expense still saves — it just stays in {currency}, and the group keeps a separate {currency} balance.',
    versionStoppedBody:
      'This version can no longer talk to Waves, so it has been stopped rather than left to show you numbers that might be wrong.',
    newWavesOut: 'A new Waves is out',
    wavesVersionOut: 'Waves {latest} is available',
  },
  smsImport: {
    dateNotInMessage: 'The message did not say which day this was.',
    hardToRead: 'Some of this message was hard to read.',
  },
  askCard: {
    shortSpent: 'This period',
    shortPrevious: 'Before',
    title: 'Ask Waves',
    pro: 'PRO',
    placeholder: 'Ask or tell Waves anything…',
    speak: 'Speak your question',
    chipUp: 'Why is {category} up {pct}%?',
    chipWhere: 'Where did most go this month?',
    chipSubs: 'Which subscriptions do I pay?',
    chipBiggest: 'What was my biggest expense?',
    chipMonth: 'How much did I spend this month?',
    chipOwed: 'Who owes me money?',
    followUp: 'Ask a follow-up',
    close: 'Close',
    retry: 'Try again',
    freeLine: 'Answers come with Pro',
    tryPro: 'Try Pro',
  },
  spendingAsk: {
    title: 'Ask Waves',
    tileSub: 'Ask in plain words',
    sub: 'Ask a question about your own money.',
    ledgerNote:
      'Based on your personal ledger only. Amounts are worked out by the app, not guessed.',
    period: 'This month so far: {from} to {to}',
    periodLast: 'Last month: {from} to {to}',
    thisMonth: 'This month',
    lastMonth: 'Last month',
    q1: 'Where did my money go this month?',
    q2: 'Which subscriptions am I paying for?',
    q3: 'Am I spending more on food than last month?',
    placeholder: 'Ask Waves anything',
    send: 'Ask',
    asking: 'Looking at your ledger',
    counter: '{n} of {max}',
    facts: 'The numbers',
    subscriptions: 'Likely subscriptions',
    subscriptionsHint: 'Found from charges that repeat on a schedule.',
    monthly: 'Monthly',
    weekly: 'Weekly',
    yearly: 'Yearly',
    lastCharge: 'Last charged {date}',
    yourQuestion: 'Your question',
    askAnother: 'Ask another question',
    aiAnswer: 'AI answer',
    basedOnData: 'Based on your data only',
    tileSpent: 'Spent this period',
    tilePrevious: 'Spent in previous period',
    tileChange: 'Change',
    tileCategory: '{name}: change',
    tileMerchant: 'Top merchant',
    lower: '{n}% lower',
    higher: '{n}% higher',
    vsPrevious: 'than the previous period',
    failed: 'That did not work. Your question is still here, try again.',
    rate: 'Too many questions at once. Wait a moment and try again.',
    unavailable: 'Asking is not available right now.',
    quota: 'You have used all {limit} questions this month.',
    paywallTitle: 'Ask Waves',
    paywallBody:
      'Waves Pro answers questions like where your money went and which subscriptions you pay for.',
    unlock: 'Unlock with Pro',
    back: 'Back',
  },
  askChat: askChatEn,
  allActions: {
    title: 'Hi, {name}',
    subtitle: 'What do you want to do today?',
    open: 'All actions',
    search: 'Search actions',
    noMatch: 'No action matches that.',
    chipAll: 'All',
    chipPersonal: 'Personal',
    chipFamily: 'Family',
    chipGroups: 'Groups',
    chipCompany: 'Business',
    quick: 'Quick',
    quickSub: 'Most used',
    personal: 'Personal',
    personalSub: 'Only you',
    family: 'Family',
    groups: 'Groups & friends',
    groupsSub: 'Split and settle',
    company: 'Business',
    voiceTitle: 'Not sure where it is?',
    voiceSub: 'Just say it: “add 200 for lunch with Renee”',
    tiles: {
      addExpense: 'Add expense',
      scanBill: 'Scan bill',
      voice: 'Add by voice',
      askAi: 'Ask AI',
      transactions: 'Transactions',
      budgets: 'Budgets',
      recurring: 'Recurring',
      loans: 'Loans',
      calendar: 'Calendar',
      bigBills: 'Big bills',
      spending: 'Spending',
      recap: 'Recap',
      rentals: 'Rentals',
      vehicles: 'Vehicles & licence',
      kids: 'Kids',
      investments: 'Investments',
      accounts: 'Money',
      credits: 'Credits',
      sharedRentals: 'Shared rentals',
      familyGroup: 'Family group',
      dates: 'Dates',
      newGroup: 'New group',
      addFriend: 'Add friend',
      settleUp: 'Settle up',
      groups: 'Groups',
      review: 'Review',
      entries: 'Entries',
      attendance: 'Attendance',
      wages: 'Wages',
      work: 'Work',
      clients: 'Clients',
      vendors: 'Vendors',
      bills: 'Bills',
      payments: 'Payments',
      tickets: 'Tickets',
      files: 'Files',
      team: 'Team',
      statements: 'Statements',
    },
  },
  statementImport: {
    title: 'Import a statement',
    tileSub: 'From your bank, as a file',
    intro:
      'Bring in a bank statement as drafts you check in Review. Nothing is added until you say so.',
    chooseFile: 'Choose a file',
    choosePhoto: 'Choose a screenshot',
    supported: 'CSV, Excel, OFX or QFX, PDF, or a screenshot of a statement page.',
    consent:
      'Waves reads this statement with AI. Account numbers are hidden first and nothing is kept.',
    pdfNotYet:
      'PDF statements are not supported in this version yet. Download the CSV or Excel version from your bank, or use a screenshot.',
    freeNote: 'Free shows a preview of your statement. Pro imports it.',
    freeFirst: 'Your first statement is free',
    freeFirstUpsell: 'Import every month with Pro',
    previewsLeft: '{n} previews left this month',
    noPreviewsLeft: 'You have used your previews this month.',
    reading: 'Reading your statement',
    readingPage: 'Reading page {done} of {total}',
    passwordTitle: 'This PDF is locked',
    passwordHint: "Often your date of birth or part of your customer ID. Check the bank's email.",
    passwordLabel: 'Password',
    passwordSubmit: 'Unlock',
    wrongPassword: 'That password did not open the file.',
    previewHeading: '{n} transactions · {amount} spent',
    previewLocked: 'See every transaction and add them to Review with Pro.',
    unlock: 'Import with Pro',
    summary: '{added} added to Review · {skipped} duplicates skipped',
    moneyOut: 'Money out',
    moneyIn: 'Money in',
    noteBalance: "The balance doesn't add up here",
    noteLow: 'Hard to read, check it',
    noteLikelyDup: 'Looks like one you already have',
    notePossibleDup: 'Might be one you already have',
    noteNoDate: 'No date found, today is used',
    add: 'Add {n} to Review',
    added: '{n} added to Review. They stay on this phone until you use them.',
    enriched: '{n} matched a bank message and were updated.',
    openReview: 'Open Review',
    another: 'Import another',
    tickAll: 'Tick all',
    untickAll: 'Untick all',
    errUnreadable: 'That file could not be read.',
    errEmpty: 'That file has nothing in it.',
    errTooLarge: 'That file is too large. The limit is 10 MB.',
    errUnknown: 'Waves does not recognise this layout yet. Try the PDF or a screenshot with Pro.',
    errTooManyRows: 'That statement has more than 5,000 transactions. Try a shorter period.',
    errQuota: 'You have used all {limit} statement imports this month.',
    errUnavailable: 'Statement import is not available right now. Try again later.',
    errRate: 'Too many requests. Wait a moment and try again.',
    errDense: 'Those pages are too dense to read. Try a shorter statement.',
    errRefused: 'The reader declined to read that file.',
    errExpired: 'This import took too long. Start it again.',
    errGeneric: 'Something went wrong reading that statement. You have not been charged an import.',
    errFreePhoto: 'Reading a screenshot comes with Waves Pro.',
    errNothingFound: 'No transactions were found in that file.',
    errPdfNotPdf: 'That file is not a PDF.',
    errPdfTooManyPages: 'That PDF has more than 60 pages. Try a shorter period.',
    errOpenFile:
      'Waves could not open that file. Save it to Files on your phone, then choose it again.',
    errUpdateApp: 'Reading this file needs a newer version of Waves. Update the app and try again.',
    dateAmbiguous:
      'Some dates in this file could be read as day/month or month/day. Waves used {order}. Check a few rows, or switch.',
    orderDmy: 'day/month',
    orderMdy: 'month/day',
    readAsOther: 'Read as {order}',
    currencyChange: 'Currency: {code}',
  },
  smsInbox: {
    selected: { one: '{n} selected', other: '{n} selected' },
    selectAll: 'Select all',
    selectNone: 'Clear',
  },
  itemize: {
    title: 'Split by item',
    notAMember: 'You are not a member of this group',
    invalidTaxOrTip: 'Enter a valid amount for tax and tip.',
    defaultDescription: 'Itemized bill',
    sharedNow: 'Everybody in the group can see this bill now. Tap the lines you had.',
    splittingTogether: 'Splitting together',
    splittingTogetherNote:
      'Everybody in the group is looking at these lines. Tap the ones you had — they see it as you do it. The lines cannot change now, because a claim is pinned to its line.',
    everyoneHasAPhone: 'Everyone at the table has a phone?',
    handOverNote:
      'Hand these lines to the group and they each tap what they had, on their own phone. Check the lines first — once anybody has claimed one, the list is fixed.',
    sharing: 'Sharing…',
    splitTogether: 'Split together',
    whatWasTheBillFor: 'What was the bill for?',
    descriptionPlaceholder: 'Dinner at Anjappar',
    descriptionLabel: 'Bill description',
    addALine: 'Add a line',
    itemPlaceholder: 'Biryani',
    itemName: 'Item name',
    itemAmount: 'Item amount',
    unclaimed: 'nobody has claimed this',
    splitWays: { one: 'to one person', other: 'split {n} ways' },
    taxAndTipNote: 'Tax and tip — prorated by what each person ordered',
    taxRow: 'Tax / service',
    tipRow: 'Tip',
    taxAmount: 'Tax amount',
    tipAmount: 'Tip amount',
    total: 'Total',
    someone: 'Someone',
    waitingForLines: 'Waiting for the lines from this bill.',
    addTheLines: 'Add the lines from the bill and tap who had what.',
    stillUnclaimed: {
      one: '{n} line still unclaimed — nobody pays for a dish nobody ordered.',
      other: '{n} lines still unclaimed — nobody pays for a dish nobody ordered.',
    },
    tapWhoHadEach: 'Tap who had each line to see the split.',
    taxAndTipShared: 'Tax and tip of {amount} are shared in proportion to each person’s items.',
    scanTitle: 'Scan the receipt',
    scanBody:
      'Scan the bill and the items come out filled in. Check them before saving — entering them by hand is always free.',
    scanReadItems: {
      one: 'Read {n} item. Check it, then tap who had what.',
      other: 'Read {n} items. Check them, then tap who had what.',
    },
    scanCheckLines: 'Some lines need checking before this can be saved.',
    problemNoItems: 'No line items were found on this receipt.',
    problemNegativeLine: '“{label}” came out negative — it may be a discount printed as a line.',
    problemLowConfidence: '“{label}” was hard to read — check the name and amount.',
    problemDoesNotReconcile:
      "The lines don't add up to the total on the receipt. Something was misread — check the amounts before saving.",
    carriedOver: 'Carried over from the scan. Check the lines, then tap who had what.',
    notYours: 'They are on Waves — they tap their own lines.',
    itemFallback: 'Item {n}',
    removeItem: 'Remove {label}',
    oldEntryKept: 'Saved, but the earlier voice entry is still there. Delete it from the list.',
    hadItem: '{name} had {label}',
  },
  groupImport: {
    menu: 'Import expenses',
    emptyLink: 'Import from Excel, CSV or Splitwise',
    titleNamed: 'Import into {group}',
    titleLead: 'Import into',
    sourceIntro: 'Where are these expenses now? Pick one, then choose the file.',
    sourceFileTitle: 'From Excel or CSV',
    sourceFileHint: 'Pick a file on your phone (Google Sheets, Excel, Tricount…)',
    sourceSplitwiseTitle: 'From Splitwise',
    sourceSplitwiseHint: 'Pick the file you downloaded from Splitwise',
    sourceShotTitle: 'From a screenshot',
    sourceShotHint: 'Pick a photo of a list, bank app or chat',
    proBadge: 'PRO',
    seeExamples: 'See CSV examples and get a template',
    nothingAdded: 'Nothing is added until you review it.',
    nothingAddedBody: 'We’ll show you a preview to confirm before anything is imported.',
    reading: 'Reading the file…',
    parsing: 'Checking the rows…',
    errTooLarge:
      'That file is over {mb} MB. Split it into smaller files and import them one at a time.',
    errTooMany: 'That file has more than {n} rows. Split it into parts of up to {n} rows.',
    errEmpty: 'We couldn’t find any expenses in this file.',
    errEncoding: 'Some characters didn’t come through. Save the file as “CSV UTF-8” and try again.',
    errUnreadable: 'We couldn’t open that file. Try saving it as CSV or Excel (.xlsx).',
    errNoColumns: 'We couldn’t find a date, a description and an amount in this file.',
    errNoRows: 'We couldn’t find any expenses in this file.',
    upsellTitle: 'Snap a list, we’ll type it in',
    upsellBody:
      'Screenshot import comes with Waves Pro. Photos of lists, bank apps and chats become expenses you check before anything is added.',
    seePlans: 'See plans',
    useCsv: 'Use a CSV instead (free)',
    examplesTitle: 'CSV examples',
    exTabSimple: 'Simple',
    exTabSplit: 'Split',
    exTabSplitwise: 'Splitwise',
    exSimple: 'Each row is split equally between everyone in the group.',
    exSplit: '“Name:2” means two shares. Leave Split between empty for everyone.',
    exSplitwise: 'Each person’s column is what they’re up (+) or down (−) on that row.',
    headersNote: 'Column headings in your own language work too.',
    shareTemplate: 'Share template',
    copyExample: 'Copy example',
    copied: 'Copied',
    templateShareTitle: 'Import template',
    templateFailed: 'Couldn’t make the template. Please try again.',
    columnsTitle: 'Check the columns',
    columnsHint: 'We matched what we could. Change any column that’s wrong.',
    columnFallback: 'Column {n}',
    chooseColumn: 'What is “{header}”?',
    colDate: 'Date',
    colDescription: 'Description',
    colAmount: 'Amount',
    colCurrency: 'Currency',
    colPaidBy: 'Paid by',
    colSplit: 'Split between',
    colCategory: 'Category',
    colType: 'Type',
    colPerson: 'Amount owed by a person',
    colIgnore: 'Ignore',
    dateOrderTitle: 'Which comes first in your dates?',
    dateDayFirst: 'Day first',
    dateMonthFirst: 'Month first',
    dateReadsAs: '{raw} reads as {date}',
    decimalTitle: 'How are decimals written?',
    previewTitle: 'First rows, as we’ll read them',
    previewUnreadable: 'Can’t read this row',
    needAmount: 'Choose an Amount column to continue.',
    continueLabel: 'Continue',
    peopleTitle: 'Who is who',
    peopleHint: 'The file names people. Say who each one is in this group.',
    matchedByName: 'Matched by name',
    chooseWho: 'Choose who',
    addAsNew: 'Add as new person',
    addRestAsNew: 'Add the rest as new people',
    mergeWarning: '{names} will be treated as one person',
    whoIsName: 'Who is {name}?',
    personMapped: '{name} is {who}. Tap to change.',
    reviewTitle: 'Review',
    summaryExpenses: {
      one: '{n} expense',
      other: '{n} expenses',
    },
    summarySettlements: {
      one: '{n} payment',
      other: '{n} payments',
    },
    summaryNewPeople: {
      one: '{n} new person',
      other: '{n} new people',
    },
    summaryOtherCurrency: {
      one: '{n} in another currency, not in the total',
      other: '{n} in other currencies, not in the total',
    },
    summaryRange: '{from} – {to}',
    summaryLeft: {
      one: '{n} left out',
      other: '{n} left out',
    },
    changesTitle: 'What this changes',
    changesNote: 'Each person’s balance after the ticked rows, in the group’s currency.',
    changesMore: { one: '+{n} more person', other: '+{n} more people' },
    filterAll: 'All',
    filterAttention: 'Needs attention',
    filterWont: 'Won’t import',
    filterDuplicates: 'Possible duplicates',
    noneHere: 'Nothing here.',
    ctaExpenses: {
      one: 'Import {n} expense',
      other: 'Import {n} expenses',
    },
    ctaItems: {
      one: 'Import {n} item',
      other: 'Import {n} items',
    },
    ctaNothing: 'Nothing to import',
    rowPaid: '{who} paid',
    rowSplit: {
      one: '{who} paid · for {n} person',
      other: '{who} paid · split {n} ways',
    },
    rowSettlement: '{from} paid {to}',
    duplicateOf: 'Looks like “{description}” on {date} ({amount}), already in this group',
    foreignNote: 'In {currency}; balances use the group’s rate',
    stateWont: 'won’t be imported',
    stateDuplicate: 'possible duplicate',
    stateAttention: 'needs attention',
    editHint: 'Opens the row to edit',
    edited: 'Edited',
    editTitle: 'Edit row',
    fieldDescription: 'Description',
    fieldAmount: 'Amount',
    fieldDate: 'Date (YYYY-MM-DD)',
    fieldPayer: 'Paid by',
    fieldSplit: 'Split between',
    fieldCategory: 'Category',
    everyone: 'Everyone',
    categoryNone: 'None',
    resetRow: 'Undo my changes',
    invalidAmount: 'Enter an amount above zero.',
    invalidDate: 'Use the form YYYY-MM-DD.',
    committing: 'Importing…',
    rowsProgress: '{done} of {total} rows',
    waitingTitle: 'Waiting for a connection',
    waitingHint: 'Keep Waves open. It will import when you’re back online.',
    failedTitle: 'Couldn’t finish importing',
    partialNote: 'Some rows may already be in. Trying again won’t add them twice.',
    tryAgain: 'Try again',
    resultImported: {
      one: 'Imported {n} expense into {group}',
      other: 'Imported {n} expenses into {group}',
    },
    resultSettlements: {
      one: '{n} payment recorded',
      other: '{n} payments recorded',
    },
    resultPeople: {
      one: '{n} new person added',
      other: '{n} new people added',
    },
    resultInvite: 'Invite them',
    resultLeftOut: {
      one: '{n} row left out',
      other: '{n} rows left out',
    },
    openGroup: 'Open group',
    undo: 'Undo import',
    undoing: 'Undoing…',
    undoneTitle: {
      one: 'Undone: {n} expense removed',
      other: 'Undone: {n} expenses removed',
    },
    undoHint: 'You can undo this for 24 hours, as long as nothing from it has been edited.',
    undoEdited:
      'Something from this import has been edited since, so it can’t be undone in one go.',
    undoExpired: 'An import can only be undone within 24 hours.',
    undoNotAllowed: 'Only the person who imported this, or a group admin, can undo it.',
    undoFailed: 'Couldn’t undo the import. Please try again.',
  },
  importLedger: {
    anExistingGroup: 'An existing group',
    anExistingGroupHint: 'Add to a group you already have',
    chooseGroup: 'Choose a group',
    tapToChange: 'Tap to change',
    importFailed: 'Could not bring in that file. Please try again.',
    splitwiseTitle: 'Import a Splitwise export',
    ledgerTitle: 'Import a ledger',
    splitwiseHowTo: 'In Splitwise: open a group, then Export as spreadsheet.',
    wavesHowTo: 'In Waves: Settings → Your data → Export your data.',
    bringHistory: 'Bring your history across',
    free: 'free',
    ledgerHowTo: 'Everyone named in the file joins the group. They don’t need the app.',
    chooseFile: 'Choose a file',
    fromSplitwise: 'Import from Splitwise',
    fromOther: 'Import another file',
    chosenFile: 'Chosen: {name}',
    chooseDifferentFile: 'Choose a different file',
    whichGroup: 'Which group',
    groupNumber: 'Group {n}',
    isThisYou: 'Is this you?',
    whichOneIsYou: 'Which one is you?',
    tapYourName: 'Tap your name in the list.',
    weThinkYou: 'We think this is you. Tap to change.',
    thisIsMe: 'This is me',
    thisIsMeFor: 'Mark {name} as me',
    personIsYou: '{name} is you.',
    notInFile: "I'm not in this file",
    pickYouFirst: 'Pick which one is you first, or choose "I\'m not in this file".',
    tapTagToLink: 'Tap a tag to link someone already in the group.',
    personIsMapped: '{name} is {who}. Tap to change.',
    addAsNew: 'Add as new',
    newPerson: 'New person',
    importedGroup: 'Imported group',
    rowsLeftOut: 'Rows left out',
    rowsLeftOutNote:
      'Everything else still imports. These are named so you can add them by hand rather than discover later that they are missing.',
    fileWide: 'File',
    rowNumber: 'Row {n}',
    problemUnreadable: "Couldn't read this row, so it was left out.",
    problemDoesNotBalance: "The amounts on this row don't add up, so it was left out.",
    problemUnknownCurrency: "The currency on this row isn't one Waves knows.",
    problemDuplicatePerson: 'The same person appears in more than one column.',
    problemNonPositiveCost: 'The cost on this row must be more than zero.',
    problemNoPeople: "Couldn't find anybody in this file to import.",
    problemNoRows: 'There is nothing in this file to import.',
    problemNotAnExport: "That file isn't a Waves export.",
    problemNewerFormat:
      'That file was saved by a newer version of Waves. Update the app and try again.',
    problemAmbiguousDate:
      'Dates like 03/04/2026 can be read two ways, so check the day and month order.',
    problemMixedDates:
      "This file mixes day-first and month-first dates, so this date couldn't be read.",
    problemTooManyDecimals: 'The amount on this row has more decimals than its currency allows.',
    problemRefund:
      "Refunds aren't supported yet. Remove the minus sign to import this as an expense.",
    problemUnknownPerson: "This row names someone who isn't in the file.",
    problemSplitMismatch: "The split on this row doesn't add up to its cost.",
    problemPercentNot100: "The percentages on this row don't add up to 100.",
    problemTooManyRows: 'This file has too many rows. Split it into parts of up to 2,000 rows.',
    problemFileTooLarge: 'This file is too large to import. Keep it under 5 MB.',
    problemEncoding: "Some characters in this file couldn't be read and may look wrong.",
    problemLikelyDuplicate: "This looks like an expense that's already in the group.",
    problemLowConfidence: 'This value was hard to read, so please check it.',
    problemNotAnExpense: 'This line looks like a total or a heading, not an expense.',
    problemPayerEstimated: "Who paid wasn't spelled out, so the payment was estimated.",
    problemUnexpectedSettlement:
      'A payment should be one person paying one other person the full amount.',
    whereItGoes: 'Where it goes',
    aNewGroup: 'A new group',
    namedAfterFile: 'Named after the file',
    importing: 'Importing…',
    importCount: { one: 'Import {n} expense', other: 'Import {n} expenses' },
    chooseWhoIs: 'Choose who {name} is',
    chooseWhoArePlural: { one: 'Choose who {n} person is', other: 'Choose who {n} people are' },
    imported: 'Imported',
    openTheGroup: 'Open the group',
    importedCount: {
      one: '{n} expense imported. It is saved on this phone and will sync when there is a connection.',
      other:
        '{n} expenses imported. They are saved on this phone and will sync when there is a connection.',
    },
    expenseCount: { one: '{n} expense', other: '{n} expenses' },
    settlementCount: { one: '{n} settlement', other: '{n} settlements' },
    settlementsPending: {
      one: '{n} awaits confirmation from the person paid',
      other: '{n} await confirmation from the people paid',
    },
    peopleCount: { one: '{n} person', other: '{n} people' },
    peopleAdded: {
      one: '{n} person added, waiting to be claimed',
      other: '{n} people added, waiting to be claimed',
    },
    rowsSkipped: { one: '{n} row will be skipped', other: '{n} rows will be skipped' },
    andMore: '…and {n} more.',
    fromWavesNote:
      'Balances and settlements come across exactly. Edit history and how past payments were split do not — nobody’s balance changes.',
    fromSplitwiseNote:
      'Balances come across exactly. Who paid is worked out, not recorded — every row is marked, and you can correct it.',
    otherCurrenciesNote: 'Amounts here are {currency}. {others} come across too, unconverted.',
    noGroupsInFile: 'That file has no groups to import.',
    couldNotFindYou: 'Could not find you in that group. Open it and try again.',
    reading: 'Reading the file…',
    parsing: 'Working through the rows…',
    importingCount: { one: 'Importing {n} expense…', other: 'Importing {n} expenses…' },
    splitwiseGroupName: 'Splitwise',
    importingNamed: 'Importing {name}…',
    addedNamed: '{name} added',
    helpTitle: 'How importing works',
    nameItBelow: 'Name it below',
    waitingNamed: '{name} — waiting for a connection',
    waitingHint: 'It will import the moment you are back online.',
    helpOffline: 'No connection? It imports when you’re back online.',
    alreadyImporting: 'An import is already running. Give it a moment to finish.',
  },
  pickers: {
    contactsDeniedTitle: 'Contacts are switched off',
    contactsDenied:
      'Waves cannot see your contacts. You can still add people by typing a name, an email or a number — nothing about a group needs your address book.',
    openSettings: 'Open settings',
    contactsUnavailableTitle: 'Couldn’t open your contacts',
    contactsUnavailable:
      'Waves could not read the address book on this phone. Nothing is wrong with your permissions — add people by typing a name, an email or a number instead.',
    tryAgain: 'Try again',
    searchContacts: 'Search contacts',
    contactCount: { one: '{n} contact', other: '{n} contacts' },
    clearSearch: 'Clear search',
    nobodyHere: 'Nobody here',
    noContactMatches: 'No contact matches that. Try a name, a phone number or an email.',
    noneHasEmailOrNumber: 'None of your contacts has an email or number.',
    onlyPickedAreSent:
      'Only the people you pick are sent to Waves. Your contacts stay on this phone.',
    jumpToLetter: 'Jump to a letter',
    country: 'Country',
    dialCodeTitle: 'Country code',
    searchCountry: 'Search countries',
    settlesWith: '{country} · settles with {rails}',
    notSet: 'Not set',
    notSetRails: 'Bank transfer, cash, Wise and Revolut',
    countryNote:
      'This decides how you can pay each other, and what currency a new expense starts in. Nothing already recorded changes.',
    starts: 'Starts',
    ends: 'Ends',
    pickEnd: 'Pick the end',
    dayCount: { one: '{n} day', other: '{n} days' },
    dailyReminders: 'Daily reminders',
    breakfast: 'Breakfast',
    endOfDay: 'End of day',
    clearDates: 'Clear dates',
    datesSheetSubtitle: 'Select the start and end dates for this group',
    startDate: 'Start date',
    endDate: 'End date',
    daysSelected: { one: '{n} day selected', other: '{n} days selected' },
    noDatesSelected: 'No dates selected',
    saveDates: 'Save dates',
    nobodyPickedYet: 'Nobody picked yet',
    personCount: { one: '{n} person', other: '{n} people' },
    alreadyAddedName: '{name}, already added',
    alreadyInGroup: 'Already in this group',
    splitWithBefore: 'People you split with',
    knownInGroup: 'Already in {group}',
    knownInGroups: { one: 'In {n} of your groups', other: 'In {n} of your groups' },
    contactsLimited: 'You gave Waves only some of your contacts. Open settings to let it see more.',
    removeName: 'Remove {name}',
    remindZoneNote: 'Asked in {zone} — where the trip is, not where each person is.',
    useMyTimezone: 'Use my timezone ({zone})',
    fromYourContactsSubtitle: 'Select people to add to Waves',
    filterAll: 'All',
    filterSelected: 'Selected',
    peopleSelectedCount: { one: '{n} person selected', other: '{n} people selected' },
    clearAllSelected: 'Clear all',
    addPeopleToWaves: { one: 'Add {n} person to Waves', other: 'Add {n} people to Waves' },
  },
  activityFilter: {
    open: 'Filter by date',
    from: 'From',
    to: 'To',
    apply: 'Show results',
    clear: 'Clear',
    clearFilter: 'Clear date filter',
    today: 'Today',
    last7: 'Last 7 days',
    last30: 'Last 30 days',
    thisMonth: 'This month',
    noneTitle: 'Nothing in this range',
    noneBody: 'No activity falls on the dates you picked. Try a wider range or clear the filter.',
  },
  activityFeed: {
    all: 'All',
    added: 'Added',
    edited: 'Edited',
    deleted: 'Deleted',
    split: 'Split',
    chipCount: '{label} ({n})',
    dayCount: { one: '{n} activity', other: '{n} activities' },
    dayToggleHint: 'Shows or hides this day',
    headline: '{verb} {noun}',
    verbAdded: 'Added',
    verbEdited: 'Edited',
    verbDeleted: 'Deleted',
    verbSplit: 'Split',
    verbResplit: 'Re-split',
    verbUndid: 'Undid',
    verbRemoved: 'Removed',
    nounExpense: 'expense',
    nounExpenses: 'expenses',
    nounMember: 'member',
    nounResplit: 're-split',
    rowExpense: 'Expense',
    by: 'by {who}',
    noneTitle: 'Nothing of this kind',
    noneBody: 'No activity here matches this filter yet.',
    showAll: 'Show all',
    addWithVoice: 'Add with voice',
  },
  upgradeScreen: {
    promise: 'No subscriptions. No locked ledger.',
    moreScans: 'More scanned bills',
    moreScansBody:
      'Photograph a receipt and have the lines read off it. Every scan costs real money to run, which is the honest reason it is the thing with a limit.',
    biggerTransfers: 'Bigger exports and imports',
    biggerTransfersBody:
      'Your data is yours and leaves in full for free. Larger jobs and scheduled backups are the convenience.',
    nothingToBuy: 'Nothing to buy yet',
    nothingToBuyBody:
      'This is the door, not the shop. When there is something worth paying for it will be here, with the price on it and no surprises.',
    whatWouldCost: 'What would ever cost money',
    whatNeverWill: 'What never will',
    whatNeverWillBody:
      'The ledger. Groups, expenses, splits, balances, settling up, and getting all of it back out again — {free}. A ledger you can only half read is not a ledger.',
    plansTitle: 'Waves Pro',
    plansBody:
      'More scans, bigger transfers and advanced AI voice: 100 commands a month. The ledger stays free.',
    seePlans: 'See plans',
    onPlan: 'You are on Waves {plan}',
    plansPromise: 'The ledger is never locked.',
    manageSubscription: 'Manage subscription',
    whatCosts: 'What the plans add',
  },
  purchases: {
    title: 'Purchases',
    row: 'Purchases',
    rowHint: 'Plan, history, receipts',
    link: 'Purchases and receipts',
    proMonthly: 'Waves Pro · Monthly',
    proYearly: 'Waves Pro · Yearly',
    status: {
      active: 'Active',
      trial: 'Trial',
      renewsOff: 'Renews off',
      billingIssue: 'Payment issue',
      expired: 'Expired',
      refunded: 'Refunded',
      promo: 'Promo',
    },
    test: 'TEST',
    renews: 'Renews {date}',
    ends: 'Ends {date}',
    ended: 'Ended {date}',
    promoUntil: 'Promo until {date}',
    billingIssueLine: 'Payment failed. Update your payment method by {date} to keep Pro.',
    changePlan: 'Change plan',
    manageOnAndroid: 'Manage on Android',
    manageOnIphone: 'Manage on your iPhone',
    receiptsNotePlay: 'Receipts and tax invoices are emailed by Google Play.',
    receiptsNoteApple: 'Receipts and tax invoices are emailed by the App Store.',
    help: 'Help',
    getReceipt: 'Get receipt',
    orderId: 'Order ID',
    contactSupport: 'Contact support',
    copied: 'Order ID copied',
    emptyTitle: 'No purchases yet',
    emptyBody: 'When you subscribe to Waves Pro, your plan and receipts show up here.',
    seePlans: 'See plans',
    googlePlay: 'Google Play',
    appStore: 'App Store',
  },
  paywall: {
    title: 'Choose your plan',
    proTitle: 'Pro',
    proTagline: 'Everything in Waves, including advanced AI voice',
    proBadge: 'Everything',
    trialBadge: { one: 'Pro trial · {n} day left', other: 'Pro trial · {n} days left' },
    keepPro: 'Keep Pro',
    featureScans: '{scans} receipt scans a month',
    featureDevices: 'Signed in on up to {devices} devices',
    featureTransfers: 'Bigger exports, imports and backups',
    featureVoice: 'Advanced AI voice: {commands} commands a month',
    perMonth: '/mo',
    perYear: '/yr',
    monthlyTab: 'Monthly',
    yearlyTab: 'Yearly',
    yearlySave: 'Save {percent}%',
    renewNote: 'Renews automatically until you cancel. Cancel anytime in your app store account.',
    loading: 'Loading prices…',
    unavailable: 'Plans could not be loaded. Check your connection and try again.',
    retry: 'Try again',
    subscribe: 'Get {plan}',
    subscribing: 'Subscribing…',
    currentPlan: 'Current plan',
    alreadySubscribed: 'You are on Waves {plan}.',
    purchased: 'Welcome to Waves {plan}.',
    restore: 'Restore purchases',
    restoring: 'Restoring…',
    restoredSuccess: 'Your purchase was restored.',
    restoredNothing: 'No previous purchase was found on this account.',
    purchasePending: 'Your purchase is pending approval. It unlocks as soon as it clears.',
    genericError: 'That did not go through. Try again in a moment.',
    terms: 'Terms',
    privacy: 'Privacy',
    heroTitle: 'Upgrade to Waves Pro',
    heroSubtitle:
      'More scans, bigger transfers and advanced AI voice. The basics stay free forever.',
    continueWith: 'Continue with {plan}',
    noPlans: 'Plans are not available right now.',
    freeTitle: 'What stays free?',
    freeGroups: 'Groups & splits',
    freeExpenses: 'Add & manage expenses',
    freeBalances: 'View balances & settle up',
    freeVoice: 'AI voice: 10 commands a month',
    alwaysFree: 'Always free',
    redeemTitle: 'Redeem a code',
    redeemHint: 'If somebody gave you one.',
  },
  planScreen: {
    freeCardTitle: 'Free · ₹0',
    freeCardSubtitle: 'The ledger, free forever.',
    freeFeatureExpenses: 'Unlimited expenses and splits',
    freeFeatureBalances: 'Balances and settle up',
    freeFeatureScans: '{scans} receipt scans a month',
    freeFeatureVoice: '{commands} AI voice commands a month',
    freeFeatureAds: 'AI voice and scans use credits — earn them free from Home',
    proCardSubtitle: 'Everything in Free, plus:',
    proFeatureNoAds: 'No ads',
    proFeatureScans: '{scans} receipt scans a month',
    proFeatureVoice: '{commands} AI voice commands a month',
    proFeatureDevices: 'Use on {devices} devices',
    ctaGetPro: 'Get Pro · {price}/{period}',
    alreadyPro: "You're on Pro",
    haveCode: 'Have a code?',
    title: 'Plans',
    heroEyebrow: 'GET MORE WITH WAVES',
    heroTitle: 'Simple plans to do more',
    heroBody:
      'Manage expenses, scan receipts and use AI with limits on Free, or go Pro for an ad-free experience.',
    freePrice: 'Free forever',
    freeCaption: 'A great way to get started.',
  },
  promo: {
    clear: 'Clear',
    row: 'Redeem a code',
    rowHint: 'If somebody gave you one',
    title: 'Redeem a code',
    intro: 'Codes are given out by hand — for a support case, a thank-you, or a trial.',
    placeholder: 'WAVES2026',
    redeem: 'Redeem',
    granted: 'Done',
    grantedBody: 'Pro is on until {until}. Nothing was charged, and nothing renews.',
    unknownCode: 'No code like that. Check the spelling — letters and numbers only.',
    expired: 'That code has passed its date.',
    exhausted: 'That code has been used as many times as it allows.',
    alreadyRedeemed: 'You have already used that one.',
    couldNotRedeem: 'The code could not be checked just now. Try again in a moment.',
  },
  referral: {
    row: 'Invite your friends',
    unavailable: 'Invites are not available right now.',
    rowHint: 'Earn 50 credits together',
    title: 'Invite your friends',
    headline: 'Invite a friend. You both get 50 credits.',
    body: 'Share a group with friends and unlock a little more from Waves.',
    share: 'Share invite link',
    shareMessage: 'I use Waves to split expenses with friends. Join me:',
    creditsEarned: '{credits} credits earned',
    rewardedCaption: '{n} of {cap} friends rewarded',
    pending: {
      one: 'Joined, not yet rewarded: {n} friend. You both get 50 credits after their first shared expense.',
      other:
        'Joined, not yet rewarded: {n} friends. You both get 50 credits after their first shared expense.',
    },
    capReached: "You've reached the 10-friend limit. Thanks for sharing Waves!",
    loadError: 'Could not load your invite. Try again in a moment.',
    haveCode: 'Got a code from a friend?',
    apply: 'Apply',
    yourCode: 'Your code',
    copyCode: 'Copy code',
    codeCopied: 'Copied',
    applied: 'Done. When you record your first shared expense, you both get 50 credits.',
    unknownCode: 'That code does not match anyone.',
    ownCode: 'That is your own code.',
    alreadyUsed: 'You have already used an invite.',
    notNew: 'Codes only work for new accounts, within 7 days of signing up.',
    couldNotApply: 'Could not apply the code. Try again in a moment.',
  },
  timeline: {
    fullScreen: 'Full screen map',
    exitFullScreen: 'Exit full screen',
    title: 'Your timeline',
    viewTimeline: 'Timeline',
    viewMap: 'Map',
    rangeTitle: 'Show',
    rangeAll: 'All time',
    range7: 'Last 7 days',
    range30: 'Last 30 days',
    range90: 'Last 90 days',
    groupTitle: 'Which group',
    allGroups: 'All groups',
    onlyMine: 'Only mine',
    youLent: 'you lent {amount}',
    youBorrowed: 'you borrowed {amount}',
    addedLater: 'Added later',
    empty: 'Nothing here yet',
    emptyBody: 'Expenses you add show up here, day by day.',
    backToFocus: 'Back to this expense',
    noPlaceTitle: 'Not on the map',
    noPlaceBody: 'These have no place. Open one and add where it happened.',
    noPins: 'No places yet',
    noPinsBody: 'Add a location when you save an expense and it lands here.',
    mapUnavailable: 'The map needs the latest version of the app.',
    focusNoPlace: 'This one has no place. Here is the rest of that day.',
    replay: 'Replay the day',
    stop: 'Stop',
    soFar: '{amount} so far',
    dayTotal: 'Day total',
    entryRow: 'Timeline',
    entryRowValue: 'See where it fits',
    seeOnMap: 'See on my map',
    openExpense: 'Opens the expense',
    quietFor: { one: '{n} hour later', other: '{n} hours later' },
    noPlaceCount: { one: '{n} has no place', other: '{n} have no place' },
    stops: { one: '{n} stop', other: '{n} stops' },
  },
  families: {
    countsAsChild: 'Counts as a child (half share)',
    countsAsAdult: 'Counts as an adult (full share)',
    empty: 'No subgroups yet',
    emptyBody:
      'Put people who pay together in one subgroup, like a family, a couple or a room. Name it anything you like. Tap + to start the first.',
    eachFamilyPays: 'Each subgroup pays',
    same: 'Same',
    bySize: 'By size',
    shareStatement: 'Share statement',
    shareStatementBody: 'Send this subgroup their bill',
    couldNotShare: 'Could not share the statement.',

    title: 'Subgroups',
    rowHint: 'People who settle together',
    summary: { one: '{n} subgroup', other: '{n} subgroups' },
    people: { one: '{n} person', other: '{n} people' },
    onTheirOwn: 'On their own',
    newFamily: 'New subgroup',
    namePlaceholder: 'e.g. Sharma family, Room 2',
    nameHint: 'A family, a couple, a room: any people who pay as one.',
    rename: 'Rename',
    deleteFamily: 'Delete subgroup',
    deleteBody: 'Nobody leaves the group — everyone in it is on their own again.',
    addToFamily: 'Add to a subgroup',
    moveTo: 'Move to {name}',
    removeFromFamily: 'Take out of the subgroup',
    head: 'Settles for the subgroup',
    makeHead: 'Make them settle for the subgroup',
    whoFor: '{name}',
    adminOnly: 'Only a group admin can change the subgroups.',
    splitBy: 'Split between',
    byPeople: 'People',
    byFamilies: 'Subgroups',
    byFamily: 'By subgroup',
    settlesForYou: '{name} settles for your subgroup',
    familyOwes: 'Your subgroup owes',
    familyIsOwed: 'Your subgroup is owed',
    byPerson: 'By person',
    partOf: 'Part of {name} — the subgroup settles together',
    couldNotSave: 'Could not save the subgroups.',
    changedElsewhere:
      'Someone else changed the subgroups. Here are the latest — make your change again.',
    subtitle: 'People who pay as one',
    members: { one: '{n} member', other: '{n} members' },
    settlesWith: '{count} · Settles with {name}',
    newFamilyBody: 'Create a new subgroup and add {name}',
    renameBody: 'Change the subgroup name',
    deleteRowBody: 'Permanently remove this subgroup',
    addTo: 'Add to {name}',
    whoIsIn: 'Who is in it?',
    create: 'Create subgroup',
    promptTitle: 'Anyone here paying together?',
    promptBody: 'Put a family, a couple or roommates in a subgroup. They split and settle as one.',
  },
  claims: {
    askToJoinAs: 'Ask to join as {name}',
    needsConfirming: 'An admin of the group confirms this before anything moves.',
    waitingTitle: 'Asked',
    waitingBody:
      'Somebody who runs {group} has to confirm you are {name}. You will hear either way — nothing has changed in the group yet.',
    joinAsNewInstead: 'Join as someone new instead',
    imNew: "I'm new",
    requestsTitle: 'Waiting to join',
    saysTheyAre: '{who} says they are {name}',
    approve: 'Confirm',
    decline: 'Not them',
    decideFailed: 'That could not be answered just now. Try again in a moment.',
    alreadyDecided: 'Somebody has already answered this one.',
    placeTaken: 'That place belongs to somebody now.',
    theyAreAlreadyIn: 'They are already in this group.',
    thisIsMe: 'This is me',
    thisIsMeHint: 'Everything filed under {name} becomes yours.',
    thisIsMeConfirmTitle: 'Are you {name}?',
    thisIsMeConfirmBody:
      'Everything filed under {name} moves to you, and you appear once in this group. An admin confirms it first.',
    thisIsMeConfirmBodyAdmin:
      'Everything filed under {name} moves to you, and you appear once in this group.',
    thisIsMeAsked: 'Asked. An admin of the group confirms it before anything moves.',
    thisIsMeDone: 'Done. Everything filed under {name} is yours now.',
    thisIsMeFailed: 'That could not be sent just now. Try again in a moment.',
    youHaveHistory:
      'You already have expenses in this group as yourself, so the two cannot be combined.',
    theyHaveHistory:
      'They already have expenses in this group as themselves, so the two cannot be combined.',
  },
  link: {
    placeholderTap: 'Not on Waves yet · tap to link',
    mergeSuggestTitle: 'Is {who} the same person as {name}?',
    mergeSuggestNo: 'Not the same',
    row: 'Link to a Waves user',
    rowHint: 'Say which person {name} really is.',
    pickGroupBody:
      '{name} is a placeholder in {n} groups. Each links on its own: pick one, then come back for the others.',
    waiting: 'Waiting for {who} to accept',
    waitingHint: 'Nothing changes until they say yes.',
    cancelAsk: 'Cancel the ask',
    sheetTitle: 'Who is {name}?',
    sheetHint: 'Pick the person, or find them by phone number or email.',
    inThisGroup: 'Already in this group',
    peopleYouKnow: 'People you know',
    searchPlaceholder: 'Name, phone number or email',
    noMatches: 'Nobody by that name. Try their phone number or email.',
    notFound: 'Nobody on Waves with that number or email, or they do not want to be found.',
    searching: 'Looking…',
    lookUp: 'Look up',
    mergeConfirmTitle: 'Merge {name} into {who}?',
    mergeConfirmBody:
      "{name}'s {expenses} and {balance} balance move to {who}. This can't be undone.",
    mergeExpenses: { one: '{n} expense', other: '{n} expenses' },
    mergeAction: 'Merge',
    mergeDone: 'Done. Everything under {name} is {who}’s now.',
    askConfirmTitle: 'Ask {who}?',
    askConfirmBody:
      'They get a message: “{me} says you are {name} in {group}”. Nothing changes until they accept.',
    askAction: 'Ask them',
    askSent: 'Asked. You will hear when {who} answers.',
    failed: 'That could not be done just now. Try again in a moment.',
    guest: 'They are using Waves as a guest. Ask them to sign up first.',
    thatIsYou: 'That is you. Use “This is me” instead.',
    rateLimited: 'You have asked a lot of people today. Try again tomorrow.',
    notAllowed: 'Only an admin of this group can do this.',
    notSavedYet: 'This person isn’t saved on the server yet. Try again once they are.',
    cardTitle: 'Is this you?',
    cardBody: '{who} says you are {name} in {group}.',
    cardHint: 'Accept, and everything filed under that name becomes yours.',
    accept: 'Yes, that is me',
    notMe: 'Not me',
    accepted: 'Done. You are in {group} now.',
    declined: 'Told them.',
    needsAccount: 'Sign up first — a guest cannot take a place in a group.',
    placeTaken: 'That place belongs to somebody now.',
    empty: 'Nothing is waiting on you.',
    screenTitle: 'Requests',
    inviteTitle: 'You are invited',
    inviteBody: '{who} wants to add you to {group}.',
    inviteHint:
      'Join to see the group and what is already split with you. Decline and nothing is added to your account.',
    join: 'Join',
    decline: 'Decline',
    joined: 'You joined {group}.',
    inviteDeclined: 'Declined. Nothing was added to your account.',
    invitedWaiting: 'Invited · waiting',
    invitedDeclined: 'Declined',
  },
  blocked: {
    row: 'Blocked people',
    rowHint: 'Names and faces you have hidden',
    title: 'Blocked people',
    emptyTitle: 'Nobody is blocked',
    emptyBody: 'Block someone and they show up here as a ghost — you can unblock them any time.',
    note: 'Blocking only hides how a person looks to you. It never changes what you owe or are owed.',
    action: 'Block',
    unblock: 'Unblock',
    confirmTitle: 'Block {name}?',
    confirmBody:
      'They will appear as an anonymous ghost everywhere in the app. Your balances with them do not change, and they are not told.',
    badge: 'Blocked',
  },
  netlog: {
    row: 'Network activity',
    rowHint: 'Every connection this phone made, kept only on it',
    title: 'Network activity',
    explainer:
      'What Waves called from this phone in the last 7 days. Background sync is shown as a count. This list never leaves your phone.',
    empty: 'No connections recorded yet.',
    emptyFiltered: 'Nothing under this filter.',
    today: 'Today',
    yesterday: 'Yesterday',
    filterAll: 'All',
    clear: 'Clear',
    clearTitle: 'Clear this list?',
    clearBody: 'This empties the list on this phone. It does not change anything Waves does.',
    clearConfirm: 'Clear',
    statusFailed: 'failed',
    statusOffline: 'offline',
    rowLabel: '{time}, {call}, {status}',
    statusOk: 'OK',
    syncSummary: { one: 'Sync · {n} time in 7 days', other: 'Sync · {n} times in 7 days' },
    syncLast: 'Last sync {time}',
    calls: {
      exchangeRate: 'Exchange rate',
      statement: 'Read a statement',
      screenshot: 'Read a screenshot',
      receipt: 'Read a receipt',
      voice: 'Voice',
      upload: 'Upload a file',
      signIn: 'Sign in',
      analytics: 'Usage event',
      purchases: 'Purchases',
      crashReport: 'Crash report',
      sessionReplay: 'Session replay',
      mapTiles: 'Map tiles',
      google: 'Google',
      appStore: 'Check for update',
      accountDelete: 'Delete account',
      exportData: 'Export my data',
      invite: 'Invite',
      connectedApps: 'Connected apps',
      serverRequest: 'Waves server',
    },
    purposes: {
      sync: 'Sync',
      signIn: 'Sign-in',
      analytics: 'Analytics',
      files: 'Files',
      exchangeRates: 'Exchange rates',
      serverTask: 'Server task',
      purchases: 'Purchases',
      crashReports: 'Crash reports',
      sessionReplay: 'Session replay',
      google: 'Google services',
      maps: 'Maps',
      other: 'Other',
    },
    servicesTitle: 'Services Waves can contact',
    usedFor: 'Used for',
    dataLabel: 'Data',
    svc: {
      supabase: {
        purpose: 'Your account, groups and expenses, and exchange rates fetched for you.',
        data: 'Your account, the groups you are in, their expenses and settlements, and the app events you send.',
      },
      files: {
        purpose: 'Receipts and photos you add, stored in a private bucket.',
        data: 'The image file you add, uploaded through a short-lived signed link.',
      },
      purchases: {
        purpose: 'Your Pro subscription.',
        data: 'Store receipts and your account id.',
      },
      sentry: {
        purpose:
          'Crash reports, scrubbed before they leave the phone. Only in builds with crash reporting set up.',
        data: 'What went wrong in the app, with names, amounts and contacts removed.',
      },
      firebase: {
        purpose: 'Phone sign-in, and proof that a request comes from the real app (App Check).',
        data: 'Your phone number while you verify it, and a device check from the app store.',
      },
      drive: {
        purpose: 'Your own backup, only if you turn on Google Drive backup.',
        data: 'The backup file, in a private app folder of your Google Drive.',
      },
      clarity: {
        purpose: 'Session replay. Off unless you turn it on in Privacy.',
        data: 'How you use the app on screen, only while it is on.',
      },
      maps: {
        purpose: 'The map behind a place on an expense.',
        data: 'The map area being shown, which is roughly where the place is.',
      },
      ads: {
        purpose: 'Showing ads on the free plan. Not loaded on Pro.',
        data: 'An advertising id, if you allow it, and a rough region.',
      },
      appStore: {
        purpose: 'Checking whether a newer version of Waves is out (iPhone).',
        data: "Waves' app id and your country.",
      },
    },
    builtinNote:
      "Some services (purchases, crash reports, Google sign-in) also connect from their own built-in code, which Waves can't list call by call. They are included in the list above.",
    unseenNote: 'Images and map tiles drawn by the phone itself, and live voice, are not listed.',
  },
  privacy: {
    exportMine: 'Export my data',
    row: 'Privacy',
    rowHint: 'What is stored, and how it is kept',
    title: 'Privacy',
    storeTitle: 'What is stored',
    storeBody:
      'Your display name, and whichever of a phone number, email or sign-in identity you used. Optionally a payment handle, so somebody can pay you back, and a country, which decides which payment rails you are offered, and an optional postal address if you add one. The groups you are in, the expenses in them, and who owes whom. With them, if you add them: receipt and expense photos, the place an expense happened (attached automatically once you allow location; you can move or remove the pin before saving), and the people you pick from your contacts — only the ones you tap, never your whole address book.',
    protectTitle: 'How it is kept',
    protectBody:
      'Every table is behind row-level security in the database, so a request can only ever read rows your own account is entitled to — not a filter applied by the app, but a rule the database enforces. Receipt images sit in a private bucket reached through short-lived signed links. Crash reports are scrubbed of addresses, phone numbers, payment handles and keys before they leave the phone. Each receipt can be visible to everybody in the group, or only to the people on that expense — you choose per image. You can require your fingerprint or face to open the app.',
    choicesTitle: 'What you can do',
    choicesBody:
      'Export everything you have entered, at any time, in full fidelity and for free. Turn off any notification. Delete your account and the personal data in it. Export and deletion both live in Settings, and the export is offered again on the way out. Write to us with anything you want changed.',
    couldNotSave: 'That did not save. Please try again in a moment.',
    analyticsTitle: 'How the app is used',
    analyticsBody:
      "To improve the app, Waves counts a few app steps — that the app was installed, that sign-up was started, that onboarding was finished, that the plans were viewed, and which voice-assistant steps were used (never what was said). On Free, which ad placements were shown is also counted so daily limits can apply. They are always on, counted against a random install ID and, once you have an account, against that account. On Android, the install also counts which ad or link it came from (its campaign tag, such as meta or diwali_in). These counts are kept in Waves' own database and never sent to advertisers. On Free, the ad software (Google AdMob) can read the device's advertising ID to show ads and prevent fraud; it is never used to personalize ads. Waves can also record how screens are used — which ones people get stuck on, where a tap lands — through Microsoft Clarity. It ships switched off and records nothing unless it is turned on. It is never used for advertising, and nothing here is sold or shared.",
    sessionReplayRow: 'Record how I use the app',
    servicesTitle: 'Who else touches your data',
    servicesBody:
      "Waves runs on Supabase — the database and sign-in, on servers we control. Receipts and photos sit in Cloudflare R2. Crash reports go to Sentry, scrubbed of your details before they leave the phone. Session replay goes to Microsoft Clarity, and only if you turn it on above. Phone sign-in codes are sent through Google Firebase or Twilio, email through Resend, push notifications through Expo, and subscriptions through RevenueCat. Free accounts see ads served by Google AdMob: small ads on some screens, an occasional full-screen ad after you save a group expense, and reward ads you choose to watch. They are non-personalized, and AdMob receives the device and network details it needs to show them and prevent fraud. Your data is never sold. AI: with advanced voice on, your recording is streamed to Deepgram to become text and is not stored; the text, with your group names and balances, goes to a language model through OpenRouter, which is told to route it only to providers that don't store it or train on it. A receipt you scan is uploaded and read the same way, and the photo stays attached to the expense. Bank statements you choose to import are opened on your phone; in a text statement account numbers are hidden first, while a scanned one is sent as page images; the pages go through OpenRouter and nothing is kept. Bank messages (SMS) still never leave this phone.",
    retentionTitle: 'How long we keep it',
    retentionBody:
      "Your data stays while your account is open. Export or delete everything yourself, any time, from Settings. A group you close and leave untouched for a year and a half is moved to your archive automatically — nothing is deleted, and you can reopen it whenever you like. Some of what you leave behind survives deleting your account, and you should know it before you do. What you added to a shared group stays — the expenses and settlements, the notes and comments on them, and the images you added, whether a receipt, a proof of payment or a trip photo — because it is also the other members' record of who owed whom, and taking it out would silently change somebody else's balance to settle a debt nobody paid. Your name, photo, contact details and payment handles are removed from those groups, where you become an unnamed former member; notifications and activity already written to other people can still carry the name you had at the time. And if you write an answer into the box asking why you are leaving, that answer is kept exactly as you typed it, with the link back to you removed. Nothing is kept for advertising, and nothing is kept because a law obliges us to.",
    controlsSection: 'Your controls',
    blockedNone: 'None',
    sessionReplayHint: 'Off unless you turn it on',
    policySection: 'How Waves protects you',
    dataSection: 'Your data',
    supportRow: 'Privacy questions',
    supportRowHint: 'Write to us — a person answers',
    lastUpdated: 'Last updated {date}.',
    expandLabel: 'Read more',
    collapseLabel: 'Show less',
    storeSummary: 'Your profile, groups, expenses, receipts, comments, settings and who owes whom.',
    protectSummary: 'Database rules on every read, private receipt links, scrubbed crash reports.',
    servicesSummary:
      'Supabase for the database, Cloudflare for photos, Sentry for crashes, Deepgram and OpenRouter for voice and scans, Clarity only if you allow it, Google AdMob for the ads on Free.',
    analyticsSummary:
      "Free shows ads (small ads, an occasional full-screen ad, and reward ads you choose to watch), never personalized. A few app steps are always counted in Waves' own database. Screen recording is off unless you turn it on.",
    retentionSummary: 'Kept while your account is open. Shared records stay on without your name.',
    choicesSummary: 'Export everything, mute anything, or delete your account.',
    deviceTitle: 'On this phone',
    deviceSummary:
      'The ledger is sealed with a device key; settings and pending uploads are not. All cleared on sign-out.',
    deviceBody:
      "Waves keeps a copy of your ledger on the phone so it still works with no signal. The ledger rows and the queue of changes waiting to be sent are sealed with a key kept in the phone's secure store, so a copy of that file taken off the phone is unreadable without it. Some things sit outside the seal: your app settings, and receipt images still waiting to upload. Signing out clears the ledger, the queue, the cached images and the key together.",
    licensesRow: 'Open source licenses',
    licensesTitle: 'Open source',
    licensesIntro:
      'Waves is built on open-source software. Thank you to the people who made and maintain these.',
    artworkTitle: 'Artwork',
    licenseNote: 'Each is used under its own license, kept unchanged.',
    previewGroups: { one: 'You are in {n} group.', other: 'You are in {n} groups.' },
    previewExpenses: {
      one: 'You entered {n} expense that will stay.',
      other: 'You entered {n} expenses that will stay.',
    },
    previewSettlements: {
      one: 'You are named in {n} settlement.',
      other: 'You are named in {n} settlements.',
    },
    previewOutstanding: 'You still have an unsettled balance in {list}.',
    feedbackRow: 'Send feedback',
    feedbackRowHint: 'Tell us what is wrong, or what is missing',
    feedbackTitle: 'Send feedback',
    feedbackHint:
      'Read by a person, not a queue. Say as much or as little as you like — it helps most when it is specific.',
    feedbackPlaceholder: 'What happened, or what you wish it did',
    feedbackSend: 'Send',
    feedbackThanks: 'Thank you — that has been received.',
    feedbackThanksBody:
      'A person reads every one of these. We cannot always reply, but nothing is lost.',
    feedbackAnother: 'Send another',
    feedbackRating: 'How is Waves so far?',
    feedbackRatingHint: 'Optional',
    feedbackStarLabel: { one: '{n} star', other: '{n} stars' },
    feedbackStarClearHint: 'Tap again to clear the rating',
    feedbackAttachNote:
      'Your app version and device type come along, so we can reproduce what you saw. Nothing else.',
    feedbackTopicsTitle: 'What is this about?',
    feedbackTopics: {
      splitting: 'Splitting a bill',
      receipts: 'Scanning receipts',
      voice: 'Adding by voice',
      groups: 'Groups & friends',
      speed: 'Speed',
      design: 'How it looks',
      bug: 'Something broke',
      idea: 'An idea',
    },
    feedbackArtCredit: 'Illustrations by Storyset',
    kindGeneral: 'General',
    kindBug: 'Something is broken',
    kindIdea: 'An idea',
    deleteRow: 'Delete my data',
    deleteRowHint: 'Remove your account and personal details',
    deleteTitle: 'Delete my data',
    deleteIntro:
      'This cannot be undone. Please read what it does and does not remove — the second part is the one that surprises people.',
    deleteGoesTitle: 'What is removed',
    deleteGoesBody:
      'Your name, photo, payment handle, country, language and notification settings. Your sign-in, so this account can no longer be opened. Your devices, notification history, purchases and anything the AI scanner recorded about your usage.',
    deleteStaysTitle: 'What stays, and why',
    deleteStaysBody:
      "The expenses and settlements in your shared groups remain, along with the notes and comments on them and the images you added — receipts, proofs of payment, trip photos — because they are also other people's records — they are what says who owes whom, and removing them would silently change somebody else's balance to settle a debt nobody paid. You become an unnamed former member in those groups. Your name is gone from them; your share of the dinner is not.",
    deleteExportFirst: 'Export your data first',
    deleteWhyLabel: 'Why are you leaving? (optional)',
    deleteWhyPlaceholder: 'It helps to know, and it is kept after your account is gone',
    deleteConfirmLabel: 'Type DELETE to confirm',
    deleteConfirmWord: 'DELETE',
    deleteLastOwnerCompany:
      'You are the only owner of {name}, and other people are still in it. Make someone else an owner, or delete the company, then delete your account.',
    deleteOpenCompany: 'Open {name}',
    deleteButton: 'Delete my data',
    deleteWorking: 'Deleting…',
    deleteDone: 'Your data has been deleted.',
    deleteSummary: {
      one: 'You are now a former member of {n} group.',
      other: 'You are now a former member of {n} groups.',
    },
  },
  clone: {
    pickTitle: 'Start from a group',
    pickIntro:
      'Pick a group to copy. You can rename it, change the icon, and drop anyone before it is made.',
    nothingToClone: 'No groups yet to start from.',
    startFrom: 'Start a new group from {name}',
    star: 'Favourite {name}',
    unstar: 'Remove {name} from favourites',
    copyOf: '{name} copy',
    duplicateTitle: 'Duplicate group',
    duplicateHint: 'Make a new group from this one',
    startFromExisting: 'Start from an existing group',
    startFromExistingHint: 'Copy the people and settings, then edit',
    favoriteTitle: 'Favourite',
    favoriteHint: 'Keep it at the top when starting a new group',
    favoriteHintBusiness:
      'Keep it at the top when you add people from your other groups and businesses',
  },
  extras: {
    blankNameHint: 'Leave it blank and the group is named after whoever is in it.',
    tripBudgetOptional: 'Trip budget (optional)',
    tripWelcomeTitle: 'Want to plan this trip?',
    tripWelcomeBody: 'Add dates to turn on daily reminders, or set a budget to track spending.',
    tripWelcomeAddDates: 'Add dates',
    tripWelcomeSetBudget: 'Set budget',
    tripWelcomeLater: 'Later',
    groupKind: 'Kind',
    tripBudget: 'Budget',
    whatKindOfGroup: 'What kind of group?',
    typeTrip: 'Trip',
    typeHome: 'Home',
    typeEvent: 'Event',
    typeFriends: 'Friends',
    typeOther: 'Other',
    typeCompany: 'Business',
    tagLabel: 'Label on your lists',
    tagPlaceholder: 'Shown instead of the type, e.g. Office offsite',
    tagSheetSubtitle: "Add a tag so it's easy to find later.",
    tagPopular: 'Popular tags',
    saveTag: 'Save tag',
    tagChips: {
      weekend: 'Weekend',
      roadTrip: 'Road trip',
      holiday: 'Holiday',
      officeOffsite: 'Office offsite',
      birthday: 'Birthday',
      wedding: 'Wedding',
      family: 'Family',
      friends: 'Friends',
      other: 'Other',
    },
    groupTypeTitle: 'Group type',
    datesRow: 'Dates',
    groupTypeInfo:
      'The type sets the group’s label, default cover and trip tools. Nothing already recorded changes.',
    tagSuggestions: {
      trip: ['Weekend', 'Road trip', 'Holiday'],
      home: ['Rent', 'Flatmates', 'Bills'],
      event: ['Wedding', 'Birthday', 'Engagement', 'Reception', 'Party'],
      friends: ['Dinner', 'Outing', 'Party'],
      other: ['Office', 'Family', 'Work'],
    },
    addPeopleByName: 'Add friends',
    ghostNote: 'They do not need the app. Add them now and they can claim their history later.',
    claimHistoryNote: 'Pick your name and everything already recorded for you comes with you.',
    theirPastBecomesYours: 'Their past expenses and balances become yours.',
    lockedTitle: 'Waves is locked',
    lockedBody: 'Unlock with the same face or fingerprint that opens this phone.',
    unlock: 'Unlock',
    paidIn: 'Paid in',
    iKnowTheRate: 'I know the rate',
    notAnAmountShort: 'not an amount',
    oneChangeFailed: 'One change could not be saved',
    tryAgain: 'Try again',
    discardIt: 'Discard it',
    needsUpdating: 'Waves needs updating',
    nothingIsLost:
      'Nothing is lost. Every group, expense and settlement is on the server and will be exactly where you left it.',
    worthAMinute: 'Update to get the latest improvements and bug fixes.',
    theGroup: 'The group',
    noGroupsYet:
      'You have no groups yet. A person belongs to a group in Waves, because a debt is always about something — a trip, a flat, a dinner.',
    ghostShareNote:
      'They do not need the app. Their share is recorded under their name, and if they join later with this email or number they claim everything already sitting there.',
    justMe: 'Just me',
    yourShareNote: 'Just me — each amount is your share, not the whole expense.',
    sms: 'SMS',
    email: 'Email',
    paymentWentThrough: 'Did the payment go through?',
    onlyIfCompleted: 'Only record it if it actually completed.',
    restAppliesOverall: 'The rest applies to the overall balance, oldest expense first.',
    couldNotReadImage: 'Could not read that image.',
    deliveryComesLater:
      'Push and email delivery come with M4. Until then this is where everything lands.',
    perCurrencyNote:
      'Amounts are kept per currency, never converted into one total. People without an account are counted per group, because two people can share a name.',
    savedStraightAway:
      'Saved on this phone straight away, with or without a signal. The server recomputes every share before it is stored, so no device can push a wrong number into the ledger.',
  },
  errorBoundary: {
    title: 'Something went wrong',
    body: 'That screen hit an error. Nothing you saved is lost — go back and try again.',
    action: 'Back to home',
  },
  status: {
    maintenancePlanned: 'Planned maintenance',
    maintenanceNow: 'Maintenance under way',
    incident: 'Syncing is having trouble',
    announcement: 'From Waves',
    maintenanceFrom: 'Waves servers pause from {from} to {to}.',
    maintenanceUntil: 'Waves servers are paused until {to}.',
    maintenanceSoon: 'Waves servers pause shortly, until {to}.',
    incidentBody: 'Syncing may be slow or failing. We are on it.',
    keepGoing:
      'Keep adding expenses as usual — they are saved on this phone and sync on their own once it is back.',
    writtenIn: 'Written in {language}.',
    dismiss: 'Got it',
    blockedAnnouncement: 'Waves needs updating before it can be used.',
  },
  fx: {
    section: 'Currency',
    convertTitle: 'Settle in {currency}',
    convertBody:
      'Bills paid in other currencies count in {currency}, at the rate saved on each bill.',
    convertNeedsRates: {
      one: '{n} {currency} bill needs a rate first.',
      other: '{n} {currency} bills need a rate first.',
    },
    convertReadinessError: 'Couldn’t check whether every bill has a rate.',
    convertForeignSettlements:
      'Someone already settled in {currency}, so this group keeps each currency separate.',
    convertAdminOnly: 'Only an admin can change this.',
    convertLocked: 'Stays on — payments already count in {currency}.',
    convertedCaption: 'Includes {currencies} bills at their recorded rates',
    noRateYet: 'No rate yet',
    addRateAction: 'Add rate',
    rateNotYoursTitle: 'Only {name} can add this rate',
    rateNotYoursBody:
      '{name} added this bill, so only they or someone who paid it can add its rate. Open the bill to see it, or ask them.',
    openBill: 'Open bill',
    settlesIn: 'Settles in',
    settlesInHint: 'Every balance is counted in this currency.',
    settlesInLocked: 'Locked — this group already has entries.',
    convertAllTitle: 'Settle in {currency} for all expenses',
    convertShort: 'Bills paid in other currencies count in {currency}',
    otherCurrencies: 'Other currencies',
    groupCurrencies: "This group's currencies",
    settleInShort: 'Count foreign bills in {currency}',
    balancesIn: 'Balances in {currency}',
    groupCurrencyLine: '{name} · group currency',
    currencyOnly: '{currency} only',
    tripRates: 'Trip rates',
    tripRatesBody:
      'Pin a rate for each currency you will pay in, and every bill converts the same way — no typing it again per bill.',
    addRate: 'Add a currency',
    otherCurrenciesSubtitleTrip: 'Add currencies used in this trip',
    otherCurrenciesSubtitleGroup: 'Add currencies used in this group',
    ratesInfoFetched: 'Rates are fetched when you add a currency.',
    ratesInfoKept: 'Bills already saved keep the rate they were added with.',
    editRate: 'Edit rate',
    newRate: 'New rate',
    removeRate: 'Remove this rate',
    noRates: 'No rates pinned yet.',
    adminOnly: 'Only an admin can pin the trip rate.',
    swap: 'Turn it around',
    typeIt: 'Type the rate',
    oneEquals: '1 {from} =',
    tierTrip: 'Trip rate',
    inGroupMoney: '= {amount} in the group’s money',
    rateToday: 'today’s rate',
    rateYours: 'your rate',
    rateTrip: 'trip rate',
    rateNotSet: 'Tap to set the rate',
    rateExplainer:
      'We use today’s market rate. Change it if you got a different rate (for example at the airport).',
    sheetTitle: 'Currency conversion',
    sheetLiveMarket: 'Live market rate',
    sheetUpdatedNow: 'Updated just now',
    sheetUpdatedMin: 'Updated {n} min ago',
    sheetUpdatedHour: 'Updated {n} h ago',
    sheetUpdatedDay: 'Updated {n} d ago',
    sheetReliable: 'Rates from reliable sources',
    sheetPreview: 'Preview (optional)',
    sheetAmountIn: 'Amount in {currency}',
    sheetGetRate: 'Get today’s {from} → {to} rate',
    sheetRefresh: 'Refresh the rate',
    rateMarket: 'market rate · {date}',
    sheetNeutral:
      'Choose how to set the rate for this expense. You can change it any time before you save.',
    viewAt: 'at {rate}',
    tierBill: 'This bill',
    change: 'Change',
    useTodaysRate: 'Use today’s rate',
    fetchingRate: 'Getting the rate…',
    retryRate: 'Retry',
    staleRateFrom: 'Rate from {date}',
    staleRateUse: 'Use',
    missingRatesStale:
      '{n} bills could only get a rate from another day ({date}). Use it, or try again later.',
    missingRatesUseStale: 'Use rates from other days',
    missingRatesLead: 'Bills in other currencies without a rate.',
    missingRatesRest: 'Their amounts stay hidden until a rate is added.',
    missingRatesAddShort: 'Add rates',
    missingRatesAction: 'Add missing rates',
    missingRatesProgress: 'Adding rates… {done} of {total}',
    missingRatesDone: 'Added a rate to {n} bills.',
    missingRatesPartial:
      'Added a rate to {n} bills; {failed} could not get one. Check your connection and try again.',
    missingRatesOthers: 'Some bills belong to someone else; only they can add a rate to those.',
    todaysRate: 'Today’s rate',
    removeConfirm: 'Bills already saved keep the rate they were saved with.',
    appliesNote: 'Changing a rate never moves a bill already saved.',
  },

  verdict: {
    thisMonth: 'This month',
    onTrack: "You're on track",
    heading: 'Heading for {amount} by {date}',
    over: "You're {amount} past this month's income",
    noIncome: "Add your monthly income to see where you're heading",
    addIncome: 'Add income',
    safeToday: 'Safe to spend today',
    atThisPace: 'At this pace: {amount} at month end',
    pace: '{spent} of {pool}',
    paceUsual: '{spent} so far · a usual month is {usual}',
    soFar: 'This month so far',
    soFarIncl: '{amount}, including {share} from {group}',
    basedOn: { one: 'Based on {n} entry', other: 'Based on {n} entries' },
    lowHint: "Add a little more and we'll show where you're heading.",
    addExpense: 'Add an expense',
    groupShare: '{group}: your share {amount}',
    nudgeFix:
      '{category} is {amount} above usual. Skip {n} like your usual {typical} to end the month positive.',
    nudgeOver:
      '{category} is {amount} above usual. Skipping {n} like your usual {typical} would help.',
    nudgeLighter: 'Spending is lighter than usual. {amount} more could go to something you enjoy.',
    notNow: 'Not now',
    seeBreakdown: 'See breakdown',
    hideBreakdown: 'Hide breakdown',
    a11yPace: 'Spent {spent} against an even pace of {line} by today',
    statementLine: 'Upload a statement to auto-add and analyse your spending.',
    uploadShort: 'Upload statement',
    addExpenseShort: 'Add expense',
  },

  calm: {
    needsTitle: { one: 'Needs you · {n} thing', other: 'Needs you · {n} things' },
    needsAttention: {
      one: 'Needs your attention · {n} thing',
      other: 'Needs your attention · {n} things',
    },
    daysOverdue: { one: '{n} day overdue', other: '{n} days overdue' },
    showMore: 'Show {n} more',
    showLess: 'Show less',
    allSet: "You're all set",
    remind: 'Remind',
    markReceived: 'Mark received',
    markPaid: 'Mark paid',
    pickCategory: 'Pick category',
    review: 'Review',
    weekSpent: '{amount} spent this week',
    onTrack: 'on track',
    overPace: 'over pace',
    paidOne: '{title} {amount} paid {when}',
    paidMany: { one: '{n} bill paid recently', other: '{n} bills paid recently' },
    whenToday: 'today',
    whenYesterday: 'yesterday',
    rentTitle: 'Rent {unit} · {amount}',
    rentOverdue: { one: '{tenant} · {n} day overdue', other: '{tenant} · {n} days overdue' },
    rentDueToday: '{tenant} · due today',
    uncatTitle: { one: '{n} uncategorized', other: '{n} uncategorized' },
    billDueToday: 'Due today · {amount}',
    billOverdue: { one: '{amount} · {n} day overdue', other: '{amount} · {n} days overdue' },
    budgetUsed: '{name} budget {pct}% used',
    budgetLeftDays: { one: '{amount} left for {n} day', other: '{amount} left for {n} days' },
    budgetLeft: '{amount} left this month',
    budgetOver: '{amount} over this month',
    budgetsPlanned: 'Spent of {amount} planned',
    budgetsOfBudget: '· {pct}% of budget',
    budgetsOverOne: '{amount} over, mostly {a}',
    budgetsOverTwo: '{amount} over, mostly {a} and {b}',
    budgetsOverOnly: '{amount} over budget',
    budgetsLeft: '{amount} left this month',
    spendingTitle: 'Spending this month',
    spendingBody: 'See where it all went',
    open: 'Open',
    categories: 'Categories',
    manage: 'Manage',
    spentOfCap: 'of {cap}',
    rowOver: '{amount} over · {pct}%',
    rowLeft: '{amount} left · {pct}%',
    dueNow: 'Due now · {total}',
    rentCollected: '{received} of {expected} collected · {paid} of {count} paid',
    rentCollectedHead: '{received} of {expected} collected',
    rentPaidCount: '{paid} of {count} paid',
    rentRowTitle: '{tenant} · {unit}',
    rentRowDue: '{amount} · due {date}',
    rentRowDueToday: '{amount} · due today',
    paidInFull: '{names} paid in full',
    andMore: '{n} more',
    leaseEnds: '{unit} lease ends {date}',
    leaseAway: { one: '{tenant} · {n} day away', other: '{tenant} · {n} days away' },
    renew: 'Renew',
    properties: 'Properties · {n}',
    manageProperties: 'Manage your properties',
    collectedLabel: 'Collected',
    rentsPaid: '{paid} of {count} rent paid',
    propertyOne: 'Property',
    propertyMany: 'Properties',
    dueToday: 'Due today',
    daysLeft: { one: '{n} day left', other: '{n} days left' },
    remindMessage:
      'Hi {tenant}, a gentle reminder: rent of {amount} for {unit} was due on {date}. Thank you!',
    menuRentals: 'Rentals',
    menuTransactions: 'All transactions',
  },

  comingUp: {
    dueTitle: 'Due in the next {days} days',
    days30: '30 days',
    days90: '90 days',
    paymentsCount: { one: '{n} payment', other: '{n} payments' },
    alreadySetAside: '{amount} already set aside',
    otherCurrencies: '+ other currencies',
    seeCalendar: 'See full calendar',
    tagAuto: 'Auto-debit',
    tagSetAside: 'Set aside',
    tagRenew: 'Renew',
    tagOverdue: 'Overdue',
    tagToday: 'Today',
    bigTitle: 'Big bills this year',
    bigSub: 'Insurance, school fees, road tax and more: {amount} a year',
    bigSetAside: 'Set aside {amount} / month',
    onTrack: 'On track',
    behind: 'Behind',
    bigEmptyHelp:
      'Add yearly or termly costs like insurance, school fees, or property tax to stay prepared.',
    thisMonth: 'This month',
    inLabel: 'In',
    spentLabel: 'Spent',
    leftLabel: 'Left',
    tileRentals: 'Rentals',
    tileBudgets: 'Budgets',
    calendarTitle: 'Money calendar',
    calendarSub: 'Your upcoming and recurring payments',
    dayItems: { one: '{n} item', other: '{n} items' },
    filterAll: 'All',
    filterBills: 'Bills',
    filterLoans: 'Loans',
    filterRenewals: 'Renewals',
    filterIncome: 'Income',
    actPay: 'Pay',
    actMarkPaid: 'Mark paid',
    actRenew: 'Renew',
    actRemind: 'Remind',
    nothingThisMonth: 'Nothing due this month',
    nothingThisDay: 'Nothing due on this day',
    nothingThisMonthHelp: 'Bills, loan payments, renewals and rent for this month show up here.',
    bigScreenSub: 'Yearly or term-based costs',
    bigNext12: 'Coming in the next 12 months',
    setAsideEach: 'Set aside each month',
    startSaving: 'Start saving',
    savingOn: 'Saving started',
    setAsideSoFar: "You've set aside {amount}: {pct}% ready",
    byMonth: 'By month',
    fundNote: 'Set aside for big bills',
    nothingBig: 'No big bills yet',
    addDueDate: 'Add a bill',
    addBigBill: 'Add Big Bill',
    examples: 'Examples',
    exInsurance: 'Insurance',
    bigHeader: 'Big Bills',
    calendarHeader: 'Money Calendar',
    exSchool: 'School Fees',
    exTax: 'Property Tax',
    exVehicle: 'Vehicle EMI',
    nextUp: 'Next up',
    dueCount: { one: '{n} item due', other: '{n} items due' },
    dueToday: 'Due today',
  },
  planMonth: {
    plannedThisMonth: 'Planned this month',
    subtitle: 'Organize recurring bills, budgets and loans',
    goingOutCentre: 'going out',
    comingIn: 'Coming in',
    goingOut: 'Going out',
    left: 'Left',
    upcoming: 'Upcoming',
    all: 'All',
    paidThisMonth: 'Paid this month',
    showMore: 'Show {n} more',
    other: 'Other',
    donutLabel: '{amount} going out this month: {items}',
    nothingPlanned: 'Nothing planned this month',
    byCategory: 'By category',
    add: '+ Add',
    percentOfBudget: '{pct}% of budget',
    spent: 'Spent',
    budget: 'Budget',
    overBy: 'Over by',
  },
  period: {
    label: 'Period',
    day: 'Day',
    week: 'Week',
    month: 'Month',
    year: 'Year',
    today: 'Today',
    spentToday: 'Spent today',
    spentWeek: 'Spent this week',
    spentMonth: 'Spent this month',
    spentYear: 'Spent this year',
    spentPast: 'Spent',
    vsDay: 'than the day before',
    vsWeek: 'than the week before',
    vsMonth: 'than the month before',
    vsYear: 'than the year before',
    deltaMore: '{amount} more {vs}',
    deltaLess: '{amount} less {vs}',
    budgetLeft: '{pct}% of {limit} budget · {left} left',
    budgetOver: '{pct}% of {limit} budget · {over} over',
    income: 'Income',
    saved: 'Saved',
    topCategories: 'Top categories',
    reports: 'Reports',
    entries: 'Entries',
    allTransactions: 'All transactions',
    latest: 'Latest entries',
    nothing: 'Nothing recorded',
    emptyTitle: 'Nothing recorded yet',
    emptyBody: 'Add an expense to get started',
    overallBudget: 'Overall budget',
    pctUsed: '{pct}% used',
    prev: 'Previous {unit}',
    next: 'Next {unit}',
    pickDay: 'Choose a day',
    pickWeek: 'Choose a week',
    pickMonth: 'Choose a month',
    pickYear: 'Choose a year',
    unitDay: 'day',
    unitWeek: 'week',
    unitMonth: 'month',
    unitYear: 'year',
    thisDay: 'Today',
    thisWeek: 'This week',
    thisMonth: 'This month',
    thisYear: 'This year',
    done: 'Done',
  },
  dashboard: {
    personalSubtitle: 'Only you can see this',
    dueWeek: 'Due this week',
    dueCount: { one: '{n} bill', other: '{n} bills' },
    history: 'History',
    plan: 'Plan',
    ask: 'Ask',
    myDates: 'My dates',
    leave: 'Leave',
    vendorBalance: 'Your balance',
  },
  personalMenu: {
    reminders: 'Reminders',
    settingsTitle: 'Personal',
    setup: 'Monthly setup',
    setupHint: 'Income, rent, bills, savings',
    categoriesHint: 'Add, rename, icons',
    lock: 'Personal lock',
    lockHint: 'Face ID or PIN',
    background: 'Background',
    backgroundHint: 'The picture behind Home',
    allActions: 'All actions',
  },
  moneyRows: {
    dueToday: 'Due today',
    dueIn: { one: 'Due in {n} day', other: 'Due in {n} days' },
    daysLate: { one: '{n} day late', other: '{n} days late' },
  },
  actionDescs: {
    transactions: 'Everything you spent and received',
    budgets: 'Monthly limits by category',
    recurring: 'Bills and income that repeat',
    loans: 'Money you owe and are owed',
    calendar: 'Bills and reminders by date',
    bigBills: 'The large payments coming up',
    spending: 'Where your money went, by month',
    recap: 'Your month in four pages',
    rentals: 'Rent, tenants and due dates',
    vehicles: 'Service dates, insurance, licences',
    kids: 'School fees, terms and saving up',
    investments: 'What you have put in',
    accounts: 'Investments, vehicles and rentals',
    credits: 'Your balance, and ways to get more',
    sharedRentals: 'Rentals you manage together',
    familyGroup: 'Your household group',
    dates: 'Birthdays and special days',
    newGroup: 'Start a group to split costs',
    addFriend: 'Add someone to split with',
    settleUp: 'Pay back or collect what is owed',
    groups: 'All your groups',
    review: 'Expenses waiting to be filed',
    entries: 'Expenses and income for the business',
    attendance: 'Who worked which day',
    wages: 'Salaries and advances',
    work: 'Daily work and tasks',
    clients: 'Customers and their jobs',
    vendors: 'Suppliers and what you owe them',
    bills: 'Supplier bills to pay',
    payments: 'Money in and out',
    tickets: 'Customer questions and issues',
    files: 'Documents in one place',
    team: 'Employees and managers',
    statements: 'Reports and exports',
  },
  personalHome: {
    hi: 'Hi, {name} 👋',
    completeProfile: 'Complete your profile',
    profilePercent: 'Profile {percent}% complete',
    space: 'Personal Finance',
    sharedSpace: 'Groups & friends',
    onlyYou: 'Only you',
    sharedSubtitle: 'Trips, flats, friends',
    groupFamily: 'Family',
    switchSpace: 'Switch space',
    search: 'Search',
    reminders: 'Upcoming and reminders',
    settings: 'Settings',
    loan: 'Loan',
    reminder: 'Reminder',
    spentAmount: '{amount} spent',
    budgetLine: 'Budget: {amount}',
    leftChip: '{amount} left for this month',
    overChip: '{amount} over for this month',
    aDay: 'about {amount} a day',
    upcomingTitle: 'Upcoming',
    due: 'Due',
    expected: 'Expected',
    thisWeek: 'This week',
    laterThisMonth: 'Later this month',
    later: 'Later',
    nextMonth: 'Next month',
    dueOn: 'Due on {date}',
    today: 'Today',
    overdue: 'Overdue',
    upcomingEmpty: 'Nothing coming up. Add a bill or a date.',
    recentTitle: 'Recent Transactions',
    toolLoans: 'Loans & EMIs',
    toolTodo: 'To-Do & Tasks',
    toolReminders: 'Reminders',
    toolMore: 'More',
    moreVoice: 'Add by voice',
    navHome: 'Home',
    navPlanning: 'Plan',
    navReports: 'Reports',
    navAccounts: 'Money',
    sectionHold: 'What you hold',
    sectionTools: 'Tools',
    accountsSub: 'Money you hold',
    accBudgets: 'Budgets',
    accLoans: 'Loans',
    accInvestments: 'Investments',
    accRentals: 'Rentals',
    budgetsLine: { one: '{n} budget · {left} left', other: '{n} budgets · {left} left' },
    budgetsNone: 'Set a monthly limit',
    loansLine: {
      one: '{n} loan · net {amount}',
      other: '{n} loans · net {amount}',
    },
    loansNone: 'Track what you owe and are owed',
    investedLine: '{amount} invested',
    investNone: 'Add your first investment',
    rentalsLine: { one: '{n} property · {amount} due', other: '{n} properties · {amount} due' },
    rentalsNone: 'Add a property',
    moreCurrencies: '{n} more',
    vehiclesLine: { one: '{n} vehicle', other: '{n} vehicles' },
    vehiclesNext: {
      one: '{n} vehicle · renewal {date}',
      other: '{n} vehicles · next renewal {date}',
    },
    vehiclesNone: 'Add a vehicle',
    reportsSub: 'Where your money went',
    addBill: 'Add a bill',
    emptyUpcomingTitle: 'Nothing due soon',
    emptyUpcomingHelp: 'Bills and dates in the next 30 days show up here.',
    emptyRecentTitle: 'No transactions yet',
    emptyRecentHelp: 'What you spend and earn shows up here.',
    inDays: { one: 'In {n} day', other: 'In {n} days' },
    filterAll: 'All',
    filterBills: 'Bills',
    filterReminders: 'Reminders',
    upcomingSubtitle: 'Bills, renewals and reminders',
    itemsCount: { one: '{n} item', other: '{n} items' },
    emptyAllTitle: 'Nothing coming up',
    emptyAllBody: 'Nothing upcoming matches your current filters.',
    emptyBillsTitle: 'No bills found',
    emptyBillsBody: 'No upcoming bills match your current filters.',
    emptyRemindersTitle: 'No reminders found',
    emptyRemindersBody: 'No upcoming reminders match your current filters.',
    clearFilters: 'Clear filters',
    filterLabel: 'Show',
    thisMonth: 'This Month',
    addReminder: 'Add Reminder',
    markPaid: 'Mark as paid',
    editBill: 'Edit',
    reminderTitle: 'What is it for?',
    reminderAmount: 'Amount (optional)',
    reminderDate: 'Date',
    repeat: 'Repeat',
    repeatNone: 'Does not repeat',
    repeatMonthly: 'Every month',
    repeatYearly: 'Every year',
    monthMoney: "This month's money",
    recurringBills: 'Recurring bills',
    stillDue: 'Still due {amount}',
    allPaid: 'All paid',
    loansEmis: 'Loans & EMIs',
    stillOwe: 'Still owe {amount}',
    creditCard: 'Credit card',
    byCategory: 'By category',
    categorize: 'Categorize',
    uncategorized: 'Uncategorized',
    billCount: { one: '{n} bill', other: '{n} bills' },
    cardCount: { one: '{n} payment', other: '{n} payments' },
    uncategorizedCount: { one: '{n} uncategorized', other: '{n} uncategorized' },
  },
  personalPlan: {
    leftToday: '{amount} left today',
    leftTodayShort: 'left today',
    overToday: 'Over for today',
    leftWeek: '{amount} left this week',
    saveTitle: 'Where you can save',
    setLimit: 'Set a limit',
    review: 'Review',
    notNow: 'Not now',
    tip: {
      overMedian: '{category} is {amount} above your usual this month.',
      subscriptions: {
        one: 'Your subscription costs {amount} a year.',
        other: 'Your {n} subscriptions cost {amount} a year.',
      },
      overBudget: '{category} is {amount} over its limit.',
    },
    recap: {
      weekReady: 'Your week is ready',
      monthReady: 'Your {month} is ready',
      seeIt: 'See it',
      weekTitle: 'Your week',
      monthTitle: 'Your month',
      youSpent: 'You spent',
      youSpentAmount: 'You spent {amount}',
      vsLess: '{amount} less than a usual week',
      vsMore: '{amount} more than a usual week',
      vsSame: 'About a usual week',
      vsNone: 'Not enough earlier weeks to compare yet',
      biggest: 'Biggest category',
      noSpend: 'Nothing spent',
      nextBill: 'Next bill',
      noBill: 'No bills coming up',
      leftOver: '{month}: {amount} left over',
      overIncome: '{month}: {amount} over your income',
      best: { one: 'Your best month so far', other: 'Your best month in {n} months' },
      worst: { one: 'A tough month', other: 'Your toughest month in {n} months' },
      trend: 'Last 6 months',
      next: 'Next',
      done: 'Done',
      close: 'Close',
      page: 'Page {n} of {total}',
    },
  },
  personalReceipt: {
    title: 'Receipt',
    add: 'Add',
    attached: 'Attached',
    saving: 'Saving…',
    addTitle: 'Add a receipt',
    camera: 'Take a photo',
    library: 'Choose from library',
    remove: 'Remove',
    removeTitle: 'Remove this receipt?',
    removeBody: 'The photo is deleted from this phone. The entry stays.',
    replace: 'Replace photo',
    private: 'Kept only on this phone',
    unavailable: 'Could not load the photo',
    onAnotherPhone: 'This photo is kept on another phone.',
    couldNotAdd: 'Could not add the receipt. Try again.',
  },
  personalSetup: {
    title: 'Set up Personal',
    privateLine: 'Private to you — never shared with your groups',
    skip: 'Skip',
    cont: 'Continue',
    stepOf: 'Step {n} of {total}',
    nameIncome: 'Income',
    nameHome: 'Rent or home loan',
    nameBills: 'Bills',
    nameEmi: 'Loan EMIs',
    nameEat: 'Eating out',
    nameSavings: 'Savings',
    nameCap: 'Spending cap',
    incomeQ: 'Do you get paid regularly?',
    incomeSalary: 'Salary',
    incomeBusiness: 'Business',
    incomeFreelance: 'Freelance',
    incomePension: 'Pension',
    incomeNone: 'Not regular',
    incomeDetailsQ: 'How much, and on which day?',
    homeQ: 'Rent or home loan?',
    homeRent: 'Rent',
    homeEmi: 'Home loan payment',
    homeNone: 'Neither',
    homeDetailsQ: 'How much, and on which day?',
    billsQ: 'Which bills do you pay?',
    billElectricity: 'Electricity',
    billMobile: 'Mobile',
    billWifi: 'Wi-Fi',
    billGas: 'Gas',
    billHelp: 'Household help',
    billSchool: 'School fees (quarterly)',
    billSociety: 'Building fees',
    billInsurance: 'Insurance (yearly)',
    billSip: 'Investment contribution',
    billsDetailsQ: 'How much, and on which day?',
    loanQ: 'Paying off any loans?',
    yes: 'Yes',
    no: 'No',
    loanTypeQ: 'Which loan?',
    loanCar: 'Car',
    loanPersonal: 'Personal',
    loanGold: 'Other secured loan',
    loanEducation: 'Education',
    loanCard: 'Credit card',
    loanDetailsQ: 'Payment, day and months left',
    emiLabel: 'Payment',
    monthsLeft: 'Months left',
    eatQ: 'How often do you eat out or order in?',
    eatRarely: 'Rarely',
    eat12: '1–2 a week',
    eat34: '3–4 a week',
    eatMost: 'Most days',
    eatEachQ: 'About how much each time?',
    eatMonthly: 'About {amount} a month',
    savingsQ: 'Any savings set aside?',
    saveNone: 'None',
    saveUnder1: 'Under 1 month of pay',
    save1to3: '1–3 months',
    save3to6: '3–6 months',
    save6plus: '6+ months',
    capQ: 'Cap everyday spending?',
    capHint: 'Your income minus fixed bills',
    amountLabel: 'Amount',
    dayLabel: 'Day of the month',
    incomeSub: 'This helps us set up a plan that works for you.',
    billsSub: 'Add your regular monthly and yearly expenses.',
    addExpense: 'Add another expense',
    removeBill: 'Remove {name}',
    revealTitle: 'Your {month}',
    comingIn: 'Coming in',
    fixedBills: 'Fixed bills',
    freeToSpend: 'Free to spend',
    perDay: 'about {amount} a day',
    nextBillToday: '{name} is due today',
    doneBtn: 'Done',
    finishCard: 'Finish setting up · {n} left',
    finishRow: '{name}',
    fixedBillsCount: { one: '{n} bill', other: '{n} bills' },
    nextBillIn: { one: '{name} tomorrow', other: '{name} in {n} days' },

    hintEmi: 'EMI',
    hintSociety: 'Society maintenance',
    hintHoa: 'HOA',
    hintServiceCharge: 'Service charge',
    hintCouncilTax: 'Council tax',
    hintStrata: 'Strata',
    hintRates: 'Rates',
    hintDewa: 'DEWA',
    hintChiller: 'Chiller',
    hintMaidCookDriver: 'Maid / cook / driver',
    hintSipChitFund: 'SIP / chit fund',
    hintGoldLoan: 'Gold loan',
  },
  personal: {
    introCards: [
      {
        title: 'Your money, all in one place',
        body: 'Track personal expenses, loans, recurring bills and more — easily with Waves.',
      },
      {
        title: 'Track personal expenses',
        body: 'Add your daily expenses and they are sorted into categories as you go.',
      },
      {
        title: 'Manage your loans',
        body: 'Keep track of EMIs, outstanding amounts and due dates in one place.',
      },
      {
        title: 'Never miss a bill',
        body: 'Add recurring payments like subscriptions, utilities and rent, and get a reminder before each one.',
      },
      {
        title: 'See insights at a glance',
        body: 'See your spending, upcoming bills and savings, and make smarter money decisions.',
      },
    ],
    introSkip: 'Skip',
    addLoanSub: 'Track money you owe or money you lent.',
    noLoansBody: 'Add a loan to keep track of money you owe or are owed.',
    loanAmount: 'Amount',
    loanForPlaceholder: 'E.g. Personal loan, rent, travel, etc.',
    pickName: 'Pick someone from earlier loans',
    all: 'All',
    transfers: 'Transfers',
    transactionsSubtitle: 'Income, expenses and transfers',
    otherCurrencies: '+ other currencies',
    chooseMonth: 'Choose month',
    collapseDay: 'Collapse day',
    expandDay: 'Expand day',
    searchTransactions: 'Search transactions…',
    askByVoice: 'Ask or add by voice',
    filterLabel: 'Filter',
    noEntriesMatch: 'No entries match these filters',
    noEntriesIn: 'No entries in {month}',
    noEntriesForFilter: 'Nothing for this filter in {month}.',
    clearFilters: 'Clear filters',
    addTransaction: 'Add transaction',
    filterCategory: 'Filter by category',
    clearFilter: 'Clear filter',
    txnCount: { one: '{n} transaction', other: '{n} transactions' },
    noBudgetsBody: 'Set a budget to keep your spending on track.',
    addBudgetSub: 'Set a monthly limit for your spending.',
    budgetAboutMonth: 'About {average} a month.',
    tab: 'Personal',
    nav: {
      shared: 'Home',
      overview: 'Overview',
      transactions: 'Transactions',
      spending: 'Spending',
      recurring: 'Recurring',
      voiceFab: 'Add personal expense by voice',
    },
    title: 'Personal',
    subtitle: 'Your own money — private to you.',
    entryScreen: {
      expenseSub: 'Track your spending easily',
      incomeSub: 'Record the money that came in',
      category: 'Category',
      source: 'Source',
      viewAll: 'View all',
      more: 'More',
      whatFor: 'What was it for?',
      notePlaceholder: 'Add a note (e.g. Lunch with friends)',
      paymentMethod: 'Payment method',
      saveExpense: 'Save expense',
      saveIncome: 'Save income',
      calculator: 'Calculator',
      notSet: 'Not set',
      methods: {
        cash: 'Cash',
        upi: 'UPI',
        instant_transfer: 'Instant transfer',
        card: 'Card',
        bank: 'Bank transfer',
        wallet: 'Wallet',
        other: 'Other',
      },
    },
    dash: {
      tagline: 'Track your money, live smarter',
      totalSpentThisMonth: 'Total spent this month',
      totalSpentIn: 'Total spent in {month}',
      vsMonth: 'vs {month}',
      available: 'Available',
      monthlyBudget: 'Monthly budget',
      budgetOf: 'of {limit}',
      spentShort: 'spent',
      setBudget: 'Set a monthly budget',
      setBudgetHint: 'See how much of the month is left to spend',
      categoryBudgets: { one: '{n} category budget', other: '{n} category budgets' },
      overBy: '{name}: {amount} over',
      allWithin: 'All within budget',
      topCategories: 'Top categories',
      topCategoriesSubtitle: 'Where your money goes this month',
      viewAll: 'View all',
      totalSpent: 'Total spent',
      others: 'Others',
      recentExpenses: 'Recent expenses',
      recentExpensesSubtitle: 'Your latest transactions',
      noExpenses: 'No expenses this month yet',
      moneyTools: 'Money tools',
      moneyToolsSubtitle: 'Plan better, stay in control',
      toolRecurringSub: 'Manage subscriptions',
      toolLoansSub: 'Track your loans',
      toolBudgets: 'Budgets',
      toolBudgetsSub: 'Set monthly limits',
      toolSpendingSub: 'Understand spending patterns',
      toolCategories: 'Categories',
      toolCategoriesSub: 'Organize expenses',
      perMonth: '/ month',
      activeCount: '{count} active',
      noneYet: 'None yet',
      pickMonth: 'Choose month',
      settings: 'Lock & privacy',
    },
    entryMissing: 'That entry is no longer here.',
    thisMonth: 'This month',
    income: 'Income',
    expenses: 'Expenses',
    net: 'Net',
    saved: 'saved',
    overspent: 'overspent',
    savingsRate: 'Savings rate',
    prevMonth: 'Previous month',
    nextMonth: 'Next month',
    today: 'Today',
    yesterday: 'Yesterday',
    add: 'Add',
    addExpense: 'Add expense',
    addIncome: 'Add income',
    editIncome: 'Edit income',
    editExpense: 'Edit expense',
    amount: 'Amount',
    note: 'Note',
    notePlaceholder: 'What was it for?',
    date: 'Date',
    category: 'Category',
    save: 'Save',
    recent: 'Recent',
    seeAll: 'See all',
    empty: 'Nothing yet. Add your first entry.',
    transactions: 'Transactions',
    expense: 'Expense',
    incomeKind: 'Income',
    recurring: 'Recurring',
    recurringSub: 'Bills and income that repeat.',
    eachMonth: 'Bills and income that repeat.',
    monthTitle: 'Each month',
    leftLabel: 'Left',
    noRecurringExpense: 'No recurring expenses yet',
    noRecurringIncome: 'No recurring income yet',
    monthSummary: 'Each month: {in} in · {out} out · {left} left',
    moneyIn: 'Money in',
    moneyOut: 'Money out',
    aMonth: 'a month',
    recurringBills: 'Bills',
    noMoreRecurring: 'No more recurring items',
    recurringEmptyBody:
      'Add your bills, subscriptions or income that repeat, and never miss a payment.',
    addRecurringItem: '+ Add recurring item',
    pauseRecurring: 'Pause',
    resumeRecurring: 'Resume',
    deleteRecurringTitle: 'Delete recurring item?',
    deleteRecurringBody: 'This stops future entries. Existing history is kept.',
    recurringFilterLabel: 'Filter recurring items',
    recurringMenuLabel: 'Recurring item actions',

    addRecurring: 'Add recurring',
    editRecurring: 'Edit recurring',
    repeats: 'Repeats',
    repeatsNever: 'Never',
    weekly: 'Weekly',
    monthly: 'Monthly',
    yearly: 'Yearly',
    every: 'Every',
    nextDue: 'Next',
    endDate: 'Ends',
    noEnd: 'No end',
    autoPost: 'Add automatically',
    autoPostHint: 'Post the entry on its own when due. Off just reminds you.',
    activeHint: 'Turn off to pause it. Nothing is deleted, and you can turn it back on any time.',
    active: 'Active',
    paused: 'Paused',
    due: 'Due',
    postNow: 'Add now',
    noRecurring: 'No recurring items yet.',
    loans: 'Loans',
    loansSub: 'Money you owe or are owed.',
    loansTotal: 'Total Outstanding',
    loansNet: "Net: you're owed − you owe",
    youOwe: 'You owe',
    youAreOwed: 'You are owed',
    repaidOf: 'Repaid: {paid} of {total}',
    addReminderShort: 'Add Reminder',
    editDetails: 'Edit Details',
    loanShareOwe: '{name} — I owe {amount}, repaid {repaid}',
    loanShareLent: '{name} owes me {amount}, repaid {repaid}',
    loanReminderOwe: 'Repay {name}',
    loanReminderLent: 'Collect from {name}',
    addLoan: 'Add loan',
    editLoan: 'Edit loan',
    borrowed: 'I borrowed',
    lent: 'I lent',
    counterpart: 'With',
    counterpartPlaceholder: 'A name — a friend, a bank, anyone',
    principal: 'Amount',
    outstanding: 'Outstanding',
    recordPayment: 'Record payment',
    shareWith: 'Share with {name}',
    shareTitle: 'Share this loan',
    shareBody:
      '{name} will see it as a balance between you and can settle it with you. If they are not on Waves yet, they see it when they join.',
    shareAction: 'Share',
    shareWho: 'Who is it with?',
    pickContact: 'Pick from contacts',
    visibleTo: 'Visible to {name}',
    settleUp: 'Settle up',
    stopSharing: 'Stop sharing',
    stopSharingBody: 'This takes the debt off their side. Your private loan stays.',
    cannotStopSharing:
      'Part of this is already repaid, so it cannot be unshared. Settle the rest instead.',
    shareFailed: 'Could not share this loan. Try again.',
    shareToggle: 'Also show this to {name}',
    deleteSharedBody: 'This also removes the debt from their side.',
    deleteLoanConfirm: 'Delete this loan and its payments?',
    deleteBudgetConfirm: 'Delete this budget?',
    savePayment: 'Save payment',
    deleteSharedKept:
      'Part of this is already repaid, so the debt stays in your balance with {name}.',
    closeLoan: 'Close',
    markLoanClosed: 'Mark as closed',
    reopenLoan: 'Reopen',
    paidOff: 'Paid off',
    closed: 'Closed',
    noLoans: 'No loans yet.',
    budgets: 'Budgets',
    budgetsSub: 'Monthly caps by category.',
    budgetsPlanSub: 'Plan and control your spending',
    categoryBudgets: 'Category budgets',
    manageCategories: 'Manage categories',
    ofBudget: 'of budget',
    overBudgetAmount: '{amount} over budget',
    leftAmount: '{amount} left',
    addBudget: 'Add budget',
    editBudget: 'Edit budget',
    overall: 'Overall',
    monthlyLimit: 'Monthly limit',
    spent: 'Spent',
    left: 'left',
    over: 'over',
    noBudgets: 'No budgets yet.',
    noCategoryLimits: 'No category limits yet',
    addLimit: 'Add limit',
    budgetContextNone: "You haven't spent anything in this category in the last six months.",
    budgetContextNoneOverall: "You haven't spent anything in the last six months.",
    budgetContextTotal: '{total} spent in the last six months.',
    budgetContextAverage: '{total} spent in the last six months — about {average} a month.',
    viewTransactions: 'View transactions',
    viewMonthSpending: 'Spending this month',
    seePayments: 'See payments',
    payments: 'Payments',
    deleteInvestment: 'Delete this investment and its entries?',
    deleteRental: 'Delete this rental and its tenant, rent rules, and entries?',
    loanPayments: 'Loan payments',
    lowerLimit: 'Lower by {amount}',
    raiseLimit: 'Raise by {amount}',
    justMe: 'Just me',
    justMeHint: 'A private entry in your own ledger — not shared with anyone.',
    deleteConfirm: 'Delete this entry? This cannot be undone.',
    whereMoneyWent: 'Where your money went',
    tools: 'Tools',
    spentMoreThanLast: 'You spent {amount} more than last month',
    spentLessThanLast: 'You spent {amount} less than last month',
    spentSameAsLast: 'About the same spend as last month',
    last3Months: 'Last 3 months',
    upcoming: 'Upcoming',
    overBudget: 'Over budget',
    overdue: 'Overdue',
    tomorrow: 'Tomorrow',
    privateNote: 'Private to you · Not shared with groups',
    introTitle: 'See what you keep each month',
    introBody:
      'Track your own income and spending here, apart from every group you share. Start with one entry.',
    sources: {
      salary: 'Salary',
      business: 'Business',
      freelance: 'Freelance',
      rent: 'Rent received',
      interest: 'Interest',
      dividends: 'Dividends',
      investment: 'Investment sale',
      pension: 'Pension',
      bonus: 'Bonus',
      commission: 'Commission',
      royalties: 'Royalties',
      refund: 'Refund',
      gift: 'Gift',
      benefit: 'Benefit',
      other: 'Other income',
    },
    source: 'Source',
    sourcesTitle: 'Sources',
    fortnightly: 'Fortnightly',
    twiceAMonth: 'Twice a month',
    quarterly: 'Quarterly',
    halfYearly: 'Half-yearly',
    everyNMonths: 'Every few months',
    monthsInterval: 'Every {n} months',
    firstDay: 'First day',
    secondDay: 'Second day',
    dayOfMonth: 'Day {n}',
    startsOn: 'Starts on',
    splitRow: 'Split with friends…',
    splitTitle: 'Split with friends',
    received: 'Received',
    missed: 'Missed',
    expected: 'Expected',
    stillExpected: 'Still expected',
    dueThisMonth: 'Due this month',
    nothingDue: 'Nothing else due this month.',
    markReceived: 'Mark received',
    markPaid: 'Mark paid',
    recordReceipt: 'Record what came in',
    recordPaid: 'Record what went out',
    history: 'Every month',
    historySub: 'Tap a month to record it, or to open what was recorded.',
    noHistory: 'Nothing scheduled yet. Set a start date to see the months.',
    paid: 'Paid',
    paidOn: 'Paid {date}',
    receivedOn: 'Received {date}',
    expectedOn: 'Expected {date}',
    openEntry: 'Open this entry',
    ofExpected: 'of {amount}',
    everySince: 'Since {date}',
    seeHistory: 'History',
    yearSummary: '{amount} this year · {entries}',
    yearEntries: { one: '{n} entry', other: '{n} entries' },
    markedDone: 'Done. Next one: {date}.',
    startsOnHint: 'The first one is due on this date. Pick an earlier date to see past months.',
    spendingSub:
      'A month taken apart: what came in, what was always going out, and what you chose.',
    spendingEmpty: 'Nothing here yet',
    spendingEmptyBody:
      'Add an expense or some income, and this is where the month gets taken apart.',
    billsAndSubs: 'Bills & subs',
    incomeSub: 'Total money received',
    billsSub: 'Recurring bills and subscriptions',
    everydaySub: 'All other expenses',
    everyday: 'Spending',
    leftOver: 'Left over',
    leftOverHint:
      'What was left of the income after everything above. Not the same as money saved — Waves cannot see a savings account.',
    noBillsMarked: 'Nothing is marked as a bill yet, so it all counts as spending.',
    earned: 'Earned',
    last6Months: 'Last 6 months',
    includeBills: 'Include bills',
    byCategory: 'By category',
    includeBillsHint: 'A month the rent lands in looks nothing like one it does not.',
    onlyCurrency:
      'Only {currency} is counted here. Entries in {others} are left out — nothing is converted.',
  },
  packs: {
    title: 'Category packs',
    subtitle: 'Sets of categories and income sources, ready to add to your own list.',
    browse: 'Browse packs',
    browseHint: 'Add ready-made categories and income sources',
    installed: 'Installed',
    install: 'Add to my list',
    installing: 'Adding…',
    uninstall: 'Remove pack',
    uninstallTitle: 'Remove this pack?',
    uninstallBody:
      'The categories stay in your list and nothing you have filed under them changes. You can hide or delete them yourself, like any other category.',
    includes: { one: '{n} category', other: '{n} categories' },
    added: { one: '{n} category added', other: '{n} categories added' },
    alreadyHave: 'You already have all of these.',
    empty: 'Nothing on the shelf yet',
    emptyBody: 'Packs are on the way. Tell us what you need and we will make it.',
    offline: 'Packs need a connection. Everything already added stays where it is.',
    retry: 'Try again',
    notFound: 'This pack is no longer available.',
    askTitle: 'Ask for a pack',
    askBody: 'What do you keep track of that the app has no words for?',
    askPlaceholder: 'Rental property, small shop, freelance…',
    askSend: 'Send',
    askSent: 'Thank you — we read every one of these.',
    expenseSide: 'Spending',
    incomeSide: 'Income',
  },
  demo: {
    badge: 'Demo',
    groupName: 'Demo group',
    rowSubtitle: 'Sample data · remove anytime',
    bannerTitle: 'This is a demo group with sample data.',
    removeAction: 'Remove demo',
    removeHint: "Takes the demo trip off your dashboard. This can't be undone.",
    removeConfirmTitle: 'Remove the demo group?',
    removeConfirmBody:
      'This removes the demo trip and its three demo friends from your dashboard for good. Nothing of yours is affected — it was never saved anywhere.',
    removeConfirmCta: 'Remove',
    gateTitle: 'This is a demo',
    gateBody: "Changes here aren't saved. Create your own group to start splitting real expenses.",
    gateCreateGroup: 'Create a group',
    gateKeepExploring: 'Keep exploring',
  },
};

// English is the fallback and stays eager. The other tables are separate modules that are
// `require`d on first use, so a phone reading English (or any one language) never evaluates
// the others' objects. Metro keeps them in the bundle; Hermes only runs a module's factory
// when it is required. The vitest config rewrites these requires to static imports.
const LOADERS: Record<Exclude<Language, Language.En>, () => UiStrings> = {
  /* eslint-disable @typescript-eslint/no-require-imports */
  [Language.Ta]: () => (require('./ta') as { ta: UiStrings }).ta,
  [Language.Hi]: () => (require('./hi') as { hi: UiStrings }).hi,
  [Language.Ar]: () => (require('./ar') as { ar: UiStrings }).ar,
  [Language.De]: () => (require('./de') as { de: UiStrings }).de,
  [Language.Id]: () => (require('./id') as { id: UiStrings }).id,
  /* eslint-enable @typescript-eslint/no-require-imports */
};
const loaded: Partial<Record<Language, UiStrings>> = { [Language.En]: en };

/** The strings for one language, loading its table on first use. */
export function stringsFor(language: Language): UiStrings {
  return (loaded[language] ??= LOADERS[language as Exclude<Language, Language.En>]());
}

/**
 * The tables themselves, so a test can check that every language says
 * everything. A missing key is not a crash — it is `undefined` rendered as a
 * blank on one screen in one language, which is exactly the kind of thing that
 * ships.
 */
export const STRINGS_BY_LANGUAGE: Readonly<Record<Language, UiStrings>> = Object.defineProperties(
  {} as Record<Language, UiStrings>,
  Object.fromEntries(
    LANGUAGES.map((language) => [language, { enumerable: true, get: () => stringsFor(language) }]),
  ),
);

export function deviceLanguage(): Language {
  const tag = getLocales()[0]?.languageCode ?? 'en';
  // Java's old code for Indonesian is `in`, and some Android phones still report it.
  const code = tag === 'in' ? 'id' : tag;
  return LANGUAGES.find((language) => language === code) ?? Language.En;
}

/**
 * The chosen language, readable from outside React.
 *
 * `useStrings` is the way to read strings and stays the way — every screen goes
 * through it. This exists for the handful of places that have to say something
 * to a person from outside the tree: `readFunctionError` in `data/api` turns an
 * edge function's English refusal into a sentence, and it is a plain async
 * function called from a mutation, not a component.
 *
 * Written by `LanguageProvider` and by nobody else, so it cannot drift from
 * what is on screen. Before the provider mounts it is null and the phone's own
 * language answers — the same default the provider itself starts from.
 */
let chosenLanguage: Language | null = null;

export function setActiveLanguage(language: Language): void {
  chosenLanguage = language;
  setDemoGroupName(stringsFor(language).demo.groupName);
}

export function activeStrings(): UiStrings {
  return stringsFor(chosenLanguage ?? deviceLanguage());
}

/**
 * Whether this phone reads right to left.
 *
 * Taken from the language rather than from `I18nManager.isRTL`, so it is the
 * same answer on web — where there is no `I18nManager` worth asking and the
 * root view is given a `dir` instead.
 */
export function isRtl(): boolean {
  return RTL_LANGUAGES.includes(deviceLanguage());
}

/** The phone's own locale tag, for speech and anything not tied to Waves' strings. */
export function phoneLocale(): string {
  return getLocales()[0]?.languageTag ?? 'en-US';
}

export function deviceLocale(): string {
  const l = getLocales()[0];
  // A phone language Waves does not speak shows English strings, so plurals must follow
  // English rules too (ru-RU would call 21 "one"): keep the region, swap the language.
  if (l?.languageCode === 'in') return l.regionCode ? `id-${l.regionCode}` : 'id';
  if (l?.languageCode && !LANGUAGES.some((language) => language === l.languageCode)) {
    return l.regionCode ? `en-${l.regionCode}` : 'en';
  }
  return l?.languageTag ?? 'en-US';
}

/**
 * Which country this phone thinks it is in, as ISO-3166 alpha-2, or null.
 *
 * Used to start a new group on the right payment rails and currency. It is the
 * *region* of the locale, not the language: somebody in Dubai reading the app
 * in Hindi is in AE, and guessing IN from `hi` would put them on UPI.
 *
 * Null rather than a fallback. A group with no country still works, and a
 * confident wrong answer is worse than no answer — it gets missed.
 */
export function deviceCountry(): string | null {
  const alpha2 = (value: string | null | undefined): string | null =>
    value && /^[A-Za-z]{2}$/.test(value) ? value.toUpperCase() : null;

  // Walk the phone's locale list, not just the first entry. `regionCode` is the
  // device Region setting (Language & Region), so a phone whose Region is India
  // reads IN even with an English (US) display language — but on a device where
  // the top locale carries no region, a later one or the tag itself still can.
  for (const locale of getLocales()) {
    const fromRegion = alpha2(locale.regionCode) ?? alpha2(locale.languageRegionCode);
    if (fromRegion) return fromRegion;
    // `en-IN` with a null regionCode still names the region in its tag. Only a
    // tag that actually carries a region subtag counts — a bare `en` has no
    // country in it and must not be read as the country "EN".
    const tag = locale.languageTag ?? '';
    const fromTag = tag.includes('-') ? alpha2(tag.split('-').pop()) : null;
    if (fromTag) return fromTag;
  }
  return null;
}

/**
 * The currency a brand-new group starts in on this phone — and therefore the
 * one to show a zero in before any group exists.
 *
 * The new-group form derives its currency the same way (`currencyForCountry`
 * of the device country, USD only as a last resort), so the home
 * screen's empty state and a group made a moment later agree instead of the
 * home showing 0 in one currency and the group then counting in another. An unrecognised
 * country gets a neutral default, never India.
 */
export function deviceDefaultCurrency(): CurrencyCode {
  return resolveCurrency(null, deviceCountry(), 'USD'); // shortcut: last resort when region unknown
}

// Inject the device defaults into core once, at startup.
setDefaultLocale(deviceLocale);
setFallbackCurrency(deviceDefaultCurrency);

/**
 * Whether the phone's region can pay over UPI — India today.
 *
 * Read off the very same `railsFor` table the settle screen uses, so "supported"
 * here means exactly what it means there rather than a second country list to
 * keep in step: UPI is offered as a payment tag only where the rail actually
 * exists. An unknown region falls through to the universal rails, which do not
 * include UPI, so the tag stays hidden rather than guessing India.
 */
export function deviceSupportsUpi(): boolean {
  // An unknown region gets the universal rails, which do not include UPI.
  return railsFor(deviceCountry() ?? '').some((rail) => rail.id === RailId.Upi);
}

/**
 * The dialing prefix to start a phone field with on this phone, as `+<digits>`,
 * or a bare `+` when the region is unknown or unlisted.
 *
 * Follows the phone rather than assuming +91: a handset set to the UAE opens on
 * +971, one set to the UK on +44, and one whose region Waves does not stock
 * gets a lone `+` to type over — never a confident wrong country code.
 */
export function deviceDialingCode(): string {
  return dialingCodeForCountry(deviceCountry()) ?? '+';
}

/** A mobile number as locals write it (no dial code), so a sample never looks like another country's. */
const LOCAL_PHONE_EXAMPLE: Readonly<Record<string, string>> = {
  IN: '98765 43210',
  US: '(201) 555 0123',
  CA: '(204) 555 0123',
  GB: '7400 123456',
  AE: '50 123 4567',
  AU: '412 345 678',
};

export function phoneLocalExample(): string {
  return LOCAL_PHONE_EXAMPLE[deviceCountry() ?? ''] ?? '123 456 7890';
}

/** Fills a string's `{code}` and `{local}` examples from this phone's own region (never +91 for everyone). */
export function withDialCode(text: string): string {
  const code = deviceDialingCode();
  return text.replace('{code}', code === '+' ? '+1' : code).replace('{local}', phoneLocalExample());
}

/**
 * The locale to format money and dates in, once somebody has chosen a language
 * their phone is not set to.
 *
 * The language changes; the region does not. Somebody in Dubai reading the app
 * in Hindi is still in the UAE — dates and currency belong to where they are,
 * not to what they read. So this swaps the language subtag and keeps the rest,
 * which is exactly what `hi-AE` means.
 *
 * Not called at all when the language is following the phone: there the phone's
 * own locale tag is richer than anything reassembled here, and reassembling it
 * would throw away a calendar or numbering system somebody had chosen.
 */
export function localeFor(language: Language): string {
  const region = deviceCountry();
  return region ? `${language}-${region}` : language;
}

/**
 * The chosen language, or null while nothing has provided one.
 *
 * Null is not a bug: `useStrings` is called from screens that render before the
 * provider is mounted and from tests that never mount it, and both should get
 * the phone's language rather than an exception.
 */
export const LanguageContext = createContext<{ language: Language; locale: string } | null>(null);

export function useStrings(): { t: UiStrings; locale: string; language: Language } {
  const chosen = useContext(LanguageContext);
  const language = chosen?.language ?? deviceLanguage();
  return { t: stringsFor(language), locale: chosen?.locale ?? deviceLocale(), language };
}

export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => String(values[key] ?? match));
}
