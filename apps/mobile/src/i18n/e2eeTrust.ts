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
  approveFailed: string;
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
  approveFailed: 'This phone could not be approved. Try again.',
};
export const trustTa: E2eeTrustStrings = {
  ...trustEn,
  approveHelp: "புதிய போனில் 'உங்கள் போன்கள்' திறந்து அதன் குறியீட்டைக் காட்டுங்கள், பிறகு இங்கே ஸ்கேன் செய்யுங்கள்.",
  scanCode: 'குறியீட்டை ஸ்கேன் செய்',
  typeDigits: 'அல்லது 60 இலக்கங்களை உள்ளிடுங்கள்',
  noTrustInfo: 'பாதுகாப்பு விவரங்கள் இன்னும் கிடைக்கவில்லை.',
  approveFailed: 'இந்த போனை அனுமதிக்க முடியவில்லை. மீண்டும் முயலுங்கள்.',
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
  approveHelp: "नए फ़ोन पर 'आपके फ़ोन' खोलकर उसका कोड दिखाएँ, फिर यहाँ स्कैन करें।",
  scanCode: 'कोड स्कैन करें',
  typeDigits: 'या 60 अंक टाइप करें',
  noTrustInfo: 'सुरक्षा विवरण अभी उपलब्ध नहीं हैं।',
  approveFailed: 'इस फ़ोन को स्वीकृत नहीं किया जा सका। फिर कोशिश करें।',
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
  approveHelp: 'على الهاتف الجديد افتح هواتفك واعرض رمزه، ثم امسحه هنا.',
  scanCode: 'امسح الرمز',
  typeDigits: 'أو اكتب الأرقام الستين',
  noTrustInfo: 'تفاصيل الأمان غير متاحة بعد.',
  approveFailed: 'تعذّرت الموافقة على هذا الهاتف. حاول مرة أخرى.',
  safetyNumber: 'رقم الأمان',
  markVerified: 'وضع علامة تم التحقق',
  verified: 'تم التحقق',
  newPhones: 'هواتف جديدة',
  approve: 'موافقة',
  securityKeyChanged: 'تغيّر مفتاح الأمان',
  waitingApproval: 'بانتظار الموافقة',
};
