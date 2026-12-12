/**
 * Copy for bank loans (rate, tenure, repayment, instalment). Neutral English; Hindi and Tamil
 * say "EMI" because that is the word there. Words not yet translated fall back to English.
 */
import type { LoanFrequency, LoanKind } from '@waves/core';

export interface LoanTermsStrings {
  title: string;
  subtitle: string;
  kinds: Record<Exclude<LoanKind, 'other'>, string>;
  rate: string;
  optional: string;
  repaymentType: string;
  oneTime: string;
  instalment: string;
  /** {amount} */
  differs: string;
  startDate: string;
  repeats: string;
  /** {day} is the day of the month, e.g. 12th */
  repeatsOn: Record<LoanFrequency, string>;
  tenure: string;
  years: string;
  months: string;
  endDate: string;
  endInfo: string;
  paymentTo: string;
  purpose: string;
  purposePlaceholder: string;
  dueDate: string;
  moreDetails: string;
  interestType: string;
  reducing: string;
  flat: string;
  autoDebit: string;
  remindOn: string;
  remindWhen: string;
  onTheDay: string;
  twoDays: string;
  attach: string;
  save: string;
  /** {date} */
  nextDue: string;
  balanceLeft: string;
  /** {n} */
  instalmentsLeft: string;
  totalInterest: string;
  /** {date} */
  debtFree: string;
  /** {pct} */
  repaid: string;
  schedule: string;
  markPaid: string;
  reminderTitle: string;
  /** {name} {when} */
  reminderBody: string;
  today: string;
  inTwoDays: string;
  timeline: string;
  prepay: string;
  rateChange: string;
  prepaid: string;
  newRate: string;
  date: string;
  amount: string;
  whatChanges: string;
  modeTenure: string;
  modeEmi: string;
  repayment: string;
  repayEmi: string;
  repayEnd: string;
  coBorrower: string;
  coShare: string;
  planner: string;
  snowball: string;
  avalanche: string;
  extraMonthly: string;
  /** {n} */
  monthsCount: string;
  saves: string;
}

export const loanTermsEn: LoanTermsStrings = {
  title: 'Add loan',
  subtitle: 'Track money you owe or money you lent.',
  kinds: {
    home: 'Home or property',
    personal: 'Personal',
    vehicle: 'Car or vehicle',
    education: 'Education',
    gold: 'Gold',
    business: 'Business',
  },
  rate: 'Interest rate',
  optional: '(optional)',
  repaymentType: 'Repayment type',
  oneTime: 'One-time',
  instalment: 'Instalment',
  differs: 'Worked out from the rate and tenure: {amount}. Yours is used.',
  startDate: 'Start date',
  repeats: 'Repeats',
  repeatsOn: {
    monthly: '{day} of every month',
    quarterly: '{day}, every 3 months',
    halfyearly: '{day}, every 6 months',
    yearly: '{day}, every year',
  },
  tenure: 'Tenure',
  years: 'Years',
  months: 'Months',
  endDate: 'End date',
  endInfo: 'Worked out from the start date and tenure',
  paymentTo: 'Payment to',
  purpose: 'Purpose',
  purposePlaceholder: 'E.g. Personal loan, car, home, travel, etc.',
  dueDate: 'Due date (optional)',
  moreDetails: 'More details',
  interestType: 'Interest',
  reducing: 'Reducing balance',
  flat: 'Flat rate',
  autoDebit: 'Auto-debit from (optional)',
  remindOn: 'Add reminder on instalment day',
  remindWhen: 'Remind me',
  onTheDay: 'On the day',
  twoDays: '2 days before',
  attach: 'Add attachment',
  save: 'Save loan',
  nextDue: 'Next due',
  balanceLeft: 'Balance left',
  instalmentsLeft: 'Instalments left',
  totalInterest: 'Total interest',
  debtFree: 'Debt-free by',
  repaid: '{pct}% repaid',
  schedule: 'Schedule',
  markPaid: 'Mark paid',
  reminderTitle: 'Instalment due soon',
  reminderBody: '{name} is due {when}',
  today: 'today',
  inTwoDays: 'in 2 days',
  timeline: 'Timeline',
  prepay: 'Prepayment',
  rateChange: 'Rate change',
  prepaid: 'Prepaid',
  newRate: 'New rate (%)',
  date: 'Date',
  amount: 'Amount',
  whatChanges: 'What changes?',
  modeTenure: 'Change tenure',
  modeEmi: 'Change instalment',
  repayment: 'Repayment',
  repayEmi: 'Instalments',
  repayEnd: 'All at the end',
  coBorrower: 'Co-borrower (optional)',
  coShare: 'Their share (%)',
  planner: 'Payoff planner',
  snowball: 'Snowball',
  avalanche: 'Avalanche',
  extraMonthly: 'Extra per month',
  monthsCount: '{n} months',
  saves: 'Interest',
};

export const loanTermsHi: LoanTermsStrings = {
  ...loanTermsEn,
  instalment: 'EMI',
  subtitle: 'जो पैसा आपने उधार लिया या दिया, उसका हिसाब रखें।',
  differs: 'दर और अवधि से निकला: {amount}। आपकी रकम इस्तेमाल होगी।',
  endInfo: 'शुरुआत की तारीख और अवधि से निकाली गई',
  purposePlaceholder: 'जैसे पर्सनल लोन, कार, घर, यात्रा आदि',
  remindOn: 'EMI के दिन याद दिलाएँ',
  repayEnd: 'सब अंत में',
};
export const loanTermsTa: LoanTermsStrings = {
  ...loanTermsEn,
  instalment: 'EMI',
  subtitle: 'நீங்கள் வாங்கிய அல்லது கொடுத்த பணத்தைக் கண்காணியுங்கள்.',
  differs: 'வட்டி மற்றும் காலத்திலிருந்து கணக்கிடப்பட்டது: {amount}. உங்கள் தொகையே பயன்படுத்தப்படும்.',
  endInfo: 'தொடக்கத் தேதி மற்றும் காலத்திலிருந்து கணக்கிடப்பட்டது',
  purposePlaceholder: 'எ.கா. தனிநபர் கடன், கார், வீடு, பயணம் போன்றவை',
  remindOn: 'EMI நாளில் நினைவூட்டு',
  repayEnd: 'அனைத்தும் இறுதியில்',
};
export const loanTermsAr: LoanTermsStrings = {
  ...loanTermsEn,
  subtitle: 'تابع الأموال التي اقترضتها أو أقرضتها.',
  differs: 'محسوب من النسبة والمدة: {amount}. سيُستخدم مبلغك.',
  endInfo: 'محسوب من تاريخ البدء والمدة',
  purposePlaceholder: 'مثال: قرض شخصي، سيارة، منزل، سفر، إلخ',
  remindOn: 'أضف تذكيرًا في يوم القسط',
  repayEnd: 'الكل في النهاية',
};
