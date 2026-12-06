/** Strings for rows 5.8, 5.12 and 5.13 (payments tabs, Upcoming, activity filters, people by department, current company). */
import type { Localized } from './localized';

export interface B58 {
  tabTransactions: string;
  tabExpenses: string;
  tabsLabel: string;
  totalPending: string;
  viewPending: string;
  paidThisMonth: string;
  expensesNone: string;
  upcomingTitle: string;
  filterAll: string;
  filterOverdue: string;
  filterUpcoming: string;
  search: string;
  searchPlaceholder: string;
  nothingDue: string;
  nothingOverdue: string;
  nothingUpcoming: string;
  noMatch: string;
  overdueItems: string;
  totalDue: string;
  open: string;
  recordPayment: string;
  filtersLabel: string;
  activityFrom: string;
  activityTo: string;
  activityClear: string;
  currentCompany: string;
  noDepartment: string;
  hoursLabel: string;
  overtimeLabel: string;
  takeBack: string;
  correctCash: string;
  reasonRequired: string;
  plus: string;
  minus: string;
  cashAction: string;
  newTag: string;
  addTag: string;
  quantity: string;
  allCategories: string;
  categoryFilter: string;
}

export const b58: Localized<B58> = {
  en: {
    tabTransactions: 'Transactions',
    tabExpenses: 'Expenses',
    tabsLabel: 'Payments views',
    totalPending: 'Total pending',
    viewPending: 'See what is due',
    paidThisMonth: 'Paid this month',
    expensesNone: 'No expenses yet',
    upcomingTitle: 'Upcoming',
    filterAll: 'All',
    filterOverdue: 'Overdue',
    filterUpcoming: 'Upcoming',
    search: 'Search',
    searchPlaceholder: 'Search by name or bill',
    nothingDue: 'Nothing is due',
    nothingOverdue: 'Nothing is overdue',
    nothingUpcoming: 'Nothing is coming up',
    noMatch: 'No matches',
    overdueItems: '{n} overdue',
    totalDue: 'Total due {amount}',
    open: 'Open',
    recordPayment: 'Record payment',
    filtersLabel: 'Upcoming filters',
    activityFrom: 'From',
    activityTo: 'To',
    activityClear: 'Clear dates',
    currentCompany: 'Current',
    noDepartment: 'No department',
    hoursLabel: 'Hours',
    overtimeLabel: 'Overtime hours',
    takeBack: 'Take back',
    correctCash: 'Correct',
    reasonRequired: 'Reason (required)',
    plus: 'Add',
    minus: 'Subtract',
    cashAction: 'Cash action',
    newTag: 'New tag',
    addTag: 'Add tag',
    quantity: 'Quantity ({unit})',
    allCategories: 'All categories',
    categoryFilter: 'Vendor category',
  },
  ta: {
    tabTransactions: 'பரிவர்த்தனைகள்',
    tabExpenses: 'செலவுகள்',
    tabsLabel: 'கட்டணக் காட்சிகள்',
    totalPending: 'மொத்த நிலுவை',
    viewPending: 'என்ன நிலுவை என்று பார்',
    paidThisMonth: 'இந்த மாதம் செலுத்தியது',
    expensesNone: 'இன்னும் செலவுகள் இல்லை',
    upcomingTitle: 'வரவிருப்பவை',
    filterAll: 'அனைத்தும்',
    filterOverdue: 'தாமதம்',
    filterUpcoming: 'வரவிருப்பவை',
    search: 'தேடு',
    searchPlaceholder: 'பெயர் அல்லது பில் மூலம் தேடு',
    nothingDue: 'எதுவும் நிலுவையில் இல்லை',
    nothingOverdue: 'தாமதமானது எதுவும் இல்லை',
    nothingUpcoming: 'வரவிருப்பது எதுவும் இல்லை',
    noMatch: 'பொருத்தம் இல்லை',
    overdueItems: '{n} தாமதம்',
    totalDue: 'மொத்த நிலுவை {amount}',
    open: 'திற',
    recordPayment: 'கட்டணத்தைப் பதிவு செய்',
    filtersLabel: 'வரவிருப்பவை வடிகட்டிகள்',
    activityFrom: 'முதல்',
    activityTo: 'வரை',
    activityClear: 'தேதிகளை அழி',
    currentCompany: 'தற்போதையது',
    noDepartment: 'துறை இல்லை',
    hoursLabel: 'மணிநேரம்',
    overtimeLabel: 'கூடுதல் நேர மணி',
    takeBack: 'திரும்பப் பெறு',
    correctCash: 'திருத்து',
    reasonRequired: 'காரணம் (அவசியம்)',
    plus: 'கூட்டு',
    minus: 'கழி',
    cashAction: 'பண நடவடிக்கை',
    newTag: 'புதிய குறிச்சொல்',
    addTag: 'குறிச்சொல் சேர்',
    quantity: 'அளவு ({unit})',
    allCategories: 'அனைத்து வகைகள்',
    categoryFilter: 'விற்பனையாளர் வகை',
  },
  hi: {
    tabTransactions: 'लेन-देन',
    tabExpenses: 'खर्चे',
    tabsLabel: 'भुगतान के दृश्य',
    totalPending: 'कुल बाकी',
    viewPending: 'देखें क्या देना है',
    paidThisMonth: 'इस महीने चुकाया',
    expensesNone: 'अभी कोई खर्चा नहीं',
    upcomingTitle: 'आने वाले',
    filterAll: 'सब',
    filterOverdue: 'देर हुई',
    filterUpcoming: 'आने वाले',
    search: 'खोजें',
    searchPlaceholder: 'नाम या बिल से खोजें',
    nothingDue: 'कुछ बाकी नहीं है',
    nothingOverdue: 'कुछ देर से नहीं है',
    nothingUpcoming: 'कुछ आने वाला नहीं है',
    noMatch: 'कुछ नहीं मिला',
    overdueItems: '{n} देर से',
    totalDue: 'कुल बाकी {amount}',
    open: 'खोलें',
    recordPayment: 'भुगतान दर्ज करें',
    filtersLabel: 'आने वाले के फ़िल्टर',
    activityFrom: 'से',
    activityTo: 'तक',
    activityClear: 'तारीखें हटाएँ',
    currentCompany: 'अभी की',
    noDepartment: 'कोई विभाग नहीं',
    hoursLabel: 'घंटे',
    overtimeLabel: 'ओवरटाइम घंटे',
    takeBack: 'वापस लें',
    correctCash: 'सुधारें',
    reasonRequired: 'कारण (ज़रूरी)',
    plus: 'जोड़ें',
    minus: 'घटाएँ',
    cashAction: 'नकद की कार्रवाई',
    newTag: 'नया टैग',
    addTag: 'टैग जोड़ें',
    quantity: 'मात्रा ({unit})',
    allCategories: 'सभी श्रेणियाँ',
    categoryFilter: 'वेंडर की श्रेणी',
  },
  ar: {
    tabTransactions: 'المعاملات',
    tabExpenses: 'المصروفات',
    tabsLabel: 'عروض المدفوعات',
    totalPending: 'إجمالي المعلّق',
    viewPending: 'عرض المستحق',
    paidThisMonth: 'المدفوع هذا الشهر',
    expensesNone: 'لا مصروفات بعد',
    upcomingTitle: 'القادم',
    filterAll: 'الكل',
    filterOverdue: 'متأخر',
    filterUpcoming: 'القادم',
    search: 'بحث',
    searchPlaceholder: 'ابحث بالاسم أو الفاتورة',
    nothingDue: 'لا شيء مستحق',
    nothingOverdue: 'لا شيء متأخر',
    nothingUpcoming: 'لا شيء قادم',
    noMatch: 'لا نتائج',
    overdueItems: '{n} متأخر',
    totalDue: 'إجمالي المستحق {amount}',
    open: 'فتح',
    recordPayment: 'تسجيل دفعة',
    filtersLabel: 'عوامل تصفية القادم',
    activityFrom: 'من',
    activityTo: 'إلى',
    activityClear: 'مسح التواريخ',
    currentCompany: 'الحالية',
    noDepartment: 'بلا قسم',
    hoursLabel: 'الساعات',
    overtimeLabel: 'ساعات إضافية',
    takeBack: 'استرجاع',
    correctCash: 'تصحيح',
    reasonRequired: 'السبب (مطلوب)',
    plus: 'إضافة',
    minus: 'طرح',
    cashAction: 'إجراء النقد',
    newTag: 'وسم جديد',
    addTag: 'إضافة وسم',
    quantity: 'الكمية ({unit})',
    allCategories: 'كل الفئات',
    categoryFilter: 'فئة المورّد',
  },
};
