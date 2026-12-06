/** Strings for web parity batch 4: group setup, settle and person depth. */

export interface GroupsDepthStrings {
  partialSave: string;
  retry: string;
  continueAnyway: string;
  descriptionLabel: string;
  tagLabel: string;
  colorLabel: string;
  colorDefault: string;
  emojiOwn: string;
  datesLabel: string;
  startLabel: string;
  endLabel: string;
  datesIncomplete: string;
  datesOrder: string;
  budgetLabel: string;
  budgetBody: string;
  templateLabel: string;
  templateNone: string;
  templateWeddingIn: string;
  templateWeddingWest: string;
  templateBirthday: string;
  templateOther: string;
  modeLabel: string;
  modeSplit: string;
  modeSplitBody: string;
  modePool: string;
  modePoolBody: string;
  photoLabel: string;
  photoUpload: string;
  photoRemove: string;
  photoPro: string;
  photoNeedsCloud: string;
  photoBusy: string;
  photoTooBig: string;
  muteLabel: string;
  muteBody: string;
  convertLabel: string;
  convertBody: string;
  convertRefused: string;
  cloneTitle: string;
  cloneLabel: string;
  cloneNone: string;
  cloneBody: string;
  addFromGroup: string;
  addFromGroupPick: string;
  addFromGroupDone: string;
  addFromGroupNone: string;
  historyHead: string;
  historyEmpty: string;
  historyLine: string;
  seeAll: string;
  showLess: string;
  statusConfirmed: string;
  statusWaiting: string;
  statusAuto: string;
  statusDisputed: string;
  confirmAll: string;
  confirmingAll: string;
  confirmAllAsk: string;
  simplifyOff: string;
  othersHead: string;
  othersBody: string;
  othersPays: string;
  recordFor: string;
  familySettles: string;
  proofAdd: string;
  proofView: string;
  proofRemove: string;
  proofBusy: string;
  proofFull: string;
  proofNeedsCloud: string;
  proofCount: string;
  personSettleIn: string;
  personAddExpense: string;
  personMerge: string;
  personTotal: string;
}

export const groupsDepthEn: GroupsDepthStrings = {
  partialSave:
    'The group was created, but some details or people did not save. Retry, or continue and add them in the group.',
  retry: 'Retry',
  continueAnyway: 'Continue to the group',
  descriptionLabel: 'What is this group for? (optional)',
  tagLabel: 'Short tag (optional)',
  colorLabel: 'Icon colour',
  colorDefault: 'Default',
  emojiOwn: 'Or type your own',
  datesLabel: 'Trip dates (optional)',
  startLabel: 'Starts',
  endLabel: 'Ends',
  datesIncomplete: 'Pick both a start and an end date, or leave both empty.',
  datesOrder: 'The end date is before the start date.',
  budgetLabel: 'Starting budget (optional)',
  budgetBody: 'The whole trip’s cap. Leave empty for none.',
  templateLabel: 'What kind of event?',
  templateNone: 'Not sure yet',
  templateWeddingIn: 'Indian wedding',
  templateWeddingWest: 'Western wedding',
  templateBirthday: 'Birthday',
  templateOther: 'Something else',
  modeLabel: 'How do you want to share?',
  modeSplit: 'Split it',
  modeSplitBody: 'Track who paid and who owes.',
  modePool: 'Share it',
  modePoolBody: 'One shared pot. Nobody owes anybody.',
  photoLabel: 'Cover photo',
  photoUpload: 'Choose a photo',
  photoRemove: 'Remove photo',
  photoPro: 'Group photos are a Pro feature. The emoji stays free.',
  photoNeedsCloud: 'Photos are not available in this browser yet.',
  photoBusy: 'Uploading…',
  photoTooBig: 'That photo is too large (10 MB at most).',
  muteLabel: 'Mute notifications for this group',
  muteBody: 'Only for you. Nobody else sees it.',
  convertLabel: 'Settle in the group currency',
  convertBody: 'Bills in other currencies count at their saved rate.',
  convertRefused: 'Add a rate to every foreign bill first, then turn this on.',
  cloneTitle: 'Start from an existing group',
  cloneLabel: 'Copy from',
  cloneNone: 'Start fresh',
  cloneBody:
    'Copies the name, icon, type, currency and the people. Bills and balances stay behind.',
  addFromGroup: 'Add people from another group',
  addFromGroupPick: 'Pick a group',
  addFromGroupDone: 'Added {n}.',
  addFromGroupNone: 'Everyone there is already here.',
  historyHead: 'Payment history',
  historyEmpty: 'No payments yet.',
  historyLine: '{from} paid {to}',
  seeAll: 'Show all',
  showLess: 'Show less',
  statusConfirmed: 'Confirmed',
  statusWaiting: 'Waiting',
  statusAuto: 'Confirmed automatically',
  statusDisputed: 'Disputed',
  confirmAll: 'Confirm all ({n})',
  confirmingAll: 'Confirming…',
  confirmAllAsk: 'Confirm all {n} payments as received?',
  simplifyOff: 'Simplify is off for this group, so each debt is shown as it really is.',
  othersHead: 'Between other people',
  othersBody: 'Debts between other people in this group. They settle it between themselves.',
  othersPays: '{from} pays {to}',
  recordFor: 'Record payment',
  familySettles: '{name} settles for your family',
  proofAdd: 'Add proof',
  proofView: 'View proof',
  proofRemove: 'Remove proof',
  proofBusy: 'Uploading…',
  proofFull: 'You have used the free storage. Upgrade to add more.',
  proofNeedsCloud: 'Proof screenshots are not available in this browser yet.',
  proofCount: '{n} proof',
  personSettleIn: 'Settle in this group',
  personAddExpense: 'Add an expense with them',
  personMerge: 'Merge with another person',
  personTotal: 'Net across groups',
};

export const groupsDepthTa: GroupsDepthStrings = {
  partialSave:
    'குழு உருவாக்கப்பட்டது, ஆனால் சில விவரங்கள் அல்லது நபர்கள் சேமிக்கப்படவில்லை. மீண்டும் முயற்சிக்கவும், அல்லது குழுவில் சேர்க்கவும்.',
  retry: 'மீண்டும் முயற்சி',
  continueAnyway: 'குழுவுக்குச் செல்',
  descriptionLabel: 'இந்தக் குழு எதற்காக? (விருப்பம்)',
  tagLabel: 'சிறு குறிச்சொல் (விருப்பம்)',
  colorLabel: 'ஐகான் நிறம்',
  colorDefault: 'இயல்புநிலை',
  emojiOwn: 'அல்லது உங்களுடையதை உள்ளிடவும்',
  datesLabel: 'பயண தேதிகள் (விருப்பம்)',
  startLabel: 'தொடக்கம்',
  endLabel: 'முடிவு',
  datesIncomplete: 'தொடக்கம், முடிவு இரண்டையும் தேர்ந்தெடுக்கவும், அல்லது இரண்டையும் காலியாக விடவும்.',
  datesOrder: 'முடிவு தேதி தொடக்க தேதிக்கு முன் உள்ளது.',
  budgetLabel: 'தொடக்க பட்ஜெட் (விருப்பம்)',
  budgetBody: 'முழு பயணத்தின் உச்சவரம்பு. இல்லையெனில் காலியாக விடவும்.',
  templateLabel: 'என்ன வகை நிகழ்வு?',
  templateNone: 'இன்னும் தெரியவில்லை',
  templateWeddingIn: 'இந்திய திருமணம்',
  templateWeddingWest: 'மேற்கத்திய திருமணம்',
  templateBirthday: 'பிறந்தநாள்',
  templateOther: 'வேறு ஏதாவது',
  modeLabel: 'எப்படிப் பகிர விரும்புகிறீர்கள்?',
  modeSplit: 'பிரித்துக்கொள்ளுங்கள்',
  modeSplitBody: 'யார் செலுத்தினார், யார் தர வேண்டும் என்று கண்காணிக்கும்.',
  modePool: 'பகிர்ந்துகொள்ளுங்கள்',
  modePoolBody: 'ஒரே பொதுப் பணப்பெட்டி. யாரும் யாருக்கும் கடன் இல்லை.',
  photoLabel: 'கவர் புகைப்படம்',
  photoUpload: 'புகைப்படத்தைத் தேர்ந்தெடுக்கவும்',
  photoRemove: 'புகைப்படத்தை நீக்கு',
  photoPro: 'குழு புகைப்படங்கள் Pro வசதி. எமோஜி இலவசம்.',
  photoNeedsCloud: 'இந்த உலாவியில் புகைப்படங்கள் இன்னும் இல்லை.',
  photoBusy: 'பதிவேற்றுகிறது…',
  photoTooBig: 'அந்த புகைப்படம் மிகப் பெரியது (அதிகபட்சம் 10 MB).',
  muteLabel: 'இந்தக் குழுவின் அறிவிப்புகளை முடக்கு',
  muteBody: 'உங்களுக்கு மட்டும். வேறு யாருக்கும் தெரியாது.',
  convertLabel: 'குழு நாணயத்தில் தீர்க்கவும்',
  convertBody: 'பிற நாணய பில்கள் சேமித்த விகிதத்தில் கணக்கிடப்படும்.',
  convertRefused: 'முதலில் ஒவ்வொரு வெளிநாட்டு பில்லுக்கும் விகிதத்தைச் சேர்க்கவும்.',
  cloneTitle: 'உள்ள குழுவிலிருந்து தொடங்கு',
  cloneLabel: 'இதிலிருந்து நகலெடு',
  cloneNone: 'புதிதாகத் தொடங்கு',
  cloneBody: 'பெயர், ஐகான், வகை, நாணயம், நபர்களை நகலெடுக்கும். பில்களும் இருப்புகளும் வராது.',
  addFromGroup: 'மற்றொரு குழுவிலிருந்து நபர்களைச் சேர்',
  addFromGroupPick: 'குழுவைத் தேர்ந்தெடுக்கவும்',
  addFromGroupDone: '{n} பேர் சேர்க்கப்பட்டனர்.',
  addFromGroupNone: 'அங்குள்ள அனைவரும் ஏற்கனவே இங்கே உள்ளனர்.',
  historyHead: 'கட்டண வரலாறு',
  historyEmpty: 'இன்னும் கட்டணங்கள் இல்லை.',
  historyLine: '{from} → {to} செலுத்தினார்',
  seeAll: 'அனைத்தையும் காட்டு',
  showLess: 'குறைவாகக் காட்டு',
  statusConfirmed: 'உறுதிசெய்யப்பட்டது',
  statusWaiting: 'காத்திருக்கிறது',
  statusAuto: 'தானாக உறுதிசெய்யப்பட்டது',
  statusDisputed: 'மறுக்கப்பட்டது',
  confirmAll: 'அனைத்தையும் உறுதிசெய் ({n})',
  confirmingAll: 'உறுதிசெய்கிறது…',
  confirmAllAsk: '{n} கட்டணங்களையும் பெற்றதாக உறுதிசெய்யவா?',
  simplifyOff: 'இந்தக் குழுவில் எளிமைப்படுத்தல் அணைக்கப்பட்டுள்ளது; ஒவ்வொரு கடனும் உண்மையாகவே காட்டப்படுகிறது.',
  othersHead: 'மற்றவர்களுக்கு இடையே',
  othersBody: 'இந்தக் குழுவில் மற்றவர்களுக்கு இடையேயான கடன்கள். அவர்களே தீர்த்துக்கொள்வார்கள்.',
  othersPays: '{from} → {to} செலுத்த வேண்டும்',
  recordFor: 'கட்டணத்தைப் பதிவு செய்',
  familySettles: 'உங்கள் குடும்பத்துக்காக {name} தீர்க்கிறார்',
  proofAdd: 'ஆதாரம் சேர்',
  proofView: 'ஆதாரத்தைப் பார்',
  proofRemove: 'ஆதாரத்தை நீக்கு',
  proofBusy: 'பதிவேற்றுகிறது…',
  proofFull: 'இலவச சேமிப்பு தீர்ந்தது. மேலும் சேர்க்க மேம்படுத்தவும்.',
  proofNeedsCloud: 'ஆதார ஸ்கிரீன்ஷாட்கள் இந்த உலாவியில் இன்னும் இல்லை.',
  proofCount: '{n} ஆதாரம்',
  personSettleIn: 'இந்தக் குழுவில் தீர்க்கவும்',
  personAddExpense: 'அவருடன் செலவைச் சேர்',
  personMerge: 'வேறொரு நபருடன் இணை',
  personTotal: 'குழுக்கள் முழுவதும் நிகர',
};

export const groupsDepthHi: GroupsDepthStrings = {
  partialSave: 'समूह बन गया, लेकिन कुछ जानकारी या लोग सेव नहीं हुए। दोबारा कोशिश करें, या समूह में जाकर जोड़ें।',
  retry: 'फिर कोशिश करें',
  continueAnyway: 'समूह पर जाएँ',
  descriptionLabel: 'यह समूह किसलिए है? (वैकल्पिक)',
  tagLabel: 'छोटा टैग (वैकल्पिक)',
  colorLabel: 'आइकन का रंग',
  colorDefault: 'डिफ़ॉल्ट',
  emojiOwn: 'या अपना खुद का लिखें',
  datesLabel: 'यात्रा की तारीखें (वैकल्पिक)',
  startLabel: 'शुरू',
  endLabel: 'खत्म',
  datesIncomplete: 'शुरू और खत्म दोनों तारीखें चुनें, या दोनों खाली छोड़ें।',
  datesOrder: 'खत्म होने की तारीख शुरू की तारीख से पहले है।',
  budgetLabel: 'शुरुआती बजट (वैकल्पिक)',
  budgetBody: 'पूरी यात्रा की सीमा। न चाहिए तो खाली छोड़ें।',
  templateLabel: 'किस तरह का आयोजन?',
  templateNone: 'अभी तय नहीं',
  templateWeddingIn: 'भारतीय शादी',
  templateWeddingWest: 'पश्चिमी शादी',
  templateBirthday: 'जन्मदिन',
  templateOther: 'कुछ और',
  modeLabel: 'आप कैसे बाँटना चाहते हैं?',
  modeSplit: 'बाँटें',
  modeSplitBody: 'किसने दिया और किसे देना है, यह ट्रैक करें।',
  modePool: 'साझा करें',
  modePoolBody: 'एक साझा खाता। किसी पर किसी का कर्ज़ नहीं।',
  photoLabel: 'कवर फ़ोटो',
  photoUpload: 'फ़ोटो चुनें',
  photoRemove: 'फ़ोटो हटाएँ',
  photoPro: 'ग्रुप फ़ोटो Pro सुविधा है। इमोजी मुफ़्त रहता है।',
  photoNeedsCloud: 'इस ब्राउज़र में फ़ोटो अभी उपलब्ध नहीं हैं।',
  photoBusy: 'अपलोड हो रहा है…',
  photoTooBig: 'यह फ़ोटो बहुत बड़ी है (अधिकतम 10 MB)।',
  muteLabel: 'इस समूह की सूचनाएँ बंद करें',
  muteBody: 'सिर्फ़ आपके लिए। किसी और को नहीं दिखेगा।',
  convertLabel: 'समूह की मुद्रा में चुकता करें',
  convertBody: 'दूसरी मुद्राओं के बिल सेव की गई दर पर गिने जाएँगे।',
  convertRefused: 'पहले हर विदेशी बिल में दर जोड़ें, फिर इसे चालू करें।',
  cloneTitle: 'मौजूदा समूह से शुरू करें',
  cloneLabel: 'इससे कॉपी करें',
  cloneNone: 'नए सिरे से शुरू करें',
  cloneBody: 'नाम, आइकन, प्रकार, मुद्रा और लोग कॉपी होते हैं। बिल और बैलेंस पीछे रहते हैं।',
  addFromGroup: 'दूसरे समूह से लोग जोड़ें',
  addFromGroupPick: 'समूह चुनें',
  addFromGroupDone: '{n} जोड़े गए।',
  addFromGroupNone: 'वहाँ के सभी लोग पहले से यहाँ हैं।',
  historyHead: 'भुगतान का इतिहास',
  historyEmpty: 'अभी कोई भुगतान नहीं।',
  historyLine: '{from} ने {to} को दिया',
  seeAll: 'सब दिखाएँ',
  showLess: 'कम दिखाएँ',
  statusConfirmed: 'पुष्ट',
  statusWaiting: 'इंतज़ार में',
  statusAuto: 'अपने आप पुष्ट',
  statusDisputed: 'विवादित',
  confirmAll: 'सभी पुष्ट करें ({n})',
  confirmingAll: 'पुष्टि हो रही है…',
  confirmAllAsk: 'सभी {n} भुगतान मिले हुए मानकर पुष्ट करें?',
  simplifyOff: 'इस समूह में सरलीकरण बंद है, इसलिए हर कर्ज़ जैसा है वैसा दिखता है।',
  othersHead: 'दूसरों के बीच',
  othersBody: 'इस समूह में दूसरे लोगों के बीच के कर्ज़। वे आपस में चुकता करेंगे।',
  othersPays: '{from} को {to} को देना है',
  recordFor: 'भुगतान दर्ज करें',
  familySettles: '{name} आपके परिवार की ओर से चुकाते हैं',
  proofAdd: 'प्रमाण जोड़ें',
  proofView: 'प्रमाण देखें',
  proofRemove: 'प्रमाण हटाएँ',
  proofBusy: 'अपलोड हो रहा है…',
  proofFull: 'मुफ़्त स्टोरेज भर गया है। और जोड़ने के लिए अपग्रेड करें।',
  proofNeedsCloud: 'प्रमाण स्क्रीनशॉट इस ब्राउज़र में अभी उपलब्ध नहीं हैं।',
  proofCount: '{n} प्रमाण',
  personSettleIn: 'इस समूह में चुकता करें',
  personAddExpense: 'उनके साथ खर्च जोड़ें',
  personMerge: 'किसी और व्यक्ति से मिलाएँ',
  personTotal: 'सभी समूहों में नेट',
};

export const groupsDepthAr: GroupsDepthStrings = {
  partialSave:
    'تم إنشاء المجموعة لكن بعض التفاصيل أو الأشخاص لم تُحفظ. أعد المحاولة أو تابع وأضفهم داخل المجموعة.',
  retry: 'إعادة المحاولة',
  continueAnyway: 'المتابعة إلى المجموعة',
  descriptionLabel: 'ما الغرض من هذه المجموعة؟ (اختياري)',
  tagLabel: 'وسم قصير (اختياري)',
  colorLabel: 'لون الأيقونة',
  colorDefault: 'افتراضي',
  emojiOwn: 'أو اكتب رمزك',
  datesLabel: 'تواريخ الرحلة (اختياري)',
  startLabel: 'البداية',
  endLabel: 'النهاية',
  datesIncomplete: 'اختر تاريخ البداية والنهاية معًا، أو اتركهما فارغين.',
  datesOrder: 'تاريخ النهاية قبل تاريخ البداية.',
  budgetLabel: 'الميزانية الابتدائية (اختياري)',
  budgetBody: 'سقف الرحلة كلها. اتركه فارغًا إن لم تحتج إليه.',
  templateLabel: 'أي نوع من المناسبات؟',
  templateNone: 'لم أقرر بعد',
  templateWeddingIn: 'زفاف هندي',
  templateWeddingWest: 'زفاف غربي',
  templateBirthday: 'عيد ميلاد',
  templateOther: 'شيء آخر',
  modeLabel: 'كيف تريدون المشاركة؟',
  modeSplit: 'قسّموها',
  modeSplitBody: 'تتبّع من دفع ومن عليه.',
  modePool: 'شاركوها',
  modePoolBody: 'صندوق مشترك واحد. لا أحد مدين لأحد.',
  photoLabel: 'صورة الغلاف',
  photoUpload: 'اختر صورة',
  photoRemove: 'إزالة الصورة',
  photoPro: 'صور المجموعات ميزة Pro. الرمز التعبيري مجاني.',
  photoNeedsCloud: 'الصور غير متاحة في هذا المتصفح بعد.',
  photoBusy: 'جارٍ الرفع…',
  photoTooBig: 'الصورة كبيرة جدًا (10 ميغابايت كحد أقصى).',
  muteLabel: 'كتم إشعارات هذه المجموعة',
  muteBody: 'لك وحدك. لن يراه أحد.',
  convertLabel: 'التسوية بعملة المجموعة',
  convertBody: 'فواتير العملات الأخرى تُحتسب بسعرها المحفوظ.',
  convertRefused: 'أضف سعرًا لكل فاتورة أجنبية أولًا ثم فعّل هذا.',
  cloneTitle: 'ابدأ من مجموعة موجودة',
  cloneLabel: 'انسخ من',
  cloneNone: 'ابدأ من الصفر',
  cloneBody: 'ينسخ الاسم والأيقونة والنوع والعملة والأشخاص. تبقى الفواتير والأرصدة.',
  addFromGroup: 'أضف أشخاصًا من مجموعة أخرى',
  addFromGroupPick: 'اختر مجموعة',
  addFromGroupDone: 'تمت إضافة {n}.',
  addFromGroupNone: 'الجميع هناك موجود هنا بالفعل.',
  historyHead: 'سجل المدفوعات',
  historyEmpty: 'لا مدفوعات بعد.',
  historyLine: '{from} دفع إلى {to}',
  seeAll: 'عرض الكل',
  showLess: 'عرض أقل',
  statusConfirmed: 'مؤكد',
  statusWaiting: 'بالانتظار',
  statusAuto: 'مؤكد تلقائيًا',
  statusDisputed: 'متنازع عليه',
  confirmAll: 'تأكيد الكل ({n})',
  confirmingAll: 'جارٍ التأكيد…',
  confirmAllAsk: 'تأكيد استلام كل المدفوعات ({n})؟',
  simplifyOff: 'التبسيط متوقف في هذه المجموعة، لذا يظهر كل دين كما هو.',
  othersHead: 'بين أشخاص آخرين',
  othersBody: 'ديون بين أشخاص آخرين في هذه المجموعة. يسوّونها فيما بينهم.',
  othersPays: '{from} يدفع إلى {to}',
  recordFor: 'تسجيل الدفعة',
  familySettles: '{name} يسوّي عن عائلتك',
  proofAdd: 'إضافة إثبات',
  proofView: 'عرض الإثبات',
  proofRemove: 'إزالة الإثبات',
  proofBusy: 'جارٍ الرفع…',
  proofFull: 'انتهت المساحة المجانية. رقِّ حسابك للإضافة.',
  proofNeedsCloud: 'لقطات الإثبات غير متاحة في هذا المتصفح بعد.',
  proofCount: '{n} إثبات',
  personSettleIn: 'التسوية في هذه المجموعة',
  personAddExpense: 'أضف مصروفًا معه',
  personMerge: 'دمج مع شخص آخر',
  personTotal: 'الصافي عبر المجموعات',
};
