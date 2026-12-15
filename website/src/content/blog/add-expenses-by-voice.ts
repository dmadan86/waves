import type { Post } from './types';

export const post: Post = {
  slug: 'add-expenses-by-voice',
  title: 'Add expenses by voice: say it once, split it right',
  description:
    'How to add and split an expense by speaking to Waves: example phrases, supported languages, what happens to your recording, and why you always review before saving.',
  date: '2026-12-04',
  updated: '2026-12-12',
  author: 'The Waves team',
  tags: ['voice', 'how-to', 'features'],
  body: [
    'The slowest part of tracking shared money is not the maths. It is the form. Open the app, tap add, type the amount, choose a category, pick who paid, tick who is in the split. Do that after every meal on a trip and you quickly stop doing it.',
    'Voice shortcuts the form. You say what happened, the way you would tell a friend, and Waves fills it in. This guide covers what you can say, which languages work, and what to check before you save.',
    { h: 'How it works' },
    'Tap the microphone and speak. Waves turns your speech into text, works out the amount, who paid and who shares it, and shows you an expense card. You read the card, change anything that looks wrong, and tap save. The important part is that nothing is saved until you confirm it. Voice proposes, you decide.',
    { h: 'Phrases that work' },
    'You do not need to learn a command syntax. Speak naturally and include the facts: how much, what for, who paid, who shares. Here are examples.',
    {
      list: [
        '"Paid 240 for dinner, split with Jordan and Sam." Three people share $240, so $80 each, and you are the payer.',
        '"Sam paid 60 dollars for gas." Sam is the payer, and the split follows what you say or the group default.',
        '"Hotel 380 pounds, split between the Patels and us." In a group with families set up, this splits between the two families.',
        '"Taxi 35 dirhams, just me and Sara." Only two people share it.',
        '"Groceries 420, I paid, Casey owes 150." An exact amount for Casey, and the rest is yours.',
        '"Rent 1,800 every month." A repeating expense, added on its date each month.',
      ],
    },
    'Short is fine. "Chai 120" works for a quick entry. You can add detail when it matters and leave it out when it does not.',
    { h: 'Languages' },
    'Voice works in English, Hindi, Tamil and Arabic, and also in Hinglish, where you mix Hindi and English in one sentence, which is how many of us actually talk. For example:',
    {
      list: [
        'Hinglish: "Kal ke dinner ke 2,400 maine diye, Asha aur Ravi ke saath split karo."',
        'Tamil: "ஆட்டோவுக்கு 150 ரூபாய் நான் கொடுத்தேன்."',
        'Arabic: "دفعت ٨٥ درهماً للغداء مع سارة."',
      ],
    },
    'If speaking is not polite or practical where you are, there is a "Type instead" option on the same screen, with the same understanding and a keyboard.',
    { h: 'Always review before saving' },
    'Speech recognition is good but not perfect, especially with names, noisy rooms, and numbers like "fifteen" and "fifty". That is why Waves shows you a card and waits for you.',
    'When the card appears, check four things.',
    {
      list: [
        'The amount. Fifteen versus fifty is the classic mistake.',
        'The payer. Did it pick you or the person you named?',
        'The people. Is everyone who shared the cost included, and nobody extra?',
        'The split. Equal, exact amounts, or shares, as you said.',
      ],
    },
    'Fixing a wrong card takes a tap or two. That is much cheaper than finding a wrong expense a week later.',
    { h: 'What happens to your voice' },
    'With advanced voice on, your recording is streamed to a speech-to-text service to become text, and it is not stored. The text, along with your group names and balances so it can understand who "Asha" is, goes to a language model that is told to route it only to providers that do not store it or train on it. You can read the full details in the privacy policy. If you would rather not use voice at all, you can still add everything by typing or scanning a receipt.',
    { h: 'What it costs' },
    'Free accounts get 10 AI voice commands a month, and after that you can use credits. Pro gets 100 a month. Typing an expense never counts against that, and the rest of the ledger is free and unlimited.',
    { h: 'Tips for better results' },
    {
      list: [
        'Say the amount and what it was for early in the sentence.',
        'Use names as they appear in the group. A first name is enough.',
        'Say "split by family" or "split equally" when it matters, and leave it out when the default is right.',
        'If you are somewhere noisy, hold the phone closer, or type instead.',
        'Record as it happens. Saying "dinner 2,400" at the table takes four seconds. Reconstructing it at the end of the trip takes ten minutes and a lot of guessing.',
      ],
    },
    'Voice will not change what a fair split is, but it does take away the reason people give up on tracking. If saying it is faster than the excuse, the record gets kept, and that is most of the battle.',
  ],
};
