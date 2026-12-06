/** Strings for the company home cards (money, working capital, attendance, time off, employee numbers), all four languages. */
import type { Localized } from './localized';

export interface HomeCardStrings {
  moneyTitle: string;
  pendingPayments: string;
  paidMonth: string;
  advancesOut: string;
  nothingToPay: string;
  paymentsPendingN: string;
  noPaymentsYet: string;
  vsLast: string;
  noAdvancesOut: string;
  holdersN: string;
  capitalTitle: string;
  capitalLeft: string;
  capitalHint: string;
  capitalSet: string;
  capitalEdit: string;
  capOver: string;
  capUsage: string;
  perDay: string;
  perWeek: string;
  perMonth: string;
  perYear: string;
  perDays: string;
  attTitle: string;
  attDate: string;
  attPresentOf: string;
  attPresent: string;
  attLeave: string;
  attAbsent: string;
  attUnmarked: string;
  attMark: string;
  attNobody: string;
  timeOffTitle: string;
  seeAll: string;
  halfDay: string;
  pendingTag: string;
  earnedDays: string;
  earnedHours: string;
  advanceLeft: string;
  tilesHint: string;
  myWorkToday: string;
  noWorkToday: string;
  openTask: string;
}

const en: HomeCardStrings = {
  moneyTitle: 'Money',
  pendingPayments: 'Pending payments',
  paidMonth: 'Paid this month',
  advancesOut: 'Advances out',
  nothingToPay: 'Nothing to pay',
  paymentsPendingN: '{n} pending',
  noPaymentsYet: 'No payments yet',
  vsLast: '{pct} vs last month',
  noAdvancesOut: 'No advances out',
  holdersN: '{n} people',
  capitalTitle: 'Working capital',
  capitalLeft: '{left} left of {total}',
  capitalHint: 'Set the money you keep for spending to see what is left.',
  capitalSet: 'Set working capital',
  capitalEdit: 'Change in settings',
  capOver: 'Over the limit',
  capUsage: '{used} of {limit} {period}',
  perDay: 'a day',
  perWeek: 'a week',
  perMonth: 'a month',
  perYear: 'a year',
  perDays: 'in {n} days',
  attTitle: 'Attendance',
  attDate: 'Day',
  attPresentOf: '{n} of {total} present',
  attPresent: 'Present',
  attLeave: 'On leave',
  attAbsent: 'Absent',
  attUnmarked: 'Not marked',
  attMark: 'Mark attendance',
  attNobody: 'No employees to mark yet.',
  timeOffTitle: 'Upcoming time off',
  seeAll: 'See all',
  halfDay: 'half day',
  pendingTag: 'awaiting approval',
  earnedDays: 'Earned this week: {days} days, {amount}',
  earnedHours: 'Earned this week: {hours} hours, {amount}',
  advanceLeft: 'Advance left to give back: {amount}',
  tilesHint: 'An estimate. The wage run has the final figure.',
  myWorkToday: 'My work today',
  noWorkToday: 'Nothing assigned for today.',
  openTask: 'Open',
};

const ta: HomeCardStrings = {
  moneyTitle: 'பணம்',
  pendingPayments: 'நிலுவை கொடுப்பனவுகள்',
  paidMonth: 'இந்த மாதம் கொடுத்தது',
  advancesOut: 'கொடுத்த முன்பணம்',
  nothingToPay: 'கொடுக்க எதுவுமில்லை',
  paymentsPendingN: '{n} நிலுவை',
  noPaymentsYet: 'இன்னும் கொடுப்பனவு இல்லை',
  vsLast: 'கடந்த மாதத்தை விட {pct}',
  noAdvancesOut: 'முன்பணம் எதுவும் இல்லை',
  holdersN: '{n} பேர்',
  capitalTitle: 'இயக்க மூலதனம்',
  capitalLeft: '{total} இல் {left} மீதம்',
  capitalHint: 'செலவுக்கு வைத்திருக்கும் தொகையை அமைத்தால் மீதம் தெரியும்.',
  capitalSet: 'மூலதனத்தை அமை',
  capitalEdit: 'அமைப்புகளில் மாற்று',
  capOver: 'வரம்பை மீறியது',
  capUsage: '{limit} இல் {used} {period}',
  perDay: 'ஒரு நாளுக்கு',
  perWeek: 'ஒரு வாரத்துக்கு',
  perMonth: 'ஒரு மாதத்துக்கு',
  perYear: 'ஒரு வருடத்துக்கு',
  perDays: '{n} நாட்களில்',
  attTitle: 'வருகைப்பதிவு',
  attDate: 'நாள்',
  attPresentOf: '{total} பேரில் {n} பேர் வந்துள்ளனர்',
  attPresent: 'வந்தவர்',
  attLeave: 'விடுப்பில்',
  attAbsent: 'வரவில்லை',
  attUnmarked: 'குறிக்கப்படவில்லை',
  attMark: 'வருகையைக் குறி',
  attNobody: 'குறிக்க ஊழியர்கள் இல்லை.',
  timeOffTitle: 'வரவிருக்கும் விடுப்பு',
  seeAll: 'அனைத்தும்',
  halfDay: 'அரை நாள்',
  pendingTag: 'ஒப்புதலுக்காகக் காத்திருக்கிறது',
  earnedDays: 'இந்த வாரம் ஈட்டியது: {days} நாள், {amount}',
  earnedHours: 'இந்த வாரம் ஈட்டியது: {hours} மணி, {amount}',
  advanceLeft: 'திருப்ப வேண்டிய முன்பணம்: {amount}',
  tilesHint: 'இது மதிப்பீடு. இறுதித் தொகை சம்பளப் பட்டியலில் இருக்கும்.',
  myWorkToday: 'இன்றைய என் வேலை',
  noWorkToday: 'இன்றைக்கு எதுவும் ஒதுக்கப்படவில்லை.',
  openTask: 'திற',
};

const hi: HomeCardStrings = {
  moneyTitle: 'पैसा',
  pendingPayments: 'बाकी भुगतान',
  paidMonth: 'इस महीने दिया',
  advancesOut: 'दिए गए एडवांस',
  nothingToPay: 'देने को कुछ नहीं',
  paymentsPendingN: '{n} बाकी',
  noPaymentsYet: 'अभी कोई भुगतान नहीं',
  vsLast: 'पिछले महीने से {pct}',
  noAdvancesOut: 'कोई एडवांस बाकी नहीं',
  holdersN: '{n} लोग',
  capitalTitle: 'कार्यशील पूँजी',
  capitalLeft: '{total} में से {left} बचे',
  capitalHint: 'खर्च के लिए रखी रकम तय करें, तो बची रकम दिखेगी।',
  capitalSet: 'पूँजी तय करें',
  capitalEdit: 'सेटिंग में बदलें',
  capOver: 'सीमा से ज़्यादा',
  capUsage: '{limit} में से {used} {period}',
  perDay: 'प्रति दिन',
  perWeek: 'प्रति सप्ताह',
  perMonth: 'प्रति माह',
  perYear: 'प्रति वर्ष',
  perDays: '{n} दिन में',
  attTitle: 'हाज़िरी',
  attDate: 'दिन',
  attPresentOf: '{total} में से {n} हाज़िर',
  attPresent: 'हाज़िर',
  attLeave: 'छुट्टी पर',
  attAbsent: 'गैरहाज़िर',
  attUnmarked: 'दर्ज नहीं',
  attMark: 'हाज़िरी लगाएँ',
  attNobody: 'हाज़िरी लगाने को कोई कर्मचारी नहीं।',
  timeOffTitle: 'आने वाली छुट्टियाँ',
  seeAll: 'सब देखें',
  halfDay: 'आधा दिन',
  pendingTag: 'मंज़ूरी का इंतज़ार',
  earnedDays: 'इस हफ़्ते की कमाई: {days} दिन, {amount}',
  earnedHours: 'इस हफ़्ते की कमाई: {hours} घंटे, {amount}',
  advanceLeft: 'लौटाने को बचा एडवांस: {amount}',
  tilesHint: 'यह अंदाज़ा है। असली रकम वेतन रन में होगी।',
  myWorkToday: 'आज मेरा काम',
  noWorkToday: 'आज के लिए कुछ नहीं सौंपा गया।',
  openTask: 'खोलें',
};

const ar: HomeCardStrings = {
  moneyTitle: 'المال',
  pendingPayments: 'مدفوعات معلقة',
  paidMonth: 'المدفوع هذا الشهر',
  advancesOut: 'السلف الممنوحة',
  nothingToPay: 'لا شيء للدفع',
  paymentsPendingN: '{n} معلقة',
  noPaymentsYet: 'لا مدفوعات بعد',
  vsLast: '{pct} مقارنة بالشهر الماضي',
  noAdvancesOut: 'لا سلف ممنوحة',
  holdersN: '{n} أشخاص',
  capitalTitle: 'رأس المال العامل',
  capitalLeft: 'المتبقي {left} من {total}',
  capitalHint: 'حدّد المبلغ المخصص للإنفاق لترى المتبقي.',
  capitalSet: 'حدّد رأس المال',
  capitalEdit: 'غيّره من الإعدادات',
  capOver: 'تجاوز الحد',
  capUsage: '{used} من {limit} {period}',
  perDay: 'في اليوم',
  perWeek: 'في الأسبوع',
  perMonth: 'في الشهر',
  perYear: 'في السنة',
  perDays: 'خلال {n} أيام',
  attTitle: 'الحضور',
  attDate: 'اليوم',
  attPresentOf: 'حضر {n} من {total}',
  attPresent: 'حاضر',
  attLeave: 'في إجازة',
  attAbsent: 'غائب',
  attUnmarked: 'غير مسجل',
  attMark: 'سجّل الحضور',
  attNobody: 'لا موظفين لتسجيل حضورهم بعد.',
  timeOffTitle: 'إجازات قادمة',
  seeAll: 'عرض الكل',
  halfDay: 'نصف يوم',
  pendingTag: 'بانتظار الموافقة',
  earnedDays: 'المكتسب هذا الأسبوع: {days} أيام، {amount}',
  earnedHours: 'المكتسب هذا الأسبوع: {hours} ساعات، {amount}',
  advanceLeft: 'السلفة المتبقية للإرجاع: {amount}',
  tilesHint: 'تقدير فقط. الرقم النهائي في كشف الأجور.',
  myWorkToday: 'عملي اليوم',
  noWorkToday: 'لا شيء مسند لليوم.',
  openTask: 'فتح',
};

export const homeCardStrings: Localized<HomeCardStrings> = { en, ta, hi, ar };
