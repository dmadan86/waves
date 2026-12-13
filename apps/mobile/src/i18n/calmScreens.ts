/**
 * The calm assistant-style screens behind the `calm_screens` tester flag: Today, Ask Waves
 * and Group expenses. Words the old screens already have (Mark paid, Settle up, Add expense)
 * are reused from their own tables, not repeated here.
 */

import type { PluralForms } from './index';

export interface CalmScreensStrings {
  /** The Settings row for testers, and its hint. */
  settingsRow: string;
  settingsHint: string;
  /** {name}: first name. */
  greetMorning: string;
  greetAfternoon: string;
  greetEvening: string;
  greetMorningPlain: string;
  greetAfternoonPlain: string;
  greetEveningPlain: string;
  leftToday: string;
  statusOnTrack: string;
  statusHeading: string;
  statusOver: string;
  /** {n}: days left in this month. */
  daysLeft: PluralForms;
  needsYou: string;
  /** {name}, {amount}. */
  owesYou: string;
  /** Under the "owes you" line: opens the group where Remind lives. */
  owesOpen: string;
  voiceTitle: string;
  voiceExample: string;
  scanLabel: string;
  askFab: string;
  askLead: string;
  askBold: string;
  askSubtitle: string;
  askSubtitleSpace: string;
  askHello: string;
  /** {space}: Personal or the group's name. */
  askPlaceholder: string;
  openChat: string;
  closeSheet: string;
  chatSubtitle: string;
  yourBalance: string;
  /** {amount}. */
  spentLine: string;
}

export const calmScreensEn: CalmScreensStrings = {
  settingsRow: 'Try the new screens',
  settingsHint: 'Calm Today, Ask Waves and Group expenses. Switch back any time.',
  greetMorning: 'Morning, {name}.',
  greetAfternoon: 'Afternoon, {name}.',
  greetEvening: 'Evening, {name}.',
  greetMorningPlain: 'Good morning.',
  greetAfternoonPlain: 'Good afternoon.',
  greetEveningPlain: 'Good evening.',
  leftToday: 'left to spend today',
  statusOnTrack: 'On track',
  statusHeading: 'Heading over',
  statusOver: 'Over this month',
  daysLeft: { one: '{n} day left this month', other: '{n} days left this month' },
  needsYou: 'Needs you',
  owesYou: '{name} owes you {amount}',
  owesOpen: 'Open',
  voiceTitle: 'Say it, scan it or type it',
  voiceExample: '“Paid 35 for lunch with Ravi”',
  scanLabel: 'Scan a bill',
  askFab: 'Ask Waves',
  askLead: 'Ask',
  askBold: 'anything.',
  askSubtitle: 'It knows your spending, bills, groups and loans. Personal only.',
  askSubtitleSpace: 'It knows this space only.',
  askHello: 'What do you want to know?',
  askPlaceholder: 'Ask about {space}…',
  openChat: 'Open full chat',
  closeSheet: 'Close',
  chatSubtitle: 'Answers from your phone and your space only',
  yourBalance: 'Your balance',
  spentLine: '{amount} spent',
};

export const calmScreensTa: CalmScreensStrings = {
  ...calmScreensEn,
  settingsRow: 'புதிய திரைகளை முயற்சிக்கவும்',
  settingsHint: 'அமைதியான இன்று, Ask Waves, குழு செலவுகள். எப்போது வேண்டுமானாலும் திரும்பலாம்.',
  greetMorning: 'காலை வணக்கம், {name}.',
  greetAfternoon: 'மதிய வணக்கம், {name}.',
  greetEvening: 'மாலை வணக்கம், {name}.',
  greetMorningPlain: 'காலை வணக்கம்.',
  greetAfternoonPlain: 'மதிய வணக்கம்.',
  greetEveningPlain: 'மாலை வணக்கம்.',
  leftToday: 'இன்று செலவழிக்க மீதம்',
  statusOnTrack: 'சரியான பாதையில்',
  statusHeading: 'மீறும் நிலையில்',
  statusOver: 'இந்த மாதம் மீறியது',
  daysLeft: { one: 'இந்த மாதம் {n} நாள் மீதம்', other: 'இந்த மாதம் {n} நாட்கள் மீதம்' },
  needsYou: 'உங்கள் கவனம் தேவை',
  owesYou: '{name} உங்களுக்கு {amount} தர வேண்டும்',
  owesOpen: 'திற',
  voiceTitle: 'சொல்லுங்கள், ஸ்கேன் செய்யுங்கள் அல்லது தட்டச்சு செய்யுங்கள்',
  voiceExample: '“ரவியுடன் மதிய உணவுக்கு 35 கொடுத்தேன்”',
  scanLabel: 'பில்லை ஸ்கேன் செய்',
  askLead: 'எதையும்',
  askBold: 'கேளுங்கள்.',
  askSubtitle: 'உங்கள் செலவுகள், பில்கள், குழுக்கள், கடன்கள் தெரியும். தனிப்பட்டது மட்டும்.',
  askSubtitleSpace: 'இந்த இடத்தைப் பற்றி மட்டும் தெரியும்.',
  askHello: 'என்ன தெரிந்துகொள்ள வேண்டும்?',
  askPlaceholder: '{space} பற்றி கேளுங்கள்…',
  openChat: 'முழு உரையாடலைத் திற',
  closeSheet: 'மூடு',
  chatSubtitle: 'உங்கள் ஃபோன் மற்றும் உங்கள் இடத்தின் பதில்கள் மட்டும்',
  yourBalance: 'உங்கள் இருப்பு',
  spentLine: '{amount} செலவு',
};

export const calmScreensHi: CalmScreensStrings = {
  ...calmScreensEn,
  settingsRow: 'नई स्क्रीन आज़माएँ',
  settingsHint: 'शांत आज, Ask Waves और ग्रुप खर्च। कभी भी पुरानी स्क्रीन पर लौटें।',
  greetMorning: 'सुप्रभात, {name}।',
  greetAfternoon: 'नमस्कार, {name}।',
  greetEvening: 'शुभ संध्या, {name}।',
  greetMorningPlain: 'सुप्रभात।',
  greetAfternoonPlain: 'नमस्कार।',
  greetEveningPlain: 'शुभ संध्या।',
  leftToday: 'आज खर्च करने को बचा',
  statusOnTrack: 'सही राह पर',
  statusHeading: 'सीमा पार होने वाली है',
  statusOver: 'इस महीने सीमा पार',
  daysLeft: { one: 'इस महीने {n} दिन बाकी', other: 'इस महीने {n} दिन बाकी' },
  needsYou: 'आपकी ज़रूरत है',
  owesYou: '{name} पर आपके {amount} बाकी हैं',
  owesOpen: 'खोलें',
  voiceTitle: 'बोलें, स्कैन करें या लिखें',
  voiceExample: '“रवि के साथ लंच के 35 दिए”',
  scanLabel: 'बिल स्कैन करें',
  askLead: 'कुछ भी',
  askBold: 'पूछिए।',
  askSubtitle: 'यह आपके खर्च, बिल, ग्रुप और उधार जानता है। सिर्फ़ पर्सनल।',
  askSubtitleSpace: 'यह सिर्फ़ इसी स्पेस को जानता है।',
  askHello: 'आप क्या जानना चाहते हैं?',
  askPlaceholder: '{space} के बारे में पूछें…',
  openChat: 'पूरी चैट खोलें',
  closeSheet: 'बंद करें',
  chatSubtitle: 'जवाब सिर्फ़ आपके फ़ोन और आपके स्पेस से',
  yourBalance: 'आपका बैलेंस',
  spentLine: '{amount} खर्च',
};

export const calmScreensAr: CalmScreensStrings = {
  ...calmScreensEn,
  settingsRow: 'جرّب الشاشات الجديدة',
  settingsHint: 'اليوم الهادئ وAsk Waves ومصاريف المجموعة. ارجع متى شئت.',
  greetMorning: 'صباح الخير يا {name}.',
  greetAfternoon: 'مساء الخير يا {name}.',
  greetEvening: 'مساء الخير يا {name}.',
  greetMorningPlain: 'صباح الخير.',
  greetAfternoonPlain: 'مساء الخير.',
  greetEveningPlain: 'مساء الخير.',
  leftToday: 'المتبقي للصرف اليوم',
  statusOnTrack: 'على المسار',
  statusHeading: 'يقترب من التجاوز',
  statusOver: 'تجاوزت هذا الشهر',
  daysLeft: {
    one: 'بقي {n} يوم هذا الشهر',
    two: 'بقي يومان هذا الشهر',
    few: 'بقيت {n} أيام هذا الشهر',
    many: 'بقي {n} يوماً هذا الشهر',
    other: 'بقي {n} يوم هذا الشهر',
  },
  needsYou: 'يحتاج انتباهك',
  owesYou: '{name} مدين لك بـ {amount}',
  owesOpen: 'فتح',
  voiceTitle: 'قلها أو امسحها أو اكتبها',
  voiceExample: '“دفعت 35 ثمن غداء مع رافي”',
  scanLabel: 'امسح فاتورة',
  askLead: 'اسأل',
  askBold: 'أي شيء.',
  askSubtitle: 'يعرف مصاريفك وفواتيرك ومجموعاتك وديونك. الشخصي فقط.',
  askSubtitleSpace: 'يعرف هذه المساحة فقط.',
  askHello: 'ماذا تريد أن تعرف؟',
  askPlaceholder: 'اسأل عن {space}…',
  openChat: 'افتح المحادثة الكاملة',
  closeSheet: 'إغلاق',
  chatSubtitle: 'إجابات من هاتفك ومساحتك فقط',
  yourBalance: 'رصيدك',
  spentLine: 'أُنفق {amount}',
};
