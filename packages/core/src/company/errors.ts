/**
 * One map from every error code a company function can raise to a plain,
 * translated sentence and what the app does about it. Owner rule: never show
 * "the server refused this change". The phone and the web both read this, so
 * a code added in SQL without an entry here fails `company-errors.test.ts`.
 *
 * fix:
 *  - retry    wait and send again, nobody is told
 *  - refetch  somebody else changed it: pull fresh data, send again once, then say so
 *  - drop     the change is for a company the person has left: drop it quietly
 *  - review   the stored change can never succeed: say why, let it go, redo it from fresh figures
 *  - none     only the sentence helps
 */
export type CompanyFix = 'retry' | 'refetch' | 'drop' | 'review' | 'none';

export type CompanyReason =
  | 'overpayment'
  | 'dueBeforeDate'
  | 'overlap'
  | 'outOfOrder'
  | 'amountsChanged'
  | 'duplicateId'
  | 'noLeave'
  | 'blocked'
  | 'slot'
  | 'changed'
  | 'settled'
  | 'alreadyReviewed'
  | 'permission'
  | 'secondOwner'
  | 'limit'
  | 'gone'
  | 'policy'
  | 'invalid'
  | 'gstin'
  | 'busy'
  | 'reasonNeeded';

export interface CompanyErrorInfo {
  readonly reason: CompanyReason;
  readonly fix: CompanyFix;
}

const E = (reason: CompanyReason, fix: CompanyFix = 'none'): CompanyErrorInfo => ({ reason, fix });

const PERMISSION = E('permission');
const INVALID = E('invalid');
const LIMIT = E('limit');
const GONE = E('gone');
const SETTLED = E('settled');
const CHANGED = E('changed', 'refetch');
const AMOUNTS = E('amountsChanged', 'review');

/** Keyed by the code before any ": detail" the SQL adds. */
export const COMPANY_ERRORS: Readonly<Record<string, CompanyErrorInfo>> = {
  // Wages and money
  // A stale payment: the balance moved under it. Retrying sends the same too-large amount, so
  // the banner offers only letting it go and recording it again from fresh figures.
  OVERPAYMENT: E('overpayment', 'review'),
  OVERPAID: E('overpayment'),
  OVERLAPPING_PERIOD: E('overlap'),
  WAGE_PERIOD_OUT_OF_ORDER: E('outOfOrder'),
  AMOUNT_MISMATCH: AMOUNTS,
  SELECTION_CHANGED: AMOUNTS,
  SPLIT_MISMATCH: AMOUNTS,
  DUPLICATE_CLAIM: AMOUNTS,
  DUPLICATE_LINE: AMOUNTS,
  INVALID_CLAIM: AMOUNTS,
  INVALID_SPLITS: AMOUNTS,
  TOTAL_BELOW_PAID: E('overpayment'),
  // People and ids
  DUPLICATE_EMPLOYEE_ID: E('duplicateId'),
  EMPLOYEE_ID_TAKEN: E('duplicateId'),
  INSUFFICIENT_BALANCE: E('noLeave'),
  // Company state
  COMPANY_BLOCKED: E('blocked'),
  COMPANY_SLOT_REQUIRED: E('slot'),
  // Somebody else changed it
  STALE_VERSION: CHANGED,
  VERSION_CONFLICT: CHANGED,
  CONFLICT_SUPERSEDED: CHANGED,
  IDEMPOTENCY_CONFLICT: AMOUNTS,
  ALREADY_CONVERTED: CHANGED,
  INVALID_TRANSITION: CHANGED,
  // Already settled or locked
  ENTRY_FROZEN: SETTLED,
  ENTRY_REIMBURSED: SETTLED,
  ENTRY_SCOPE_IMMUTABLE: SETTLED,
  FUNDING_IMMUTABLE: SETTLED,
  IMMUTABLE_OBJECT: SETTLED,
  ORDER_LOCKED: SETTLED,
  HAS_PAYMENTS: SETTLED,
  DOC_TYPE_IMMUTABLE: SETTLED,
  COMPANY_TYPE_IMMUTABLE: SETTLED,
  CURRENCY_LOCKED: SETTLED,
  LOG_APPEND_ONLY: SETTLED,
  // Permission. After a removal these are dropped quietly by the sync engine.
  NOT_ALLOWED: E('permission', 'drop'),
  NOT_A_MEMBER: E('permission', 'drop'),
  NOT_LINKED: E('permission', 'drop'),
  NOT_EMPLOYED: PERMISSION,
  ADMIN_ONLY: PERMISSION,
  NOT_AN_ADMIN: PERMISSION,
  FORBIDDEN: PERMISSION,
  FORBIDDEN_COLUMN: PERMISSION,
  NOT_UPLOADER: PERMISSION,
  AGENTS_OFF: PERMISSION,
  FEATURE_OFF: PERMISSION,
  COMPANY_GROUP: PERMISSION,
  COMPANY_ONLY: PERMISSION,
  VENDOR_ROLE: PERMISSION,
  VENDOR_ALREADY_LINKED: PERMISSION,
  MANAGER_HAS_POOL: PERMISSION,
  MANAGER_HAS_TEAM_OR_INVITES: PERMISSION,
  INVALID_MANAGER: PERMISSION,
  LAST_OWNER: PERMISSION,
  NEEDS_SECOND_OWNER: E('secondOwner'),
  SECOND_OWNER_REQUIRED: E('secondOwner'),
  // Deleting the account of a company's last owner while others are still in it.
  LAST_OWNER_COMPANY: E('secondOwner'),
  // A lost session is the app's to handle (sign in again), not a sentence about the change.
  NOT_SIGNED_IN: E('permission'),
  NOT_AUTHENTICATED: E('permission'),
  // Limits and rules
  STORAGE_CAP: LIMIT,
  STORAGE_TOO_MANY_PENDING: LIMIT,
  ATTACHMENT_LIMIT: LIMIT,
  TOO_MANY_PEOPLE: LIMIT,
  RESERVATION_REQUIRED: LIMIT,
  POLICY_BLOCKED: E('policy'),
  RATE_LIMITED: E('busy', 'retry'),
  // Something it points at is gone
  NOT_FOUND: GONE,
  UNKNOWN_MEMBER: GONE,
  GROUP_DELETED: GONE,
  INVALID_PROJECT: GONE,
  NOT_UPLOADED: GONE,
  NO_ORIGINAL: GONE,
  ATTACHMENT_CONFLICT: GONE,
  // Bad input
  INVALID_DATA: INVALID,
  INVALID_DATE: INVALID,
  INVALID_HOURS: INVALID,
  INVALID_QTY: INVALID,
  INVALID_RECOVERY: INVALID,
  INVALID_DEDUCTIONS: INVALID,
  INVALID_ROUNDING: INVALID,
  INVALID_DUE: INVALID,
  DUE_BEFORE_BILL_DATE: E('dueBeforeDate'),
  NEGATIVE_NET: INVALID,
  WRITEOFF_TOO_HIGH: AMOUNTS,
  NOT_UNDOABLE: SETTLED,
  // A vendor's withdraw that lost the race to the owner's review: it can never pass, so no retry.
  BILL_ALREADY_REVIEWED: E('alreadyReviewed', 'review'),
  UNDO_LATER_DEPENDS: SETTLED,
  INVALID_DAYS: INVALID,
  INVALID_AMOUNT: INVALID,
  INVALID_RATE: INVALID,
  INVALID_KIND: INVALID,
  INVALID_PERIOD: INVALID,
  INVALID_POLICIES: INVALID,
  INVALID_TEMPLATE: INVALID,
  INVALID_TAGS: INVALID,
  INVALID_DISTANCE: INVALID,
  INVALID_UNIT: INVALID,
  INVALID_GST: INVALID,
  INVALID_GSTIN: E('gstin'),
  INVALID_PHONE: INVALID,
  INVALID_REIMBURSEMENT_LINK: INVALID,
  GST_NOT_APPLICABLE: INVALID,
  REASON_REQUIRED: INVALID,
  REASON_TOO_LONG: INVALID,
  REVIEW_NOTE_REQUIRED: INVALID,
  REJECT_REASON_REQUIRED: E('reasonNeeded'),
  STORAGE_BAD_INPUT: INVALID,
};

/** "OVERPAYMENT: a payment cannot…" -> "OVERPAYMENT". Anything that is not a code gives ''. */
export function companyErrorCode(raw: string | null | undefined): string {
  return /^[A-Z][A-Z0-9_]*/.exec(raw ?? '')?.[0] ?? '';
}

/** Null when this is not a company code we know (the caller keeps its own wording). */
export function companyError(raw: string | null | undefined): CompanyErrorInfo | null {
  return COMPANY_ERRORS[companyErrorCode(raw)] ?? null;
}

type Words = Readonly<Record<CompanyReason, string>>;

const WORDS: Readonly<Record<'en' | 'ta' | 'hi' | 'ar' | 'de' | 'id', Words>> = {
  en: {
    overpayment: 'This is more than is owed. Record the extra as an advance.',
    dueBeforeDate: 'The due date cannot be before the bill date.',
    overlap: 'This person is already paid for some of these days.',
    outOfOrder: 'Pay the earlier days first, then these.',
    amountsChanged: 'Amounts changed. Check the new figures and pay again.',
    duplicateId: 'Someone in this business already has that employee ID.',
    noLeave: 'Not enough leave left for these days.',
    blocked: 'This business is paused, so nothing can be changed. Contact Waves support.',
    slot: 'An extra business needs its own subscription. Subscribe from Add business.',
    changed: 'Someone else changed this at the same time. Check it and try again.',
    settled: 'This is already settled, so it cannot be changed any more.',
    alreadyReviewed:
      'The business already confirmed or declined this bill, so it can no longer be withdrawn.',
    permission: 'You do not have permission to do this.',
    secondOwner: 'Another owner needs to approve this.',
    limit: 'A limit was reached. Free some space or try fewer at a time.',
    gone: 'Something this refers to was removed.',
    policy: 'This is over a business rule. Ask an owner.',
    invalid: 'Something here is not valid. Check the details.',
    gstin: 'This GSTIN is not valid. Check all 15 characters.',
    busy: 'Busy right now. Trying again.',
    reasonNeeded: 'Say why you are declining this, so they know what to fix.',
  },
  ta: {
    overpayment: 'இது செலுத்த வேண்டியதை விட அதிகம். கூடுதலை முன்பணமாகப் பதிவு செய்யுங்கள்.',
    dueBeforeDate: 'செலுத்த வேண்டிய தேதி பில் தேதிக்கு முன் இருக்கக்கூடாது.',
    overlap: 'இந்த நாட்களில் சிலவற்றுக்கு இவருக்கு ஏற்கனவே சம்பளம் வழங்கப்பட்டுள்ளது.',
    outOfOrder: 'முந்தைய நாட்களுக்கு முதலில் செலுத்துங்கள், பிறகு இவற்றுக்கு.',
    amountsChanged: 'தொகைகள் மாறிவிட்டன. புதிய தொகைகளைப் பார்த்து மீண்டும் செலுத்துங்கள்.',
    duplicateId: 'இந்த வணிகத்தில் ஒருவருக்கு ஏற்கனவே அந்த ஊழியர் எண் உள்ளது.',
    noLeave: 'இந்த நாட்களுக்கு போதுமான விடுப்பு இல்லை.',
    blocked: 'இந்த வணிகம் நிறுத்தப்பட்டுள்ளது, எதையும் மாற்ற முடியாது. Waves ஆதரவைத் தொடர்பு கொள்ளுங்கள்.',
    slot: 'கூடுதல் வணிகத்திற்கு தனி சந்தா தேவை. வணிகத்தைச் சேர் என்பதிலிருந்து சந்தா பெறுங்கள்.',
    changed: 'வேறொருவர் இதே நேரத்தில் இதை மாற்றினார். சரிபார்த்து மீண்டும் முயலுங்கள்.',
    settled: 'இது ஏற்கனவே தீர்க்கப்பட்டது, இனி மாற்ற முடியாது.',
    alreadyReviewed:
      'வணிகம் இந்த பில்லை ஏற்கனவே உறுதிசெய்தது அல்லது நிராகரித்தது, எனவே இனி திரும்பப் பெற முடியாது.',
    permission: 'இதைச் செய்ய உங்களுக்கு அனுமதி இல்லை.',
    secondOwner: 'மற்றொரு உரிமையாளர் இதை அங்கீகரிக்க வேண்டும்.',
    limit: 'வரம்பை எட்டியது. இடத்தை விடுவிக்கவும் அல்லது ஒரு நேரத்தில் குறைவாகச் செய்யவும்.',
    gone: 'இது குறிப்பிடும் ஒன்று நீக்கப்பட்டுவிட்டது.',
    policy: 'இது வணிக விதியை மீறுகிறது. உரிமையாளரிடம் கேளுங்கள்.',
    invalid: 'இங்கே ஏதோ சரியில்லை. விவரங்களைச் சரிபாருங்கள்.',
    gstin: 'இந்த GSTIN செல்லாது. 15 எழுத்துகளையும் சரிபாருங்கள்.',
    busy: 'இப்போது பிஸி. மீண்டும் முயல்கிறது.',
    reasonNeeded: 'எதைச் சரிசெய்ய வேண்டும் என்று தெரிய, ஏன் நிராகரிக்கிறீர்கள் என்று சொல்லுங்கள்.',
  },
  hi: {
    overpayment: 'यह बकाया से ज़्यादा है। अतिरिक्त रकम को अग्रिम के रूप में दर्ज करें।',
    dueBeforeDate: 'देय तिथि बिल की तारीख से पहले नहीं हो सकती।',
    overlap: 'इस व्यक्ति को इनमें से कुछ दिनों का भुगतान पहले ही हो चुका है।',
    outOfOrder: 'पहले पुराने दिनों का भुगतान करें, फिर इनका।',
    amountsChanged: 'रकम बदल गई है। नई रकम देखें और फिर से भुगतान करें।',
    duplicateId: 'इस बिज़नेस में किसी का कर्मचारी ID पहले से यही है।',
    noLeave: 'इन दिनों के लिए पर्याप्त छुट्टी बाकी नहीं है।',
    blocked: 'यह बिज़नेस रोका गया है, इसलिए कुछ बदला नहीं जा सकता। Waves सहायता से संपर्क करें।',
    slot: 'अतिरिक्त बिज़नेस के लिए अलग सब्सक्रिप्शन चाहिए। बिज़नेस जोड़ें से सब्सक्राइब करें।',
    changed: 'किसी और ने इसी समय इसे बदल दिया। जाँचें और फिर कोशिश करें।',
    settled: 'यह पहले ही चुकता हो चुका है, इसलिए अब बदला नहीं जा सकता।',
    alreadyReviewed:
      'कंपनी इस बिल की पुष्टि या अस्वीकार पहले ही कर चुकी है, इसलिए इसे अब वापस नहीं लिया जा सकता।',
    permission: 'आपको यह करने की अनुमति नहीं है।',
    secondOwner: 'दूसरे मालिक को इसे मंज़ूर करना होगा।',
    limit: 'सीमा पूरी हो गई। जगह खाली करें या एक बार में कम करें।',
    gone: 'यह जिस चीज़ से जुड़ा था, वह हटा दी गई है।',
    policy: 'यह बिज़नेस के नियम से ज़्यादा है। मालिक से पूछें।',
    invalid: 'यहाँ कुछ सही नहीं है। विवरण जाँचें।',
    gstin: 'यह GSTIN मान्य नहीं है। सभी 15 अक्षर जाँचें।',
    busy: 'अभी व्यस्त है। फिर कोशिश कर रहे हैं।',
    reasonNeeded: 'बताएँ कि आप इसे क्यों अस्वीकार कर रहे हैं, ताकि वे जान सकें कि क्या ठीक करना है।',
  },
  ar: {
    overpayment: 'هذا أكثر من المستحق. سجّل الزيادة كسلفة.',
    dueBeforeDate: 'لا يمكن أن يسبق تاريخ الاستحقاق تاريخ الفاتورة.',
    overlap: 'تم دفع أجر هذا الشخص بالفعل عن بعض هذه الأيام.',
    outOfOrder: 'ادفع الأيام الأقدم أولاً ثم هذه.',
    amountsChanged: 'تغيّرت المبالغ. راجع الأرقام الجديدة وادفع مرة أخرى.',
    duplicateId: 'يوجد شخص في هذه المنشأة يحمل رقم الموظف نفسه.',
    noLeave: 'لا يوجد رصيد إجازة كافٍ لهذه الأيام.',
    blocked: 'هذه المنشأة متوقفة مؤقتًا فلا يمكن تغيير شيء. تواصل مع دعم Waves.',
    slot: 'المنشأة الإضافية تحتاج اشتراكًا خاصًا بها. اشترك من إضافة منشأة.',
    changed: 'غيّر شخص آخر هذا في الوقت نفسه. راجعه وحاول مرة أخرى.',
    settled: 'تمت تسوية هذا بالفعل ولا يمكن تغييره.',
    alreadyReviewed: 'أكدت الشركة هذه الفاتورة أو رفضتها بالفعل، لذا لم يعد بالإمكان سحبها.',
    permission: 'ليس لديك إذن للقيام بهذا.',
    secondOwner: 'يجب أن يوافق مالك آخر على هذا.',
    limit: 'تم بلوغ الحد. أفرغ مساحة أو جرّب عددًا أقل في المرة.',
    gone: 'تمت إزالة شيء يشير إليه هذا.',
    policy: 'هذا يتجاوز قاعدة المنشأة. اسأل المالك.',
    invalid: 'هناك شيء غير صالح هنا. راجع التفاصيل.',
    gstin: 'رقم GSTIN هذا غير صالح. تحقق من الأحرف الخمسة عشر كلها.',
    busy: 'مشغول الآن. جارٍ المحاولة مرة أخرى.',
    reasonNeeded: 'اذكر سبب الرفض حتى يعرفوا ما يجب إصلاحه.',
  },
  de: {
    overpayment: 'Das ist mehr als offen ist. Erfasse den Rest als Vorschuss.',
    dueBeforeDate: 'Die Fälligkeit darf nicht vor dem Rechnungsdatum liegen.',
    overlap: 'Diese Person ist für einige dieser Tage schon bezahlt.',
    outOfOrder: 'Zahle zuerst die früheren Tage, dann diese.',
    amountsChanged: 'Die Beträge haben sich geändert. Prüf die neuen Zahlen und zahle erneut.',
    duplicateId: 'In dieser Firma hat schon jemand diese Personalnummer.',
    noLeave: 'Nicht genug Resturlaub für diese Tage.',
    blocked:
      'Diese Firma ist pausiert, nichts kann geändert werden. Wende dich an den Waves-Support.',
    slot: 'Eine weitere Firma braucht ein eigenes Abo. Abonniere über „Firma hinzufügen“.',
    changed: 'Jemand anderes hat das gleichzeitig geändert. Prüf es und versuch es erneut.',
    settled: 'Schon ausgeglichen und daher nicht mehr änderbar.',
    alreadyReviewed:
      'Die Firma hat diese Rechnung schon bestätigt oder abgelehnt, sie lässt sich nicht mehr zurückziehen.',
    permission: 'Dafür fehlt dir die Berechtigung.',
    secondOwner: 'Eine andere Inhaberperson muss das genehmigen.',
    limit: 'Ein Limit ist erreicht. Schaff Platz oder nimm weniger auf einmal.',
    gone: 'Etwas, worauf sich das bezieht, wurde entfernt.',
    policy: 'Das verstößt gegen eine Firmenregel. Frag die Inhaber.',
    invalid: 'Etwas ist ungültig. Prüf die Angaben.',
    gstin: 'Diese GSTIN ist ungültig. Prüf alle 15 Zeichen.',
    busy: 'Gerade ausgelastet. Neuer Versuch läuft.',
    reasonNeeded: 'Sag, warum du ablehnst, damit klar ist, was zu korrigieren ist.',
  },
  id: {
    overpayment: 'Ini melebihi utangnya. Catat kelebihannya sebagai uang muka.',
    dueBeforeDate: 'Tanggal jatuh tempo tidak boleh sebelum tanggal tagihan.',
    overlap: 'Orang ini sudah dibayar untuk sebagian hari ini.',
    outOfOrder: 'Bayar hari-hari sebelumnya dulu, baru yang ini.',
    amountsChanged: 'Jumlah berubah. Cek angka baru lalu bayar lagi.',
    duplicateId: 'ID karyawan itu sudah dipakai orang lain di bisnis ini.',
    noLeave: 'Sisa cuti tidak cukup untuk hari-hari ini.',
    blocked: 'Bisnis ini dijeda, jadi tidak ada yang bisa diubah. Hubungi dukungan Waves.',
    slot: 'Bisnis tambahan perlu langganan sendiri. Berlangganan dari Tambah bisnis.',
    changed: 'Orang lain mengubah ini bersamaan. Cek lalu coba lagi.',
    settled: 'Ini sudah lunas, jadi tidak bisa diubah lagi.',
    alreadyReviewed:
      'Bisnis sudah mengonfirmasi atau menolak tagihan ini, jadi tidak bisa ditarik lagi.',
    permission: 'Kamu tidak punya izin untuk ini.',
    secondOwner: 'Pemilik lain harus menyetujui ini.',
    limit: 'Batas tercapai. Kosongkan ruang atau coba lebih sedikit sekaligus.',
    gone: 'Sesuatu yang dirujuk sudah dihapus.',
    policy: 'Ini melebihi aturan bisnis. Tanyakan pemilik.',
    invalid: 'Ada yang tidak valid. Cek detailnya.',
    gstin: 'GSTIN ini tidak valid. Cek 15 karakternya.',
    busy: 'Sedang sibuk. Mencoba lagi.',
    reasonNeeded: 'Tulis alasan penolakan, agar dia tahu apa yang perlu diperbaiki.',
  },
};

/** The sentence for a code in the person's language, or null if the code is not a company code. */
export function companyErrorText(raw: string | null | undefined, language: string): string | null {
  const info = companyError(raw);
  if (!info) return null;
  const words = (WORDS as Record<string, Words>)[language] ?? WORDS.en;
  return words[info.reason];
}
