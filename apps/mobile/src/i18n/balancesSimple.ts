/**
 * Copy for the simplified Balances tab: your cards first (who you pay, who pays
 * you), then everyone's net, payments between others folded to one line, and
 * the payment history as a link.
 *
 * English first (2026-09-20 phase): Tamil, Hindi and Arabic carry the English
 * for the short words until the catch-up translation pass.
 */

import type { PluralForms } from './index';

export interface BalancesSimpleStrings {
  /** {name}: the person you settle with. */
  youPay: string;
  /** {name}: the person who settles with you. */
  paysYou: string;
  /** Under "You pay …" when it is your only debt in the group. */
  settlesEverything: string;
  /** Under "… pays you" when nothing has happened yet. */
  notPaidYet: string;
  /** {date}: the day they say the money moved. */
  saysPaidOn: string;
  /** {amount}: the amount, already formatted. */
  payAmount: string;
  recordCash: string;
  remind: string;
  markReceived: string;
  confirm: string;
  /** Screen-reader label for Confirm. {name}, {amount}. */
  confirmA11y: string;
  /** Screen-reader label for Not received. {name}, {amount}. */
  notReceivedA11y: string;
  /** The heading over every member's net. */
  everyone: string;
  /** Your own row: you get money back. */
  youGetBack: string;
  /** Your own row: you owe. */
  youOwe: string;
  /** Someone else's row: they get money back. */
  getsBack: string;
  owes: string;
  settled: string;
  /** {n}: how many payments between other members. */
  othersCount: PluralForms;
  show: string;
  hide: string;
  history: string;
  historyNone: string;
  /** {n}: payments recorded in this group. */
  historyCount: PluralForms;
  squareTitle: string;
  squareBody: string;
}

export const balancesSimpleEn: BalancesSimpleStrings = {
  youPay: 'You pay {name}',
  paysYou: '{name} pays you',
  settlesEverything: 'Settles everything you owe in this group',
  notPaidYet: 'Not paid yet',
  saysPaidOn: 'Says paid on {date} · confirm?',
  payAmount: 'Pay {amount}',
  recordCash: 'Record cash',
  remind: 'Remind',
  markReceived: 'Mark received',
  confirm: 'Confirm',
  confirmA11y: 'Confirm {name} paid you {amount}',
  notReceivedA11y: 'Say you did not get {amount} from {name}',
  everyone: 'Everyone',
  youGetBack: 'get back',
  youOwe: 'owe',
  getsBack: 'gets back',
  owes: 'owes',
  settled: 'settled',
  othersCount: {
    one: '{n} payment between others',
    other: '{n} payments between others',
  },
  show: 'Show',
  hide: 'Hide',
  history: 'Payment history',
  historyNone: 'None yet',
  historyCount: { one: '{n} payment', other: '{n} payments' },
  squareTitle: 'Everyone’s square',
  squareBody: 'Nobody owes anybody in this group.',
};

// Owed in the catch-up translation pass: the short words carry the English for
// now. The full sentences are translated already, because a whole English
// sentence in another language's table is what the translation-hygiene test refuses.
export const balancesSimpleTa: BalancesSimpleStrings = {
  ...balancesSimpleEn,
  settlesEverything: 'இந்தக் குழுவில் நீங்கள் தர வேண்டிய அனைத்தையும் தீர்க்கும்',
  notReceivedA11y: '{name} இடமிருந்து {amount} கிடைக்கவில்லை என்று சொல்',
  squareBody: 'இந்தக் குழுவில் யாரும் யாருக்கும் தர வேண்டியதில்லை.',
};
export const balancesSimpleHi: BalancesSimpleStrings = {
  youPay: 'आप {name} को देंगे',
  paysYou: '{name} आपको देंगे',
  settlesEverything: 'इस ग्रुप में आपका पूरा बकाया चुक जाएगा',
  notPaidYet: 'अभी भुगतान नहीं हुआ',
  saysPaidOn: '{date} को चुकाया बताया · पुष्टि करें?',
  payAmount: '{amount} चुकाएँ',
  recordCash: 'नकद दर्ज करें',
  remind: 'याद दिलाएँ',
  markReceived: 'मिल गया चिह्नित करें',
  confirm: 'पुष्टि करें',
  confirmA11y: 'पुष्टि करें कि {name} ने आपको {amount} दिए',
  notReceivedA11y: 'बताएं कि {name} से {amount} नहीं मिला',
  everyone: 'सभी',
  youGetBack: 'वापस मिलेंगे',
  youOwe: 'देने हैं',
  getsBack: 'वापस मिलेंगे',
  owes: 'देने हैं',
  settled: 'हिसाब बराबर',
  othersCount: {
    one: 'दूसरों के बीच {n} भुगतान',
    other: 'दूसरों के बीच {n} भुगतान',
  },
  show: 'दिखाएँ',
  hide: 'छिपाएँ',
  history: 'भुगतान का इतिहास',
  historyNone: 'अभी कोई नहीं',
  historyCount: {
    one: '{n} भुगतान',
    other: '{n} भुगतान',
  },
  squareTitle: 'सबका हिसाब बराबर',
  squareBody: 'इस ग्रुप में किसी का किसी पर कुछ बकाया नहीं है।',
};
export const balancesSimpleAr: BalancesSimpleStrings = {
  ...balancesSimpleEn,
  settlesEverything: 'يسدّد كل ما عليك في هذه المجموعة',
  notReceivedA11y: 'قل إنك لم تستلم {amount} من {name}',
  squareBody: 'لا أحد مدين لأحد في هذه المجموعة.',
};
