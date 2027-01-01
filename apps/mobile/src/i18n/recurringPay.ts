/**
 * Copy for the Home sections "Recurring payments" and "Goals", the payment picker and the goals
 * screen. English first; Tamil, Hindi and Arabic reuse it until the translation pass.
 */

import type { GenericServiceId, ServiceSection } from '@/lib/recurringPayments/catalog';
import type { LoanChoiceId } from '@/lib/recurringPayments/lenders';

/** One Home card and the picker it opens. */
export interface PickerStrings {
  title: string;
  /** The card's line before there is anything. */
  card: string;
  question: string;
  search: string;
  /** Heading over the kinds, then over the companies. */
  kindsTitle: string;
  brandsTitle: string;
}

export interface RecurringPayStrings {
  title: string;
  /** The Home card before anything repeats: Personal is asked, a shared space posts by itself. */
  cardAsk: string;
  cardPosts: string;
  /** {name} {date} */
  cardNext: string;
  /** {name} */
  cardDue: string;
  question: string;
  tapAsk: string;
  tapPosts: string;
  seeAll: string;
  allTitle: string;
  search: string;
  /** {query} */
  noMatch: string;
  addOwn: string;
  added: string;
  viewAdded: string;
  newTitle: string;
  startPassed: string;
  newHint: string;
  sections: Record<ServiceSection, string>;
  services: Record<GenericServiceId, string>;
  /** {name} {n}: the first loan or investment and how many others. */
  andMore: string;
  loans: PickerStrings & { kinds: Record<LoanChoiceId, string> };
  investments: PickerStrings;
  goals: {
    title: string;
    seeAll: string;
    emptyTitle: string;
    emptyBody: string;
    add: string;
    /** {saved} {target} */
    progress: string;
    /** {date} */
    by: string;
    reached: string;
    saved: string;
  };
}

export const recurringPayEn: RecurringPayStrings = {
  title: 'Recurring payments',
  cardAsk: "Waves can ask on the day they're due",
  cardPosts: "Waves can add them on the day they're due",
  cardNext: 'Next: {name}, {date}',
  cardDue: '{name} is due',
  question: 'What do you pay for, month after month?',
  tapAsk: "Tap one. Waves will ask on the day it's due.",
  tapPosts: "Tap one. Waves will add it on the day it's due.",
  seeAll: 'See all, or add your own',
  allTitle: 'What do you pay for?',
  search: 'Netflix, rent, gym',
  noMatch: 'Nothing called "{query}" here. You can still add it.',
  addOwn: 'Add your own',
  added: 'Added',
  viewAdded: 'See your recurring payments',
  newTitle: 'New recurring payment',
  startPassed: 'The start date has passed. Pick today or later.',
  newHint: "Waves adds it here on the day it's due.",
  sections: {
    watch: 'Watch',
    listen: 'Listen',
    shop: 'Food, rides & shopping',
    work: 'AI & work',
    social: 'Social & games',
    health: 'Health & learning',
    phone: 'Phone & internet',
    home: 'Home',
    money: 'Money',
  },
  services: {
    gym: 'Gym',
    school: 'School fees',
    childcare: 'Childcare',
    mobile: 'Mobile plan',
    broadband: 'Broadband',
    tv: 'Cable or satellite TV',
    rent: 'Rent',
    electricity: 'Electricity',
    gas: 'Gas',
    water: 'Water',
    help: 'House help',
    society: 'Building fees',
    milk: 'Milk',
    newspaper: 'Newspaper',
    parking: 'Parking',
    loan: 'Loan payment',
    investing: 'Investing',
    insurance: 'Insurance',
    donation: 'Donation',
  },
  andMore: '{name} and {n} more',
  loans: {
    title: 'Loans',
    card: "See what you owe, and what's left",
    question: 'What are you paying back?',
    search: 'Home loan, HSBC, car',
    kindsTitle: 'What is it for?',
    brandsTitle: 'Who is it with?',
    kinds: {
      home: 'Home loan',
      vehicle: 'Car loan',
      education: 'Education loan',
      personal: 'Personal loan',
      business: 'Business loan',
      gold: 'Gold loan',
      friend: 'Friend or family',
    },
  },
  investments: {
    title: 'Investments',
    card: 'Keep what you invest in one place',
    question: 'Where do you invest?',
    search: 'Stocks, gold, Vanguard',
    kindsTitle: 'What is it?',
    brandsTitle: 'Where is it?',
  },
  goals: {
    title: 'Goals',
    seeAll: 'See all',
    emptyTitle: 'Saving for something?',
    emptyBody: 'Set a goal for your next big thing',
    add: 'Add goal',
    progress: '{saved} of {target}',
    by: 'By {date}',
    reached: 'Reached',
    saved: 'Saved so far',
  },
};
