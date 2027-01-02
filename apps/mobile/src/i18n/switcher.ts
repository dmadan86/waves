/**
 * Copy for bringing your history from another money app: why it is worth it
 * (each line names a Waves feature that exists), what to try once it is in, and
 * the once-ever switcher bonus of free Ask Waves questions. In all four languages.
 */

import type { PluralForms } from './index';

export interface SwitcherStrings {
  benefitsTitle: string;
  benefitAsk: string;
  benefitMonths: string;
  benefitRepeats: string;
  benefitBudgets: string;
  benefitSplit: string;
  /** The bonus, before the import. No number: the server decides it. */
  bonusPromise: string;
  /** The compact version, on the summary. */
  nextTitle: string;
  nextAsk: string;
  nextSpending: string;
  nextSubscriptions: string;
  nextBudgets: string;
  /** {n}: questions granted. */
  bonusGranted: PluralForms;
  bonusAskNow: string;
  /** The grant is waiting for the entries to reach the server. */
  bonusPending: string;
}

export const switcherEn: SwitcherStrings = {
  benefitsTitle: 'Why bring your history to Waves',
  benefitAsk: 'Ask Waves about your past spending, in plain words.',
  benefitMonths: 'Spending and recaps compare your months side by side.',
  benefitRepeats: 'Waves spots the payments that repeat, like subscriptions.',
  benefitBudgets: 'Budgets show what the last six months really cost.',
  benefitSplit: 'Split bills with friends and groups in the same app.',
  bonusPromise: 'Plus free Ask Waves questions, once, for switching.',
  nextTitle: 'Try it on your history',
  nextAsk: 'Ask Waves',
  nextSpending: 'Spending',
  nextSubscriptions: 'Subscriptions',
  nextBudgets: 'Budgets',
  bonusGranted: {
    one: 'You got {n} free Ask Waves question for bringing your history.',
    other: 'You got {n} free Ask Waves questions for bringing your history.',
  },
  bonusAskNow: 'Ask a question',
  bonusPending: 'Your free Ask Waves questions arrive once your entries finish syncing.',
};

export const switcherTa: SwitcherStrings = {
  benefitsTitle: 'உங்கள் வரலாற்றை Waves-க்கு ஏன் கொண்டு வர வேண்டும்',
  benefitAsk: 'உங்கள் பழைய செலவுகளைப் பற்றி எளிய சொற்களில் Ask Waves-இடம் கேளுங்கள்.',
  benefitMonths: 'செலவு மற்றும் சுருக்கங்கள் உங்கள் மாதங்களை அருகருகே ஒப்பிடுகின்றன.',
  benefitRepeats: 'சந்தாக்கள் போல மீண்டும் வரும் கட்டணங்களை Waves கண்டறிகிறது.',
  benefitBudgets: 'கடந்த ஆறு மாதங்களின் உண்மையான செலவை பட்ஜெட்டுகள் காட்டுகின்றன.',
  benefitSplit: 'நண்பர்கள் மற்றும் குழுக்களுடன் அதே செயலியில் பில்களைப் பிரியுங்கள்.',
  bonusPromise: 'மேலும், மாறியதற்காக ஒருமுறை இலவச Ask Waves கேள்விகள்.',
  nextTitle: 'உங்கள் வரலாற்றில் முயன்று பாருங்கள்',
  nextAsk: 'Ask Waves',
  nextSpending: 'செலவு',
  nextSubscriptions: 'சந்தாக்கள்',
  nextBudgets: 'பட்ஜெட்டுகள்',
  bonusGranted: {
    one: 'உங்கள் வரலாற்றைக் கொண்டு வந்ததற்காக {n} இலவச Ask Waves கேள்வி கிடைத்தது.',
    other: 'உங்கள் வரலாற்றைக் கொண்டு வந்ததற்காக {n} இலவச Ask Waves கேள்விகள் கிடைத்தன.',
  },
  bonusAskNow: 'ஒரு கேள்வி கேளுங்கள்',
  bonusPending: 'உங்கள் பதிவுகள் ஒத்திசைந்ததும் இலவச Ask Waves கேள்விகள் வந்து சேரும்.',
};

export const switcherHi: SwitcherStrings = {
  benefitsTitle: 'अपना इतिहास Waves में क्यों लाएँ',
  benefitAsk: 'अपने पुराने खर्च के बारे में Ask Waves से सीधी भाषा में पूछें।',
  benefitMonths: 'खर्च और सारांश आपके महीनों की आमने-सामने तुलना करते हैं।',
  benefitRepeats: 'Waves सब्सक्रिप्शन जैसे बार-बार होने वाले भुगतान पहचानता है।',
  benefitBudgets: 'बजट दिखाते हैं कि पिछले छह महीनों में असल में कितना खर्च हुआ।',
  benefitSplit: 'दोस्तों और ग्रुप के साथ बिल इसी ऐप में बाँटें।',
  bonusPromise: 'साथ ही, Waves पर आने के लिए एक बार मुफ़्त Ask Waves सवाल।',
  nextTitle: 'अपने इतिहास पर आज़माएँ',
  nextAsk: 'Waves से पूछें',
  nextSpending: 'खर्च',
  nextSubscriptions: 'सब्सक्रिप्शन',
  nextBudgets: 'बजट',
  bonusGranted: {
    one: 'अपना इतिहास लाने के लिए आपको {n} मुफ़्त Ask Waves सवाल मिला।',
    other: 'अपना इतिहास लाने के लिए आपको {n} मुफ़्त Ask Waves सवाल मिले।',
  },
  bonusAskNow: 'सवाल पूछें',
  bonusPending: 'आपकी एंट्रियाँ सिंक होते ही मुफ़्त Ask Waves सवाल मिल जाएँगे।',
};

export const switcherAr: SwitcherStrings = {
  benefitsTitle: 'لماذا تنقل سجلك إلى Waves',
  benefitAsk: 'اسأل Ask Waves عن مصروفاتك السابقة بكلمات بسيطة.',
  benefitMonths: 'الإنفاق والملخصات تقارن أشهرك جنبًا إلى جنب.',
  benefitRepeats: 'يلاحظ Waves المدفوعات المتكررة مثل الاشتراكات.',
  benefitBudgets: 'تُظهر الميزانيات ما كلّفته الأشهر الستة الماضية فعلًا.',
  benefitSplit: 'قسّم الفواتير مع الأصدقاء والمجموعات في التطبيق نفسه.',
  bonusPromise: 'وأسئلة مجانية في Ask Waves، مرة واحدة، مقابل الانتقال.',
  nextTitle: 'جرّبه على سجلك',
  nextAsk: 'Ask Waves',
  nextSpending: 'الإنفاق',
  nextSubscriptions: 'الاشتراكات',
  nextBudgets: 'الميزانيات',
  bonusGranted: {
    zero: 'لم تحصل على أسئلة مجانية في Ask Waves.',
    one: 'حصلت على سؤال مجاني واحد في Ask Waves لأنك نقلت سجلك.',
    two: 'حصلت على سؤالين مجانيين في Ask Waves لأنك نقلت سجلك.',
    few: 'حصلت على {n} أسئلة مجانية في Ask Waves لأنك نقلت سجلك.',
    many: 'حصلت على {n} سؤالًا مجانيًا في Ask Waves لأنك نقلت سجلك.',
    other: 'حصلت على {n} سؤال مجاني في Ask Waves لأنك نقلت سجلك.',
  },
  bonusAskNow: 'اطرح سؤالًا',
  bonusPending: 'ستصلك أسئلة Ask Waves المجانية بعد اكتمال مزامنة قيودك.',
};
