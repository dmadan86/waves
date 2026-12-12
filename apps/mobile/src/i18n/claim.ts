/** Copy for Work claims: pick work expenses and make one PDF with the bills, place and time. */
import type { PluralForms } from './index';

export interface ClaimStrings {
  title: string;
  /** Under the title: what this screen does. */
  hint: string;
  periodToday: string;
  periodWeek: string;
  periodMonth: string;
  periodAll: string;
  workOnly: string;
  expenses: string;
  /** {n} */
  selected: PluralForms;
  emptyTitle: string;
  emptyBody: string;
  employer: string;
  employerPlaceholder: string;
  photos: string;
  makePdf: string;
  name: string;
  namePlaceholder: string;
  periodPick: string;
  from: string;
  to: string;
  template: string;
  templateClassic: string;
  templateCompact: string;
  templateModern: string;
  logo: string;
  addLogo: string;
  removeLogo: string;
  companyTemplate: string;
  companyTemplateHint: string;
  companyDefault: string;
  /** {name} */
  alsoIn: string;
  fileName: string;
  print: string;
  addPlace: string;
  placeFor: string;
  noBill: string;
  failed: string;
  claimant: string;
  /** PDF words. */
  pdf: {
    title: string;
    claimant: string;
    employer: string;
    period: string;
    reference: string;
    generatedOn: string;
    date: string;
    time: string;
    description: string;
    category: string;
    place: string;
    amount: string;
    bill: string;
    yes: string;
    no: string;
    total: string;
    noBill: string;
    noPlace: string;
    billPages: string;
    employeeSignature: string;
    approvedBy: string;
    signedOn: string;
    generatedWith: string;
    /** {n} */
    photoCount: PluralForms;
  };
}

export const claimEn: ClaimStrings = {
  name: 'Claim name (optional)',
  namePlaceholder: 'e.g. Chennai trip',
  periodPick: 'Pick dates',
  from: 'From',
  to: 'To',
  template: 'Layout',
  templateClassic: 'Classic',
  templateCompact: 'Compact',
  templateModern: 'Modern',
  logo: 'Logo',
  addLogo: 'Add logo',
  removeLogo: 'Remove logo',
  companyTemplate: 'Claim PDF layout',
  companyTemplateHint: 'Every claim made in this company uses this layout and your logo.',
  companyDefault: 'Set by your company',
  alsoIn: 'Also in: {name}',
  fileName: 'Expense claim',
  title: 'Work claims',
  hint: 'Pick dates or tap the expenses to claim, then make one PDF with the bills.',
  periodToday: 'Today',
  periodWeek: 'This week',
  periodMonth: 'This month',
  periodAll: 'All',
  workOnly: 'Work claims only',
  expenses: 'Expenses',
  selected: { one: '{n} selected', other: '{n} selected' },
  emptyTitle: 'No expenses here',
  emptyBody: 'Turn on Work claim when you add an expense, and it shows up here.',
  employer: 'Employer (optional)',
  employerPlaceholder: 'Company name',
  photos: 'Include bill photos',
  makePdf: 'Make claim',
  print: 'Print',
  addPlace: 'Add place',
  placeFor: 'Place',
  noBill: 'No bill',
  failed: 'Could not make the PDF. Try again.',
  claimant: 'Name on the claim',
  pdf: {
    title: 'Expense claim',
    claimant: 'Claimant',
    employer: 'Employer',
    period: 'Period',
    reference: 'Claim no.',
    generatedOn: 'Generated on',
    date: 'Date',
    time: 'Time',
    description: 'Description',
    category: 'Category',
    place: 'Place',
    amount: 'Amount',
    bill: 'Bill',
    yes: 'Yes',
    no: 'No',
    total: 'Total',
    noBill: 'No bill',
    noPlace: 'No place',
    billPages: 'Bills',
    employeeSignature: 'Employee',
    approvedBy: 'Approved by',
    signedOn: 'Date',
    generatedWith: 'Generated with Waves',
    photoCount: { one: '{n} photo', other: '{n} photos' },
  },
};

export const claimTa: ClaimStrings = {
  name: 'கோரிக்கை பெயர் (விருப்பம்)',
  namePlaceholder: 'எ.கா. சென்னை பயணம்',
  periodPick: 'தேதிகளைத் தேர்ந்தெடு',
  from: 'முதல்',
  to: 'வரை',
  template: 'அமைப்பு',
  templateClassic: 'கிளாசிக்',
  templateCompact: 'சுருக்கம்',
  templateModern: 'நவீனம்',
  logo: 'லோகோ',
  addLogo: 'லோகோ சேர்',
  removeLogo: 'லோகோவை நீக்கு',
  companyTemplate: 'கோரிக்கை PDF அமைப்பு',
  companyTemplateHint:
    'இந்த நிறுவனத்தில் உருவாக்கும் ஒவ்வொரு கோரிக்கையும் இந்த அமைப்பையும் லோகோவையும் பயன்படுத்தும்.',
  companyDefault: 'உங்கள் நிறுவனம் அமைத்தது',
  alsoIn: 'இதிலும்: {name}',
  fileName: 'செலவு கோரிக்கை',
  title: 'பணி கோரிக்கைகள்',
  hint: 'கோர வேண்டிய செலவுகளைத் தேர்ந்தெடுத்து, பில்களுடன் ஒரு PDF உருவாக்குங்கள்.',
  periodToday: 'இன்று',
  periodWeek: 'இந்த வாரம்',
  periodMonth: 'இந்த மாதம்',
  periodAll: 'அனைத்தும்',
  workOnly: 'பணி செலவுகள் மட்டும்',
  expenses: 'செலவுகள்',
  selected: { other: '{n} தேர்வு' },
  emptyTitle: 'செலவுகள் இல்லை',
  emptyBody: 'செலவைச் சேர்க்கும்போது பணி செலவு என்பதை இயக்குங்கள்; அது இங்கே தெரியும்.',
  employer: 'நிறுவனம் (விருப்பம்)',
  employerPlaceholder: 'நிறுவனத்தின் பெயர்',
  photos: 'பில் படங்களைச் சேர்',
  makePdf: 'கோரிக்கை உருவாக்கு',
  print: 'அச்சிடு',
  addPlace: 'இடம் சேர்',
  placeFor: 'இடம்',
  noBill: 'பில் இல்லை',
  failed: 'PDF உருவாக்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்.',
  claimant: 'கோரிக்கையில் பெயர்',
  pdf: {
    title: 'செலவு கோரிக்கை',
    claimant: 'கோருபவர்',
    employer: 'நிறுவனம்',
    period: 'காலம்',
    reference: 'கோரிக்கை எண்',
    generatedOn: 'உருவாக்கிய தேதி',
    date: 'தேதி',
    time: 'நேரம்',
    description: 'விவரம்',
    category: 'வகை',
    place: 'இடம்',
    amount: 'தொகை',
    bill: 'பில்',
    yes: 'ஆம்',
    no: 'இல்லை',
    total: 'மொத்தம்',
    noBill: 'பில் இல்லை',
    noPlace: 'இடம் இல்லை',
    billPages: 'பில்கள்',
    employeeSignature: 'ஊழியர்',
    approvedBy: 'அங்கீகரித்தவர்',
    signedOn: 'தேதி',
    generatedWith: 'Waves மூலம் உருவாக்கப்பட்டது',
    photoCount: { other: '{n} படங்கள்' },
  },
};

export const claimHi: ClaimStrings = {
  name: 'क्लेम का नाम (वैकल्पिक)',
  namePlaceholder: 'जैसे चेन्नई यात्रा',
  periodPick: 'तारीख़ें चुनें',
  from: 'से',
  to: 'तक',
  template: 'लेआउट',
  templateClassic: 'क्लासिक',
  templateCompact: 'कॉम्पैक्ट',
  templateModern: 'मॉडर्न',
  logo: 'लोगो',
  addLogo: 'लोगो जोड़ें',
  removeLogo: 'लोगो हटाएँ',
  companyTemplate: 'क्लेम PDF लेआउट',
  companyTemplateHint: 'इस कंपनी में बना हर क्लेम यही लेआउट और आपका लोगो इस्तेमाल करेगा।',
  companyDefault: 'आपकी कंपनी ने तय किया',
  alsoIn: 'इसमें भी: {name}',
  fileName: 'खर्च क्लेम',
  title: 'काम के क्लेम',
  hint: 'क्लेम करने वाले खर्च चुनें, फिर बिलों के साथ एक PDF बनाएँ।',
  periodToday: 'आज',
  periodWeek: 'इस हफ़्ते',
  periodMonth: 'इस महीने',
  periodAll: 'सभी',
  workOnly: 'सिर्फ़ काम के खर्च',
  expenses: 'खर्च',
  selected: { other: '{n} चुने गए' },
  emptyTitle: 'यहाँ कोई खर्च नहीं',
  emptyBody: 'खर्च जोड़ते समय काम का खर्च चालू करें, वह यहाँ दिखेगा।',
  employer: 'नियोक्ता (वैकल्पिक)',
  employerPlaceholder: 'कंपनी का नाम',
  photos: 'बिल की फ़ोटो जोड़ें',
  makePdf: 'क्लेम बनाएँ',
  print: 'प्रिंट',
  addPlace: 'जगह जोड़ें',
  placeFor: 'जगह',
  noBill: 'बिल नहीं',
  failed: 'PDF नहीं बन सका। फिर कोशिश करें।',
  claimant: 'क्लेम पर नाम',
  pdf: {
    title: 'खर्च क्लेम',
    claimant: 'क्लेम करने वाला',
    employer: 'नियोक्ता',
    period: 'अवधि',
    reference: 'क्लेम नं.',
    generatedOn: 'बनाने की तारीख़',
    date: 'तारीख़',
    time: 'समय',
    description: 'विवरण',
    category: 'श्रेणी',
    place: 'जगह',
    amount: 'रकम',
    bill: 'बिल',
    yes: 'हाँ',
    no: 'नहीं',
    total: 'कुल',
    noBill: 'बिल नहीं',
    noPlace: 'जगह नहीं',
    billPages: 'बिल',
    employeeSignature: 'कर्मचारी',
    approvedBy: 'स्वीकृत करने वाला',
    signedOn: 'तारीख़',
    generatedWith: 'Waves से बनाया गया',
    photoCount: { other: '{n} फ़ोटो' },
  },
};

export const claimAr: ClaimStrings = {
  name: 'اسم المطالبة (اختياري)',
  namePlaceholder: 'مثل: رحلة تشيناي',
  periodPick: 'اختر التواريخ',
  from: 'من',
  to: 'إلى',
  template: 'التصميم',
  templateClassic: 'كلاسيكي',
  templateCompact: 'مضغوط',
  templateModern: 'عصري',
  logo: 'الشعار',
  addLogo: 'إضافة شعار',
  removeLogo: 'إزالة الشعار',
  companyTemplate: 'تصميم ملف المطالبة',
  companyTemplateHint: 'كل مطالبة في هذه الشركة تستخدم هذا التصميم وشعارك.',
  companyDefault: 'حددته شركتك',
  alsoIn: 'أيضًا في: {name}',
  fileName: 'مطالبة بمصروفات',
  title: 'مطالبات العمل',
  hint: 'اختر المصروفات المراد المطالبة بها، ثم أنشئ ملف PDF واحدًا مع الفواتير.',
  periodToday: 'اليوم',
  periodWeek: 'هذا الأسبوع',
  periodMonth: 'هذا الشهر',
  periodAll: 'الكل',
  workOnly: 'مصروفات العمل فقط',
  expenses: 'المصروفات',
  selected: { other: 'تم اختيار {n}' },
  emptyTitle: 'لا توجد مصروفات هنا',
  emptyBody: 'فعّل «مصروف عمل» عند إضافة مصروف وسيظهر هنا.',
  employer: 'جهة العمل (اختياري)',
  employerPlaceholder: 'اسم الشركة',
  photos: 'تضمين صور الفواتير',
  makePdf: 'إنشاء مطالبة',
  print: 'طباعة',
  addPlace: 'إضافة مكان',
  placeFor: 'المكان',
  noBill: 'بلا فاتورة',
  failed: 'تعذّر إنشاء الملف. حاول مرة أخرى.',
  claimant: 'الاسم في المطالبة',
  pdf: {
    title: 'مطالبة بمصروفات',
    claimant: 'مقدّم المطالبة',
    employer: 'جهة العمل',
    period: 'الفترة',
    reference: 'رقم المطالبة',
    generatedOn: 'تاريخ الإنشاء',
    date: 'التاريخ',
    time: 'الوقت',
    description: 'الوصف',
    category: 'الفئة',
    place: 'المكان',
    amount: 'المبلغ',
    bill: 'الفاتورة',
    yes: 'نعم',
    no: 'لا',
    total: 'الإجمالي',
    noBill: 'بلا فاتورة',
    noPlace: 'بلا مكان',
    billPages: 'الفواتير',
    employeeSignature: 'الموظف',
    approvedBy: 'اعتمدها',
    signedOn: 'التاريخ',
    generatedWith: 'أُنشئ بواسطة Waves',
    photoCount: { other: '{n} صور' },
  },
};
