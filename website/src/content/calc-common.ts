/* Types and shared answers for the free calculator pages. */

export interface Example {
  title: string;
  body: string;
  lines: string[];
}

export interface Question {
  q: string;
  a: string;
  /** A page to go to next, shown after the answer. */
  link?: { href: string; label: string };
}

export interface Calculator {
  slug: string;
  name: string;
  title: string;
  description: string;
  h1: string;
  intro: string;
  examples: Example[];
  /** Heading over the examples; defaults to "3 ways to split". */
  examplesTitle?: string;
  faq: Question[];
}

export const common = {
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
