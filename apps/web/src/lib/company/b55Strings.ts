/** Payslip, pay history and invite strings for the wages page, in all four languages. */
import type { Localized } from './localized';

export interface B55Strings {
  shareSlip: string;
  payslipTitle: string;
  payslipEmployee: string;
  payslipPeriod: string;
  payslipPaidOn: string;
  payslipDays: string;
  payslipWages: string;
  payslipAllowances: string;
  payslipGross: string;
  payslipAdvanceCut: string;
  payslipDeductions: string;
  payslipNet: string;
  payslipPaidNow: string;
  payslipStillDue: string;
  payslipFooter: string;
  payHistory: string;
  invite: string;
}

export const b55: Localized<B55Strings> = {
  en: {
    shareSlip: 'Download payslip',
    payslipTitle: 'Payslip',
    payslipEmployee: 'Employee',
    payslipPeriod: 'Period',
    payslipPaidOn: 'Paid on',
    payslipDays: 'Days worked',
    payslipWages: 'Wages',
    payslipAllowances: 'Allowances',
    payslipGross: 'Gross',
    payslipAdvanceCut: 'Advance recovered',
    payslipDeductions: 'Deductions',
    payslipNet: 'Net pay',
    payslipPaidNow: 'Paid now',
    payslipStillDue: 'Still due',
    payslipFooter: 'A record of wages paid, made with Waves.',
    payHistory: 'Pay history',
    invite: 'Invite employees',
  },
  ta: {
    shareSlip: 'சீட்டைப் பதிவிறக்கு',
    payslipTitle: 'சம்பளச் சீட்டு',
    payslipEmployee: 'பணியாளர்',
    payslipPeriod: 'காலம்',
    payslipPaidOn: 'செலுத்திய நாள்',
    payslipDays: 'வேலை நாட்கள்',
    payslipWages: 'சம்பளம்',
    payslipAllowances: 'படிகள்',
    payslipGross: 'மொத்தம்',
    payslipAdvanceCut: 'பிடித்த முன்பணம்',
    payslipDeductions: 'பிடித்தங்கள்',
    payslipNet: 'நிகர சம்பளம்',
    payslipPaidNow: 'இப்போது செலுத்தியது',
    payslipStillDue: 'இன்னும் நிலுவை',
    payslipFooter: 'Waves மூலம் உருவான, செலுத்திய சம்பளப் பதிவு.',
    payHistory: 'கொடுத்த வரலாறு',
    invite: 'ஊழியர்களை அழை',
  },
  hi: {
    shareSlip: 'पर्ची डाउनलोड करें',
    payslipTitle: 'वेतन पर्ची',
    payslipEmployee: 'कर्मचारी',
    payslipPeriod: 'अवधि',
    payslipPaidOn: 'भुगतान की तारीख़',
    payslipDays: 'काम के दिन',
    payslipWages: 'मज़दूरी',
    payslipAllowances: 'भत्ते',
    payslipGross: 'कुल',
    payslipAdvanceCut: 'अग्रिम वसूला',
    payslipDeductions: 'कटौती',
    payslipNet: 'निवल वेतन',
    payslipPaidNow: 'अभी दिया',
    payslipStillDue: 'अभी बाकी',
    payslipFooter: 'Waves से बनी, दिए गए वेतन का रिकॉर्ड।',
    payHistory: 'भुगतान इतिहास',
    invite: 'कर्मचारियों को बुलाएँ',
  },
  ar: {
    shareSlip: 'تنزيل القسيمة',
    payslipTitle: 'قسيمة الراتب',
    payslipEmployee: 'الموظف',
    payslipPeriod: 'الفترة',
    payslipPaidOn: 'تاريخ الدفع',
    payslipDays: 'أيام العمل',
    payslipWages: 'الأجور',
    payslipAllowances: 'البدلات',
    payslipGross: 'الإجمالي',
    payslipAdvanceCut: 'سلفة مستردة',
    payslipDeductions: 'الخصومات',
    payslipNet: 'صافي الراتب',
    payslipPaidNow: 'المدفوع الآن',
    payslipStillDue: 'المتبقي',
    payslipFooter: 'سجل بالأجور المدفوعة أُعد عبر Waves.',
    payHistory: 'سجل الدفع',
    invite: 'ادعُ الموظفين',
  },
};
