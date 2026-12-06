/** Row 5.13 leftovers: report company, remove vendor login, ticket due tiles, task report export. Wording follows the phone. */
import type { PluralForms } from '@/i18n';
import type { Localized } from '@/lib/company/localized';

export interface B513 {
  reportCompany: string;
  reportBody: string;
  reportFraud: string;
  reportIllegal: string;
  reportHarassment: string;
  reportWages: string;
  reportOther: string;
  reportPlaceholder: string;
  reportSend: string;
  reportSent: string;
  reportLimit: string;
  reportFailed: string;
  cancel: string;
  removeLogin: string;
  removeLoginBody: string;
  removeConfirmTitle: string;
  removedToast: string;
  removeAdminOnly: string;
  removeFailed: string;
  tileOverdue: string;
  tileDue: string;
  tileDays: PluralForms;
  exportTasks: string;
  thisWeek: string;
  thisMonth: string;
  layoutList: string;
  layoutPerson: string;
  layoutSite: string;
  layoutOverdue: string;
  makeReport: string;
}

export const b513: Localized<B513> = {
  en: {
    reportCompany: 'Report this company',
    reportBody:
      'Tell us what is wrong. Waves reviews every report. The company is not told who reported it.',
    reportFraud: 'Fraud',
    reportIllegal: 'Illegal activity',
    reportHarassment: 'Harassment',
    reportWages: 'Unpaid wages',
    reportOther: 'Something else',
    reportPlaceholder: 'What happened? (short)',
    reportSend: 'Send report',
    reportSent: 'Thanks. Waves will look into it.',
    reportLimit: 'You have sent several reports today. Try again tomorrow.',
    reportFailed: 'Could not send the report. Check your connection and try again.',
    cancel: 'Cancel',
    removeLogin: 'Remove login',
    removeLoginBody:
      '{name} will lose access to this company. Their bills and payments stay in the company history. A new invite can bring them back.',
    removeConfirmTitle: 'Remove {name}?',
    removedToast: '{name} removed',
    removeAdminOnly: 'Only the owner can remove a login.',
    removeFailed: 'Could not remove the login. Try again in a moment.',
    tileOverdue: 'Overdue by',
    tileDue: 'Due in',
    tileDays: { one: '{n} day', other: '{n} days' },
    exportTasks: 'Export tasks',
    thisWeek: 'This week',
    thisMonth: 'This month',
    layoutList: 'Task list',
    layoutPerson: 'Per person',
    layoutSite: 'Per site',
    layoutOverdue: 'Overdue & completion',
    makeReport: 'Make report',
  },
  ta: {
    reportCompany: 'இந்த நிறுவனத்தைப் புகாரளி',
    reportBody:
      'என்ன தவறு என்று சொல்லுங்கள். Waves ஒவ்வொரு புகாரையும் பரிசீலிக்கும். யார் புகாரளித்தார் என்பது நிறுவனத்துக்குத் தெரியாது.',
    reportFraud: 'மோசடி',
    reportIllegal: 'சட்டவிரோத செயல்',
    reportHarassment: 'துன்புறுத்தல்',
    reportWages: 'கொடுக்கப்படாத சம்பளம்',
    reportOther: 'வேறு ஏதாவது',
    reportPlaceholder: 'என்ன நடந்தது? (சுருக்கமாக)',
    reportSend: 'புகாரை அனுப்பு',
    reportSent: 'நன்றி. Waves இதைப் பார்க்கும்.',
    reportLimit: 'இன்று பல புகார்கள் அனுப்பியுள்ளீர்கள். நாளை மீண்டும் முயலுங்கள்.',
    reportFailed: 'புகாரை அனுப்ப முடியவில்லை. இணைப்பைச் சரிபார்த்து மீண்டும் முயலுங்கள்.',
    cancel: 'ரத்து',
    removeLogin: 'உள்நுழைவை நீக்கு',
    removeLoginBody:
      '{name} இந்த நிறுவனத்தின் அணுகலை இழப்பார். அவர்களின் பில்களும் கட்டணங்களும் நிறுவன வரலாற்றில் இருக்கும். புதிய அழைப்பு அவர்களை மீண்டும் சேர்க்கலாம்.',
    removeConfirmTitle: '{name} ஐ நீக்கவா?',
    removedToast: '{name} நீக்கப்பட்டார்',
    removeAdminOnly: 'உரிமையாளர் மட்டுமே உள்நுழைவை நீக்க முடியும்.',
    removeFailed: 'உள்நுழைவை நீக்க முடியவில்லை. சிறிது நேரம் கழித்து முயலுங்கள்.',
    tileOverdue: 'தாமதம்',
    tileDue: 'முடிய',
    tileDays: { one: '{n} நாள்', other: '{n} நாட்கள்' },
    exportTasks: 'பணிகளை ஏற்றுமதி செய்',
    thisWeek: 'இந்த வாரம்',
    thisMonth: 'இந்த மாதம்',
    layoutList: 'பணிப் பட்டியல்',
    layoutPerson: 'நபர் வாரியாக',
    layoutSite: 'இடம் வாரியாக',
    layoutOverdue: 'தாமதம் மற்றும் நிறைவு',
    makeReport: 'அறிக்கை உருவாக்கு',
  },
  hi: {
    reportCompany: 'इस कंपनी की शिकायत करें',
    reportBody:
      'बताइए क्या गलत है। Waves हर शिकायत देखता है। कंपनी को नहीं बताया जाता कि किसने शिकायत की।',
    reportFraud: 'धोखाधड़ी',
    reportIllegal: 'अवैध गतिविधि',
    reportHarassment: 'उत्पीड़न',
    reportWages: 'बकाया वेतन',
    reportOther: 'कुछ और',
    reportPlaceholder: 'क्या हुआ? (संक्षेप में)',
    reportSend: 'शिकायत भेजें',
    reportSent: 'धन्यवाद। Waves इसकी जाँच करेगा।',
    reportLimit: 'आज आपने कई शिकायतें भेज दी हैं। कल फिर कोशिश करें।',
    reportFailed: 'शिकायत नहीं भेजी जा सकी। कनेक्शन जाँचकर फिर कोशिश करें।',
    cancel: 'रद्द करें',
    removeLogin: 'लॉगिन हटाएँ',
    removeLoginBody:
      '{name} इस कंपनी की पहुँच खो देंगे। उनके बिल और भुगतान कंपनी के इतिहास में रहेंगे। नया निमंत्रण उन्हें वापस ला सकता है।',
    removeConfirmTitle: '{name} को हटाएँ?',
    removedToast: '{name} को हटाया गया',
    removeAdminOnly: 'लॉगिन सिर्फ़ मालिक हटा सकता है।',
    removeFailed: 'लॉगिन नहीं हटाया जा सका। थोड़ी देर बाद फिर कोशिश करें।',
    tileOverdue: 'देरी',
    tileDue: 'शेष समय',
    tileDays: { one: '{n} दिन', other: '{n} दिन' },
    exportTasks: 'काम एक्सपोर्ट करें',
    thisWeek: 'इस सप्ताह',
    thisMonth: 'इस महीने',
    layoutList: 'काम की सूची',
    layoutPerson: 'हर व्यक्ति के अनुसार',
    layoutSite: 'हर साइट के अनुसार',
    layoutOverdue: 'देरी और पूर्णता',
    makeReport: 'रिपोर्ट बनाएँ',
  },
  ar: {
    reportCompany: 'الإبلاغ عن هذه الشركة',
    reportBody: 'أخبرنا بما هو خاطئ. تراجع Waves كل بلاغ. لا تُخبَر الشركة بهوية المُبلِّغ.',
    reportFraud: 'احتيال',
    reportIllegal: 'نشاط غير قانوني',
    reportHarassment: 'مضايقة',
    reportWages: 'أجور غير مدفوعة',
    reportOther: 'شيء آخر',
    reportPlaceholder: 'ماذا حدث؟ (باختصار)',
    reportSend: 'إرسال البلاغ',
    reportSent: 'شكراً. ستراجع Waves الأمر.',
    reportLimit: 'أرسلت عدة بلاغات اليوم. حاول غداً.',
    reportFailed: 'تعذّر إرسال البلاغ. تحقق من الاتصال وحاول مجدداً.',
    cancel: 'إلغاء',
    removeLogin: 'إزالة تسجيل الدخول',
    removeLoginBody:
      'سيفقد {name} الوصول إلى هذه الشركة. تبقى فواتيره ودفعاته في سجل الشركة. يمكن لدعوة جديدة أن تعيده.',
    removeConfirmTitle: 'إزالة {name}؟',
    removedToast: 'تمت إزالة {name}',
    removeAdminOnly: 'المالك وحده يمكنه إزالة تسجيل الدخول.',
    removeFailed: 'تعذّرت إزالة تسجيل الدخول. حاول بعد قليل.',
    tileOverdue: 'متأخرة بـ',
    tileDue: 'يستحق خلال',
    tileDays: {
      zero: '{n} يوم',
      one: 'يوم واحد',
      two: 'يومان',
      few: '{n} أيام',
      many: '{n} يومًا',
      other: '{n} يوم',
    },
    exportTasks: 'تصدير المهام',
    thisWeek: 'هذا الأسبوع',
    thisMonth: 'هذا الشهر',
    layoutList: 'قائمة المهام',
    layoutPerson: 'لكل شخص',
    layoutSite: 'لكل موقع',
    layoutOverdue: 'التأخر ونسبة الإنجاز',
    makeReport: 'إنشاء التقرير',
  },
};
