/**
 * Copy for Ask Waves v2: credits for advanced answers, the top-up card, the
 * new on-phone answers (vehicles, licence, loans, subscriptions, dates, kids),
 * the statement attachment, exports and the "Go" links, in all four languages.
 */

export interface AskV2Strings {
  /** {n}: credits left. */
  costOne: string;
  /** {cost}, {n}. */
  costMany: string;
  costUnknown: string;
  /** {cost}. */
  costEmpty: string;
  /** {left}, {limit}. */
  costPro: string;
  costProPlain: string;
  topupTitle: string;
  topupBody: string;
  /** {n}: credits one ad gives. */
  topupWatch: string;
  topupWatchPlain: string;
  topupPro: string;
  topupDone: string;
  topupUnavailable: string;
  topupNotCredited: string;
  topupPending: string;
  proOnlyTitle: string;
  proOnlyBody: string;
  topupRetry: string;
  topupRetryBody: string;
  topupMoreBody: string;
  /** {n}. */
  creditsLow: string;
  creditsZero: string;
  creditsBlocked: string;
  creditsAdd: string;
  quickAnswer: string;
  /** {n}. */
  renewalsText: string;
  /** {vehicle}, {kind}, {date}. */
  renewalOne: string;
  renewalsNone: string;
  noVehicles: string;
  /** {date}. */
  licenceOne: string;
  /** {n}. */
  licencesText: string;
  licenceNone: string;
  licenceNoExpiry: string;
  /** {n}. */
  loansText: string;
  /** {amount}. */
  loansOwe: string;
  /** {amount}. */
  loansOwed: string;
  loansNone: string;
  /** {n}. */
  emisText: string;
  /** {n}, {amount}. */
  subsText: string;
  subsNone: string;
  /** {n}. */
  datesText: string;
  datesNone: string;
  /** {n}. */
  kidsText: string;
  kidsNoneDue: string;
  /** {amount}, {when}. */
  kidsSpend: string;
  /** {when}. */
  kidsNothing: string;
  openVehicles: string;
  openLicence: string;
  openLoans: string;
  openSubs: string;
  openDates: string;
  openKids: string;
  openTransactions: string;
  attach: string;
  attachRemove: string;
  /** {name}, {n}. */
  attachChip: string;
  attachNeedsPro: string;
  attachSaved: string;
  attachEmpty: string;
  /** {n}, {when}. */
  exportReadyXlsx: string;
  /** {n}, {when}. */
  exportReadyPdf: string;
  exportShare: string;
  /** {when}. */
  exportNothing: string;
  exportFailed: string;
  exportPdfMissing: string;
  /** {n}: rows, for a table with no period (records, a model's figures). */
  exportReadyXlsxAll: string;
  /** {n}. */
  exportReadyPdfAll: string;
  exportNothingAll: string;
  exportCant: string;
  exportTitleAll: string;
  /** 409 EVENT_USED: the question's id was spent; ask again. */
  askAgain: string;
  /** {when}. */
  exportTitle: string;
  colDate: string;
  colDescription: string;
  colWhere: string;
  colCategory: string;
  colAmount: string;
  colCurrency: string;
  personal: string;
  sheetName: string;
  generatedOn: string;
}

export const askV2En: AskV2Strings = {
  costOne: 'Advanced answer · 1 credit ({n} left)',
  costMany: 'Advanced answer · {cost} credits ({n} left)',
  costUnknown: 'Advanced answer · uses credits',
  costEmpty: 'Advanced answer · {cost} credit · you have none left',
  costPro: 'Included in Pro ({left} of {limit} left)',
  costProPlain: 'Included in Pro',
  topupTitle: "You're out of credits",
  topupBody:
    'This question needs an advanced answer. Watch a short ad to top up and it runs straight away.',
  topupWatch: 'Watch an ad · +{n} credits',
  topupWatchPlain: 'Watch an ad for credits',
  topupPro: 'Get Pro',
  topupDone: 'Credits added',
  topupUnavailable: 'No ad is available right now. Try again later, or get Pro.',
  topupNotCredited: "The ad didn't finish, so no credits were added.",
  topupPending: 'Your credits are on their way. Ask again in a moment.',
  proOnlyTitle: 'Advanced answers need Pro',
  proOnlyBody:
    'This question needs an advanced answer, which comes with Pro. Questions about your own entries stay free.',
  topupRetry: 'Try again',
  topupRetryBody:
    "Your credits were added, but the answer didn't come through. Try again, no ad needed.",
  topupMoreBody:
    'Still not enough credits for this answer. Watch another ad to add credits, then ask again.',
  creditsLow: "You're low on credits ({n} left). Add credits to keep using smart answers.",
  creditsZero: "You're out of credits. Add credits to keep using smart answers.",
  creditsBlocked:
    "I can't answer that one without credits. Add credits for a smarter answer, or try one of these.",
  creditsAdd: 'Add credits',
  quickAnswer: 'Quick answer · add credits for smarter answers',
  renewalsText: '{n} renewals coming up',
  renewalOne: '{vehicle}: {kind} due {date}',
  renewalsNone: 'No renewal dates saved for your vehicles yet.',
  noVehicles: "You haven't added a vehicle yet.",
  licenceOne: 'Your driving licence expires on {date}.',
  licencesText: '{n} driving licences',
  licenceNone: 'No driving licence saved yet.',
  licenceNoExpiry: 'Your licence is saved without an expiry date.',
  loansText: '{n} open loans.',
  loansOwe: 'You still owe {amount}.',
  loansOwed: '{amount} is owed to you.',
  loansNone: 'No open loans.',
  emisText: '{n} EMIs coming up',
  subsText: '{n} repeating charges · about {amount} a month',
  subsNone: 'No repeating charges found yet.',
  datesText: '{n} dates coming up',
  datesNone: 'No dates saved yet.',
  kidsText: '{n} fees coming up',
  kidsNoneDue: 'No fees due for your kids right now.',
  kidsSpend: 'You spent {amount} on kids and school {when}.',
  kidsNothing: 'Nothing spent on kids or school {when}.',
  openVehicles: 'Open vehicles',
  openLicence: 'Open licence',
  openLoans: 'Open loans',
  openSubs: 'Open subscriptions',
  openDates: 'Open dates',
  openKids: 'Open kids',
  openTransactions: 'Open transactions',
  attach: 'Attach a statement',
  attachRemove: 'Remove the statement',
  attachChip: '{name} · {n} rows',
  attachNeedsPro:
    "This statement can't be read on the phone. Reading it needs Pro, or try a CSV or Excel file.",
  attachSaved: 'Attached. Ask anything about this statement.',
  attachEmpty: 'No transactions found in that file.',
  exportReadyXlsx: 'Your Excel is ready · {n} rows · {when}',
  exportReadyPdf: 'Your PDF is ready · {n} rows · {when}',
  exportShare: 'Share again',
  exportNothing: 'Nothing to export {when}.',
  exportFailed: "Couldn't make the file. Try again.",
  exportPdfMissing: 'PDF needs an app update. Try Excel instead.',
  exportReadyXlsxAll: 'Your Excel is ready · {n} rows',
  exportReadyPdfAll: 'Your PDF is ready · {n} rows',
  exportNothingAll: 'Nothing to export.',
  exportCant:
    "That answer has nothing to put in a file. You can export expenses, kids' spending, renewals, loans, subscriptions and dates.",
  exportTitleAll: 'Waves',
  askAgain: 'That question was already answered. Ask it again for a fresh answer.',
  exportTitle: 'Waves · {when}',
  colDate: 'Date',
  colDescription: 'Description',
  colWhere: 'Where',
  colCategory: 'Category',
  colAmount: 'Amount',
  colCurrency: 'Currency',
  personal: 'Personal',
  sheetName: 'Expenses',
  generatedOn: 'Generated on',
};

export const askV2Ta: AskV2Strings = {
  costOne: 'மேம்பட்ட பதில் · 1 கிரெடிட் ({n} மீதம்)',
  costMany: 'மேம்பட்ட பதில் · {cost} கிரெடிட்கள் ({n} மீதம்)',
  costUnknown: 'மேம்பட்ட பதில் · கிரெடிட்கள் தேவை',
  costEmpty: 'மேம்பட்ட பதில் · {cost} கிரெடிட் · உங்களிடம் கிரெடிட் இல்லை',
  costPro: 'Pro-வில் அடங்கும் ({limit}-இல் {left} மீதம்)',
  costProPlain: 'Pro-வில் அடங்கும்',
  topupTitle: 'உங்கள் கிரெடிட்கள் தீர்ந்துவிட்டன',
  topupBody:
    'இந்தக் கேள்விக்கு மேம்பட்ட பதில் தேவை. ஒரு சிறிய விளம்பரத்தைப் பார்த்து கிரெடிட் பெறுங்கள், உடனே பதில் கிடைக்கும்.',
  topupWatch: 'விளம்பரம் பார் · +{n} கிரெடிட்கள்',
  topupWatchPlain: 'கிரெடிட்களுக்கு விளம்பரம் பார்',
  topupPro: 'Pro பெறுங்கள்',
  topupDone: 'கிரெடிட்கள் சேர்க்கப்பட்டன',
  topupUnavailable: 'இப்போது விளம்பரம் இல்லை. பிறகு முயலுங்கள், அல்லது Pro பெறுங்கள்.',
  topupNotCredited: 'விளம்பரம் முடியவில்லை, அதனால் கிரெடிட் சேர்க்கப்படவில்லை.',
  topupPending: 'உங்கள் கிரெடிட்கள் வந்துகொண்டிருக்கின்றன. சிறிது நேரத்தில் மீண்டும் கேளுங்கள்.',
  proOnlyTitle: 'மேம்பட்ட பதில்களுக்கு Pro தேவை',
  proOnlyBody:
    'இந்தக் கேள்விக்கு மேம்பட்ட பதில் தேவை, அது Pro-வுடன் வரும். உங்கள் சொந்தப் பதிவுகள் பற்றிய கேள்விகள் இலவசம்.',
  topupRetry: 'மீண்டும் முயலுங்கள்',
  topupRetryBody: 'கிரெடிட்கள் சேர்க்கப்பட்டன, ஆனால் பதில் வரவில்லை. மீண்டும் முயலுங்கள், விளம்பரம் தேவையில்லை.',
  topupMoreBody:
    'இந்தப் பதிலுக்கு இன்னும் போதுமான கிரெடிட் இல்லை. இன்னொரு விளம்பரம் பார்த்து கிரெடிட் சேர்த்து, மீண்டும் கேளுங்கள்.',
  creditsLow: 'உங்கள் கிரெடிட்கள் குறைவு ({n} மீதம்). ஸ்மார்ட் பதில்களைத் தொடர கிரெடிட்களைச் சேர்க்கவும்.',
  creditsZero: 'உங்கள் கிரெடிட்கள் தீர்ந்துவிட்டன. ஸ்மார்ட் பதில்களைத் தொடர கிரெடிட்களைச் சேர்க்கவும்.',
  creditsBlocked:
    'கிரெடிட் இல்லாமல் இதற்குப் பதில் சொல்ல முடியாது. சிறந்த பதிலுக்கு கிரெடிட்களைச் சேர்க்கவும், அல்லது இவற்றில் ஒன்றை முயலவும்.',
  creditsAdd: 'கிரெடிட் சேர்',
  quickAnswer: 'விரைவு பதில் · சிறந்த பதில்களுக்கு கிரெடிட்களைச் சேர்க்கவும்',
  renewalsText: '{n} புதுப்பித்தல்கள் வருகின்றன',
  renewalOne: '{vehicle}: {kind} {date} அன்று',
  renewalsNone: 'உங்கள் வாகனங்களுக்கு புதுப்பித்தல் தேதிகள் இன்னும் சேமிக்கப்படவில்லை.',
  noVehicles: 'நீங்கள் இன்னும் வாகனம் எதையும் சேர்க்கவில்லை.',
  licenceOne: 'உங்கள் ஓட்டுநர் உரிமம் {date} அன்று காலாவதியாகிறது.',
  licencesText: '{n} ஓட்டுநர் உரிமங்கள்',
  licenceNone: 'ஓட்டுநர் உரிமம் இன்னும் சேமிக்கப்படவில்லை.',
  licenceNoExpiry: 'உங்கள் உரிமம் காலாவதி தேதி இல்லாமல் சேமிக்கப்பட்டுள்ளது.',
  loansText: '{n} திறந்த கடன்கள்.',
  loansOwe: 'நீங்கள் இன்னும் {amount} தர வேண்டும்.',
  loansOwed: 'உங்களுக்கு {amount} வர வேண்டும்.',
  loansNone: 'திறந்த கடன்கள் இல்லை.',
  emisText: '{n} EMI-கள் வருகின்றன',
  subsText: '{n} தொடர் கட்டணங்கள் · மாதம் சுமார் {amount}',
  subsNone: 'தொடர் கட்டணங்கள் எதுவும் இன்னும் கிடைக்கவில்லை.',
  datesText: '{n} தேதிகள் வருகின்றன',
  datesNone: 'தேதிகள் எதுவும் இன்னும் சேமிக்கப்படவில்லை.',
  kidsText: '{n} கட்டணங்கள் வருகின்றன',
  kidsNoneDue: 'இப்போது குழந்தைகளுக்கு கட்டணம் எதுவும் இல்லை.',
  kidsSpend: '{when} குழந்தைகள் மற்றும் பள்ளிக்கு {amount} செலவு செய்தீர்கள்.',
  kidsNothing: '{when} குழந்தைகள் அல்லது பள்ளிக்கு செலவு இல்லை.',
  openVehicles: 'வாகனங்களைத் திற',
  openLicence: 'உரிமத்தைத் திற',
  openLoans: 'கடன்களைத் திற',
  openSubs: 'சந்தாக்களைத் திற',
  openDates: 'தேதிகளைத் திற',
  openKids: 'குழந்தைகளைத் திற',
  openTransactions: 'பரிவர்த்தனைகளைத் திற',
  attach: 'வங்கி அறிக்கையை இணை',
  attachRemove: 'அறிக்கையை நீக்கு',
  attachChip: '{name} · {n} வரிசைகள்',
  attachNeedsPro:
    'இந்த அறிக்கையை ஃபோனில் படிக்க முடியாது. இதைப் படிக்க Pro தேவை, அல்லது CSV அல்லது Excel கோப்பை முயலுங்கள்.',
  attachSaved: 'இணைக்கப்பட்டது. இந்த அறிக்கை பற்றி எதையும் கேளுங்கள்.',
  attachEmpty: 'அந்தக் கோப்பில் பரிவர்த்தனைகள் எதுவும் இல்லை.',
  exportReadyXlsx: 'உங்கள் Excel தயார் · {n} வரிசைகள் · {when}',
  exportReadyPdf: 'உங்கள் PDF தயார் · {n} வரிசைகள் · {when}',
  exportShare: 'மீண்டும் பகிர்',
  exportNothing: '{when} ஏற்றுமதி செய்ய எதுவும் இல்லை.',
  exportFailed: 'கோப்பை உருவாக்க முடியவில்லை. மீண்டும் முயலுங்கள்.',
  exportPdfMissing: 'PDF-க்கு ஆப் புதுப்பிப்பு தேவை. Excel முயலுங்கள்.',
  exportReadyXlsxAll: 'உங்கள் Excel தயார் · {n} வரிசைகள்',
  exportReadyPdfAll: 'உங்கள் PDF தயார் · {n} வரிசைகள்',
  exportNothingAll: 'ஏற்றுமதி செய்ய எதுவும் இல்லை.',
  exportCant:
    'அந்தப் பதிலில் கோப்பில் வைக்க எதுவும் இல்லை. செலவுகள், குழந்தைகள் செலவு, புதுப்பித்தல்கள், கடன்கள், சந்தாக்கள், தேதிகளை ஏற்றுமதி செய்யலாம்.',
  exportTitleAll: 'Waves',
  askAgain: 'அந்தக் கேள்விக்கு ஏற்கனவே பதில் தரப்பட்டது. புதிய பதிலுக்கு மீண்டும் கேளுங்கள்.',
  exportTitle: 'Waves · {when}',
  colDate: 'தேதி',
  colDescription: 'விவரம்',
  colWhere: 'எங்கே',
  colCategory: 'வகை',
  colAmount: 'தொகை',
  colCurrency: 'நாணயம்',
  personal: 'தனிப்பட்டது',
  sheetName: 'செலவுகள்',
  generatedOn: 'உருவாக்கிய நாள்',
};

export const askV2Hi: AskV2Strings = {
  costOne: 'एडवांस जवाब · 1 क्रेडिट ({n} बाकी)',
  costMany: 'एडवांस जवाब · {cost} क्रेडिट ({n} बाकी)',
  costUnknown: 'एडवांस जवाब · क्रेडिट लगते हैं',
  costEmpty: 'एडवांस जवाब · {cost} क्रेडिट · आपके पास क्रेडिट नहीं बचे',
  costPro: 'Pro में शामिल ({limit} में से {left} बाकी)',
  costProPlain: 'Pro में शामिल',
  topupTitle: 'आपके क्रेडिट खत्म हो गए',
  topupBody: 'इस सवाल के लिए एडवांस जवाब चाहिए। एक छोटा विज्ञापन देखकर क्रेडिट लें, जवाब तुरंत मिलेगा।',
  topupWatch: 'विज्ञापन देखें · +{n} क्रेडिट',
  topupWatchPlain: 'क्रेडिट के लिए विज्ञापन देखें',
  topupPro: 'Pro लें',
  topupDone: 'क्रेडिट जुड़ गए',
  topupUnavailable: 'अभी कोई विज्ञापन उपलब्ध नहीं है। बाद में कोशिश करें, या Pro लें।',
  topupNotCredited: 'विज्ञापन पूरा नहीं हुआ, इसलिए क्रेडिट नहीं जुड़े।',
  topupPending: 'आपके क्रेडिट आ रहे हैं। थोड़ी देर में फिर पूछें।',
  proOnlyTitle: 'एडवांस्ड जवाबों के लिए Pro चाहिए',
  proOnlyBody:
    'इस सवाल के लिए एडवांस्ड जवाब चाहिए, जो Pro के साथ आता है। आपकी अपनी एंट्री के सवाल मुफ़्त रहते हैं।',
  topupRetry: 'फिर कोशिश करें',
  topupRetryBody: 'आपके क्रेडिट जुड़ गए, पर जवाब नहीं आया। फिर कोशिश करें, विज्ञापन की ज़रूरत नहीं।',
  topupMoreBody:
    'इस जवाब के लिए अभी भी काफ़ी क्रेडिट नहीं हैं। क्रेडिट जोड़ने के लिए एक और विज्ञापन देखें, फिर दोबारा पूछें।',
  creditsLow: 'आपके क्रेडिट कम हैं ({n} बाकी). स्मार्ट जवाब पाते रहने के लिए क्रेडिट जोड़ें।',
  creditsZero: 'आपके क्रेडिट खत्म हो गए हैं. स्मार्ट जवाब पाते रहने के लिए क्रेडिट जोड़ें।',
  creditsBlocked:
    'क्रेडिट के बिना मैं इसका जवाब नहीं दे सकता। बेहतर जवाब के लिए क्रेडिट जोड़ें, या इनमें से कोई आज़माएँ।',
  creditsAdd: 'क्रेडिट जोड़ें',
  quickAnswer: 'झटपट जवाब · बेहतर जवाब के लिए क्रेडिट जोड़ें',
  renewalsText: '{n} रिन्यूअल आने वाले हैं',
  renewalOne: '{vehicle}: {kind} {date} को',
  renewalsNone: 'आपके वाहनों की रिन्यूअल तारीखें अभी सेव नहीं हैं।',
  noVehicles: 'आपने अभी तक कोई वाहन नहीं जोड़ा है।',
  licenceOne: 'आपका ड्राइविंग लाइसेंस {date} को खत्म होगा।',
  licencesText: '{n} ड्राइविंग लाइसेंस',
  licenceNone: 'अभी कोई ड्राइविंग लाइसेंस सेव नहीं है।',
  licenceNoExpiry: 'आपका लाइसेंस बिना समाप्ति तारीख के सेव है।',
  loansText: '{n} चालू लोन।',
  loansOwe: 'आपको अभी {amount} चुकाने हैं।',
  loansOwed: 'आपको {amount} मिलने हैं।',
  loansNone: 'कोई चालू लोन नहीं।',
  emisText: '{n} EMI आने वाली हैं',
  subsText: '{n} दोहराए जाने वाले भुगतान · लगभग {amount} महीना',
  subsNone: 'अभी तक कोई दोहराया जाने वाला भुगतान नहीं मिला।',
  datesText: '{n} तारीखें आने वाली हैं',
  datesNone: 'अभी तक कोई तारीख सेव नहीं है।',
  kidsText: '{n} फीस आने वाली हैं',
  kidsNoneDue: 'अभी बच्चों की कोई फीस बाकी नहीं है।',
  kidsSpend: '{when} बच्चों और स्कूल पर {amount} खर्च हुए।',
  kidsNothing: '{when} बच्चों या स्कूल पर कोई खर्च नहीं।',
  openVehicles: 'वाहन खोलें',
  openLicence: 'लाइसेंस खोलें',
  openLoans: 'लोन खोलें',
  openSubs: 'सब्सक्रिप्शन खोलें',
  openDates: 'तारीखें खोलें',
  openKids: 'बच्चे खोलें',
  openTransactions: 'लेन-देन खोलें',
  attach: 'बैंक स्टेटमेंट जोड़ें',
  attachRemove: 'स्टेटमेंट हटाएं',
  attachChip: '{name} · {n} पंक्तियां',
  attachNeedsPro:
    'यह स्टेटमेंट फ़ोन पर नहीं पढ़ा जा सकता। इसे पढ़ने के लिए Pro चाहिए, या CSV या Excel फ़ाइल आज़माएं।',
  attachSaved: 'जुड़ गया। इस स्टेटमेंट के बारे में कुछ भी पूछें।',
  attachEmpty: 'उस फ़ाइल में कोई लेन-देन नहीं मिला।',
  exportReadyXlsx: 'आपकी Excel तैयार है · {n} पंक्तियां · {when}',
  exportReadyPdf: 'आपकी PDF तैयार है · {n} पंक्तियां · {when}',
  exportShare: 'फिर से शेयर करें',
  exportNothing: '{when} एक्सपोर्ट करने को कुछ नहीं।',
  exportFailed: 'फ़ाइल नहीं बन सकी। फिर से कोशिश करें।',
  exportPdfMissing: 'PDF के लिए ऐप अपडेट चाहिए। Excel आज़माएं।',
  exportReadyXlsxAll: 'आपकी Excel तैयार है · {n} पंक्तियाँ',
  exportReadyPdfAll: 'आपकी PDF तैयार है · {n} पंक्तियाँ',
  exportNothingAll: 'एक्सपोर्ट करने को कुछ नहीं है।',
  exportCant:
    'उस जवाब में फ़ाइल में रखने लायक कुछ नहीं है। आप खर्च, बच्चों का खर्च, रिन्यूअल, लोन, सब्सक्रिप्शन और तारीख़ें एक्सपोर्ट कर सकते हैं।',
  exportTitleAll: 'Waves',
  askAgain: 'उस सवाल का जवाब पहले ही दिया जा चुका है। नए जवाब के लिए फिर से पूछें।',
  exportTitle: 'Waves · {when}',
  colDate: 'तारीख',
  colDescription: 'विवरण',
  colWhere: 'कहां',
  colCategory: 'श्रेणी',
  colAmount: 'राशि',
  colCurrency: 'मुद्रा',
  personal: 'निजी',
  sheetName: 'खर्चे',
  generatedOn: 'बनाने की तारीख',
};

export const askV2Ar: AskV2Strings = {
  costOne: 'إجابة متقدمة · رصيد واحد (المتبقي {n})',
  costMany: 'إجابة متقدمة · {cost} أرصدة (المتبقي {n})',
  costUnknown: 'إجابة متقدمة · تستهلك أرصدة',
  costEmpty: 'إجابة متقدمة · {cost} رصيد · لم يتبقَّ لديك رصيد',
  costPro: 'مشمولة في Pro (المتبقي {left} من {limit})',
  costProPlain: 'مشمولة في Pro',
  topupTitle: 'نفد رصيدك',
  topupBody:
    'يحتاج هذا السؤال إلى إجابة متقدمة. شاهد إعلانًا قصيرًا لإعادة الشحن وستصلك الإجابة فورًا.',
  topupWatch: 'شاهد إعلانًا · +{n} أرصدة',
  topupWatchPlain: 'شاهد إعلانًا للحصول على أرصدة',
  topupPro: 'احصل على Pro',
  topupDone: 'أُضيفت الأرصدة',
  topupUnavailable: 'لا يتوفر إعلان الآن. حاول لاحقًا، أو احصل على Pro.',
  topupNotCredited: 'لم يكتمل الإعلان، لذا لم تُضف أرصدة.',
  topupPending: 'أرصدتك في الطريق. اسأل مرة أخرى بعد قليل.',
  proOnlyTitle: 'الإجابات المتقدمة تحتاج Pro',
  proOnlyBody:
    'يحتاج هذا السؤال إلى إجابة متقدمة، وهي ضمن Pro. الأسئلة عن قيودك الخاصة تبقى مجانية.',
  topupRetry: 'حاول مرة أخرى',
  topupRetryBody: 'أُضيفت أرصدتك، لكن الإجابة لم تصل. حاول مرة أخرى، دون إعلان.',
  topupMoreBody:
    'لا تزال الأرصدة غير كافية لهذه الإجابة. شاهد إعلانًا آخر لإضافة أرصدة، ثم اسأل مرة أخرى.',
  creditsLow: 'رصيدك منخفض (المتبقي {n}). أضف رصيدًا لمواصلة الحصول على إجابات ذكية.',
  creditsZero: 'نفد رصيدك. أضف رصيدًا لمواصلة الحصول على إجابات ذكية.',
  creditsBlocked: 'لا أستطيع الإجابة عن هذا بدون رصيد. أضف رصيدًا لإجابة أذكى، أو جرّب أحد هذه.',
  creditsAdd: 'إضافة رصيد',
  quickAnswer: 'إجابة سريعة · أضف رصيدًا لإجابات أذكى',
  renewalsText: '{n} تجديدات قادمة',
  renewalOne: '{vehicle}: {kind} في {date}',
  renewalsNone: 'لم تُحفظ مواعيد تجديد لمركباتك بعد.',
  noVehicles: 'لم تضف أي مركبة بعد.',
  licenceOne: 'تنتهي رخصة القيادة في {date}.',
  licencesText: '{n} رخص قيادة',
  licenceNone: 'لم تُحفظ رخصة قيادة بعد.',
  licenceNoExpiry: 'رخصتك محفوظة دون تاريخ انتهاء.',
  loansText: '{n} قروض مفتوحة.',
  loansOwe: 'ما زال عليك {amount}.',
  loansOwed: 'لك {amount} عند الآخرين.',
  loansNone: 'لا توجد قروض مفتوحة.',
  emisText: '{n} أقساط قادمة',
  subsText: '{n} مدفوعات متكررة · نحو {amount} شهريًا',
  subsNone: 'لم نجد مدفوعات متكررة بعد.',
  datesText: '{n} تواريخ قادمة',
  datesNone: 'لم تُحفظ تواريخ بعد.',
  kidsText: '{n} رسوم قادمة',
  kidsNoneDue: 'لا توجد رسوم مستحقة لأطفالك الآن.',
  kidsSpend: 'أنفقت {amount} على الأطفال والمدرسة {when}.',
  kidsNothing: 'لا إنفاق على الأطفال أو المدرسة {when}.',
  openVehicles: 'افتح المركبات',
  openLicence: 'افتح الرخصة',
  openLoans: 'افتح القروض',
  openSubs: 'افتح الاشتراكات',
  openDates: 'افتح التواريخ',
  openKids: 'افتح الأطفال',
  openTransactions: 'افتح المعاملات',
  attach: 'أرفق كشف حساب',
  attachRemove: 'أزل كشف الحساب',
  attachChip: '{name} · {n} صفوف',
  attachNeedsPro: 'لا يمكن قراءة هذا الكشف على الهاتف. قراءته تحتاج Pro، أو جرّب ملف CSV أو Excel.',
  attachSaved: 'أُرفق. اسأل أي شيء عن هذا الكشف.',
  attachEmpty: 'لم نجد معاملات في ذلك الملف.',
  exportReadyXlsx: 'ملف Excel جاهز · {n} صفوف · {when}',
  exportReadyPdf: 'ملف PDF جاهز · {n} صفوف · {when}',
  exportShare: 'شارك مرة أخرى',
  exportNothing: 'لا شيء للتصدير {when}.',
  exportFailed: 'تعذّر إنشاء الملف. حاول مرة أخرى.',
  exportPdfMissing: 'يحتاج PDF إلى تحديث التطبيق. جرّب Excel.',
  exportReadyXlsxAll: 'ملف Excel جاهز · {n} صفوف',
  exportReadyPdfAll: 'ملف PDF جاهز · {n} صفوف',
  exportNothingAll: 'لا شيء للتصدير.',
  exportCant:
    'لا يوجد في تلك الإجابة ما يوضع في ملف. يمكنك تصدير المصروفات وإنفاق الأطفال والتجديدات والقروض والاشتراكات والتواريخ.',
  exportTitleAll: 'Waves',
  askAgain: 'تمت الإجابة عن هذا السؤال من قبل. اسأله مرة أخرى للحصول على إجابة جديدة.',
  exportTitle: 'Waves · {when}',
  colDate: 'التاريخ',
  colDescription: 'الوصف',
  colWhere: 'أين',
  colCategory: 'الفئة',
  colAmount: 'المبلغ',
  colCurrency: 'العملة',
  personal: 'شخصي',
  sheetName: 'المصروفات',
  generatedOn: 'تاريخ الإنشاء',
};
