export interface E2eeTrustStrings {
  safetyNumber: string;
  markVerified: string;
  verified: string;
  newPhones: string;
  approve: string;
  securityKeyChanged: string;
  waitingApproval: string;
  approveHelp: string;
  scanCode: string;
  typeDigits: string;
  noTrustInfo: string;
  keyChangedNotice: string;
  approveFailed: string;
  trustLoadFailed: string;
  retry: string;
  typeDigitsInput: string;
  grantTitle: string;
  grantHelp: string;
  grantAll: string;
  grantYear: string;
  grantNone: string;
  grantSave: string;
}
export const trustEn: E2eeTrustStrings = {
  safetyNumber: 'Safety number',
  markVerified: 'Mark as verified',
  verified: 'Verified',
  newPhones: 'New phones',
  approve: 'Approve',
  securityKeyChanged: 'Security key changed',
  waitingApproval: 'Waiting for approval',
  approveHelp: 'On the new phone, open Your phones and show its code, then scan it here.',
  scanCode: 'Scan code',
  typeDigits: 'Or type the 60 digits',
  noTrustInfo: 'Safety details are not available yet.',
  keyChangedNotice: "A member's security code changed. Tap to check it.",
  approveFailed: 'This phone could not be approved. Try again.',
  trustLoadFailed: 'Security details could not be loaded.',
  retry: 'Retry',
  typeDigitsInput: 'Enter the 60 digit approval code',
  grantTitle: 'Share past bills?',
  grantHelp: 'They see what you pick. You cannot take it back later.',
  grantAll: 'Everything',
  grantYear: 'Last 12 months',
  grantNone: 'Nothing, only new bills',
  grantSave: 'Share',
};
export const trustTa: E2eeTrustStrings = {
  ...trustEn,
  keyChangedNotice: 'ஒரு உறுப்பினரின் பாதுகாப்புக் குறியீடு மாறியது. சரிபார்க்கத் தட்டுங்கள்.',
  approveHelp: "புதிய போனில் 'உங்கள் போன்கள்' திறந்து அதன் குறியீட்டைக் காட்டுங்கள், பிறகு இங்கே ஸ்கேன் செய்யுங்கள்.",
  scanCode: 'குறியீட்டை ஸ்கேன் செய்',
  typeDigits: 'அல்லது 60 இலக்கங்களை உள்ளிடுங்கள்',
  noTrustInfo: 'பாதுகாப்பு விவரங்கள் இன்னும் கிடைக்கவில்லை.',
  approveFailed: 'இந்த போனை அனுமதிக்க முடியவில்லை. மீண்டும் முயலுங்கள்.',
  trustLoadFailed: 'பாதுகாப்பு விவரங்களை ஏற்ற முடியவில்லை.',
  retry: 'மீண்டும் முயல்க',
  typeDigitsInput: '60 இலக்க அனுமதிக் குறியீட்டை உள்ளிடுங்கள்',
  grantTitle: 'பழைய பில்களைப் பகிரவா?',
  grantHelp: 'நீங்கள் தேர்ந்தெடுப்பதை அவர்கள் பார்ப்பார்கள். பிறகு திரும்பப் பெற முடியாது.',
  grantAll: 'எல்லாம்',
  grantYear: 'கடந்த 12 மாதங்கள்',
  grantNone: 'எதுவும் இல்லை, புதிய பில்கள் மட்டும்',
  grantSave: 'பகிர்',
  safetyNumber: 'பாதுகாப்பு எண்',
  markVerified: 'சரிபார்த்ததாகக் குறி',
  verified: 'சரிபார்க்கப்பட்டது',
  newPhones: 'புதிய போன்கள்',
  approve: 'அனுமதி',
  securityKeyChanged: 'பாதுகாப்பு விசை மாறியது',
  waitingApproval: 'அனுமதிக்காகக் காத்திருக்கிறது',
};
export const trustHi: E2eeTrustStrings = {
  ...trustEn,
  keyChangedNotice: 'किसी सदस्य का सुरक्षा कोड बदल गया है। जाँचने के लिए टैप करें।',
  approveHelp: "नए फ़ोन पर 'आपके फ़ोन' खोलकर उसका कोड दिखाएँ, फिर यहाँ स्कैन करें।",
  scanCode: 'कोड स्कैन करें',
  typeDigits: 'या 60 अंक टाइप करें',
  noTrustInfo: 'सुरक्षा विवरण अभी उपलब्ध नहीं हैं।',
  approveFailed: 'इस फ़ोन को स्वीकृत नहीं किया जा सका। फिर कोशिश करें।',
  trustLoadFailed: 'सुरक्षा विवरण लोड नहीं हो सके।',
  retry: 'फिर कोशिश करें',
  typeDigitsInput: '60 अंकों का स्वीकृति कोड दर्ज करें',
  grantTitle: 'पुराने बिल साझा करें?',
  grantHelp: 'आप जो चुनेंगे वही वे देखेंगे। बाद में वापस नहीं लिया जा सकता।',
  grantAll: 'सब कुछ',
  grantYear: 'पिछले 12 महीने',
  grantNone: 'कुछ नहीं, सिर्फ़ नए बिल',
  grantSave: 'साझा करें',
  safetyNumber: 'सुरक्षा नंबर',
  markVerified: 'सत्यापित के रूप में चिह्नित करें',
  verified: 'सत्यापित',
  newPhones: 'नए फ़ोन',
  approve: 'स्वीकृत करें',
  securityKeyChanged: 'सुरक्षा कुंजी बदली',
  waitingApproval: 'स्वीकृति की प्रतीक्षा में',
};
export const trustAr: E2eeTrustStrings = {
  ...trustEn,
  keyChangedNotice: 'تغيّر رمز الأمان لأحد الأعضاء. اضغط للتحقق.',
  approveHelp: 'على الهاتف الجديد افتح هواتفك واعرض رمزه، ثم امسحه هنا.',
  scanCode: 'امسح الرمز',
  typeDigits: 'أو اكتب الأرقام الستين',
  noTrustInfo: 'تفاصيل الأمان غير متاحة بعد.',
  approveFailed: 'تعذّرت الموافقة على هذا الهاتف. حاول مرة أخرى.',
  trustLoadFailed: 'تعذّر تحميل تفاصيل الأمان.',
  retry: 'إعادة المحاولة',
  typeDigitsInput: 'أدخل رمز الموافقة المكوّن من 60 رقمًا',
  grantTitle: 'مشاركة الفواتير السابقة؟',
  grantHelp: 'سيرون ما تختاره. لا يمكن التراجع لاحقًا.',
  grantAll: 'كل شيء',
  grantYear: 'آخر 12 شهرًا',
  grantNone: 'لا شيء، الفواتير الجديدة فقط',
  grantSave: 'مشاركة',
  safetyNumber: 'رقم الأمان',
  markVerified: 'وضع علامة تم التحقق',
  verified: 'تم التحقق',
  newPhones: 'هواتف جديدة',
  approve: 'موافقة',
  securityKeyChanged: 'تغيّر مفتاح الأمان',
  waitingApproval: 'بانتظار الموافقة',
};
