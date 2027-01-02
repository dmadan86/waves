/**
 * Copy for Family members: everyone joins with their own Waves
 * account and a phone number verified by a code.
 *
 * Tamil, Hindi and Arabic are translated here too: the strings test refuses an
 * English sentence left in another language's table.
 */

export interface FamilyStrings {
  /** The one-line reason a number is needed. */
  whyNumber: string;
  addRow: string;
  addTitle: string;
  phoneLabel: string;
  phonePlaceholder: string;
  fromContacts: string;
  sendInvite: string;
  /** {phone} */
  invitedOnWaves: string;
  /** {phone} */
  invitedShare: string;
  shareLink: string;
  /** {group} {link} {phone} */
  shareMessage: string;
  alreadyMember: string;
  /** {phone} */
  alreadyInvited: string;
  self: string;
  tooManyPending: string;
  notFamily: string;
  inviteFailed: string;
  /** {name} */
  contactNoNumber: string;
  pendingTitle: string;
  cancelInvite: string;
  /** {phone} */
  cancelInviteA11y: string;
  refusalNeedsAccount: string;
  refusalNeedsPhone: string;
  // The person creating a family group needs a verified number too.
  creatorNeedsPhoneTitle: string;
  creatorNeedsPhoneBody: string;
  addMyNumber: string;
  // The new-group people step.
  peopleTitle: string;
  peopleHint: string;
  addNumber: string;
  /** {phone} */
  removeNumber: string;
  invitesLater: string;
  /** {n} */
  invitesSent: string;
  // Joining by link or QR.
  joinNeedsPhoneTitle: string;
  joinNeedsPhoneBody: string;
  joinNeedsPhone: string;
  // The invites waiting for me (Home card).
  inviteCardTitle: string;
  /** {who} {group} */
  inviteCardBody: string;
  inviteNotPending: string;
  inviteNotYours: string;
  inviteRemoved: string;
  // Your account: why you were sent, and changing the number.
  gateFamilyBody: string;
  changeNumber: string;
  /** {date} */
  changeFrom: string;
  changeTitle: string;
  changeBody: string;
  changeTooSoon: string;
  changed: string;
  phoneTaken: string;
}

export const familyEn: FamilyStrings = {
  whyNumber: 'Family members join with their own Waves account, so everyone sees the same money.',
  addRow: 'Add family member',
  addTitle: 'Add a family member',
  phoneLabel: 'Their phone number',
  phonePlaceholder: 'Phone number',
  fromContacts: 'Pick from contacts',
  sendInvite: 'Send invite',
  invitedOnWaves: '{phone} is on Waves. They will see your invite and can join.',
  invitedShare: 'Invite saved for {phone}. Send them the link so they can sign up and join.',
  shareLink: 'Send the link',
  shareMessage:
    'Join {group} on Waves: {link}\nSign up with your phone number ({phone}) and you can join.',
  alreadyMember: 'That number is already in this group.',
  alreadyInvited: '{phone} is already invited.',
  self: 'That is your own number.',
  tooManyPending: 'Too many invites are waiting. Cancel some first.',
  notFamily: 'Only Family groups invite by phone number.',
  inviteFailed: 'Could not send the invite. Check your connection and try again.',
  contactNoNumber: '{name} has no phone number in your contacts.',
  pendingTitle: 'Invited, waiting to join',
  cancelInvite: 'Cancel',
  cancelInviteA11y: 'Cancel the invite to {phone}',
  refusalNeedsAccount:
    'Family groups only have people with their own Waves account. Invite them by phone number instead.',
  refusalNeedsPhone:
    'Family groups need a verified phone number. Add yours in Settings, Your account.',
  creatorNeedsPhoneTitle: 'Add your phone number first',
  creatorNeedsPhoneBody:
    'Family members join with their own Waves account, so everyone sees the same money. Verify your number to start one.',
  addMyNumber: 'Add my phone number',
  peopleTitle: 'Who is in your family?',
  peopleHint:
    'Add their phone numbers. Each gets an invite and joins with their own Waves account.',
  addNumber: 'Add',
  removeNumber: 'Remove {phone}',
  invitesLater:
    'Your group is ready, but the invites could not be sent just now. Invite them from Members.',
  invitesSent: 'Invites sent: {n}',
  joinNeedsPhoneTitle: 'Add your phone number to join',
  joinNeedsPhoneBody:
    'Family members join with their own Waves account, so everyone sees the same money. Verify your number, then come back here and join.',
  joinNeedsPhone: 'Verify your phone number to join this group.',
  inviteCardTitle: 'Family invites',
  inviteCardBody: '{who} invited you to {group}',
  inviteNotPending: 'This invite is no longer open.',
  inviteNotYours: 'This invite was sent to a different number.',
  inviteRemoved: 'You were removed from this group, so this invite no longer works.',
  gateFamilyBody: 'Family groups need a verified phone number. Add yours below, then go back.',
  changeNumber: 'Change number',
  changeFrom: 'You can change it from {date}',
  changeTitle: 'New phone number',
  changeBody:
    'We send a code to the new number. When you enter it, the new number replaces the old one.',
  changeTooSoon: 'You can change your number a week after it was added.',
  changed: 'Your number is changed.',
  phoneTaken: 'That number is already on another Waves account.',
};

export const familyTa: FamilyStrings = {
  whyNumber:
    'குடும்ப உறுப்பினர்கள் தங்கள் சொந்த Waves கணக்குடன் சேர்கிறார்கள், அதனால் எல்லோரும் ஒரே பணக் கணக்கைப் பார்க்கிறார்கள்.',
  addRow: 'குடும்ப உறுப்பினரைச் சேர்',
  addTitle: 'குடும்ப உறுப்பினரைச் சேர்க்கவும்',
  phoneLabel: 'அவர்களின் தொலைபேசி எண்',
  phonePlaceholder: 'தொலைபேசி எண்',
  fromContacts: 'தொடர்புகளிலிருந்து தேர்ந்தெடு',
  sendInvite: 'அழைப்பை அனுப்பு',
  invitedOnWaves: '{phone} Waves-இல் உள்ளார். அவர் உங்கள் அழைப்பைப் பார்த்துச் சேரலாம்.',
  invitedShare: '{phone}-க்கான அழைப்பு சேமிக்கப்பட்டது. அவர் பதிவுசெய்து சேர இணைப்பை அனுப்புங்கள்.',
  shareLink: 'இணைப்பை அனுப்பு',
  shareMessage:
    'Waves-இல் {group}-இல் சேருங்கள்: {link}\nஉங்கள் தொலைபேசி எண்ணுடன் ({phone}) பதிவுசெய்தால் சேரலாம்.',
  alreadyMember: 'அந்த எண் ஏற்கனவே இந்தக் குழுவில் உள்ளது.',
  alreadyInvited: '{phone} ஏற்கனவே அழைக்கப்பட்டுள்ளார்.',
  self: 'அது உங்கள் சொந்த எண்.',
  tooManyPending: 'பல அழைப்புகள் காத்திருக்கின்றன. முதலில் சிலவற்றை ரத்துசெய்யுங்கள்.',
  notFamily: 'குடும்பக் குழுக்கள் மட்டுமே எண்ணால் அழைக்கின்றன.',
  inviteFailed: 'அழைப்பை அனுப்ப முடியவில்லை. இணைப்பைச் சரிபார்த்து மீண்டும் முயலுங்கள்.',
  contactNoNumber: '{name}-க்கு உங்கள் தொடர்புகளில் தொலைபேசி எண் இல்லை.',
  pendingTitle: 'அழைக்கப்பட்டது, சேரக் காத்திருக்கிறது',
  cancelInvite: 'ரத்துசெய்',
  cancelInviteA11y: '{phone}-க்கான அழைப்பை ரத்துசெய்',
  refusalNeedsAccount:
    'குடும்பக் குழுக்களில் சொந்த Waves கணக்கு உள்ளவர்கள் மட்டுமே இருப்பார்கள். அவர்களை எண்ணால் அழையுங்கள்.',
  refusalNeedsPhone:
    'குடும்பக் குழுக்களுக்குச் சரிபார்க்கப்பட்ட தொலைபேசி எண் தேவை. அமைப்புகள், உங்கள் கணக்கில் சேர்க்கவும்.',
  creatorNeedsPhoneTitle: 'முதலில் உங்கள் தொலைபேசி எண்ணைச் சேர்க்கவும்',
  creatorNeedsPhoneBody:
    'குடும்ப உறுப்பினர்கள் தங்கள் சொந்த Waves கணக்குடன் சேர்கிறார்கள், அதனால் எல்லோரும் ஒரே பணக் கணக்கைப் பார்க்கிறார்கள். தொடங்க உங்கள் எண்ணைச் சரிபார்க்கவும்.',
  addMyNumber: 'என் தொலைபேசி எண்ணைச் சேர்',
  peopleTitle: 'உங்கள் குடும்பத்தில் யார் உள்ளனர்?',
  peopleHint:
    'அவர்களின் தொலைபேசி எண்களைச் சேர்க்கவும். ஒவ்வொருவருக்கும் அழைப்பு செல்லும், அவர்கள் சொந்தக் கணக்குடன் சேர்வார்கள்.',
  addNumber: 'சேர்',
  removeNumber: '{phone}-ஐ நீக்கு',
  invitesLater:
    'உங்கள் குழு தயார், ஆனால் அழைப்புகளை இப்போது அனுப்ப முடியவில்லை. உறுப்பினர்கள் பக்கத்திலிருந்து அழையுங்கள்.',
  invitesSent: 'அனுப்பிய அழைப்புகள்: {n}',
  joinNeedsPhoneTitle: 'சேர உங்கள் தொலைபேசி எண்ணைச் சேர்க்கவும்',
  joinNeedsPhoneBody:
    'குடும்ப உறுப்பினர்கள் தங்கள் சொந்த Waves கணக்குடன் சேர்கிறார்கள், அதனால் எல்லோரும் ஒரே பணக் கணக்கைப் பார்க்கிறார்கள். எண்ணைச் சரிபார்த்து, இங்கே திரும்பி வந்து சேருங்கள்.',
  joinNeedsPhone: 'இந்தக் குழுவில் சேர உங்கள் தொலைபேசி எண்ணைச் சரிபார்க்கவும்.',
  inviteCardTitle: 'குடும்ப அழைப்புகள்',
  inviteCardBody: '{who} உங்களை {group}-க்கு அழைத்துள்ளார்',
  inviteNotPending: 'இந்த அழைப்பு இனி திறந்திருக்கவில்லை.',
  inviteNotYours: 'இந்த அழைப்பு வேறொரு எண்ணுக்கு அனுப்பப்பட்டது.',
  inviteRemoved: 'நீங்கள் இந்தக் குழுவிலிருந்து நீக்கப்பட்டீர்கள், அதனால் இந்த அழைப்பு இனி வேலை செய்யாது.',
  gateFamilyBody:
    'குடும்பக் குழுக்களுக்குச் சரிபார்க்கப்பட்ட தொலைபேசி எண் தேவை. கீழே சேர்த்துவிட்டுத் திரும்புங்கள்.',
  changeNumber: 'எண்ணை மாற்று',
  changeFrom: '{date} முதல் மாற்றலாம்',
  changeTitle: 'புதிய தொலைபேசி எண்',
  changeBody: 'புதிய எண்ணுக்குக் குறியீடு அனுப்புவோம். அதை உள்ளிட்டதும், புதிய எண் பழையதை மாற்றும்.',
  changeTooSoon: 'எண் சேர்க்கப்பட்ட ஒரு வாரம் கழித்து அதை மாற்றலாம்.',
  changed: 'உங்கள் எண் மாற்றப்பட்டது.',
  phoneTaken: 'அந்த எண் ஏற்கனவே வேறொரு Waves கணக்கில் உள்ளது.',
};

export const familyHi: FamilyStrings = {
  whyNumber: 'परिवार के सदस्य अपने Waves खाते से जुड़ते हैं, ताकि सबको पैसों का एक ही हिसाब दिखे।',
  addRow: 'परिवार का सदस्य जोड़ें',
  addTitle: 'परिवार का सदस्य जोड़ें',
  phoneLabel: 'उनका फ़ोन नंबर',
  phonePlaceholder: 'फ़ोन नंबर',
  fromContacts: 'संपर्कों से चुनें',
  sendInvite: 'न्योता भेजें',
  invitedOnWaves: '{phone} Waves पर हैं। वे आपका न्योता देखकर जुड़ सकते हैं।',
  invitedShare: '{phone} के लिए न्योता सहेजा गया। उन्हें लिंक भेजें ताकि वे साइन अप करके जुड़ सकें।',
  shareLink: 'लिंक भेजें',
  shareMessage: 'Waves पर {group} से जुड़ें: {link}\nअपने फ़ोन नंबर ({phone}) से साइन अप करें और आप जुड़ सकते हैं।',
  alreadyMember: 'यह नंबर पहले से इस समूह में है।',
  alreadyInvited: '{phone} को पहले ही न्योता भेजा जा चुका है।',
  self: 'यह आपका अपना नंबर है।',
  tooManyPending: 'बहुत सारे न्योते बाकी हैं। पहले कुछ रद्द करें।',
  notFamily: 'केवल परिवार और जोड़े वाले समूह फ़ोन नंबर से न्योता देते हैं।',
  inviteFailed: 'न्योता नहीं भेजा जा सका। कनेक्शन जाँचें और फिर कोशिश करें।',
  contactNoNumber: 'आपके संपर्कों में {name} का फ़ोन नंबर नहीं है।',
  pendingTitle: 'न्योता भेजा, जुड़ने का इंतज़ार',
  cancelInvite: 'रद्द करें',
  cancelInviteA11y: '{phone} का न्योता रद्द करें',
  refusalNeedsAccount:
    'परिवार और जोड़े वाले समूहों में सिर्फ़ अपने Waves खाते वाले लोग होते हैं। उन्हें फ़ोन नंबर से न्योता दें।',
  refusalNeedsPhone: 'परिवार और जोड़े वाले समूहों के लिए सत्यापित फ़ोन नंबर चाहिए। सेटिंग्स, आपका खाता में जोड़ें।',
  creatorNeedsPhoneTitle: 'पहले अपना फ़ोन नंबर जोड़ें',
  creatorNeedsPhoneBody:
    'परिवार के सदस्य अपने Waves खाते से जुड़ते हैं, ताकि सबको पैसों का एक ही हिसाब दिखे। शुरू करने के लिए अपना नंबर सत्यापित करें।',
  addMyNumber: 'मेरा फ़ोन नंबर जोड़ें',
  peopleTitle: 'आपके परिवार में कौन है?',
  peopleHint: 'उनके फ़ोन नंबर जोड़ें। हर किसी को न्योता मिलेगा और वे अपने खाते से जुड़ेंगे।',
  addNumber: 'जोड़ें',
  removeNumber: '{phone} हटाएँ',
  invitesLater: 'आपका समूह तैयार है, पर न्योते अभी नहीं भेजे जा सके। सदस्य पेज से न्योता दें।',
  invitesSent: 'भेजे गए न्योते: {n}',
  joinNeedsPhoneTitle: 'जुड़ने के लिए अपना फ़ोन नंबर जोड़ें',
  joinNeedsPhoneBody:
    'परिवार के सदस्य अपने Waves खाते से जुड़ते हैं, ताकि सबको पैसों का एक ही हिसाब दिखे। नंबर सत्यापित करें, फिर यहाँ लौटकर जुड़ें।',
  joinNeedsPhone: 'इस समूह से जुड़ने के लिए अपना फ़ोन नंबर सत्यापित करें।',
  inviteCardTitle: 'परिवार के न्योते',
  inviteCardBody: '{who} ने आपको {group} में बुलाया है',
  inviteNotPending: 'यह न्योता अब खुला नहीं है।',
  inviteNotYours: 'यह न्योता किसी और नंबर पर भेजा गया था।',
  inviteRemoved: 'आपको इस समूह से हटाया गया था, इसलिए यह न्योता अब काम नहीं करता।',
  gateFamilyBody: 'परिवार और जोड़े वाले समूहों के लिए सत्यापित फ़ोन नंबर चाहिए। नीचे जोड़ें, फिर वापस जाएँ।',
  changeNumber: 'नंबर बदलें',
  changeFrom: 'आप इसे {date} से बदल सकते हैं',
  changeTitle: 'नया फ़ोन नंबर',
  changeBody: 'हम नए नंबर पर कोड भेजते हैं। कोड डालते ही नया नंबर पुराने की जगह ले लेगा।',
  changeTooSoon: 'नंबर जोड़ने के एक हफ़्ते बाद आप उसे बदल सकते हैं।',
  changed: 'आपका नंबर बदल गया है।',
  phoneTaken: 'यह नंबर पहले से किसी और Waves खाते पर है।',
};

export const familyAr: FamilyStrings = {
  whyNumber: 'ينضم أفراد العائلة بحساباتهم الخاصة في Waves، فيرى الجميع الحساب نفسه.',
  addRow: 'إضافة فرد من العائلة',
  addTitle: 'إضافة فرد من العائلة',
  phoneLabel: 'رقم هاتفه',
  phonePlaceholder: 'رقم الهاتف',
  fromContacts: 'اختر من جهات الاتصال',
  sendInvite: 'إرسال الدعوة',
  invitedOnWaves: '{phone} موجود على Waves. سيرى دعوتك ويمكنه الانضمام.',
  invitedShare: 'حُفظت الدعوة لـ {phone}. أرسل له الرابط ليسجّل وينضم.',
  shareLink: 'إرسال الرابط',
  shareMessage: 'انضم إلى {group} على Waves: {link}\nسجّل برقم هاتفك ({phone}) ويمكنك الانضمام.',
  alreadyMember: 'هذا الرقم موجود بالفعل في هذه المجموعة.',
  alreadyInvited: 'تمت دعوة {phone} بالفعل.',
  self: 'هذا رقمك أنت.',
  tooManyPending: 'هناك دعوات كثيرة بانتظار الرد. ألغِ بعضها أولًا.',
  notFamily: 'مجموعات العائلة فقط تدعو برقم الهاتف.',
  inviteFailed: 'تعذّر إرسال الدعوة. تحقّق من اتصالك وحاول مرة أخرى.',
  contactNoNumber: 'لا يوجد رقم هاتف لـ {name} في جهات اتصالك.',
  pendingTitle: 'مدعوّون بانتظار الانضمام',
  cancelInvite: 'إلغاء',
  cancelInviteA11y: 'إلغاء الدعوة إلى {phone}',
  refusalNeedsAccount:
    'مجموعات العائلة تضم فقط من لديهم حساب خاص في Waves. ادعهم برقم الهاتف بدلًا من ذلك.',
  refusalNeedsPhone: 'مجموعات العائلة تحتاج إلى رقم هاتف موثّق. أضف رقمك من الإعدادات، حسابك.',
  creatorNeedsPhoneTitle: 'أضف رقم هاتفك أولًا',
  creatorNeedsPhoneBody:
    'ينضم أفراد العائلة بحساباتهم الخاصة في Waves، فيرى الجميع الحساب نفسه. وثّق رقمك لتبدأ مجموعة.',
  addMyNumber: 'إضافة رقم هاتفي',
  peopleTitle: 'من في عائلتك؟',
  peopleHint: 'أضف أرقام هواتفهم. تصل كلًّا منهم دعوة وينضم بحسابه الخاص في Waves.',
  addNumber: 'إضافة',
  removeNumber: 'إزالة {phone}',
  invitesLater: 'مجموعتك جاهزة، لكن تعذّر إرسال الدعوات الآن. ادعهم من صفحة الأعضاء.',
  invitesSent: 'الدعوات المرسلة: {n}',
  joinNeedsPhoneTitle: 'أضف رقم هاتفك للانضمام',
  joinNeedsPhoneBody:
    'ينضم أفراد العائلة بحساباتهم الخاصة في Waves، فيرى الجميع الحساب نفسه. وثّق رقمك ثم عد إلى هنا وانضم.',
  joinNeedsPhone: 'وثّق رقم هاتفك للانضمام إلى هذه المجموعة.',
  inviteCardTitle: 'دعوات العائلة',
  inviteCardBody: 'دعاك {who} إلى {group}',
  inviteNotPending: 'لم تعد هذه الدعوة متاحة.',
  inviteNotYours: 'أُرسلت هذه الدعوة إلى رقم آخر.',
  inviteRemoved: 'أُزلت من هذه المجموعة، لذا لم تعد هذه الدعوة صالحة.',
  gateFamilyBody: 'مجموعات العائلة تحتاج إلى رقم هاتف موثّق. أضف رقمك أدناه ثم ارجع.',
  changeNumber: 'تغيير الرقم',
  changeFrom: 'يمكنك تغييره بدءًا من {date}',
  changeTitle: 'رقم الهاتف الجديد',
  changeBody: 'نرسل رمزًا إلى الرقم الجديد. عند إدخاله يحلّ الرقم الجديد محل القديم.',
  changeTooSoon: 'يمكنك تغيير رقمك بعد أسبوع من إضافته.',
  changed: 'تم تغيير رقمك.',
  phoneTaken: 'هذا الرقم مسجّل بالفعل على حساب آخر في Waves.',
};

/** The refusals by language, for code that reads the language without a hook (`friendlyError`). */
export const familyByLanguage: Readonly<
  Record<string, Pick<FamilyStrings, 'refusalNeedsAccount' | 'refusalNeedsPhone'>>
> = {
  en: familyEn,
  ta: familyTa,
  hi: familyHi,
  ar: familyAr,
  de: {
    refusalNeedsAccount:
      'Familiengruppen haben nur Personen mit eigenem Waves-Konto. Lade per Telefonnummer ein.',
    refusalNeedsPhone:
      'Familiengruppen brauchen eine bestätigte Nummer. Füge deine unter Einstellungen, Dein Konto hinzu.',
  },
  id: {
    refusalNeedsAccount:
      'Grup Keluarga hanya berisi orang dengan akun Waves sendiri. Undang lewat nomor telepon saja.',
    refusalNeedsPhone:
      'Grup Keluarga butuh nomor telepon terverifikasi. Tambahkan di Pengaturan, Akunmu.',
  },
};

/**
 * Family groups (TDR A87): who each member is to the family, kids as
 * dependents, and the "for" tag on an expense. Also the add-member sheet.
 *
 * English first (2026-09-20 phase): Tamil, Hindi and Arabic translate the
 * sentences now, because the hygiene test refuses a whole English sentence in
 * another language; the short labels stay English until the catch-up pass.
 */
export interface FamilyPeopleStrings {
  relationship: string;
  relationshipNotSet: string;
  relationshipTitleSelf: string;
  /** {name} */
  relationshipTitleOther: string;
  relationshipClear: string;
  relationshipAdminOnly: string;
  relationships: {
    wife: string;
    husband: string;
    partner: string;
    son: string;
    daughter: string;
    father: string;
    mother: string;
    father_in_law: string;
    mother_in_law: string;
    brother: string;
    sister: string;
    grandparent: string;
    other: string;
  };
  dependentsTitle: string;
  dependentsHint: string;
  addDependent: string;
  addDependentTitle: string;
  /** {name} */
  editDependentTitle: string;
  nameLabel: string;
  namePlaceholder: string;
  birthYearLabel: string;
  birthYearPlaceholder: string;
  save: string;
  remove: string;
  /** {name} */
  removeTitle: string;
  removeBody: string;
  problemName: string;
  problemNameLong: string;
  problemBirthYear: string;
  /** {year} */
  bornIn: string;
  manageOnly: string;
  /** {name}: "School fees · for Aarav". */
  forTag: string;
  forLabel: string;
  forNobody: string;
  forTitle: string;
  forHint: string;
  thisMonth: string;
  allTime: string;
  nothingYet: string;
  /** {name} */
  taggedTitle: string;
  noTagged: string;
  dependentGone: string;
  // The add-member sheet.
  sheetTitle: string;
  sheetBody: string;
  or: string;
  addChild: string;
}

export const familyPeopleEn: FamilyPeopleStrings = {
  relationship: 'Relationship',
  relationshipNotSet: 'Not set',
  relationshipTitleSelf: 'Who are you to the family?',
  relationshipTitleOther: 'Who is {name} to the family?',
  relationshipClear: 'Clear',
  relationshipAdminOnly: 'Only an admin can change somebody else’s relationship.',
  relationships: {
    wife: 'Wife',
    husband: 'Husband',
    partner: 'Partner',
    son: 'Son',
    daughter: 'Daughter',
    father: 'Father',
    mother: 'Mother',
    father_in_law: 'Father-in-law',
    mother_in_law: 'Mother-in-law',
    brother: 'Brother',
    sister: 'Sister',
    grandparent: 'Grandparent',
    other: 'Other',
  },
  dependentsTitle: 'Kids & dependents',
  dependentsHint: 'Kids without a phone. They are never part of a split.',
  addDependent: 'Add a kid',
  addDependentTitle: 'Add a kid or dependent',
  editDependentTitle: 'Edit {name}',
  nameLabel: 'Name',
  namePlaceholder: 'e.g. Aarav',
  birthYearLabel: 'Birth year (optional)',
  birthYearPlaceholder: 'e.g. 2018',
  save: 'Save',
  remove: 'Remove',
  removeTitle: 'Remove {name}?',
  removeBody: 'Expenses marked for them keep their amounts; the tag just stops showing.',
  problemName: 'Add a name',
  problemNameLong: 'That name is too long',
  problemBirthYear: 'Use a four-digit year, like 2018',
  bornIn: 'Born {year}',
  manageOnly: 'Only an admin or whoever added them can change this.',
  forTag: 'for {name}',
  forLabel: 'For',
  forNobody: 'Nobody in particular',
  forTitle: 'Who was this for?',
  forHint: 'A label only. It does not change who owes what.',
  thisMonth: 'This month',
  allTime: 'All time',
  nothingYet: 'Nothing spent yet',
  taggedTitle: 'Spent for {name}',
  noTagged: 'Open an expense and set who it was for to see it here.',
  dependentGone: 'This kid is no longer in the family.',
  sheetTitle: 'Add a member',
  sheetBody: 'Invite a family member or anyone to this group.',
  or: 'Or',
  addChild: 'Add a child (no phone)',
};

export const familyPeopleTa: FamilyPeopleStrings = {
  ...familyPeopleEn,
  relationshipTitleSelf: 'குடும்பத்தில் நீங்கள் யார்?',
  relationshipTitleOther: 'குடும்பத்தில் {name} யார்?',
  relationshipAdminOnly: 'மற்றவரின் உறவை நிர்வாகி மட்டுமே மாற்ற முடியும்.',
  dependentsHint: 'தொலைபேசி இல்லாத குழந்தைகள். அவர்கள் பகிர்வில் சேர்வதில்லை.',
  addDependentTitle: 'குழந்தை அல்லது சார்ந்தவரைச் சேர்',
  removeBody: 'அவர்களுக்காகக் குறித்த செலவுகளின் தொகை மாறாது; குறிச்சொல் மட்டும் மறையும்.',
  problemNameLong: 'பெயர் மிக நீளமாக உள்ளது',
  problemBirthYear: '2018 போல நான்கு இலக்க ஆண்டைப் பயன்படுத்துங்கள்',
  manageOnly: 'நிர்வாகி அல்லது சேர்த்தவர் மட்டுமே இதை மாற்ற முடியும்.',
  forTitle: 'இது யாருக்காக?',
  forHint: 'இது ஒரு குறிச்சொல் மட்டுமே. யார் எவ்வளவு தர வேண்டும் என்பது மாறாது.',
  noTagged: 'ஒரு செலவைத் திறந்து அது யாருக்காக என்று குறித்தால் இங்கே தெரியும்.',
  dependentGone: 'இந்தக் குழந்தை இப்போது குடும்பத்தில் இல்லை.',
  sheetBody: 'குடும்ப உறுப்பினரையோ யாரையுமோ இந்தக் குழுவுக்கு அழையுங்கள்.',
  addChild: 'குழந்தையைச் சேர் (தொலைபேசி இல்லை)',
};

export const familyPeopleHi: FamilyPeopleStrings = {
  relationship: 'रिश्ता',
  relationshipNotSet: 'तय नहीं',
  relationshipTitleSelf: 'परिवार में आप कौन हैं?',
  relationshipTitleOther: 'परिवार में {name} कौन हैं?',
  relationshipClear: 'हटाएँ',
  relationshipAdminOnly: 'किसी और का रिश्ता सिर्फ़ एडमिन बदल सकते हैं।',
  relationships: {
    wife: 'पत्नी',
    husband: 'पति',
    partner: 'पार्टनर',
    son: 'बेटा',
    daughter: 'बेटी',
    father: 'पिता',
    mother: 'माँ',
    father_in_law: 'ससुर',
    mother_in_law: 'सास',
    brother: 'भाई',
    sister: 'बहन',
    grandparent: 'दादा-दादी / नाना-नानी',
    other: 'अन्य',
  },
  dependentsTitle: 'बच्चे और आश्रित',
  dependentsHint: 'बिना फ़ोन वाले बच्चे। वे कभी बँटवारे में शामिल नहीं होते।',
  addDependent: 'बच्चा जोड़ें',
  addDependentTitle: 'बच्चा या आश्रित जोड़ें',
  editDependentTitle: '{name} को बदलें',
  nameLabel: 'नाम',
  namePlaceholder: 'जैसे आरव',
  birthYearLabel: 'जन्म का साल (वैकल्पिक)',
  birthYearPlaceholder: 'e.g. 2018',
  save: 'सहेजें',
  remove: 'हटाएँ',
  removeTitle: '{name} को हटाएँ?',
  removeBody: 'उनके लिए चिह्नित ख़र्चों की रकम नहीं बदलती; बस टैग दिखना बंद हो जाता है।',
  problemName: 'नाम जोड़ें',
  problemNameLong: 'यह नाम बहुत लंबा है',
  problemBirthYear: '2018 जैसा चार अंकों का साल लिखें',
  bornIn: 'जन्म {year}',
  manageOnly: 'इसे सिर्फ़ एडमिन या जोड़ने वाला व्यक्ति बदल सकता है।',
  forTag: '{name} के लिए',
  forLabel: 'किसके लिए',
  forNobody: 'किसी खास के लिए नहीं',
  forTitle: 'यह किसके लिए था?',
  forHint: 'यह सिर्फ़ एक लेबल है। इससे किसका कितना बकाया है, वह नहीं बदलता।',
  thisMonth: 'इस महीने',
  allTime: 'पूरा समय',
  nothingYet: 'अभी तक कुछ खर्च नहीं',
  taggedTitle: '{name} के लिए खर्च',
  noTagged: 'कोई ख़र्च खोलें और बताएँ कि वह किसके लिए था, तो वह यहाँ दिखेगा।',
  dependentGone: 'यह बच्चा अब परिवार में नहीं है।',
  sheetTitle: 'सदस्य जोड़ें',
  sheetBody: 'परिवार के किसी सदस्य या किसी को भी इस ग्रुप में बुलाएँ।',
  or: 'या',
  addChild: 'बच्चा जोड़ें (बिना फ़ोन)',
};

export const familyPeopleAr: FamilyPeopleStrings = {
  ...familyPeopleEn,
  relationshipTitleSelf: 'ما صلتك بالعائلة؟',
  relationshipTitleOther: 'ما صلة {name} بالعائلة؟',
  relationshipAdminOnly: 'لا يغيّر صلة شخص آخر إلا المشرف.',
  dependentsHint: 'أطفال بلا هاتف. لا يدخلون في أي تقسيم.',
  addDependentTitle: 'أضف طفلًا أو مُعالًا',
  removeBody: 'تبقى مبالغ المصروفات المعلّمة لهم كما هي؛ يختفي الوسم فقط.',
  problemNameLong: 'هذا الاسم طويل جدًا',
  problemBirthYear: 'اكتب سنة من أربعة أرقام، مثل 2018',
  manageOnly: 'لا يغيّر هذا إلا المشرف أو من أضافهم.',
  forTitle: 'لمن كان هذا؟',
  forHint: 'وسم فقط. لا يغيّر من يدين بماذا.',
  noTagged: 'افتح مصروفًا وحدّد لمن كان ليظهر هنا.',
  dependentGone: 'لم يعد هذا الطفل في العائلة.',
  sheetBody: 'ادعُ فردًا من العائلة أو أي شخص إلى هذه المجموعة.',
  addChild: 'أضف طفلًا (بلا هاتف)',
};
