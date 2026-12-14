/**
 * The calm assistant-style screens behind the `calm_screens` tester flag: Today, Ask Waves
 * and Group expenses. Words the old screens already have (Mark paid, Settle up, Add expense)
 * are reused from their own tables, not repeated here.
 */

import type { PluralForms } from './index';
import type { EverythingKey } from '@/lib/calmNav';

export interface CalmScreensStrings {
  /** The Settings row for testers, and its hint. */
  settingsRow: string;
  settingsHint: string;
  /** {name}: first name. */
  greetMorning: string;
  greetAfternoon: string;
  greetEvening: string;
  greetMorningPlain: string;
  greetAfternoonPlain: string;
  greetEveningPlain: string;
  leftToday: string;
  statusOnTrack: string;
  statusHeading: string;
  statusOver: string;
  /** {n}: days left in this month. */
  daysLeft: PluralForms;
  needsYou: string;
  /** {name}, {amount}. */
  owesYou: string;
  /** Under the "owes you" line: opens the group where Remind lives. */
  owesOpen: string;
  voiceTitle: string;
  voiceExample: string;
  scanLabel: string;
  askFab: string;
  askLead: string;
  askBold: string;
  askSubtitle: string;
  askSubtitleSpace: string;
  askHello: string;
  /** {name}: the greeting bubble in the Ask sheet, by time of day. */
  askHelloMorning: string;
  askHelloAfternoon: string;
  askHelloEvening: string;
  /** Used to fill the sheet's three suggestions when the chat offers fewer. */
  askFallbackChips: readonly string[];
  /** {space}: Personal or the group's name. */
  askPlaceholder: string;
  openChat: string;
  closeSheet: string;
  chatSubtitle: string;
  yourBalance: string;
  /** {amount}. */
  spentLine: string;
  /** Add expense: the line that unfolds the rest of the rows, and folds them again. */
  moreOptions: string;
  fewerOptions: string;
  sayItInstead: string;
  /** Loans screen. */
  loansTitle: string;
  leftToRepay: string;
  /** {n}. */
  loansCount: PluralForms;
  /** {amount}. */
  paymentsMonth: string;
  /** {n}. */
  termMonths: PluralForms;
  extraTitle: string;
  extraBody: string;
  seePlan: string;
  hidePlan: string;
  /** Today, full page. {date}: the month's last day. */
  todayMonthBy: string;
  /** {amount}. */
  todayMonthLeft: string;
  todayMonthOver: string;
  todayMonthSpent: string;
  todayMonthBills: string;
  todayMonthIncome: string;
  todayComingUp: string;
  todaySeeAll: string;
  todaySpaces: string;
  todayOwedToYou: string;
  todayGroupsCount: PluralForms;
  todayFamilySub: string;
  todayLoansCount: PluralForms;
  todayLoansSub: string;
  todayGoals: string;
  /** {saved}, {target}. */
  todayGoalOf: string;
  todayToday: string;
  todayAllActivity: string;
  /** Family home. {month}, {amount}. */
  familyTitle: string;
  familyYou: string;
  familySpentIn: string;
  familyUnderPlan: string;
  familyOverPlan: string;
  /** Group overview: the payments that square you up. {n}. */
  groupPlanTitle: PluralForms;
  groupPlanPays: string;
  groupPlanYouPay: string;
  groupPlanRecord: string;
  addSplitEqually: string;
  addChangeSplit: string;
  addTapToChange: string;
  addReceipt: string;
  /** The dock, the Spaces picker and Everything (calm navigation). */
  dockSpaces: string;
  dockToday: string;
  dockAdd: string;
  dockMenu: string;
  dockVoice: string;
  dockClose: string;
  /** {space}. */
  spacesKicker: string;
  spacesTitle: string;
  spacesSub: string;
  spacesJustYou: string;
  /** {amount}. */
  spacesLeftToday: string;
  spacesPeople: PluralForms;
  spacesGroupsEmpty: string;
  spacesLoansOpen: PluralForms;
  spacesBusiness: string;
  /** {space}. */
  spacesAsk: string;
  everythingTitle: string;
  everythingSearch: string;
  everythingNone: string;
  everyMoney: string;
  everyPeople: string;
  everyWork: string;
  everyWaves: string;
  every: Record<EverythingKey, string>;
  remindersThisWeek: PluralForms;
  familyTopCategory: string;
  familyEntries: string;
  groupSplitWays: PluralForms;
  groupFewest: string;
  groupBillsToSplit: PluralForms;
  groupLatest: string;
  groupYouAreOwed: string;
  groupYouOwe: string;
  groupAllSettled: string;
  groupTitle: string;
  groupPeople: PluralForms;
  groupTotalSpent: string;
  owesNudge: string;
  owesNudged: string;
}

export const calmScreensEn: CalmScreensStrings = {
  settingsRow: 'Try the new screens',
  settingsHint: 'Calm Today, Ask Waves and Group expenses. Switch back any time.',
  greetMorning: 'Morning, {name}.',
  greetAfternoon: 'Afternoon, {name}.',
  greetEvening: 'Evening, {name}.',
  greetMorningPlain: 'Good morning.',
  greetAfternoonPlain: 'Good afternoon.',
  greetEveningPlain: 'Good evening.',
  leftToday: 'left to spend today',
  statusOnTrack: 'On track',
  statusHeading: 'Heading over',
  statusOver: 'Over this month',
  daysLeft: { one: '{n} day left this month', other: '{n} days left this month' },
  needsYou: 'Needs you',
  owesYou: '{name} owes you {amount}',
  owesOpen: 'Open',
  voiceTitle: 'Say it, scan it or type it',
  voiceExample: '“Paid 35 for lunch with Ravi”',
  scanLabel: 'Scan a bill',
  askFab: 'Ask Waves',
  askLead: 'Ask',
  askBold: 'anything.',
  askSubtitle: 'It knows your spending, bills, groups and loans. Personal only.',
  askSubtitleSpace: 'It knows this space only.',
  askHello: 'What do you want to know?',
  askHelloMorning: 'Morning {name}. What do you want to know?',
  askHelloAfternoon: 'Afternoon {name}. What do you want to know?',
  askHelloEvening: 'Evening {name}. What do you want to know?',
  askFallbackChips: [
    'What bills are due this week?',
    'Am I on budget this month?',
    'Who owes me money?',
  ],
  askPlaceholder: 'Ask about {space}…',
  openChat: 'Open full chat',
  closeSheet: 'Close',
  chatSubtitle: 'Answers from your phone and your space only',
  yourBalance: 'Your balance',
  spentLine: '{amount} spent',
  moreOptions: 'More options: note, currency, repeat',
  fewerOptions: 'Fewer options',
  sayItInstead: 'Say it instead',
  loansTitle: 'Your loans.',
  leftToRepay: 'Left to repay',
  loansCount: { one: '{n} loan', other: '{n} loans' },
  paymentsMonth: '{amount} payments a month',
  termMonths: { one: '{n} month', other: '{n} months' },
  extraTitle: 'Pay extra on a loan?',
  extraBody: 'See when you would be debt-free and how much interest you would save.',
  seePlan: 'See the plan',
  hidePlan: 'Hide the plan',
  todayMonthBy: 'By {date} you should have',
  todayMonthLeft: '{amount} left',
  todayMonthOver: '{amount} over',
  todayMonthSpent: '{amount} spent',
  todayMonthBills: '{amount} bills left',
  todayMonthIncome: 'of {amount} income',
  todayComingUp: 'Coming up',
  todaySeeAll: 'See all',
  todaySpaces: 'Your spaces',
  todayOwedToYou: 'owed to you',
  todayGroupsCount: { one: '{n} group', other: '{n} groups' },
  todayFamilySub: 'Shared space',
  todayLoansCount: { one: '{n} loan', other: '{n} loans' },
  todayLoansSub: 'Repayments and what is left',
  todayGoals: 'Goals',
  todayGoalOf: '{saved} of {target}',
  todayToday: 'Today',
  todayAllActivity: 'All activity',
  familyTitle: 'Family, sorted.',
  familyYou: 'you',
  familySpentIn: 'Spent in {month}',
  familyUnderPlan: '{amount} under plan',
  familyOverPlan: '{amount} over plan',
  groupPlanTitle: {
    one: '{n} payment and you are square',
    other: '{n} payments and you are square',
  },
  groupPlanPays: 'pays you',
  groupPlanYouPay: 'you pay',
  groupPlanRecord: 'Record',
  addSplitEqually: 'Split equally',
  addChangeSplit: 'Change split',
  addTapToChange: 'tap to change',
  addReceipt: 'Receipt',
  dockSpaces: 'Spaces',
  dockToday: 'Today',
  dockAdd: 'Add',
  dockMenu: 'Everything',
  dockVoice: 'Say it',
  dockClose: 'Close',
  spacesKicker: 'You are in {space}',
  spacesTitle: 'Where to?',
  spacesSub: 'Each space keeps its own money, people and Ask chat. Nothing mixes.',
  spacesJustYou: 'Just you',
  spacesLeftToday: '{amount} left today',
  spacesPeople: { one: '{n} person', other: '{n} people' },
  spacesGroupsEmpty: 'Split bills with friends',
  spacesLoansOpen: { one: '{n} open loan', other: '{n} open loans' },
  spacesBusiness: 'Business',
  spacesAsk: 'Ask Waves about {space}',
  everythingTitle: 'Everything.',
  everythingSearch: 'Find anything: loans, claims, budgets',
  everythingNone: 'Nothing matches that.',
  everyMoney: 'Money',
  everyPeople: 'People',
  everyWork: 'Work',
  everyWaves: 'Waves',
  every: {
    spending: 'Spending',
    transactions: 'Transactions',
    budgets: 'Budgets',
    recurring: 'Recurring',
    goals: 'Goals & forecast',
    loans: 'Loans',
    bills: 'Bills',
    calendar: 'Calendar',
    bigBills: 'Big bills',
    recap: 'Recap',
    accounts: 'Accounts',
    importStatement: 'Import statement',
    categories: 'Categories',
    rentals: 'Rentals',
    vehicles: 'Vehicles',
    kids: 'Kids',
    investments: 'Investments',
    groups: 'Groups',
    friends: 'Friends',
    family: 'Family',
    reminders: 'Reminders',
    dates: 'Dates',
    review: 'Review',
    settleUp: 'Settle up',
    newGroup: 'New group',
    business: 'Business',
    claims: 'Claims',
    wages: 'Wages & advances',
    ask: 'Ask Waves',
    voice: 'Say it',
    scan: 'Scan a bill',
    privacy: 'Privacy & backup',
    credits: 'Credits',
    settings: 'Settings',
  },
  remindersThisWeek: { one: '{n} this week', other: '{n} this week' },
  familyTopCategory: 'Biggest category',
  familyEntries: 'Entries this month',
  groupSplitWays: { one: 'split {n} way', other: 'split {n} ways' },
  groupFewest: 'fewest',
  groupBillsToSplit: { one: '{n} bill to split', other: '{n} bills to split' },
  groupLatest: 'Latest',
  groupYouAreOwed: 'You are owed',
  groupYouOwe: 'You owe',
  groupAllSettled: 'All settled',
  groupTitle: 'Split it. Settle it.',
  groupPeople: { one: '{n} person', other: '{n} people' },
  groupTotalSpent: 'Total {amount}',
  owesNudge: 'Nudge',
  owesNudged: 'Nudged',
};

export const calmScreensTa: CalmScreensStrings = {
  ...calmScreensEn,
  settingsRow: 'புதிய திரைகளை முயற்சிக்கவும்',
  settingsHint: 'அமைதியான இன்று, Ask Waves, குழு செலவுகள். எப்போது வேண்டுமானாலும் திரும்பலாம்.',
  greetMorning: 'காலை வணக்கம், {name}.',
  greetAfternoon: 'மதிய வணக்கம், {name}.',
  greetEvening: 'மாலை வணக்கம், {name}.',
  greetMorningPlain: 'காலை வணக்கம்.',
  greetAfternoonPlain: 'மதிய வணக்கம்.',
  greetEveningPlain: 'மாலை வணக்கம்.',
  leftToday: 'இன்று செலவழிக்க மீதம்',
  statusOnTrack: 'சரியான பாதையில்',
  statusHeading: 'மீறும் நிலையில்',
  statusOver: 'இந்த மாதம் மீறியது',
  daysLeft: { one: 'இந்த மாதம் {n} நாள் மீதம்', other: 'இந்த மாதம் {n} நாட்கள் மீதம்' },
  needsYou: 'உங்கள் கவனம் தேவை',
  owesYou: '{name} உங்களுக்கு {amount} தர வேண்டும்',
  owesOpen: 'திற',
  voiceTitle: 'சொல்லுங்கள், ஸ்கேன் செய்யுங்கள் அல்லது தட்டச்சு செய்யுங்கள்',
  voiceExample: '“ரவியுடன் மதிய உணவுக்கு 35 கொடுத்தேன்”',
  scanLabel: 'பில்லை ஸ்கேன் செய்',
  askLead: 'எதையும்',
  askBold: 'கேளுங்கள்.',
  askSubtitle: 'உங்கள் செலவுகள், பில்கள், குழுக்கள், கடன்கள் தெரியும். தனிப்பட்டது மட்டும்.',
  askSubtitleSpace: 'இந்த இடத்தைப் பற்றி மட்டும் தெரியும்.',
  askHello: 'என்ன தெரிந்துகொள்ள வேண்டும்?',
  askPlaceholder: '{space} பற்றி கேளுங்கள்…',
  openChat: 'முழு உரையாடலைத் திற',
  closeSheet: 'மூடு',
  chatSubtitle: 'உங்கள் ஃபோன் மற்றும் உங்கள் இடத்தின் பதில்கள் மட்டும்',
  yourBalance: 'உங்கள் இருப்பு',
  spentLine: '{amount} செலவு',
  moreOptions: 'மேலும் விருப்பங்கள்: குறிப்பு, நாணயம், திரும்பத் திரும்ப',
  fewerOptions: 'குறைவான விருப்பங்கள்',
  sayItInstead: 'சொல்லிச் சேருங்கள்',
  loansTitle: 'உங்கள் கடன்கள்.',
  leftToRepay: 'திருப்பிச் செலுத்த மீதம்',
  loansCount: { one: '{n} கடன்', other: '{n} கடன்கள்' },
  paymentsMonth: 'மாதம் {amount} தவணை',
  termMonths: { one: '{n} மாதம்', other: '{n} மாதங்கள்' },
  extraTitle: 'கடனுக்கு கூடுதலாக செலுத்தலாமா?',
  extraBody: 'எப்போது கடன் இல்லாமல் ஆவீர்கள், எவ்வளவு வட்டி மிச்சமாகும் என்று பாருங்கள்.',
  seePlan: 'திட்டத்தைப் பார்',
  hidePlan: 'திட்டத்தை மறை',
  todayMonthBy: '{date} க்குள் உங்களிடம் இருக்க வேண்டியது',
  todayMonthLeft: '{amount} மீதம்',
  todayMonthOver: '{amount} அதிகம்',
  todayMonthSpent: '{amount} செலவு',
  todayMonthBills: '{amount} பில்கள் மீதம்',
  todayMonthIncome: '{amount} வருமானத்தில்',
  todayComingUp: 'வரவிருப்பவை',
  todaySeeAll: 'அனைத்தும்',
  todaySpaces: 'உங்கள் இடங்கள்',
  todayOwedToYou: 'உங்களுக்கு வர வேண்டியது',
  todayGroupsCount: { one: '{n} குழு', other: '{n} குழுக்கள்' },
  todayFamilySub: 'பகிரப்பட்ட இடம்',
  todayLoansCount: { one: '{n} கடன்', other: '{n} கடன்கள்' },
  todayLoansSub: 'தவணைகளும் மீதமுள்ளதும்',
  todayGoals: 'இலக்குகள்',
  todayGoalOf: '{target} இல் {saved}',
  todayToday: 'இன்று',
  todayAllActivity: 'எல்லா செயல்பாடும்',
  familyTitle: 'குடும்பம், சீராக.',
  familyYou: 'நீங்கள்',
  familySpentIn: '{month} மாத செலவு',
  familyUnderPlan: 'திட்டத்தை விட {amount} குறைவு',
  familyOverPlan: 'திட்டத்தை விட {amount} அதிகம்',
  groupPlanTitle: { one: '{n} பணம் செலுத்தினால் கணக்கு சமம்', other: '{n} பணம் செலுத்தினால் கணக்கு சமம்' },
  groupPlanPays: 'உங்களுக்கு தருவார்',
  groupPlanYouPay: 'நீங்கள் தர வேண்டும்',
  groupPlanRecord: 'பதிவு செய்',
  addSplitEqually: 'சமமாக பிரி',
  addChangeSplit: 'பிரிவை மாற்று',
  addTapToChange: 'மாற்ற தட்டவும்',
  addReceipt: 'ரசீது',
  dockSpaces: 'இடங்கள்',
  dockToday: 'இன்று',
  dockAdd: 'சேர்',
  dockMenu: 'எல்லாம்',
  dockVoice: 'சொல்லுங்கள்',
  dockClose: 'மூடு',
  spacesKicker: 'நீங்கள் இருப்பது {space}',
  spacesTitle: 'எங்கே?',
  spacesSub: 'ஒவ்வொரு இடத்திற்கும் தனி பணம், நபர்கள், Ask அரட்டை. எதுவும் கலக்காது.',
  spacesJustYou: 'நீங்கள் மட்டும்',
  spacesLeftToday: 'இன்று {amount} மீதம்',
  spacesPeople: { one: '{n} நபர்', other: '{n} நபர்கள்' },
  spacesGroupsEmpty: 'நண்பர்களுடன் பில் பிரிக்கவும்',
  spacesLoansOpen: { one: '{n} கடன் நிலுவை', other: '{n} கடன்கள் நிலுவை' },
  spacesBusiness: 'வணிகம்',
  spacesAsk: '{space} பற்றி Waves-இடம் கேளுங்கள்',
  everythingTitle: 'எல்லாம்.',
  everythingSearch: 'எதையும் தேடுங்கள்: கடன், கிளெய்ம், பட்ஜெட்',
  everythingNone: 'பொருந்துவது எதுவும் இல்லை.',
  everyMoney: 'பணம்',
  everyPeople: 'நபர்கள்',
  everyWork: 'வேலை',
  everyWaves: 'Waves',
  owesNudge: 'நினைவூட்டு',
  owesNudged: 'நினைவூட்டப்பட்டது',
  askHelloMorning: 'காலை வணக்கம் {name}. என்ன தெரிந்துகொள்ள வேண்டும்?',
  askHelloAfternoon: 'மதிய வணக்கம் {name}. என்ன தெரிந்துகொள்ள வேண்டும்?',
  askHelloEvening: 'மாலை வணக்கம் {name}. என்ன தெரிந்துகொள்ள வேண்டும்?',
  askFallbackChips: [
    'இந்த வாரம் என்ன பில்கள் உள்ளன?',
    'இந்த மாதம் பட்ஜெட்டில் இருக்கிறேனா?',
    'யார் எனக்கு பணம் தர வேண்டும்?',
  ],
  remindersThisWeek: { one: 'இந்த வாரம் {n}', other: 'இந்த வாரம் {n}' },
  familyTopCategory: 'மிகப் பெரிய வகை',
  groupSplitWays: { one: '{n} பேருக்குப் பிரிப்பு', other: '{n} பேருக்குப் பிரிப்பு' },
  groupFewest: 'குறைந்தபட்சம்',
  groupLatest: 'சமீபத்தியவை',
  groupYouAreOwed: 'உங்களுக்கு வர வேண்டியது',
  groupYouOwe: 'நீங்கள் தர வேண்டியது',
  groupAllSettled: 'எல்லாம் தீர்ந்தது',
  groupTitle: 'பிரியுங்கள். தீருங்கள்.',
  groupPeople: { one: '{n} நபர்', other: '{n} நபர்கள்' },
  groupTotalSpent: 'மொத்தம் {amount}',
  groupBillsToSplit: { one: '{n} பில் பிரிக்க', other: '{n} பில்கள் பிரிக்க' },
  familyEntries: 'இந்த மாத பதிவுகள்',
};

export const calmScreensHi: CalmScreensStrings = {
  ...calmScreensEn,
  settingsRow: 'नई स्क्रीन आज़माएँ',
  settingsHint: 'शांत आज, Ask Waves और ग्रुप खर्च। कभी भी पुरानी स्क्रीन पर लौटें।',
  greetMorning: 'सुप्रभात, {name}।',
  greetAfternoon: 'नमस्कार, {name}।',
  greetEvening: 'शुभ संध्या, {name}।',
  greetMorningPlain: 'सुप्रभात।',
  greetAfternoonPlain: 'नमस्कार।',
  greetEveningPlain: 'शुभ संध्या।',
  leftToday: 'आज खर्च करने को बचा',
  statusOnTrack: 'सही राह पर',
  statusHeading: 'सीमा पार होने वाली है',
  statusOver: 'इस महीने सीमा पार',
  daysLeft: { one: 'इस महीने {n} दिन बाकी', other: 'इस महीने {n} दिन बाकी' },
  needsYou: 'आपकी ज़रूरत है',
  owesYou: '{name} पर आपके {amount} बाकी हैं',
  owesOpen: 'खोलें',
  voiceTitle: 'बोलें, स्कैन करें या लिखें',
  voiceExample: '“रवि के साथ लंच के 35 दिए”',
  scanLabel: 'बिल स्कैन करें',
  askLead: 'कुछ भी',
  askBold: 'पूछिए।',
  askSubtitle: 'यह आपके खर्च, बिल, ग्रुप और उधार जानता है। सिर्फ़ पर्सनल।',
  askSubtitleSpace: 'यह सिर्फ़ इसी स्पेस को जानता है।',
  askHello: 'आप क्या जानना चाहते हैं?',
  askPlaceholder: '{space} के बारे में पूछें…',
  openChat: 'पूरी चैट खोलें',
  closeSheet: 'बंद करें',
  chatSubtitle: 'जवाब सिर्फ़ आपके फ़ोन और आपके स्पेस से',
  yourBalance: 'आपका बैलेंस',
  spentLine: '{amount} खर्च',
  moreOptions: 'और विकल्प: नोट, मुद्रा, दोहराव',
  fewerOptions: 'कम विकल्प',
  sayItInstead: 'बोलकर जोड़ें',
  loansTitle: 'आपके लोन।',
  leftToRepay: 'चुकाने को बाकी',
  loansCount: { one: '{n} लोन', other: '{n} लोन' },
  paymentsMonth: 'हर महीने {amount} की किस्तें',
  termMonths: { one: '{n} महीना', other: '{n} महीने' },
  extraTitle: 'लोन पर ज़्यादा चुकाएँ?',
  extraBody: 'देखें कब कर्ज़ मुक्त होंगे और कितना ब्याज बचेगा।',
  seePlan: 'योजना देखें',
  hidePlan: 'योजना छिपाएँ',
  todayMonthBy: '{date} तक आपके पास होना चाहिए',
  todayMonthLeft: '{amount} बचे',
  todayMonthOver: '{amount} ज़्यादा',
  todayMonthSpent: '{amount} खर्च',
  todayMonthBills: '{amount} बिल बाकी',
  todayMonthIncome: '{amount} आमदनी में से',
  todayComingUp: 'आगे आने वाले',
  todaySeeAll: 'सब देखें',
  todaySpaces: 'आपकी जगहें',
  todayOwedToYou: 'आपको मिलने हैं',
  todayGroupsCount: { one: '{n} ग्रुप', other: '{n} ग्रुप' },
  todayFamilySub: 'साझा जगह',
  todayLoansCount: { one: '{n} लोन', other: '{n} लोन' },
  todayLoansSub: 'किस्तें और जो बाकी है',
  todayGoals: 'लक्ष्य',
  todayGoalOf: '{target} में से {saved}',
  todayToday: 'आज',
  todayAllActivity: 'सारी गतिविधि',
  familyTitle: 'परिवार, सब ठीक।',
  familyYou: 'आप',
  familySpentIn: '{month} का खर्च',
  familyUnderPlan: 'योजना से {amount} कम',
  familyOverPlan: 'योजना से {amount} ज़्यादा',
  groupPlanTitle: { one: '{n} भुगतान और हिसाब बराबर', other: '{n} भुगतान और हिसाब बराबर' },
  groupPlanPays: 'आपको देंगे',
  groupPlanYouPay: 'आप देंगे',
  groupPlanRecord: 'दर्ज करें',
  addSplitEqually: 'बराबर बाँटें',
  addChangeSplit: 'बँटवारा बदलें',
  addTapToChange: 'बदलने के लिए छुएँ',
  addReceipt: 'रसीद',
  dockSpaces: 'जगहें',
  dockToday: 'आज',
  dockAdd: 'जोड़ें',
  dockMenu: 'सब कुछ',
  dockVoice: 'बोलें',
  dockClose: 'बंद करें',
  spacesKicker: 'आप {space} में हैं',
  spacesTitle: 'कहाँ जाना है?',
  spacesSub: 'हर जगह का अपना पैसा, लोग और Ask चैट है। कुछ मिलता नहीं।',
  spacesJustYou: 'सिर्फ़ आप',
  spacesLeftToday: 'आज {amount} बचे',
  spacesPeople: { one: '{n} व्यक्ति', other: '{n} लोग' },
  spacesGroupsEmpty: 'दोस्तों के साथ बिल बाँटें',
  spacesLoansOpen: { one: '{n} लोन चालू', other: '{n} लोन चालू' },
  spacesBusiness: 'बिज़नेस',
  spacesAsk: '{space} के बारे में Waves से पूछें',
  everythingTitle: 'सब कुछ.',
  everythingSearch: 'कुछ भी खोजें: लोन, क्लेम, बजट',
  everythingNone: 'कुछ नहीं मिला।',
  everyMoney: 'पैसा',
  everyPeople: 'लोग',
  everyWork: 'काम',
  everyWaves: 'Waves',
  owesNudge: 'याद दिलाएँ',
  owesNudged: 'याद दिलाया',
  askHelloMorning: 'सुप्रभात {name}. आप क्या जानना चाहते हैं?',
  askHelloAfternoon: 'नमस्ते {name}. आप क्या जानना चाहते हैं?',
  askHelloEvening: 'शुभ संध्या {name}. आप क्या जानना चाहते हैं?',
  askFallbackChips: ['इस हफ़्ते कौन से बिल हैं?', 'क्या मैं इस महीने बजट में हूँ?', 'मुझे किससे पैसे लेने हैं?'],
  remindersThisWeek: { one: 'इस हफ़्ते {n}', other: 'इस हफ़्ते {n}' },
  familyTopCategory: 'सबसे बड़ी श्रेणी',
  groupSplitWays: { one: '{n} में बँटा', other: '{n} में बँटा' },
  groupFewest: 'कम से कम',
  groupLatest: 'ताज़ा',
  groupYouAreOwed: 'आपको मिलना है',
  groupYouOwe: 'आपको देना है',
  groupAllSettled: 'सब चुकता',
  groupTitle: 'बाँटो। चुकाओ।',
  groupPeople: { one: '{n} व्यक्ति', other: '{n} लोग' },
  groupTotalSpent: 'कुल {amount}',
  groupBillsToSplit: { one: '{n} बिल बाँटना है', other: '{n} बिल बाँटने हैं' },
  familyEntries: 'इस महीने की प्रविष्टियाँ',
};

export const calmScreensAr: CalmScreensStrings = {
  ...calmScreensEn,
  settingsRow: 'جرّب الشاشات الجديدة',
  settingsHint: 'اليوم الهادئ وAsk Waves ومصاريف المجموعة. ارجع متى شئت.',
  greetMorning: 'صباح الخير يا {name}.',
  greetAfternoon: 'مساء الخير يا {name}.',
  greetEvening: 'مساء الخير يا {name}.',
  greetMorningPlain: 'صباح الخير.',
  greetAfternoonPlain: 'مساء الخير.',
  greetEveningPlain: 'مساء الخير.',
  leftToday: 'المتبقي للصرف اليوم',
  statusOnTrack: 'على المسار',
  statusHeading: 'يقترب من التجاوز',
  statusOver: 'تجاوزت هذا الشهر',
  daysLeft: {
    one: 'بقي {n} يوم هذا الشهر',
    two: 'بقي يومان هذا الشهر',
    few: 'بقيت {n} أيام هذا الشهر',
    many: 'بقي {n} يوماً هذا الشهر',
    other: 'بقي {n} يوم هذا الشهر',
  },
  needsYou: 'يحتاج انتباهك',
  owesYou: '{name} مدين لك بـ {amount}',
  owesOpen: 'فتح',
  voiceTitle: 'قلها أو امسحها أو اكتبها',
  voiceExample: '“دفعت 35 ثمن غداء مع رافي”',
  scanLabel: 'امسح فاتورة',
  askLead: 'اسأل',
  askBold: 'أي شيء.',
  askSubtitle: 'يعرف مصاريفك وفواتيرك ومجموعاتك وديونك. الشخصي فقط.',
  askSubtitleSpace: 'يعرف هذه المساحة فقط.',
  askHello: 'ماذا تريد أن تعرف؟',
  askPlaceholder: 'اسأل عن {space}…',
  openChat: 'افتح المحادثة الكاملة',
  closeSheet: 'إغلاق',
  chatSubtitle: 'إجابات من هاتفك ومساحتك فقط',
  yourBalance: 'رصيدك',
  spentLine: 'أُنفق {amount}',
  moreOptions: 'خيارات أكثر: ملاحظة، عملة، تكرار',
  fewerOptions: 'خيارات أقل',
  sayItInstead: 'قلها بدلاً من ذلك',
  loansTitle: 'قروضك.',
  leftToRepay: 'المتبقي للسداد',
  loansCount: { one: '{n} قرض', other: '{n} قروض' },
  paymentsMonth: 'أقساط {amount} شهريًا',
  termMonths: { one: '{n} شهر', other: '{n} أشهر' },
  extraTitle: 'تدفع أكثر على قرض؟',
  extraBody: 'اعرف متى تتحرر من الدين وكم من الفائدة توفّر.',
  seePlan: 'اعرض الخطة',
  hidePlan: 'أخفِ الخطة',
  todayMonthBy: 'بحلول {date} يجب أن يكون لديك',
  todayMonthLeft: 'يتبقى {amount}',
  todayMonthOver: 'تجاوز {amount}',
  todayMonthSpent: 'أُنفق {amount}',
  todayMonthBills: 'فواتير متبقية {amount}',
  todayMonthIncome: 'من دخل {amount}',
  todayComingUp: 'القادم',
  todaySeeAll: 'عرض الكل',
  todaySpaces: 'مساحاتك',
  todayOwedToYou: 'مستحق لك',
  todayGroupsCount: { one: '{n} مجموعة', other: '{n} مجموعات' },
  todayFamilySub: 'مساحة مشتركة',
  todayLoansCount: { one: '{n} قرض', other: '{n} قروض' },
  todayLoansSub: 'الأقساط والمتبقي',
  todayGoals: 'الأهداف',
  todayGoalOf: '{saved} من {target}',
  todayToday: 'اليوم',
  todayAllActivity: 'كل النشاط',
  familyTitle: 'العائلة، مرتبة.',
  familyYou: 'أنت',
  familySpentIn: 'المصروف في {month}',
  familyUnderPlan: '{amount} أقل من الخطة',
  familyOverPlan: '{amount} أكثر من الخطة',
  groupPlanTitle: { one: 'دفعة واحدة وتتساوى الحسابات', other: '{n} دفعات وتتساوى الحسابات' },
  groupPlanPays: 'يدفع لك',
  groupPlanYouPay: 'تدفع',
  groupPlanRecord: 'تسجيل',
  addSplitEqually: 'تقسيم بالتساوي',
  addChangeSplit: 'تغيير التقسيم',
  addTapToChange: 'اضغط للتغيير',
  addReceipt: 'الإيصال',
  dockSpaces: 'المساحات',
  dockToday: 'اليوم',
  dockAdd: 'إضافة',
  dockMenu: 'كل شيء',
  dockVoice: 'قلها',
  dockClose: 'إغلاق',
  spacesKicker: 'أنت في {space}',
  spacesTitle: 'إلى أين؟',
  spacesSub: 'لكل مساحة أموالها وأشخاصها ودردشة Ask الخاصة بها. لا شيء يختلط.',
  spacesJustYou: 'أنت فقط',
  spacesLeftToday: 'متبقٍ اليوم {amount}',
  spacesPeople: { one: '{n} شخص', other: '{n} أشخاص' },
  spacesGroupsEmpty: 'قسّم الفواتير مع الأصدقاء',
  spacesLoansOpen: { one: '{n} قرض مفتوح', other: '{n} قروض مفتوحة' },
  spacesBusiness: 'الأعمال',
  spacesAsk: 'اسأل Waves عن {space}',
  everythingTitle: 'كل شيء.',
  everythingSearch: 'ابحث عن أي شيء: القروض، المطالبات، الميزانيات',
  everythingNone: 'لا شيء يطابق ذلك.',
  everyMoney: 'المال',
  everyPeople: 'الناس',
  everyWork: 'العمل',
  everyWaves: 'Waves',
  owesNudge: 'ذكّره',
  owesNudged: 'تم التذكير',
  askHelloMorning: 'صباح الخير {name}. ماذا تريد أن تعرف؟',
  askHelloAfternoon: 'مساء الخير {name}. ماذا تريد أن تعرف؟',
  askHelloEvening: 'مساء الخير {name}. ماذا تريد أن تعرف؟',
  askFallbackChips: [
    'ما الفواتير المستحقة هذا الأسبوع؟',
    'هل أنا ضمن الميزانية هذا الشهر؟',
    'من يدين لي بالمال؟',
  ],
  remindersThisWeek: { one: '{n} هذا الأسبوع', other: '{n} هذا الأسبوع' },
  familyTopCategory: 'أكبر فئة',
  groupSplitWays: { one: 'مقسّم على {n}', other: 'مقسّم على {n}' },
  groupFewest: 'الأقل',
  groupLatest: 'الأحدث',
  groupYouAreOwed: 'لك',
  groupYouOwe: 'عليك',
  groupAllSettled: 'تمت التسوية',
  groupTitle: 'قسّمها. سوِّها.',
  groupPeople: { one: '{n} شخص', other: '{n} أشخاص' },
  groupTotalSpent: 'الإجمالي {amount}',
  groupBillsToSplit: { one: 'فاتورة {n} للتقسيم', other: '{n} فواتير للتقسيم' },
  familyEntries: 'إدخالات هذا الشهر',
};
