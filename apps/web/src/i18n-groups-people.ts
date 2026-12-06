/** Strings for web parity batch 4: member lifecycle (claims, departed re-split). */

export interface GroupsPeopleStrings {
  claimsTitle: string;
  claimsBody: string;
  approve: string;
  decline: string;
  thisIsMe: string;
  claimAsked: string;
  claimDone: string;
  claimDeclined: string;
  claimHasHistory: string;
  claimTaken: string;
  claimGone: string;
  claimFailed: string;
  leftTitle: string;
  departedTitle: string;
  departedIntro: string;
  modeKeep: string;
  modeShare: string;
  modeProportion: string;
  modeEqual: string;
  modeLabel: string;
  selectAll: string;
  apply: string;
  applying: string;
  nothingToResplit: string;
  applied: string;
  undo: string;
  undone: string;
  shareOfBill: string;
  backToMembers: string;
  notFound: string;
  resplitBlocked: string;
}

export const groupsPeopleEn: GroupsPeopleStrings = {
  claimsTitle: 'Asking to take a place',
  claimsBody: '{who} says they are {name}.',
  approve: 'Approve',
  decline: 'Decline',
  thisIsMe: 'This is me',
  claimAsked: 'Asked an admin to confirm this is you.',
  claimDone: 'Done. This place is now yours.',
  claimDeclined: 'Declined.',
  claimHasHistory: 'Your own place already has bills on it, so it cannot be moved.',
  claimTaken: 'Somebody already took this place.',
  claimGone: 'This place is no longer available.',
  claimFailed: 'Could not send that. Try again.',
  leftTitle: 'Left the group',
  departedTitle: "{name}'s bills",
  departedIntro: '{name} has left. Choose what happens to their share of each bill.',
  modeKeep: 'Leave as is',
  modeShare: 'Share their part equally',
  modeProportion: 'Share their part in proportion',
  modeEqual: 'Split the whole bill equally',
  modeLabel: 'What to do with their share',
  selectAll: 'Select all',
  apply: 'Re-split {count} bills',
  applying: 'Re-splitting…',
  nothingToResplit: 'No bills have a share to move.',
  applied: 'Re-split {count} bills.',
  undo: 'Undo',
  undone: 'Restored {count} bills.',
  shareOfBill: 'Their share: {amount}',
  backToMembers: 'Back to members',
  notFound: 'This person is not in the group.',
  resplitBlocked: 'Only an admin can re-split.',
};

export const groupsPeopleTa: GroupsPeopleStrings = {
  claimsTitle: 'இடத்தைக் கேட்கிறார்கள்',
  claimsBody: '{who} தாங்கள் {name} என்கிறார்.',
  approve: 'ஒப்புக்கொள்',
  decline: 'மறு',
  thisIsMe: 'இது நான்',
  claimAsked: 'இது நீங்கள் என்பதை உறுதிப்படுத்த நிர்வாகியிடம் கேட்கப்பட்டது.',
  claimDone: 'முடிந்தது. இந்த இடம் இப்போது உங்களுடையது.',
  claimDeclined: 'மறுக்கப்பட்டது.',
  claimHasHistory: 'உங்கள் இடத்தில் ஏற்கனவே பில்கள் உள்ளன, அதனால் மாற்ற முடியாது.',
  claimTaken: 'இந்த இடத்தை ஏற்கனவே வேறொருவர் எடுத்துவிட்டார்.',
  claimGone: 'இந்த இடம் இனி கிடைக்காது.',
  claimFailed: 'அனுப்ப முடியவில்லை. மீண்டும் முயலுங்கள்.',
  leftTitle: 'குழுவை விட்டுச் சென்றவர்கள்',
  departedTitle: '{name} பில்கள்',
  departedIntro: '{name} வெளியேறிவிட்டார். ஒவ்வொரு பில்லிலும் அவர் பங்கை என்ன செய்வது என்று தேர்ந்தெடுக்கவும்.',
  modeKeep: 'அப்படியே விடு',
  modeShare: 'அவர் பங்கை சமமாக பகிர்',
  modeProportion: 'அவர் பங்கை விகிதப்படி பகிர்',
  modeEqual: 'முழு பில்லையும் சமமாகப் பிரி',
  modeLabel: 'அவர் பங்கை என்ன செய்வது',
  selectAll: 'அனைத்தையும் தேர்ந்தெடு',
  apply: '{count} பில்களை மறுபிரி',
  applying: 'மறுபிரிக்கிறது…',
  nothingToResplit: 'நகர்த்த வேண்டிய பங்கு எந்த பில்லிலும் இல்லை.',
  applied: '{count} பில்கள் மறுபிரிக்கப்பட்டன.',
  undo: 'செயல்தவிர்',
  undone: '{count} பில்கள் மீட்கப்பட்டன.',
  shareOfBill: 'அவர் பங்கு: {amount}',
  backToMembers: 'உறுப்பினர்களுக்குத் திரும்பு',
  notFound: 'இவர் குழுவில் இல்லை.',
  resplitBlocked: 'நிர்வாகி மட்டுமே மறுபிரிக்க முடியும்.',
};

export const groupsPeopleHi: GroupsPeopleStrings = {
  claimsTitle: 'जगह लेने का अनुरोध',
  claimsBody: '{who} का कहना है कि वे {name} हैं।',
  approve: 'मंज़ूर करें',
  decline: 'मना करें',
  thisIsMe: 'यह मैं हूँ',
  claimAsked: 'एडमिन से पूछा गया कि क्या यह आप हैं।',
  claimDone: 'हो गया। यह जगह अब आपकी है।',
  claimDeclined: 'मना किया गया।',
  claimHasHistory: 'आपकी अपनी जगह पर पहले से बिल हैं, इसलिए इसे हिलाया नहीं जा सकता।',
  claimTaken: 'यह जगह पहले ही कोई ले चुका है।',
  claimGone: 'यह जगह अब उपलब्ध नहीं है।',
  claimFailed: 'भेज नहीं पाए। फिर कोशिश करें।',
  leftTitle: 'ग्रुप छोड़ चुके लोग',
  departedTitle: '{name} के बिल',
  departedIntro: '{name} जा चुके हैं। हर बिल में उनके हिस्से का क्या करना है, चुनें।',
  modeKeep: 'जैसा है वैसा रहने दें',
  modeShare: 'उनका हिस्सा बराबर बाँटें',
  modeProportion: 'उनका हिस्सा अनुपात में बाँटें',
  modeEqual: 'पूरा बिल बराबर बाँटें',
  modeLabel: 'उनके हिस्से का क्या करें',
  selectAll: 'सब चुनें',
  apply: '{count} बिल दोबारा बाँटें',
  applying: 'दोबारा बाँट रहे हैं…',
  nothingToResplit: 'किसी बिल में हिलाने लायक हिस्सा नहीं है।',
  applied: '{count} बिल दोबारा बाँटे गए।',
  undo: 'वापस करें',
  undone: '{count} बिल वापस आ गए।',
  shareOfBill: 'उनका हिस्सा: {amount}',
  backToMembers: 'सदस्यों पर वापस',
  notFound: 'यह व्यक्ति ग्रुप में नहीं है।',
  resplitBlocked: 'सिर्फ़ एडमिन दोबारा बाँट सकता है।',
};

export const groupsPeopleAr: GroupsPeopleStrings = {
  claimsTitle: 'طلب أخذ مكان',
  claimsBody: '{who} يقول إنه {name}.',
  approve: 'موافقة',
  decline: 'رفض',
  thisIsMe: 'هذا أنا',
  claimAsked: 'طُلب من المشرف تأكيد أن هذا أنت.',
  claimDone: 'تم. هذا المكان أصبح لك الآن.',
  claimDeclined: 'تم الرفض.',
  claimHasHistory: 'مكانك الحالي عليه فواتير بالفعل، لذا لا يمكن نقله.',
  claimTaken: 'أخذ شخص آخر هذا المكان بالفعل.',
  claimGone: 'هذا المكان لم يعد متاحًا.',
  claimFailed: 'تعذّر الإرسال. حاول مرة أخرى.',
  leftTitle: 'غادروا المجموعة',
  departedTitle: 'فواتير {name}',
  departedIntro: '{name} غادر. اختر ما يحدث لحصته في كل فاتورة.',
  modeKeep: 'اتركها كما هي',
  modeShare: 'وزّع حصته بالتساوي',
  modeProportion: 'وزّع حصته بالتناسب',
  modeEqual: 'قسّم الفاتورة كلها بالتساوي',
  modeLabel: 'ماذا نفعل بحصته',
  selectAll: 'تحديد الكل',
  apply: 'أعد تقسيم {count} فواتير',
  applying: 'جارٍ إعادة التقسيم…',
  nothingToResplit: 'لا توجد فواتير فيها حصة لنقلها.',
  applied: 'أُعيد تقسيم {count} فواتير.',
  undo: 'تراجع',
  undone: 'تمت استعادة {count} فواتير.',
  shareOfBill: 'حصته: {amount}',
  backToMembers: 'العودة إلى الأعضاء',
  notFound: 'هذا الشخص ليس في المجموعة.',
  resplitBlocked: 'المشرف فقط يمكنه إعادة التقسيم.',
};
