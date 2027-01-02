/**
 * Ask Waves day sessions: the history button, the Previous sessions sheet and
 * the read-only view of a past day. English first (the repo's current rule);
 * the other languages carry the sentences the translation-hygiene test asks
 * for and English for the short labels until the catch-up pass.
 */

import type { PluralForms } from './index';

export interface AskSessionsStrings {
  /** The header button and the sheet's title. */
  title: string;
  emptyTitle: string;
  emptyBody: string;
  yesterday: string;
  /** {n}: questions asked that day. */
  questions: PluralForms;
  /** {date}: the day's label. Over a past day's chat. */
  banner: string;
  backToToday: string;
  clearAll: string;
  clearAllTitle: string;
  clearAllBody: string;
  /** The row's long-press and screen-reader action. */
  deleteDay: string;
  /** {date}: the day's label. */
  deleteDayTitle: string;
  deleteDayBody: string;
  /** Under the list: where it lives and for how long. */
  footnote: string;
  /** A row's hint for screen readers. */
  rowHint: string;
}

export const askSessionsEn: AskSessionsStrings = {
  title: 'Previous sessions',
  emptyTitle: 'No earlier sessions yet',
  emptyBody: 'Each day starts a fresh chat. The last 14 days are kept here, on this phone only.',
  yesterday: 'Yesterday',
  questions: { one: '{n} question', other: '{n} questions' },
  banner: 'From {date} · answers used your data as it was then',
  backToToday: 'Back to today',
  clearAll: 'Clear all history',
  clearAllTitle: 'Clear all history?',
  clearAllBody: "Every earlier session is deleted from this phone. Today's chat stays.",
  deleteDay: 'Delete',
  deleteDayTitle: 'Delete {date}?',
  deleteDayBody: 'The questions and answers from this day are deleted from this phone.',
  footnote: 'Kept on this phone only, for 14 days. Never uploaded.',
  rowHint: 'Opens this day to read. Long press to delete it.',
};

export const askSessionsTa: AskSessionsStrings = {
  ...askSessionsEn,
  emptyTitle: 'இதுவரை முந்தைய அமர்வுகள் இல்லை',
  emptyBody: 'ஒவ்வொரு நாளும் புதிய உரையாடல் தொடங்கும். கடைசி 14 நாட்கள் இந்த ஃபோனில் மட்டும் இங்கே வைக்கப்படும்.',
  banner: '{date} அன்று · அப்போதைய உங்கள் தரவைக் கொண்டு பதில்கள் தரப்பட்டன',
  clearAllBody: 'முந்தைய எல்லா அமர்வுகளும் இந்த ஃபோனிலிருந்து நீக்கப்படும். இன்றைய உரையாடல் இருக்கும்.',
  deleteDayBody: 'இந்த நாளின் கேள்விகளும் பதில்களும் இந்த ஃபோனிலிருந்து நீக்கப்படும்.',
  footnote: 'இந்த ஃபோனில் மட்டும், 14 நாட்களுக்கு வைக்கப்படும். பதிவேற்றப்படாது.',
  rowHint: 'இந்த நாளைப் படிக்கத் திறக்கும். நீக்க நீண்ட நேரம் அழுத்தவும்.',
};

export const askSessionsHi: AskSessionsStrings = {
  title: 'पिछले सत्र',
  emptyTitle: 'अभी तक कोई पिछला सेशन नहीं',
  emptyBody: 'हर दिन नई चैट शुरू होती है। पिछले 14 दिन यहाँ, सिर्फ़ इसी फ़ोन पर रखे जाते हैं।',
  yesterday: 'कल',
  questions: {
    one: '{n} सवाल',
    other: '{n} सवाल',
  },
  banner: '{date} से · जवाब उस समय के आपके डेटा पर आधारित थे',
  backToToday: 'आज पर लौटें',
  clearAll: 'सारा इतिहास हटाएँ',
  clearAllTitle: 'सारा इतिहास हटाएँ?',
  clearAllBody: 'पिछले सभी सेशन इस फ़ोन से मिटा दिए जाएँगे। आज की चैट बनी रहेगी।',
  deleteDay: 'हटाएँ',
  deleteDayTitle: '{date} हटाएँ?',
  deleteDayBody: 'इस दिन के सवाल और जवाब इस फ़ोन से मिटा दिए जाएँगे।',
  footnote: 'सिर्फ़ इसी फ़ोन पर, 14 दिन तक रखा जाता है। कभी अपलोड नहीं होता।',
  rowHint: 'इस दिन को पढ़ने के लिए खोलता है। मिटाने के लिए देर तक दबाएँ।',
};

export const askSessionsAr: AskSessionsStrings = {
  ...askSessionsEn,
  emptyTitle: 'لا توجد جلسات سابقة بعد',
  emptyBody: 'يبدأ كل يوم محادثة جديدة. تُحفظ آخر 14 يومًا هنا، على هذا الهاتف فقط.',
  banner: 'من {date} · استخدمت الإجابات بياناتك كما كانت حينها',
  clearAllBody: 'تُحذف كل الجلسات السابقة من هذا الهاتف. تبقى محادثة اليوم.',
  deleteDayBody: 'تُحذف أسئلة هذا اليوم وإجاباته من هذا الهاتف.',
  footnote: 'تُحفظ على هذا الهاتف فقط لمدة 14 يومًا. لا تُرفع أبدًا.',
  rowHint: 'يفتح هذا اليوم للقراءة. اضغط مطولًا لحذفه.',
};
