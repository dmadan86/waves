/**
 * Copy for "Send this file to help fix it": the opt-in button under an import
 * error that sends the failed file to the team.
 */

export interface ImportReportStrings {
  send: string;
  sending: string;
  sent: string;
  /** What leaves the phone, for a text file that is masked first. */
  noteMasked: string;
  /** What leaves the phone, for a PDF or a photo, which cannot be masked. */
  noteAsIs: string;
  hint: string;
  toastSent: string;
  toastDuplicate: string;
  toastRate: string;
  toastFailed: string;
}

export const importReportEn: ImportReportStrings = {
  send: 'Send this file to help fix it',
  sending: 'Sending…',
  sent: 'Sent — thank you',
  noteMasked:
    'Sends the file, the error, the app version and your phone type. Account numbers, emails and phone numbers are masked first. Deleted after 30 days.',
  noteAsIs:
    'Sends the file, the error, the app version and your phone type. PDFs and photos are sent as they are. Deleted after 30 days.',
  hint: 'Only sent if you tap. The team uses it to fix the reader.',
  toastSent: 'Sent. Thanks for helping fix this.',
  toastDuplicate: 'Already sent — thanks.',
  toastRate: 'You have sent a few today. Try again tomorrow.',
  toastFailed: 'Could not send the file. Try again.',
};

export const importReportTa: ImportReportStrings = {
  send: 'சரிசெய்ய உதவ இந்தக் கோப்பை அனுப்பு',
  sending: 'அனுப்புகிறது…',
  sent: 'அனுப்பப்பட்டது — நன்றி',
  noteMasked:
    'கோப்பு, பிழை, ஆப் பதிப்பு, உங்கள் ஃபோன் வகை அனுப்பப்படும். கணக்கு எண்கள், மின்னஞ்சல்கள், ஃபோன் எண்கள் முதலில் மறைக்கப்படும். 30 நாட்களில் நீக்கப்படும்.',
  noteAsIs:
    'கோப்பு, பிழை, ஆப் பதிப்பு, உங்கள் ஃபோன் வகை அனுப்பப்படும். PDF-களும் புகைப்படங்களும் அப்படியே அனுப்பப்படும். 30 நாட்களில் நீக்கப்படும்.',
  hint: 'நீங்கள் தட்டினால் மட்டுமே அனுப்பப்படும். ரீடரைச் சரிசெய்ய குழு இதைப் பயன்படுத்தும்.',
  toastSent: 'அனுப்பப்பட்டது. சரிசெய்ய உதவியதற்கு நன்றி.',
  toastDuplicate: 'ஏற்கனவே அனுப்பப்பட்டது — நன்றி.',
  toastRate: 'இன்று சில முறை அனுப்பிவிட்டீர்கள். நாளை மீண்டும் முயலுங்கள்.',
  toastFailed: 'கோப்பை அனுப்ப முடியவில்லை. மீண்டும் முயலுங்கள்.',
};

export const importReportHi: ImportReportStrings = {
  send: 'ठीक करने में मदद के लिए यह फ़ाइल भेजें',
  sending: 'भेजा जा रहा है…',
  sent: 'भेज दी — धन्यवाद',
  noteMasked:
    'फ़ाइल, गड़बड़ी, ऐप वर्ज़न और आपके फ़ोन का प्रकार भेजा जाता है। खाता नंबर, ईमेल और फ़ोन नंबर पहले छिपा दिए जाते हैं। 30 दिन बाद हटा दिया जाता है।',
  noteAsIs:
    'फ़ाइल, गड़बड़ी, ऐप वर्ज़न और आपके फ़ोन का प्रकार भेजा जाता है। PDF और फ़ोटो जैसे हैं वैसे ही भेजे जाते हैं। 30 दिन बाद हटा दिया जाता है।',
  hint: 'सिर्फ़ आपके टैप करने पर भेजा जाता है। टीम इससे रीडर ठीक करती है।',
  toastSent: 'भेज दी। इसे ठीक करने में मदद के लिए धन्यवाद।',
  toastDuplicate: 'पहले ही भेजी जा चुकी है — धन्यवाद।',
  toastRate: 'आज आप कुछ फ़ाइलें भेज चुके हैं। कल फिर कोशिश करें।',
  toastFailed: 'फ़ाइल नहीं भेजी जा सकी। फिर कोशिश करें।',
};

export const importReportAr: ImportReportStrings = {
  send: 'أرسل هذا الملف للمساعدة في إصلاحه',
  sending: 'جارٍ الإرسال…',
  sent: 'تم الإرسال — شكرًا',
  noteMasked:
    'يُرسَل الملف والخطأ وإصدار التطبيق ونوع هاتفك. تُخفى أرقام الحسابات والبريد الإلكتروني وأرقام الهاتف أولًا. يُحذف بعد 30 يومًا.',
  noteAsIs:
    'يُرسَل الملف والخطأ وإصدار التطبيق ونوع هاتفك. تُرسَل ملفات PDF والصور كما هي. يُحذف بعد 30 يومًا.',
  hint: 'لا يُرسَل إلا إذا نقرت. يستخدمه الفريق لإصلاح القارئ.',
  toastSent: 'تم الإرسال. شكرًا لمساعدتك في الإصلاح.',
  toastDuplicate: 'أُرسل من قبل — شكرًا.',
  toastRate: 'أرسلت عدة ملفات اليوم. حاول مجددًا غدًا.',
  toastFailed: 'تعذّر إرسال الملف. حاول مجددًا.',
};
