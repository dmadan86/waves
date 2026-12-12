/**
 * Copy for Forecast: Today's target, goals, income setup. English first, like Ask results
 * (the flag is off by default); Tamil, Hindi and Arabic reuse it until the translation pass.
 */

import type { PluralForms } from './index';

export interface ForecastStrings {
  title: string;
  todayTarget: string;
  /** {amount} */
  leftToday: string;
  overToday: string;
  /** {amount} */
  thisWeek: string;
  local: string;
  explainTitle: string;
  explainLink: string;
  /** Explanation lines. {amount} {date} {days} */
  explain: {
    cashInHand: string;
    cashEstimated: string;
    incomeBefore: string;
    billsBefore: string;
    buffer: string;
    tightestDay: string;
    perDayCap: string;
    goals: string;
    target: string;
    tightUntilPayday: string;
  };
  confidence: { high: string; medium: string; low: string };
  chart: {
    d90: string;
    d365: string;
    /** {amount} {date} */
    lowest: string;
    range: string;
    noCash: string;
    proOnly: string;
  };
  goals: {
    title: string;
    add: string;
    none: string;
    /** {amount} {date} */
    byDate: string;
    onTrack: string;
    tight: string;
    short: string;
    done: string;
    /** {amount} */
    shortBy: string;
    /** {amount} */
    perMonth: string;
    /** {amount} */
    perDay: string;
    ways: string;
    mathsTitle: string;
    /** {n} extra goals past the Free limit. */
    locked: PluralForms;
    unlock: string;
    fromKid: string;
  };
  lever: {
    /** {amount} {category} */
    trim: string;
    trimOther: string;
    /** {date} */
    moveDate: string;
    /** {amount} */
    lowerTarget: string;
    /** {amount} */
    stillOpen: string;
  };
  asks: {
    income: { title: string; body: string; action: string };
    /** {n} */
    history: { title: PluralForms; body: PluralForms; action: string };
    cash: { title: string; body: string; action: string };
  };
  home: {
    /** {amount} */
    today: string;
    /** {name} */
    goalOnTrack: string;
    /** {name} */
    goalTight: string;
    /** {name} */
    goalShort: string;
    setup: string;
    needs: string;
    needIncome: string;
    needHistory: PluralForms;
  };
  income: {
    title: string;
    shape: string;
    shapes: {
      fixed: string;
      periodic: string;
      rental: string;
      daily: string;
      irregular: string;
    };
    name: string;
    amount: string;
    amountDaily: string;
    amountIrregular: string;
    nextDate: string;
    dayOfMonth: string;
    everyMonths: string;
    workDays: string;
    endDate: string;
    save: string;
    remove: string;
    /** {name} {amount} */
    found: string;
    yes: string;
    edit: string;
    cashTitle: string;
    cashBody: string;
    cashSave: string;
    cashClear: string;
    streams: string;
    add: string;
  };
  goal: {
    addTitle: string;
    editTitle: string;
    name: string;
    amount: string;
    date: string;
    icon: string;
    chips: string;
    save: string;
    delete: string;
    /** {perMonth} {perDay} */
    live: string;
    needDate: string;
  };
  chips: {
    school: string;
    vacation: string;
    house: string;
    gold: string;
    emergency: string;
    gadget: string;
    wedding: string;
    festival: string;
  };
  labs: {
    title: string;
    row: string;
    hint: string;
    toggle: string;
  };
  menu: string;
}

export const forecastEn: ForecastStrings = {
  title: 'Forecast',
  todayTarget: "Today's target",
  leftToday: '{amount} left today',
  overToday: 'A little over, tomorrow adjusts',
  thisWeek: 'This week {amount}',
  local: 'Worked out on your phone. Nothing leaves it.',
  explainTitle: 'How this is worked out',
  explainLink: 'How is this worked out?',
  explain: {
    cashInHand: 'Cash in hand: {amount}',
    cashEstimated: 'Cash in hand, estimated: {amount}',
    incomeBefore: 'Income expected before {date}: {amount}',
    billsBefore: 'Bills before {date}: {amount}',
    buffer: 'Kept aside as a cushion: {amount}',
    tightestDay: 'Tightest day: {date}',
    perDayCap: 'Spread over {days} days: {amount} a day',
    goals: 'Put towards goals: {amount} a day',
    target: "Today's target: {amount}",
    tightUntilPayday: 'Tight until payday on {date}',
  },
  confidence: {
    high: 'Good read',
    medium: 'Rough read',
    low: 'Very rough: add more',
  },
  chart: {
    d90: '90 days',
    d365: '12 months',
    lowest: 'Lowest point {amount} on {date}',
    range: 'Likely range',
    noCash: 'Without cash in hand this shows the change from today.',
    proOnly: '12 months is part of Pro',
  },
  goals: {
    title: 'Goals',
    add: 'Add a goal',
    none: 'What are you saving for?',
    byDate: '{amount} by {date}',
    onTrack: 'On track',
    tight: 'Tight',
    short: 'Short',
    done: 'Done',
    shortBy: 'Short by {amount}',
    perMonth: '{amount} a month',
    perDay: 'about {amount} a day',
    ways: 'Ways to close the gap',
    mathsTitle: 'The maths',
    locked: {
      one: '{n} more goal is waiting. Pro plans every goal.',
      other: '{n} more goals are waiting. Pro plans every goal.',
    },
    unlock: 'See Pro',
    fromKid: 'From Kids',
  },
  lever: {
    trim: 'Spend {amount} less a month on {category}',
    trimOther: 'Spend {amount} less a month on the rest',
    moveDate: 'Move the date to {date}',
    lowerTarget: 'Aim for {amount} instead',
    stillOpen: 'Still {amount} a month to find',
  },
  asks: {
    income: {
      title: 'Add your income',
      body: 'Add your income and I can show where the next 3 months land.',
      action: 'Add your income',
    },
    history: {
      title: { one: 'Log {n} more week', other: 'Log {n} more weeks' },
      body: {
        one: 'Log {n} more week and your daily target appears.',
        other: 'Log {n} more weeks and your daily target appears.',
      },
      action: 'Add an expense',
    },
    cash: {
      title: 'Add cash in hand',
      body: 'Optional. It makes the target sharper.',
      action: 'Add cash in hand',
    },
  },
  home: {
    today: "Today's target {amount}",
    goalOnTrack: 'Goal: {name} on track',
    goalTight: 'Goal: {name} is tight',
    goalShort: 'Goal: {name} needs a look',
    setup: 'Add your income to see your target',
    needs: 'Add {items} so Waves can forecast for you',
    needIncome: 'your income',
    needHistory: { one: '1 more week of spending', other: '{n} more weeks of spending' },
  },
  income: {
    title: 'Your income',
    shape: 'How do you get paid?',
    shapes: {
      fixed: 'Monthly salary',
      periodic: 'Every few months',
      rental: 'Rent I receive',
      daily: 'Daily wages',
      irregular: 'Business, it varies',
    },
    name: 'Name',
    amount: 'Amount each time',
    amountDaily: 'Amount per working day',
    amountIrregular: 'A usual month',
    nextDate: 'Next payment',
    dayOfMonth: 'Day of the month',
    everyMonths: 'Every how many months',
    workDays: 'Days you work',
    endDate: 'Lease ends',
    save: 'Save income',
    remove: 'Remove',
    found: 'We found {name} {amount}. Is this right?',
    yes: 'Yes',
    edit: 'Edit',
    cashTitle: 'Cash in hand',
    cashBody: 'What you have across bank and cash today. Optional, and only on this phone.',
    cashSave: 'Save',
    cashClear: 'Clear',
    streams: 'Income',
    add: 'Add income',
  },
  goal: {
    addTitle: 'Add a goal',
    editTitle: 'Edit goal',
    name: 'Goal name',
    amount: 'Amount',
    date: 'By when',
    icon: 'Icon',
    chips: 'Quick picks',
    save: 'Add goal',
    delete: 'Delete goal',
    live: '{perMonth} a month, about {perDay} a day',
    needDate: 'Pick a date in the future',
  },
  chips: {
    school: 'School fees',
    vacation: 'Vacation',
    house: 'House down payment',
    gold: 'Gold',
    emergency: 'Emergency fund',
    gadget: 'Gadget',
    wedding: 'Wedding',
    festival: 'Festival',
  },
  labs: {
    title: 'Forecast preview',
    row: 'Forecast preview',
    hint: "Today's target and goals, worked out on your phone",
    toggle: 'Show Forecast',
  },
  menu: 'More options',
};

type Patch = {
  [K in keyof ForecastStrings]?: ForecastStrings[K] extends string
    ? string
    : Partial<ForecastStrings[K]>;
};

/** English with a language's translated sentences laid over it (one level deep). */
function over(patch: Patch): ForecastStrings {
  const out: Record<string, unknown> = { ...forecastEn };
  for (const [key, value] of Object.entries(patch)) {
    const base = (forecastEn as unknown as Record<string, unknown>)[key];
    out[key] = typeof value === 'string' ? value : { ...(base as object), ...(value as object) };
  }
  return out as unknown as ForecastStrings;
}

export const forecastHi = over({
  overToday: 'थोड़ा ज़्यादा हो गया, कल का लक्ष्य अपने आप संभल जाएगा',
  local: 'यह आपके फ़ोन पर ही निकाला जाता है। कुछ भी बाहर नहीं जाता।',
  explainTitle: 'यह कैसे निकाला गया',
  explainLink: 'यह कैसे निकाला गया?',
  explain: {
    cashEstimated: 'हाथ में नकद, अनुमानित: {amount}',
    buffer: 'सुरक्षा के लिए अलग रखा: {amount}',
    tightUntilPayday: '{date} को वेतन आने तक हाथ तंग रहेगा',
  },
  chart: { noCash: 'हाथ में नकद बताए बिना यह आज से हुआ बदलाव दिखाता है।' },
  goals: { none: 'आप किसके लिए बचत कर रहे हैं?', ways: 'कमी पूरी करने के तरीके' },
  lever: { moveDate: 'तारीख़ बदलकर {date} करें' },
  asks: {
    income: {
      title: 'अपनी आमदनी जोड़ें',
      body: 'अपनी आमदनी जोड़ें, फिर मैं दिखाऊँगा कि अगले 3 महीने कैसे रहेंगे।',
      action: 'अपनी आमदनी जोड़ें',
    },
    cash: {
      title: 'हाथ में नकद जोड़ें',
      body: 'यह वैकल्पिक है। इससे लक्ष्य और सटीक बनता है।',
      action: 'हाथ में नकद जोड़ें',
    },
  },
  home: {
    setup: 'लक्ष्य देखने के लिए अपनी आमदनी जोड़ें',
    needs: 'Waves से पूर्वानुमान पाने के लिए {items} जोड़ें',
    needIncome: 'अपनी आमदनी',
    needHistory: { one: 'खर्च का 1 और सप्ताह', other: 'खर्च के {n} और सप्ताह' },
  },
  income: {
    shape: 'आपको भुगतान कैसे मिलता है?',
    amountDaily: 'हर काम वाले दिन की रकम',
    dayOfMonth: 'महीने का दिन',
    everyMonths: 'कितने महीने में एक बार',
    cashBody: 'आज बैंक और नकद मिलाकर आपके पास कितना है। वैकल्पिक, और सिर्फ़ इसी फ़ोन पर।',
  },
  goal: { needDate: 'आगे की कोई तारीख़ चुनें' },
  labs: { hint: 'आज का लक्ष्य और बचत लक्ष्य, आपके फ़ोन पर निकाले गए' },
});

export const forecastTa = over({
  overToday: 'கொஞ்சம் அதிகமாகிவிட்டது, நாளைய இலக்கு தானாகச் சரியாகும்',
  local: 'இது உங்கள் தொலைபேசியிலேயே கணக்கிடப்படுகிறது. எதுவும் வெளியே செல்லாது.',
  explainTitle: 'இது எப்படிக் கணக்கிடப்பட்டது',
  explainLink: 'இது எப்படிக் கணக்கிடப்பட்டது?',
  explain: {
    cashEstimated: 'கையில் உள்ள பணம், மதிப்பீடு: {amount}',
    buffer: 'பாதுகாப்புக்காக ஒதுக்கியது: {amount}',
    tightUntilPayday: '{date} அன்று சம்பளம் வரும் வரை இறுக்கமாக இருக்கும்',
  },
  chart: { noCash: 'கையில் உள்ள பணத்தைச் சொல்லாவிட்டால் இது இன்றிலிருந்து ஏற்படும் மாற்றத்தைக் காட்டும்.' },
  goals: { none: 'எதற்காகச் சேமிக்கிறீர்கள்?', ways: 'பற்றாக்குறையை ஈடுசெய்யும் வழிகள்' },
  lever: { moveDate: 'தேதியை {date} ஆக மாற்றுங்கள்' },
  asks: {
    income: {
      title: 'உங்கள் வருமானத்தைச் சேர்க்கவும்',
      body: 'உங்கள் வருமானத்தைச் சேர்த்தால் அடுத்த 3 மாதங்கள் எப்படி இருக்கும் எனக் காட்டுவேன்.',
      action: 'உங்கள் வருமானத்தைச் சேர்க்கவும்',
    },
    cash: {
      title: 'கையில் உள்ள பணத்தைச் சேர்க்கவும்',
      body: 'இது விருப்பமானது. இது இலக்கைத் துல்லியமாக்கும்.',
      action: 'கையில் உள்ள பணத்தைச் சேர்க்கவும்',
    },
  },
  home: {
    setup: 'இலக்கைப் பார்க்க உங்கள் வருமானத்தைச் சேர்க்கவும்',
    needs: 'Waves உங்களுக்காகக் கணிக்க {items} சேர்க்கவும்',
    needIncome: 'உங்கள் வருமானம்',
    needHistory: { one: 'செலவின் இன்னொரு வாரம்', other: 'செலவின் மேலும் {n} வாரங்கள்' },
  },
  income: {
    shape: 'உங்களுக்கு எப்படிச் சம்பளம் வருகிறது?',
    amountDaily: 'வேலை செய்யும் நாளுக்கான தொகை',
    dayOfMonth: 'மாதத்தின் நாள்',
    everyMonths: 'எத்தனை மாதங்களுக்கு ஒரு முறை',
    cashBody: 'இன்று வங்கியிலும் கையிலும் சேர்த்து உங்களிடம் உள்ளது. விருப்பமானது, இந்தத் தொலைபேசியில் மட்டும்.',
  },
  goal: { needDate: 'எதிர்காலத் தேதி ஒன்றைத் தேர்வு செய்யுங்கள்' },
  labs: { hint: 'இன்றைய இலக்கும் சேமிப்பு இலக்குகளும், உங்கள் தொலைபேசியிலேயே கணக்கிடப்படுகின்றன' },
});

export const forecastAr = over({
  overToday: 'زدت قليلًا، وسيتعدّل هدف الغد تلقائيًا',
  local: 'يُحسب هذا على هاتفك. لا شيء يغادره.',
  explainTitle: 'كيف يُحسب هذا',
  explainLink: 'كيف يُحسب هذا؟',
  explain: {
    cashEstimated: 'النقد المتوفر، تقدير: {amount}',
    buffer: 'مبلغ محجوز للاحتياط: {amount}',
    tightUntilPayday: 'الوضع ضيّق حتى يوم الراتب في {date}',
  },
  chart: { noCash: 'من دون إدخال النقد المتوفر يعرض هذا التغيّر منذ اليوم.' },
  goals: { none: 'لماذا تدّخر؟', ways: 'طرق لسدّ الفجوة' },
  lever: { moveDate: 'انقل الموعد إلى {date}' },
  asks: {
    income: {
      title: 'أضف دخلك',
      body: 'أضف دخلك وسأعرض لك كيف ستكون الأشهر الثلاثة القادمة.',
      action: 'أضف دخلك',
    },
    cash: {
      title: 'أضف النقد المتوفر',
      body: 'اختياري. يجعل الهدف أدق.',
      action: 'أضف النقد المتوفر',
    },
  },
  home: {
    setup: 'أضف دخلك لترى هدفك',
    needs: 'أضف {items} كي تتمكن Waves من التوقع لك',
    needIncome: 'دخلك',
    needHistory: {
      zero: 'لا أسابيع إضافية من المصروفات',
      one: 'أسبوع إضافي من المصروفات',
      two: 'أسبوعين إضافيين من المصروفات',
      few: '{n} أسابيع إضافية من المصروفات',
      many: '{n} أسبوعًا إضافيًا من المصروفات',
      other: '{n} أسبوع إضافي من المصروفات',
    },
  },
  income: {
    shape: 'كيف يصلك الدخل؟',
    amountDaily: 'المبلغ عن كل يوم عمل',
    dayOfMonth: 'يوم الشهر',
    everyMonths: 'كل كم شهرًا',
    cashBody: 'ما لديك اليوم في البنك ونقدًا. اختياري، وعلى هذا الهاتف فقط.',
  },
  goal: { needDate: 'اختر تاريخًا في المستقبل' },
  labs: { hint: 'هدف اليوم وأهدافك، يُحسبان على هاتفك' },
});
