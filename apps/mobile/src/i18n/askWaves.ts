/** Copy for Ask Waves' voice entry: the listening area, the idle page and the expense card. */

export interface AskWavesStrings {
  idleTitle: string;
  idleSub: string;
  tryExample: string;
  examples: readonly [string, string, string];
  speakCta: string;
  typePlaceholder: string;
  starting: string;
  listening: string;
  finishing: string;
  /** {example}. */
  hint: string;
  hintExample: string;
  tapToFinish: string;
  cancel: string;
  done: string;
  youSaid: string;
  foundOne: string;
  /** {n}: entries still needing a choice. */
  toCheck: string;
  /** {options}: "A, B or C". */
  wasIt: string;
  or: string;
  pickAmount: string;
  nothingReady: string;
  /** {amount}. */
  save: string;
  saving: string;
  /** {amount}, {date}. */
  savedLine: string;
  undo: string;
  discard: string;
  edit: string;
  anythingElse: string;
  today: string;
  couldNotSave: string;
  tellTitle: string;
  reviewTitle: string;
  reviewTitleMany: string;
  tellIdleTitle: string;
  tellIdleSub: string;
  tellExamples: readonly [string, string, string];
  typeEntry: string;
  review: string;
  startOver: string;
  /** {n}. */
  foundMany: string;
  /** {n}. */
  needsChoice: string;
  justTellMe: string;
  readyExample: string;
  startSpeaking: string;
  orTypeExpense: string;
  finishSpeaking: string;
  gettingReady: string;
  whichAmount: string;
  differentAmount: string;
  /** {a}, {b}. */
  twoExpenses: string;
  allSet: string;
  /** {n}, {amount}. */
  savedCount: string;
  sayAnother: string;
  removeExpense: string;
  /** {category}, {date}. */
  categoryDate: string;
  /** {n}, {amount}. */
  saveMany: string;
  /** {amount}. */
  saveOneTotal: string;
  /** {n}. */
  heldBack: string;
  editExpense: string;
  tryAgain: string;
  typeInstead: string;
  errPermission: string;
  errUnavailable: string;
  errNoSpeech: string;
  errNetwork: string;
  errService: string;
  errSave: string;
  errPartial: string;
  notAnExpense: string;
  expenseSaved: string;
  /** {n}. */
  expensesSaved: string;
  total: string;
  personal: string;
  searchGroups: string;
  recentGroups: string;
  allGroups: string;
  changeGroup: string;
  noGroupMatch: string;
  savedShort: string;
  /** {n}, {amount}. */
  savedTally: string;
  openSettings: string;
  creditsBlockedPlain: string;
  discarded: string;
  undone: string;
  amountPlaceholder: string;
}

export const askWavesEn: AskWavesStrings = {
  idleTitle: 'Ask about your money',
  idleSub: 'Ask by voice or type. Answers come from your own records.',
  tryExample: 'Try an example',
  examples: ['Chai 30, auto 120', 'Dinner 800 split with Ravi', 'How much did I spend on food?'],
  speakCta: 'Tap or hold to speak',
  typePlaceholder: 'Or type…',
  starting: 'Starting',
  listening: 'Listening',
  finishing: 'Finishing',
  hint: 'Try “{example}”',
  hintExample: 'Chai 30, auto 120',
  tapToFinish: 'Tap anywhere to finish',
  cancel: 'Cancel',
  done: 'Done',
  youSaid: 'What you said',
  foundOne: 'Found 1 entry',
  toCheck: '{n} to check',
  wasIt: 'Was it {options}?',
  or: 'or',
  pickAmount: 'Pick the amount to save',
  nothingReady: 'Nothing ready to save yet',
  save: 'Save {amount} expense',
  saving: 'Saving…',
  savedLine: 'Saved 1 entry · {amount} · {date}',
  undo: 'Undo',
  discard: 'Discard',
  edit: 'Edit',
  anythingElse: 'Anything else?',
  today: 'Today',
  couldNotSave: 'Could not save. Try again.',
  tellTitle: 'Tell Waves',
  reviewTitle: 'Review entry',
  reviewTitleMany: 'Review entries',
  tellIdleTitle: 'What did you spend?',
  tellIdleSub: 'Speak naturally. You can review several entries before saving.',
  tellExamples: [
    'Chai 30, auto 120',
    'Lunch 250, taxi 300, coffee 80',
    'Dinner 800 split with Ravi',
  ],
  typeEntry: 'Or type an entry',
  review: 'Review',
  startOver: 'Start over',
  foundMany: 'Found {n} entries',
  needsChoice: '{n} needs a choice before it can be saved',
  justTellMe: 'Just tell me.',
  readyExample: 'Chai 30, auto 120',
  startSpeaking: 'Start speaking',
  orTypeExpense: 'Or type an expense',
  finishSpeaking: 'Finish speaking',
  gettingReady: 'Getting it ready…',
  whichAmount: 'Which amount did you mean?',
  differentAmount: 'Enter a different amount',
  twoExpenses: '2 expenses: {a} + {b}',
  allSet: 'All set.',
  savedCount: '{n} saved · {amount}',
  sayAnother: 'Say another',
  removeExpense: 'Remove expense',
  categoryDate: '{category} · {date}',
  saveMany: 'Save {n} expenses · {amount}',
  saveOneTotal: 'Save 1 expense · {amount}',
  heldBack: '{n} needs an answer and will not be saved yet',
  editExpense: 'Edit expense',
  tryAgain: 'Try again',
  typeInstead: 'Type it instead',
  errPermission: 'Waves needs the microphone to listen. You can allow it in Settings, or type it.',
  errUnavailable: 'Voice is not available on this phone right now. You can type it instead.',
  errNoSpeech: 'I did not catch anything. Try again, or type it.',
  errNetwork: 'No connection. Your words are kept. Try again when you are back online.',
  errService: 'Something went wrong on our side. Your words are kept. Try again in a moment.',
  errSave: 'Could not save. Nothing was lost. Try again.',
  errPartial: 'Some were saved and some were not. The rest are still here to try again.',
  creditsBlockedPlain: "I can't answer that one without credits. Add credits for a smarter answer.",
  discarded: 'Not saved.',
  undone: 'Removed.',
  amountPlaceholder: 'Amount',
  savedTally: '{n} saved today · {amount}',
  openSettings: 'Open settings',
  savedShort: 'Saved.',
  searchGroups: 'Search groups',
  recentGroups: 'Recent',
  allGroups: 'All groups',
  changeGroup: 'Change',
  noGroupMatch: 'No group matches.',
  expenseSaved: 'Expense saved',
  expensesSaved: '{n} expenses saved',
  total: 'Total',
  personal: 'Personal',
  notAnExpense: 'That is not an expense. To remind someone, use Remind on their balance.',
};

// The sentences people read are translated; short labels still read the English until the next pass.
export const askWavesHi: AskWavesStrings = {
  idleTitle: 'अपने पैसों के बारे में पूछें',
  idleSub: 'बोलकर या टाइप करके पूछें। जवाब आपके अपने रिकॉर्ड से आते हैं।',
  tryExample: 'कोई उदाहरण आज़माएँ',
  examples: ['चाय 30, ऑटो 120', 'रवि के साथ बाँटकर डिनर 800', 'खाने पर मैंने कितना खर्च किया?'],
  speakCta: 'बोलने के लिए टैप करें या दबाए रखें',
  typePlaceholder: 'या टाइप करें…',
  starting: 'शुरू हो रहा है',
  listening: 'सुन रहे हैं',
  finishing: 'पूरा हो रहा है',
  hint: '“{example}” बोलकर देखें',
  hintExample: 'चाय 30, ऑटो 120',
  tapToFinish: 'पूरा करने के लिए कहीं भी टैप करें',
  cancel: 'रद्द करें',
  done: 'हो गया',
  youSaid: 'आपने क्या कहा',
  foundOne: '1 एंट्री मिली',
  toCheck: '{n} जाँचनी हैं',
  wasIt: 'क्या यह {options} था?',
  or: 'या',
  pickAmount: 'सेव करने के लिए रकम चुनें',
  nothingReady: 'अभी सेव करने के लिए कुछ तैयार नहीं',
  save: '{amount} का खर्च सहेजें',
  saving: 'सहेज रहे हैं…',
  savedLine: '1 एंट्री सेव हुई · {amount} · {date}',
  undo: 'पूर्ववत करें',
  discard: 'हटाएँ',
  edit: 'बदलें',
  anythingElse: 'और कुछ?',
  today: 'आज',
  couldNotSave: 'सेव नहीं हो सका। फिर कोशिश करें।',
  tellTitle: 'Waves को बताएँ',
  reviewTitle: 'एंट्री जाँचें',
  reviewTitleMany: 'एंट्रियाँ जाँचें',
  tellIdleTitle: 'आपने क्या खर्च किया?',
  tellIdleSub: 'आराम से बोलिए। सेव करने से पहले कई एंट्री देख सकते हैं।',
  tellExamples: ['चाय 30, ऑटो 120', 'लंच 250, टैक्सी 300, कॉफ़ी 80', 'डिनर 800, रवि के साथ बाँटा'],
  typeEntry: 'या एंट्री टाइप करें',
  review: 'जाँचें',
  startOver: 'फिर से शुरू करें',
  foundMany: '{n} एंट्रियाँ मिलीं',
  needsChoice: 'सेव करने से पहले {n} में आपको चुनना होगा',
  justTellMe: 'बस बोल दीजिए।',
  readyExample: 'चाय 30, ऑटो 120',
  startSpeaking: 'बोलना शुरू करें',
  orTypeExpense: 'या खर्च टाइप करें',
  finishSpeaking: 'बोलना खत्म करें',
  gettingReady: 'तैयार हो रहा है…',
  whichAmount: 'आपका मतलब कौन सी रकम था?',
  differentAmount: 'दूसरी रकम डालें',
  twoExpenses: '2 खर्च: {a} + {b}',
  allSet: 'सब हो गया।',
  savedCount: '{n} सेव हुए · {amount}',
  sayAnother: 'एक और बोलें',
  removeExpense: 'खर्च हटाएँ',
  categoryDate: '{category} · {date}',
  saveMany: '{n} खर्च सहेजें · {amount}',
  saveOneTotal: '1 खर्च सहेजें · {amount}',
  heldBack: '{n} में जवाब चाहिए, वह अभी सेव नहीं होगा',
  editExpense: 'खर्च बदलें',
  tryAgain: 'फिर कोशिश करें',
  typeInstead: 'टाइप करके बताएँ',
  errPermission: 'सुनने के लिए Waves को माइक्रोफ़ोन चाहिए। आप इसे सेटिंग्स में अनुमति दे सकते हैं, या टाइप करें।',
  errUnavailable: 'इस फ़ोन पर अभी आवाज़ उपलब्ध नहीं है। आप इसकी जगह टाइप कर सकते हैं।',
  errNoSpeech: 'कुछ सुनाई नहीं दिया। फिर कोशिश करें, या टाइप करें।',
  errNetwork: 'कनेक्शन नहीं है। आपके शब्द रखे हैं। ऑनलाइन होने पर फिर कोशिश करें।',
  errService: 'हमारी तरफ़ कुछ गड़बड़ हो गई। आपके शब्द रखे हैं। थोड़ी देर में फिर कोशिश करें।',
  errSave: 'सेव नहीं हो सका। कुछ खोया नहीं है। फिर कोशिश करें।',
  errPartial: 'कुछ सेव हुए और कुछ नहीं। बाकी यहीं हैं, फिर कोशिश करें।',
  creditsBlockedPlain: 'क्रेडिट के बिना मैं इसका जवाब नहीं दे सकता। बेहतर जवाब के लिए क्रेडिट जोड़ें।',
  discarded: 'सेव नहीं किया।',
  undone: 'हटा दिया।',
  amountPlaceholder: 'राशि',
  savedTally: 'आज {n} सेव हुए · {amount}',
  openSettings: 'सेटिंग्स खोलें',
  savedShort: 'सेव हो गया।',
  searchGroups: 'ग्रुप खोजें',
  recentGroups: 'हाल के',
  allGroups: 'सभी ग्रुप',
  changeGroup: 'बदलें',
  noGroupMatch: 'कोई ग्रुप नहीं मिला।',
  expenseSaved: 'खर्च सेव हुआ',
  expensesSaved: '{n} खर्च सेव हुए',
  total: 'कुल',
  personal: 'निजी',
  notAnExpense: 'यह खर्च नहीं है। किसी को याद दिलाने के लिए उनके बैलेंस पर याद दिलाएँ चुनें।',
};
export const askWavesTa: AskWavesStrings = {
  ...askWavesEn,
  idleTitle: 'உங்கள் பணத்தைப் பற்றிக் கேளுங்கள்',
  idleSub: 'பேசியோ தட்டச்சு செய்தோ கேளுங்கள். பதில்கள் உங்கள் சொந்தப் பதிவுகளிலிருந்து வரும்.',
  examples: ['டீ 30, ஆட்டோ 120', 'ரவியுடன் பிரித்து இரவு உணவு 800', 'உணவுக்கு நான் எவ்வளவு செலவு செய்தேன்?'],
  speakCta: 'பேச தட்டவும் அல்லது அழுத்திப் பிடிக்கவும்',
  tapToFinish: 'முடிக்க எங்கு வேண்டுமானாலும் தட்டவும்',
  pickAmount: 'சேமிக்க வேண்டிய தொகையைத் தேர்ந்தெடுங்கள்',
  nothingReady: 'சேமிக்க இன்னும் எதுவும் தயாராக இல்லை',
  couldNotSave: 'சேமிக்க முடியவில்லை. மீண்டும் முயலுங்கள்.',
  tellIdleTitle: 'என்ன செலவு செய்தீர்கள்?',
  tellIdleSub: 'இயல்பாகப் பேசுங்கள். சேமிக்கும் முன் பல பதிவுகளைப் பார்க்கலாம்.',
  typeEntry: 'அல்லது பதிவை தட்டச்சு செய்யுங்கள்',
  orTypeExpense: 'அல்லது செலவை தட்டச்சு செய்யுங்கள்',
  whichAmount: 'எந்தத் தொகையைச் சொன்னீர்கள்?',
  differentAmount: 'வேறு தொகையை உள்ளிடுங்கள்',
  errPermission: 'கேட்க Waves-க்கு மைக்ரோஃபோன் தேவை. அமைப்புகளில் அனுமதிக்கலாம், அல்லது தட்டச்சு செய்யுங்கள்.',
  errUnavailable: 'இந்த ஃபோனில் இப்போது குரல் கிடைக்கவில்லை. அதற்குப் பதிலாக தட்டச்சு செய்யலாம்.',
  errNoSpeech: 'எதுவும் கேட்கவில்லை. மீண்டும் முயலுங்கள், அல்லது தட்டச்சு செய்யுங்கள்.',
  errNetwork: 'இணைப்பு இல்லை. உங்கள் வார்த்தைகள் வைக்கப்பட்டுள்ளன. ஆன்லைன் வந்ததும் மீண்டும் முயலுங்கள்.',
  errService: 'எங்கள் பக்கம் ஏதோ தவறு நடந்தது. உங்கள் வார்த்தைகள் வைக்கப்பட்டுள்ளன. சற்று நேரத்தில் மீண்டும் முயலுங்கள்.',
  errSave: 'சேமிக்க முடியவில்லை. எதுவும் இழக்கப்படவில்லை. மீண்டும் முயலுங்கள்.',
  errPartial: 'சில சேமிக்கப்பட்டன, சில சேமிக்கப்படவில்லை. மீதம் இங்கேயே உள்ளன, மீண்டும் முயலுங்கள்.',
  creditsBlockedPlain:
    'கிரெடிட் இல்லாமல் இதற்குப் பதில் சொல்ல முடியாது. சிறந்த பதிலுக்கு கிரெடிட்டைச் சேர்க்கவும்.',
  notAnExpense: 'இது செலவு அல்ல. ஒருவருக்கு நினைவூட்ட, அவர்களின் இருப்பில் நினைவூட்டு என்பதைப் பயன்படுத்துங்கள்.',
};
export const askWavesAr: AskWavesStrings = {
  ...askWavesEn,
  idleTitle: 'اسأل عن أموالك',
  idleSub: 'اسأل بالصوت أو بالكتابة. الإجابات تأتي من سجلاتك أنت.',
  examples: ['شاي 30، تاكسي 120', 'عشاء 800 مقسّم مع رافي', 'كم أنفقت على الطعام؟'],
  speakCta: 'اضغط أو استمر بالضغط للتحدث',
  tapToFinish: 'اضغط في أي مكان للإنهاء',
  pickAmount: 'اختر المبلغ المراد حفظه',
  nothingReady: 'لا شيء جاهز للحفظ بعد',
  couldNotSave: 'تعذّر الحفظ. حاول مرة أخرى.',
  tellIdleTitle: 'ماذا أنفقت؟',
  tellIdleSub: 'تحدّث بشكل طبيعي. يمكنك مراجعة عدة إدخالات قبل الحفظ.',
  typeEntry: 'أو اكتب إدخالًا',
  orTypeExpense: 'أو اكتب مصروفًا',
  whichAmount: 'أي مبلغ تقصد؟',
  differentAmount: 'أدخل مبلغًا آخر',
  errPermission: 'يحتاج Waves إلى الميكروفون للاستماع. يمكنك السماح به من الإعدادات، أو اكتب.',
  errUnavailable: 'الصوت غير متاح على هذا الهاتف الآن. يمكنك الكتابة بدلًا من ذلك.',
  errNoSpeech: 'لم ألتقط شيئًا. حاول مرة أخرى، أو اكتب.',
  errNetwork: 'لا يوجد اتصال. كلماتك محفوظة. حاول مرة أخرى عند عودة الإنترنت.',
  errService: 'حدث خطأ من جهتنا. كلماتك محفوظة. حاول مرة أخرى بعد قليل.',
  errSave: 'تعذّر الحفظ. لم يضع شيء. حاول مرة أخرى.',
  errPartial: 'حُفظ بعضها ولم يُحفظ بعضها. الباقي ما زال هنا لتحاول مرة أخرى.',
  creditsBlockedPlain: 'لا أستطيع الإجابة عن هذا دون رصيد. أضف رصيدًا للحصول على إجابة أذكى.',
  notAnExpense: 'هذا ليس مصروفًا. لتذكير شخص ما، استخدم تذكير على رصيده.',
};
