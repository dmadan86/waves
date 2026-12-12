/**
 * Copy for Family reminders. English first (the feature is behind the `family_reminders` flag);
 * Tamil, Hindi and Arabic reuse it until the translation pass.
 */

export interface ReminderStrings {
  title: string;
  rowSub: string;
  rowSubCount: string;
  add: string;
  newTitle: string;
  titleLabel: string;
  titlePlaceholder: string;
  categoryLabel: string;
  categories: {
    medicine: string;
    school: string;
    exam: string;
    trip: string;
    bill: string;
    other: string;
  };
  whenLabel: string;
  dateLabel: string;
  timeLabel: string;
  repeatLabel: string;
  repeats: { none: string; daily: string; weekly: string; monthly: string };
  weekdaysLabel: string;
  /** Sunday first, 0..6. */
  weekdays: [string, string, string, string, string, string, string];
  noteLabel: string;
  notePlaceholder: string;
  assignLabel: string;
  assignHint: string;
  me: string;
  save: string;
  needTitle: string;
  needAssignee: string;
  today: string;
  upcoming: string;
  done: string;
  emptyToday: string;
  emptyUpcoming: string;
  emptyDone: string;
  accept: string;
  decline: string;
  markDone: string;
  status: { pending: string; accepted: string; declined: string; done: string; missed: string };
  /** {name} {status} */
  memberStatus: string;
  offHint: string;
  labs: { title: string; row: string; hint: string; toggle: string };
  local: string;
  notifTitle: string;
  syncNote: string;
}

type Patch = Partial<Omit<ReminderStrings, 'labs'>> & { labs?: Partial<ReminderStrings['labs']> };

const withEn = (patch: Patch): ReminderStrings => ({
  ...remindersEn,
  ...patch,
  labs: { ...remindersEn.labs, ...(patch.labs ?? {}) },
});

export const remindersEn: ReminderStrings = {
  title: 'Reminders',
  rowSub: 'Medicine, school, trips and more',
  rowSubCount: '{count} coming up',
  add: 'Add',
  newTitle: 'New reminder',
  titleLabel: 'What to remember',
  titlePlaceholder: 'Give grandma her tablet',
  categoryLabel: 'Type',
  categories: {
    medicine: 'Medicine',
    school: 'School',
    exam: 'Exam',
    trip: 'Trip',
    bill: 'Bill',
    other: 'Other',
  },
  whenLabel: 'When',
  dateLabel: 'Date',
  timeLabel: 'Time',
  repeatLabel: 'Repeat',
  repeats: { none: 'Once', daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' },
  weekdaysLabel: 'On these days',
  weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  noteLabel: 'Note (optional)',
  notePlaceholder: 'After food, with water',
  assignLabel: 'Who should remember?',
  assignHint: 'Pick anyone, including you',
  me: 'You',
  save: 'Save reminder',
  needTitle: 'Add what to remember',
  needAssignee: 'Pick at least one person',
  today: 'Today',
  upcoming: 'Upcoming',
  done: 'Done',
  emptyToday: 'Nothing due today',
  emptyUpcoming: 'Nothing coming up',
  emptyDone: 'Nothing done yet',
  accept: 'Accept',
  decline: 'Decline',
  markDone: 'Mark done',
  status: {
    pending: 'Pending',
    accepted: 'Accepted',
    declined: 'Declined',
    done: 'Done',
    missed: 'Missed',
  },
  memberStatus: '{name}: {status}',
  offHint: 'Family reminders are not on yet.',
  labs: {
    title: 'Reminders preview',
    row: 'Reminders preview',
    hint: 'Family reminders on this phone',
    toggle: 'Show Family reminders',
  },
  local: 'Only on this phone, and only for testing.',
  notifTitle: 'Reminder',
  syncNote: 'Reminders reach everyone when their phone next syncs.',
};

export const remindersTa: ReminderStrings = withEn({
  rowSub: 'மருந்து, பள்ளி, பயணம் மற்றும் பல',
  titlePlaceholder: 'பாட்டிக்கு மாத்திரை கொடுக்க வேண்டும்',
  notePlaceholder: 'சாப்பிட்ட பிறகு, தண்ணீருடன்',
  needAssignee: 'குறைந்தது ஒருவரைத் தேர்ந்தெடுக்கவும்',
  needTitle: 'எதை நினைவில் வைக்க வேண்டும் என்று சேர்க்கவும்',
  assignHint: 'நீங்கள் உட்பட யாரையும் தேர்ந்தெடுக்கலாம்',
  offHint: 'குடும்ப நினைவூட்டல்கள் இன்னும் இயக்கப்படவில்லை',
  local: 'இந்த தொலைபேசியில் மட்டும், சோதனைக்காக மட்டும்',
  syncNote: 'ஒவ்வொருவரின் தொலைபேசி அடுத்து ஒத்திசையும்போது நினைவூட்டல்கள் அவர்களை அடையும்',
  labs: { hint: 'இந்த தொலைபேசியில் குடும்ப நினைவூட்டல்கள்' },
});

export const remindersHi: ReminderStrings = withEn({
  rowSub: 'दवा, स्कूल, यात्रा और बहुत कुछ',
  titlePlaceholder: 'दादी को उनकी गोली देनी है',
  notePlaceholder: 'खाने के बाद, पानी के साथ',
  needAssignee: 'कम से कम एक व्यक्ति चुनें',
  needTitle: 'क्या याद रखना है, यह जोड़ें',
  assignHint: 'आप सहित किसी को भी चुन सकते हैं',
  offHint: 'परिवार के रिमाइंडर अभी चालू नहीं हैं',
  local: 'सिर्फ़ इसी फ़ोन पर, और सिर्फ़ जाँच के लिए',
  syncNote: 'हर किसी का फ़ोन अगली बार सिंक होने पर रिमाइंडर उन तक पहुँचते हैं',
  labs: { hint: 'इस फ़ोन पर परिवार के रिमाइंडर' },
});

export const remindersAr: ReminderStrings = withEn({
  rowSub: 'الدواء والمدرسة والرحلات وغيرها',
  titlePlaceholder: 'إعطاء الجدة دواءها',
  notePlaceholder: 'بعد الأكل مع الماء',
  needAssignee: 'اختر شخصا واحدا على الأقل',
  needTitle: 'أضف ما يجب تذكره',
  assignHint: 'اختر أي شخص بما في ذلك أنت',
  offHint: 'تذكيرات العائلة غير مفعلة بعد',
  local: 'على هذا الهاتف فقط وللتجربة فقط',
  syncNote: 'تصل التذكيرات إلى الجميع عند مزامنة هاتف كل منهم',
  labs: { hint: 'تذكيرات العائلة على هذا الهاتف' },
});
