/** Row 5.6 strings (clients, inquiries, quote or invoice from a client), in all four languages. */
import type { Localized } from './localized';

interface B56 {
  inquiriesTitle: string;
  inquiriesEmpty: string;
  inquiriesSearch: string;
  inqOpen: string;
  inqQuoted: string;
  inqWon: string;
  inqRejected: string;
  newQuote: string;
  newInvoice: string;
  email: string;
  companyName: string;
  category: string;
  priority: string;
  prNormal: string;
  prHigh: string;
  prUrgent: string;
  catNone: string;
  catPlumbing: string;
  catElectrical: string;
  catCivil: string;
  catInteriors: string;
  catMaintenance: string;
  catOther: string;
  firstNote: string;
  existing: string;
  existingHint: string;
  useThis: string;
  detach: string;
  complaints: string;
  complaintsOpen: string;
  complaintsNone: string;
  complaintsSeeAll: string;
  newComplaint: string;
  invalidEmail: string;
}

const en: B56 = {
  inquiriesTitle: 'Inquiries',
  inquiriesEmpty: 'No inquiries yet.',
  inquiriesSearch: 'Search inquiries',
  inqOpen: 'Open',
  inqQuoted: 'Quoted',
  inqWon: 'Won',
  inqRejected: 'Rejected',
  newQuote: 'New quote',
  newInvoice: 'New invoice',
  email: 'Email',
  companyName: 'Their company',
  category: 'Category',
  priority: 'Priority',
  prNormal: 'Normal',
  prHigh: 'High',
  prUrgent: 'Urgent',
  catNone: 'No category',
  catPlumbing: 'Plumbing',
  catElectrical: 'Electrical',
  catCivil: 'Civil',
  catInteriors: 'Interiors',
  catMaintenance: 'Maintenance',
  catOther: 'Other',
  firstNote: 'Note (optional)',
  existing: 'Already a customer?',
  existingHint: 'These look like the same person. Use one to avoid a duplicate.',
  useThis: 'Use this customer',
  detach: 'Add as a new customer instead',
  complaints: 'Complaints',
  complaintsOpen: '{n} open',
  complaintsNone: 'No complaints.',
  complaintsSeeAll: 'See all',
  newComplaint: 'Log a complaint',
  invalidEmail: 'Enter a valid email address.',
};

const ta: B56 = {
  inquiriesTitle: 'விசாரணைகள்',
  inquiriesEmpty: 'இன்னும் விசாரணைகள் இல்லை.',
  inquiriesSearch: 'விசாரணைகளைத் தேடு',
  inqOpen: 'திறந்தவை',
  inqQuoted: 'விலை கொடுத்தவை',
  inqWon: 'வென்றவை',
  inqRejected: 'நிராகரிக்கப்பட்டவை',
  newQuote: 'புதிய விலைப்புள்ளி',
  newInvoice: 'புதிய விலைப்பட்டி',
  email: 'மின்னஞ்சல்',
  companyName: 'அவர்களின் நிறுவனம்',
  category: 'வகை',
  priority: 'முன்னுரிமை',
  prNormal: 'சாதாரணம்',
  prHigh: 'உயர்',
  prUrgent: 'அவசரம்',
  catNone: 'வகை இல்லை',
  catPlumbing: 'குழாய் வேலை',
  catElectrical: 'மின் வேலை',
  catCivil: 'கட்டுமானம்',
  catInteriors: 'உட்புற அலங்காரம்',
  catMaintenance: 'பராமரிப்பு',
  catOther: 'மற்றவை',
  firstNote: 'குறிப்பு (விருப்பம்)',
  existing: 'ஏற்கனவே வாடிக்கையாளரா?',
  existingHint: 'இவர்கள் அதே நபராக இருக்கலாம். இரட்டிப்பைத் தவிர்க்க ஒருவரைத் தேர்ந்தெடுக்கவும்.',
  useThis: 'இந்த வாடிக்கையாளரைப் பயன்படுத்து',
  detach: 'புதிய வாடிக்கையாளராகச் சேர்',
  complaints: 'புகார்கள்',
  complaintsOpen: '{n} திறந்தவை',
  complaintsNone: 'புகார்கள் இல்லை.',
  complaintsSeeAll: 'அனைத்தும்',
  newComplaint: 'புகார் பதிவு செய்',
  invalidEmail: 'சரியான மின்னஞ்சலை உள்ளிடவும்.',
};

const hi: B56 = {
  inquiriesTitle: 'पूछताछ',
  inquiriesEmpty: 'अभी कोई पूछताछ नहीं।',
  inquiriesSearch: 'पूछताछ खोजें',
  inqOpen: 'खुली',
  inqQuoted: 'कोटेशन दिया',
  inqWon: 'मिली',
  inqRejected: 'नामंज़ूर',
  newQuote: 'नया कोटेशन',
  newInvoice: 'नया इनवॉइस',
  email: 'ईमेल',
  companyName: 'उनकी कंपनी',
  category: 'श्रेणी',
  priority: 'प्राथमिकता',
  prNormal: 'सामान्य',
  prHigh: 'ऊँची',
  prUrgent: 'ज़रूरी',
  catNone: 'कोई श्रेणी नहीं',
  catPlumbing: 'प्लंबिंग',
  catElectrical: 'बिजली',
  catCivil: 'सिविल',
  catInteriors: 'इंटीरियर',
  catMaintenance: 'रखरखाव',
  catOther: 'अन्य',
  firstNote: 'नोट (वैकल्पिक)',
  existing: 'क्या पहले से ग्राहक है?',
  existingHint: 'ये वही व्यक्ति लग रहे हैं। दोहराव से बचने के लिए एक चुनें।',
  useThis: 'यही ग्राहक चुनें',
  detach: 'नए ग्राहक के रूप में जोड़ें',
  complaints: 'शिकायतें',
  complaintsOpen: '{n} खुली',
  complaintsNone: 'कोई शिकायत नहीं।',
  complaintsSeeAll: 'सब देखें',
  newComplaint: 'शिकायत दर्ज करें',
  invalidEmail: 'सही ईमेल पता लिखें।',
};

const ar: B56 = {
  inquiriesTitle: 'الاستفسارات',
  inquiriesEmpty: 'لا توجد استفسارات بعد.',
  inquiriesSearch: 'ابحث في الاستفسارات',
  inqOpen: 'مفتوح',
  inqQuoted: 'تم التسعير',
  inqWon: 'تم الفوز',
  inqRejected: 'مرفوض',
  newQuote: 'عرض سعر جديد',
  newInvoice: 'فاتورة جديدة',
  email: 'البريد الإلكتروني',
  companyName: 'شركتهم',
  category: 'الفئة',
  priority: 'الأولوية',
  prNormal: 'عادية',
  prHigh: 'عالية',
  prUrgent: 'عاجلة',
  catNone: 'بلا فئة',
  catPlumbing: 'سباكة',
  catElectrical: 'كهرباء',
  catCivil: 'مدني',
  catInteriors: 'ديكور داخلي',
  catMaintenance: 'صيانة',
  catOther: 'أخرى',
  firstNote: 'ملاحظة (اختياري)',
  existing: 'هل هو عميل بالفعل؟',
  existingHint: 'يبدو أنهم الشخص نفسه. اختر أحدهم لتجنب التكرار.',
  useThis: 'استخدم هذا العميل',
  detach: 'أضفه كعميل جديد بدلاً من ذلك',
  complaints: 'الشكاوى',
  complaintsOpen: '{n} مفتوحة',
  complaintsNone: 'لا توجد شكاوى.',
  complaintsSeeAll: 'عرض الكل',
  newComplaint: 'سجّل شكوى',
  invalidEmail: 'أدخل بريدًا إلكترونيًا صحيحًا.',
};

export const b56: Localized<B56> = { en, ta, hi, ar };

export const CLIENT_CATEGORIES = [
  'plumbing',
  'electrical',
  'civil',
  'interiors',
  'maintenance',
  'other',
] as const;

/** Category key to its label; values saved by older clients show as stored. */
export function categoryLabel(s: B56, category: string): string {
  const known: Record<string, string> = {
    plumbing: s.catPlumbing,
    electrical: s.catElectrical,
    civil: s.catCivil,
    interiors: s.catInteriors,
    maintenance: s.catMaintenance,
    other: s.catOther,
  };
  return known[category] ?? category;
}
