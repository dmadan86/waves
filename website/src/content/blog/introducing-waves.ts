import type { Post } from './types';

export const post: Post = {
  slug: 'introducing-waves',
  title: 'Introducing Waves: shared money without the typing',
  description:
    'Why we built Waves: on family trips one person typed every expense, and split apps treated two families as separate individuals. Now you can speak it, and a family can count as one share.',
  date: '2026-12-04',
  updated: '2026-12-12',
  author: 'The Waves team',
  tags: ['launch', 'story', 'product'],
  body: [
    'Every family trip we have taken had the same character in it: the one person who keeps the spreadsheet. At the end of each day they sat on the edge of the bed, phone in hand, typing in what everyone had paid for. Lunch, 3,200 rupees. Auto fare, 450. The petrol station, the tickets, the ice cream that somebody bought for six kids. They were the unpaid accountant of the holiday, and they hated it.',
    'Here is what that looked like in practice. By day three the typing started to slip. By day five a whole dinner was missing, because the person who paid had gone to bed and the person with the phone could not remember the amount. At the end of the trip the numbers were close but not right, and someone ended up quietly paying a little extra rather than reopening the argument.',
    { h: 'The two problems we kept hitting' },
    'The first problem was the typing itself. Splitting a bill is a ten second job in real life: someone says "I paid 2,400 for dinner, split between the four of us". Turning that into a form with an amount field, a category, a payer picker and a list of tick boxes takes much longer, and it is exactly the kind of chore that gets skipped when you are tired and on holiday. Other split apps also made us hit limits on how many expenses we could add in a day, which is a strange thing to run into on the one day a year when you actually spend a lot.',
    'The second problem was families. When two families travel together, nobody wants to work out who owes what person by person. The Sharmas (two adults, two kids) and the Patels (two adults, one kid) think of themselves as two households. One parent in each pays, one parent in each gets paid back. But the split apps we tried treated every human being as a separate individual, so a seven person trip produced a tangle of small transfers between people who would never have thought to pay each other at all.',
    { h: 'What Waves does about it' },
    'So Waves is built around two ideas.',
    'First, you can speak an expense. Press the microphone, say "paid 240 for dinner, split with Jordan and Sam", and Waves turns it into an expense card with the amount, the payer and the people in the split filled in. You look at the card, fix anything that is wrong, and save. Nothing is saved until you confirm it. Voice works in English, Hindi, Tamil and Arabic, and mixed Hinglish too.',
    'Second, a family can count as one share. Inside a group you can put people who settle together into a family. You can then split a bill by family instead of by person, either the same for each family, or by size, where a child counts as half a share. If the Sharmas have two adults and two kids (three shares) and the Patels have two adults and one kid (two and a half shares), a £1,100 villa comes out at £600 and £500. One person settles for the family, so there is one payment instead of five.',
    'The rest of the app is there to keep the arithmetic honest. Splits can be equal, exact amounts, shares, percentages or itemised. The shares always add up to the total, to the last paisa or penny. Settling up gives you the fewest payments that clear everyone, and then opens your payment app with the amount filled in, such as UPI in India. Waves is not a bank and never holds your money.',
    { h: 'It grew beyond trips' },
    'We started with trips, but people kept asking for the same thing in other parts of life, so the app grew in four directions.',
    {
      list: [
        'Groups for friends, trips and flatmates, with budgets and shared bills.',
        'A private Personal space for your own money: spending by category, monthly budgets, loans you have lent or borrowed, recurring bills. Entries marked "Only me" are never shown to anyone else.',
        'Couple and Family spaces, which look and work like Personal but with a shared pot for joint costs.',
        'A Business space for small teams: expenses, advances, daily allowance (bata) and wages, where each employee sees only their own entries.',
      ],
    },
    'It is the same idea each time: money that is shared between people should be as easy to record as sending a message.',
    { h: 'What is free' },
    'The ledger is free, with no cap on people, expenses, currencies or splits. Free accounts see ads, and never on the settle up screen. Voice is included too: 10 AI voice commands a month on Free, and then you can use credits. Pro costs $1.49 a month or $13.99 a year in the US, and other countries see their local store price. It removes ads and lifts the limits on voice commands (100 a month), receipt scans and devices. New accounts get 15 days of Pro with no card needed, so you can try everything before deciding.',
    'Expenses work offline. You can add one in a taxi tunnel or a hill station with no signal, and it syncs in order when you are back online, without ever counting twice.',
    { h: 'Where you can get it' },
    'Waves is on iPhone, Android and the web, plus Apple Watch and Wear OS apps and home screen widgets for iPhone and Android. The app is open source under AGPL-3.0, so how money, data and sync are handled can be read in the code rather than just taken on trust.',
    { h: 'Why today' },
    'Today, 4 December 2026, is our public launch day. If you have ever been the person with the spreadsheet on a family holiday, this is for you. Try it on your next dinner with friends, or your next trip, and tell us what is still too much work. This blog will be where we share practical guides, starting with how to split a trip fairly when families travel together.',
  ],
};
