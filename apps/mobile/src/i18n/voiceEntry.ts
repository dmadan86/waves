/** Copy for the mic's entry flow (idle, listening, review, saved): en, ta, hi, ar. */

import type { PluralForms } from './index';

export interface VoiceEntryStrings {
  title: string;
  close: string;
  startOver: string;
  idleTitle: string;
  idleSub: string;
  speak: string;
  /** The small link under the mic that opens the keyboard. */
  typeInstead: string;
  typePlaceholder: string;
  starting: string;
  listening: string;
  finishing: string;
  /** {example}. */
  hint: string;
  hintExample: string;
  entriesSoFar: PluralForms;
  tapToFinish: string;
  checkBeforeSaving: string;
  reviewOne: string;
  reviewMany: string;
  whatYouSaid: string;
  editHeard: string;
  found: PluralForms;
  /** {n}. */
  toCheck: string;
  today: string;
  income: string;
  tapToChange: string;
  /** {a}, {b}. */
  wasIt: string;
  /** {amount}. */
  total: string;
  /** {amount}. */
  each: string;
  /** {amount}. */
  totalOrEach: string;
  whichDollars: string;
  usDollars: string;
  audDollars: string;
  /** {first}, {second}. */
  twoEntries: string;
  discard: string;
  tapEditSwipe: string;
  /** {name}. */
  editEntry: string;
  whatFor: string;
  category: string;
  date: string;
  done: string;
  /** {a}, {b}. */
  typeTheOne: string;
  removeEntry: string;
  needChoice: PluralForms;
  nothingReady: string;
  /** {amount}. */
  saveExpense: string;
  /** {amount}. */
  saveIncome: string;
  /** {n}. */
  saveMixed: string;
  saving: string;
  savedOne: string;
  /** {n}. */
  savedMany: string;
  /** {amount}, {date}. */
  savedLine: string;
  undo: string;
  removed: string;
  anythingElse: string;
  savingTo: string;
  /** {n}. */
  splitEqually: string;
  saveTo: string;
  personal: string;
  errNoAmount: string;
  addMore: string;
  errSaveFirst: string;
  errSave: string;
  errUndo: string;
}

export const voiceEntryEn: VoiceEntryStrings = {
  title: 'Say it',
  close: 'Close',
  startOver: 'Start over',
  idleTitle: 'Just say it.',
  idleSub: 'Tell me what you spent.',
  speak: 'Start speaking',
  typeInstead: 'Type instead',
  typePlaceholder: 'Or type an entry',
  starting: 'Starting',
  listening: 'Listening',
  finishing: 'Finishing',
  hint: 'Try “{example}”',
  hintExample: 'coffee 30, cab 120',
  entriesSoFar: { one: '{n} entry so far', other: '{n} entries so far' },
  tapToFinish: 'Tap to finish',
  checkBeforeSaving: 'You can check each entry before saving.',
  reviewOne: 'Review entry',
  reviewMany: 'Review entries',
  whatYouSaid: 'What you said',
  editHeard: 'Edit what you said',
  found: { one: 'Found {n} entry', other: 'Found {n} entries' },
  toCheck: '{n} to check',
  today: 'Today',
  income: 'Income',
  tapToChange: 'Tap to change',
  wasIt: 'Was it {a} or {b}?',
  total: '{amount} total',
  each: '{amount} each',
  totalOrEach: 'Is {amount} the total or for each?',
  whichDollars: 'US or Australian dollars?',
  usDollars: 'US dollars',
  audDollars: 'Australian dollars',
  twoEntries: '{first} and {second} separately',
  discard: 'Discard',
  tapEditSwipe: 'Tap to edit, or swipe to remove.',
  editEntry: 'Edit {name}',
  whatFor: 'What was it for?',
  category: 'Category',
  date: 'Date',
  done: 'Done',
  typeTheOne: 'Heard {a} or {b}. Type the one it was.',
  removeEntry: 'Remove entry',
  needChoice: {
    one: '{n} needs a choice before it can be saved',
    other: '{n} need a choice before they can be saved',
  },
  nothingReady: 'Nothing ready to save yet',
  saveExpense: 'Save {amount} expense',
  saveIncome: 'Save {amount} income',
  saveMixed: 'Save {n} entries',
  saving: 'Saving…',
  savedOne: 'Saved 1 entry',
  savedMany: 'Saved {n} entries',
  savedLine: '{amount} · {date}',
  undo: 'Undo',
  removed: 'Removed.',
  anythingElse: 'Anything else?',
  savingTo: 'Saving to',
  splitEqually: 'Split equally among {n}',
  saveTo: 'Save to',
  personal: 'Personal',
  errNoAmount: 'I did not catch an amount. Try again, or type it.',
  addMore: 'Add more',
  errSaveFirst: 'Save these first, then say that one.',
  errSave: 'Could not save. Nothing was lost. Try again.',
  errUndo: 'Could not remove it. Try again.',
};

export const voiceEntryHi: VoiceEntryStrings = {
  title: 'बोलिए',
  close: 'बंद करें',
  startOver: 'फिर से शुरू करें',
  idleTitle: 'बस बोल दीजिए।',
  idleSub: 'बताइए आपने क्या खर्च किया।',
  speak: 'बोलना शुरू करें',
  typeInstead: 'टाइप करें',
  typePlaceholder: 'या एंट्री टाइप करें',
  starting: 'शुरू हो रहा है',
  listening: 'सुन रहा है',
  finishing: 'पूरा हो रहा है',
  hint: 'कहकर देखें “{example}”',
  hintExample: 'कॉफ़ी 30, कैब 120',
  entriesSoFar: { one: 'अब तक {n} एंट्री', other: 'अब तक {n} एंट्री' },
  tapToFinish: 'पूरा करने के लिए टैप करें',
  checkBeforeSaving: 'सेव करने से पहले हर एंट्री जाँच सकते हैं।',
  reviewOne: 'एंट्री देखें',
  reviewMany: 'एंट्रियाँ देखें',
  whatYouSaid: 'आपने कहा',
  editHeard: 'जो कहा उसे बदलें',
  found: { one: '{n} एंट्री मिली', other: '{n} एंट्रियाँ मिलीं' },
  toCheck: '{n} जाँचनी हैं',
  today: 'आज',
  income: 'आमदनी',
  tapToChange: 'बदलने के लिए टैप करें',
  wasIt: 'क्या यह {a} था या {b}?',
  total: 'कुल {amount}',
  each: 'हर एक {amount}',
  totalOrEach: 'क्या {amount} कुल है या हर एक का?',
  whichDollars: 'अमेरिकी या ऑस्ट्रेलियाई डॉलर?',
  usDollars: 'अमेरिकी डॉलर',
  audDollars: 'ऑस्ट्रेलियाई डॉलर',
  twoEntries: '{first} और {second} अलग-अलग',
  discard: 'हटाएँ',
  tapEditSwipe: 'बदलने के लिए टैप करें, हटाने के लिए स्वाइप करें।',
  editEntry: '{name} बदलें',
  whatFor: 'यह किसलिए था?',
  category: 'श्रेणी',
  date: 'तारीख़',
  done: 'हो गया',
  typeTheOne: '{a} या {b} सुना। जो सही है वह टाइप करें।',
  removeEntry: 'एंट्री हटाएँ',
  needChoice: {
    one: 'सेव करने से पहले {n} एंट्री में चुनाव करना है',
    other: 'सेव करने से पहले {n} एंट्रियों में चुनाव करना है',
  },
  nothingReady: 'अभी सेव करने के लिए कुछ तैयार नहीं',
  saveExpense: '{amount} का खर्च सेव करें',
  saveIncome: '{amount} की आमदनी सेव करें',
  saveMixed: '{n} एंट्रियाँ सेव करें',
  saving: 'सेव हो रहा है…',
  savedOne: '1 एंट्री सेव हुई',
  savedMany: '{n} एंट्रियाँ सेव हुईं',
  savedLine: '{amount} · {date}',
  undo: 'पूर्ववत करें',
  removed: 'हटा दिया।',
  anythingElse: 'कुछ और?',
  savingTo: 'यहाँ सेव होगा',
  splitEqually: '{n} लोगों में बराबर बँटेगा',
  saveTo: 'यहाँ सेव करें',
  personal: 'निजी',
  errNoAmount: 'रकम सुनाई नहीं दी। फिर से बोलें या टाइप करें।',
  addMore: 'और जोड़ें',
  errSaveFirst: 'पहले इन्हें सेव करें, फिर वह बोलें।',
  errSave: 'सेव नहीं हो सका। कुछ खोया नहीं है। फिर कोशिश करें।',
  errUndo: 'हटाया नहीं जा सका। फिर कोशिश करें।',
};

export const voiceEntryTa: VoiceEntryStrings = {
  title: 'சொல்லுங்கள்',
  close: 'மூடு',
  startOver: 'மீண்டும் தொடங்கு',
  idleTitle: 'சொன்னால் போதும்.',
  idleSub: 'என்ன செலவு செய்தீர்கள் என்று சொல்லுங்கள்.',
  speak: 'பேசத் தொடங்குங்கள்',
  typeInstead: 'தட்டச்சு செய்யுங்கள்',
  typePlaceholder: 'அல்லது பதிவை தட்டச்சு செய்யுங்கள்',
  starting: 'தொடங்குகிறது',
  listening: 'கேட்கிறது',
  finishing: 'முடிக்கிறது',
  hint: 'இப்படிச் சொல்லுங்கள் “{example}”',
  hintExample: 'காபி 30, கேப் 120',
  entriesSoFar: { one: 'இதுவரை {n} பதிவு', other: 'இதுவரை {n} பதிவுகள்' },
  tapToFinish: 'முடிக்க தட்டவும்',
  checkBeforeSaving: 'சேமிக்கும் முன் ஒவ்வொரு பதிவையும் சரிபார்க்கலாம்.',
  reviewOne: 'பதிவைப் பாருங்கள்',
  reviewMany: 'பதிவுகளைப் பாருங்கள்',
  whatYouSaid: 'நீங்கள் சொன்னது',
  editHeard: 'சொன்னதை மாற்று',
  found: { one: '{n} பதிவு கிடைத்தது', other: '{n} பதிவுகள் கிடைத்தன' },
  toCheck: '{n} சரிபார்க்க',
  today: 'இன்று',
  income: 'வருமானம்',
  tapToChange: 'மாற்ற தட்டவும்',
  wasIt: 'இது {a} ஆ அல்லது {b} ஆ?',
  total: 'மொத்தம் {amount}',
  each: 'ஒவ்வொன்றும் {amount}',
  totalOrEach: '{amount} மொத்தமா அல்லது ஒவ்வொன்றுக்கா?',
  whichDollars: 'அமெரிக்க அல்லது ஆஸ்திரேலிய டாலர்?',
  usDollars: 'அமெரிக்க டாலர்',
  audDollars: 'ஆஸ்திரேலிய டாலர்',
  twoEntries: '{first} மற்றும் {second} தனித்தனியாக',
  discard: 'நீக்கு',
  tapEditSwipe: 'மாற்ற தட்டவும், நீக்க ஸ்வைப் செய்யவும்.',
  editEntry: '{name} மாற்று',
  whatFor: 'எதற்காக?',
  category: 'வகை',
  date: 'தேதி',
  done: 'முடிந்தது',
  typeTheOne: '{a} அல்லது {b} என்று கேட்டது. சரியானதை தட்டச்சு செய்யுங்கள்.',
  removeEntry: 'பதிவை நீக்கு',
  needChoice: {
    one: 'சேமிக்கும் முன் {n} பதிவில் தேர்வு தேவை',
    other: 'சேமிக்கும் முன் {n} பதிவுகளில் தேர்வு தேவை',
  },
  nothingReady: 'சேமிக்க இன்னும் எதுவும் தயாராக இல்லை',
  saveExpense: '{amount} செலவைச் சேமி',
  saveIncome: '{amount} வருமானத்தைச் சேமி',
  saveMixed: '{n} பதிவுகளைச் சேமி',
  saving: 'சேமிக்கிறது…',
  savedOne: '1 பதிவு சேமிக்கப்பட்டது',
  savedMany: '{n} பதிவுகள் சேமிக்கப்பட்டன',
  savedLine: '{amount} · {date}',
  undo: 'செயல்தவிர்',
  removed: 'நீக்கப்பட்டது.',
  anythingElse: 'வேறு ஏதாவது?',
  savingTo: 'இங்கே சேமிக்கப்படும்',
  splitEqually: '{n} பேருக்குச் சமமாகப் பிரிக்கப்படும்',
  saveTo: 'இங்கே சேமி',
  personal: 'தனிப்பட்டது',
  errNoAmount: 'தொகை கேட்கவில்லை. மீண்டும் சொல்லுங்கள் அல்லது தட்டச்சு செய்யுங்கள்.',
  addMore: 'மேலும் சேர்',
  errSaveFirst: 'முதலில் இவற்றைச் சேமியுங்கள், பிறகு அதைச் சொல்லுங்கள்.',
  errSave: 'சேமிக்க முடியவில்லை. எதுவும் இழக்கப்படவில்லை. மீண்டும் முயலுங்கள்.',
  errUndo: 'நீக்க முடியவில்லை. மீண்டும் முயலுங்கள்.',
};

export const voiceEntryAr: VoiceEntryStrings = {
  title: 'قُل',
  close: 'إغلاق',
  startOver: 'ابدأ من جديد',
  idleTitle: 'فقط قلها.',
  idleSub: 'أخبرني بما أنفقت.',
  speak: 'ابدأ التحدث',
  typeInstead: 'اكتب بدلًا من ذلك',
  typePlaceholder: 'أو اكتب إدخالًا',
  starting: 'جارٍ البدء',
  listening: 'يستمع',
  finishing: 'جارٍ الإنهاء',
  hint: 'جرّب أن تقول «{example}»',
  hintExample: 'قهوة 30، تاكسي 120',
  entriesSoFar: {
    one: 'إدخال واحد حتى الآن',
    two: 'إدخالان حتى الآن',
    other: '{n} إدخالات حتى الآن',
  },
  tapToFinish: 'اضغط للإنهاء',
  checkBeforeSaving: 'يمكنك فحص كل إدخال قبل الحفظ.',
  reviewOne: 'مراجعة الإدخال',
  reviewMany: 'مراجعة الإدخالات',
  whatYouSaid: 'ما قلته',
  editHeard: 'عدّل ما قلته',
  found: {
    one: 'تم العثور على إدخال واحد',
    two: 'تم العثور على إدخالين',
    other: 'تم العثور على {n} إدخالات',
  },
  toCheck: '{n} للفحص',
  today: 'اليوم',
  income: 'دخل',
  tapToChange: 'اضغط للتغيير',
  wasIt: 'هل كان {a} أم {b}؟',
  total: '{amount} إجمالًا',
  each: '{amount} لكل واحد',
  totalOrEach: 'هل {amount} هو الإجمالي أم لكل واحد؟',
  whichDollars: 'دولار أمريكي أم أسترالي؟',
  usDollars: 'دولار أمريكي',
  audDollars: 'دولار أسترالي',
  twoEntries: '{first} و{second} منفصلين',
  discard: 'تجاهل',
  tapEditSwipe: 'اضغط للتعديل، أو اسحب للحذف.',
  editEntry: 'تعديل {name}',
  whatFor: 'لأي غرض؟',
  category: 'الفئة',
  date: 'التاريخ',
  done: 'تم',
  typeTheOne: 'سمعت {a} أو {b}. اكتب الصحيح.',
  removeEntry: 'حذف الإدخال',
  needChoice: {
    one: 'إدخال واحد يحتاج إلى اختيار قبل أن يُحفظ',
    two: 'إدخالان يحتاجان إلى اختيار قبل أن يُحفظا',
    other: '{n} إدخالات تحتاج إلى اختيار قبل أن تُحفظ',
  },
  nothingReady: 'لا شيء جاهز للحفظ بعد',
  saveExpense: 'حفظ مصروف {amount}',
  saveIncome: 'حفظ دخل {amount}',
  saveMixed: 'حفظ {n} إدخالات',
  saving: 'جارٍ الحفظ…',
  savedOne: 'تم حفظ إدخال واحد',
  savedMany: 'تم حفظ {n} إدخالات',
  savedLine: '{amount} · {date}',
  undo: 'تراجع',
  removed: 'تمت الإزالة.',
  anythingElse: 'هل من شيء آخر؟',
  savingTo: 'الحفظ في',
  splitEqually: 'يُقسَّم بالتساوي بين {n}',
  saveTo: 'الحفظ في',
  personal: 'شخصي',
  errNoAmount: 'لم ألتقط مبلغًا. حاول مرة أخرى أو اكتبه.',
  addMore: 'أضف المزيد',
  errSaveFirst: 'احفظ هذه أولًا، ثم قل ذلك.',
  errSave: 'تعذّر الحفظ. لم يضع شيء. حاول مرة أخرى.',
  errUndo: 'تعذّرت الإزالة. حاول مرة أخرى.',
};
