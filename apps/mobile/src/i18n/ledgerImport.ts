/**
 * Copy for bringing history into Personal from a file: the import chooser
 * (bank statement, another app or spreadsheet, Money Manager), the spreadsheet
 * import's own wording, and its column step. The rest of the flow (preview,
 * categories, progress, Undo) shares the Money Manager import's strings.
 *
 * App names (Wallet, Spendee, YNAB…) are brand names and stay as they are.
 */

import type { LedgerSkipReason } from '@waves/core';

import type { PluralForms } from './index';

export interface LedgerImportStrings {
  chooser: {
    /** Personal ⋮ menu item. */
    menu: string;
    title: string;
    intro: string;
    bank: string;
    bankHint: string;
    sheet: string;
    sheetHint: string;
    mm: string;
    mmHint: string;
    /** Settings › Your data row. */
    settingsTitle: string;
    settingsHint: string;
  };
  /** The spreadsheet import's wording where the Money Manager import's would name Money Manager. */
  any: {
    title: string;
    intro: string;
    howTitle: string;
    howSteps: string;
    pick: string;
    errUnreadable: string;
    errLayout: string;
    /** {code} */
    currencyNote: string;
    mapIntro: string;
  };
  columns: {
    title: string;
    intro: string;
    /** {app} */
    preset: string;
    remembered: string;
    sheetTitle: string;
    sheetIntro: string;
    /** {n} */
    sheetRows: PluralForms;
    date: string;
    amountLayout: string;
    oneColumn: string;
    twoColumns: string;
    amount: string;
    debit: string;
    credit: string;
    type: string;
    sign: string;
    signNegExp: string;
    signNegInc: string;
    signAllExp: string;
    signAllInc: string;
    category: string;
    subcategory: string;
    notes: string;
    notesHint: string;
    account: string;
    currencyColumn: string;
    currency: string;
    /** {code} */
    currencyAll: string;
    dates: string;
    dayFirst: string;
    monthFirst: string;
    datesAsk: string;
    none: string;
    /** {n} */
    column: string;
    /** {value} */
    example: string;
    done: string;
    preview: string;
    previewEmpty: string;
    needs: string;
    continue: string;
    change: string;
    /** {done} {total} */
    reading: string;
    expense: string;
    income: string;
    reasons: Record<LedgerSkipReason, string>;
  };
  summary: {
    /** {n} */
    balances: PluralForms;
    balancesNote: string;
    /** {n} */
    badDate: PluralForms;
    /** {n} */
    badAmount: PluralForms;
    /** {n} */
    badType: PluralForms;
    /** {n} */
    zero: PluralForms;
    /** {lines} */
    rows: string;
    /** {code} {home} */
    foreignCurrency: string;
  };
}

const APPS = 'Wallet, Spendee, Monefy, AndroMoney, YNAB, Mint, Cashew, Toshl, Money Manager, Waves';

export const ledgerImportEn: LedgerImportStrings = {
  chooser: {
    menu: 'Import',
    title: 'Import your history',
    intro: 'Bring in what you tracked before. Files are read on this phone.',
    bank: 'Bank statement',
    bankHint: 'A statement from your bank: PDF, CSV or Excel',
    sheet: 'Another app or spreadsheet',
    sheetHint: 'CSV or Excel from any money app, or a sheet you kept yourself',
    mm: 'Money Manager',
    mmHint: 'Its Excel export, read in one step',
    settingsTitle: 'Import into Personal',
    settingsHint: 'From your bank, another money app or a spreadsheet',
  },
  any: {
    title: 'Import a spreadsheet',
    intro:
      'Bring your expenses and income in from another money app or a spreadsheet you kept. Everything is read on this phone.',
    howTitle: 'Works with',
    howSteps: `A CSV or Excel export from ${APPS}, or any sheet with a date and an amount on each row. You choose which column is which.`,
    pick: 'Choose a CSV or Excel file',
    errUnreadable: 'That file could not be read. Choose a .csv, .xlsx or .xls file.',
    errLayout:
      'No dates or amounts could be found in this file. Choose the export of your entries, not a report or a chart.',
    currencyNote: 'Amounts are imported in {code}.',
    mapIntro:
      'Each category in the file goes into one of yours. Subcategories are kept in the note.',
  },
  columns: {
    title: 'Match columns',
    intro: 'Check which column is which. The preview shows the first rows as they will import.',
    preset: 'This looks like a {app} export, so the columns are already set.',
    remembered: 'These are the columns you chose last time for files like this one.',
    sheetTitle: 'Choose a sheet',
    sheetIntro: 'This workbook has more than one sheet. Which one holds your entries?',
    sheetRows: { one: '{n} row', other: '{n} rows' },
    date: 'Date',
    amountLayout: 'Amounts are in',
    oneColumn: 'One column',
    twoColumns: 'Paid out and paid in',
    amount: 'Amount',
    debit: 'Paid out (spending)',
    credit: 'Paid in (income)',
    type: 'Type (expense or income)',
    sign: 'Without a type, an amount is',
    signNegExp: 'Spending if it has a minus',
    signNegInc: 'Income if it has a minus',
    signAllExp: 'Always spending',
    signAllInc: 'Always income',
    category: 'Category',
    subcategory: 'Subcategory',
    notes: 'Note',
    notesHint: 'Pick one or more; they are joined in the note.',
    account: 'Account or payment method',
    currencyColumn: 'Currency column',
    currency: 'Currency',
    currencyAll: 'All amounts are in {code}',
    dates: 'Dates are written',
    dayFirst: 'Day first (31/12)',
    monthFirst: 'Month first (12/31)',
    datesAsk: 'These dates could be read either way round. Choose how they are written.',
    none: 'None',
    column: 'Column {n}',
    example: 'e.g. {value}',
    done: 'Done',
    preview: 'First rows',
    previewEmpty: 'Choose the date and amount columns to see the preview.',
    needs: 'Choose a date column and an amount column to go on.',
    continue: 'Continue',
    change: 'Change columns',
    reading: 'Reading {done} of {total} rows…',
    expense: 'Spending',
    income: 'Income',
    reasons: {
      transfer: 'Transfer, left out',
      balance: 'Balance or total, left out',
      date: 'Date not readable',
      amount: 'Amount not readable',
      type: 'Type not recognised',
      zero: 'Nothing paid, left out',
    },
  },
  summary: {
    balances: {
      one: '{n} balance or total row skipped',
      other: '{n} balance or total rows skipped',
    },
    balancesNote: 'Opening balances, totals and subtotals are not entries, so they are left out.',
    badDate: {
      one: '{n} with a date that could not be read',
      other: '{n} with a date that could not be read',
    },
    badAmount: {
      one: '{n} with an amount that could not be read',
      other: '{n} with an amount that could not be read',
    },
    badType: {
      one: '{n} with a type that was not recognised',
      other: '{n} with a type that was not recognised',
    },
    zero: { one: '{n} with nothing paid', other: '{n} with nothing paid' },
    rows: 'Rows {lines}',
    foreignCurrency:
      'These amounts are in {code}, not your usual {home}. They are kept in {code}, like an entry you add in another currency. If the file means {home}, change it under Change columns.',
  },
};

export const ledgerImportTa: LedgerImportStrings = {
  chooser: {
    menu: 'இறக்குமதி',
    title: 'உங்கள் வரலாற்றை இறக்குமதி செய்யுங்கள்',
    intro: 'முன்பு நீங்கள் கணக்கு வைத்ததைக் கொண்டு வாருங்கள். கோப்புகள் இந்தத் தொலைபேசியிலேயே படிக்கப்படும்.',
    bank: 'வங்கி அறிக்கை',
    bankHint: 'உங்கள் வங்கியின் அறிக்கை: PDF, CSV அல்லது Excel',
    sheet: 'வேறொரு செயலி அல்லது விரிதாள்',
    sheetHint: 'எந்தப் பணச் செயலியின் CSV அல்லது Excel, அல்லது நீங்களே வைத்திருந்த விரிதாள்',
    mm: 'Money Manager',
    mmHint: 'அதன் Excel ஏற்றுமதி, ஒரே படியில் படிக்கப்படும்',
    settingsTitle: 'தனிப்பட்டதில் இறக்குமதி செய்',
    settingsHint: 'உங்கள் வங்கி, வேறொரு பணச் செயலி அல்லது விரிதாளிலிருந்து',
  },
  any: {
    title: 'விரிதாளை இறக்குமதி செய்',
    intro:
      'வேறொரு பணச் செயலியிலிருந்தோ நீங்கள் வைத்திருந்த விரிதாளிலிருந்தோ உங்கள் செலவுகளையும் வருமானத்தையும் கொண்டு வாருங்கள். அனைத்தும் இந்தத் தொலைபேசியிலேயே படிக்கப்படும்.',
    howTitle: 'இவற்றுடன் வேலை செய்யும்',
    howSteps: `${APPS} ஆகியவற்றின் CSV அல்லது Excel ஏற்றுமதி, அல்லது ஒவ்வொரு வரிசையிலும் தேதியும் தொகையும் உள்ள எந்த விரிதாளும். எந்த நெடுவரிசை எது என்பதை நீங்களே தேர்ந்தெடுக்கலாம்.`,
    pick: 'CSV அல்லது Excel கோப்பைத் தேர்ந்தெடுக்கவும்',
    errUnreadable: 'அந்தக் கோப்பைப் படிக்க முடியவில்லை. .csv, .xlsx அல்லது .xls கோப்பைத் தேர்ந்தெடுக்கவும்.',
    errLayout:
      'இந்தக் கோப்பில் தேதிகளோ தொகைகளோ கிடைக்கவில்லை. அறிக்கையோ வரைபடமோ அல்ல, உங்கள் பதிவுகளின் ஏற்றுமதியைத் தேர்ந்தெடுக்கவும்.',
    currencyNote: 'தொகைகள் {code} இல் இறக்கப்படுகின்றன.',
    mapIntro:
      'கோப்பில் உள்ள ஒவ்வொரு வகையும் உங்களுடைய ஒரு வகைக்குச் செல்லும். துணை வகைகள் குறிப்பில் வைக்கப்படும்.',
  },
  columns: {
    title: 'நெடுவரிசைகளைப் பொருத்து',
    intro:
      'எந்த நெடுவரிசை எது என்பதைச் சரிபாருங்கள். முதல் வரிசைகள் எப்படி இறக்கப்படும் என்பதை முன்னோட்டம் காட்டுகிறது.',
    preset: 'இது {app} ஏற்றுமதி போலத் தெரிகிறது, எனவே நெடுவரிசைகள் ஏற்கெனவே அமைக்கப்பட்டுள்ளன.',
    remembered: 'இதுபோன்ற கோப்புகளுக்குக் கடந்த முறை நீங்கள் தேர்ந்தெடுத்த நெடுவரிசைகள் இவை.',
    sheetTitle: 'தாளைத் தேர்ந்தெடுக்கவும்',
    sheetIntro: 'இந்தப் பணிப்புத்தகத்தில் ஒன்றுக்கு மேற்பட்ட தாள்கள் உள்ளன. உங்கள் பதிவுகள் எதில் உள்ளன?',
    sheetRows: { one: '{n} வரிசை', other: '{n} வரிசைகள்' },
    date: 'தேதி',
    amountLayout: 'தொகைகள் உள்ள விதம்',
    oneColumn: 'ஒரே நெடுவரிசை',
    twoColumns: 'செலுத்தியது, பெற்றது',
    amount: 'தொகை',
    debit: 'செலுத்தியது (செலவு)',
    credit: 'பெற்றது (வருமானம்)',
    type: 'வகைமை (செலவு அல்லது வருமானம்)',
    sign: 'வகைமை இல்லையெனில், தொகை',
    signNegExp: 'கழித்தல் குறி இருந்தால் செலவு',
    signNegInc: 'கழித்தல் குறி இருந்தால் வருமானம்',
    signAllExp: 'எப்போதும் செலவு',
    signAllInc: 'எப்போதும் வருமானம்',
    category: 'வகை',
    subcategory: 'துணை வகை',
    notes: 'குறிப்பு',
    notesHint: 'ஒன்றோ அதற்கு மேலோ தேர்ந்தெடுங்கள்; அவை குறிப்பில் இணைக்கப்படும்.',
    account: 'கணக்கு அல்லது செலுத்தும் முறை',
    currencyColumn: 'நாணய நெடுவரிசை',
    currency: 'நாணயம்',
    currencyAll: 'எல்லாத் தொகைகளும் {code} இல் உள்ளன',
    dates: 'தேதிகள் எழுதப்பட்ட விதம்',
    dayFirst: 'நாள் முதலில் (31/12)',
    monthFirst: 'மாதம் முதலில் (12/31)',
    datesAsk: 'இந்தத் தேதிகளை இரண்டு விதமாகவும் படிக்கலாம். அவை எப்படி எழுதப்பட்டுள்ளன என்பதைத் தேர்ந்தெடுக்கவும்.',
    none: 'எதுவுமில்லை',
    column: 'நெடுவரிசை {n}',
    example: 'எ.கா. {value}',
    done: 'முடிந்தது',
    preview: 'முதல் வரிசைகள்',
    previewEmpty: 'முன்னோட்டத்தைப் பார்க்க தேதி, தொகை நெடுவரிசைகளைத் தேர்ந்தெடுக்கவும்.',
    needs: 'தொடர தேதி நெடுவரிசையையும் தொகை நெடுவரிசையையும் தேர்ந்தெடுக்கவும்.',
    continue: 'தொடர்க',
    change: 'நெடுவரிசைகளை மாற்று',
    reading: '{total} வரிசைகளில் {done} படிக்கப்படுகிறது…',
    expense: 'செலவு',
    income: 'வருமானம்',
    reasons: {
      transfer: 'பரிமாற்றம், சேர்க்கப்படவில்லை',
      balance: 'இருப்பு அல்லது மொத்தம், சேர்க்கப்படவில்லை',
      date: 'தேதியைப் படிக்க முடியவில்லை',
      amount: 'தொகையைப் படிக்க முடியவில்லை',
      type: 'வகைமை அடையாளம் காணப்படவில்லை',
      zero: 'எதுவும் செலுத்தப்படவில்லை, சேர்க்கப்படவில்லை',
    },
  },
  summary: {
    balances: {
      one: '{n} இருப்பு அல்லது மொத்த வரிசை தவிர்க்கப்பட்டது',
      other: '{n} இருப்பு அல்லது மொத்த வரிசைகள் தவிர்க்கப்பட்டன',
    },
    balancesNote: 'தொடக்க இருப்புகள், மொத்தங்கள், உள் மொத்தங்கள் பதிவுகள் அல்ல, எனவே அவை சேர்க்கப்படவில்லை.',
    badDate: {
      one: '{n} வரிசையில் தேதியைப் படிக்க முடியவில்லை',
      other: '{n} வரிசைகளில் தேதியைப் படிக்க முடியவில்லை',
    },
    badAmount: {
      one: '{n} வரிசையில் தொகையைப் படிக்க முடியவில்லை',
      other: '{n} வரிசைகளில் தொகையைப் படிக்க முடியவில்லை',
    },
    badType: {
      one: '{n} வரிசையின் வகைமை அடையாளம் காணப்படவில்லை',
      other: '{n} வரிசைகளின் வகைமை அடையாளம் காணப்படவில்லை',
    },
    zero: {
      one: '{n} வரிசையில் எதுவும் செலுத்தப்படவில்லை',
      other: '{n} வரிசைகளில் எதுவும் செலுத்தப்படவில்லை',
    },
    rows: 'வரிசைகள் {lines}',
    foreignCurrency:
      'இந்தத் தொகைகள் உங்கள் வழக்கமான {home} இல் அல்ல, {code} இல் உள்ளன. வேறு நாணயத்தில் நீங்கள் சேர்க்கும் பதிவைப் போல அவை {code} இலேயே வைக்கப்படும். கோப்பு {home} ஐக் குறித்தால், நெடுவரிசைகளை மாற்று என்பதில் மாற்றவும்.',
  },
};

export const ledgerImportHi: LedgerImportStrings = {
  chooser: {
    menu: 'इम्पोर्ट',
    title: 'अपना पुराना हिसाब इम्पोर्ट करें',
    intro: 'पहले जो हिसाब रखा था, उसे यहाँ लाएँ। फ़ाइलें इसी फ़ोन पर पढ़ी जाती हैं।',
    bank: 'बैंक स्टेटमेंट',
    bankHint: 'आपके बैंक का स्टेटमेंट: PDF, CSV या Excel',
    sheet: 'कोई दूसरा ऐप या स्प्रेडशीट',
    sheetHint: 'किसी भी मनी ऐप की CSV या Excel फ़ाइल, या आपकी अपनी बनाई शीट',
    mm: 'Money Manager',
    mmHint: 'उसका Excel एक्सपोर्ट, एक ही कदम में',
    settingsTitle: 'पर्सनल में इम्पोर्ट करें',
    settingsHint: 'अपने बैंक, किसी दूसरे मनी ऐप या स्प्रेडशीट से',
  },
  any: {
    title: 'स्प्रेडशीट इम्पोर्ट करें',
    intro:
      'किसी दूसरे मनी ऐप या अपनी रखी स्प्रेडशीट से अपने खर्च और आय यहाँ लाएँ। सब कुछ इसी फ़ोन पर पढ़ा जाता है।',
    howTitle: 'इनके साथ काम करता है',
    howSteps: `${APPS} का CSV या Excel एक्सपोर्ट, या कोई भी शीट जिसकी हर पंक्ति में तारीख़ और रकम हो। कौन-सा कॉलम क्या है, यह आप चुनते हैं।`,
    pick: 'CSV या Excel फ़ाइल चुनें',
    errUnreadable: 'वह फ़ाइल पढ़ी नहीं जा सकी। .csv, .xlsx या .xls फ़ाइल चुनें।',
    errLayout: 'इस फ़ाइल में तारीख़ें या रकमें नहीं मिलीं। रिपोर्ट या चार्ट नहीं, अपनी एंट्रियों का एक्सपोर्ट चुनें।',
    currencyNote: 'रकमें {code} में इम्पोर्ट होती हैं।',
    mapIntro: 'फ़ाइल की हर श्रेणी आपकी किसी एक श्रेणी में जाती है। उपश्रेणियाँ नोट में रखी जाती हैं।',
  },
  columns: {
    title: 'कॉलम मिलाएँ',
    intro: 'जाँच लें कि कौन-सा कॉलम क्या है। प्रीव्यू में पहली पंक्तियाँ वैसी दिखती हैं जैसी वे इम्पोर्ट होंगी।',
    preset: 'यह {app} का एक्सपोर्ट लगता है, इसलिए कॉलम पहले से तय हैं।',
    remembered: 'ऐसी फ़ाइलों के लिए पिछली बार आपने यही कॉलम चुने थे।',
    sheetTitle: 'शीट चुनें',
    sheetIntro: 'इस वर्कबुक में एक से ज़्यादा शीट हैं। आपकी एंट्रियाँ किसमें हैं?',
    sheetRows: { one: '{n} पंक्ति', other: '{n} पंक्तियाँ' },
    date: 'तारीख़',
    amountLayout: 'रकमें कैसे लिखी हैं',
    oneColumn: 'एक कॉलम',
    twoColumns: 'दिया और मिला अलग',
    amount: 'रकम',
    debit: 'दिया (खर्च)',
    credit: 'मिला (आय)',
    type: 'प्रकार (खर्च या आय)',
    sign: 'प्रकार न हो तो रकम',
    signNegExp: 'माइनस हो तो खर्च',
    signNegInc: 'माइनस हो तो आय',
    signAllExp: 'हमेशा खर्च',
    signAllInc: 'हमेशा आय',
    category: 'श्रेणी',
    subcategory: 'उपश्रेणी',
    notes: 'नोट',
    notesHint: 'एक या ज़्यादा चुनें; वे नोट में जोड़ दिए जाते हैं।',
    account: 'खाता या भुगतान का तरीका',
    currencyColumn: 'मुद्रा कॉलम',
    currency: 'मुद्रा',
    currencyAll: 'सारी रकमें {code} में हैं',
    dates: 'तारीख़ें कैसे लिखी हैं',
    dayFirst: 'पहले दिन (31/12)',
    monthFirst: 'पहले महीना (12/31)',
    datesAsk: 'ये तारीख़ें दोनों तरह पढ़ी जा सकती हैं। चुनें कि ये कैसे लिखी गई हैं।',
    none: 'कोई नहीं',
    column: 'कॉलम {n}',
    example: 'जैसे {value}',
    done: 'हो गया',
    preview: 'पहली पंक्तियाँ',
    previewEmpty: 'प्रीव्यू देखने के लिए तारीख़ और रकम के कॉलम चुनें।',
    needs: 'आगे बढ़ने के लिए तारीख़ का कॉलम और रकम का कॉलम चुनें।',
    continue: 'आगे बढ़ें',
    change: 'कॉलम बदलें',
    reading: '{total} में से {done} पंक्तियाँ पढ़ी जा रही हैं…',
    expense: 'खर्च',
    income: 'आय',
    reasons: {
      transfer: 'ट्रांसफ़र, छोड़ा गया',
      balance: 'बैलेंस या कुल, छोड़ा गया',
      date: 'तारीख़ पढ़ी नहीं जा सकी',
      amount: 'रकम पढ़ी नहीं जा सकी',
      type: 'प्रकार पहचाना नहीं गया',
      zero: 'कोई भुगतान नहीं, छोड़ा गया',
    },
  },
  summary: {
    balances: {
      one: '{n} बैलेंस या कुल वाली पंक्ति छोड़ी गई',
      other: '{n} बैलेंस या कुल वाली पंक्तियाँ छोड़ी गईं',
    },
    balancesNote: 'शुरुआती बैलेंस, कुल और उप-कुल एंट्रियाँ नहीं हैं, इसलिए उन्हें छोड़ दिया जाता है।',
    badDate: { one: '{n} में तारीख़ पढ़ी नहीं जा सकी', other: '{n} में तारीख़ पढ़ी नहीं जा सकी' },
    badAmount: { one: '{n} में रकम पढ़ी नहीं जा सकी', other: '{n} में रकम पढ़ी नहीं जा सकी' },
    badType: { one: '{n} का प्रकार पहचाना नहीं गया', other: '{n} का प्रकार पहचाना नहीं गया' },
    zero: { one: '{n} में कोई भुगतान नहीं', other: '{n} में कोई भुगतान नहीं' },
    rows: 'पंक्तियाँ {lines}',
    foreignCurrency:
      'ये रकमें आपकी सामान्य {home} में नहीं, {code} में हैं। इन्हें {code} में ही रखा जाता है, जैसे आप दूसरी मुद्रा में कोई एंट्री जोड़ते हैं। अगर फ़ाइल का मतलब {home} है, तो "कॉलम बदलें" में इसे बदलें।',
  },
};

export const ledgerImportAr: LedgerImportStrings = {
  chooser: {
    menu: 'استيراد',
    title: 'استورد سجلك السابق',
    intro: 'انقل ما كنت تتابعه من قبل. تُقرأ الملفات على هذا الهاتف.',
    bank: 'كشف حساب بنكي',
    bankHint: 'كشف من بنكك: PDF أو CSV أو Excel',
    sheet: 'تطبيق آخر أو جدول بيانات',
    sheetHint: 'ملف CSV أو Excel من أي تطبيق مالي، أو جدول احتفظت به بنفسك',
    mm: 'Money Manager',
    mmHint: 'ملف Excel الذي يصدّره، بخطوة واحدة',
    settingsTitle: 'الاستيراد إلى الشخصي',
    settingsHint: 'من بنكك أو تطبيق مالي آخر أو جدول بيانات',
  },
  any: {
    title: 'استيراد جدول بيانات',
    intro:
      'انقل مصروفاتك ودخلك من تطبيق مالي آخر أو من جدول بيانات احتفظت به. تتم قراءة كل شيء على هذا الهاتف.',
    howTitle: 'يعمل مع',
    howSteps: `ملف CSV أو Excel مصدّر من ${APPS}، أو أي جدول فيه تاريخ ومبلغ في كل صف. أنت تختار أي عمود هو أي حقل.`,
    pick: 'اختر ملف CSV أو Excel',
    errUnreadable: 'تعذّرت قراءة هذا الملف. اختر ملف ‎.csv أو ‎.xlsx أو ‎.xls.',
    errLayout:
      'لم يُعثر على تواريخ أو مبالغ في هذا الملف. اختر ملف قيودك المصدّر، لا تقريرًا ولا رسمًا بيانيًا.',
    currencyNote: 'تُستورد المبالغ بعملة {code}.',
    mapIntro: 'كل فئة في الملف تذهب إلى إحدى فئاتك. تُحفظ الفئات الفرعية في الملاحظة.',
  },
  columns: {
    title: 'طابق الأعمدة',
    intro: 'تحقق من كل عمود وما يحتويه. تعرض المعاينة الصفوف الأولى كما ستُستورد.',
    preset: 'يبدو هذا ملفًا مصدّرًا من {app}، لذلك الأعمدة محددة مسبقًا.',
    remembered: 'هذه الأعمدة التي اخترتها في المرة الماضية لملفات مثل هذا.',
    sheetTitle: 'اختر ورقة',
    sheetIntro: 'في هذا المصنف أكثر من ورقة. أيها تحتوي على قيودك؟',
    sheetRows: { one: 'صف واحد', other: '{n} صفوف' },
    date: 'التاريخ',
    amountLayout: 'المبالغ مكتوبة في',
    oneColumn: 'عمود واحد',
    twoColumns: 'المدفوع والمقبوض',
    amount: 'المبلغ',
    debit: 'المدفوع (مصروف)',
    credit: 'المقبوض (دخل)',
    type: 'النوع (مصروف أو دخل)',
    sign: 'من دون نوع، يكون المبلغ',
    signNegExp: 'مصروفًا إذا كان سالبًا',
    signNegInc: 'دخلًا إذا كان سالبًا',
    signAllExp: 'مصروفًا دائمًا',
    signAllInc: 'دخلًا دائمًا',
    category: 'الفئة',
    subcategory: 'الفئة الفرعية',
    notes: 'الملاحظة',
    notesHint: 'اختر عمودًا أو أكثر؛ تُجمع في الملاحظة.',
    account: 'الحساب أو طريقة الدفع',
    currencyColumn: 'عمود العملة',
    currency: 'العملة',
    currencyAll: 'كل المبالغ بعملة {code}',
    dates: 'التواريخ مكتوبة',
    dayFirst: 'اليوم أولًا (31/12)',
    monthFirst: 'الشهر أولًا (12/31)',
    datesAsk: 'يمكن قراءة هذه التواريخ بطريقتين. اختر كيف كُتبت.',
    none: 'لا شيء',
    column: 'العمود {n}',
    example: 'مثل {value}',
    done: 'تم',
    preview: 'الصفوف الأولى',
    previewEmpty: 'اختر عمودي التاريخ والمبلغ لترى المعاينة.',
    needs: 'اختر عمود التاريخ وعمود المبلغ للمتابعة.',
    continue: 'متابعة',
    change: 'تغيير الأعمدة',
    reading: 'جارٍ قراءة {done} من {total} صف…',
    expense: 'مصروف',
    income: 'دخل',
    reasons: {
      transfer: 'تحويل، مستبعد',
      balance: 'رصيد أو مجموع، مستبعد',
      date: 'تعذّرت قراءة التاريخ',
      amount: 'تعذّرت قراءة المبلغ',
      type: 'النوع غير معروف',
      zero: 'لا مبلغ مدفوع، مستبعد',
    },
  },
  summary: {
    balances: { one: 'تم تخطي صف رصيد أو مجموع واحد', other: 'تم تخطي {n} صفوف رصيد أو مجموع' },
    balancesNote: 'الأرصدة الافتتاحية والمجاميع والمجاميع الفرعية ليست قيودًا، لذلك تُستبعد.',
    badDate: { one: 'صف واحد تعذّرت قراءة تاريخه', other: '{n} صفوف تعذّرت قراءة تاريخها' },
    badAmount: { one: 'صف واحد تعذّرت قراءة مبلغه', other: '{n} صفوف تعذّرت قراءة مبلغها' },
    badType: { one: 'صف واحد نوعه غير معروف', other: '{n} صفوف نوعها غير معروف' },
    zero: { one: 'صف واحد بلا مبلغ مدفوع', other: '{n} صفوف بلا مبلغ مدفوع' },
    rows: 'الصفوف {lines}',
    foreignCurrency:
      'هذه المبالغ بعملة {code}، لا بعملتك المعتادة {home}. تُحفظ بعملة {code} مثل أي قيد تضيفه بعملة أخرى. إذا كان الملف يقصد {home}، فغيّرها من "تغيير الأعمدة".',
  },
};
