/**
 * The words the polish pass added, in the four languages. Kept beside
 * `i18n-shell.ts` rather than in `i18n.ts` so that file is not touched while
 * other branches edit it; the shape is closed, so a missing key in any
 * language is a compile error.
 */
import { Language } from '@/i18n';

const en = {
  famNote: 'Subgroups settle as one: {settler} pays for {family}.',
  famNoteGeneric: 'Subgroups settle as one: one person pays for the whole subgroup.',
  familyTotal: '{family} together',
  moreTab: 'More',
  moreMenu: 'More destinations',
  groupDeleted: 'This group was deleted',
  groupDeletedBody: 'It is gone for everyone in it. Your other groups are under Your groups.',
  expenseSaved: 'Expense saved',
  ccySearch: 'Search currencies',
  ccyGroup: 'Group currency',
  ccyRecent: 'Recent',
  ccyAll: 'All currencies',
  ccyNone: 'No currency matches',
};

export type PolishStrings = typeof en;

const ta: PolishStrings = {
  famNote: 'துணைக்குழுக்கள் ஒன்றாகத் தீர்க்கின்றன: {family} சார்பாக {settler} செலுத்துகிறார்.',
  famNoteGeneric: 'துணைக்குழுக்கள் ஒன்றாகத் தீர்க்கின்றன: ஒருவர் முழுத் துணைக்குழுவிற்கும் செலுத்துகிறார்.',
  familyTotal: '{family} மொத்தம்',
  moreTab: 'மேலும்',
  moreMenu: 'மேலும் இடங்கள்',
  groupDeleted: 'இந்தக் குழு நீக்கப்பட்டது',
  groupDeletedBody: 'இது அனைவருக்கும் நீக்கப்பட்டது. உங்கள் மற்ற குழுக்கள் "உங்கள் குழுக்கள்" பகுதியில் உள்ளன.',
  expenseSaved: 'செலவு சேமிக்கப்பட்டது',
  ccySearch: 'நாணயங்களைத் தேடு',
  ccyGroup: 'குழு நாணயம்',
  ccyRecent: 'சமீபத்தியவை',
  ccyAll: 'அனைத்து நாணயங்கள்',
  ccyNone: 'பொருந்தும் நாணயம் இல்லை',
};

const hi: PolishStrings = {
  famNote: 'उपसमूह एक इकाई की तरह हिसाब करते हैं: {family} की ओर से {settler} भुगतान करते हैं।',
  famNoteGeneric: 'उपसमूह एक इकाई की तरह हिसाब करते हैं: पूरे उपसमूह की ओर से एक व्यक्ति भुगतान करता है।',
  familyTotal: '{family} कुल',
  moreTab: 'और',
  moreMenu: 'और जगहें',
  groupDeleted: 'यह समूह हटा दिया गया',
  groupDeletedBody: 'यह सभी के लिए हट चुका है। आपके बाकी समूह "आपके समूह" में हैं।',
  expenseSaved: 'खर्च सहेजा गया',
  ccySearch: 'मुद्राएँ खोजें',
  ccyGroup: 'समूह की मुद्रा',
  ccyRecent: 'हाल की',
  ccyAll: 'सभी मुद्राएँ',
  ccyNone: 'कोई मुद्रा नहीं मिली',
};

const ar: PolishStrings = {
  famNote: 'تسوّي المجموعات الفرعية حسابها كوحدة واحدة: {settler} يدفع عن {family}.',
  famNoteGeneric:
    'تسوّي المجموعات الفرعية حسابها كوحدة واحدة: شخص واحد يدفع عن المجموعة الفرعية كلها.',
  familyTotal: '{family} مجتمعة',
  moreTab: 'المزيد',
  moreMenu: 'وجهات أخرى',
  groupDeleted: 'تم حذف هذه المجموعة',
  groupDeletedBody: 'اختفت للجميع. مجموعاتك الأخرى في قسم مجموعاتك.',
  expenseSaved: 'تم حفظ المصروف',
  ccySearch: 'ابحث في العملات',
  ccyGroup: 'عملة المجموعة',
  ccyRecent: 'الأخيرة',
  ccyAll: 'كل العملات',
  ccyNone: 'لا توجد عملة مطابقة',
};

const BY_LANGUAGE: Record<Language, PolishStrings> = {
  [Language.En]: en,
  [Language.Ta]: ta,
  [Language.Hi]: hi,
  [Language.Ar]: ar,
};

export function polishStrings(language: Language): PolishStrings {
  return BY_LANGUAGE[language];
}
