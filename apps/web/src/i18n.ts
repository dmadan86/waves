/**
 * The words on the four pages a guest sees, in the four languages the app
 * speaks.
 *
 * Separate from `apps/mobile/src/i18n` on purpose and not shared through a
 * package: that module imports `react-native` and `expo-localization` at the
 * top, and this is a Next app. What is shared is the *shape* — a closed
 * `WebStrings` interface with no spread of English underneath it, so adding a
 * key is a compile error in all four languages until somebody writes the words.
 *
 * The language is decided on the server from `Accept-Language`, which is what
 * lets `<html lang>` and `dir` be right in the first paint rather than
 * corrected a frame later. A guest arriving on an Arabic phone should not watch
 * the page turn around.
 */

export enum Language {
  En = 'en',
  Ta = 'ta',
  Hi = 'hi',
  Ar = 'ar',
}

export const LANGUAGES: readonly Language[] = [Language.En, Language.Ta, Language.Hi, Language.Ar];

export function isRtlLanguage(language: Language): boolean {
  return language === Language.Ar;
}

/**
 * The best of the languages the browser asked for.
 *
 * `Accept-Language` is already in preference order and carries quality values
 * we do not need to weigh: the first tag whose language subtag is one of ours
 * is the answer, and English is the answer when none of them is.
 */
export function pickLanguage(acceptLanguage: string | null | undefined): Language {
  if (!acceptLanguage) return Language.En;
  for (const part of acceptLanguage.split(',')) {
    const tag = part.split(';')[0]?.trim().toLowerCase();
    const subtag = tag?.split('-')[0];
    if (subtag && (LANGUAGES as readonly string[]).includes(subtag)) {
      return subtag as Language;
    }
  }
  return Language.En;
}

/**
 * The locale money and dates are formatted in.
 *
 * The region is kept from whatever the browser asked for, so somebody reading
 * in Hindi from Dubai still sees `hi-AE` money. Choosing a language is not
 * choosing a country.
 */
export function localeFor(language: Language, acceptLanguage: string | null | undefined): string {
  if (!acceptLanguage) return language;
  for (const part of acceptLanguage.split(',')) {
    const tag = part.split(';')[0]?.trim();
    if (!tag?.toLowerCase().startsWith(language + '-')) continue;
    try {
      // Rejects structurally invalid tags; a header is client-supplied.
      return Intl.getCanonicalLocales(tag)[0] ?? language;
    } catch {
      return language;
    }
  }
  return language;
}

export interface PluralForms {
  zero?: string;
  one?: string;
  two?: string;
  few?: string;
  many?: string;
  other: string;
}

/** The right form for `count`, with the number formatted for the locale. */
export function plural(locale: string, count: number, forms: PluralForms): string {
  let rule: Intl.LDMLPluralRule = 'other';
  let shown = String(count);
  try {
    rule = new Intl.PluralRules(locale).select(count);
    shown = new Intl.NumberFormat(locale).format(count);
  } catch {
    // A locale Intl will not take is not a reason to render nothing.
  }
  return (forms[rule] ?? forms.other).replaceAll('{n}', shown);
}

/**
 * What each API scope actually lets an application do, in the reader's own
 * language.
 *
 * The catalogue itself belongs to the server (`apps/api/src/server/scopes.ts`,
 * duplicated in SQL so the database can refuse an unknown one). These are only
 * the *words*, and they exist because the consent screen is the one place in
 * Waves where somebody is asked to make a security decision — asking it in
 * English of a person reading the rest of the app in Tamil is asking them to
 * guess. A scope the server knows and this table does not falls back to the
 * server's own sentence rather than being hidden.
 *
 * A type alias rather than an interface member written inline: an alias gets an
 * implicit index signature, so the page can look a scope up by name.
 */
export type ScopeWords = {
  'identity.read': string;
  'identity.write': string;
  'groups.read': string;
  'groups.write': string;
  'expenses.read': string;
  'expenses.write': string;
  'settlements.read': string;
  'settlements.write': string;
  'friends.read': string;
  'categories.read': string;
  'categories.write': string;
  offline_access: string;
};

import { companyEn, type CompanyStrings } from './i18n-company';
import { meEn, type MeStrings } from './i18n-me';
import { parityEn, type ParityStrings } from './i18n-parity';
import { pagesEn, type ParityPagesStrings } from './i18n-parity-pages';
import { groupsIoEn, type GroupsIoStrings } from './i18n-groups-io';
import { groupsDepthEn, type GroupsDepthStrings } from './i18n-groups';
import { groupsListEn, type GroupsListStrings } from './i18n-groups-list';
import { groupsPeopleEn, type GroupsPeopleStrings } from './i18n-groups-people';
import { groupsToolsEn, type GroupsToolsStrings } from './i18n-groups-tools';
import { groupsFamilyEn, type GroupsFamilyStrings } from './i18n-groups-family';

export interface WebStrings {
  /** Export, invite and join depth (web parity batch 4). */
  groupsIo: GroupsIoStrings;
  /** Group setup, settle, people depth (web parity batch 4). */
  groupsDepth: GroupsDepthStrings;
  /** Groups list, activity, friends, home depth (web parity batch 4). */
  groupsList: GroupsListStrings;
  /** Member lifecycle and blocking (web parity batch 4). */
  groupsPeople: GroupsPeopleStrings;
  /** Recurring create/edit, import, trip budgets, plan share (web parity batch 4). */
  groupsTools: GroupsToolsStrings;
  /** Family: invited by a verified phone number, never by name. */
  groupsFamily: GroupsFamilyStrings;
  company: CompanyStrings;
  me: MeStrings;
  parity: ParityStrings;
  parityPages: ParityPagesStrings;
  /** The page somebody reaches by typing the domain in. */
  home: {
    title: string;
    description: string;
    elsewhere: string;
  };
  /** The invite link, which is the whole growth loop (ADR-006). */
  join: {
    linkBroken: string;
    linkBrokenBody: string;
    opening: string;
    aGroup: string;
    invitedTo: string;
    splittingHere: PluralForms;
    companyLine: string;
    companyWhy: string;
    whichOneAreYou: string;
    claimNote: string;
    someone: string;
    noneOfThese: string;
    joining: string;
    joinGroup: string;
    askToJoinAs: string;
    waitingTitle: string;
    waitingBody: string;
    joinAsNewInstead: string;
    /** Signed out: the two ways in. There is no guest way in (ADR-006 amendment). */
    signUpToJoin: string;
    logIn: string;
    /** Why joining needs an account; `{group}` is the group's name. */
    accountWhy: string;
    /** A guest on the link: upgrade the account they have, then join. */
    guestUpgrade: string;
    guestWhy: string;
    /** The server refused the join for want of an account. */
    accountRequired: string;
    removedFromGroup: string;
    notEmployed: string;
    leftGroup: string;
    /** A vendor link opened by an account already in that business. */
    vendorForMember: string;
    backToLink: string;
    /** A guest's Google/Apple login already belongs to another Waves account. */
    takenTitle: string;
    takenBody: string;
    takenLeftBehind: PluralForms;
    takenLeftBehindUnknown: string;
    takenSwitch: string;
    takenStay: string;
  };
  /** A friend's personal link: what Waves is, and where to get it. */
  referral: {
    heading: string;
    body: string;
    perk: string;
    codeLabel: string;
    openApp: string;
    googlePlay: string;
    appStore: string;
    useOnWeb: string;
    enterCode: string;
    copyCode: string;
    codeCopied: string;
    linkBroken: string;
  };
  /** The group, in a browser: less than the app, and enough for a trip. */
  group: {
    loading: string;
    notYours: string;
    notYoursBody: string;
    yourGroup: string;
    peopleCount: PluralForms;
    expenseCount: PluralForms;
    /** The three faces of the group screen. */
    tabExpenses: string;
    tabBalances: string;
    tabActivity: string;
    noneYet: string;
    noneYetBody: string;
    whereEveryoneStands: string;
    /** After the name of somebody who left or was removed, wherever the past names them. */
    memberLeft: string;
    settledUp: string;
    isSettledUp: string;
    isOwed: string;
    owes: string;
    whoPaysWhom: string;
    whoPaysWhomNote: string;
    /** The who-pays-whom rows, worded as the phone words them. */
    youPayName: string;
    namePaysYou: string;
    paysWhom: string;
    /** Section headings, shown only when there is something on both sides. */
    yourPayments: string;
    otherPayments: string;
    addAnExpense: string;
    installNote: string;
  };
  /** Adding one expense, equally split, and nothing cleverer. */
  add: {
    title: string;
    phoneAppNote: string;
    defaultDescription: string;
    whatWasIt: string;
    categoryLabel: string;
    howMuch: string;
    amountIn: string;
    notAnAmount: string;
    whoPaid: string;
    /** The tick on the form: a tag for an expense the spender will claim back from work. */
    workExpense: string;
    you: string;
    splitBetween: string;
    splitEquallyNote: string;
    saving: string;
    save: string;
    cancel: string;
    editTitle: string;
    splitMethod: string;
    invalidSplit: string;
    runningSum: string;
    cannotEditSplit: string;
  };
  /** Attaching where a spend happened (A43). Coordinates only on the web — the
   *  browser has no on-device reverse-geocoder. */
  /** Splitting a bill line by line (ADR-008 §3.1). */
  itemize: {
    title: string;
    /** What the expense is called when nobody types a description. */
    defaultDescription: string;
    lines: string;
    linePlaceholder: string;
    /** A line with an amount but no name, when one has to be named in a message. */
    untitledLine: string;
    addLine: string;
    removeLine: string;
    extras: string;
    /** Why the extras are not simply divided. */
    extrasNote: string;
    taxes: string;
    serviceCharge: string;
    tip: string;
    discounts: string;
    preview: string;
    /** Nothing typed yet, so there is nothing to divide. */
    startTyping: string;
    /** Named lines nobody has claimed; `{lines}` is the list. */
    unclaimed: string;
    /** The split is refused for a reason this screen cannot name precisely. */
    cannotSplit: string;
    /** A group with nobody in it cannot have a bill split across it. */
    noMembers: string;
  };
  /** Where the money went (M5, TDR §8) — the charts and their drill-down. */
  insights: {
    title: string;
    /** The scope control: everybody's spending, or only the reader's share. */
    scopeLabel: string;
    wholeGroup: string;
    justMine: string;
    byCategory: string;
    byMonth: string;
    /** What the headline figure is; `{currency}` is its code. */
    totalIn: string;
    /** A column is a way in, and somebody has to be told that. */
    tapMonth: string;
    nothingYet: string;
    nothingBody: string;
    nothingThisMonth: string;
    nothingThisMonthBody: string;
  };
  /**
   * The trip, once it is over, in the few numbers people repeat (A45).
   *
   * A trip's own question — "per day" means nothing to a flatshare — so the
   * screen is offered for trips only.
   */
  recap: {
    title: string;
    /** The same screen reached by URL on a group that is not a trip. */
    titleAny: string;
    /** What the screen is for, read under the title. */
    subtitle: string;
    /** The total, spread over the days it was spread over. */
    perDay: string;
    biggestBill: string;
    mostSpentOn: string;
    /** Who fronted the most cash. Paid, not owed — a different question. */
    paidMost: string;
    noneYet: string;
  };
  /** Every expense that carries a location (A43), as a list out to a map. */
  places: {
    title: string;
    empty: string;
    emptyBody: string;
  };
  groupRecurring: {
    title: string;
    sub: string;
    empty: string;
    next: string;
    lastAdded: string;
    paused: string;
    ended: string;
    pause: string;
    resume: string;
    stop: string;
    stopConfirm: string;
    showEnded: string;
    hideEnded: string;
    stopYes: string;
    keep: string;
    editInApp: string;
    weekly: string;
    twiceAMonth: string;
    monthly: string;
    yearly: string;
    fortnightly: string;
    quarterly: string;
    halfYearly: string;
    monthsInterval: string;
    couldNotSave: string;
    createTitle: string;
    editTitle: string;
    addRule: string;
    edit: string;
    description: string;
    amount: string;
    amountRequired: string;
    frequency: string;
    intervalMonths: string;
    secondDay: string;
    startDate: string;
    endDate: string;
    payer: string;
    splitAmong: string;
    category: string;
    noCategory: string;
    unknownMember: string;
    nameRequired: string;
    peopleRequired: string;
    payersRequired: string;
    splitRequired: string;
    startDateRequired: string;
    endDateRequired: string;
    saving: string;
    save: string;
    cancel: string;
  };
  /**
   * The trip, day by day (A45): what was planned, beside what it cost.
   *
   * Planned and spent are never added together and never converted into each
   * other's currency — a plan item is not money.
   */
  plan: {
    title: string;
    /** Read under the title when the group has no name. */
    subtitle: string;
    /** Which day of the trip today is; `{n}` is the number. */
    dayNumber: string;
    planned: string;
    spent: string;
    /** Labels on the signed gap. Over is the one people came to find. */
    over: string;
    under: string;
    noBudget: string;
    /** A day of the trip with nothing on it — an invitation, not a fault. */
    emptyDay: string;
    nothingYet: string;
    nothingBody: string;
    /** Reached by URL on a group that is not a trip: readable, not writable. */
    tripsOnly: string;
    tripsOnlyBody: string;
    /** The inline field, and the two buttons under it. */
    whatIsPlanned: string;
    add: string;
    cancel: string;
    /** Each row's own remove, named so a list of them is not identical. */
    remove: string;
  };
  /**
   * Ceilings on a trip (A45), and the two readings taken against them.
   *
   * Three kinds: the whole trip's (admin-set), each member's own, and what a
   * member chose to share. A cap is never mixed across currencies.
   */
  budgets: {
    title: string;
    /** The whole trip's cap. */
    overall: string;
    /** The reader's own. */
    mine: string;
    amount: string;
    /** Whether the rest of the group gets to see this number. */
    shareWithGroup: string;
    onlyMe: string;
    save: string;
    clear: string;
    set: string;
    edit: string;
    /** Read after the signed gap on a bar: "₹4,000 left" / "₹4,000 over". */
    left: string;
    over: string;
    /** Burn-rate: where the trip lands at this pace. */
    forecast: string;
    projectedTotal: string;
    onTrack: string;
    /** Who has fronted a lopsided share, and who could take the next bill. */
    fairness: string;
    /** `{name}` has fronted `{percent}`% of the trip. */
    paidShare: string;
    /** The same, said to the person who fronted it. */
    paidShareYou: string;
    evenlyMatched: string;
    /** Suggest `{name}` picks up the next one. */
    nextUp: string;
    nextUpYou: string;
    /** Somebody who shared a budget but is no longer in the group. */
    someone: string;
  };
  /**
   * Somebody's own category catalog (A42): their tags, and what they did with
   * the ten built-ins.
   */
  tags: {
    title: string;
    subtitle: string;
    /** The row in settings that leads here. */
    settingsRow: string;
    newTag: string;
    editTag: string;
    namePlaceholder: string;
    colourLabel: string;
    noCustomTags: string;
    hide: string;
    show: string;
    moveUp: string;
    moveDown: string;
    /** A built-in that is hidden from the pickers but still in this list. */
    hiddenBadge: string;
    deleteTag: string;
    deleteConfirm: string;
    save: string;
    cancel: string;
    /** A tag needs a name; the field says so rather than saving a blank one. */
    nameNeeded: string;
  };
  /**
   * Leaving (ADR-012), and the consequence in view before the button.
   *
   * Worded exactly as the phone words it, because this is the one screen where
   * a difference between the two clients would read as one of them hiding
   * something.
   */
  privacy: {
    /** The settings row that leads here, and its one-line warning. */
    deleteRow: string;
    deleteRowHint: string;
    deleteTitle: string;
    deleteIntro: string;
    /** The half people expect. */
    deleteGoesTitle: string;
    deleteGoesBody: string;
    /** The half that surprises them, which is why it is said first on screen. */
    deleteStaysTitle: string;
    deleteStaysBody: string;
    /** Offered above the confirmation: data on the way out, not afterwards. */
    deleteExportFirst: string;
    deleteWhyLabel: string;
    deleteWhyPlaceholder: string;
    /** Typing the word is the confirmation; a button alone is too easy to hit. */
    deleteConfirmLabel: string;
    deleteConfirmWord: string;
    deleteButton: string;
    deleteWorking: string;
    deleteDone: string;
    /** How many groups they are now a former member of. `{n}` is the count. */
    deleteSummary: PluralForms;
    /** What erasure would leave behind, counted. */
    previewGroups: PluralForms;
    previewExpenses: PluralForms;
    previewSettlements: PluralForms;
    /** `{list}` is the currencies still unsettled. */
    previewOutstanding: string;
    /**
     * The page itself, which the browser did not have: what is held about you,
     * who else touches it, and how long it stays. Each section is a summary and
     * a body, in that order — six true sentences for somebody skimming, and the
     * paragraph behind whichever one they want.
     *
     * `protectBody`, `servicesSummary` and `servicesBody` are written for a
     * browser rather than lifted from the phone: this site carries no analytics
     * tag and keeps no sealed on-device ledger, and describing the phone's
     * protections here would be describing protections that are not present.
     * `{date}` in `lastUpdated` is the policy date.
     */
    row: string;
    rowHint: string;
    title: string;
    intro: string;
    controlsSection: string;
    expandLabel: string;
    collapseLabel: string;
    supportRow: string;
    supportRowHint: string;
    lastUpdated: string;
    storeTitle: string;
    storeSummary: string;
    storeBody: string;
    protectTitle: string;
    protectSummary: string;
    protectBody: string;
    servicesTitle: string;
    servicesSummary: string;
    servicesBody: string;
    retentionTitle: string;
    retentionSummary: string;
    retentionBody: string;
    choicesTitle: string;
    choicesSummary: string;
    choicesBody: string;
  };
  /**
   * Where this account is signed in.
   *
   * A browser is not a registered device — only the phone app registers — so
   * this list is the phones, and the browser is the useful place to read it
   * from: it is where somebody goes when the phone is the thing they have lost.
   */
  /** The connected-apps screen: AI assistants authorised over OAuth, and revoking them. */
  connectedApps: {
    title: string;
    row: string;
    rowHint: string;
    intro: string;
    connectedOn: string;
    disconnect: string;
    viewOnly: string;
    makeViewOnly: string;
    allowChanges: string;
    confirmTitle: string;
    confirmBody: string;
    disconnected: string;
    couldNotDisconnect: string;
    emptyTitle: string;
    emptyBody: string;
    emptyLink: string;
    unnamed: string;
  };
  devices: {
    title: string;
    row: string;
    rowHint: string;
    intro: string;
    /** A device already revoked, still listed for the three-month window. */
    signedOut: string;
    /** `{when}` is a formatted date. */
    lastActive: string;
    signOutAll: string;
    signOutAllHint: string;
    /** `{n}` devices were revoked. */
    signedOutAll: PluralForms;
    none: string;
    historyNote: string;
    couldNotSignOut: string;
  };
  /**
   * How findable somebody is, and how much of them their groups can see.
   *
   * Real profile columns, so a choice made here is the same choice the phone
   * reads — unlike the phone's blocked list, which is per-device and has no
   * browser half to speak of.
   */
  discovery: {
    /** The settings row that leads here. */
    discoveryRow: string;
    discoveryRowHint: string;
    discoveryTitle: string;
    discoveryIntro: string;
    /** Heading over the two find-me switches. */
    findTitle: string;
    discoveryPhone: string;
    discoveryPhoneHint: string;
    discoveryEmail: string;
    discoveryEmailHint: string;
    /** What none of these settings can undo. */
    discoveryFootnote: string;
    /** The visibility choice, worded for the web. */
    visibilityTitle: string;
    visibilityGroups: string;
    visibilityNobody: string;
    saved: string;
  };
  /**
   * Typing in a promotion code.
   *
   * Every refusal gets its own sentence. Expired, used up and mistyped send
   * somebody to check three different things, and one "that did not work" makes
   * them check all three.
   */
  promo: {
    /** The settings row that leads here. */
    row: string;
    rowHint: string;
    title: string;
    intro: string;
    placeholder: string;
    redeem: string;
    granted: string;
    /** `{tier}` and `{until}`: what was granted, and until when. */
    grantedBody: string;
    unknownCode: string;
    expired: string;
    exhausted: string;
    alreadyRedeemed: string;
    couldNotRedeem: string;
  };
  /**
   * Saying something back to the people who made this.
   *
   * The server takes the message; the rating is a gift rather than a required
   * field, so it has its own label saying so. Each kind is a different queue to
   * a reader, which is why the chips are not decoration.
   */
  feedback: {
    /** The settings row that leads here. */
    row: string;
    rowHint: string;
    title: string;
    hint: string;
    placeholder: string;
    send: string;
    thanks: string;
    thanksBody: string;
    another: string;
    rating: string;
    /** Said out loud, because a rating nobody gives is not a missing answer. */
    ratingHint: string;
    /** `{n}`: the star a control stands for, announced rather than drawn. */
    starLabel: PluralForms;
    starClearHint: string;
    /** What rides along with the message, said before it is sent. */
    attachNote: string;
    kindGeneral: string;
    kindBug: string;
    kindIdea: string;
    couldNotSend: string;
  };
  /**
   * The open-source software this client stands on.
   *
   * A flat, honest list of the web app's own direct runtime dependencies —
   * which is not the phone's list, and saying so is the point: a screen that
   * copied the mobile one would be attributing software this build does not
   * ship.
   */
  licenses: {
    row: string;
    title: string;
    intro: string;
    /** Said under the list, because a list of names is not a license. */
    note: string;
  };
  /**
   * A debt with somebody who does not use Waves.
   *
   * Under it this is still a group — a one-to-one group named after the person,
   * with one expense that produces the balance — so it folds into the Friends
   * totals like anything else. Nothing here is a new kind of record.
   */
  addPerson: {
    /** The row on Friends that leads here. */
    row: string;
    rowHint: string;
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
    save: string;
    couldNotRecord: string;
    /**
     * The state the phone never has to show. There the group, the person and
     * the amount are one queued unit; here they are three calls, and the group
     * can exist with no amount in it. Saying so beats a bare failure that hides
     * a group somebody now has.
     */
    halfDone: string;
    openGroup: string;
  };
  /**
   * Folding same-person guests into one.
   *
   * A guest appears once per group, because a name is no proof that the "Alex"
   * in one group is the "Alex" in another. This is where the one thing that is
   * proof — a person saying so — gets recorded. The merge is per-viewer and
   * never rewrites the ledger: each group keeps its own guest and its own
   * balance, and only the Friends aggregation folds them into one name.
   */
  mergePeople: {
    entry: string;
    title: string;
    subtitle: string;
    empty: string;
    nameLabel: string;
    namePlaceholder: string;
    hasContact: string;
    warningTitle: string;
    warningBody: string;
    cta: string;
    /** `{n}`: how many are picked. */
    selected: PluralForms;
    errorTooFew: string;
    errorNotMergeable: string;
    errorNameRequired: string;
    errorNotSignedIn: string;
    errorGeneric: string;
    /** How far a guest reaches, said on their row. `{n}`: groups they are in. */
    inGroups: PluralForms;
  };
  /**
   * Said only to the people who need it said.
   *
   * The skip link is invisible until it has focus, so the only person who ever
   * reads it is somebody moving by keyboard — which is exactly who it is for.
   */
  a11y: {
    skipToContent: string;
  };
  location: {
    label: string;
    add: string;
    adding: string;
    remove: string;
    blocked: string;
    unavailable: string;
    openMap: string;
  };
  /** The signed-in web client: shell, sign-in and the overview dashboard. */
  dash: {
    nav: {
      overview: string;
      groups: string;
      activity: string;
      friends: string;
      settle: string;
    };
    searchPlaceholder: string;
    signInTitle: string;
    signInBody: string;
    continueWithGoogle: string;
    continueWithApple: string;
    /**
     * The form's own heading, on the right-hand half of the door.
     *
     * The wordmark and the claim live on the illustrated half; this greets the
     * person at the field they are about to type into, so the two halves are
     * not the same sentence twice.
     */
    doorWelcome: string;
    doorSub: string;
    /** Real labels above the fields, not placeholders pretending to be labels. */
    emailLabel: string;
    passwordLabel: string;
    /** The eye on the password field. Both said, because it is a toggle. */
    showPassword: string;
    hidePassword: string;
    orDivider: string;
    emailPlaceholder: string;
    passwordPlaceholder: string;
    passwordSignIn: string;
    passwordSignUp: string;
    toggleToSignUp: string;
    toggleToSignIn: string;
    sendMagicLink: string;
    sendingLink: string;
    linkSentTitle: string;
    linkSentBody: string;
    codeLabel: string;
    codeSubmit: string;
    codeIncomplete: string;
    codeWrong: string;
    codeOtherEmail: string;
    notAnEmail: string;
    signingIn: string;
    guestInstead: string;
    signOut: string;
    guestLabel: string;
    overviewTitle: string;
    groupsCount: PluralForms;
    youreOwed: string;
    youOwe: string;
    net: string;
    activeGroups: string;
    /** The one-line answer the dashboard hero gives: are you up or down. */
    youGetBack: string;
    youNeedToPay: string;
    /** The always-present primary action, and the group picker it opens. */
    addExpense: string;
    addPickGroup: string;
    allSettled: string;
    moreCurrencies: PluralForms;
    yourGroups: string;
    noGroups: string;
    recentActivity: string;
    noActivity: string;
    seeAll: string;
    guestTitle: string;
    guestBody: string;
    guestCta: string;
    selectGroupHint: string;
    membersCount: PluralForms;
    yourNet: string;
    openGroup: string;
    settledUp: string;
    currencyLabel: string;
    loading: string;
  };
  /** One expense, in full: who paid, the split, the history, disputes. */
  expense: {
    notFound: string;
    /** What one bill did to your own balance, said in words. */
    youLent: string;
    youBorrowed: string;
    notInvolved: string;
    paidBy: string;
    splitLabel: string;
    total: string;
    history: string;
    /** Who wrote a version, on the history timeline. */
    createdByName: string;
    editedByName: string;
    /** An edit whose fields all compare equal — a re-save, or a field the audit
     *  does not track. Said plainly rather than left blank. */
    noChanges: string;
    /** The field-level audit: one label per thing an edit can change. */
    audit: {
      /**
       * The reader's own position on this bill — what they put in beyond their
       * share, or their share of what somebody else put in. Not a share: the
       * figure is `paid − share`, so it is signed, and "your share −₹12,050"
       * is a sentence that cannot be true.
       */
      yourShare: string;
      amount: string;
      description: string;
      category: string;
      split: string;
      date: string;
      location: string;
      payers: string;
      participants: string;
      /** The empty end of an arrow — a field that had, or now has, no value. */
      none: string;
    };
    versionNo: string;
    edit: string;
    delete: string;
    confirmDelete: string;
    restore: string;
    deletedToast: string;
    undo: string;
    deletedBadge: string;
    /** The small tag on a work expense (to claim). */
    workBadge: string;
    disputes: string;
    reasonPlaceholder: string;
    raiseDispute: string;
    withdraw: string;
    disputedBadge: string;
    markNeedsFix: string;
    markCorrect: string;
    resolvedNeedsFix: string;
    resolvedCorrect: string;
    withdrawn: string;
    splitKind: {
      equal: string;
      exact: string;
      percent: string;
      shares: string;
      adjustment: string;
      itemized: string;
      units: string;
    };
  };
  /** The cross-group activity feed. */
  activity: {
    title: string;
    empty: string;
    loading: string;
  };
  /** Everyone you are not square with, netted across every shared group. */
  friends: {
    title: string;
    empty: string;
    owesYou: string;
    youOwe: string;
    inGroups: PluralForms;
    settleUp: string;
    loading: string;
  };
  /** Recording and confirming settlements (ADR-007). */
  settle: {
    title: string;
    pickGroup: string;
    allSettled: string;
    youOweHead: string;
    owesYouHead: string;
    pendingHead: string;
    settleUp: string;
    howPaid: string;
    amountLabel: string;
    left: string;
    amountOver: string;
    payWith: string;
    noHandle: string;
    record: string;
    recording: string;
    cancel: string;
    confirm: string;
    confirming: string;
    waitingConfirm: string;
    /** The payee's other answer: it never arrived. */
    dispute: string;
    disputing: string;
    /** Asked before disputing, because it contradicts somebody. */
    disputeConfirm: string;
    /** The payer withdrawing their own claim. */
    withdraw: string;
    withdrawing: string;
    withdrawConfirm: string;
    nudge: string;
    nudged: string;
    received: string;
    receivedAsk: string;
    receivedYes: string;
    /** The person has no email or phone yet, so there is nobody to nudge. */
    nudgeNoContact: string;
    nudgeInvite: string;
    /** A debt from a bill with no rate yet, in a group that settles in its own
     *  currency: not payable until the bill has one (ADR-003 amendment). */
    noRateYet: string;
    noRateHint: string;
    openBill: string;
    loading: string;
  };
  /** What a backend failure is allowed to say. The real message goes to Sentry
   *  — see `lib/errors.ts`. */
  /** The groups shelf, and the group management the browser never had. */
  groups: {
    title: string;
    empty: string;
    emptyBody: string;
    newGroup: string;
    showArchived: string;
    hideArchived: string;
    archivedEmpty: string;
    archivedTag: string;
    memberCount: PluralForms;
  };
  newGroup: {
    title: string;
    intro: string;
    nameLabel: string;
    namePlaceholder: string;
    emojiLabel: string;
    currencyLabel: string;
    typeLabel: string;
    typeTrip: string;
    typeHome: string;
    typeFriends: string;
    typeEvent: string;
    typeOther: string;
    simplifyLabel: string;
    simplifyBody: string;
    peopleLabel: string;
    peopleBody: string;
    personPlaceholder: string;
    addPerson: string;
    create: string;
    creating: string;
  };
  families: {
    countsAsChild: string;
    eachFamilyPays: string;
    same: string;
    bySize: string;
    title: string;
    intro: string;
    adminOnly: string;
    newFamily: string;
    nameLabel: string;
    create: string;
    rename: string;
    save: string;
    delete: string;
    deleteConfirm: string;
    head: string;
    makeHead: string;
    removeFromFamily: string;
    addToFamily: string;
    onTheirOwn: string;
    pickPeople: string;
    splitPeople: string;
    splitFamilies: string;
    lensFamilies: string;
    lensPeople: string;
    byFamilyNote: string;
    cancel: string;
  };
  members: {
    title: string;
    you: string;
    admin: string;
    ghost: string;
    ghostBody: string;
    addTitle: string;
    namePlaceholder: string;
    emailPlaceholder: string;
    phonePlaceholder: string;
    add: string;
    makeAdmin: string;
    removeAdmin: string;
    remove: string;
    removeConfirm: string;
    removedToast: string;
    leave: string;
    leaveConfirm: string;
    inviteInstead: string;
  };
  invite: {
    title: string;
    scanToJoin: string;
    copyLink: string;
    copied: string;
    share: string;
    reset: string;
    resetConfirm: string;
    alreadyHere: PluralForms;
    trust: string;
    making: string;
  };
  groupSettings: {
    title: string;
    nameLabel: string;
    emojiLabel: string;
    currencyLabel: string;
    currencyNote: string;
    currencyLocked: string;
    simplifyLabel: string;
    simplifyBody: string;
    save: string;
    saved: string;
    archive: string;
    archiveBody: string;
    unarchive: string;
    delete: string;
    deleteBody: string;
    deleteConfirm: string;
    adminOnly: string;
    changedElsewhere: string;
    danger: string;
  };
  /** Light, dark, or whatever the machine is set to (the phone's Appearance). */
  theme: {
    label: string;
    system: string;
    light: string;
    dark: string;
    /** The Appearance page's rows. `{scheme}` in `currently` is Light or Dark. */
    lightHint: string;
    darkHint: string;
    currently: string;
    systemHint: string;
    footnote: string;
  };
  /** The conversation on one expense (A46). */
  comments: {
    title: string;
    emptyTitle: string;
    empty: string;
    placeholder: string;
    post: string;
    posting: string;
    edit: string;
    save: string;
    cancel: string;
    delete: string;
    deleteConfirm: string;
    /** Appended after a comment somebody changed. */
    edited: string;
    /** Flag a comment, and take the flag back. */
    report: string;
    reported: string;
    resolve: string;
    you: string;
    /** The cap the server enforces, shown as the composer fills up. */
    remaining: string;
  };
  /** The bill behind an expense (E2), and anything attached since (A44). */
  /** Who added or removed a receipt or an attachment (A46). Worded as the
   *  phone words it — the same event read on two screens should read the same. */
  imageAudit: {
    /** One line per event; `{name}` is the actor. */
    receiptAdded: string;
    receiptRemoved: string;
    attachmentAdded: string;
    attachmentRemoved: string;
    /** A tag on a party-only attachment's line. */
    partyOnly: string;
  };
  receipt: {
    title: string;
    /** The kept bill itself. */
    theBill: string;
    /** An image added to the expense afterwards. */
    attachment: string;
    /** An attachment only the people on the bill may see. */
    partyOnly: string;
    /** The image is gone, or was never uploaded. */
    missing: string;
    /** The image exists but this client cannot resolve it (R2 is off). */
    notAvailableHere: string;
    /** Open the full-resolution file in a new tab. */
    openOriginal: string;
    /** Follow the author's own cloud link (E3). */
    openShared: string;
    close: string;
  };
  settings: {
    title: string;
    profile: string;
    displayName: string;
    currency: string;
    country: string;
    paymentHandle: string;
    paymentHandleBody: string;
    paymentRail: string;
    save: string;
    saved: string;
    notifications: string;
    notifyInvolvesMe: string;
    notifyDigest: string;
    notifySettlements: string;
    notifyNudges: string;
    notifyWeekly: string;
    notifyEmail: string;
    language: string;
    languageBody: string;
    guestTitle: string;
    guestBody: string;
    signOut: string;
    onlyInApp: string;
    onlyInAppBody: string;
    /** The five group headings on the index, in the phone's words and order. */
    sectionAccount: string;
    sectionPreferences: string;
    sectionData: string;
    sectionSecurity: string;
    sectionHelp: string;
    languageFootnote: string;
  };
  /** The ten built-in categories, worded the same as the phone's. */
  categories: {
    food: string;
    groceries: string;
    travel: string;
    stay: string;
    shopping: string;
    entertainment: string;
    home: string;
    health: string;
    gifts: string;
    other: string;
  };
  /** One person, un-collapsed into the groups the balance came from. */
  person: {
    acrossGroups: string;
    /** One member inside one group: the balance, the badges, their bills. */
    notFound: string;
    notFoundBody: string;
    you: string;
    admin: string;
    notJoinedYet: string;
    left: string;
    /** How many bills this person is on; `{n}` is the count. */
    onCount: PluralForms;
    /** Nobody has put them on a bill yet; `{name}` is the person. */
    noneHere: string;
    squareWith: string;
    /**
     * Finding one person by something you already know about them.
     *
     * The narrowest search in the app: one exact address or number, and a
     * result only if that person left the matching channel discoverable. The
     * refusal never distinguishes "nobody uses that" from "they turned this
     * off", because a server that answered differently would make the setting
     * the oracle it exists to close.
     */
    findRow: string;
    findRowHint: string;
    findTitle: string;
    findHint: string;
    findPlaceholder: string;
    findAction: string;
    findNoMatch: string;
    findNoMatchBody: string;
    /** The one server refusal worth its own sentence: the daily ceiling. */
    findRateLimited: string;
    alreadyShared: string;
    /** Found, but you have never split with them. */
    notSharedYet: string;
    startGroup: string;
  };
  /** Taking the ledger away (ADR-012). */
  exportData: {
    title: string;
    body: string;
    csv: string;
    json: string;
    working: string;
    /**
     * The account-wide export, which is a different offer from the group one
     * above it: every group you are in, in whichever of the three shapes you
     * pick. `row`/`rowHint` are the settings row that leads there.
     */
    row: string;
    rowHint: string;
    accountTitle: string;
    everythingFree: string;
    explain: string;
    format: string;
    formatJson: string;
    formatCsv: string;
    formatPdf: string;
    whatToExport: string;
    allMyGroups: string;
    preparing: string;
    action: string;
    ready: string;
    failed: string;
  };
  /** The developer console: tokens, applications, and the consent screen. */
  developers: {
    title: string;
    intro: string;
    notConfigured: string;
    notConfiguredBody: string;
    copy: string;
    copied: string;
    copyFailed: string;
    permissions: string;
    signInAgain: string;
    tokens: {
      title: string;
      body: string;
      empty: string;
      name: string;
      namePlaceholder: string;
      expiryDays: string;
      expiryBody: string;
      create: string;
      creating: string;
      revoke: string;
      revoking: string;
      revokedTag: string;
      expiredTag: string;
      expires: string;
      neverExpires: string;
      lastUsed: string;
      neverUsed: string;
      createdTitle: string;
      onlyOnce: string;
      prefix: string;
    };
    apps: {
      title: string;
      body: string;
      empty: string;
      name: string;
      namePlaceholder: string;
      description: string;
      website: string;
      redirects: string;
      redirectsBody: string;
      kind: string;
      confidential: string;
      publicClient: string;
      register: string;
      registering: string;
      clientId: string;
      rotate: string;
      rotating: string;
      enable: string;
      disable: string;
      disabledTag: string;
      delete: string;
      deleteConfirm: string;
      deleting: string;
      secretTitle: string;
      secretOnce: string;
      publicNote: string;
    };
    connections: {
      title: string;
      body: string;
      empty: string;
      connected: string;
      lastUsed: string;
      neverUsed: string;
      disconnect: string;
      disconnecting: string;
    };
    consent: {
      title: string;
      wants: string;
      by: string;
      website: string;
      ableTo: string;
      approve: string;
      approving: string;
      cancel: string;
      refused: string;
      refusedBody: string;
      badRequest: string;
      back: string;
    };
    scope: ScopeWords;
  };
  /**
   * The consent screen for somebody else's agent.
   *
   * Supabase's OAuth 2.1 server sends a person here with an `authorization_id`,
   * and what they approve is not a scope list — it is a Supabase session. The
   * three scopes the server speaks (`openid`, `email`, `profile`) describe the
   * identity token and say nothing about the ledger, so a screen that recited
   * them would be true and useless. These words describe what the token can
   * actually reach through `/api/mcp`, which is everything RLS lets that person
   * reach themselves.
   */
  agents: {
    /** `{email}`: whose account is about to be handed over. */
    signedInAs: string;
    /** The heading over the real capability list. */
    willBeAbleTo: string;
    reads: string;
    writes: string;
    /** Said plainly, because the scope names hide it. */
    asYou: string;
    /** The one thing it can never do, worth saying on this screen. */
    neverMoves: string;
    /** Where what it reads goes: to the assistant's provider, under its own policy. */
    sharing: string;
    deny: string;
    denying: string;
    /** Shown instead of a client-supplied logo — see the page for why. */
    unverified: string;
    /** Label over the company picker on the consent screen. */
    companyLabel: string;
    /** The explicit choice that keeps the assistant to personal groups. */
    noCompany: string;
    /** Why the choice is asked. */
    companyHelp: string;
  };
  errors: {
    couldNotLoad: string;
    couldNotSignIn: string;
    passwordTooShort: string;
    passwordTooCommon: string;
    couldNotSave: string;
    offline: string;
    signedOut: string;
    signIn: string;
    expenseDeleted: string;
    tooMany: string;
    tryAgain: string;
  };
  /**
   * The two screens the browser had no words for: who you are, and how somebody
   * hands you money back.
   *
   * One namespace rather than two because the phone keeps them under one — they
   * are two pages of the same row on the profile, and splitting the words would
   * be the first step towards the two clients describing the same column
   * differently.
   */
  account: {
    title: string;
    you: string;
    nameTitle: string;
    nameHint: string;
    namePlaceholder: string;
    nameSave: string;
    nameSkip: string;
    yourAccount: string;
    yourAccountHint: string;
    guestTitle: string;
    guestBody: string;
    detailsTitle: string;
    displayNameHint: string;
    countryNotSet: string;
    currencyFromCountry: string;
    addressTitle: string;
    addressHint: string;
    addressPlaceholder: string;
    signInMethodsTitle: string;
    signInMethodsBody: string;
    signInFootnote: string;
    emailAddress: string;
    alreadyAdded: string;
    notAddedYet: string;
    link: string;
    linkProvider: string;
    linked: string;
    payingTitle: string;
    howPeoplePayYou: string;
    settlesWith: string;
    handleWrong: string;
    railLinkNote: string;
    railManualNote: string;
    nothingToAdd: string;
  };
  /**
   * The six things Waves is allowed to interrupt you about, each with the
   * sentence that says what it will and will not do.
   *
   * `pushOnWeb` is the one line here with no counterpart on the phone, and it
   * is the important one: these switches decide what the *app* sends, and a
   * browser can receive none of it.
   */
  notifications: {
    title: string;
    rowHint: string;
    neverSpam: string;
    pushSection: string;
    pushOnWeb: string;
    involvesMe: string;
    involvesMeBody: string;
    settlementRequests: string;
    settlementRequestsBody: string;
    nudges: string;
    nudgesBody: string;
    digest: string;
    digestBody: string;
    emailSection: string;
    emailAll: string;
    emailAllBody: string;
    weeklyEmail: string;
    weeklyEmailBody: string;
    footnote: string;
  };
  /**
   * What this account is on, and what would ever cost money.
   *
   * Not `plan` — that name is taken by the trip planner, and a page about money
   * and a page about tomorrow's itinerary sharing a namespace is how the wrong
   * string ends up on the wrong screen. `{free}` in `whatNeverWillBody` is
   * `freeForever`, lowercased into the sentence.
   */
  billing: {
    row: string;
    rowHint: string;
    title: string;
    nothingToBuy: string;
    nothingToBuyBody: string;
    whatWouldCost: string;
    moreScans: string;
    moreScansBody: string;
    biggerTransfers: string;
    biggerTransfersBody: string;
    whatNeverWill: string;
    whatNeverWillBody: string;
    freeForever: string;
  };
}

/**
 * English ships with every page. The other languages live in `i18n-ta.ts`,
 * `i18n-hi.ts` and `i18n-ar.ts`; nothing here may import them, or everybody
 * downloads all four again.
 */
export const en: WebStrings = {
  groupsIo: groupsIoEn,
  groupsDepth: groupsDepthEn,
  groupsList: groupsListEn,
  groupsPeople: groupsPeopleEn,
  groupsTools: groupsToolsEn,
  groupsFamily: groupsFamilyEn,
  company: companyEn,
  me: meEn,
  parity: parityEn,
  parityPages: pagesEn,
  home: {
    title: 'Waves',
    description:
      'Split expenses without the argument at the end. This page is only for opening an invite link — if somebody shared a group with you, open their link rather than this address.',
    elsewhere: 'Everything else lives in the app.',
  },
  join: {
    linkBroken: 'This link does not work',
    linkBrokenBody: 'Links expire, and whoever shared it can turn it off. Ask them for a new one.',
    opening: 'Opening the link…',
    aGroup: 'a group',
    invitedTo: "You're invited to {group}",
    splittingHere: {
      one: '{n} person is splitting costs here.',
      other: '{n} people are splitting costs here.',
    },
    companyLine: "Your team's business on Waves",
    companyWhy:
      'Create a free account to join {group} and keep your entries private to you and the admin.',
    whichOneAreYou: 'Which one are you?',
    claimNote:
      'Somebody already added these names. Picking yours keeps the expenses already filed against it.',
    someone: 'Someone',
    noneOfThese: 'None of these',
    joining: 'Joining…',
    joinGroup: 'Join {group}',
    askToJoinAs: 'Ask to join as {name}',
    waitingTitle: 'Asked',
    waitingBody:
      'Somebody who runs {group} has to confirm you are {name}. Nothing has changed in the group yet.',
    joinAsNewInstead: 'Join as someone new instead',
    signUpToJoin: 'Sign up to join',
    logIn: 'Log in',
    accountWhy:
      'Create a free account to join {group} so your expenses stay yours on every device.',
    guestUpgrade: 'Create an account to join',
    guestWhy:
      'You are using Waves as a guest. Create a free account to join {group}. Everything you have so far comes with you.',
    accountRequired:
      'You need an account to join this group. Sign up or log in, then open the link again.',
    removedFromGroup: 'You were removed from this group. Ask an admin for a new invite.',
    notEmployed: 'You are not marked as working here. Ask the owner to mark you as working again.',
    leftGroup: 'You left this group. Ask a member to send you a new invite link.',
    vendorForMember:
      "You're already in this business with this account, so it can't also be the vendor's login. Ask the owner to send the vendor link to the vendor's own account.",
    backToLink: 'Back',
    takenTitle: 'This {provider} account already has Waves',
    takenBody: 'Switch to it and the groups you joined as a guest are joined again, as you.',
    takenLeftBehind: {
      one: 'The {n} expense you added as a guest stays with the guest.',
      other: 'The {n} expenses you added as a guest stay with the guest.',
    },
    takenLeftBehindUnknown: 'Anything you added as a guest stays with the guest.',
    takenSwitch: 'Switch to my account',
    takenStay: 'Stay as a guest',
  },
  referral: {
    heading: 'A friend invited you to Waves',
    body: 'Money is easier together. Waves keeps shared expenses clear, so nobody has to keep the score.',
    perk: 'Start using Waves with your friend and you both get 7 days of Pro.',
    codeLabel: "Your friend's code",
    openApp: 'Open in Waves',
    googlePlay: 'Get it on Google Play',
    appStore: 'Download on the App Store',
    useOnWeb: 'Or continue in your browser',
    enterCode:
      'Signed up after installing? Open Invite your friends in your profile and enter this code.',
    copyCode: 'Copy code',
    codeCopied: 'Copied',
    linkBroken: 'This invite link does not look right. Ask your friend to send it again.',
  },
  group: {
    loading: 'Loading…',
    notYours: 'Not your group',
    notYoursBody:
      'This browser is not a member of this group. If somebody sent you a link, open that instead.',
    yourGroup: 'Your group',
    peopleCount: { one: '{n} person', other: '{n} people' },
    expenseCount: { one: '{n} expense', other: '{n} expenses' },
    tabExpenses: 'Expenses',
    tabBalances: 'Balances',
    tabActivity: 'Activity',
    noneYet: 'Nothing here yet',
    noneYetBody: 'The first expense somebody adds will show up here.',
    whereEveryoneStands: 'Where everyone stands',
    memberLeft: '(left)',
    settledUp: 'settled up',
    isSettledUp: 'is settled up',
    isOwed: 'is owed',
    owes: 'owes',
    whoPaysWhom: 'Who pays whom',
    whoPaysWhomNote:
      'The fewest payments that settle everybody. Nobody is made to pay somebody they never split anything with.',
    youPayName: 'You pay {name}',
    namePaysYou: '{name} pays you',
    paysWhom: '{from} pays {to}',
    yourPayments: 'Your payments',
    otherPayments: 'Between other people',
    addAnExpense: 'Add an expense',
    installNote:
      'Install Waves to scan receipts, settle over UPI and keep this working without a signal.',
  },
  add: {
    title: 'Add an expense',
    phoneAppNote: 'Voice and receipt scan are in the phone app',
    defaultDescription: 'Expense',
    whatWasIt: 'What was it?',
    categoryLabel: 'What kind of spend',
    howMuch: 'How much? ({currency})',
    amountIn: 'Amount in {currency}',
    notAnAmount: 'That is not an amount.',
    whoPaid: 'Who paid',
    workExpense: 'Work expense (to claim)',
    you: 'You',
    splitBetween: 'Split between',
    splitEquallyNote:
      'Split equally. Pick exact, percentage, shares or adjustment above to change it.',
    saving: 'Saving…',
    save: 'Save',
    cancel: 'Cancel',
    editTitle: 'Edit expense',
    splitMethod: 'How to split',
    invalidSplit: 'These shares do not add up yet.',
    runningSum: '{sum} of {total}',
    cannotEditSplit: 'This bill was split in a way the web cannot edit yet — open it in the app.',
  },
  itemize: {
    title: 'Split by item',
    defaultDescription: 'Itemised bill',
    lines: 'What was on the bill',
    linePlaceholder: 'Item',
    untitledLine: 'an unnamed line',
    addLine: 'Add a line',
    removeLine: 'Remove this line',
    extras: 'Tax, service and tip',
    extrasNote: 'Shared out in proportion to what each person had, not split equally.',
    taxes: 'Tax',
    serviceCharge: 'Service',
    tip: 'Tip',
    discounts: 'Discount',
    preview: 'Who owes what',
    startTyping: 'Add a line and say who had it.',
    unclaimed: 'Nobody has claimed: {lines}',
    cannotSplit: 'This bill cannot be split yet.',
    noMembers: 'Add somebody to this group first.',
  },
  insights: {
    title: 'Spending',
    scopeLabel: 'Whose spending',
    wholeGroup: 'Everyone',
    justMine: 'Just mine',
    byCategory: 'What it went on',
    byMonth: 'Month by month',
    totalIn: 'spent in {currency}',
    tapMonth: 'Open a month to see its days.',
    nothingYet: 'Nothing to chart yet',
    nothingBody: 'Add an expense and this fills in.',
    nothingThisMonth: 'Nothing this month',
    nothingThisMonthBody: 'No expenses here in this currency.',
  },
  recap: {
    title: 'Trip recap',
    titleAny: 'Recap',
    subtitle: 'How it added up',
    perDay: 'Per day',
    biggestBill: 'Biggest bill',
    mostSpentOn: 'Most spent on',
    paidMost: 'Fronted the most',
    noneYet: 'Nothing to recap yet',
  },
  places: {
    title: 'Places',
    empty: 'No places yet',
    emptyBody: 'Add a location to an expense to see it here.',
  },
  groupRecurring: {
    title: 'Repeating',
    sub: 'Added on their date, for everyone.',
    empty: 'Nothing repeating yet',
    next: 'Next {date}',
    lastAdded: 'Last added {date}',
    paused: 'Paused',
    ended: 'Ended',
    pause: 'Pause',
    resume: 'Resume',
    stop: 'Stop repeating',
    stopConfirm: 'Stop "{name}"? No more will be added. This cannot be undone.',
    showEnded: 'Show ended ({n})',
    hideEnded: 'Hide ended',
    stopYes: 'Stop it',
    keep: 'Keep it',
    editInApp: 'To change the amount or split, use the app.',
    weekly: 'Weekly',
    twiceAMonth: 'Twice a month',
    monthly: 'Monthly',
    yearly: 'Yearly',
    fortnightly: 'Fortnightly',
    quarterly: 'Quarterly',
    halfYearly: 'Half-yearly',
    monthsInterval: 'Every {n} months',
    couldNotSave: "Couldn't update. Try again.",
    createTitle: 'Add repeating expense',
    editTitle: 'Edit repeating expense',
    addRule: 'Add repeating expense',
    edit: 'Edit',
    description: 'Description',
    amount: 'Amount',
    amountRequired: 'Enter a valid amount.',
    frequency: 'Frequency',
    intervalMonths: 'Every N months',
    secondDay: 'Second day of month',
    startDate: 'Start date',
    endDate: 'End date (optional)',
    payer: 'Paid by',
    splitAmong: 'Split equally among',
    category: 'Category',
    noCategory: 'No category',
    unknownMember: 'Member',
    nameRequired: 'Add a description.',
    peopleRequired: 'Choose at least one person.',
    payersRequired: 'Choose who paid.',
    splitRequired: 'The split is not valid.',
    startDateRequired: 'Enter a valid start date.',
    endDateRequired: 'End date must be on or after the start date.',
    saving: 'Saving…',
    save: 'Save',
    cancel: 'Cancel',
  },
  plan: {
    title: 'Plan',
    subtitle: 'What is planned, and what it cost',
    dayNumber: 'day {n}',
    planned: 'Planned',
    spent: 'Spent',
    over: 'Over',
    under: 'Under',
    noBudget: 'No budget set',
    emptyDay: 'Nothing on this day yet.',
    nothingYet: 'Nothing planned yet',
    nothingBody: 'Add the days and what you mean to do. What it actually costs fills itself in.',
    tripsOnly: 'Planning is for trips',
    tripsOnlyBody: 'Make this group a trip in its settings to plan it day by day.',
    whatIsPlanned: 'What are you doing?',
    add: 'Add',
    cancel: 'Cancel',
    remove: 'Remove {title}',
  },
  budgets: {
    title: 'Budgets',
    overall: 'Overall',
    mine: 'My budget',
    amount: 'Amount',
    shareWithGroup: 'Share with group',
    onlyMe: 'Only me',
    save: 'Save',
    clear: 'Clear',
    set: 'Set a budget',
    edit: 'Change',
    left: 'left',
    over: 'over',
    forecast: 'On this pace',
    projectedTotal: 'Projected total',
    onTrack: 'On track',
    fairness: 'Fairness',
    paidShare: '{name} has fronted {percent}% of the trip',
    paidShareYou: 'You have fronted {percent}% of the trip',
    evenlyMatched: 'Everyone’s chipping in evenly',
    nextUp: '{name} could pick up the next one',
    nextUpYou: 'You could pick up the next one',
    someone: 'Someone',
  },
  tags: {
    title: 'Tags & categories',
    subtitle: 'Make your own tags, and hide or reorder the built-in ones.',
    settingsRow: 'Tags & categories',
    newTag: 'New tag',
    editTag: 'Edit tag',
    namePlaceholder: 'e.g. Client dinner',
    colourLabel: 'Colour',
    noCustomTags: 'No tags of your own yet. Make one to sort spending your way.',
    hide: 'Hide',
    show: 'Show',
    moveUp: 'Move up',
    moveDown: 'Move down',
    hiddenBadge: 'Hidden',
    deleteTag: 'Delete',
    deleteConfirm: 'Delete this tag? Past expenses keep it; it just leaves the list.',
    save: 'Save tag',
    cancel: 'Cancel',
    nameNeeded: 'Give the tag a name.',
  },
  privacy: {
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
    deleteButton: 'Delete my data',
    deleteWorking: 'Deleting…',
    deleteDone: 'Your data has been deleted.',
    deleteSummary: {
      one: 'You are now a former member of {n} group.',
      other: 'You are now a former member of {n} groups.',
    },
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
    row: 'Privacy',
    rowHint: 'What is stored, and how it is kept',
    title: 'Privacy',
    intro:
      'Waves holds as little about you as it can and still work. This describes what that is, in plain terms.',
    controlsSection: 'Your controls',
    expandLabel: 'Read more',
    collapseLabel: 'Show less',
    supportRow: 'Privacy questions',
    supportRowHint: 'Write to us — a person answers',
    lastUpdated: 'Last updated {date}.',
    storeTitle: 'What is stored',
    storeSummary: 'Your profile, groups, expenses, receipts, comments, settings and who owes whom.',
    storeBody:
      'Your display name, and whichever of a phone number, email or sign-in identity you used. Optionally a payment handle, so somebody can pay you back, and a country, which decides which payment rails you are offered, and an optional postal address if you add one. The groups you are in, the expenses in them, and who owes whom. With them, if you add them from the app: receipt and expense photos, the place an expense happened, and the people you pick from your contacts — only the ones you tap.',
    protectTitle: 'How it is kept',
    protectSummary: 'Database rules on every read, private receipt links, scrubbed crash reports.',
    protectBody:
      'Every table is behind row-level security in the database, so a request can only ever read rows your own account is entitled to — not a filter applied by the page, but a rule the database enforces. The key this page carries can do nothing your signed-in session could not already do. Receipt images sit in a private bucket reached through short-lived signed links. Crash reports are scrubbed of addresses, phone numbers, payment handles and keys before they leave the browser, and nothing here records your screen. Each receipt can be visible to everybody in the group, or only to the people on that expense — you choose per image.',
    servicesTitle: 'Who else touches your data',
    servicesSummary:
      'Supabase for the database, Sentry for crashes. No analytics tag, nothing sold.',
    servicesBody:
      'Waves runs on Supabase — the database and sign-in, on servers we control. Crash reports go to Sentry, scrubbed of your details before they leave the page. This site carries no analytics tag: there is no screen recording, no advertising identifier and no ad networks. In the mobile app, Free accounts can choose to watch a reward ad (Google AdMob, non-personalized); Plus and Pro have none. Your data is never sold.',
    retentionTitle: 'How long we keep it',
    retentionSummary: 'Kept while your account is open. Shared records stay on without your name.',
    retentionBody:
      "Your data stays while your account is open. Export or delete everything yourself, any time, from Settings. A group you close and leave untouched for a year and a half is moved to your archive automatically — nothing is deleted, and you can reopen it whenever you like. Some of what you leave behind survives deleting your account, and you should know it before you do. What you added to a shared group stays — the expenses and settlements, the notes and comments on them, and the images you added, whether a receipt, a proof of payment or a trip photo — because it is also the other members' record of who owed whom, and taking it out would silently change somebody else's balance to settle a debt nobody paid. Your name, photo, contact details and payment handles are removed from those groups, where you become an unnamed former member; notifications and activity already written to other people can still carry the name you had at the time. And if you write an answer into the box asking why you are leaving, that answer is kept exactly as you typed it, with the link back to you removed. Nothing is kept for advertising, and nothing is kept because a law obliges us to.",
    choicesTitle: 'What you can do',
    choicesSummary: 'Export everything, mute anything, or delete your account.',
    choicesBody:
      'Export everything you have entered, at any time, in full fidelity and for free. Turn off any notification. Delete your account and the personal data in it. Export and deletion both live in Settings, and the export is offered again on the way out. Write to us with anything you want changed.',
  },
  connectedApps: {
    title: 'Connected apps',
    row: 'Connected apps',
    rowHint: 'AI assistants that can reach your Waves',
    intro:
      'AI assistants you have allowed to use your Waves. Disconnect one and it loses access straight away.',
    connectedOn: 'Connected {when}',
    disconnect: 'Disconnect',
    viewOnly: 'View only',
    makeViewOnly: 'Make view only',
    allowChanges: 'Allow changes',
    confirmTitle: 'Disconnect {name}?',
    confirmBody: 'It loses access to your Waves straight away. You can connect it again later.',
    disconnected: '{name} disconnected.',
    couldNotDisconnect: 'Could not disconnect. Please try again.',
    emptyTitle: 'No connected apps',
    emptyBody: 'AI assistants you connect to Waves will show up here.',
    emptyLink: 'How to connect an assistant',
    unnamed: 'Unnamed app',
  },
  devices: {
    title: 'Devices',
    row: 'Devices',
    rowHint: 'See where you are signed in',
    intro:
      'The phones signed in to this account. A browser is not registered as a device, so this one is not listed.',
    signedOut: 'Signed out',
    lastActive: 'Last active {when}',
    signOutAll: 'Sign out everywhere else',
    signOutAllHint: 'Signs out every phone, and every other browser. This tab stays signed in.',
    signedOutAll: {
      one: 'Signed out {n} device.',
      other: 'Signed out {n} devices.',
    },
    none: 'No phones are signed in to this account.',
    historyNote: 'Showing the last three months.',
    couldNotSignOut: 'Could not sign the other devices out. Please try again.',
  },
  discovery: {
    discoveryRow: 'How people find you',
    discoveryRowHint: 'Being searched for, and what group-mates can see',
    discoveryTitle: 'How people find you',
    discoveryIntro:
      'Somebody who already has your number or your address can look you up on Waves. Nobody can browse for you, and no search is ever by name.',
    findTitle: 'Find someone',
    discoveryPhone: 'Find me by my phone number',
    discoveryPhoneHint:
      'Only an exact match. Turning this off does not remove you from groups you are already in.',
    discoveryEmail: 'Find me by my email address',
    discoveryEmailHint: 'Only an exact match, and only the address on this account.',
    discoveryFootnote:
      'Somebody who found you by typing your number will see that number — they already had it. None of this ever changes who owes what.',
    visibilityTitle: 'What your groups can see',
    visibilityGroups: 'People in my groups can see my phone and email',
    visibilityNobody: 'Nobody can see them',
    saved: 'Saved',
  },
  promo: {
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
  feedback: {
    row: 'Send feedback',
    rowHint: 'Tell us what is wrong, or what is missing',
    title: 'Send feedback',
    hint: 'Read by a person, not a queue. Say as much or as little as you like — it helps most when it is specific.',
    placeholder: 'What happened, or what you wish it did',
    send: 'Send',
    thanks: 'Thank you — that has been received.',
    thanksBody: 'A person reads every one of these. We cannot always reply, but nothing is lost.',
    another: 'Send another',
    rating: 'How is Waves so far?',
    ratingHint: 'Optional',
    starLabel: { one: '{n} star', other: '{n} stars' },
    starClearHint: 'Choose it again to clear the rating',
    attachNote:
      'Which build of the web app you are on comes along, so we can reproduce what you saw. Nothing else.',
    kindGeneral: 'General',
    kindBug: 'Something is broken',
    kindIdea: 'An idea',
    couldNotSend: 'That could not be sent just now. Try again in a moment.',
  },
  licenses: {
    row: 'Open source licenses',
    title: 'Open source',
    intro:
      'Waves is built on open-source software. Thank you to the people who made and maintain these.',
    note: 'Each is used under its own license, kept unchanged.',
  },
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
    save: 'Record it',
    couldNotRecord: 'Could not record this. Please try again.',
    row: 'Add a person',
    rowHint: 'Someone who does not use Waves',
    halfDone: 'The group was made, but the amount was not recorded. Open it and add the amount.',
    openGroup: 'Open the group',
  },
  mergePeople: {
    entry: 'Merge people',
    title: 'Merge people',
    subtitle:
      'Pick the guests who are the same person. Their balances are combined under one name.',
    empty: 'No guests to merge — only people without a Waves account can be merged.',
    nameLabel: 'Name for the merged person',
    namePlaceholder: 'e.g. Alex',
    hasContact: 'You have their contact details',
    warningTitle: 'This can’t be undone',
    warningBody:
      'Their separate balances are combined into one person for good. There’s no way to split them back apart.',
    cta: 'Merge',
    selected: { one: '{n} person selected', other: '{n} people selected' },
    errorTooFew: 'Pick at least two people to merge.',
    errorNotMergeable: 'You can only merge guests you share a group with.',
    errorNameRequired: 'Give the merged person a name.',
    errorNotSignedIn: 'You’re signed out. Sign in and try the merge again.',
    errorGeneric: 'Could not merge. Please try again.',
    inGroups: { one: 'In {n} group', other: 'In {n} groups' },
  },
  a11y: {
    skipToContent: 'Skip to content',
  },
  location: {
    label: 'Location',
    add: 'Add location',
    adding: 'Getting location…',
    remove: 'Remove',
    blocked: 'Location is blocked in your browser. Allow it to add a place.',
    unavailable: "Couldn't get your location — please try again.",
    openMap: 'Open in maps',
  },
  dash: {
    nav: {
      overview: 'Overview',
      groups: 'Groups',
      activity: 'Activity',
      friends: 'Friends',
      settle: 'Settle',
    },
    searchPlaceholder: 'Search groups, people, expenses',
    signInTitle: 'Waves',
    signInBody: 'Split expenses without the argument at the end.',
    continueWithGoogle: 'Continue with Google',
    continueWithApple: 'Continue with Apple',
    doorWelcome: 'Welcome to Waves',
    doorSub: 'Sign in and pick up where your groups left off.',
    emailLabel: 'Email',
    passwordLabel: 'Password',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    orDivider: 'or',
    emailPlaceholder: 'you@email.com',
    passwordPlaceholder: 'Password',
    passwordSignIn: 'Sign in',
    passwordSignUp: 'Create account',
    toggleToSignUp: 'New here? Create an account',
    toggleToSignIn: 'Already have an account? Sign in',
    sendMagicLink: 'Email me a sign-in code instead',
    sendingLink: 'Sending…',
    linkSentTitle: 'Check your inbox',
    linkSentBody: 'We sent a 6-digit code to {email}. Type it here.',
    codeLabel: 'Sign-in code',
    codeSubmit: 'Sign in',
    codeIncomplete: 'Type all 6 digits.',
    codeWrong: 'That code did not work. Check it, or ask for a new one.',
    codeOtherEmail: 'Use a different email',
    notAnEmail: 'That does not look like an email address.',
    signingIn: 'Signing in…',
    guestInstead: 'Or open an invite link someone shared with you.',
    signOut: 'Sign out',
    guestLabel: 'Guest',
    overviewTitle: 'Overview',
    groupsCount: { one: '{n} group', other: '{n} groups' },
    youreOwed: "You're owed",
    youOwe: 'You owe',
    net: 'Net position',
    activeGroups: 'Active groups',
    youGetBack: 'You get back',
    youNeedToPay: 'You need to pay',
    addExpense: 'Add expense',
    addPickGroup: 'Which group?',
    allSettled: 'All settled',
    moreCurrencies: { one: '+{n} more currency', other: '+{n} more currencies' },
    yourGroups: 'Your groups',
    noGroups: 'No groups yet. Open an invite link, or start one in the app.',
    recentActivity: 'Recent activity',
    noActivity: 'Nothing has happened yet.',
    seeAll: 'See all',
    guestTitle: "You're browsing as a guest",
    guestBody: 'Sign in to keep your groups and add across more than one.',
    guestCta: 'Sign in',
    selectGroupHint: 'Pick a group to see who owes whom.',
    membersCount: { one: '{n} member', other: '{n} members' },
    yourNet: 'Your balance',
    openGroup: 'Open group',
    settledUp: 'Settled up',
    currencyLabel: 'Currency',
    loading: 'Loading…',
  },
  expense: {
    notFound: 'This expense is not here — it may have been removed, or it is not yours to see.',
    youLent: 'you lent',
    youBorrowed: 'you borrowed',
    notInvolved: 'not involved',
    paidBy: 'Paid by',
    splitLabel: 'Split',
    total: 'Total',
    history: 'History',
    createdByName: '{name} added this',
    editedByName: '{name} edited this',
    noChanges: 'No tracked field changed',
    audit: {
      yourShare: 'Your balance',
      amount: 'Amount',
      description: 'Description',
      category: 'Category',
      split: 'Split',
      date: 'Date',
      location: 'Location',
      payers: 'Paid by',
      participants: 'Split between',
      none: 'None',
    },
    versionNo: 'Version {n}',
    edit: 'Edit',
    delete: 'Delete',
    confirmDelete: 'Tap again to delete',
    restore: 'Restore',
    deletedToast: 'Expense deleted',
    undo: 'Undo',
    deletedBadge: 'Deleted',
    workBadge: 'Work',
    disputes: 'Disagreements',
    reasonPlaceholder: "What's wrong with it? (optional)",
    raiseDispute: 'Flag as wrong',
    withdraw: 'Take it back',
    disputedBadge: 'Flagged',
    markNeedsFix: 'Agree it needs fixing',
    markCorrect: 'It is correct',
    resolvedNeedsFix: 'Agreed it needs fixing',
    resolvedCorrect: 'Marked correct',
    withdrawn: 'Withdrawn',
    splitKind: {
      equal: 'Split equally',
      exact: 'Exact amounts',
      percent: 'By percentage',
      shares: 'By shares',
      adjustment: 'With adjustments',
      itemized: 'Itemised',
      units: 'By family',
    },
  },
  activity: {
    title: 'Activity',
    empty: 'Nothing has happened yet.',
    loading: 'Loading…',
  },
  friends: {
    title: 'Friends',
    empty: "You're square with everyone.",
    owesYou: 'owes you',
    youOwe: 'you owe',
    inGroups: { one: 'in {n} group', other: 'across {n} groups' },
    settleUp: 'Settle up',
    loading: 'Loading…',
  },
  settle: {
    title: 'Settle up',
    pickGroup: 'Pick a group',
    allSettled: "Everyone's square here. Nothing to settle.",
    youOweHead: 'You owe',
    owesYouHead: 'Owes you',
    pendingHead: 'Waiting to be confirmed',
    settleUp: 'Settle up',
    howPaid: 'How did you pay?',
    amountLabel: 'Amount',
    left: '{amount} left',
    amountOver: 'More than the {amount} owed',
    payWith: 'Open {rail}',
    noHandle: "{name} hasn't shared how they're paid — settle in cash, or ask them to add it.",
    record: 'Mark as paid',
    recording: 'Recording…',
    cancel: 'Cancel',
    confirm: 'Confirm it reached you',
    confirming: 'Confirming…',
    waitingConfirm: 'Waiting for {name} to confirm',
    dispute: 'It never arrived',
    disputing: 'Marking…',
    disputeConfirm: 'Say this payment never reached you?',
    withdraw: 'Withdraw',
    withdrawing: 'Withdrawing…',
    withdrawConfirm: 'Withdraw this payment?',
    nudge: 'Nudge',
    nudged: 'Nudged',
    received: 'Received',
    receivedAsk: 'Got {amount} from {name}? This records their payment and updates the balances.',
    receivedYes: 'Yes, received',
    nudgeNoContact: 'Add {name}’s email or phone to nudge them.',
    nudgeInvite: 'Invite {name}',
    noRateYet: 'No rate yet',
    noRateHint: 'Add this bill’s rate in the Waves app, then settle it in {currency}.',
    openBill: 'Open bill',
    loading: 'Loading…',
  },
  groups: {
    title: 'Your groups',
    empty: 'No groups yet',
    emptyBody: 'Start one for a trip, a flat, or the two of you.',
    newGroup: 'New group',
    showArchived: 'Show archived',
    hideArchived: 'Hide archived',
    archivedEmpty: 'Nothing archived.',
    archivedTag: 'Archived',
    memberCount: { one: '{n} person', other: '{n} people' },
  },
  newGroup: {
    title: 'New group',
    intro: 'Everything after this is free and unlimited — add people now or share a link later.',
    nameLabel: 'Name',
    namePlaceholder: 'Goa trip, Flat 3B, our family…',
    emojiLabel: 'Icon',
    currencyLabel: 'Currency',
    typeLabel: 'What is it for',
    typeTrip: 'Trip',
    typeHome: 'Home',
    typeFriends: 'Friends',
    typeEvent: 'Event',
    typeOther: 'Other',
    simplifyLabel: 'Simplify debts',
    simplifyBody: 'Fewest payments that square everybody, rather than one payment per expense.',
    peopleLabel: 'Who is in it',
    peopleBody: 'Add names now; they can claim their place when they open your invite.',
    personPlaceholder: 'Name',
    addPerson: 'Add',
    create: 'Create group',
    creating: 'Creating…',
  },
  families: {
    countsAsChild: 'Counts as a child (½ share)',
    eachFamilyPays: 'Each family pays',
    same: 'Same',
    bySize: 'By size',
    title: 'Families',
    intro: 'Group people who travel and settle together. A bill can then be split per family.',
    adminOnly: 'Only an admin can change families.',
    newFamily: 'New family',
    nameLabel: 'Family name',
    create: 'Create family',
    rename: 'Rename',
    save: 'Save',
    delete: 'Delete family',
    deleteConfirm:
      'Delete this family? Its people stay in the group, and past bills keep how they were split.',
    head: 'Head',
    makeHead: 'Make head',
    removeFromFamily: 'Remove from family',
    addToFamily: 'Add to a family',
    onTheirOwn: 'On their own',
    pickPeople: 'Who is in it?',
    splitPeople: 'People',
    splitFamilies: 'Families',
    lensFamilies: 'By family',
    lensPeople: 'By person',
    byFamilyNote: 'Within each family, adults count as 1 share and children as ½.',
    cancel: 'Cancel',
  },
  members: {
    title: 'People',
    you: 'You',
    admin: 'Admin',
    ghost: 'Not joined',
    ghostBody:
      'A name somebody typed in. Share the invite and they can take this place, with the expenses already against it.',
    addTitle: 'Add somebody',
    namePlaceholder: 'Name',
    emailPlaceholder: 'Email (optional)',
    phonePlaceholder: 'Phone with country code (optional)',
    add: 'Add',
    makeAdmin: 'Make admin',
    removeAdmin: 'Remove admin',
    remove: 'Remove',
    removeConfirm: 'Remove {name}? Their expenses stay in the ledger.',
    removedToast: '{name} removed',
    leave: 'Leave group',
    leaveConfirm: 'Leave this group? What you added stays.',
    inviteInstead: 'Invite with a link',
  },
  invite: {
    title: 'Invite people',
    scanToJoin: 'Scan to join',
    copyLink: 'Copy link',
    copied: 'Copied',
    share: 'Share invite',
    reset: 'Reset link',
    resetConfirm: 'Reset the link? Every copy already shared stops working.',
    alreadyHere: { one: '{n} person already here', other: '{n} people already here' },
    trust: 'Anyone with this link can join {group}, so share it with people you trust.',
    making: 'Making the link…',
  },
  groupSettings: {
    title: 'Group settings',
    nameLabel: 'Name',
    emojiLabel: 'Icon',
    currencyLabel: 'Currency',
    currencyNote:
      'New expenses default to this. Ones already entered keep the currency they were in.',
    currencyLocked: "The currency can't be changed once a group has expenses or payments.",
    simplifyLabel: 'Simplify debts',
    simplifyBody: 'Fewest payments that square everybody.',
    save: 'Save',
    saved: 'Saved',
    archive: 'Archive group',
    archiveBody: 'It leaves your list and stops appearing in totals. Nothing is deleted.',
    unarchive: 'Bring it back',
    delete: 'Delete for everybody',
    deleteBody:
      'Only when everybody is square, and only an admin can. It goes from everyone’s list.',
    deleteConfirm: 'Delete this group for everybody? This cannot be undone.',
    adminOnly: 'Only an admin of this group can change this.',
    changedElsewhere:
      'Somebody else changed this group while this page was open. Their version is above — check it, then save again.',
    danger: 'Careful',
  },
  theme: {
    label: 'Appearance',
    system: 'Device',
    light: 'Light',
    dark: 'Dark',
    lightHint: 'The pale lavender canvas.',
    darkHint: 'Easier on the eyes at night.',
    currently: 'Currently {scheme}',
    systemHint: 'Follows whatever this device is set to.',
    footnote: 'Following your phone lets the app turn dark when your phone does.',
  },
  comments: {
    title: 'Comments',
    emptyTitle: 'No comments yet',
    empty: 'Start the conversation.',
    placeholder: 'Add a comment…',
    post: 'Post comment',
    posting: 'Posting…',
    edit: 'Edit',
    save: 'Save',
    cancel: 'Cancel',
    delete: 'Delete',
    deleteConfirm: 'Delete this comment?',
    edited: 'edited',
    report: 'Report',
    reported: 'Reported',
    resolve: 'Resolve',
    you: 'You',
    remaining: '{count} left',
  },
  imageAudit: {
    receiptAdded: '{name} added the receipt',
    receiptRemoved: '{name} removed the receipt',
    attachmentAdded: '{name} added an attachment',
    attachmentRemoved: '{name} removed an attachment',
    partyOnly: 'Private',
  },
  receipt: {
    title: 'Receipt',
    theBill: 'The bill',
    attachment: 'Attachment',
    partyOnly: 'Only for people on this bill',
    missing: 'This image is no longer here',
    notAvailableHere: 'Not viewable in the browser yet',
    openOriginal: 'Open original',
    openShared: 'Open the shared copy',
    close: 'Close',
  },
  settings: {
    title: 'Settings',
    profile: 'You',
    displayName: 'Name',
    currency: 'Default currency',
    country: 'Country',
    paymentHandle: 'Payment handle',
    paymentHandleBody: 'Shown to people settling up with you, so they can pay without asking.',
    paymentRail: 'Paid via',
    save: 'Save',
    saved: 'Saved',
    notifications: 'What we tell you about',
    notifyInvolvesMe: 'Only things that involve me',
    notifyDigest: 'A daily summary of group activity',
    notifySettlements: 'When somebody pays me, or asks me to confirm',
    notifyNudges: 'Reminders somebody sends me',
    notifyWeekly: 'A weekly email',
    notifyEmail: 'Email me at all',
    language: 'Language',
    languageBody: 'Changing this reloads the page.',
    guestTitle: 'You are a guest',
    guestBody: 'Add an email so this account can be opened on another device.',
    signOut: 'Sign out',
    onlyInApp: 'In the app',
    onlyInAppBody:
      'Scanning receipts, speaking an expense, offline entry and your private Me ledger live in the phone app.',
    sectionAccount: 'Account',
    sectionPreferences: 'Preferences',
    sectionData: 'Data & privacy',
    sectionSecurity: 'Security',
    sectionHelp: 'Help',
    languageFootnote:
      "Your phone's language is the default, and choosing one here only changes Waves. Amounts and dates still follow where you are — reading the app in Hindi in Dubai does not move you to India.",
  },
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
  person: {
    acrossGroups: 'Across the groups you share',
    notFound: 'No such person here',
    notFoundBody: 'They may have left this group, or the link is wrong.',
    you: 'You',
    admin: 'Admin',
    notJoinedYet: 'Not joined yet',
    left: 'Left this group',
    onCount: { one: 'On {n} bill', other: 'On {n} bills' },
    noneHere: '{name} is not on anything here yet.',
    squareWith: 'You are square with each other.',
    findRow: 'Find someone',
    findRowHint: 'By their exact email address or phone number',
    findTitle: 'Find someone',
    findHint: 'Type the exact email address or phone number they use on Waves.',
    findPlaceholder: 'Email or phone',
    findAction: 'Search',
    findNoMatch: 'No match',
    findNoMatchBody: 'Nobody uses that, or they have chosen not to be found by it.',
    findRateLimited: 'That is enough searching for today. Try again tomorrow.',
    alreadyShared: 'Already in a group with you',
    notSharedYet: 'You have not split anything with them yet.',
    startGroup: 'Start a group',
  },
  exportData: {
    title: 'Export',
    body: 'Everything in this group as a file, to keep or to open in a spreadsheet.',
    csv: 'Download CSV',
    json: 'Download JSON',
    working: 'Building the file…',
    row: 'Export data',
    rowHint: 'JSON + CSV, lossless, free',
    accountTitle: 'Export your data',
    everythingFree: 'Everything, always free',
    explain:
      'JSON includes every version of every expense, who paid, who owed, settlements with their per-expense allocations, and the activity trail — enough to rebuild your ledger exactly. CSV is the spreadsheet view, including per-person settlement detail.',
    format: 'Format',
    formatJson: 'JSON (lossless)',
    formatCsv: 'CSV (spreadsheet)',
    formatPdf: 'PDF (printable)',
    whatToExport: 'What to export',
    allMyGroups: 'All my groups',
    preparing: 'Preparing…',
    action: 'Export',
    ready: 'Export ready',
    failed: 'Could not export your data. Please try again.',
  },
  developers: {
    title: 'Developers',
    intro:
      'Build on your own Waves data: a token for a script of your own, or an application other people can connect to their accounts.',
    notConfigured: 'The developer API is not configured for this deployment.',
    notConfiguredBody:
      'Set NEXT_PUBLIC_WAVES_API_URL to the address of the Waves API, then reload this page.',
    copy: 'Copy',
    copied: 'Copied',
    copyFailed: 'Copy it by hand — the browser would not let the page do it for you.',
    permissions: 'Permissions',
    signInAgain: 'Your Waves session has expired. Sign in again, then open this link once more.',
    tokens: {
      title: 'Personal access tokens',
      body: 'A token acts as you, limited to the permissions you tick. Treat one like a password and keep it out of anything you publish.',
      empty: 'You have not made a token yet.',
      name: 'What is it for?',
      namePlaceholder: 'My backup script',
      expiryDays: 'Expires after (days)',
      expiryBody: 'Leave this empty for a token that never expires.',
      create: 'Create token',
      creating: 'Creating…',
      revoke: 'Revoke',
      revoking: 'Revoking…',
      revokedTag: 'Revoked',
      expiredTag: 'Expired',
      expires: 'Expires {date}',
      neverExpires: 'No expiry',
      lastUsed: 'Last used {date}',
      neverUsed: 'Never used',
      createdTitle: 'Your new token',
      onlyOnce:
        'Copy it now. This is the only time it will ever be shown — Waves keeps a fingerprint of it and cannot show it to you again.',
      prefix: 'Starts {prefix}',
    },
    apps: {
      title: 'Applications',
      body: 'An application asks other people for permission and then acts for them. Everyone who connects it sees the name and website you give here.',
      empty: 'You have not registered an application.',
      name: 'Name',
      namePlaceholder: 'Trip Splitter',
      description: 'What it does',
      website: 'Website',
      redirects: 'Redirect addresses',
      redirectsBody:
        'One per line. Waves will only ever send somebody back to an address listed here.',
      kind: 'Where does it run?',
      confidential: 'On a server, where it can keep a secret',
      publicClient: 'On a phone or in a browser, where it cannot',
      register: 'Register application',
      registering: 'Registering…',
      clientId: 'Client id',
      rotate: 'New secret',
      rotating: 'Making one…',
      enable: 'Enable',
      disable: 'Disable',
      disabledTag: 'Disabled',
      delete: 'Delete',
      deleteConfirm: 'Delete for good?',
      deleting: 'Deleting…',
      secretTitle: 'Your new client secret',
      secretOnce:
        'Copy it now. This is the only time it will ever be shown, and making another one signs nobody out — it only stops the old one working.',
      publicNote:
        'A public client has no secret. PKCE is what proves a request really came from it.',
    },
    connections: {
      title: 'Connected apps',
      body: 'Applications you have allowed to act for you. Disconnecting one revokes every token it holds.',
      empty: 'Nothing is connected to your account.',
      connected: 'Connected {date}',
      lastUsed: 'Last used {date}',
      neverUsed: 'Not used yet',
      disconnect: 'Disconnect',
      disconnecting: 'Disconnecting…',
    },
    consent: {
      title: 'Approve access',
      wants: '{app} would like to act for you',
      by: 'Registered by {owner}',
      website: 'Website',
      ableTo: 'It will be able to:',
      approve: 'Approve',
      approving: 'Approving…',
      cancel: 'Cancel',
      refused: 'Waves will not show this request.',
      refusedBody:
        'The application, the address it asked to be sent back to, or the permission it asked for is not what its developer registered. Nothing has been shared, and there is nothing here to approve.',
      badRequest: 'This link is missing something Waves needs, so there is nothing to approve.',
      back: 'Back to developers',
    },
    scope: {
      'identity.read': 'See your name, avatar and default currency.',
      'identity.write': 'Change your profile details.',
      'groups.read': 'See your groups, who is in them and what each person is owed.',
      'groups.write': 'Create groups, rename them, and add or remove people.',
      'expenses.read': 'See the expenses in your groups.',
      'expenses.write': 'Add, edit and delete expenses in your groups.',
      'settlements.read': 'See payments recorded between you and other people.',
      'settlements.write': 'Record and confirm payments on your behalf.',
      'friends.read': 'See who you owe and who owes you, across every group.',
      'categories.read': 'See your expense categories.',
      'categories.write': 'Add, change and hide your expense categories.',
      offline_access: 'Stay connected without asking you again.',
    },
  },
  agents: {
    signedInAs: 'Signed in as {email}',
    willBeAbleTo: 'If you approve, it will be able to:',
    reads: 'Read your groups, expenses, balances and the people you split with',
    writes: 'Add expenses, create groups and record settlements',
    asYou: 'It acts as you. It can reach exactly what you can reach, and nothing else.',
    neverMoves:
      'It cannot move money. Settlements are recorded; paying stays something you do yourself.',
    sharing:
      'What it reads is received by the assistant\u2019s provider and handled under that provider\u2019s own privacy policy. You can disconnect it, or make it view only, under Connected apps in Settings.',
    deny: 'Deny',
    denying: 'Denying…',
    unverified: 'Waves has not verified this application.',
    companyLabel: 'Business access',
    noCompany: 'No business (personal groups only)',
    companyHelp:
      'This assistant will work in one business only. The business owner can switch it off at any time.',
  },
  errors: {
    couldNotLoad: 'Couldn’t load this. Try again in a moment.',
    couldNotSignIn: 'Could not sign in. Please try again.',
    passwordTooShort: 'Use at least 8 characters — a phrase is easier to remember than a puzzle.',
    passwordTooCommon: 'That is one of the first passwords anyone tries.',
    couldNotSave: 'That didn’t save. Try again in a moment.',
    offline: 'You appear to be offline. Check your connection and try again.',
    signedOut: 'You were signed out. Sign in again, then save.',
    signIn: 'Sign in',
    expenseDeleted:
      'This expense was deleted in another tab or by someone else. Your changes were not saved.',
    tooMany: 'Too many tries in a row. Wait a moment, then try again.',
    tryAgain: 'Try again',
  },
  account: {
    title: 'Your account',
    you: 'You',
    nameTitle: 'What should friends call you?',
    nameHint: 'Shown on every bill you share.',
    namePlaceholder: 'Your name',
    nameSave: 'Save',
    nameSkip: 'Skip for now',
    yourAccount: 'Your account',
    yourAccountHint: 'Your name, where you are, and the ways in',
    guestTitle: 'Guest account',
    guestBody:
      'Everything you have entered is already saved and yours. Link a Google or Apple account whenever you want to reach it from another device — it keeps this account rather than starting a new one.',
    detailsTitle: 'Your details',
    displayNameHint: 'Everyone you share a group with sees this.',
    countryNotSet: 'Not set',
    currencyFromCountry: 'Set from your country',
    addressTitle: 'Address',
    addressHint: 'Never posted to. Kept for your own records.',
    addressPlaceholder: 'Street, city, postal code',
    signInMethodsTitle: 'Ways to sign in',
    signInMethodsBody: 'Link an account and you can sign in with it next time, on any device.',
    signInFootnote:
      'Waves never asks for this to let you in, and never shares it with anyone in your groups. People see the name you choose, nothing else.',
    emailAddress: 'Email address',
    alreadyAdded: 'Already added: {value}',
    notAddedYet: 'Not added yet',
    link: 'Link',
    linkProvider: 'Link {provider}',
    linked: 'Linked',
    payingTitle: 'Paying',
    howPeoplePayYou: 'How people pay you',
    settlesWith: 'Settles with {rails}',
    handleWrong: 'That does not look like {hint}.',
    railLinkNote: 'People settling with you get a one-tap payment. Waves never handles the money.',
    railManualNote:
      'People settling with you see this to pay you from their own bank app. Waves never handles the money.',
    nothingToAdd: 'Nothing to add — people will record what they paid you by hand.',
  },
  notifications: {
    title: 'Notifications',
    rowHint: 'What Waves may interrupt you about',
    neverSpam:
      'Waves never emails you about routine expense activity. Only the six things you would actually want in your inbox, each unsubscribable on its own.',
    pushSection: 'Push',
    pushOnWeb:
      'These four decide what the phone app sends you. A browser is not a registered device, so nothing here will ever ring on this one.',
    involvesMe: 'Only what involves me',
    involvesMeBody:
      'Push when you owe, are owed, or are mentioned — not for every expense in every group.',
    settlementRequests: 'Settlement confirmations',
    settlementRequestsBody: 'When someone says they paid you, so your balance stays right.',
    nudges: 'Reminders',
    nudgesBody:
      'A friendly nudge about money owed. Limited to one per person per day, in the database.',
    digest: 'Daily group summary',
    digestBody: 'Everything else, batched into one notification a day instead of a stream.',
    emailSection: 'By email',
    emailAll: 'Email me at all',
    emailAllBody:
      'Settlements, reminders and the weekly summary. Security alerts about a new sign-in arrive whatever this says.',
    weeklyEmail: 'Weekly email digest',
    weeklyEmailBody: 'Your net balance and pending confirmations, once a week. Off by default.',
    footnote:
      'Email delivery is still to come. Everything here is also in your inbox, which is the record of what Waves has told you whether or not a notification arrived.',
  },
  billing: {
    row: 'Plan',
    rowHint: 'Free plan — everything included, nothing to buy',
    title: 'Plan',
    nothingToBuy: 'Nothing to buy yet',
    nothingToBuyBody:
      'This is the door, not the shop. When there is something worth paying for it will be here, with the price on it and no surprises.',
    whatWouldCost: 'What would ever cost money',
    moreScans: 'More scanned bills',
    moreScansBody:
      'Photograph a receipt and have the lines read off it. Every scan costs real money to run, which is the honest reason it is the thing with a limit.',
    biggerTransfers: 'Bigger exports and imports',
    biggerTransfersBody:
      'Your data is yours and leaves in full for free. Larger jobs and scheduled backups are the convenience.',
    whatNeverWill: 'What never will',
    whatNeverWillBody:
      'The ledger. Groups, expenses, splits, balances, settling up, and getting all of it back out again — {free}. A ledger you can only half read is not a ledger.',
    freeForever: 'Unlimited and free, forever',
  },
};

/** Substitute `{name}` placeholders. */
export function fill(template: string, values: Record<string, string | number>): string {
  return Object.entries(values).reduce(
    (text, [key, value]) => text.replaceAll(`{${key}}`, String(value)),
    template,
  );
}
