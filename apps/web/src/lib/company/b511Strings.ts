/** Slice 5.11: working capital and company-wide caps, in four languages (wording from the phone). */
import type { Localized } from '@/lib/company/localized';

export interface CapWords {
  capitalTitle: string;
  capitalAdd: string;
  capitalSet: string;
  capitalTakeOut: string;
  capitalLeft: string;
  capitalHint: string;
  capAdd: string;
  capAddHint: string;
  capRule: string;
  capPerDay: string;
  capPerDays: string;
  capPerWeek: string;
  capPerMonth: string;
  capPerYear: string;
  capDay: string;
  cap3Days: string;
  capWeek: string;
  capMonth: string;
  capYear: string;
  capEveryN: string;
  capDaysLabel: string;
  capUsage: string;
  capUseToday: string;
  capUseDays: string;
  capUseWeek: string;
  capUseMonth: string;
  capUseYear: string;
  capOver: string;
}

export const capWords: Localized<CapWords> = {
  en: {
    capitalTitle: 'Working capital',
    capitalAdd: 'Add money',
    capitalSet: 'Set working capital',
    capitalTakeOut: 'Take out',
    capitalLeft: '{left} left of {total}',
    capitalHint: 'The money the company has in hand. Spending reduces it.',
    capAdd: 'Spending cap',
    capAddHint: 'Warns when company spending passes an amount',
    capRule: 'Company spending over {amount} {period}',
    capPerDay: 'a day',
    capPerDays: 'every {n} days',
    capPerWeek: 'a week',
    capPerMonth: 'a month',
    capPerYear: 'a year',
    capDay: 'Day',
    cap3Days: '3 days',
    capWeek: 'Week',
    capMonth: 'Month',
    capYear: 'Year',
    capEveryN: 'Every N days',
    capDaysLabel: 'Number of days',
    capUsage: '{used} of {limit} {period}',
    capUseToday: 'today',
    capUseDays: 'in the last {n} days',
    capUseWeek: 'this week',
    capUseMonth: 'this month',
    capUseYear: 'this year',
    capOver: 'Over cap',
  },
  ta: {
    capitalTitle: 'செயல்பாட்டு மூலதனம்',
    capitalAdd: 'பணம் சேர்',
    capitalSet: 'மூலதனத்தை அமைக்கவும்',
    capitalTakeOut: 'எடு',
    capitalLeft: '{total}-இல் {left} மீதம்',
    capitalHint: 'நிறுவனத்திடம் உள்ள பணம். செலவு இதைக் குறைக்கும்.',
    capAdd: 'செலவு வரம்பு',
    capAddHint: 'நிறுவன செலவு ஒரு தொகையைத் தாண்டினால் எச்சரிக்கும்',
    capRule: 'நிறுவன செலவு {amount} மேல் {period}',
    capPerDay: 'ஒரு நாளுக்கு',
    capPerDays: 'ஒவ்வொரு {n} நாட்களுக்கும்',
    capPerWeek: 'ஒரு வாரத்துக்கு',
    capPerMonth: 'ஒரு மாதத்துக்கு',
    capPerYear: 'ஒரு ஆண்டுக்கு',
    capDay: 'நாள்',
    cap3Days: '3 நாட்கள்',
    capWeek: 'வாரம்',
    capMonth: 'மாதம்',
    capYear: 'ஆண்டு',
    capEveryN: 'ஒவ்வொரு N நாட்கள்',
    capDaysLabel: 'நாட்களின் எண்ணிக்கை',
    capUsage: '{limit}-இல் {used} {period}',
    capUseToday: 'இன்று',
    capUseDays: 'கடந்த {n} நாட்களில்',
    capUseWeek: 'இந்த வாரம்',
    capUseMonth: 'இந்த மாதம்',
    capUseYear: 'இந்த ஆண்டு',
    capOver: 'வரம்பு மீறல்',
  },
  hi: {
    capitalTitle: 'कार्यशील पूंजी',
    capitalAdd: 'पैसे जोड़ें',
    capitalSet: 'कार्यशील पूंजी तय करें',
    capitalTakeOut: 'निकालें',
    capitalLeft: '{total} में से {left} बचे',
    capitalHint: 'कंपनी के पास हाथ में पैसा। खर्च इसे घटाता है।',
    capAdd: 'खर्च सीमा',
    capAddHint: 'कंपनी का खर्च किसी रकम से ऊपर जाने पर चेतावनी',
    capRule: 'कंपनी खर्च {amount} से ऊपर {period}',
    capPerDay: 'प्रति दिन',
    capPerDays: 'हर {n} दिन',
    capPerWeek: 'प्रति सप्ताह',
    capPerMonth: 'प्रति माह',
    capPerYear: 'प्रति वर्ष',
    capDay: 'दिन',
    cap3Days: '3 दिन',
    capWeek: 'सप्ताह',
    capMonth: 'महीना',
    capYear: 'साल',
    capEveryN: 'हर N दिन',
    capDaysLabel: 'दिनों की संख्या',
    capUsage: '{limit} में से {used} {period}',
    capUseToday: 'आज',
    capUseDays: 'पिछले {n} दिनों में',
    capUseWeek: 'इस सप्ताह',
    capUseMonth: 'इस महीने',
    capUseYear: 'इस साल',
    capOver: 'सीमा से ऊपर',
  },
  ar: {
    capitalTitle: 'رأس المال العامل',
    capitalAdd: 'إضافة مال',
    capitalSet: 'حدد رأس المال العامل',
    capitalTakeOut: 'سحب',
    capitalLeft: 'المتبقي {left} من {total}',
    capitalHint: 'المال المتوفر لدى الشركة. الإنفاق يقلله.',
    capAdd: 'حد الإنفاق',
    capAddHint: 'ينبه عندما يتجاوز إنفاق الشركة مبلغًا',
    capRule: 'إنفاق الشركة فوق {amount} {period}',
    capPerDay: 'في اليوم',
    capPerDays: 'كل {n} أيام',
    capPerWeek: 'في الأسبوع',
    capPerMonth: 'في الشهر',
    capPerYear: 'في السنة',
    capDay: 'يوم',
    cap3Days: '3 أيام',
    capWeek: 'أسبوع',
    capMonth: 'شهر',
    capYear: 'سنة',
    capEveryN: 'كل N أيام',
    capDaysLabel: 'عدد الأيام',
    capUsage: '{used} من {limit} {period}',
    capUseToday: 'اليوم',
    capUseDays: 'في آخر {n} أيام',
    capUseWeek: 'هذا الأسبوع',
    capUseMonth: 'هذا الشهر',
    capUseYear: 'هذه السنة',
    capOver: 'فوق الحد',
  },
};
