/**
 * Copy for the Personal tools: the Subscriptions view, exporting the shown transactions, the
 * Transactions filter sheet and multi-select. Shared by Family and Couple spaces.
 */

import type { PluralForms } from './index';

export interface PersonalToolStrings {
  subs: {
    title: string;
    /** Under the Recurring list: where Subscriptions opens from. */
    link: string;
    /** {amount} */
    perMonth: string;
    /** {n} */
    found: string;
    /** {amount} */
    around: string;
    /** {date} */
    next: string;
    notOne: string;
    emptyTitle: string;
    emptyBody: string;
    /** The hint under the list. */
    hint: string;
  };
  exportTx: {
    action: string;
    title: string;
    /** {n} */
    body: PluralForms;
    csv: string;
    pdf: string;
    nothing: string;
    pdfTitle: string;
    generatedOn: string;
    date: string;
    type: string;
    amount: string;
    currency: string;
    category: string;
    note: string;
    method: string;
    reimbursable: string;
    income: string;
    expense: string;
    yes: string;
  };
  filters: {
    title: string;
    method: string;
    amount: string;
    min: string;
    max: string;
    reimbursable: string;
    receipt: string;
    openLabel: string;
  };
  select: {
    start: string;
    /** {n} */
    selected: string;
    changeCategory: string;
    category: string;
    /** {n} */
    deleted: string;
    /** {n} */
    updated: string;
    cancel: string;
  };
}

export const personalToolsEn: PersonalToolStrings = {
  subs: {
    title: 'Subscriptions',
    link: 'Subscriptions',
    perMonth: '{amount} a month',
    found: '{n} found in your entries',
    around: 'about {amount}',
    next: 'Next {date}',
    notOne: 'Not a subscription',
    emptyTitle: 'No repeat payments found yet',
    emptyBody:
      'Add a shop or service name as the note on your entries. Payments that come round again show up here.',
    hint: 'Found from your own entries. Hide any that are not subscriptions.',
  },
  exportTx: {
    action: 'Export',
    title: 'Export transactions',
    body: {
      one: 'The 1 entry on this screen, as a file you can share.',
      other: 'The {n} entries on this screen, as a file you can share.',
    },
    csv: 'Spreadsheet (CSV)',
    pdf: 'PDF',
    nothing: 'Nothing to export',
    pdfTitle: 'Transactions',
    generatedOn: 'Generated',
    date: 'Date',
    type: 'Type',
    amount: 'Amount',
    currency: 'Currency',
    category: 'Category',
    note: 'Note',
    method: 'Payment method',
    reimbursable: 'Reimbursable',
    income: 'Income',
    expense: 'Expense',
    yes: 'Yes',
  },
  filters: {
    title: 'Filter',
    method: 'Payment method',
    amount: 'Amount',
    min: 'From',
    max: 'To',
    reimbursable: 'Reimbursable only',
    receipt: 'Has a receipt',
    openLabel: 'Filter transactions',
  },
  select: {
    start: 'Select',
    selected: '{n} selected',
    changeCategory: 'Change category',
    category: 'Category',
    deleted: 'Deleted {n}',
    updated: 'Changed {n}',
    cancel: 'Done',
  },
};

export const personalToolsTa: PersonalToolStrings = {
  subs: {
    title: 'சந்தாக்கள்',
    link: 'சந்தாக்கள்',
    perMonth: 'மாதம் {amount}',
    found: 'உங்கள் பதிவுகளில் {n} கிடைத்தன',
    around: 'சுமார் {amount}',
    next: 'அடுத்தது {date}',
    notOne: 'இது சந்தா அல்ல',
    emptyTitle: 'இன்னும் மீண்டும் வரும் கட்டணங்கள் இல்லை',
    emptyBody:
      'உங்கள் பதிவுகளின் குறிப்பில் கடை அல்லது சேவையின் பெயரைச் சேருங்கள். மீண்டும் மீண்டும் வரும் கட்டணங்கள் இங்கே தெரியும்.',
    hint: 'உங்கள் பதிவுகளிலிருந்து கண்டறியப்பட்டவை. சந்தா இல்லாதவற்றை மறைக்கலாம்.',
  },
  exportTx: {
    action: 'ஏற்றுமதி',
    title: 'பரிவர்த்தனைகளை ஏற்றுமதி செய்',
    body: {
      one: 'இந்தத் திரையில் உள்ள 1 பதிவு, பகிரக்கூடிய கோப்பாக.',
      other: 'இந்தத் திரையில் உள்ள {n} பதிவுகள், பகிரக்கூடிய கோப்பாக.',
    },
    csv: 'விரிதாள் (CSV)',
    pdf: 'PDF',
    nothing: 'ஏற்றுமதி செய்ய எதுவும் இல்லை',
    pdfTitle: 'பரிவர்த்தனைகள்',
    generatedOn: 'உருவாக்கியது',
    date: 'தேதி',
    type: 'வகை',
    amount: 'தொகை',
    currency: 'நாணயம்',
    category: 'வகைப்பாடு',
    note: 'குறிப்பு',
    method: 'செலுத்தும் முறை',
    reimbursable: 'திரும்பப் பெறத்தக்கது',
    income: 'வரவு',
    expense: 'செலவு',
    yes: 'ஆம்',
  },
  filters: {
    title: 'வடிகட்டு',
    method: 'செலுத்தும் முறை',
    amount: 'தொகை',
    min: 'இருந்து',
    max: 'வரை',
    reimbursable: 'திரும்பப் பெறத்தக்கவை மட்டும்',
    receipt: 'ரசீது உள்ளவை',
    openLabel: 'பரிவர்த்தனைகளை வடிகட்டு',
  },
  select: {
    start: 'தேர்ந்தெடு',
    selected: '{n} தேர்ந்தெடுக்கப்பட்டவை',
    changeCategory: 'வகையை மாற்று',
    category: 'வகை',
    deleted: '{n} நீக்கப்பட்டன',
    updated: '{n} மாற்றப்பட்டன',
    cancel: 'முடிந்தது',
  },
};

export const personalToolsHi: PersonalToolStrings = {
  subs: {
    title: 'सब्सक्रिप्शन',
    link: 'सब्सक्रिप्शन',
    perMonth: '{amount} प्रति माह',
    found: 'आपकी प्रविष्टियों में {n} मिले',
    around: 'लगभग {amount}',
    next: 'अगला {date}',
    notOne: 'यह सब्सक्रिप्शन नहीं है',
    emptyTitle: 'अभी कोई दोहराया जाने वाला भुगतान नहीं मिला',
    emptyBody: 'अपनी प्रविष्टियों के नोट में दुकान या सेवा का नाम लिखें। बार-बार होने वाले भुगतान यहाँ दिखेंगे।',
    hint: 'आपकी अपनी प्रविष्टियों से मिले हैं। जो सब्सक्रिप्शन नहीं हैं उन्हें छिपा दें।',
  },
  exportTx: {
    action: 'निर्यात',
    title: 'लेन-देन निर्यात करें',
    body: {
      one: 'इस स्क्रीन की 1 प्रविष्टि, साझा करने लायक फ़ाइल के रूप में।',
      other: 'इस स्क्रीन की {n} प्रविष्टियाँ, साझा करने लायक फ़ाइल के रूप में।',
    },
    csv: 'स्प्रेडशीट (CSV)',
    pdf: 'PDF',
    nothing: 'निर्यात करने के लिए कुछ नहीं',
    pdfTitle: 'लेन-देन',
    generatedOn: 'बनाया गया',
    date: 'तारीख़',
    type: 'प्रकार',
    amount: 'राशि',
    currency: 'मुद्रा',
    category: 'श्रेणी',
    note: 'नोट',
    method: 'भुगतान का तरीका',
    reimbursable: 'वापसी योग्य',
    income: 'आय',
    expense: 'खर्च',
    yes: 'हाँ',
  },
  filters: {
    title: 'फ़िल्टर',
    method: 'भुगतान का तरीका',
    amount: 'राशि',
    min: 'से',
    max: 'तक',
    reimbursable: 'सिर्फ़ वापसी योग्य',
    receipt: 'रसीद है',
    openLabel: 'लेन-देन फ़िल्टर करें',
  },
  select: {
    start: 'चुनें',
    selected: '{n} चुने गए',
    changeCategory: 'श्रेणी बदलें',
    category: 'श्रेणी',
    deleted: '{n} हटाए गए',
    updated: '{n} बदले गए',
    cancel: 'हो गया',
  },
};

export const personalToolsAr: PersonalToolStrings = {
  subs: {
    title: 'الاشتراكات',
    link: 'الاشتراكات',
    perMonth: '{amount} شهريًا',
    found: 'تم العثور على {n} في قيودك',
    around: 'حوالي {amount}',
    next: 'التالي {date}',
    notOne: 'ليس اشتراكًا',
    emptyTitle: 'لا توجد مدفوعات متكررة بعد',
    emptyBody: 'اكتب اسم المتجر أو الخدمة في ملاحظة القيد. المدفوعات التي تتكرر تظهر هنا.',
    hint: 'مستخرجة من قيودك أنت. أخفِ ما ليس اشتراكًا.',
  },
  exportTx: {
    action: 'تصدير',
    title: 'تصدير المعاملات',
    body: {
      one: 'القيد الواحد في هذه الشاشة، كملف يمكن مشاركته.',
      two: 'القيدان في هذه الشاشة، كملف يمكن مشاركته.',
      other: 'القيود الـ {n} في هذه الشاشة، كملف يمكن مشاركته.',
    },
    csv: 'جدول بيانات (CSV)',
    pdf: 'PDF',
    nothing: 'لا شيء للتصدير',
    pdfTitle: 'المعاملات',
    generatedOn: 'أُنشئ في',
    date: 'التاريخ',
    type: 'النوع',
    amount: 'المبلغ',
    currency: 'العملة',
    category: 'الفئة',
    note: 'ملاحظة',
    method: 'طريقة الدفع',
    reimbursable: 'قابل للاسترداد',
    income: 'دخل',
    expense: 'مصروف',
    yes: 'نعم',
  },
  filters: {
    title: 'تصفية',
    method: 'طريقة الدفع',
    amount: 'المبلغ',
    min: 'من',
    max: 'إلى',
    reimbursable: 'القابل للاسترداد فقط',
    receipt: 'لديه إيصال',
    openLabel: 'تصفية المعاملات',
  },
  select: {
    start: 'تحديد',
    selected: 'تم تحديد {n}',
    changeCategory: 'تغيير الفئة',
    category: 'الفئة',
    deleted: 'تم حذف {n}',
    updated: 'تم تغيير {n}',
    cancel: 'تم',
  },
};
