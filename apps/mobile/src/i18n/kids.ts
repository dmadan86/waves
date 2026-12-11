/**
 * Copy for Kids: each child's fees and costs, their terms, save-up plans and the report.
 * Item names are the parent's own words; the presets below are only quick names.
 */
import type { ChildItemCategory, ChildItemPreset, SaveCadence, TermEvery } from '@waves/core';

import type { PluralForms } from './index';

export interface KidsStrings {
  kids: string;
  addChild: string;
  addShort: string;
  trackTitle: string;
  trackSub: string;
  /** {n} */
  childrenCount: PluralForms;
  accountsCardSub: string;
  /** {n} {date} */
  kidsNext: PluralForms;
  nameLabel: string;
  namePlaceholder: string;
  birthDate: string;
  birthYear: string;
  schoolLabel: string;
  gradeLabel: string;
  yearStartLabel: string;
  notSet: string;
  saveChild: string;
  /** {name} {n} */
  dueIn: string;
  /** {name} */
  dueToday: string;
  /** {name} {n} */
  overdueBy: string;
  upcomingTitle: string;
  nothingDue: string;
  itemsTitle: string;
  addItem: string;
  noItems: string;
  saveUpTitle: string;
  noPlans: string;
  reportTitle: string;
  detailsTitle: string;
  documents: string;
  notes: string;
  customDetails: string;
  addDetail: string;
  detailName: string;
  detailValue: string;
  deleteBody: string;
  presets: Record<ChildItemPreset, string>;
  itemName: string;
  itemNamePlaceholder: string;
  quickNames: string;
  /** Beside Quick names: a chip fills the name, which stays editable. */
  quickNamesHint: string;
  /** Above the category tiles on a new fee or cost. */
  categoryTitle: string;
  categories: Record<ChildItemCategory, string>;
  termsTitle: string;
  addTerm: string;
  termName: string;
  termNamePlaceholder: string;
  dueDate: string;
  amount: string;
  noAmount: string;
  /** {date} */
  paidOn: string;
  markPaid: string;
  markUnpaid: string;
  markUnpaidBody: string;
  payTitle: string;
  paidDate: string;
  /** {paid} {total} */
  termsPaid: string;
  /** {date} */
  nextDue: string;
  allPaid: string;
  noTerms: string;
  remindDays: string;
  /** {n} */
  remindDaysValue: string;
  generateTitle: string;
  generateOpen: string;
  every: Record<TermEvery, string>;
  howMany: string;
  /** {n}: shown when an item cannot take any more terms. */
  termsFull: string;
  /** {n}: how many more terms the item can take, when fewer than the choices offered. */
  termsRoom: string;
  /** {n}: shown when a child cannot take any more fees or costs. */
  itemsFull: string;
  /** {n}: shown when a save-up plan cannot log any more money set aside. */
  setAsideFull: string;
  firstDue: string;
  generate: string;
  /** {n} */
  termAuto: Record<TermEvery, string>;
  deleteItemBody: string;
  deleteTerm: string;
  saveItem: string;
  newItem: string;
  planTitle: string;
  addPlan: string;
  planFor: string;
  wholeItem: string;
  target: string;
  startFrom: string;
  /** {n} */
  startShortcut: string;
  cadence: Record<SaveCadence, string>;
  nudge: string;
  /** {amount} */
  perPeriod: Record<SaveCadence, string>;
  /** {saved} {target} */
  savedOf: string;
  logSetAside: string;
  setAsideTitle: string;
  planDone: string;
  /** {date} */
  startsOn: string;
  /** {date} */
  neededBy: string;
  removePlan: string;
  removePlanBody: string;
  thisYear: string;
  schoolYear: string;
  byItem: string;
  next12: string;
  /** {paid} {due} */
  paidVsDue: string;
  /** {n} */
  unknownAmounts: PluralForms;
  /** {saved} {needed} */
  savedVsNeeded: string;
  otherLabel: string;
  allKidsReport: string;
  noSpend: string;
  recentPayments: string;
  reminderTitle: string;
  /** {child} {item} {n} */
  reminderBody: string;
  saveReminderTitle: string;
  /** {child} {item}. Never an amount: it shows on the lock screen. */
  saveReminderBody: string;
  docBirth: string;
  docReportCard: string;
  docFeeReceipt: string;
  docId: string;
}

export const kidsEn: KidsStrings = {
  kids: 'Kids',
  addChild: 'Add child',
  addShort: 'Add',
  trackTitle: 'Every child’s fees in one place',
  trackSub:
    'School fees, tuition, transport and anything else, split into terms, with a reminder before each one and a plan to save up for the big ones.',
  childrenCount: { one: '{n} child', other: '{n} children' },
  accountsCardSub: 'School fees, terms and saving up',
  kidsNext: { one: '{n} child · next due {date}', other: '{n} children · next due {date}' },
  nameLabel: 'Name',
  namePlaceholder: 'e.g. Aarav',
  birthDate: 'Date of birth',
  birthYear: 'Year of birth',
  schoolLabel: 'School or class',
  gradeLabel: 'Grade',
  yearStartLabel: 'School year starts in',
  notSet: 'Not set',
  saveChild: 'Save child',
  dueIn: '{name} due in {n} days',
  dueToday: '{name} due today',
  overdueBy: '{name} overdue by {n} days',
  upcomingTitle: 'Upcoming dues',
  nothingDue: 'Nothing due right now.',
  itemsTitle: 'Fees and costs',
  addItem: 'Add a fee or cost',
  noItems: 'Add school fees, tuition, transport or anything else this child needs.',
  saveUpTitle: 'Saving up',
  noPlans: 'For a big fee, open it and choose Plan ahead.',
  reportTitle: 'Report',
  detailsTitle: 'Details',
  documents: 'Documents',
  notes: 'Notes',
  customDetails: 'Detail',
  addDetail: 'Add a detail',
  detailName: 'Name',
  detailValue: 'Value',
  deleteBody:
    'This removes the child, their fees and plans. Entries already paid stay in Transactions.',
  presets: {
    school_fee: 'School fee',
    tuition: 'Tuition',
    transport: 'Transport',
    books: 'Books',
    uniform: 'Uniform',
    activity: 'Activity',
    exam: 'Exam fee',
  },
  itemName: 'What is it?',
  itemNamePlaceholder: 'e.g. School fee, Swimming',
  quickNames: 'Quick names',
  quickNamesHint: 'Tap to use or edit',
  categoryTitle: 'Or choose a category',
  categories: {
    education: 'Education',
    travel: 'Transport',
    shopping: 'Shopping',
    food: 'Food',
    health: 'Health',
    entertainment: 'Activity',
    home: 'Home',
    other: 'Other',
  },
  termsTitle: 'Terms and instalments',
  addTerm: 'Add a term',
  termName: 'Name',
  termNamePlaceholder: 'e.g. Term 1',
  dueDate: 'Due date',
  amount: 'Amount',
  noAmount: 'Amount not set',
  paidOn: 'Paid {date}',
  markPaid: 'Mark paid',
  markUnpaid: 'Mark unpaid',
  markUnpaidBody: 'The entry it recorded is removed from Transactions.',
  payTitle: 'Mark paid',
  paidDate: 'Paid on',
  termsPaid: '{paid} of {total} paid',
  nextDue: 'Next due {date}',
  allPaid: 'All paid',
  noTerms: 'No dates yet',
  remindDays: 'Remind me before each due date',
  remindDaysValue: '{n} days',
  generateTitle: 'Same amount every…',
  generateOpen: 'Same amount every month, quarter or year',
  every: { month: 'Month', quarter: 'Quarter', year: 'Year' },
  howMany: 'How many times',
  termsFull:
    'This has the most terms one cost can hold ({n}). Delete an unpaid one to add another.',
  termsRoom: 'Room for {n} more terms here.',
  itemsFull: 'That is the most fees and costs one child can hold ({n}). Delete one to add another.',
  setAsideFull:
    'This plan holds the most entries it can ({n}). Remove the plan and add a new one to keep logging.',
  firstDue: 'First due date',
  generate: 'Add these terms',
  termAuto: { month: 'Month {n}', quarter: 'Q{n}', year: 'Year {n}' },
  deleteItemBody: 'This removes it, its terms and its plan. Entries already paid stay.',
  deleteTerm: 'Delete term',
  saveItem: 'Save',
  newItem: 'New fee or cost',
  planTitle: 'Plan ahead',
  addPlan: 'Plan ahead',
  planFor: 'Saving for',
  wholeItem: 'All of it',
  target: 'Target',
  startFrom: 'Start saving from',
  startShortcut: '{n} months before',
  cadence: { monthly: 'Every month', weekly: 'Every week' },
  nudge: 'Remind me to set money aside',
  perPeriod: { monthly: '{amount} a month', weekly: '{amount} a week' },
  savedOf: '{saved} of {target} set aside',
  logSetAside: 'I set money aside',
  setAsideTitle: 'Set aside',
  planDone: 'Saved in full',
  startsOn: 'Starts {date}',
  neededBy: 'Needed by {date}',
  removePlan: 'Remove plan',
  removePlanBody: 'The plan and what you logged as set aside are removed.',
  thisYear: 'This year',
  schoolYear: 'This school year',
  byItem: 'By what it was for',
  next12: 'Next 12 months',
  paidVsDue: '{paid} paid of {due} due',
  unknownAmounts: { one: '{n} with no amount yet', other: '{n} with no amount yet' },
  savedVsNeeded: '{saved} set aside of {needed} needed',
  otherLabel: 'Other',
  allKidsReport: 'All kids',
  noSpend: 'Nothing spent yet.',
  recentPayments: 'Recent payments',
  reminderTitle: 'Fee due',
  reminderBody: '{child}: {item} is due in {n} days',
  saveReminderTitle: 'Save up',
  saveReminderBody: '{child}: time to set money aside for {item}',
  docBirth: 'Birth certificate',
  docReportCard: 'Report card',
  docFeeReceipt: 'Fee receipt',
  docId: 'ID card',
};

export const kidsTa: KidsStrings = {
  kids: 'குழந்தைகள்',
  addChild: 'குழந்தையைச் சேர்',
  addShort: 'சேர்',
  trackTitle: 'ஒவ்வொரு குழந்தையின் கட்டணமும் ஒரே இடத்தில்',
  trackSub:
    'பள்ளிக் கட்டணம், டியூஷன், போக்குவரத்து என எதுவானாலும், தவணைகளாகப் பிரித்து, ஒவ்வொன்றுக்கும் முன் நினைவூட்டலுடன், பெரிய கட்டணங்களுக்குச் சேமிக்கும் திட்டத்துடன்.',
  childrenCount: { one: '{n} குழந்தை', other: '{n} குழந்தைகள்' },
  accountsCardSub: 'பள்ளிக் கட்டணம், தவணைகள், சேமிப்பு',
  kidsNext: {
    one: '{n} குழந்தை · அடுத்த கட்டணம் {date}',
    other: '{n} குழந்தைகள் · அடுத்த கட்டணம் {date}',
  },
  nameLabel: 'பெயர்',
  namePlaceholder: 'எ.கா. ஆரவ்',
  birthDate: 'பிறந்த தேதி',
  birthYear: 'பிறந்த ஆண்டு',
  schoolLabel: 'பள்ளி அல்லது வகுப்பு',
  gradeLabel: 'வகுப்பு',
  yearStartLabel: 'பள்ளி ஆண்டு தொடங்கும் மாதம்',
  notSet: 'அமைக்கவில்லை',
  saveChild: 'சேமி',
  dueIn: '{name} {n} நாட்களில்',
  dueToday: '{name} இன்று',
  overdueBy: '{name} {n} நாட்கள் தாமதம்',
  upcomingTitle: 'வரவிருக்கும் கட்டணங்கள்',
  nothingDue: 'இப்போது எதுவும் செலுத்த வேண்டியதில்லை.',
  itemsTitle: 'கட்டணங்களும் செலவுகளும்',
  addItem: 'கட்டணம் அல்லது செலவைச் சேர்',
  noItems: 'பள்ளிக் கட்டணம், டியூஷன், போக்குவரத்து அல்லது இந்தக் குழந்தைக்குத் தேவையான எதையும் சேர்க்கவும்.',
  saveUpTitle: 'சேமிப்பு',
  noPlans: 'பெரிய கட்டணத்துக்கு, அதைத் திறந்து முன்கூட்டியே திட்டமிடு என்பதைத் தேர்வு செய்யவும்.',
  reportTitle: 'அறிக்கை',
  detailsTitle: 'விவரங்கள்',
  documents: 'ஆவணங்கள்',
  notes: 'குறிப்புகள்',
  customDetails: 'விவரம்',
  addDetail: 'விவரம் சேர்',
  detailName: 'பெயர்',
  detailValue: 'மதிப்பு',
  deleteBody:
    'இது குழந்தையையும் அவர்களின் கட்டணங்களையும் திட்டங்களையும் நீக்கும். ஏற்கனவே செலுத்தியவை பரிவர்த்தனைகளில் இருக்கும்.',
  presets: {
    school_fee: 'பள்ளிக் கட்டணம்',
    tuition: 'டியூஷன்',
    transport: 'போக்குவரத்து',
    books: 'புத்தகங்கள்',
    uniform: 'சீருடை',
    activity: 'செயல்பாடு',
    exam: 'தேர்வுக் கட்டணம்',
  },
  itemName: 'இது என்ன?',
  itemNamePlaceholder: 'எ.கா. பள்ளிக் கட்டணம், நீச்சல்',
  quickNames: 'விரைவுப் பெயர்கள்',
  quickNamesHint: 'பயன்படுத்த அல்லது திருத்த தட்டவும்',
  categoryTitle: 'அல்லது ஒரு வகையைத் தேர்வுசெய்யவும்',
  categories: {
    education: 'Education',
    travel: 'Transport',
    shopping: 'Shopping',
    food: 'Food',
    health: 'Health',
    entertainment: 'Activity',
    home: 'Home',
    other: 'Other',
  },
  termsTitle: 'தவணைகள்',
  addTerm: 'தவணை சேர்',
  termName: 'பெயர்',
  termNamePlaceholder: 'எ.கா. தவணை 1',
  dueDate: 'செலுத்த வேண்டிய தேதி',
  amount: 'தொகை',
  noAmount: 'தொகை அமைக்கவில்லை',
  paidOn: '{date} அன்று செலுத்தப்பட்டது',
  markPaid: 'செலுத்தியதாகக் குறி',
  markUnpaid: 'செலுத்தவில்லை எனக் குறி',
  markUnpaidBody: 'அது பதிவு செய்த பதிவு பரிவர்த்தனைகளிலிருந்து நீக்கப்படும்.',
  payTitle: 'செலுத்தியதாகக் குறி',
  paidDate: 'செலுத்திய தேதி',
  termsPaid: '{total} இல் {paid} செலுத்தப்பட்டது',
  nextDue: 'அடுத்து {date}',
  allPaid: 'அனைத்தும் செலுத்தப்பட்டது',
  noTerms: 'இன்னும் தேதிகள் இல்லை',
  remindDays: 'ஒவ்வொரு தேதிக்கும் முன் நினைவூட்டு',
  remindDaysValue: '{n} நாட்கள்',
  generateTitle: 'ஒவ்வொரு முறையும் அதே தொகை…',
  generateOpen: 'ஒவ்வொரு மாதம், காலாண்டு அல்லது ஆண்டும் அதே தொகை',
  every: { month: 'மாதம்', quarter: 'காலாண்டு', year: 'ஆண்டு' },
  howMany: 'எத்தனை முறை',
  termsFull:
    'ஒரு செலவில் இருக்கக்கூடிய அதிகபட்சத் தவணைகள் இதில் உள்ளன ({n}). இன்னொன்றைச் சேர்க்க, செலுத்தாத ஒன்றை நீக்கவும்.',
  termsRoom: 'இன்னும் {n} தவணைகள் இங்கே சேர்க்கலாம்.',
  itemsFull: 'ஒரு குழந்தைக்கு இவ்வளவு கட்டணங்களும் செலவுகளும் மட்டுமே ({n}). இன்னொன்றைச் சேர்க்க ஒன்றை நீக்கவும்.',
  setAsideFull:
    'இந்தத் திட்டத்தில் அதிகபட்சப் பதிவுகள் உள்ளன ({n}). தொடர்ந்து பதிய, திட்டத்தை நீக்கிப் புதியதைச் சேர்க்கவும்.',
  firstDue: 'முதல் தேதி',
  generate: 'இந்தத் தவணைகளைச் சேர்',
  termAuto: { month: 'மாதம் {n}', quarter: 'காலாண்டு {n}', year: 'ஆண்டு {n}' },
  deleteItemBody: 'இது, அதன் தவணைகள், திட்டம் நீக்கப்படும். செலுத்தியவை இருக்கும்.',
  deleteTerm: 'தவணையை நீக்கு',
  saveItem: 'சேமி',
  newItem: 'புதிய கட்டணம் அல்லது செலவு',
  planTitle: 'முன்கூட்டியே திட்டமிடு',
  addPlan: 'முன்கூட்டியே திட்டமிடு',
  planFor: 'எதற்காகச் சேமிப்பு',
  wholeItem: 'முழுவதும்',
  target: 'இலக்கு',
  startFrom: 'சேமிக்கத் தொடங்கும் நாள்',
  startShortcut: '{n} மாதங்கள் முன்',
  cadence: { monthly: 'ஒவ்வொரு மாதமும்', weekly: 'ஒவ்வொரு வாரமும்' },
  nudge: 'பணம் ஒதுக்க நினைவூட்டு',
  perPeriod: { monthly: 'மாதம் {amount}', weekly: 'வாரம் {amount}' },
  savedOf: '{target} இல் {saved} ஒதுக்கப்பட்டது',
  logSetAside: 'பணம் ஒதுக்கினேன்',
  setAsideTitle: 'ஒதுக்கியது',
  planDone: 'முழுவதும் சேமிக்கப்பட்டது',
  startsOn: '{date} தொடங்கும்',
  neededBy: '{date} க்குள் தேவை',
  removePlan: 'திட்டத்தை நீக்கு',
  removePlanBody: 'திட்டமும் ஒதுக்கியதாகப் பதிந்தவையும் நீக்கப்படும்.',
  thisYear: 'இந்த ஆண்டு',
  schoolYear: 'இந்தப் பள்ளி ஆண்டு',
  byItem: 'எதற்காக',
  next12: 'அடுத்த 12 மாதங்கள்',
  paidVsDue: '{due} இல் {paid} செலுத்தப்பட்டது',
  unknownAmounts: { one: '{n} க்கு இன்னும் தொகை இல்லை', other: '{n} க்கு இன்னும் தொகை இல்லை' },
  savedVsNeeded: '{needed} தேவையில் {saved} ஒதுக்கப்பட்டது',
  otherLabel: 'மற்றவை',
  allKidsReport: 'எல்லா குழந்தைகளும்',
  noSpend: 'இன்னும் எந்தச் செலவும் இல்லை.',
  recentPayments: 'சமீபத்திய கட்டணங்கள்',
  reminderTitle: 'கட்டணம் வருகிறது',
  reminderBody: '{child}: {item} {n} நாட்களில்',
  saveReminderTitle: 'சேமிப்பு',
  saveReminderBody: '{child}: {item} க்காகப் பணம் ஒதுக்கவும்',
  docBirth: 'பிறப்புச் சான்றிதழ்',
  docReportCard: 'மதிப்பெண் அட்டை',
  docFeeReceipt: 'கட்டண ரசீது',
  docId: 'அடையாள அட்டை',
};

export const kidsHi: KidsStrings = {
  kids: 'बच्चे',
  addChild: 'बच्चा जोड़ें',
  addShort: 'जोड़ें',
  trackTitle: 'हर बच्चे की फ़ीस एक जगह',
  trackSub:
    'स्कूल फ़ीस, ट्यूशन, ट्रांसपोर्ट या कुछ भी, किस्तों में बँटा हुआ, हर किस्त से पहले याद दिलाने और बड़ी फ़ीस के लिए बचत की योजना के साथ।',
  childrenCount: { one: '{n} बच्चा', other: '{n} बच्चे' },
  accountsCardSub: 'स्कूल फ़ीस, किस्तें और बचत',
  kidsNext: { one: '{n} बच्चा · अगली फ़ीस {date}', other: '{n} बच्चे · अगली फ़ीस {date}' },
  nameLabel: 'नाम',
  namePlaceholder: 'जैसे आरव',
  birthDate: 'जन्म तिथि',
  birthYear: 'जन्म वर्ष',
  schoolLabel: 'स्कूल या क्लास',
  gradeLabel: 'कक्षा',
  yearStartLabel: 'स्कूल का साल शुरू होता है',
  notSet: 'सेट नहीं',
  saveChild: 'सेव करें',
  dueIn: '{name} {n} दिन में',
  dueToday: '{name} आज',
  overdueBy: '{name} {n} दिन से बाकी',
  upcomingTitle: 'आने वाली फ़ीस',
  nothingDue: 'अभी कुछ बाकी नहीं।',
  itemsTitle: 'फ़ीस और खर्च',
  addItem: 'फ़ीस या खर्च जोड़ें',
  noItems: 'स्कूल फ़ीस, ट्यूशन, ट्रांसपोर्ट या इस बच्चे की कोई भी ज़रूरत जोड़ें।',
  saveUpTitle: 'बचत',
  noPlans: 'बड़ी फ़ीस के लिए उसे खोलें और पहले से योजना चुनें।',
  reportTitle: 'रिपोर्ट',
  detailsTitle: 'जानकारी',
  documents: 'दस्तावेज़',
  notes: 'नोट्स',
  customDetails: 'जानकारी',
  addDetail: 'जानकारी जोड़ें',
  detailName: 'नाम',
  detailValue: 'मान',
  deleteBody: 'इससे बच्चा, उसकी फ़ीस और योजनाएँ हट जाएँगी। जो पहले चुकाया गया वह लेन-देन में रहेगा।',
  presets: {
    school_fee: 'स्कूल फ़ीस',
    tuition: 'ट्यूशन',
    transport: 'ट्रांसपोर्ट',
    books: 'किताबें',
    uniform: 'यूनिफ़ॉर्म',
    activity: 'एक्टिविटी',
    exam: 'परीक्षा फ़ीस',
  },
  itemName: 'यह क्या है?',
  itemNamePlaceholder: 'जैसे स्कूल फ़ीस, तैराकी',
  quickNames: 'झटपट नाम',
  quickNamesHint: 'इस्तेमाल करने या बदलने के लिए टैप करें',
  categoryTitle: 'या कोई श्रेणी चुनें',
  categories: {
    education: 'Education',
    travel: 'Transport',
    shopping: 'Shopping',
    food: 'Food',
    health: 'Health',
    entertainment: 'Activity',
    home: 'Home',
    other: 'Other',
  },
  termsTitle: 'टर्म और किस्तें',
  addTerm: 'टर्म जोड़ें',
  termName: 'नाम',
  termNamePlaceholder: 'जैसे टर्म 1',
  dueDate: 'देय तिथि',
  amount: 'राशि',
  noAmount: 'राशि सेट नहीं',
  paidOn: '{date} को चुकाया',
  markPaid: 'चुकाया मार्क करें',
  markUnpaid: 'बाकी मार्क करें',
  markUnpaidBody: 'इसकी दर्ज की गई एंट्री लेन-देन से हट जाएगी।',
  payTitle: 'चुकाया मार्क करें',
  paidDate: 'चुकाने की तिथि',
  termsPaid: '{total} में से {paid} चुकाए',
  nextDue: 'अगली {date}',
  allPaid: 'सब चुकाया',
  noTerms: 'अभी कोई तारीख नहीं',
  remindDays: 'हर देय तिथि से पहले याद दिलाएँ',
  remindDaysValue: '{n} दिन',
  generateTitle: 'हर बार वही राशि…',
  generateOpen: 'हर महीने, तिमाही या साल वही राशि',
  every: { month: 'महीना', quarter: 'तिमाही', year: 'साल' },
  howMany: 'कितनी बार',
  termsFull:
    'एक खर्च में जितनी किस्तें हो सकती हैं, उतनी इसमें हैं ({n})। नई जोड़ने के लिए कोई बिना चुकाई किस्त हटाएँ।',
  termsRoom: 'यहाँ {n} और किस्तें जोड़ी जा सकती हैं।',
  itemsFull: 'एक बच्चे के लिए इतनी ही फ़ीस और खर्च रखे जा सकते हैं ({n})। नया जोड़ने के लिए कोई एक हटाएँ।',
  setAsideFull: 'इस योजना में जितनी एंट्री हो सकती हैं, उतनी हैं ({n})। आगे लिखने के लिए योजना हटाकर नई बनाएँ।',
  firstDue: 'पहली देय तिथि',
  generate: 'ये टर्म जोड़ें',
  termAuto: { month: 'महीना {n}', quarter: 'तिमाही {n}', year: 'साल {n}' },
  deleteItemBody: 'यह, इसके टर्म और योजना हट जाएँगे। चुकाई गई एंट्री रहेंगी।',
  deleteTerm: 'टर्म हटाएँ',
  saveItem: 'सेव करें',
  newItem: 'नई फ़ीस या खर्च',
  planTitle: 'पहले से योजना',
  addPlan: 'पहले से योजना',
  planFor: 'किसके लिए बचत',
  wholeItem: 'पूरा',
  target: 'लक्ष्य',
  startFrom: 'बचत शुरू करें',
  startShortcut: '{n} महीने पहले',
  cadence: { monthly: 'हर महीने', weekly: 'हर हफ़्ते' },
  nudge: 'पैसे अलग रखने की याद दिलाएँ',
  perPeriod: { monthly: '{amount} हर महीने', weekly: '{amount} हर हफ़्ते' },
  savedOf: '{target} में से {saved} अलग रखे',
  logSetAside: 'मैंने पैसे अलग रखे',
  setAsideTitle: 'अलग रखे',
  planDone: 'पूरी बचत हो गई',
  startsOn: '{date} से शुरू',
  neededBy: '{date} तक चाहिए',
  removePlan: 'योजना हटाएँ',
  removePlanBody: 'योजना और अलग रखे पैसों का रिकॉर्ड हट जाएगा।',
  thisYear: 'इस साल',
  schoolYear: 'इस स्कूल साल',
  byItem: 'किस पर खर्च',
  next12: 'अगले 12 महीने',
  paidVsDue: '{due} में से {paid} चुकाए',
  unknownAmounts: { one: '{n} की राशि अभी नहीं', other: '{n} की राशि अभी नहीं' },
  savedVsNeeded: '{needed} ज़रूरत में से {saved} अलग रखे',
  otherLabel: 'अन्य',
  allKidsReport: 'सभी बच्चे',
  noSpend: 'अभी कोई खर्च नहीं।',
  recentPayments: 'हाल के भुगतान',
  reminderTitle: 'फ़ीस आने वाली है',
  reminderBody: '{child}: {item} {n} दिन में',
  saveReminderTitle: 'बचत',
  saveReminderBody: '{child}: {item} के लिए पैसे अलग रखें',
  docBirth: 'जन्म प्रमाणपत्र',
  docReportCard: 'रिपोर्ट कार्ड',
  docFeeReceipt: 'फ़ीस रसीद',
  docId: 'पहचान पत्र',
};

export const kidsAr: KidsStrings = {
  kids: 'الأطفال',
  addChild: 'أضف طفلًا',
  addShort: 'أضف',
  trackTitle: 'رسوم كل طفل في مكان واحد',
  trackSub:
    'الرسوم المدرسية والدروس الخصوصية والمواصلات وأي شيء آخر، مقسّمة إلى أقساط، مع تذكير قبل كل قسط وخطة ادخار للرسوم الكبيرة.',
  childrenCount: { one: 'طفل واحد', other: '{n} أطفال' },
  accountsCardSub: 'الرسوم المدرسية والأقساط والادخار',
  kidsNext: { one: 'طفل واحد · القسط القادم {date}', other: '{n} أطفال · القسط القادم {date}' },
  nameLabel: 'الاسم',
  namePlaceholder: 'مثلًا: آرف',
  birthDate: 'تاريخ الميلاد',
  birthYear: 'سنة الميلاد',
  schoolLabel: 'المدرسة أو الصف',
  gradeLabel: 'الصف',
  yearStartLabel: 'يبدأ العام الدراسي في',
  notSet: 'غير محدد',
  saveChild: 'احفظ',
  dueIn: '{name} بعد {n} يوم',
  dueToday: '{name} اليوم',
  overdueBy: '{name} متأخر {n} يوم',
  upcomingTitle: 'المستحقات القادمة',
  nothingDue: 'لا شيء مستحق الآن.',
  itemsTitle: 'الرسوم والتكاليف',
  addItem: 'أضف رسمًا أو تكلفة',
  noItems: 'أضف الرسوم المدرسية أو الدروس أو المواصلات أو أي شيء يحتاجه هذا الطفل.',
  saveUpTitle: 'الادخار',
  noPlans: 'لرسم كبير، افتحه واختر خطط مسبقًا.',
  reportTitle: 'التقرير',
  detailsTitle: 'التفاصيل',
  documents: 'المستندات',
  notes: 'ملاحظات',
  customDetails: 'تفصيل',
  addDetail: 'أضف تفصيلًا',
  detailName: 'الاسم',
  detailValue: 'القيمة',
  deleteBody: 'سيُحذف الطفل ورسومه وخططه. تبقى المدفوعات السابقة في المعاملات.',
  presets: {
    school_fee: 'الرسوم المدرسية',
    tuition: 'دروس خصوصية',
    transport: 'المواصلات',
    books: 'الكتب',
    uniform: 'الزي المدرسي',
    activity: 'نشاط',
    exam: 'رسوم الامتحان',
  },
  itemName: 'ما هو؟',
  itemNamePlaceholder: 'مثلًا: الرسوم المدرسية، السباحة',
  quickNames: 'أسماء سريعة',
  quickNamesHint: 'اضغط للاستخدام أو التعديل',
  categoryTitle: 'أو اختر فئة',
  categories: {
    education: 'Education',
    travel: 'Transport',
    shopping: 'Shopping',
    food: 'Food',
    health: 'Health',
    entertainment: 'Activity',
    home: 'Home',
    other: 'Other',
  },
  termsTitle: 'الفصول والأقساط',
  addTerm: 'أضف قسطًا',
  termName: 'الاسم',
  termNamePlaceholder: 'مثلًا: الفصل 1',
  dueDate: 'تاريخ الاستحقاق',
  amount: 'المبلغ',
  noAmount: 'المبلغ غير محدد',
  paidOn: 'دُفع في {date}',
  markPaid: 'علّمه مدفوعًا',
  markUnpaid: 'علّمه غير مدفوع',
  markUnpaidBody: 'سيُحذف القيد الذي سجّله من المعاملات.',
  payTitle: 'علّمه مدفوعًا',
  paidDate: 'تاريخ الدفع',
  termsPaid: '{paid} من {total} مدفوع',
  nextDue: 'القادم {date}',
  allPaid: 'كلها مدفوعة',
  noTerms: 'لا توجد تواريخ بعد',
  remindDays: 'ذكّرني قبل كل تاريخ استحقاق',
  remindDaysValue: '{n} يوم',
  generateTitle: 'المبلغ نفسه كل…',
  generateOpen: 'المبلغ نفسه كل شهر أو ربع سنة أو سنة',
  every: { month: 'شهر', quarter: 'ربع سنة', year: 'سنة' },
  howMany: 'كم مرة',
  termsFull: 'وصل هذا البند إلى أقصى عدد من الأقساط ({n}). احذف قسطًا غير مدفوع لإضافة آخر.',
  termsRoom: 'يمكن إضافة {n} أقساط أخرى هنا.',
  itemsFull: 'هذا أقصى عدد من الرسوم والتكاليف للطفل الواحد ({n}). احذف واحدًا لإضافة آخر.',
  setAsideFull:
    'وصلت هذه الخطة إلى أقصى عدد من الإدخالات ({n}). احذف الخطة وأضف خطة جديدة لمتابعة التسجيل.',
  firstDue: 'أول تاريخ استحقاق',
  generate: 'أضف هذه الأقساط',
  termAuto: { month: 'الشهر {n}', quarter: 'الربع {n}', year: 'السنة {n}' },
  deleteItemBody: 'سيُحذف هذا وأقساطه وخطته. تبقى المدفوعات.',
  deleteTerm: 'احذف القسط',
  saveItem: 'احفظ',
  newItem: 'رسم أو تكلفة جديدة',
  planTitle: 'خطط مسبقًا',
  addPlan: 'خطط مسبقًا',
  planFor: 'الادخار من أجل',
  wholeItem: 'المبلغ كله',
  target: 'الهدف',
  startFrom: 'ابدأ الادخار من',
  startShortcut: 'قبل {n} أشهر',
  cadence: { monthly: 'كل شهر', weekly: 'كل أسبوع' },
  nudge: 'ذكّرني بتخصيص المال',
  perPeriod: { monthly: '{amount} شهريًا', weekly: '{amount} أسبوعيًا' },
  savedOf: 'خُصّص {saved} من {target}',
  logSetAside: 'خصّصت مالًا',
  setAsideTitle: 'مخصّص',
  planDone: 'اكتمل الادخار',
  startsOn: 'يبدأ {date}',
  neededBy: 'مطلوب بحلول {date}',
  removePlan: 'احذف الخطة',
  removePlanBody: 'ستُحذف الخطة وما سجّلته من مبالغ مخصّصة.',
  thisYear: 'هذه السنة',
  schoolYear: 'هذا العام الدراسي',
  byItem: 'حسب الغرض',
  next12: 'الأشهر الـ12 القادمة',
  paidVsDue: 'دُفع {paid} من {due} مستحق',
  unknownAmounts: { one: '{n} بلا مبلغ بعد', other: '{n} بلا مبلغ بعد' },
  savedVsNeeded: 'خُصّص {saved} من {needed} مطلوب',
  otherLabel: 'أخرى',
  allKidsReport: 'كل الأطفال',
  noSpend: 'لا مصروفات بعد.',
  recentPayments: 'آخر المدفوعات',
  reminderTitle: 'رسوم مستحقة',
  reminderBody: '{child}: {item} مستحق بعد {n} يوم',
  saveReminderTitle: 'الادخار',
  saveReminderBody: '{child}: خصّص مالًا من أجل {item}',
  docBirth: 'شهادة الميلاد',
  docReportCard: 'الشهادة المدرسية',
  docFeeReceipt: 'إيصال الرسوم',
  docId: 'بطاقة الهوية',
};
