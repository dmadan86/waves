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
  mmImport: MmImportStrings;
}

/** Importing history from Realbyte's Money Manager (.xlsx). */
export interface MmImportStrings {
  /** The ⋮ menu and settings row. */
  menu: string;
  menuHint: string;
  title: string;
  intro: string;
  /** How to get the file out of Money Manager. */
  howTitle: string;
  howSteps: string;
  privacy: string;
  pick: string;
  reading: string;
  errUnreadable: string;
  errTooLarge: string;
  errEmpty: string;
  /** {max} */
  errTooManyRows: string;
  errLayout: string;
  errNothing: string;
  previewTitle: string;
  expenses: PluralForms;
  incomes: PluralForms;
  transfers: PluralForms;
  transfersNote: string;
  unrecognised: PluralForms;
  unrecognisedNote: string;
  /** {from} {to} */
  dateRange: string;
  spent: string;
  earned: string;
  /** {code} */
  currencyNote: string;
  dateOrderNote: string;
  next: string;
  pickAnother: string;
  mapTitle: string;
  mapIntro: string;
  spendingSection: string;
  incomeSection: string;
  noCategory: string;
  skip: string;
  skipRows: string;
  newCategory: string;
  /** {name} */
  newCategoryHint: string;
  entries: PluralForms;
  importing: PluralForms;
  skipping: PluralForms;
  importButton: string;
  back: string;
  importingTitle: string;
  /** {done} {total} */
  progress: string;
  keepOpen: string;
  cancel: string;
  doneTitle: string;
  doneAdded: PluralForms;
  doneAlready: PluralForms;
  doneCancelled: string;
  doneSyncNote: string;
  openLedger: string;
  undo: string;
  undoTitle: string;
  undoBody: PluralForms;
  undoConfirm: string;
  undoing: string;
  undone: PluralForms;
  /** {date} */
  lastImport: string;
  failed: string;
}

export const mmImportEn: MmImportStrings = {
  menu: 'Import from Money Manager',
  menuHint: 'Bring your history in from the Money Manager app’s Excel export',
  title: 'Import from Money Manager',
  intro:
    'Bring your expenses and income from Money Manager into your private ledger. Everything is read on this phone.',
  howTitle: 'Getting the file',
  howSteps:
    'In Money Manager, open Settings › Backup & Restore › Export to Excel, then save or share the .xlsx file to this phone.',
  privacy:
    'The file never leaves your phone. Your entries sync to your account like any you add by hand.',
  pick: 'Choose the Excel file',
  reading: 'Reading your file…',
  errUnreadable: 'That file could not be read. Choose the .xlsx file Money Manager exported.',
  errTooLarge: 'That file is too large to import.',
  errEmpty: 'That file is empty.',
  errTooManyRows:
    'That file has more than {max} entries. Export a shorter period and import it in parts.',
  errLayout:
    'This does not look like a Money Manager export. Export again with Export to Excel and choose that file.',
  errNothing: 'There are no expenses or income in this file to import.',
  previewTitle: 'In this file',
  expenses: { one: '{n} expense', other: '{n} expenses' },
  incomes: { one: '{n} income entry', other: '{n} income entries' },
  transfers: { one: '{n} transfer skipped', other: '{n} transfers skipped' },
  transfersNote:
    'Moving money between your own accounts is not spending or income, so transfers are left out.',
  unrecognised: { one: '{n} row not recognised', other: '{n} rows not recognised' },
  unrecognisedNote: 'Rows whose type, date or amount could not be read are left out.',
  dateRange: '{from} to {to}',
  spent: 'Spent',
  earned: 'Earned',
  currencyNote: 'Amounts are imported in {code}, the main currency of your Money Manager.',
  dateOrderNote:
    'Some dates could be read either way round; they were read the way your region writes them.',
  next: 'Choose categories',
  pickAnother: 'Choose another file',
  mapTitle: 'Match categories',
  mapIntro:
    'Each Money Manager category goes into one of yours. Subcategories are kept in the note.',
  spendingSection: 'Spending',
  incomeSection: 'Income',
  noCategory: 'No category',
  skip: 'Don’t import',
  skipRows: 'Leave these entries out',
  newCategory: 'New category',
  newCategoryHint: 'Create “{name}”',
  entries: { one: '{n} entry', other: '{n} entries' },
  importing: { one: 'Importing {n} entry', other: 'Importing {n} entries' },
  skipping: { one: '{n} left out', other: '{n} left out' },
  importButton: 'Import',
  back: 'Back',
  importingTitle: 'Importing…',
  progress: '{done} of {total}',
  keepOpen: 'Keep this screen open until it finishes.',
  cancel: 'Stop',
  doneTitle: 'Import finished',
  doneAdded: { one: '{n} entry added', other: '{n} entries added' },
  doneAlready: {
    one: '{n} was already in your ledger',
    other: '{n} were already in your ledger',
  },
  doneCancelled:
    'Stopped before the end. Importing the same file again picks up where it left off.',
  doneSyncNote: 'They are saved on this phone and sync to your account in the background.',
  openLedger: 'Open my ledger',
  undo: 'Undo this import',
  undoTitle: 'Undo this import?',
  undoBody: {
    one: 'This deletes the {n} entry the import added. Nothing else changes.',
    other: 'This deletes the {n} entries the import added. Nothing else changes.',
  },
  undoConfirm: 'Delete them',
  undoing: 'Undoing…',
  undone: { one: '{n} entry removed', other: '{n} entries removed' },
  lastImport: 'Last import: {date}',
  failed: 'The import stopped. What was already added is saved; try again to add the rest.',
};

export const mmImportTa: MmImportStrings = {
  menu: 'Money Manager-இலிருந்து இறக்கு',
  menuHint: 'Money Manager செயலியின் Excel ஏற்றுமதியிலிருந்து உங்கள் வரலாற்றைக் கொண்டு வாருங்கள்',
  title: 'Money Manager-இலிருந்து இறக்கு',
  intro:
    'Money Manager-இல் உள்ள உங்கள் செலவுகளையும் வருமானத்தையும் உங்கள் தனிப்பட்ட கணக்கேட்டுக்குக் கொண்டு வாருங்கள். அனைத்தும் இந்தத் தொலைபேசியிலேயே படிக்கப்படும்.',
  howTitle: 'கோப்பைப் பெறுவது',
  howSteps:
    'Money Manager-இல் Settings › Backup & Restore › Export to Excel திறந்து, .xlsx கோப்பை இந்தத் தொலைபேசியில் சேமிக்கவும் அல்லது பகிரவும்.',
  privacy:
    'கோப்பு உங்கள் தொலைபேசியை விட்டு வெளியேறாது. நீங்களே சேர்க்கும் பதிவுகள் போலவே இவையும் உங்கள் கணக்குடன் ஒத்திசையும்.',
  pick: 'Excel கோப்பைத் தேர்ந்தெடுக்கவும்',
  reading: 'உங்கள் கோப்பு படிக்கப்படுகிறது…',
  errUnreadable:
    'அந்தக் கோப்பைப் படிக்க முடியவில்லை. Money Manager ஏற்றுமதி செய்த .xlsx கோப்பைத் தேர்ந்தெடுக்கவும்.',
  errTooLarge: 'அந்தக் கோப்பு இறக்குவதற்கு மிகப் பெரியது.',
  errEmpty: 'அந்தக் கோப்பு காலியாக உள்ளது.',
  errTooManyRows:
    'அந்தக் கோப்பில் {max} பதிவுகளுக்கு மேல் உள்ளன. குறுகிய காலத்தை ஏற்றுமதி செய்து பகுதிகளாக இறக்கவும்.',
  errLayout:
    'இது Money Manager ஏற்றுமதி போலத் தெரியவில்லை. Export to Excel மூலம் மீண்டும் ஏற்றுமதி செய்து அந்தக் கோப்பைத் தேர்ந்தெடுக்கவும்.',
  errNothing: 'இந்தக் கோப்பில் இறக்குவதற்குச் செலவுகளோ வருமானமோ இல்லை.',
  previewTitle: 'இந்தக் கோப்பில்',
  expenses: { one: '{n} செலவு', other: '{n} செலவுகள்' },
  incomes: { one: '{n} வருமானப் பதிவு', other: '{n} வருமானப் பதிவுகள்' },
  transfers: { one: '{n} பரிமாற்றம் தவிர்க்கப்பட்டது', other: '{n} பரிமாற்றங்கள் தவிர்க்கப்பட்டன' },
  transfersNote:
    'உங்கள் சொந்தக் கணக்குகளுக்கு இடையே பணத்தை நகர்த்துவது செலவோ வருமானமோ அல்ல, எனவே பரிமாற்றங்கள் விடப்படுகின்றன.',
  unrecognised: { one: '{n} வரிசை அடையாளம் காணப்படவில்லை', other: '{n} வரிசைகள் அடையாளம் காணப்படவில்லை' },
  unrecognisedNote: 'வகை, தேதி அல்லது தொகையைப் படிக்க முடியாத வரிசைகள் விடப்படுகின்றன.',
  dateRange: '{from} முதல் {to} வரை',
  spent: 'செலவு',
  earned: 'வருமானம்',
  currencyNote: 'தொகைகள் {code} இல் இறக்கப்படுகின்றன, இது உங்கள் Money Manager-இன் முதன்மை நாணயம்.',
  dateOrderNote: 'சில தேதிகளை இரண்டு விதமாகவும் படிக்கலாம்; உங்கள் பகுதியில் எழுதும் முறைப்படி படிக்கப்பட்டன.',
  next: 'வகைகளைத் தேர்ந்தெடுக்கவும்',
  pickAnother: 'வேறு கோப்பைத் தேர்ந்தெடுக்கவும்',
  mapTitle: 'வகைகளைப் பொருத்தவும்',
  mapIntro:
    'ஒவ்வொரு Money Manager வகையும் உங்கள் வகைகளில் ஒன்றுக்குச் செல்லும். துணை வகைகள் குறிப்பில் வைக்கப்படும்.',
  spendingSection: 'செலவுகள்',
  incomeSection: 'வருமானம்',
  noCategory: 'வகை இல்லை',
  skip: 'இறக்க வேண்டாம்',
  skipRows: 'இந்தப் பதிவுகளை விட்டுவிடு',
  newCategory: 'புதிய வகை',
  newCategoryHint: '“{name}” உருவாக்கு',
  entries: { one: '{n} பதிவு', other: '{n} பதிவுகள்' },
  importing: { one: '{n} பதிவு இறக்கப்படும்', other: '{n} பதிவுகள் இறக்கப்படும்' },
  skipping: { one: '{n} விடப்பட்டது', other: '{n} விடப்பட்டன' },
  importButton: 'இறக்கு',
  back: 'பின்செல்',
  importingTitle: 'இறக்கப்படுகிறது…',
  progress: '{total} இல் {done}',
  keepOpen: 'முடியும் வரை இந்தத் திரையைத் திறந்தே வைக்கவும்.',
  cancel: 'நிறுத்து',
  doneTitle: 'இறக்குதல் முடிந்தது',
  doneAdded: { one: '{n} பதிவு சேர்க்கப்பட்டது', other: '{n} பதிவுகள் சேர்க்கப்பட்டன' },
  doneAlready: {
    one: '{n} ஏற்கனவே உங்கள் கணக்கேட்டில் இருந்தது',
    other: '{n} ஏற்கனவே உங்கள் கணக்கேட்டில் இருந்தன',
  },
  doneCancelled: 'முடிவதற்கு முன் நிறுத்தப்பட்டது. அதே கோப்பை மீண்டும் இறக்கினால் விட்ட இடத்திலிருந்து தொடரும்.',
  doneSyncNote: 'இவை இந்தத் தொலைபேசியில் சேமிக்கப்பட்டுள்ளன, பின்னணியில் உங்கள் கணக்குடன் ஒத்திசையும்.',
  openLedger: 'என் கணக்கேட்டைத் திற',
  undo: 'இந்த இறக்குதலைச் செயல்தவிர்',
  undoTitle: 'இந்த இறக்குதலைச் செயல்தவிர்க்கவா?',
  undoBody: {
    one: 'இறக்குதல் சேர்த்த {n} பதிவை இது நீக்கும். வேறு எதுவும் மாறாது.',
    other: 'இறக்குதல் சேர்த்த {n} பதிவுகளை இது நீக்கும். வேறு எதுவும் மாறாது.',
  },
  undoConfirm: 'அவற்றை நீக்கு',
  undoing: 'செயல்தவிர்க்கப்படுகிறது…',
  undone: { one: '{n} பதிவு நீக்கப்பட்டது', other: '{n} பதிவுகள் நீக்கப்பட்டன' },
  lastImport: 'கடைசி இறக்குதல்: {date}',
  failed: 'இறக்குதல் நின்றுவிட்டது. ஏற்கனவே சேர்க்கப்பட்டவை சேமிக்கப்பட்டுள்ளன; மீதியைச் சேர்க்க மீண்டும் முயலவும்.',
};

export const mmImportHi: MmImportStrings = {
  menu: 'Money Manager से इम्पोर्ट करें',
  menuHint: 'Money Manager ऐप के Excel एक्सपोर्ट से अपना पुराना हिसाब लाएँ',
  title: 'Money Manager से इम्पोर्ट करें',
  intro: 'Money Manager से अपने खर्च और आमदनी अपने निजी खाते में लाएँ। सब कुछ इसी फ़ोन पर पढ़ा जाता है।',
  howTitle: 'फ़ाइल कैसे पाएँ',
  howSteps:
    'Money Manager में Settings › Backup & Restore › Export to Excel खोलें, फिर .xlsx फ़ाइल को इस फ़ोन पर सेव या शेयर करें।',
  privacy:
    'फ़ाइल आपके फ़ोन से बाहर नहीं जाती। आपकी एंट्रियाँ हाथ से जोड़ी गई एंट्रियों की तरह ही आपके खाते से सिंक होती हैं।',
  pick: 'Excel फ़ाइल चुनें',
  reading: 'आपकी फ़ाइल पढ़ी जा रही है…',
  errUnreadable: 'वह फ़ाइल पढ़ी नहीं जा सकी। Money Manager से एक्सपोर्ट की गई .xlsx फ़ाइल चुनें।',
  errTooLarge: 'वह फ़ाइल इम्पोर्ट करने के लिए बहुत बड़ी है।',
  errEmpty: 'वह फ़ाइल खाली है।',
  errTooManyRows: 'उस फ़ाइल में {max} से ज़्यादा एंट्रियाँ हैं। छोटी अवधि एक्सपोर्ट करें और हिस्सों में इम्पोर्ट करें।',
  errLayout:
    'यह Money Manager का एक्सपोर्ट नहीं लगता। Export to Excel से दोबारा एक्सपोर्ट करें और वह फ़ाइल चुनें।',
  errNothing: 'इस फ़ाइल में इम्पोर्ट करने के लिए कोई खर्च या आमदनी नहीं है।',
  previewTitle: 'इस फ़ाइल में',
  expenses: { one: '{n} खर्च', other: '{n} खर्च' },
  incomes: { one: '{n} आमदनी एंट्री', other: '{n} आमदनी एंट्रियाँ' },
  transfers: { one: '{n} ट्रांसफ़र छोड़ा गया', other: '{n} ट्रांसफ़र छोड़े गए' },
  transfersNote: 'अपने ही खातों के बीच पैसा भेजना न खर्च है न आमदनी, इसलिए ट्रांसफ़र छोड़ दिए जाते हैं।',
  unrecognised: { one: '{n} पंक्ति पहचानी नहीं गई', other: '{n} पंक्तियाँ पहचानी नहीं गईं' },
  unrecognisedNote: 'जिन पंक्तियों का प्रकार, तारीख या रकम पढ़ी नहीं जा सकी, वे छोड़ दी जाती हैं।',
  dateRange: '{from} से {to} तक',
  spent: 'खर्च',
  earned: 'आमदनी',
  currencyNote: 'रकम {code} में इम्पोर्ट होती है, जो आपके Money Manager की मुख्य मुद्रा है।',
  dateOrderNote: 'कुछ तारीखें दोनों तरह से पढ़ी जा सकती थीं; उन्हें आपके क्षेत्र के तरीके से पढ़ा गया।',
  next: 'श्रेणियाँ चुनें',
  pickAnother: 'दूसरी फ़ाइल चुनें',
  mapTitle: 'श्रेणियाँ मिलाएँ',
  mapIntro: 'Money Manager की हर श्रेणी आपकी किसी एक श्रेणी में जाती है। उप-श्रेणियाँ नोट में रखी जाती हैं।',
  spendingSection: 'खर्च',
  incomeSection: 'आमदनी',
  noCategory: 'कोई श्रेणी नहीं',
  skip: 'इम्पोर्ट न करें',
  skipRows: 'इन एंट्रियों को छोड़ दें',
  newCategory: 'नई श्रेणी',
  newCategoryHint: '“{name}” बनाएँ',
  entries: { one: '{n} एंट्री', other: '{n} एंट्रियाँ' },
  importing: { one: '{n} एंट्री इम्पोर्ट होगी', other: '{n} एंट्रियाँ इम्पोर्ट होंगी' },
  skipping: { one: '{n} छोड़ी गई', other: '{n} छोड़ी गईं' },
  importButton: 'इम्पोर्ट करें',
  back: 'वापस',
  importingTitle: 'इम्पोर्ट हो रहा है…',
  progress: '{total} में से {done}',
  keepOpen: 'पूरा होने तक यह स्क्रीन खुली रखें।',
  cancel: 'रोकें',
  doneTitle: 'इम्पोर्ट पूरा हुआ',
  doneAdded: { one: '{n} एंट्री जोड़ी गई', other: '{n} एंट्रियाँ जोड़ी गईं' },
  doneAlready: { one: '{n} पहले से आपके खाते में थी', other: '{n} पहले से आपके खाते में थीं' },
  doneCancelled: 'पूरा होने से पहले रोका गया। वही फ़ाइल फिर से इम्पोर्ट करने पर जहाँ रुका था वहीं से आगे बढ़ेगा।',
  doneSyncNote: 'ये इस फ़ोन पर सेव हैं और बैकग्राउंड में आपके खाते से सिंक होंगी।',
  openLedger: 'मेरा खाता खोलें',
  undo: 'यह इम्पोर्ट वापस लें',
  undoTitle: 'यह इम्पोर्ट वापस लें?',
  undoBody: {
    one: 'इससे इम्पोर्ट की जोड़ी गई {n} एंट्री हट जाएगी। और कुछ नहीं बदलेगा।',
    other: 'इससे इम्पोर्ट की जोड़ी गई {n} एंट्रियाँ हट जाएँगी। और कुछ नहीं बदलेगा।',
  },
  undoConfirm: 'उन्हें हटाएँ',
  undoing: 'वापस लिया जा रहा है…',
  undone: { one: '{n} एंट्री हटाई गई', other: '{n} एंट्रियाँ हटाई गईं' },
  lastImport: 'पिछला इम्पोर्ट: {date}',
  failed: 'इम्पोर्ट रुक गया। जो जुड़ चुका है वह सेव है; बाकी जोड़ने के लिए फिर से कोशिश करें।',
};

export const mmImportAr: MmImportStrings = {
  menu: 'الاستيراد من Money Manager',
  menuHint: 'انقل سجلك من ملف Excel الذي يصدّره تطبيق Money Manager',
  title: 'الاستيراد من Money Manager',
  intro: 'انقل مصروفاتك ودخلك من Money Manager إلى دفترك الخاص. تتم قراءة كل شيء على هذا الهاتف.',
  howTitle: 'الحصول على الملف',
  howSteps:
    'في Money Manager افتح Settings › Backup & Restore › Export to Excel، ثم احفظ ملف ‎.xlsx أو شاركه إلى هذا الهاتف.',
  privacy: 'لا يغادر الملف هاتفك. تتم مزامنة قيودك مع حسابك مثل أي قيد تضيفه بنفسك.',
  pick: 'اختر ملف Excel',
  reading: 'جارٍ قراءة ملفك…',
  errUnreadable: 'تعذّرت قراءة هذا الملف. اختر ملف ‎.xlsx الذي صدّره Money Manager.',
  errTooLarge: 'هذا الملف أكبر من أن يُستورد.',
  errEmpty: 'هذا الملف فارغ.',
  errTooManyRows: 'يحتوي هذا الملف على أكثر من {max} قيد. صدّر فترة أقصر واستوردها على أجزاء.',
  errLayout:
    'لا يبدو هذا ملفًا مصدّرًا من Money Manager. صدّر مجددًا باستخدام Export to Excel واختر ذلك الملف.',
  errNothing: 'لا توجد في هذا الملف مصروفات أو دخل لاستيرادها.',
  previewTitle: 'في هذا الملف',
  expenses: { one: 'مصروف واحد', other: '{n} مصروفات' },
  incomes: { one: 'قيد دخل واحد', other: '{n} قيود دخل' },
  transfers: { one: 'تم تخطي تحويل واحد', other: 'تم تخطي {n} تحويلات' },
  transfersNote: 'نقل المال بين حساباتك ليس إنفاقًا ولا دخلًا، لذلك لا تُستورد التحويلات.',
  unrecognised: { one: 'صف واحد غير معروف', other: '{n} صفوف غير معروفة' },
  unrecognisedNote: 'تُستبعد الصفوف التي تعذّرت قراءة نوعها أو تاريخها أو مبلغها.',
  dateRange: 'من {from} إلى {to}',
  spent: 'المصروف',
  earned: 'الدخل',
  currencyNote: 'تُستورد المبالغ بعملة {code}، وهي العملة الرئيسية في Money Manager لديك.',
  dateOrderNote: 'بعض التواريخ يمكن قراءتها بطريقتين؛ وقد قُرئت بالطريقة المعتادة في منطقتك.',
  next: 'اختر الفئات',
  pickAnother: 'اختر ملفًا آخر',
  mapTitle: 'مطابقة الفئات',
  mapIntro: 'تذهب كل فئة من Money Manager إلى إحدى فئاتك. تُحفظ الفئات الفرعية في الملاحظة.',
  spendingSection: 'المصروفات',
  incomeSection: 'الدخل',
  noCategory: 'بلا فئة',
  skip: 'لا تستورد',
  skipRows: 'استبعد هذه القيود',
  newCategory: 'فئة جديدة',
  newCategoryHint: 'أنشئ «{name}»',
  entries: { one: 'قيد واحد', other: '{n} قيود' },
  importing: { one: 'سيُستورد قيد واحد', other: 'سيُستورد {n} قيود' },
  skipping: { one: 'استُبعد واحد', other: 'استُبعد {n}' },
  importButton: 'استيراد',
  back: 'رجوع',
  importingTitle: 'جارٍ الاستيراد…',
  progress: '{done} من {total}',
  keepOpen: 'أبقِ هذه الشاشة مفتوحة حتى ينتهي.',
  cancel: 'إيقاف',
  doneTitle: 'اكتمل الاستيراد',
  doneAdded: { one: 'أُضيف قيد واحد', other: 'أُضيف {n} قيود' },
  doneAlready: { one: 'قيد واحد موجود مسبقًا في دفترك', other: '{n} قيود موجودة مسبقًا في دفترك' },
  doneCancelled: 'توقّف قبل النهاية. استيراد الملف نفسه مرة أخرى يكمل من حيث توقّف.',
  doneSyncNote: 'حُفظت على هذا الهاتف وتتم مزامنتها مع حسابك في الخلفية.',
  openLedger: 'افتح دفتري',
  undo: 'تراجع عن هذا الاستيراد',
  undoTitle: 'التراجع عن هذا الاستيراد؟',
  undoBody: {
    one: 'سيحذف هذا القيد الذي أضافه الاستيراد. لن يتغير شيء آخر.',
    other: 'سيحذف هذا {n} قيود أضافها الاستيراد. لن يتغير شيء آخر.',
  },
  undoConfirm: 'احذفها',
  undoing: 'جارٍ التراجع…',
  undone: { one: 'حُذف قيد واحد', other: 'حُذف {n} قيود' },
  lastImport: 'آخر استيراد: {date}',
  failed: 'توقّف الاستيراد. ما أُضيف محفوظ؛ حاول مرة أخرى لإضافة الباقي.',
};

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
  mmImport: mmImportEn,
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
  mmImport: mmImportTa,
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
  mmImport: mmImportHi,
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
  mmImport: mmImportAr,
};
