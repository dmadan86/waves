/** Strings for web parity batch 4 (groupsTools): recurring editor, group import, category budgets, plan picture. */

export interface GroupsToolsStrings {
  recurring: {
    add: string;
    edit: string;
    newTitle: string;
    editTitle: string;
    description: string;
    amount: string;
    paidBy: string;
    severalPayers: string;
    splitBetween: string;
    splitKind: string;
    equal: string;
    exact: string;
    exactFor: string;
    category: string;
    repeats: string;
    everyN: string;
    everyNLabel: string;
    secondDay: string;
    starts: string;
    ends: string;
    save: string;
    saving: string;
    cancel: string;
    otherSplit: string;
    problems: {
      name: string;
      amount: string;
      people: string;
      payers: string;
      split: string;
      startDate: string;
      endDate: string;
    };
  };
  importFile: {
    title: string;
    sub: string;
    intro: string;
    chooseFile: string;
    template: string;
    columnsTitle: string;
    columnsBody: string;
    columnsNeeded: string;
    next: string;
    back: string;
    peopleTitle: string;
    peopleBody: string;
    noPeople: string;
    choose: string;
    newPerson: string;
    reviewTitle: string;
    reviewSummary: string;
    noDescription: string;
    duplicate: string;
    wontImport: string;
    progress: string;
    importing: string;
    importN: string;
    doneTitle: string;
    doneBody: string;
    openGroup: string;
    entryBody: string;
    entryAction: string;
    pickGroup: string;
    fileProblems: {
      too_large: string;
      too_many_rows: string;
      empty: string;
      encoding: string;
      unreadable: string;
    };
    columns: {
      date: string;
      description: string;
      amount: string;
      currency: string;
      paid_by: string;
      split: string;
      category: string;
      type: string;
      person: string;
      ignore: string;
    };
  };
  categoryBudgets: {
    title: string;
    empty: string;
    clear: string;
    category: string;
    cap: string;
    set: string;
  };
  planShare: {
    action: string;
    failed: string;
  };
}

export const groupsToolsEn: GroupsToolsStrings = {
  recurring: {
    add: 'Add a repeating expense',
    edit: 'Edit',
    newTitle: 'New repeating expense',
    editTitle: 'Edit repeating expense',
    description: 'What is it for',
    amount: 'Amount',
    paidBy: 'Paid by',
    severalPayers: 'Several people (kept as is)',
    splitBetween: 'Split between',
    splitKind: 'How to split',
    equal: 'Equally',
    exact: 'Exact amounts',
    exactFor: 'Share for {name}',
    category: 'Category',
    repeats: 'Repeats',
    everyN: 'Every few months',
    everyNLabel: 'Every how many months',
    secondDay: 'Second day of the month (1 to 28)',
    starts: 'Starts on',
    ends: 'Ends on (optional)',
    save: 'Save',
    saving: 'Saving…',
    cancel: 'Cancel',
    otherSplit:
      'This one uses a split the web cannot edit. You can change its name, category and schedule here; use the app for the amount and split.',
    problems: {
      name: 'Give it a name.',
      amount: 'Enter an amount above zero.',
      people: 'Pick at least one person to split between.',
      payers: 'The amount paid has to match the total.',
      split: 'The shares do not add up to the total.',
      startDate: 'Pick a real start date.',
      endDate: 'The end date cannot be before the start.',
    },
  },
  importFile: {
    title: 'Import expenses',
    sub: 'From a file',
    intro:
      'Bring in expenses from a CSV, a spreadsheet or a Splitwise export. You will see every row before anything is saved.',
    chooseFile: 'Choose a file',
    template: 'Download a template',
    columnsTitle: 'Check the columns',
    columnsBody: 'Tell us what each column is. Anything marked Ignore is skipped.',
    columnsNeeded: 'Mark the amount column, or one column per person.',
    next: 'Next',
    back: 'Back',
    peopleTitle: 'Who is who',
    peopleBody:
      'Match each name in the file to someone in this group, or add them as a new person.',
    noPeople: 'That file names nobody to import.',
    choose: 'Choose…',
    newPerson: 'Add as a new person',
    reviewTitle: 'Review the rows',
    reviewSummary: '{count} rows will be imported, {total} in total.',
    noDescription: 'No description',
    duplicate: 'may already be here',
    wontImport: 'will not import',
    progress: 'Imported {done} of {total}…',
    importing: 'Importing…',
    importN: 'Import {count} rows',
    doneTitle: 'Imported',
    doneBody: '{expenses} expenses, {settlements} payments and {ghosts} new people were added.',
    openGroup: 'Open the group',
    entryBody: 'Bring a CSV, spreadsheet or Splitwise export into one of your groups.',
    entryAction: 'Import into this group',
    pickGroup: 'Pick a group first',
    fileProblems: {
      too_large: 'That file is over 5 MB.',
      too_many_rows: 'That file has too many rows (2000 at most).',
      empty: 'That file has nothing in it.',
      encoding: 'That file is not UTF-8. Save it as CSV UTF-8 and try again.',
      unreadable: 'That file could not be read.',
    },
    columns: {
      date: 'Date',
      description: 'Description',
      amount: 'Amount',
      currency: 'Currency',
      paid_by: 'Paid by',
      split: 'Split',
      category: 'Category',
      type: 'Type',
      person: "A person's amount",
      ignore: 'Ignore',
    },
  },
  categoryBudgets: {
    title: 'Category budgets',
    empty: 'No category has a budget yet.',
    clear: 'Remove budget',
    category: 'Category',
    cap: 'Budget',
    set: 'Set budget',
  },
  planShare: {
    action: 'Share as picture',
    failed: 'Could not make the picture.',
  },
};

export const groupsToolsTa: GroupsToolsStrings = {
  recurring: {
    add: 'மீண்டும் வரும் செலவைச் சேர்க்கவும்',
    edit: 'திருத்து',
    newTitle: 'புதிய மீண்டும் வரும் செலவு',
    editTitle: 'மீண்டும் வரும் செலவைத் திருத்து',
    description: 'எதற்காக',
    amount: 'தொகை',
    paidBy: 'செலுத்தியவர்',
    severalPayers: 'பலர் (அப்படியே வைக்கப்படும்)',
    splitBetween: 'பிரிக்க வேண்டியவர்கள்',
    splitKind: 'எப்படிப் பிரிப்பது',
    equal: 'சமமாக',
    exact: 'சரியான தொகைகள்',
    exactFor: '{name} பங்கு',
    category: 'வகை',
    repeats: 'மீண்டும் வருவது',
    everyN: 'சில மாதங்களுக்கு ஒருமுறை',
    everyNLabel: 'எத்தனை மாதங்களுக்கு ஒருமுறை',
    secondDay: 'மாதத்தின் இரண்டாவது நாள் (1 முதல் 28)',
    starts: 'தொடக்கம்',
    ends: 'முடிவு (விருப்பம்)',
    save: 'சேமி',
    saving: 'சேமிக்கிறது…',
    cancel: 'ரத்து',
    otherSplit:
      'இது வலையில் திருத்த முடியாத பிரிப்பைப் பயன்படுத்துகிறது. பெயர், வகை, அட்டவணையை இங்கே மாற்றலாம்; தொகை, பிரிப்புக்கு செயலியைப் பயன்படுத்தவும்.',
    problems: {
      name: 'ஒரு பெயர் கொடுங்கள்.',
      amount: 'பூஜ்யத்துக்கு மேல் தொகையை உள்ளிடுங்கள்.',
      people: 'பிரிக்க குறைந்தது ஒருவரைத் தேர்ந்தெடுங்கள்.',
      payers: 'செலுத்திய தொகை மொத்தத்துடன் பொருந்த வேண்டும்.',
      split: 'பங்குகள் மொத்தத்துக்குச் சமமாக இல்லை.',
      startDate: 'சரியான தொடக்கத் தேதியைத் தேர்ந்தெடுங்கள்.',
      endDate: 'முடிவுத் தேதி தொடக்கத்துக்கு முன் இருக்கக்கூடாது.',
    },
  },
  importFile: {
    title: 'செலவுகளை இறக்குமதி செய்',
    sub: 'கோப்பிலிருந்து',
    intro:
      'CSV, விரிதாள் அல்லது Splitwise ஏற்றுமதியிலிருந்து செலவுகளைக் கொண்டு வாருங்கள். எதுவும் சேமிக்கும் முன் ஒவ்வொரு வரிசையையும் பார்ப்பீர்கள்.',
    chooseFile: 'கோப்பைத் தேர்ந்தெடுங்கள்',
    template: 'வார்ப்புருவைப் பதிவிறக்கு',
    columnsTitle: 'நெடுவரிசைகளைச் சரிபாருங்கள்',
    columnsBody: 'ஒவ்வொரு நெடுவரிசையும் என்ன என்று சொல்லுங்கள். தவிர் எனக் குறித்தவை விடப்படும்.',
    columnsNeeded: 'தொகை நெடுவரிசையை அல்லது ஒவ்வொருவருக்கும் ஒரு நெடுவரிசையைக் குறியுங்கள்.',
    next: 'அடுத்து',
    back: 'பின்',
    peopleTitle: 'யார் யார்',
    peopleBody:
      'கோப்பில் உள்ள ஒவ்வொரு பெயரையும் இந்தக் குழுவில் உள்ள ஒருவருடன் பொருத்துங்கள், அல்லது புதிய நபராகச் சேருங்கள்.',
    noPeople: 'அந்தக் கோப்பில் இறக்குமதி செய்ய யாரும் இல்லை.',
    choose: 'தேர்ந்தெடுங்கள்…',
    newPerson: 'புதிய நபராகச் சேர்',
    reviewTitle: 'வரிசைகளைச் சரிபாருங்கள்',
    reviewSummary: '{count} வரிசைகள் இறக்குமதியாகும், மொத்தம் {total}.',
    noDescription: 'விவரம் இல்லை',
    duplicate: 'ஏற்கனவே இருக்கலாம்',
    wontImport: 'இறக்குமதியாகாது',
    progress: '{total}-இல் {done} இறக்குமதியானது…',
    importing: 'இறக்குமதி செய்கிறது…',
    importN: '{count} வரிசைகளை இறக்குமதி செய்',
    doneTitle: 'இறக்குமதியானது',
    doneBody: '{expenses} செலவுகள், {settlements} பணம் செலுத்தல்கள், {ghosts} புதிய நபர்கள் சேர்க்கப்பட்டனர்.',
    openGroup: 'குழுவைத் திற',
    entryBody: 'CSV, விரிதாள் அல்லது Splitwise ஏற்றுமதியை உங்கள் குழுவில் கொண்டு வாருங்கள்.',
    entryAction: 'இந்தக் குழுவில் இறக்குமதி செய்',
    pickGroup: 'முதலில் குழுவைத் தேர்ந்தெடுங்கள்',
    fileProblems: {
      too_large: 'அந்தக் கோப்பு 5 MB-ஐ விட பெரியது.',
      too_many_rows: 'அந்தக் கோப்பில் வரிசைகள் அதிகம் (அதிகபட்சம் 2000).',
      empty: 'அந்தக் கோப்பு காலியாக உள்ளது.',
      encoding: 'அந்தக் கோப்பு UTF-8 அல்ல. CSV UTF-8 ஆகச் சேமித்து மீண்டும் முயலுங்கள்.',
      unreadable: 'அந்தக் கோப்பைப் படிக்க முடியவில்லை.',
    },
    columns: {
      date: 'தேதி',
      description: 'விவரம்',
      amount: 'தொகை',
      currency: 'நாணயம்',
      paid_by: 'செலுத்தியவர்',
      split: 'பிரிப்பு',
      category: 'வகை',
      type: 'வகைமை',
      person: 'ஒருவரின் தொகை',
      ignore: 'தவிர்',
    },
  },
  categoryBudgets: {
    title: 'வகை பட்ஜெட்டுகள்',
    empty: 'எந்த வகைக்கும் இன்னும் பட்ஜெட் இல்லை.',
    clear: 'பட்ஜெட்டை நீக்கு',
    category: 'வகை',
    cap: 'பட்ஜெட்',
    set: 'பட்ஜெட் அமை',
  },
  planShare: {
    action: 'படமாகப் பகிர்',
    failed: 'படத்தை உருவாக்க முடியவில்லை.',
  },
};

export const groupsToolsHi: GroupsToolsStrings = {
  recurring: {
    add: 'दोहराया जाने वाला खर्च जोड़ें',
    edit: 'बदलें',
    newTitle: 'नया दोहराया जाने वाला खर्च',
    editTitle: 'दोहराया जाने वाला खर्च बदलें',
    description: 'किसलिए',
    amount: 'राशि',
    paidBy: 'किसने दिया',
    severalPayers: 'कई लोग (जैसा है वैसा रहेगा)',
    splitBetween: 'किनके बीच बाँटना है',
    splitKind: 'कैसे बाँटें',
    equal: 'बराबर',
    exact: 'सटीक राशियाँ',
    exactFor: '{name} का हिस्सा',
    category: 'श्रेणी',
    repeats: 'दोहराव',
    everyN: 'कुछ महीनों में एक बार',
    everyNLabel: 'कितने महीनों में एक बार',
    secondDay: 'महीने का दूसरा दिन (1 से 28)',
    starts: 'शुरू होगा',
    ends: 'खत्म होगा (वैकल्पिक)',
    save: 'सेव करें',
    saving: 'सेव हो रहा है…',
    cancel: 'रद्द करें',
    otherSplit:
      'इसमें ऐसा बँटवारा है जिसे वेब पर बदला नहीं जा सकता। यहाँ नाम, श्रेणी और समय-सारणी बदल सकते हैं; राशि और बँटवारे के लिए ऐप का उपयोग करें।',
    problems: {
      name: 'कोई नाम दें।',
      amount: 'शून्य से ज़्यादा राशि डालें।',
      people: 'बाँटने के लिए कम से कम एक व्यक्ति चुनें।',
      payers: 'दी गई राशि कुल के बराबर होनी चाहिए।',
      split: 'हिस्सों का जोड़ कुल के बराबर नहीं है।',
      startDate: 'सही शुरू की तारीख चुनें।',
      endDate: 'अंतिम तारीख शुरू से पहले की नहीं हो सकती।',
    },
  },
  importFile: {
    title: 'खर्च इम्पोर्ट करें',
    sub: 'फ़ाइल से',
    intro: 'CSV, स्प्रेडशीट या Splitwise एक्सपोर्ट से खर्च लाएँ। कुछ भी सेव होने से पहले आप हर पंक्ति देखेंगे।',
    chooseFile: 'फ़ाइल चुनें',
    template: 'टेम्पलेट डाउनलोड करें',
    columnsTitle: 'कॉलम जाँचें',
    columnsBody: 'बताएँ कि हर कॉलम क्या है। जिन्हें छोड़ें चुना है वे छोड़ दिए जाएँगे।',
    columnsNeeded: 'राशि वाला कॉलम चुनें, या हर व्यक्ति के लिए एक कॉलम।',
    next: 'आगे',
    back: 'वापस',
    peopleTitle: 'कौन कौन है',
    peopleBody: 'फ़ाइल के हर नाम को इस समूह के किसी व्यक्ति से मिलाएँ, या नए व्यक्ति के रूप में जोड़ें।',
    noPeople: 'इस फ़ाइल में इम्पोर्ट करने के लिए कोई नाम नहीं है।',
    choose: 'चुनें…',
    newPerson: 'नए व्यक्ति के रूप में जोड़ें',
    reviewTitle: 'पंक्तियाँ देखें',
    reviewSummary: '{count} पंक्तियाँ इम्पोर्ट होंगी, कुल {total}।',
    noDescription: 'कोई विवरण नहीं',
    duplicate: 'शायद पहले से है',
    wontImport: 'इम्पोर्ट नहीं होगी',
    progress: '{total} में से {done} इम्पोर्ट हुए…',
    importing: 'इम्पोर्ट हो रहा है…',
    importN: '{count} पंक्तियाँ इम्पोर्ट करें',
    doneTitle: 'इम्पोर्ट हो गया',
    doneBody: '{expenses} खर्च, {settlements} भुगतान और {ghosts} नए लोग जोड़े गए।',
    openGroup: 'समूह खोलें',
    entryBody: 'CSV, स्प्रेडशीट या Splitwise एक्सपोर्ट को अपने किसी समूह में लाएँ।',
    entryAction: 'इस समूह में इम्पोर्ट करें',
    pickGroup: 'पहले समूह चुनें',
    fileProblems: {
      too_large: 'यह फ़ाइल 5 MB से बड़ी है।',
      too_many_rows: 'इस फ़ाइल में बहुत ज़्यादा पंक्तियाँ हैं (अधिकतम 2000)।',
      empty: 'इस फ़ाइल में कुछ नहीं है।',
      encoding: 'यह फ़ाइल UTF-8 नहीं है। इसे CSV UTF-8 में सेव करके फिर कोशिश करें।',
      unreadable: 'यह फ़ाइल पढ़ी नहीं जा सकी।',
    },
    columns: {
      date: 'तारीख',
      description: 'विवरण',
      amount: 'राशि',
      currency: 'मुद्रा',
      paid_by: 'किसने दिया',
      split: 'बँटवारा',
      category: 'श्रेणी',
      type: 'प्रकार',
      person: 'किसी व्यक्ति की राशि',
      ignore: 'छोड़ें',
    },
  },
  categoryBudgets: {
    title: 'श्रेणी बजट',
    empty: 'अभी किसी श्रेणी का बजट नहीं है।',
    clear: 'बजट हटाएँ',
    category: 'श्रेणी',
    cap: 'बजट',
    set: 'बजट तय करें',
  },
  planShare: {
    action: 'तस्वीर के रूप में शेयर करें',
    failed: 'तस्वीर नहीं बन पाई।',
  },
};

export const groupsToolsAr: GroupsToolsStrings = {
  recurring: {
    add: 'إضافة مصروف متكرر',
    edit: 'تعديل',
    newTitle: 'مصروف متكرر جديد',
    editTitle: 'تعديل المصروف المتكرر',
    description: 'لأي غرض',
    amount: 'المبلغ',
    paidBy: 'دفعه',
    severalPayers: 'عدة أشخاص (يبقى كما هو)',
    splitBetween: 'يُقسَّم بين',
    splitKind: 'طريقة التقسيم',
    equal: 'بالتساوي',
    exact: 'مبالغ محددة',
    exactFor: 'حصة {name}',
    category: 'الفئة',
    repeats: 'يتكرر',
    everyN: 'كل بضعة أشهر',
    everyNLabel: 'كل كم شهرًا',
    secondDay: 'اليوم الثاني من الشهر (من 1 إلى 28)',
    starts: 'يبدأ في',
    ends: 'ينتهي في (اختياري)',
    save: 'حفظ',
    saving: 'جارٍ الحفظ…',
    cancel: 'إلغاء',
    otherSplit:
      'يستخدم هذا المصروف تقسيمًا لا يمكن تعديله على الويب. يمكنك هنا تغيير الاسم والفئة والجدول؛ استخدم التطبيق للمبلغ والتقسيم.',
    problems: {
      name: 'أدخل اسمًا.',
      amount: 'أدخل مبلغًا أكبر من الصفر.',
      people: 'اختر شخصًا واحدًا على الأقل للتقسيم.',
      payers: 'يجب أن يطابق المبلغ المدفوع الإجمالي.',
      split: 'مجموع الحصص لا يساوي الإجمالي.',
      startDate: 'اختر تاريخ بداية صحيحًا.',
      endDate: 'لا يمكن أن يسبق تاريخ النهاية تاريخ البداية.',
    },
  },
  importFile: {
    title: 'استيراد المصاريف',
    sub: 'من ملف',
    intro: 'أحضر المصاريف من ملف CSV أو جدول بيانات أو تصدير Splitwise. سترى كل صف قبل حفظ أي شيء.',
    chooseFile: 'اختر ملفًا',
    template: 'تنزيل قالب',
    columnsTitle: 'راجع الأعمدة',
    columnsBody: 'أخبرنا ما هو كل عمود. الأعمدة المعلّمة بتجاهل ستُتخطى.',
    columnsNeeded: 'حدّد عمود المبلغ، أو عمودًا لكل شخص.',
    next: 'التالي',
    back: 'رجوع',
    peopleTitle: 'من هو من',
    peopleBody: 'طابق كل اسم في الملف مع شخص في هذه المجموعة، أو أضفه كشخص جديد.',
    noPeople: 'لا يذكر هذا الملف أحدًا لاستيراده.',
    choose: 'اختر…',
    newPerson: 'إضافة كشخص جديد',
    reviewTitle: 'راجع الصفوف',
    reviewSummary: 'سيتم استيراد {count} صفًا، بإجمالي {total}.',
    noDescription: 'بلا وصف',
    duplicate: 'قد يكون موجودًا بالفعل',
    wontImport: 'لن يُستورد',
    progress: 'تم استيراد {done} من {total}…',
    importing: 'جارٍ الاستيراد…',
    importN: 'استيراد {count} صفًا',
    doneTitle: 'تم الاستيراد',
    doneBody: 'أُضيف {expenses} مصروفًا و{settlements} دفعة و{ghosts} أشخاص جدد.',
    openGroup: 'افتح المجموعة',
    entryBody: 'أحضر ملف CSV أو جدول بيانات أو تصدير Splitwise إلى إحدى مجموعاتك.',
    entryAction: 'الاستيراد إلى هذه المجموعة',
    pickGroup: 'اختر مجموعة أولًا',
    fileProblems: {
      too_large: 'هذا الملف أكبر من 5 ميغابايت.',
      too_many_rows: 'هذا الملف يحتوي صفوفًا كثيرة (2000 كحد أقصى).',
      empty: 'هذا الملف فارغ.',
      encoding: 'هذا الملف ليس بترميز UTF-8. احفظه كـ CSV UTF-8 وحاول مجددًا.',
      unreadable: 'تعذرت قراءة هذا الملف.',
    },
    columns: {
      date: 'التاريخ',
      description: 'الوصف',
      amount: 'المبلغ',
      currency: 'العملة',
      paid_by: 'دفعه',
      split: 'التقسيم',
      category: 'الفئة',
      type: 'النوع',
      person: 'مبلغ شخص',
      ignore: 'تجاهل',
    },
  },
  categoryBudgets: {
    title: 'ميزانيات الفئات',
    empty: 'لا توجد ميزانية لأي فئة بعد.',
    clear: 'إزالة الميزانية',
    category: 'الفئة',
    cap: 'الميزانية',
    set: 'تحديد الميزانية',
  },
  planShare: {
    action: 'مشاركة كصورة',
    failed: 'تعذر إنشاء الصورة.',
  },
};
