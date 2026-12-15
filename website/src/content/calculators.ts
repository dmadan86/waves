import {
  formatMinor,
  restaurantSplitByFood,
  restaurantTotals,
  settle,
  splitEqual,
  splitPercent,
  splitWeighted,
  tripNet,
} from '@/lib/split-math';

/*
 * Copy for the free calculator pages. The worked examples are computed with the
 * same functions the tool uses, so the numbers on the page cannot drift from
 * what the calculator would answer.
 */

export interface Example {
  title: string;
  body: string;
  lines: string[];
}

export interface Calculator {
  slug: string;
  name: string;
  title: string;
  description: string;
  h1: string;
  intro: string;
  examples: Example[];
  faq: { q: string; a: string }[];
}

const usd = (m: number) => `$${formatMinor(m)}`;
const lines = (names: string[], shares: number[]) => names.map((n, i) => `${n}: ${usd(shares[i])}`);
const ABC = ['Ana', 'Ben', 'Cy'];

const common = {
  currency: {
    q: 'Does it work with any currency?',
    a: 'Yes. Type any three-letter currency code, such as USD, EUR, GBP, INR, AED, AUD or JPY. Amounts are handled in whole minor units (cents, paise, fils), and currencies with no minor unit, like the yen, work too.',
  },
  data: {
    q: 'Is my data saved or sent anywhere?',
    a: 'No. The calculator runs in your browser. The names and amounts you type are not sent to a server or stored, and you do not need to sign in.',
  },
  free: {
    q: 'Is it free?',
    a: 'Yes. There is no sign-up and no limit on how many times you use it.',
  },
  leftover: {
    q: 'What if the bill does not divide evenly?',
    a: 'Amounts are worked out in whole cents (or the smallest unit of your currency), so every total adds up exactly. Any leftover cents go one each to people in the order they are listed, so the same input always gives the same answer. In the Waves app the leftover rotates from one expense to the next, so nobody is always the one who pays the extra cent.',
  },
  waves: {
    q: 'Can Waves do this for me?',
    a: 'Yes. Waves is free to start, with unlimited people and expenses on the Free plan. It keeps a running tab for a group, works offline, and opens your payment app with the exact amount when you settle up. Waves is not a bank and never holds your money.',
  },
};

const eq100 = splitEqual(10000, 3);
const sh90 = splitWeighted(9000, [200, 100, 100]);
const pc100 = splitPercent(10000, [5000, 3000, 2000]) ?? [];

const rentEq = splitEqual(240000, 3);
const rentSize = splitWeighted(240000, [12000, 10000, 8000]);
const rentPc = splitPercent(240000, [4000, 3500, 2500]) ?? [];

const tripA = tripNet(3, [{ paidBy: 0, amount: 30000, among: [0, 1, 2] }]);
const tripB = tripNet(3, [
  { paidBy: 0, amount: 30000, among: [0, 1, 2] },
  { paidBy: 1, amount: 12000, among: [0, 1, 2] },
  { paidBy: 2, amount: 6000, among: [0, 1, 2] },
]);
const tripC = tripNet(3, [
  { paidBy: 0, amount: 30000, among: [0, 1, 2] },
  { paidBy: 1, amount: 9000, among: [0, 1] },
]);
const payLines = (net: number[]) =>
  settle(net).map((p) => `${ABC[p.from]} pays ${ABC[p.to]} ${usd(p.amount)}`);

const r1 = restaurantTotals({ subtotal: 10000, taxBp: 800, tipBp: 1800 });
const r2 = restaurantTotals({ subtotal: 10000, taxBp: 800, tipBp: 1800, tipOnTotal: true });
const byFood = restaurantSplitByFood([2000, 3000, 5000], r1.tax + r1.tip);

export const calculators: Calculator[] = [
  {
    slug: 'split-bill-calculator',
    name: 'Split bill calculator',
    title: 'Split bill calculator: equally, by shares or percent | Waves',
    description:
      'Free bill splitter. Split a bill equally, by amounts, by shares or by percent, or item by item, in any currency. No sign-in, and totals add up exactly.',
    h1: 'Split bill calculator',
    intro:
      'Split any bill equally, by amounts, by shares, by percent or item by item. Free, in any currency, with no sign-in.',
    examples: [
      {
        title: 'Equally',
        body: 'Everyone pays the same. When the bill does not divide evenly, the leftover cents go one each to the first people on the list.',
        lines: ['$100.00 between 3 people', ...lines(ABC, eq100)],
      },
      {
        title: 'By shares',
        body: 'Give each person a number of shares. Someone with 2 shares pays twice what someone with 1 pays. Good for couples and families sharing with singles.',
        lines: ['$90.00, Ana 2 shares, Ben 1, Cy 1', ...lines(ABC, sh90)],
      },
      {
        title: 'By percent',
        body: 'Set a percentage for each person. The percentages have to add up to exactly 100%, and the calculator tells you when they do not.',
        lines: ['$100.00, Ana 50%, Ben 30%, Cy 20%', ...lines(ABC, pc100)],
      },
    ],
    faq: [
      {
        q: 'How do I split a bill equally?',
        a: 'Enter the total, add everyone who is sharing, and leave the choice on Equally. Each person gets the total divided by the number of people, with leftover cents handed out one at a time so the amounts add up to the exact bill.',
      },
      {
        q: 'How do I split a bill when people ordered different amounts?',
        a: 'Choose By amounts and type what each person owes, or choose Item by item, add each dish or item with its price and tick who shared it. Shared items are split equally among the people ticked.',
      },
      {
        q: 'What are shares for?',
        a: 'Shares let one person count as more than one. If a couple shares with a friend, give the couple 2 shares and the friend 1, and the couple pays two thirds. A share can have decimals, so half a share is 0.5.',
      },
      {
        q: 'Why does the percent split say my numbers are wrong?',
        a: 'The percentages must add up to exactly 100%. The calculator shows what they add up to now so you can fix the difference.',
      },
      common.leftover,
      common.currency,
      common.data,
      common.waves,
    ],
  },
  {
    slug: 'rent-split-calculator',
    name: 'Rent split calculator',
    title: 'Rent split calculator: equal or by room size | Waves',
    description:
      'Free rent splitter for roommates. Split the rent equally or by room size, in any currency. No sign-in, and totals add up exactly.',
    h1: 'Rent split calculator',
    intro:
      'Split the rent between roommates, equally or by room size. Free, in any currency, with no sign-in.',
    examples: [
      {
        title: 'Equally',
        body: 'The simplest rule, and fine when the rooms are about the same.',
        lines: ['$2,400.00 rent, 3 people', ...lines(ABC, rentEq)],
      },
      {
        title: 'By room size',
        body: 'Bigger rooms pay more. Enter each room size in the same unit and the rent is split in proportion.',
        lines: ['$2,400.00, rooms of 120, 100 and 80 sq ft', ...lines(ABC, rentSize)],
      },
      {
        title: 'By agreed percent',
        body: 'If you have agreed your own split, for example because one room has its own bathroom, use the split bill calculator and choose By percent.',
        lines: ['$2,400.00, Ana 40%, Ben 35%, Cy 25%', ...lines(ABC, rentPc)],
      },
    ],
    faq: [
      {
        q: 'How do I split rent fairly between roommates?',
        a: 'Most households either split it equally or in proportion to room size. Equal is simplest. Room size is fairer when one room is much bigger. Some households also agree a premium for a private bathroom or the best light. This calculator does both of the first two, and the split bill calculator can apply any percentages you agree.',
      },
      {
        q: 'How does splitting rent by room size work?',
        a: 'Each person pays their room size divided by the total size of all the rooms, times the rent. Use any unit, square feet or square metres, as long as it is the same for every room.',
      },
      {
        q: 'Does this include utilities?',
        a: 'Add rent and utilities together to split them with the same rule, or run the calculator once for each bill. For bills that come every month, a running tab saves doing this each time.',
      },
      {
        q: 'What if the rent does not divide evenly?',
        a: 'The leftover cents go one each to the first people on the list, so the amounts always add up to the exact rent.',
      },
      common.currency,
      common.data,
      common.free,
      common.waves,
    ],
  },
  {
    slug: 'trip-expense-calculator',
    name: 'Trip expense calculator',
    title: 'Trip expense calculator: who owes whom | Waves',
    description:
      'Free trip expense splitter. Enter who paid what on a group trip and get a short list of who pays whom. Any currency, no sign-in.',
    h1: 'Trip expense calculator',
    intro:
      'Enter who paid what on a group trip and get a short list of who pays whom. Free, in any currency, with no sign-in.',
    examples: [
      {
        title: 'One person pays for everything',
        body: 'Ana books the $300.00 stay and everyone shares it. The others pay Ana their share.',
        lines: ['$300.00 hotel paid by Ana, shared by 3', ...payLines(tripA)],
      },
      {
        title: 'Everyone pays for something',
        body: 'The balances are netted first, so you do not pay back and forth. Each person ends with one number: what they are owed or what they owe.',
        lines: ['Ana paid $300.00, Ben $120.00, Cy $60.00, all shared by 3', ...payLines(tripB)],
      },
      {
        title: 'Only some people share an expense',
        body: 'Untick the people who were not part of an expense. Here Cy skipped the $90.00 dinner Ben paid for.',
        lines: [
          'Ana paid $300.00 for all 3; Ben paid $90.00 shared by Ana and Ben',
          ...payLines(tripC),
        ],
      },
    ],
    faq: [
      {
        q: 'How do we split expenses on a group trip?',
        a: 'Write down every expense with who paid and who shared it. Add up what each person paid and what they owe, and the difference is their balance. People with a negative balance pay people with a positive one.',
      },
      {
        q: 'Does everyone have to pay back every person?',
        a: 'No. The calculator nets everyone first, then matches who owes most with who is owed most. That gives a short list of who pays whom, instead of everyone paying everyone.',
      },
      {
        q: 'Is this the smallest possible number of payments?',
        a: 'It keeps the list short, and never needs more than one payment fewer than the number of people, but it does not promise the absolute minimum for every group.',
      },
      {
        q: 'What if some expenses are only for some people?',
        a: 'For each expense, tick only the people who shared it. Everyone else is left out of that expense.',
      },
      {
        q: 'What about different currencies on one trip?',
        a: 'This calculator works in one currency at a time. Convert foreign spending to your trip currency first and enter it in that currency. The Waves app lets a group enter expenses in different currencies and set exchange rates.',
      },
      common.leftover,
      common.data,
      common.waves,
    ],
  },
  {
    slug: 'restaurant-bill-calculator',
    name: 'Restaurant bill calculator',
    title: 'Restaurant bill calculator: tax, tip and split | Waves',
    description:
      'Free restaurant bill splitter. Add tax and tip, then split the total equally or by what each person ordered. Any currency, no sign-in.',
    h1: 'Restaurant bill calculator',
    intro:
      'Add tax and tip to the bill, then split the total equally or by what each person ordered. Free, in any currency, with no sign-in.',
    examples: [
      {
        title: 'Tax and tip, split equally',
        body: 'A $100.00 bill with 8% tax and an 18% tip on the pre-tax amount, between 3 people.',
        lines: [
          `Tax ${usd(r1.tax)}, tip ${usd(r1.tip)}, total ${usd(r1.total)}`,
          ...lines(ABC, splitEqual(r1.total, 3)),
        ],
      },
      {
        title: 'Tip on the total',
        body: 'Some people tip on the amount including tax. Switch the tip to Tip on total and the same bill costs a little more.',
        lines: [`Tax ${usd(r2.tax)}, tip ${usd(r2.tip)}, total ${usd(r2.total)}`],
      },
      {
        title: 'By what each person ordered',
        body: 'Each person pays their own food, plus their share of the tax and tip in proportion to it. Here Ana ordered $20.00, Ben $30.00 and Cy $50.00.',
        lines: lines(ABC, byFood),
      },
    ],
    faq: [
      {
        q: 'How do I split a restaurant bill with tax and tip?',
        a: 'Enter the food and drink total before tax, then the tax and the tip. The calculator adds them to get the final total, then divides it between the people you list.',
      },
      {
        q: 'Should the tip be on the pre-tax amount or the total?',
        a: 'Both are common, and customs differ by country and by diner. The calculator lets you choose either, and shows the difference in the tip line.',
      },
      {
        q: 'How do I split when people ordered different amounts?',
        a: 'Choose By what each ordered and type each person’s own food and drink. The tax and tip are shared out in proportion to what each person ordered, and the calculator checks that the amounts add up to the pre-tax bill.',
      },
      {
        q: 'Can I enter the tax as an amount instead of a percent?',
        a: 'Yes. Switch to Tax amount and type the tax printed on the receipt.',
      },
      {
        q: 'How are tax and tip rounded?',
        a: 'Each is rounded to the nearest cent (half a cent rounds up) and the total is the exact sum of the parts, so the numbers on the page always add up.',
      },
      common.leftover,
      common.currency,
      common.data,
    ],
  },
];

export const bySlug = (slug: string) => calculators.find((c) => c.slug === slug)!;
