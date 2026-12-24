/** Copy for the recurring payment picker. Brand names are never translated. */

export interface RecurringPickerStrings {
  title: string;
  sub: string;
  seeAll: string;
  sheetTitle: string;
  search: string;
  addOwn: string;
  addOwnSub: string;
  noMatch: string;
  sections: {
    watch: string;
    listen: string;
    food: string;
    cloud: string;
    phone: string;
    home: string;
    health: string;
    learning: string;
  };
  /** Family: the one-bill form opened from a tile. */
  billName: string;
}

export const recurringPickerEn: RecurringPickerStrings = {
  title: 'What do you pay for, month after month?',
  sub: "Tap one. Waves will ask on the day it's due.",
  seeAll: 'See all, or add your own',
  sheetTitle: 'Add a recurring payment',
  search: 'Netflix, rent, gym',
  addOwn: 'Add your own',
  addOwnSub: 'Water, a driver, anything',
  noMatch: 'Nothing matches. Add your own instead.',
  sections: {
    watch: 'Watch',
    listen: 'Listen',
    food: 'Food, rides & shopping',
    cloud: 'Cloud & AI',
    phone: 'Phone & internet',
    home: 'Home & bills',
    health: 'Health & fitness',
    learning: 'Learning',
  },
  billName: 'What is it for?',
};

type Patch = Partial<Omit<RecurringPickerStrings, 'sections'>> & {
  sections?: Partial<RecurringPickerStrings['sections']>;
};
const withEn = (p: Patch): RecurringPickerStrings => ({
  ...recurringPickerEn,
  ...p,
  sections: { ...recurringPickerEn.sections, ...(p.sections ?? {}) },
});

export const recurringPickerHi = withEn({
  title: 'आप हर महीने किसके लिए पैसे देते हैं?',
  sub: 'एक चुनें। देय तारीख पर Waves आपसे पूछेगा।',
  seeAll: 'सब देखें, या अपना जोड़ें',
  sheetTitle: 'नियमित भुगतान जोड़ें',
  search: 'Netflix, किराया, जिम',
  addOwn: 'अपना जोड़ें',
  addOwnSub: 'पानी, ड्राइवर, कुछ भी',
  noMatch: 'कुछ नहीं मिला। अपना जोड़ें।',
  sections: {
    watch: 'देखें',
    listen: 'सुनें',
    food: 'खाना, सफ़र और खरीदारी',
    cloud: 'क्लाउड और AI',
    phone: 'फ़ोन और इंटरनेट',
    home: 'घर और बिल',
    health: 'सेहत और फ़िटनेस',
    learning: 'पढ़ाई',
  },
  billName: 'यह किसलिए है?',
});

export const recurringPickerTa = withEn({
  title: 'ஒவ்வொரு மாதமும் எதற்கு பணம் செலுத்துகிறீர்கள்?',
  sub: 'ஒன்றைத் தட்டவும். உரிய நாளில் Waves கேட்கும்.',
  seeAll: 'அனைத்தையும் பார்க்க, அல்லது சொந்தத்தைச் சேர்க்க',
  sheetTitle: 'தொடர் கட்டணத்தைச் சேர்க்கவும்',
  addOwn: 'சொந்தத்தைச் சேர்க்கவும்',
  addOwnSub: 'தண்ணீர், ஓட்டுநர், எதுவும்',
  noMatch: 'எதுவும் பொருந்தவில்லை. சொந்தத்தைச் சேர்க்கவும்.',
  billName: 'இது எதற்காக?',
});

export const recurringPickerAr = withEn({
  title: 'ماذا تدفع كل شهر؟',
  sub: 'اضغط على واحد. سيسألك Waves في يوم الاستحقاق.',
  seeAll: 'عرض الكل، أو أضف خاصًا بك',
  sheetTitle: 'إضافة دفعة متكررة',
  addOwn: 'أضف خاصًا بك',
  addOwnSub: 'ماء، سائق، أي شيء',
  noMatch: 'لا نتائج. أضف خاصًا بك.',
  billName: 'لماذا هذا؟',
});
