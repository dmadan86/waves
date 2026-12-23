/** Copy for "Bills this month" on the Personal calendar: the month summary, the bill card, pay links and "repeat monthly". */

export interface BillsStrings {
  /** "{paid} of {total} paid" */
  summary: string;
  /** "{paid} of {total}" */
  summaryAmounts: string;
  listTitle: string;
  wholeMonth: string;
  empty: string;
  paid: string;
  paidOn: string;
  /** "{title} paid {amount}" */
  receipt: string;
  pay: string;
  didItGoThrough: string;
  notYet: string;
  addPayLink: string;
  changePayLink: string;
  payLinkLabel: string;
  payLinkPlaceholder: string;
  payLinkPlaceholderUpi: string;
  payLinkInvalid: string;
  payLinkSave: string;
  openFailed: string;
  trackTitle: string;
  /** "Every month on day {day}" */
  trackBody: string;
  trackAction: string;
  trackedToast: string;
  /** Marker hints for screen readers. */
  dayPaid: string;
  dayOverdue: string;
  daySoon: string;
}

export const billsEn: BillsStrings = {
  summary: '{paid} of {total} paid',
  summaryAmounts: '{paid} of {total}',
  listTitle: 'Bills this month',
  wholeMonth: 'Whole month',
  empty: 'No bills this month',
  paid: 'Paid',
  paidOn: 'Paid on {date}',
  receipt: '{title} paid {amount}',
  pay: 'Pay',
  didItGoThrough: 'Did it go through?',
  notYet: 'Not yet',
  addPayLink: 'Add a pay link',
  changePayLink: 'Change pay link',
  payLinkLabel: 'Pay link',
  payLinkPlaceholder: 'Biller website or app link',
  payLinkPlaceholderUpi: 'Biller link or UPI ID',
  payLinkInvalid: 'Use a web link that starts with https://',
  payLinkSave: 'Save link',
  openFailed: 'Could not open that link',
  trackTitle: 'Track this bill every month?',
  trackBody: 'Every month on day {day}, with a reminder',
  trackAction: 'Repeat monthly',
  trackedToast: 'Repeating every month',
  dayPaid: 'paid',
  dayOverdue: 'overdue',
  daySoon: 'due soon',
};

export const billsHi: BillsStrings = {
  summary: '{total} में से {paid} चुकाए',
  summaryAmounts: '{total} में से {paid}',
  listTitle: 'इस महीने के बिल',
  wholeMonth: 'पूरा महीना',
  empty: 'इस महीने कोई बिल नहीं',
  paid: 'चुकाया',
  paidOn: '{date} को चुकाया',
  receipt: '{title} चुकाया {amount}',
  pay: 'भुगतान करें',
  didItGoThrough: 'क्या भुगतान हो गया?',
  notYet: 'अभी नहीं',
  addPayLink: 'भुगतान लिंक जोड़ें',
  changePayLink: 'भुगतान लिंक बदलें',
  payLinkLabel: 'भुगतान लिंक',
  payLinkPlaceholder: 'बिल देने वाले की वेबसाइट या ऐप लिंक',
  payLinkPlaceholderUpi: 'बिल लिंक या UPI ID',
  payLinkInvalid: 'https:// से शुरू होने वाला वेब लिंक डालें',
  payLinkSave: 'लिंक सहेजें',
  openFailed: 'यह लिंक नहीं खुल सका',
  trackTitle: 'यह बिल हर महीने ट्रैक करें?',
  trackBody: 'हर महीने {day} तारीख़ को, रिमाइंडर के साथ',
  trackAction: 'हर महीने दोहराएँ',
  trackedToast: 'हर महीने दोहराया जाएगा',
  dayPaid: 'चुकाया',
  dayOverdue: 'देय तिथि निकल गई',
  daySoon: 'जल्द देय',
};

export const billsTa: BillsStrings = {
  summary: '{total}-ல் {paid} செலுத்தப்பட்டன',
  summaryAmounts: '{total}-ல் {paid}',
  listTitle: 'இந்த மாதத்தின் கட்டணங்கள்',
  wholeMonth: 'முழு மாதம்',
  empty: 'இந்த மாதம் கட்டணங்கள் இல்லை',
  paid: 'செலுத்தப்பட்டது',
  paidOn: '{date} அன்று செலுத்தப்பட்டது',
  receipt: '{title} செலுத்தப்பட்டது {amount}',
  pay: 'செலுத்து',
  didItGoThrough: 'பணம் சென்றதா?',
  notYet: 'இன்னும் இல்லை',
  addPayLink: 'செலுத்தும் இணைப்பைச் சேர்',
  changePayLink: 'செலுத்தும் இணைப்பை மாற்று',
  payLinkLabel: 'செலுத்தும் இணைப்பு',
  payLinkPlaceholder: 'கட்டண நிறுவனத்தின் இணையதளம் அல்லது ஆப் இணைப்பு',
  payLinkPlaceholderUpi: 'கட்டண இணைப்பு அல்லது UPI ID',
  payLinkInvalid: 'https:// என்று தொடங்கும் இணைப்பை உள்ளிடவும்',
  payLinkSave: 'இணைப்பைச் சேமி',
  openFailed: 'அந்த இணைப்பைத் திறக்க முடியவில்லை',
  trackTitle: 'இந்தக் கட்டணத்தை மாதந்தோறும் கண்காணிக்கவா?',
  trackBody: 'மாதந்தோறும் {day} ஆம் நாள், நினைவூட்டலுடன்',
  trackAction: 'மாதந்தோறும் மீண்டும்',
  trackedToast: 'மாதந்தோறும் மீண்டும் வரும்',
  dayPaid: 'செலுத்தப்பட்டது',
  dayOverdue: 'தாமதம்',
  daySoon: 'விரைவில் செலுத்த வேண்டும்',
};

export const billsAr: BillsStrings = {
  summary: 'تم دفع {paid} من {total}',
  summaryAmounts: '{paid} من {total}',
  listTitle: 'فواتير هذا الشهر',
  wholeMonth: 'الشهر كله',
  empty: 'لا فواتير هذا الشهر',
  paid: 'مدفوعة',
  paidOn: 'دُفعت في {date}',
  receipt: 'تم دفع {title} {amount}',
  pay: 'ادفع',
  didItGoThrough: 'هل تمت العملية؟',
  notYet: 'ليس بعد',
  addPayLink: 'أضف رابط الدفع',
  changePayLink: 'غيّر رابط الدفع',
  payLinkLabel: 'رابط الدفع',
  payLinkPlaceholder: 'موقع الجهة أو رابط تطبيقها',
  payLinkPlaceholderUpi: 'رابط الجهة أو UPI ID',
  payLinkInvalid: 'استخدم رابط ويب يبدأ بـ https://',
  payLinkSave: 'احفظ الرابط',
  openFailed: 'تعذّر فتح هذا الرابط',
  trackTitle: 'تتبّع هذه الفاتورة كل شهر؟',
  trackBody: 'كل شهر في اليوم {day}، مع تذكير',
  trackAction: 'كرّر شهريًا',
  trackedToast: 'ستتكرر كل شهر',
  dayPaid: 'مدفوعة',
  dayOverdue: 'متأخرة',
  daySoon: 'مستحقة قريبًا',
};
