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
  safetyNumber: 'رقم الأمان',
  markVerified: 'وضع علامة تم التحقق',
  verified: 'تم التحقق',
  newPhones: 'هواتف جديدة',
  approve: 'موافقة',
  securityKeyChanged: 'تغيّر مفتاح الأمان',
  waitingApproval: 'بانتظار الموافقة',
};
