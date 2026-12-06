/** Slices 5.1 and 5.2: approve all, undo, hints, rollups. Wording follows the phone's strings in all four languages. */
import type { Localized } from '@/lib/company/localized';

export interface PendingWords {
  approveAllShown: string;
  approveAllTitle: string;
  approveAllSkipped: string;
  approvedMany: string;
  reviewedMany: string;
  approvedOne: string;
  rejectedOne: string;
  undo: string;
  sentToReview: string;
  noBillYet: string;
  capOver: string;
  policyFlagged: string;
  decisionNote: string;
  confirm: string;
  vendorBills: string;
  unpaidBills: string;
  blockedTasks: string;
  unmarked: string;
  attention: string;
}

export const pendingWords: Localized<PendingWords> = {
  en: {
    approveAllShown: 'Approve all shown',
    approveAllTitle: 'Approve {n} requests, {amount}?',
    approveAllSkipped: '{n} need a closer look and are left out.',
    approvedMany: '{n} approved',
    reviewedMany: '{n} reviewed',
    approvedOne: 'Approved · {name}',
    rejectedOne: 'Rejected · {name}',
    undo: 'Undo',
    sentToReview: 'Sent',
    noBillYet: 'No bill yet',
    capOver: 'Over cap',
    policyFlagged: 'Over policy',
    decisionNote: 'Add a note, optional',
    confirm: 'Confirm',
    vendorBills: '{n} vendor bills to confirm',
    unpaidBills: '{n} unpaid bills',
    blockedTasks: '{n} blocked tasks',
    unmarked: '{n} not marked today',
    attention: 'Needs attention',
  },
  ta: {
    approveAllShown: 'காட்டியவை அனைத்தையும் ஒப்புக்கொள்',
    approveAllTitle: '{n} கோரிக்கைகள், {amount} ஒப்புக்கொள்ளவா?',
    approveAllSkipped: '{n} கவனமாகப் பார்க்க வேண்டியவை, சேர்க்கவில்லை.',
    approvedMany: '{n} ஒப்புக்கொள்ளப்பட்டது',
    reviewedMany: '{n} பார்க்கப்பட்டது',
    approvedOne: 'ஒப்புக்கொள்ளப்பட்டது · {name}',
    rejectedOne: 'நிராகரிக்கப்பட்டது · {name}',
    undo: 'செயல்தவிர்',
    sentToReview: 'அனுப்பப்பட்டது',
    noBillYet: 'இன்னும் பில் இல்லை',
    capOver: 'வரம்பு மீறல்',
    policyFlagged: 'கொள்கையை மீறியது',
    decisionNote: 'குறிப்பு சேர்க்கவும், விருப்பமானது',
    confirm: 'உறுதிசெய்',
    vendorBills: 'உறுதிசெய்ய {n} விற்பனையாளர் பில்கள்',
    unpaidBills: '{n} செலுத்தப்படாத பில்கள்',
    blockedTasks: '{n} தடைப்பட்ட பணிகள்',
    unmarked: 'இன்று {n} பேருக்கு குறிக்கவில்லை',
    attention: 'கவனம் தேவை',
  },
  hi: {
    approveAllShown: 'सब दिखाए गए स्वीकृत करें',
    approveAllTitle: '{n} अनुरोध, {amount} स्वीकृत करें?',
    approveAllSkipped: '{n} को ध्यान से देखना है, इसलिए छोड़े गए।',
    approvedMany: '{n} स्वीकृत',
    reviewedMany: '{n} की समीक्षा हुई',
    approvedOne: 'स्वीकृत · {name}',
    rejectedOne: 'अस्वीकृत · {name}',
    undo: 'पूर्ववत करें',
    sentToReview: 'भेज दिया',
    noBillYet: 'अभी बिल नहीं',
    capOver: 'सीमा से ऊपर',
    policyFlagged: 'नीति से ऊपर',
    decisionNote: 'नोट जोड़ें, वैकल्पिक',
    confirm: 'पुष्टि करें',
    vendorBills: 'पुष्टि के लिए {n} वेंडर बिल',
    unpaidBills: '{n} बिना भुगतान वाले बिल',
    blockedTasks: '{n} अटके हुए काम',
    unmarked: 'आज {n} की हाज़िरी नहीं लगी',
    attention: 'ध्यान चाहिए',
  },
  ar: {
    approveAllShown: 'الموافقة على كل المعروض',
    approveAllTitle: 'الموافقة على {n} طلبات، {amount}؟',
    approveAllSkipped: '{n} تحتاج إلى مراجعة أدق وتم استبعادها.',
    approvedMany: 'تمت الموافقة على {n}',
    reviewedMany: 'تمت مراجعة {n}',
    approvedOne: 'تمت الموافقة · {name}',
    rejectedOne: 'مرفوض · {name}',
    undo: 'تراجع',
    sentToReview: 'تم الإرسال',
    noBillYet: 'لا فاتورة بعد',
    capOver: 'فوق الحد',
    policyFlagged: 'خارج السياسة',
    decisionNote: 'أضف ملاحظة، اختيارية',
    confirm: 'تأكيد',
    vendorBills: '{n} فواتير موردين بانتظار التأكيد',
    unpaidBills: '{n} فواتير غير مدفوعة',
    blockedTasks: '{n} مهام متعثرة',
    unmarked: '{n} لم يُسجَّل حضورهم اليوم',
    attention: 'يحتاج انتباهاً',
  },
};
