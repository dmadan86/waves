/**
 * The words for "what do you use Waves for", in the four languages. The choices read the
 * same as on the phone. The shape is closed, so a missing key is a compile error.
 */
import type { Purpose } from '@waves/core';

import { Language } from '@/i18n';

export interface PurposeStrings {
  row: string;
  ask: string;
  hint: string;
  footnote: string;
  skip: string;
  done: string;
  couldNotSave: string;
  names: Record<Purpose, string>;
  subs: Record<Purpose, string>;
}

const en: PurposeStrings = {
  row: 'What you use Waves for',
  ask: 'What brings you to Waves?',
  hint: 'Pick all that fit.',
  footnote:
    'Business tools show up when you pick work, or when you belong to a business. Nothing you have saved is ever removed.',
  skip: 'Skip',
  done: 'Done',
  couldNotSave: 'That did not save. Check your connection and try again.',
  names: {
    trip: 'A trip',
    flat: 'Flat or home',
    family: 'Family',
    work: 'Work or business',
    own: 'Just my own money',
  },
  subs: {
    trip: 'Split as you go, settle up after',
    flat: 'Rent, bills and groceries',
    family: 'Everyone’s spending, one view',
    work: 'Claims, advances and team spend',
    own: 'Spending, budgets and dues',
  },
};

const ta: PurposeStrings = {
  row: 'Waves-ஐ எதற்குப் பயன்படுத்துகிறீர்கள்',
  ask: 'Waves-ஐ ஏன் பயன்படுத்துகிறீர்கள்?',
  hint: 'பொருந்துவதை எல்லாம் தேர்ந்தெடுங்கள்.',
  footnote:
    'பணியைத் தேர்ந்தெடுத்தால், அல்லது ஒரு வணிகத்தில் இருந்தால், வணிகக் கருவிகள் தெரியும். நீங்கள் சேமித்த எதுவும் நீக்கப்படாது.',
  skip: 'தவிர்',
  done: 'முடிந்தது',
  couldNotSave: 'சேமிக்க முடியவில்லை. இணைப்பைச் சரிபார்த்து மீண்டும் முயலுங்கள்.',
  names: {
    trip: 'ஒரு பயணம்',
    flat: 'வீடு',
    family: 'குடும்பம்',
    work: 'பணிச் செலவுகள்',
    own: 'என் சொந்தப் பணம் மட்டும்',
  },
  subs: {
    trip: 'பயணத்தின்போது பிரித்து, பின் தீர்த்துக்கொள்ளுங்கள்',
    flat: 'வாடகை, பில்கள், மளிகை',
    family: 'அனைவரின் செலவும், ஒரே பார்வையில்',
    work: 'கோரிக்கைகள், முன்பணம், குழுச் செலவு',
    own: 'செலவு, பட்ஜெட், நிலுவைகள்',
  },
};

const hi: PurposeStrings = {
  row: 'आप Waves किस लिए इस्तेमाल करते हैं',
  ask: 'आप Waves क्यों आए हैं?',
  hint: 'जो भी लागू हो, चुनें।',
  footnote: 'काम चुनने पर, या किसी बिज़नेस में होने पर, बिज़नेस टूल दिखते हैं। आपका सहेजा हुआ कुछ भी नहीं हटता।',
  skip: 'छोड़ें',
  done: 'हो गया',
  couldNotSave: 'सहेजा नहीं जा सका। कनेक्शन जाँचकर फिर कोशिश करें।',
  names: {
    trip: 'एक यात्रा',
    flat: 'फ़्लैट या घर',
    family: 'परिवार',
    work: 'काम के ख़र्च',
    own: 'सिर्फ़ मेरा अपना पैसा',
  },
  subs: {
    trip: 'साथ-साथ बाँटें, बाद में हिसाब करें',
    flat: 'किराया, बिल और राशन',
    family: 'सबका ख़र्च, एक नज़र में',
    work: 'क्लेम, एडवांस और टीम का ख़र्च',
    own: 'ख़र्च, बजट और बकाया',
  },
};

const ar: PurposeStrings = {
  row: 'فيمَ تستخدم Waves',
  ask: 'ما الذي أتى بك إلى Waves؟',
  hint: 'اختر كل ما ينطبق.',
  footnote: 'تظهر أدوات الأعمال عندما تختار العمل أو تنتمي إلى شركة. لا يُحذف أي شيء حفظته.',
  skip: 'تخطَّ',
  done: 'تم',
  couldNotSave: 'تعذّر الحفظ. تحقّق من الاتصال وحاول مرة أخرى.',
  names: {
    trip: 'رحلة',
    flat: 'شقة أو منزل',
    family: 'العائلة',
    work: 'مصاريف العمل',
    own: 'أموالي الخاصة فقط',
  },
  subs: {
    trip: 'قسّم أثناء الرحلة وسوِّ الحساب بعدها',
    flat: 'الإيجار والفواتير والبقالة',
    family: 'إنفاق الجميع في عرض واحد',
    work: 'المطالبات والسلف ومصاريف الفريق',
    own: 'الإنفاق والميزانيات والمستحقات',
  },
};

const BY_LANGUAGE: Record<Language, PurposeStrings> = {
  [Language.En]: en,
  [Language.Ta]: ta,
  [Language.Hi]: hi,
  [Language.Ar]: ar,
};

export function purposeStrings(language: Language): PurposeStrings {
  return BY_LANGUAGE[language];
}
