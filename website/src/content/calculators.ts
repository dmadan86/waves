import { common, type Calculator, type Copy } from '@/content/calc-common';
import { guides } from '@/content/calc-guides';
import { tools } from '@/content/tools';

/*
 * Every free calculator: its name, search listing and questions here (and in tools.ts), its guide and
 * worked examples in calc-guides.ts. website/docs/calculators.md says how to add one.
 */

const homeFaq = [common.currency, common.data, common.free, common.waves];

const copy: Copy[] = [
  {
    slug: 'split-bill-calculator',
    name: 'Split bill calculator',
    title: 'Free split bill calculator online: equal or by share | Waves',
    description:
      'Free bill splitter. Split a bill equally, by amounts, by shares or by percent, or item by item, in any currency. No sign-in, and totals add up exactly.',
    h1: 'Split bill calculator',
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
    title: 'Split trip expenses online free: who owes whom | Waves',
    description:
      'Free trip expense splitter. Enter who paid what on a group trip and get a short list of who pays whom. Any currency, no sign-in.',
    h1: 'Trip expense calculator',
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
    title: 'Free restaurant bill calculator: tax, tip, split | Waves',
    description:
      'Free restaurant bill splitter. Add tax and tip, then split the total equally or by what each person ordered. Any currency, no sign-in.',
    h1: 'Restaurant bill calculator',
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
  {
    slug: 'used-furniture-price-calculator',
    name: 'Used furniture price calculator',
    title: 'Used furniture price calculator: a fair resale price | Waves',
    description:
      'Free used furniture price calculator. Enter what you paid, the age, the type and the condition to get a fair resale price range. Any currency, no sign-in.',
    h1: 'Used furniture price calculator',
    faq: [
      {
        q: 'How is the fair price worked out?',
        a: 'The price paid new is reduced in a straight line over the typical lifespan of that kind of item, then multiplied by a condition factor: like new 1.0, good 0.85, fair 0.65, worn 0.45. A usable item never goes below 10% of the new price. The range shows 10% either side of the result.',
      },
      {
        q: 'Why do different items have different lifespans?',
        a: 'A table lasts much longer than a mattress or a gadget. The calculator uses 15 years for tables and wardrobes, 10 for sofas and chairs, 8 for beds and mattresses and 7 for electronics and appliances. These are rough, everyday figures.',
      },
      {
        q: 'Is this an exact valuation?',
        a: 'No. It is a fair starting point for a chat between flatmates, friends or a buyer and seller. Brand, demand and local prices can move the real number up or down.',
      },
      {
        q: 'Can I use it when a flatmate leaves and I keep the furniture?',
        a: 'Yes. Work out each item, add them up, and agree the total. A running tab in Waves can then record what you owe each other.',
      },
      ...homeFaq,
    ],
  },
  {
    slug: 'guest-stay-cost-calculator',
    name: 'Guest stay cost calculator',
    title: 'Guest Stay Cost Calculator | Rent & Bills Split | Waves',
    description:
      'Estimate a guest’s share of rent, utilities and groceries by night. Compare a private room, shared room or sofa, and see the cost without rent.',
    h1: 'Guest stay cost calculator',
    faq: [
      {
        q: 'Does the resident count include the guest?',
        a: 'No. Enter only the people who normally live in the home. Waves adds one guest.',
      },
      {
        q: 'Should a guest pay rent at all?',
        a: 'That is up to the host and the guest. Many hosts waive rent for a short stay and ask only for a share of utilities or food, which is the “Without rent” amount.',
      },
      {
        q: 'Can I split utilities and groceries without rent?',
        a: 'Yes. Use the “Without rent” amount. Leave groceries blank if you only want to split utilities.',
      },
      {
        q: 'Do I enter my guest’s food costs or the household total?',
        a: 'Enter one day’s groceries for everyone sharing food. Waves divides that amount by everyone in the home, including the guest.',
      },
      {
        q: 'Does it include things like gas for the car or a night out?',
        a: 'No. It covers the home running costs only. Treat outings as separate expenses to split on the day.',
      },
      {
        q: 'What if the guest moves in?',
        a: 'For an ongoing arrangement, treat them as a roommate and agree on a regular rent split.',
        link: { href: '/en/rent-split-calculator', label: 'Rent split calculator' },
      },
      {
        q: 'Does changing currency convert amounts?',
        a: 'No. Enter every cost in the same currency. The selector changes the currency and formatting only. Any three-letter currency code works, including currencies with no decimals, like the yen.',
      },
      {
        q: 'Are my numbers saved?',
        a: 'No. The calculator runs in your browser, and the amounts you type are not sent to a server or stored. If you share or copy a result, only the message you see leaves the page. It has the guest’s shares, not your full rent or bills.',
      },
      common.free,
      common.waves,
    ],
  },
  {
    slug: 'noisy-neighbour-cost-calculator',
    name: 'Noisy neighbour cost calculator',
    title: 'Noisy neighbour cost calculator: what is the noise costing you? | Waves',
    description:
      'A playful noisy neighbour cost calculator. Turn lost sleep into hours and money, then get friendly ideas for what to do next. Any currency, no sign-in.',
    h1: 'Noisy neighbour cost calculator',
    faq: [
      {
        q: 'How is the cost worked out?',
        a: 'Nights disturbed per week, times the weeks in your period, gives the number of bad nights. Multiply by the hours of sleep lost each night for total hours, then by what you value an hour at, such as your hourly wage.',
      },
      {
        q: 'Is this serious?',
        a: 'No. It is a light-hearted way to put a number on something annoying. Sleep matters for health and work, so if the noise is a regular problem, take it seriously in real life.',
      },
      {
        q: 'What should I do about a noisy neighbour?',
        a: 'Start with a calm, friendly word. They may not know. If that does not help, write to them, then ask your landlord, building manager or local council. Keep a short note of dates and times. This page is not legal advice.',
      },
      ...homeFaq,
    ],
  },
  {
    slug: 'contents-insurance-calculator',
    name: 'Renters insurance calculator',
    title: 'Renters insurance calculator: is it worth it? | Waves',
    description:
      'Free renters (contents) insurance calculator. Add up what you own, then compare the yearly premium with the expected cost of going uninsured. An estimate, not financial advice.',
    h1: 'Renters (contents) insurance calculator',
    faq: [
      {
        q: 'How much renters insurance do I need?',
        a: 'For your belongings, start with what it would cost to replace everything you own. Open the belongings list in the calculator, enter a rough total for each group, and use the sum as a starting point for your contents cover. Check the policy too: some pay the price of a new item, others only what your used item was worth, and many cap single valuable items. Liability cover is a separate amount that this page does not work out.',
      },
      {
        q: 'How does the calculator decide?',
        a: 'It assumes a typical claim is 25% of what you own, then multiplies by the chance of a claim in a year to get the expected loss uninsured. For the insured case it takes off your deductible (excess) first. If the expected payout is more than the premium, the policy pays for itself on average.',
      },
      {
        q: 'Where do the 2%, 5% and 10% chances come from?',
        a: 'They are simple low, medium and high presets for you to choose from, not statistics for your area. Pick the one that matches your building, neighbourhood and habits.',
      },
      {
        q: 'Can insurance be worth it even when the numbers say no?',
        a: 'Yes. Insurance is about covering a loss you could not easily afford, not about winning on average. Many policies also cover liability and temporary housing, which this simple check ignores.',
      },
      {
        q: 'Is this financial advice?',
        a: 'No. It is a rough estimate. Check what a real policy covers, including limits, exclusions and your deductible, before you decide.',
      },
      ...homeFaq,
    ],
  },
  ...tools,
];

export const calculators: Calculator[] = copy.map((c) => ({ ...c, ...guides[c.slug] }));

/** The index page's sections. Every calculator is in exactly one (tests/tools-wiring.test.mjs). */
export const calculatorGroups: { title: string; slugs: string[] }[] = [
  {
    title: 'Bills and settling up',
    slugs: [
      'restaurant-bill-calculator',
      'split-bill-calculator',
      'tools/settle-up',
      'tools/splitwise-viewer',
    ],
  },
  {
    title: 'Trips',
    slugs: [
      'trip-expense-calculator',
      'tools/family-trip',
      'tools/airbnb-split',
      'tools/fuel-cost',
      'tools/travel-budget',
      'tools/currency',
      'tools/trip-wrapped',
    ],
  },
  {
    title: 'Home and couples',
    slugs: [
      'rent-split-calculator',
      'tools/electricity-split',
      'tools/couple-split',
      'tools/income-split',
      'tools/wedding-budget',
      'guest-stay-cost-calculator',
      'used-furniture-price-calculator',
      'noisy-neighbour-cost-calculator',
      'contents-insurance-calculator',
    ],
  },
];

export const bySlug = (slug: string) => calculators.find((c) => c.slug === slug)!;
