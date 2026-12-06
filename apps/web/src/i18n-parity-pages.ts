/** Batch 3 strings for the group page and the expense detail page (`t.parityPages`). */
export const pagesEn = {
  /** Row menu button; {name} is the expense description. */
  rowMenu: 'More actions for {name}',
  duplicate: 'Duplicate',
  rowFailed: 'That did not work. Please try again.',
  filterLabel: 'Show expenses',
  filterAll: 'All',
  filterMine: 'Mine',
  filterOthers: 'Others',
  /** {rate} is like "1 EUR = 91.25 INR". */
  fxViewAt: 'FX view at {rate}',
};
export type ParityPagesStrings = typeof pagesEn;
export const pagesTa: ParityPagesStrings = {
  rowMenu: '{name} க்கான கூடுதல் செயல்கள்',
  duplicate: 'நகலெடு',
  rowFailed: 'அது செயல்படவில்லை. மீண்டும் முயலவும்.',
  filterLabel: 'செலவுகளைக் காட்டு',
  filterAll: 'அனைத்தும்',
  filterMine: 'என்னுடையவை',
  filterOthers: 'மற்றவை',
  fxViewAt: '{rate} என்ற விகிதத்தில் அந்நிய செலாவணி பார்வை',
};
export const pagesHi: ParityPagesStrings = {
  rowMenu: '{name} के लिए और विकल्प',
  duplicate: 'डुप्लिकेट करें',
  rowFailed: 'यह नहीं हो सका। कृपया फिर कोशिश करें।',
  filterLabel: 'खर्च दिखाएँ',
  filterAll: 'सभी',
  filterMine: 'मेरे',
  filterOthers: 'दूसरों के',
  fxViewAt: '{rate} पर मुद्रा दृश्य',
};
export const pagesAr: ParityPagesStrings = {
  rowMenu: 'المزيد من الإجراءات لـ {name}',
  duplicate: 'تكرار',
  rowFailed: 'لم تنجح العملية. حاول مرة أخرى.',
  filterLabel: 'عرض المصروفات',
  filterAll: 'الكل',
  filterMine: 'مصروفاتي',
  filterOthers: 'مصروفات الآخرين',
  fxViewAt: 'عرض العملة بسعر {rate}',
};
