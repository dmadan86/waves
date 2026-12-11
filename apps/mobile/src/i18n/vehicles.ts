/**
 * Copy for Vehicles and the driving licence. Neutral English: regional product names
 * (PUC, MOT, Rego) appear only as hints chosen by country (lib/vehiclePlan renewalHint).
 * Tamil, Hindi and Arabic translate the headline words and fall back to English for the rest.
 */
import type { FuelType, RenewalKind, VehicleExpenseKind, VehicleType } from '@waves/core';

import type { PluralForms } from './index';

export interface VehicleStrings {
  vehicles: string;
  addVehicle: string;
  addShort: string;
  trackTitle: string;
  trackSub: string;
  thisMonth: string;
  spent: string;
  /** {n} */
  vehiclesCount: PluralForms;
  freeLimit: string;
  types: Record<VehicleType, string>;
  fuels: Record<FuelType, string>;
  renewalKinds: Record<RenewalKind, string>;
  expenseKinds: Record<VehicleExpenseKind, string>;
  typeLabel: string;
  nameLabel: string;
  namePlaceholder: string;
  registrationLabel: string;
  makeModelLabel: string;
  yearLabel: string;
  fuelLabel: string;
  insuranceExpiry: string;
  emissionExpiry: string;
  /** Shown under the insurance date once one is picked. */
  insuranceAmount: string;
  nextService: string;
  /** The renewal sheet's cost field (premium, bill). */
  renewalAmount: string;
  /** Add forms: photos kept only on this phone. */
  photosTitle: string;
  photosHint: string;
  /** {n} */
  removePhoto: string;
  /** The saved file's name, before the date. */
  photoName: string;
  photosNotSaved: string;
  notSet: string;
  saveVehicle: string;
  addExpense: string;
  documents: string;
  /** {kind} {n} */
  dueIn: string;
  /** {kind} */
  dueToday: string;
  /** {kind} {n} */
  overdueBy: string;
  dueSoonTitle: string;
  detailsTitle: string;
  /** {unit} */
  odometer: string;
  notes: string;
  customDetails: string;
  addDetail: string;
  detailName: string;
  detailValue: string;
  renewalsTitle: string;
  addRenewal: string;
  renewalLabel: string;
  dueDate: string;
  remindDays: string;
  /** {n} */
  remindDaysValue: string;
  policyNumber: string;
  provider: string;
  docRc: string;
  docInsurance: string;
  docEmission: string;
  docLicence: string;
  recentExpenses: string;
  noExpenses: string;
  last12: string;
  expenseTitle: string;
  expenseNote: string;
  licence: string;
  addLicence: string;
  /** {date} */
  licenceExpires: string;
  licenceTitle: string;
  holderName: string;
  licenceNumber: string;
  licenceClass: string;
  licenceExpiry: string;
  markSold: string;
  markActive: string;
  markSoldTitle: string;
  markSoldBody: string;
  /** {n} */
  soldCount: string;
  sold: string;
  moveTo: string;
  personal: string;
  /** {name} */
  moveConfirm: string;
  /** {where} */
  moveBody: string;
  moveFailed: string;
  /** {where} */
  earlierExpenses: string;
  noSpaces: string;
  deleteBody: string;
  deleteLicenceBody: string;
  /** Notification titles/bodies. {name} {kind} {n} */
  reminderTitle: string;
  reminderBody: string;
  rowTitle: string;
  e2eeNote: string;
  accountsCardSub: string;
  /** {n} {amount} */
  rowSub: string;
}

export const vehiclesEn: VehicleStrings = {
  vehicles: 'Vehicles & licence',
  addVehicle: 'Add vehicle',
  addShort: 'Add',
  trackTitle: 'Keep every vehicle in one place',
  trackSub:
    'Fuel, service, insurance, licence and papers, with a reminder before anything expires.',
  thisMonth: 'This month',
  spent: 'Spent',
  vehiclesCount: { one: '{n} vehicle', other: '{n} vehicles' },
  freeLimit: 'Free plan: 2 vehicles. Upgrade for more.',
  types: {
    car: 'Car',
    bike: 'Motorbike',
    scooter: 'Scooter',
    three_wheeler: 'Three-wheeler',
    truck: 'Truck / van',
    other: 'Other',
  },
  fuels: {
    petrol: 'Petrol',
    diesel: 'Diesel',
    cng: 'CNG / LPG',
    electric: 'Electric',
    hybrid: 'Hybrid',
    other: 'Other',
  },
  renewalKinds: {
    insurance: 'Insurance',
    emission_test: 'Emission test',
    service: 'Service',
    road_tax: 'Road tax',
    registration: 'Registration',
    inspection: 'Inspection',
    permit: 'Permit',
    other: 'Other',
  },
  expenseKinds: {
    fuel: 'Fuel',
    service: 'Service',
    insurance: 'Insurance',
    tax: 'Tax',
    toll_parking: 'Toll / parking',
    repair: 'Repair',
    other: 'Other',
  },
  typeLabel: 'Type',
  nameLabel: 'Name',
  namePlaceholder: 'e.g. Family car',
  registrationLabel: 'Registration number',
  makeModelLabel: 'Make and model',
  yearLabel: 'Year',
  fuelLabel: 'Fuel',
  insuranceExpiry: 'Insurance expires (optional)',
  emissionExpiry: 'Emission test due (optional)',
  insuranceAmount: 'Insurance amount (optional)',
  nextService: 'Next service due (optional)',
  renewalAmount: 'Amount paid (optional)',
  photosTitle: 'Photos & documents (optional)',
  photosHint: 'Kept only on this phone. Never uploaded.',
  removePhoto: 'Remove photo {n}',
  photoName: 'Photo',
  photosNotSaved: 'Saved. Some photos could not be kept on this phone.',
  notSet: 'Not set',
  saveVehicle: 'Save vehicle',
  addExpense: 'Add expense',
  documents: 'Documents',
  dueIn: '{kind} in {n} days',
  dueToday: '{kind} today',
  overdueBy: '{kind} {n} days overdue',
  dueSoonTitle: 'Due soon',
  detailsTitle: 'Details',
  odometer: 'Odometer ({unit})',
  notes: 'Notes',
  customDetails: 'Other details',
  addDetail: 'Add a detail',
  detailName: 'Name',
  detailValue: 'Value',
  renewalsTitle: 'Renewals',
  addRenewal: 'Add renewal',
  renewalLabel: 'Name (optional)',
  dueDate: 'Due date',
  remindDays: 'Remind me before',
  remindDaysValue: '{n} days',
  policyNumber: 'Policy or reference number',
  provider: 'Provider',
  docRc: 'Registration',
  docInsurance: 'Insurance',
  docEmission: 'Emission test',
  docLicence: 'Driving licence',
  recentExpenses: 'Recent expenses',
  noExpenses: 'No expenses yet',
  last12: 'Last 12 months',
  expenseTitle: 'Vehicle expense',
  expenseNote: 'Note (optional)',
  licence: 'Driving licence',
  addLicence: 'Add driving licence',
  licenceExpires: 'Driving licence · expires {date}',
  licenceTitle: 'Driving licence',
  holderName: 'Name on licence',
  licenceNumber: 'Licence number',
  licenceClass: 'Class',
  licenceExpiry: 'Expiry date',
  markSold: 'Mark as sold',
  markActive: 'Mark as active',
  markSoldTitle: 'Mark this vehicle as sold?',
  markSoldBody:
    'It moves to the Sold list at the bottom of Vehicles. You can mark it active again from there.',
  soldCount: 'Sold ({n})',
  sold: 'Sold',
  moveTo: 'Move to...',
  personal: 'Personal',
  moveConfirm: 'Move to {name}?',
  moveBody:
    'The vehicle, its renewals and details move. Documents stay on this phone. Past expenses stay in {where}.',
  moveFailed: 'Could not move it. It will finish when you are back online.',
  earlierExpenses: 'Earlier expenses stay in {where}.',
  noSpaces: 'You are not in a couple or home space yet.',
  deleteBody:
    'Delete this vehicle? Its documents on this phone are removed. Past expenses stay in your transactions.',
  deleteLicenceBody: 'Delete this licence? Its documents on this phone are removed.',
  reminderTitle: 'Vehicles',
  reminderBody: '{name}: {kind} due in {n} days',
  rowTitle: '{name} {kind}',
  e2eeNote: 'Only members of this space can read this.',
  accountsCardSub: 'Fuel, service, insurance and papers',
  rowSub: '{n} vehicles · {amount} this month',
};

export const vehiclesTa: VehicleStrings = {
  vehicles: 'வாகனங்கள் & உரிமம்',
  addVehicle: 'வாகனம் சேர்',
  addShort: 'சேர்',
  trackTitle: 'எல்லா வாகனங்களும் ஒரே இடத்தில்',
  trackSub: 'எரிபொருள், சர்வீஸ், காப்பீடு, உரிமம், ஆவணங்கள் எல்லாம் இங்கே; காலாவதிக்கு முன் நினைவூட்டலும் வரும்.',
  thisMonth: 'இந்த மாதம்',
  spent: 'செலவு',
  vehiclesCount: { one: '{n} வாகனம்', other: '{n} வாகனங்கள்' },
  freeLimit: 'இலவச திட்டம்: 2 வாகனங்கள். மேலும் சேர்க்க மேம்படுத்தவும்.',
  types: {
    car: 'கார்',
    bike: 'பைக்',
    scooter: 'ஸ்கூட்டர்',
    three_wheeler: 'ஆட்டோ / மூன்று சக்கர வாகனம்',
    truck: 'லாரி / வேன்',
    other: 'மற்றவை',
  },
  fuels: {
    petrol: 'பெட்ரோல்',
    diesel: 'டீசல்',
    cng: 'CNG / LPG',
    electric: 'மின்சாரம்',
    hybrid: 'ஹைபிரிட்',
    other: 'மற்றவை',
  },
  renewalKinds: {
    insurance: 'காப்பீடு',
    emission_test: 'புகை பரிசோதனை',
    service: 'சர்வீஸ்',
    road_tax: 'சாலை வரி',
    registration: 'பதிவு',
    inspection: 'தகுதிச் சான்று',
    permit: 'அனுமதி',
    other: 'மற்றவை',
  },
  expenseKinds: {
    fuel: 'எரிபொருள்',
    service: 'சர்வீஸ்',
    insurance: 'காப்பீடு',
    tax: 'வரி',
    toll_parking: 'சுங்கம் / பார்க்கிங்',
    repair: 'பழுது',
    other: 'மற்றவை',
  },
  typeLabel: 'வகை',
  nameLabel: 'பெயர்',
  namePlaceholder: 'எ.கா. குடும்பக் கார்',
  registrationLabel: 'பதிவு எண்',
  makeModelLabel: 'தயாரிப்பு மற்றும் மாடல்',
  yearLabel: 'ஆண்டு',
  fuelLabel: 'எரிபொருள்',
  insuranceExpiry: 'காப்பீடு முடியும் நாள் (விருப்பம்)',
  emissionExpiry: 'புகை பரிசோதனை நாள் (விருப்பம்)',
  insuranceAmount: 'காப்பீட்டுத் தொகை (விருப்பம்)',
  nextService: 'அடுத்த சர்வீஸ் நாள் (விருப்பம்)',
  renewalAmount: 'செலுத்திய தொகை (விருப்பம்)',
  photosTitle: 'படங்கள் & ஆவணங்கள் (விருப்பம்)',
  photosHint: 'இந்த போனில் மட்டும் இருக்கும். பதிவேற்றப்படாது.',
  removePhoto: 'படம் {n} நீக்கு',
  photoName: 'படம்',
  photosNotSaved: 'சேமிக்கப்பட்டது. சில படங்களை இந்த போனில் வைக்க முடியவில்லை.',
  notSet: 'அமைக்கப்படவில்லை',
  saveVehicle: 'வாகனத்தைச் சேமி',
  addExpense: 'செலவு சேர்',
  documents: 'ஆவணங்கள்',
  dueIn: '{kind}: {n} நாட்களில்',
  dueToday: '{kind}: இன்று',
  overdueBy: '{kind}: {n} நாட்கள் தாமதம்',
  dueSoonTitle: 'விரைவில் வருபவை',
  detailsTitle: 'விவரங்கள்',
  odometer: 'ஓடோமீட்டர் ({unit})',
  notes: 'குறிப்புகள்',
  customDetails: 'மற்ற விவரங்கள்',
  addDetail: 'விவரம் சேர்',
  detailName: 'பெயர்',
  detailValue: 'மதிப்பு',
  renewalsTitle: 'புதுப்பிப்புகள்',
  addRenewal: 'புதுப்பிப்பு சேர்',
  renewalLabel: 'பெயர் (விருப்பம்)',
  dueDate: 'கடைசி நாள்',
  remindDays: 'எவ்வளவு முன்பே நினைவூட்டவும்',
  remindDaysValue: '{n} நாட்கள்',
  policyNumber: 'பாலிசி அல்லது குறிப்பு எண்',
  provider: 'வழங்குபவர்',
  docRc: 'பதிவுச் சான்று',
  docInsurance: 'காப்பீடு',
  docEmission: 'புகை பரிசோதனை',
  docLicence: 'ஓட்டுநர் உரிமம்',
  recentExpenses: 'சமீபத்திய செலவுகள்',
  noExpenses: 'இன்னும் செலவுகள் இல்லை',
  last12: 'கடந்த 12 மாதங்கள்',
  expenseTitle: 'வாகனச் செலவு',
  expenseNote: 'குறிப்பு (விருப்பம்)',
  licence: 'ஓட்டுநர் உரிமம்',
  addLicence: 'ஓட்டுநர் உரிமம் சேர்',
  licenceExpires: 'ஓட்டுநர் உரிமம் · {date} அன்று முடிகிறது',
  licenceTitle: 'ஓட்டுநர் உரிமம்',
  holderName: 'உரிமத்தில் உள்ள பெயர்',
  licenceNumber: 'உரிம எண்',
  licenceClass: 'வகுப்பு',
  licenceExpiry: 'முடியும் நாள்',
  markSold: 'விற்றதாகக் குறி',
  markActive: 'பயன்பாட்டில் உள்ளதாகக் குறி',
  markSoldTitle: 'இந்த வாகனம் விற்கப்பட்டதா?',
  markSoldBody:
    'இது வாகனங்கள் பக்கத்தின் கீழ் உள்ள விற்கப்பட்டவை பட்டியலுக்குச் செல்லும். அங்கிருந்து மீண்டும் செயலில் வைக்கலாம்.',
  soldCount: 'விற்கப்பட்டவை ({n})',
  sold: 'விற்றது',
  moveTo: 'இதற்கு மாற்று…',
  personal: 'தனிப்பட்டது',
  moveConfirm: '{name}க்கு மாற்றவா?',
  moveBody:
    'வாகனம், அதன் புதுப்பிப்புகள், விவரங்கள் மாறும். ஆவணங்கள் இந்த போனிலேயே இருக்கும். பழைய செலவுகள் {where} இல் இருக்கும்.',
  moveFailed: 'மாற்ற முடியவில்லை. இணைய இணைப்பு வந்ததும் முடிந்துவிடும்.',
  earlierExpenses: 'பழைய செலவுகள் {where} இல் இருக்கும்.',
  noSpaces: 'நீங்கள் இன்னும் தம்பதி அல்லது வீட்டு இடத்தில் இல்லை.',
  deleteBody:
    'இந்த வாகனத்தை நீக்கவா? இந்த போனில் உள்ள அதன் ஆவணங்கள் அழிக்கப்படும். பழைய செலவுகள் உங்கள் பரிவர்த்தனைகளில் இருக்கும்.',
  deleteLicenceBody: 'இந்த உரிமத்தை நீக்கவா? இந்த ஃபோனில் உள்ள அதன் ஆவணங்கள் நீக்கப்படும்.',
  reminderTitle: 'வாகனங்கள்',
  reminderBody: '{name}: {kind} {n} நாட்களில்',
  rowTitle: '{name} {kind}',
  e2eeNote: 'இந்த இடத்தின் உறுப்பினர்கள் மட்டுமே இதைப் படிக்க முடியும்.',
  accountsCardSub: 'எரிபொருள், சர்வீஸ், காப்பீடு, ஆவணங்கள்',
  rowSub: '{n} வாகனங்கள் · இந்த மாதம் {amount}',
};

export const vehiclesHi: VehicleStrings = {
  vehicles: 'वाहन और लाइसेंस',
  addVehicle: 'वाहन जोड़ें',
  addShort: 'जोड़ें',
  trackTitle: 'हर वाहन एक ही जगह',
  trackSub: 'ईंधन, सर्विस, बीमा, लाइसेंस और कागज़ात, और कुछ भी खत्म होने से पहले याद दिलाना।',
  thisMonth: 'इस महीने',
  spent: 'खर्च',
  vehiclesCount: { one: '{n} वाहन', other: '{n} वाहन' },
  freeLimit: 'फ़्री प्लान: 2 वाहन। और जोड़ने के लिए अपग्रेड करें।',
  types: {
    car: 'कार',
    bike: 'बाइक',
    scooter: 'स्कूटर',
    three_wheeler: 'ऑटो / तीन पहिया',
    truck: 'ट्रक / वैन',
    other: 'अन्य',
  },
  fuels: {
    petrol: 'पेट्रोल',
    diesel: 'डीज़ल',
    cng: 'CNG / LPG',
    electric: 'इलेक्ट्रिक',
    hybrid: 'हाइब्रिड',
    other: 'अन्य',
  },
  renewalKinds: {
    insurance: 'बीमा',
    emission_test: 'प्रदूषण जाँच',
    service: 'सर्विस',
    road_tax: 'रोड टैक्स',
    registration: 'रजिस्ट्रेशन',
    inspection: 'फ़िटनेस जाँच',
    permit: 'परमिट',
    other: 'अन्य',
  },
  expenseKinds: {
    fuel: 'ईंधन',
    service: 'सर्विस',
    insurance: 'बीमा',
    tax: 'टैक्स',
    toll_parking: 'टोल / पार्किंग',
    repair: 'मरम्मत',
    other: 'अन्य',
  },
  typeLabel: 'प्रकार',
  nameLabel: 'नाम',
  namePlaceholder: 'जैसे फ़ैमिली कार',
  registrationLabel: 'रजिस्ट्रेशन नंबर',
  makeModelLabel: 'कंपनी और मॉडल',
  yearLabel: 'साल',
  fuelLabel: 'ईंधन',
  insuranceExpiry: 'बीमा कब खत्म होगा (वैकल्पिक)',
  emissionExpiry: 'प्रदूषण जाँच की तारीख़ (वैकल्पिक)',
  insuranceAmount: 'बीमा राशि (वैकल्पिक)',
  nextService: 'अगली सर्विस की तारीख़ (वैकल्पिक)',
  renewalAmount: 'चुकाई गई राशि (वैकल्पिक)',
  photosTitle: 'फ़ोटो और दस्तावेज़ (वैकल्पिक)',
  photosHint: 'सिर्फ़ इसी फ़ोन पर रहते हैं। कभी अपलोड नहीं होते।',
  removePhoto: 'फ़ोटो {n} हटाएँ',
  photoName: 'फ़ोटो',
  photosNotSaved: 'सेव हो गया। कुछ फ़ोटो इस फ़ोन पर नहीं रखी जा सकीं।',
  notSet: 'तय नहीं',
  saveVehicle: 'वाहन सहेजें',
  addExpense: 'खर्च जोड़ें',
  documents: 'दस्तावेज़',
  dueIn: '{kind}: {n} दिन में',
  dueToday: '{kind}: आज',
  overdueBy: '{kind}: {n} दिन की देरी',
  dueSoonTitle: 'जल्द ही',
  detailsTitle: 'विवरण',
  odometer: 'ओडोमीटर ({unit})',
  notes: 'नोट्स',
  customDetails: 'अन्य विवरण',
  addDetail: 'विवरण जोड़ें',
  detailName: 'नाम',
  detailValue: 'मान',
  renewalsTitle: 'नवीनीकरण',
  addRenewal: 'नवीनीकरण जोड़ें',
  renewalLabel: 'नाम (वैकल्पिक)',
  dueDate: 'आख़िरी तारीख़',
  remindDays: 'कितने दिन पहले याद दिलाएँ',
  remindDaysValue: '{n} दिन',
  policyNumber: 'पॉलिसी या रेफ़रेंस नंबर',
  provider: 'कंपनी',
  docRc: 'रजिस्ट्रेशन',
  docInsurance: 'बीमा',
  docEmission: 'प्रदूषण जाँच',
  docLicence: 'ड्राइविंग लाइसेंस',
  recentExpenses: 'हाल के खर्च',
  noExpenses: 'अभी कोई खर्च नहीं',
  last12: 'पिछले 12 महीने',
  expenseTitle: 'वाहन का खर्च',
  expenseNote: 'नोट (वैकल्पिक)',
  licence: 'ड्राइविंग लाइसेंस',
  addLicence: 'ड्राइविंग लाइसेंस जोड़ें',
  licenceExpires: 'ड्राइविंग लाइसेंस · {date} को खत्म',
  licenceTitle: 'ड्राइविंग लाइसेंस',
  holderName: 'लाइसेंस पर नाम',
  licenceNumber: 'लाइसेंस नंबर',
  licenceClass: 'श्रेणी',
  licenceExpiry: 'खत्म होने की तारीख़',
  markSold: 'बिक गया चिह्नित करें',
  markActive: 'चालू चिह्नित करें',
  markSoldTitle: 'इस वाहन को बिका हुआ मानें?',
  markSoldBody: 'यह वाहन पेज के नीचे "बिके हुए" में चला जाएगा। वहाँ से इसे फिर चालू कर सकते हैं।',
  soldCount: 'बिके हुए ({n})',
  sold: 'बिक गया',
  moveTo: 'यहाँ भेजें…',
  personal: 'निजी',
  moveConfirm: '{name} में भेजें?',
  moveBody: 'वाहन, उसके नवीनीकरण और विवरण चले जाएँगे। दस्तावेज़ इसी फ़ोन पर रहेंगे। पुराने खर्च {where} में रहेंगे।',
  moveFailed: 'भेजा नहीं जा सका। ऑनलाइन आते ही पूरा हो जाएगा।',
  earlierExpenses: 'पुराने खर्च {where} में रहेंगे।',
  noSpaces: 'आप अभी किसी कपल या घर की जगह में नहीं हैं।',
  deleteBody: 'यह वाहन हटाएँ? इस फ़ोन पर इसके दस्तावेज़ मिट जाएँगे। पुराने खर्च आपके लेन-देन में रहेंगे।',
  deleteLicenceBody: 'यह लाइसेंस हटाएँ? इस फ़ोन पर इसके दस्तावेज़ मिट जाएँगे।',
  reminderTitle: 'वाहन',
  reminderBody: '{name}: {kind} {n} दिन में',
  rowTitle: '{name} {kind}',
  e2eeNote: 'इसे सिर्फ़ इस जगह के सदस्य पढ़ सकते हैं।',
  accountsCardSub: 'ईंधन, सर्विस, बीमा और कागज़ात',
  rowSub: '{n} वाहन · इस महीने {amount}',
};

export const vehiclesAr: VehicleStrings = {
  vehicles: 'المركبات والرخصة',
  addVehicle: 'إضافة مركبة',
  addShort: 'إضافة',
  trackTitle: 'كل مركباتك في مكان واحد',
  trackSub: 'الوقود والصيانة والتأمين والرخصة والأوراق، مع تذكير قبل انتهاء أي منها.',
  thisMonth: 'هذا الشهر',
  spent: 'المصروف',
  vehiclesCount: { one: '{n} مركبة', other: '{n} مركبات' },
  freeLimit: 'الخطة المجانية: مركبتان. قم بالترقية لإضافة المزيد.',
  types: {
    car: 'سيارة',
    bike: 'دراجة نارية',
    scooter: 'سكوتر',
    three_wheeler: 'مركبة ثلاثية العجلات',
    truck: 'شاحنة / فان',
    other: 'أخرى',
  },
  fuels: {
    petrol: 'بنزين',
    diesel: 'ديزل',
    cng: 'غاز CNG / LPG',
    electric: 'كهربائي',
    hybrid: 'هجين',
    other: 'أخرى',
  },
  renewalKinds: {
    insurance: 'التأمين',
    emission_test: 'فحص العوادم',
    service: 'الصيانة',
    road_tax: 'رسوم الطريق',
    registration: 'التسجيل',
    inspection: 'الفحص الفني',
    permit: 'التصريح',
    other: 'أخرى',
  },
  expenseKinds: {
    fuel: 'وقود',
    service: 'صيانة',
    insurance: 'تأمين',
    tax: 'ضريبة',
    toll_parking: 'رسوم طريق / مواقف',
    repair: 'إصلاح',
    other: 'أخرى',
  },
  typeLabel: 'النوع',
  nameLabel: 'الاسم',
  namePlaceholder: 'مثل: سيارة العائلة',
  registrationLabel: 'رقم اللوحة',
  makeModelLabel: 'الصنع والطراز',
  yearLabel: 'السنة',
  fuelLabel: 'الوقود',
  insuranceExpiry: 'انتهاء التأمين (اختياري)',
  emissionExpiry: 'موعد فحص العوادم (اختياري)',
  insuranceAmount: 'مبلغ التأمين (اختياري)',
  nextService: 'موعد الصيانة القادمة (اختياري)',
  renewalAmount: 'المبلغ المدفوع (اختياري)',
  photosTitle: 'الصور والمستندات (اختياري)',
  photosHint: 'تبقى على هذا الهاتف فقط ولا تُرفع أبدًا.',
  removePhoto: 'إزالة الصورة {n}',
  photoName: 'صورة',
  photosNotSaved: 'تم الحفظ. تعذّر الاحتفاظ ببعض الصور على هذا الهاتف.',
  notSet: 'غير محدد',
  saveVehicle: 'حفظ المركبة',
  addExpense: 'إضافة مصروف',
  documents: 'المستندات',
  dueIn: '{kind} خلال {n} يوم',
  dueToday: '{kind} اليوم',
  overdueBy: '{kind} متأخر {n} يوم',
  dueSoonTitle: 'قريبًا',
  detailsTitle: 'التفاصيل',
  odometer: 'عدّاد المسافة ({unit})',
  notes: 'ملاحظات',
  customDetails: 'تفاصيل أخرى',
  addDetail: 'إضافة تفصيل',
  detailName: 'الاسم',
  detailValue: 'القيمة',
  renewalsTitle: 'التجديدات',
  addRenewal: 'إضافة تجديد',
  renewalLabel: 'الاسم (اختياري)',
  dueDate: 'تاريخ الاستحقاق',
  remindDays: 'ذكّرني قبل',
  remindDaysValue: '{n} يوم',
  policyNumber: 'رقم الوثيقة أو المرجع',
  provider: 'الجهة المزوّدة',
  docRc: 'التسجيل',
  docInsurance: 'التأمين',
  docEmission: 'فحص العوادم',
  docLicence: 'رخصة القيادة',
  recentExpenses: 'أحدث المصروفات',
  noExpenses: 'لا توجد مصروفات بعد',
  last12: 'آخر 12 شهرًا',
  expenseTitle: 'مصروف المركبة',
  expenseNote: 'ملاحظة (اختياري)',
  licence: 'رخصة القيادة',
  addLicence: 'إضافة رخصة القيادة',
  licenceExpires: 'رخصة القيادة · تنتهي في {date}',
  licenceTitle: 'رخصة القيادة',
  holderName: 'الاسم على الرخصة',
  licenceNumber: 'رقم الرخصة',
  licenceClass: 'الفئة',
  licenceExpiry: 'تاريخ الانتهاء',
  markSold: 'تحديد كمباعة',
  markActive: 'تحديد كنشطة',
  markSoldTitle: 'تحديد هذه المركبة كمباعة؟',
  markSoldBody: 'ستنتقل إلى قائمة المباعة أسفل صفحة المركبات. يمكنك إعادتها إلى النشطة من هناك.',
  soldCount: 'المباعة ({n})',
  sold: 'مباعة',
  moveTo: 'نقل إلى…',
  personal: 'شخصي',
  moveConfirm: 'النقل إلى {name}؟',
  moveBody:
    'ستُنقل المركبة وتجديداتها وتفاصيلها. تبقى المستندات على هذا الهاتف. وتبقى المصروفات السابقة في {where}.',
  moveFailed: 'تعذّر النقل. سيكتمل عند عودة الاتصال.',
  earlierExpenses: 'تبقى المصروفات السابقة في {where}.',
  noSpaces: 'لست في مساحة أزواج أو منزل بعد.',
  deleteBody: 'حذف هذه المركبة؟ ستُزال مستنداتها من هذا الهاتف. تبقى المصروفات السابقة في معاملاتك.',
  deleteLicenceBody: 'حذف هذه الرخصة؟ ستُزال مستنداتها من هذا الهاتف.',
  reminderTitle: 'المركبات',
  reminderBody: '{name}: {kind} خلال {n} يوم',
  rowTitle: '{name} {kind}',
  e2eeNote: 'لا يستطيع قراءة هذا إلا أعضاء هذه المساحة.',
  accountsCardSub: 'الوقود والصيانة والتأمين والأوراق',
  rowSub: '{n} مركبة · {amount} هذا الشهر',
};
