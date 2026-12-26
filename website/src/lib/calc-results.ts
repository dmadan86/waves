/*
 * What every calculator answers, without its screen. The page, the worked examples and the tests
 * all call `compute` here, so the numbers in the text cannot drift from the numbers in the tool.
 * Relative imports with extensions, so a plain node test can load it.
 */
import { money, parseAmount, parseCount } from './calc-format.ts';
import {
  CLAIM_CHANCE,
  CONDITION_FACTOR,
  FURNITURE_LIFE,
  TYPICAL_CLAIM_SHARE,
  contentsInsurance,
  furniturePrice,
  noiseCost,
  type ClaimChance,
  type Condition,
  type FurnitureType,
} from './home-math.ts';
import {
  currencyDigits,
  formatMinor,
  parsePercent,
  restaurantSplitByFood,
  restaurantTotals,
  settle,
  splitEqual,
  splitExact,
  splitItems,
  splitPercent,
  splitWeighted,
  tripNet,
} from './split-math.ts';
import {
  KM_PER_MILE,
  LITRES_PER_GALLON,
  convertMinor,
  coupleNet,
  crossRate,
  debtNet,
  familyTrip,
  fuelCost,
  litresUsed,
  splitFixedAndUsage,
  travelBudget,
  tripWrapped,
  type Economy,
  type FuelUnit,
} from './tool-math.ts';

/* ------------------------------------------------------------------- the answer */

export interface Row {
  k: string;
  v: string;
  /** Minor units, for a bar. Only on rows that are real parts of one total. */
  part?: number;
}

export interface Section {
  title: string;
  rows: Row[];
}

export interface Outcome {
  /** What the big number is. */
  label: string;
  /** The big number; null while the inputs do not give one. */
  value: string | null;
  sub?: string;
  /** Why there is no answer, or what to keep in mind about it. */
  note?: string;
  sections: Section[];
  /** What Copy and Share send. Left out when there is nothing worth sending. */
  share?: string[];
}

const nothing = (label: string, note: string): Outcome => ({
  label,
  value: null,
  note,
  sections: [],
});

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const TOO_LARGE = 'These amounts are too large to work out exactly.';

/** Money in one currency. Throws past the exact range, and `guard` turns that into words. */
function cash(currency: string) {
  return (minor: number) => {
    if (!Number.isSafeInteger(minor)) throw new RangeError(TOO_LARGE);
    return money(minor, currency);
  };
}

function guard<S>(label: string, compute: (s: S) => Outcome) {
  return (s: S): Outcome => {
    try {
      return compute(s);
    } catch (e) {
      if (e instanceof RangeError) return nothing(label, TOO_LARGE);
      throw e;
    }
  };
}

/** Blank counts as nothing; anything else has to be an amount. */
const optional = (text: string | undefined, digits: number) =>
  text?.trim() ? parseAmount(text, digits) : 0;

/** A plain number with at most two decimals (nights, sizes, hours), or null. */
export function plain(text: string | undefined): number | null {
  const v = parseAmount(text?.trim() ? text : 'x', 2);
  return v === null ? null : v / 100;
}

export const nameOf = (names: string[], i: number, noun = 'Person') =>
  names[i]?.trim() || `${noun} ${i + 1}`;

const people = (n: number) => Array.from({ length: n }, (_, i) => `Person ${i + 1}`);

/** "$33.33 or $33.34" when the last cent does not divide. */
function each(shares: number[], m: (n: number) => string) {
  const low = Math.min(...shares);
  const high = Math.max(...shares);
  return low === high ? m(low) : `${m(low)} or ${m(high)}`;
}

const shareRows = (names: string[], shares: number[], m: (n: number) => string): Row[] =>
  shares.map((s, i) => ({ k: nameOf(names, i), v: m(s), part: s }));

const payRows = (net: number[], name: (i: number) => string, m: (n: number) => string): Row[] =>
  settle(net).map((p) => ({ k: `${name(p.from)} pays ${name(p.to)}`, v: m(p.amount) }));

/** The payment itself when there is only one, and how many there are otherwise. */
const leadWith = (label: string, pays: Row[]) =>
  pays.length === 1
    ? { label: pays[0].k, value: pays[0].v }
    : { label, value: String(pays.length) };

const balance = (v: number, m: (n: number) => string) =>
  v === 0 ? 'even' : v > 0 ? `is owed ${m(v)}` : `owes ${m(-v)}`;

const lines = (rows: Row[]) => rows.map((r) => `${r.k}: ${r.v}`);

/* ------------------------------------------------------------------ split a bill */

export type BillMode = 'equal' | 'amounts' | 'shares' | 'percent' | 'items';
export interface BillState {
  currency: string;
  people: string[];
  total: string;
  mode: BillMode;
  amounts: string[];
  shares: string[];
  percent: string[];
  items: { amount: string; people: boolean[] }[];
}

const bill = {
  defaults: {
    currency: 'USD',
    people: people(3),
    total: '100',
    mode: 'equal',
    amounts: ['', '', ''],
    shares: ['1', '1', '1'],
    percent: ['', '', ''],
    items: [{ amount: '', people: [true, true, true] }],
  } as BillState,
  compute: guard('Split', (s: BillState): Outcome => {
    const label = s.mode === 'equal' ? 'Each person pays' : 'Total shared out';
    const digits = currencyDigits(s.currency);
    const m = cash(s.currency);
    const n = s.people.length;
    let total = parseAmount(s.total, digits);
    let shares: number[];

    if (s.mode === 'items') {
      const items = s.items.map((it) => ({
        amount: optional(it.amount, digits),
        people: it.people.flatMap((on, i) => (on && i < n ? [i] : [])),
      }));
      if (items.some((it) => it.amount === null))
        return nothing(label, 'One item has a price that is not a plain amount.');
      const real = items as { amount: number; people: number[] }[];
      if (real.some((it) => it.amount > 0 && !it.people.length))
        return nothing(label, 'Tick at least one person for every item.');
      total = sum(real.map((it) => it.amount));
      if (total === 0) return nothing(label, 'Type the price of each item.');
      m(total);
      shares = splitItems(n, real);
    } else if (total === null) {
      return nothing(label, 'Enter the bill total.');
    } else if (s.mode === 'equal') {
      shares = splitEqual(total, n);
    } else if (s.mode === 'amounts') {
      const amounts = s.people.map((_, i) => optional(s.amounts[i], digits));
      if (amounts.some((a) => a === null))
        return nothing(label, 'One amount is not a plain number.');
      const r = splitExact(total, amounts as number[]);
      if (r.diff > 0) return nothing(label, `${m(r.diff)} is still not assigned to anyone.`);
      if (r.diff < 0) return nothing(label, `The amounts are ${m(-r.diff)} over the total.`);
      shares = r.shares;
    } else if (s.mode === 'shares') {
      const w = s.people.map((_, i) => optional(s.shares[i], 2));
      if (w.some((x) => x === null)) return nothing(label, 'One share is not a plain number.');
      if (sum(w as number[]) === 0) return nothing(label, 'Give at least one person a share.');
      shares = splitWeighted(total, w as number[]);
    } else {
      const bp = s.people.map((_, i) => optional(s.percent[i], 2));
      if (bp.some((x) => x === null))
        return nothing(label, 'One percentage is not a plain number.');
      const r = splitPercent(total, bp as number[]);
      if (!r)
        return nothing(
          label,
          `Percentages add up to ${formatMinor(sum(bp as number[]), 2)}%. They must make exactly 100%.`,
        );
      shares = r;
    }

    const rows = shareRows(s.people, shares, m);
    return {
      label,
      value: s.mode === 'equal' ? each(shares, m) : m(total),
      sub:
        s.mode === 'equal'
          ? `${plural(n, 'person', 'people')}, ${m(total)} in total`
          : `Between ${plural(n, 'person', 'people')}, with nothing left over`,
      sections: [{ title: 'Who pays what', rows }],
      share: [`Bill: ${m(total)}`, ...lines(rows)],
    };
  }),
};

/* -------------------------------------------------------------------------- rent */

export interface RentState {
  currency: string;
  people: string[];
  rent: string;
  mode: 'equal' | 'size';
  sizes: string[];
}

const rent = {
  defaults: {
    currency: 'USD',
    people: people(3),
    rent: '2400',
    mode: 'equal',
    sizes: ['', '', ''],
  } as RentState,
  compute: guard('Rent', (s: RentState): Outcome => {
    const label = s.mode === 'equal' ? 'Each roommate pays' : 'Rent shared out';
    const m = cash(s.currency);
    const total = parseAmount(s.rent, currencyDigits(s.currency));
    if (total === null) return nothing(label, 'Enter the monthly rent.');
    let shares: number[];
    if (s.mode === 'equal') shares = splitEqual(total, s.people.length);
    else {
      const w = s.people.map((_, i) => parseAmount(s.sizes[i] || 'x', 2));
      if (w.some((x) => !x)) return nothing(label, 'Enter a room size for everyone.');
      shares = splitWeighted(total, w as number[]);
    }
    const rows = shareRows(s.people, shares, m);
    return {
      label,
      value: s.mode === 'equal' ? each(shares, m) : m(total),
      sub:
        s.mode === 'equal'
          ? `a month, ${m(total)} in total`
          : 'a month, in proportion to each room',
      sections: [{ title: 'Rent per month', rows }],
      share: [`Rent: ${m(total)} a month`, ...lines(rows)],
    };
  }),
};

/* -------------------------------------------------------------------------- trip */

export interface TripState {
  currency: string;
  people: string[];
  spends: { what: string; amount: string; paidBy: number; among: boolean[] }[];
}

const trip = {
  defaults: {
    currency: 'USD',
    people: people(3),
    spends: [
      { what: 'Hotel', amount: '300', paidBy: 0, among: [true, true, true] },
      { what: 'Dinner', amount: '90', paidBy: 1, among: [true, true, false] },
    ],
  } as TripState,
  compute: guard('Payments', (s: TripState): Outcome => {
    const label = 'Payments to settle up';
    const digits = currencyDigits(s.currency);
    const m = cash(s.currency);
    const n = s.people.length;
    const name = (i: number) => nameOf(s.people, i);
    const spends = s.spends.map((x) => ({
      paidBy: x.paidBy,
      amount: optional(x.amount, digits),
      among: x.among.flatMap((on, i) => (on && i < n ? [i] : [])),
    }));
    if (spends.some((x) => x.amount === null))
      return nothing(label, 'One expense has an amount that is not a plain number.');
    const real = spends as { paidBy: number; amount: number; among: number[] }[];
    if (real.some((x) => x.amount > 0 && !x.among.length))
      return nothing(label, 'Tick at least one person for every expense.');
    const spent = sum(real.map((x) => x.amount));
    if (spent === 0) return nothing(label, 'Add what each person paid to see who owes whom.');
    m(spent);
    const counted = real.filter((x) => x.amount > 0);
    const net = tripNet(n, counted);
    const paid = s.people.map((_, i) =>
      sum(counted.filter((x) => x.paidBy === i).map((x) => x.amount)),
    );
    const pays = payRows(net, name, m);
    return {
      ...leadWith(label, pays),
      sub: `${m(spent)} spent by ${plural(n, 'person', 'people')}`,
      note: pays.length ? undefined : 'Everyone is already even.',
      sections: [
        ...(pays.length ? [{ title: 'Who pays whom', rows: pays }] : []),
        {
          title: 'Paid and owed',
          rows: net.map((v, i) => ({
            k: name(i),
            v: `paid ${m(paid[i])}, share ${m(paid[i] - v)}, ${balance(v, m)}`,
          })),
        },
      ],
      share: [`Trip total: ${m(spent)}`, ...(pays.length ? lines(pays) : ['Everyone is even.'])],
    };
  }),
};

/* -------------------------------------------------------------------- restaurant */

export interface RestaurantState {
  currency: string;
  people: string[];
  food: string;
  taxMode: 'percent' | 'amount';
  taxPercent: string;
  taxAmount: string;
  tip: string;
  tipOn: 'pre' | 'post';
  mode: 'equal' | 'food';
  foods: string[];
}

const restaurant = {
  defaults: {
    currency: 'USD',
    people: people(2),
    food: '80',
    taxMode: 'percent',
    taxPercent: '8',
    taxAmount: '',
    tip: '18',
    tipOn: 'pre',
    mode: 'equal',
    foods: ['', ''],
  } as RestaurantState,
  compute: guard('Bill', (s: RestaurantState): Outcome => {
    const label = s.mode === 'equal' ? 'Each person pays' : 'Total with tax and tip';
    const digits = currencyDigits(s.currency);
    const m = cash(s.currency);
    const subtotal = parseAmount(s.food, digits);
    if (subtotal === null) return nothing(label, 'Enter the food and drink total before tax.');
    const taxBp = optional(s.taxPercent, 2);
    const taxMinor = optional(s.taxAmount, digits);
    const tipBp = optional(s.tip, 2);
    if ((s.taxMode === 'percent' ? taxBp : taxMinor) === null || tipBp === null)
      return nothing(label, 'Enter the tax and the tip as plain numbers.');
    const t = restaurantTotals({
      subtotal,
      taxBp: taxBp ?? 0,
      tipBp,
      tipOnTotal: s.tipOn === 'post',
      taxMinor: s.taxMode === 'amount' ? (taxMinor ?? 0) : undefined,
    });
    m(t.total);

    let shares: number[];
    if (s.mode === 'equal') shares = splitEqual(t.total, s.people.length);
    else {
      const foods = s.people.map((_, i) => optional(s.foods[i], digits));
      if (foods.some((f) => f === null))
        return nothing(label, 'One person’s food is not a plain amount.');
      const eaten = sum(foods as number[]);
      if (eaten !== subtotal)
        return nothing(
          label,
          `Each person’s own food must add up to ${m(subtotal)}. It is ${m(eaten)} now.`,
        );
      shares = restaurantSplitByFood(foods as number[], t.tax + t.tip);
    }
    const rows = shareRows(s.people, shares, m);
    const tipBase = s.tipOn === 'post' ? subtotal + t.tax : subtotal;
    return {
      label,
      value: s.mode === 'equal' ? each(shares, m) : m(t.total),
      sub:
        s.mode === 'equal'
          ? `${m(t.total)} between ${plural(s.people.length, 'person', 'people')}, tax and tip included`
          : 'Tax and tip follow what each person ordered',
      sections: [
        { title: 'Who pays what', rows },
        {
          title: 'The bill',
          rows: [
            { k: 'Food and drink', v: m(subtotal) },
            {
              k: s.taxMode === 'percent' ? `Tax, ${s.taxPercent || 0}% of ${m(subtotal)}` : 'Tax',
              v: m(t.tax),
            },
            { k: `Tip, ${s.tip || 0}% of ${m(tipBase)}`, v: m(t.tip) },
            { k: 'Total', v: m(t.total) },
          ],
        },
      ],
      share: [
        `Bill: ${m(t.total)} (food ${m(subtotal)}, tax ${m(t.tax)}, tip ${m(t.tip)})`,
        ...lines(rows),
      ],
    };
  }),
};

/* --------------------------------------------------------------------- furniture */

export interface FurnitureState {
  currency: string;
  price: string;
  age: string;
  type: FurnitureType;
  condition: Condition;
}

export const CONDITION_LABEL: Record<Condition, string> = {
  new: 'Like new',
  good: 'Good',
  fair: 'Fair',
  worn: 'Worn',
};

const furniture = {
  defaults: {
    currency: 'USD',
    price: '800',
    age: '3',
    type: 'sofa',
    condition: 'good',
  } as FurnitureState,
  compute: guard('Price', (s: FurnitureState): Outcome => {
    const label = 'Fair asking price, estimated';
    const m = cash(s.currency);
    const paid = parseAmount(s.price, currencyDigits(s.currency));
    const age = plain(s.age);
    if (!paid || age === null)
      return nothing(label, 'Enter the price when new and the age in years.');
    const r = furniturePrice(paid, age, s.type, s.condition);
    const left = Math.round(r.remaining * 100);
    const floor = r.remaining * r.factor <= 0.1;
    return {
      label,
      value: m(r.fair),
      sub: `A fair range is ${m(r.low)} to ${m(r.high)}`,
      note: floor
        ? 'This item is at the 10% minimum the estimate gives anything still usable.'
        : undefined,
      sections: [
        {
          title: 'How the estimate is made',
          rows: [
            { k: 'Price when new', v: m(paid) },
            { k: `Life left, of ${r.life} years`, v: `${left}%` },
            {
              k: `Condition: ${CONDITION_LABEL[s.condition].toLowerCase()}`,
              v: `× ${CONDITION_FACTOR[s.condition]}`,
            },
            { k: 'Fair price range', v: `${m(r.low)} to ${m(r.high)}` },
          ],
        },
      ],
      share: [
        `${FURNITURE_LIFE[s.type].label}, ${plural(age, 'year')} old, ${CONDITION_LABEL[s.condition].toLowerCase()} condition`,
        `Fair price: ${m(r.low)} to ${m(r.high)}, middle ${m(r.fair)}`,
        'This is an estimate, not a valuation.',
      ],
    };
  }),
};

/* ------------------------------------------------------------------------- noise */

export interface NoiseState {
  currency: string;
  nights: string;
  hours: string;
  months: string;
  rate: string;
}

const noise = {
  defaults: { currency: 'USD', nights: '3', hours: '2', months: '3', rate: '' } as NoiseState,
  compute: guard('Sleep', (s: NoiseState): Outcome => {
    const label = 'Sleep lost, estimated';
    const m = cash(s.currency);
    const nights = plain(s.nights);
    const hours = plain(s.hours);
    const months = plain(s.months);
    const rate = optional(s.rate, currencyDigits(s.currency));
    if (nights === null || hours === null || months === null)
      return nothing(label, 'Enter the nights, hours and months as plain numbers.');
    if (nights > 7 || hours > 24)
      return nothing(label, 'A week has 7 nights and a day has 24 hours.');
    if (rate === null) return nothing(label, 'Enter the value of an hour as a plain amount.');
    const r = noiseCost({ nightsPerWeek: nights, hoursPerNight: hours, hourly: rate, months });
    const h = Math.round(r.hours);
    return {
      label,
      value: plural(h, 'hour'),
      sub: `Over about ${plural(Math.round(r.nights), 'disturbed night')}`,
      note: 'This is an estimate of your time. It is not a sum anyone owes you, and it is not legal advice.',
      sections: [
        {
          title: 'How it adds up',
          rows: [
            { k: 'Disturbed nights', v: `about ${Math.round(r.nights)}` },
            { k: 'Hours lost each night', v: String(hours) },
            ...(rate ? [{ k: `Your time at ${m(rate)} an hour`, v: m(r.value) }] : []),
          ],
        },
      ],
      share: [
        `About ${plural(h, 'hour')} of sleep lost over ${plural(Math.round(r.nights), 'disturbed night')}.`,
      ],
    };
  }),
};

/* --------------------------------------------------------------------- insurance */

export const BELONGINGS = [
  'Furniture',
  'Electronics',
  'Clothes and shoes',
  'Kitchen and appliances',
  'Jewellery and watches',
  'Everything else',
];

export interface InsuranceState {
  currency: string;
  value: string;
  /** One per BELONGINGS. Once anything is in here, its sum is the value. */
  list: string[];
  premium: string;
  excess: string;
  chance: ClaimChance;
}

const insurance = {
  defaults: {
    currency: 'USD',
    value: '8000',
    list: BELONGINGS.map(() => ''),
    premium: '150',
    excess: '250',
    chance: 'medium',
  } as InsuranceState,
  compute: guard('Cover', (s: InsuranceState): Outcome => {
    const label = 'Contents cover to look for';
    const digits = currencyDigits(s.currency);
    const m = cash(s.currency);
    const listed = s.list.some((x) => x.trim());
    const list = s.list.map((x) => optional(x, digits));
    if (listed && list.some((x) => x === null))
      return nothing(label, 'One amount in your belongings list is not a plain number.');
    const value = listed ? sum(list as number[]) : parseAmount(s.value, digits);
    const premium = parseAmount(s.premium, digits);
    const excess = parseAmount(s.excess, digits);
    if (value === null || premium === null || excess === null)
      return nothing(label, 'Enter the value, the premium and the deductible.');
    m(value);
    const r = contentsInsurance({ belongings: value, premium, excess, chance: s.chance });
    return {
      label,
      value: m(value),
      sub: 'What it would cost to replace what you own',
      note: r.worth
        ? 'In this model the policy is expected to pay back at least what it costs. This is an estimate, not financial advice.'
        : 'In this model the policy costs more than it is expected to pay back. It can still be worth it if a loss would be hard to cover. This is an estimate, not financial advice.',
      sections: [
        {
          title: 'One claim, as modelled',
          rows: [
            { k: `Loss, ${TYPICAL_CLAIM_SHARE * 100}% of what you own`, v: m(r.claim) },
            { k: 'You pay first (deductible)', v: m(Math.min(excess, r.claim)) },
            { k: 'The policy pays', v: m(Math.max(0, r.claim - excess)) },
          ],
        },
        {
          title: 'An average year',
          rows: [
            { k: 'Premium', v: m(premium) },
            {
              k: `Expected payout, at a ${Math.round(CLAIM_CHANCE[s.chance] * 100)}% chance`,
              v: m(r.expectedPayout),
            },
            { k: 'Expected loss without insurance', v: m(r.expectedLoss) },
            {
              k: 'Chance at which it breaks even',
              v: r.breakEven === null ? 'Never pays out' : `${(r.breakEven * 100).toFixed(1)}%`,
            },
          ],
        },
      ],
      share: [
        `Contents cover to look for: ${m(value)}`,
        `Premium: ${m(premium)} a year`,
        `Expected payout in the model: ${m(r.expectedPayout)} a year`,
        'This is an estimate, not financial advice.',
      ],
    };
  }),
};

/* ------------------------------------------------------------------- family trip */

export interface FamilyState {
  currency: string;
  kid: string;
  families: { name: string; adults: string; kids: string; paid: string }[];
}

const family = {
  defaults: {
    currency: 'USD',
    kid: '50',
    families: [
      { name: 'Family 1', adults: '2', kids: '2', paid: '1200' },
      { name: 'Family 2', adults: '2', kids: '0', paid: '300' },
    ],
  } as FamilyState,
  compute: guard('Family', (s: FamilyState): Outcome => {
    const label = 'Payments to settle up';
    const digits = currencyDigits(s.currency);
    const m = cash(s.currency);
    const names = s.families.map((f) => f.name);
    const name = (i: number) => nameOf(names, i, 'Family');
    const kid = plain(s.kid);
    const rows = s.families.map((f) => ({
      adults: f.adults.trim() ? plain(f.adults) : 0,
      kids: f.kids.trim() ? plain(f.kids) : 0,
      paid: optional(f.paid, digits),
    }));
    if (kid === null || rows.some((r) => Object.values(r).some((v) => v === null)))
      return nothing(label, 'Check the numbers: only plain amounts and counts work here.');
    const real = rows as { adults: number; kids: number; paid: number }[];
    m(sum(real.map((r) => r.paid)));
    const r = familyTrip(real, kid);
    if (!r) return nothing(label, 'Add at least one adult.');
    if (r.total === 0) return nothing(label, 'Type what each family has paid so far.');
    const pays = payRows(r.net, name, m);
    return {
      ...leadWith(label, pays),
      sub: `${m(r.total)} paid so far, a child counts as ${s.kid}% of an adult`,
      note: pays.length ? undefined : 'Everyone is already even.',
      sections: [
        ...(pays.length ? [{ title: 'Who pays whom', rows: pays }] : []),
        {
          title: 'Each family’s fair share',
          rows: r.shares.map((x, i) => ({ k: name(i), v: m(x), part: x })),
        },
      ],
      share: [
        `Holiday total: ${m(r.total)}`,
        ...r.shares.map((x, i) => `${name(i)}, fair share: ${m(x)}`),
        ...(pays.length ? lines(pays) : ['Everyone is even.']),
      ],
    };
  }),
};

/* ------------------------------------------------- a fixed part plus a used part */

/** Airbnb and electricity are one calculation with different words. */
export interface FixedState {
  currency: string;
  people: string[];
  total: string;
  fixed: string;
  mode: 'a' | 'b' | 'equal';
  a: string[];
  b: string[];
}

function fixedTool(o: { what: string; a: string; b: string; defaults: Partial<FixedState> }) {
  return {
    defaults: { currency: 'USD', people: people(3), mode: 'a', ...o.defaults } as FixedState,
    compute: guard('Split', (s: FixedState): Outcome => {
      const label = s.mode === 'equal' ? 'Each person pays' : 'Total shared out';
      const digits = currencyDigits(s.currency);
      const m = cash(s.currency);
      const total = parseAmount(s.total, digits);
      const fixed = s.mode === 'equal' ? 0 : optional(s.fixed, digits);
      if (total === null || fixed === null)
        return nothing(label, 'Enter the amounts as plain numbers.');
      let shares: number[];
      if (s.mode === 'equal') shares = splitEqual(total, s.people.length);
      else {
        const what = s.mode === 'a' ? o.a : o.b;
        const w = s.people.map((_, i) => optional(s[s.mode as 'a' | 'b'][i], 2));
        if (w.some((x) => x === null))
          return nothing(label, `Enter ${what} as a plain number for everyone.`);
        if (fixed > total) return nothing(label, 'The part shared equally is more than the total.');
        const r = splitFixedAndUsage(total, fixed, w as number[]);
        if (!r) return nothing(label, `Enter ${what} for at least one person.`);
        shares = r;
      }
      const rows = shareRows(s.people, shares, m);
      return {
        label,
        value: s.mode === 'equal' ? each(shares, m) : m(total),
        sub:
          s.mode === 'equal'
            ? `${m(total)} between ${plural(s.people.length, 'person', 'people')}`
            : `${m(fixed)} shared equally, ${m(total - fixed)} by ${s.mode === 'a' ? o.a : o.b}`,
        sections: [{ title: 'Who pays what', rows }],
        share: [`${o.what}: ${m(total)}`, ...lines(rows)],
      };
    }),
  };
}

const airbnb = fixedTool({
  what: 'Stay',
  a: 'nights stayed',
  b: 'room shares',
  defaults: { total: '900', fixed: '150', a: ['3', '3', '1'], b: ['2', '1', '0.5'] },
});

const electricity = fixedTool({
  what: 'Electricity bill',
  a: 'days at home',
  b: 'units used',
  defaults: { total: '120', fixed: '30', a: ['30', '30', '15'], b: ['', '', ''] },
});

/* -------------------------------------------------------------------------- fuel */

export interface FuelState {
  currency: string;
  distance: string;
  unit: 'mi' | 'km';
  trip: 'one' | 'return';
  economy: string;
  economyUnit: Economy;
  price: string;
  per: FuelUnit;
  extra: string;
  people: string;
}

const fuel = {
  defaults: {
    currency: 'USD',
    distance: '300',
    unit: 'mi',
    trip: 'one',
    economy: '30',
    economyUnit: 'mpgus',
    price: '3.50',
    per: 'usgal',
    extra: '',
    people: '4',
  } as FuelState,
  compute: guard('Fuel', (s: FuelState): Outcome => {
    const label = 'Each person pays';
    const digits = currencyDigits(s.currency);
    const m = cash(s.currency);
    const d = plain(s.distance);
    const e = plain(s.economy);
    // Pumps price to a tenth of a cent, so the price keeps three more digits than the currency.
    const price = parseAmount(s.price, digits + 3);
    const extra = optional(s.extra, digits);
    const n = parseCount(s.people, 100);
    if (!d || !e || price === null)
      return nothing(label, 'Enter the distance, the fuel economy and the fuel price.');
    if (extra === null) return nothing(label, 'Enter tolls and parking as a plain amount.');
    if (n === null) return nothing(label, 'Enter how many people share the cost, from 1 to 100.');
    const km = d * (s.unit === 'mi' ? KM_PER_MILE : 1) * (s.trip === 'return' ? 2 : 1);
    const litres = litresUsed(km, e, s.economyUnit)!;
    const cost = fuelCost(litres, price / 1000, s.per);
    const total = cost + extra;
    m(total);
    const used =
      s.per === 'litre'
        ? `${litres.toFixed(1)} litres`
        : `${(litres / LITRES_PER_GALLON[s.per === 'usgal' ? 'us' : 'uk']).toFixed(1)} ${s.per === 'usgal' ? 'US' : 'UK'} gallons`;
    const far = `${s.trip === 'return' ? d * 2 : d} ${s.unit === 'mi' ? 'miles' : 'km'}`;
    return {
      label,
      value: each(splitEqual(total, n), m),
      sub: `${m(total)} for ${far}, between ${plural(n, 'person', 'people')}`,
      sections: [
        {
          title: 'The drive',
          rows: [
            { k: 'Fuel cost', v: m(cost), part: cost },
            { k: 'Tolls and parking', v: m(extra), part: extra },
            { k: 'Total', v: m(total) },
            { k: 'Fuel used', v: used },
          ],
        },
      ],
      share: [
        `Drive: ${far}`,
        `Fuel: ${m(cost)}`,
        `Tolls and parking: ${m(extra)}`,
        `Each of ${n}: ${each(splitEqual(total, n), m)}`,
      ],
    };
  }),
};

/* ------------------------------------------------------------------------ couple */

export interface CoupleState {
  currency: string;
  names: string[];
  mode: 'half' | 'income' | 'percent';
  incomes: string[];
  percent: string;
  costs: { what: string; amount: string; paidBy: number }[];
}

const couple = {
  defaults: {
    currency: 'USD',
    names: people(2),
    mode: 'half',
    incomes: ['4000', '3000'],
    percent: '60',
    costs: [
      { what: 'Rent', amount: '1500', paidBy: 0 },
      { what: 'Groceries', amount: '400', paidBy: 1 },
    ],
  } as CoupleState,
  compute: guard('Couple', (s: CoupleState): Outcome => {
    const digits = currencyDigits(s.currency);
    const m = cash(s.currency);
    const name = (i: number) => nameOf(s.names, i);
    const label = 'To be even';
    const amounts = s.costs.map((c) => optional(c.amount, digits));
    if (amounts.some((a) => a === null))
      return nothing(label, 'Enter every cost as a plain number.');
    const paid: [number, number] = [0, 0];
    s.costs.forEach((c, i) => (paid[c.paidBy] += amounts[i] as number));
    const total = paid[0] + paid[1];
    m(total);

    let weights: [number, number] = [1, 1];
    if (s.mode === 'income') {
      const inc = s.incomes.map((x) => optional(x, digits));
      if (inc[0] === null || inc[1] === null)
        return nothing(label, 'Enter both incomes as plain numbers.');
      if (inc[0] + inc[1] === 0) return nothing(label, 'Enter at least one income.');
      weights = [inc[0], inc[1]];
    } else if (s.mode === 'percent') {
      const bp = parsePercent(s.percent);
      if (bp === null || bp > 10000) return nothing(label, 'Enter a percentage from 0 to 100.');
      weights = [bp, 10000 - bp];
    }
    const net = coupleNet(paid, weights)!;
    const shares = splitWeighted(total, weights);
    const from = net > 0 ? 1 : 0;
    const pays = `${name(from)} pays ${name(1 - from)}`;
    return {
      label: net === 0 ? label : pays,
      value: m(Math.abs(net)),
      sub: net === 0 ? 'You are even. Nobody has to pay.' : `${m(total)} of shared costs`,
      sections: [
        {
          title: 'Fair share',
          rows: [0, 1].map((i) => ({ k: name(i), v: m(shares[i]), part: shares[i] })),
        },
        { title: 'Already paid', rows: [0, 1].map((i) => ({ k: name(i), v: m(paid[i]) })) },
      ],
      // Incomes stay out of the message on purpose.
      share: [
        `Shared costs: ${m(total)}`,
        ...[0, 1].map((i) => `${name(i)}: share ${m(shares[i])}, paid ${m(paid[i])}`),
        net === 0 ? 'We are even.' : `${pays} ${m(Math.abs(net))}`,
      ],
    };
  }),
};

/* ------------------------------------------------------------------------ income */

export interface IncomeState {
  currency: string;
  people: string[];
  cost: string;
  pay: string[];
}

const income = {
  defaults: {
    currency: 'USD',
    people: people(2),
    cost: '2000',
    pay: ['5000', '3000'],
  } as IncomeState,
  compute: guard('Income', (s: IncomeState): Outcome => {
    const label = 'Shared costs split';
    const digits = currencyDigits(s.currency);
    const m = cash(s.currency);
    const cost = parseAmount(s.cost, digits);
    const pay = s.people.map((_, i) => optional(s.pay[i], digits));
    if (cost === null) return nothing(label, 'Enter the shared costs.');
    if (pay.some((x) => x === null)) return nothing(label, 'Enter every salary as a plain number.');
    const all = sum(pay as number[]);
    if (all === 0) return nothing(label, 'Enter at least one salary.');
    m(all);
    const shares = splitWeighted(cost, pay as number[]);
    return {
      label,
      value: m(cost),
      sub: `Everyone gives up ${((cost / all) * 100).toFixed(1)}% of their pay`,
      note: cost > all ? 'The shared costs are more than everyone earns together.' : undefined,
      sections: [
        {
          title: 'Who pays what',
          rows: shares.map((x, i) => ({
            k: `${nameOf(s.people, i)} (${(((pay[i] as number) / all) * 100).toFixed(1)}%)`,
            v: m(x),
            part: x,
          })),
        },
        {
          title: 'Left after shared costs',
          rows: shares.map((x, i) => ({ k: nameOf(s.people, i), v: m((pay[i] as number) - x) })),
        },
      ],
      // Pay, percentages and what is left stay out of the message on purpose.
      share: [
        `Shared costs: ${m(cost)} a month`,
        ...shares.map((x, i) => `${nameOf(s.people, i)}: ${m(x)}`),
      ],
    };
  }),
};

/* ------------------------------------------------------------------------- debts */

export interface SettleState {
  currency: string;
  people: string[];
  debts: { from: number; to: number; amount: string }[];
}

const settleUp = {
  defaults: {
    currency: 'USD',
    people: people(3),
    debts: [
      { from: 0, to: 1, amount: '50' },
      { from: 1, to: 2, amount: '50' },
      { from: 0, to: 2, amount: '20' },
    ],
  } as SettleState,
  compute: guard('Payments', (s: SettleState): Outcome => {
    const label = 'Payments to settle up';
    const digits = currencyDigits(s.currency);
    const m = cash(s.currency);
    const name = (i: number) => nameOf(s.people, i);
    const debts = s.debts.map((d) => ({ ...d, amount: optional(d.amount, digits) }));
    if (debts.some((d) => d.amount === null))
      return nothing(label, 'Enter every amount as a plain number.');
    const real = (debts as { from: number; to: number; amount: number }[]).filter(
      (d) => d.amount > 0 && d.from !== d.to,
    );
    if (!real.length) return nothing(label, 'Add who owes whom to see the payments.');
    m(sum(real.map((d) => d.amount)));
    const net = debtNet(s.people.length, real);
    const pays = payRows(net, name, m);
    return {
      ...leadWith(label, pays),
      sub: `Instead of ${plural(real.length, 'debt')}`,
      note: pays.length ? undefined : 'These debts cancel out. Nobody has to pay anything.',
      sections: [
        ...(pays.length ? [{ title: 'Who pays whom', rows: pays }] : []),
        { title: 'Balances', rows: net.map((v, i) => ({ k: name(i), v: balance(v, m) })) },
      ],
      share: pays.length ? ['To settle up:', ...lines(pays)] : ['Our debts cancel out.'],
    };
  }),
};

/* ---------------------------------------------------------------------- currency */

export interface Rates {
  /** The day the European Central Bank published them. */
  date: string;
  /** Units per 1 USD, USD included. */
  rates: Record<string, number>;
}

export interface CurrencyState {
  amount: string;
  from: string;
  to: string;
  own: string;
  fee: string;
}

const currency = {
  defaults: { amount: '100', from: 'USD', to: 'EUR', own: '', fee: '' } as CurrencyState,
  compute: (s: CurrencyState, data: Rates | null = null): Outcome => {
    const fee = optional(s.fee, 2);
    const label = fee ? 'Cost with the fee' : 'Converted amount';
    return guard(label, (): Outcome => {
      const from = currencyDigits(s.from);
      const to = currencyDigits(s.to);
      const minor = parseAmount(s.amount, from);
      const typed = s.own.trim();
      const own = typed ? (/^\d*\.?\d+$/.test(typed) ? Number(typed) : NaN) : null;
      const rate = own ?? crossRate(data?.rates ?? {}, s.from, s.to);
      if (minor === null) return nothing(label, `Enter an amount in ${s.from}.`);
      if (own !== null && !(own > 0))
        return nothing(label, 'Your own rate must be a number above zero, like 1.25.');
      if (rate === null)
        return nothing(
          label,
          data
            ? 'There is no published rate for this pair. Type your own rate.'
            : 'Published rates are not available right now. Type the rate from your bank or card.',
        );
      if (fee === null) return nothing(label, 'Enter the fee as a percentage.');
      const without = convertMinor(minor, rate, from, to);
      const final = convertMinor(minor, rate, from, to, fee);
      const a = cash(s.from);
      const b = cash(s.to);
      const trim = (r: number) => String(Number(r.toPrecision(6)));
      const source =
        own !== null ? 'The rate you typed' : `European Central Bank reference rate, ${data!.date}`;
      return {
        label,
        value: b(final),
        sub: `${a(minor)} at 1 ${s.from} = ${trim(rate)} ${s.to}`,
        sections: [
          {
            title: 'The rate',
            rows: [
              { k: `1 ${s.from}`, v: `${trim(rate)} ${s.to}` },
              { k: `1 ${s.to}`, v: `${trim(1 / rate)} ${s.from}` },
              { k: 'Source', v: source },
              ...(fee
                ? [
                    { k: 'Without the fee', v: b(without) },
                    { k: `Fee, ${s.fee.trim()}%`, v: b(final - without) },
                  ]
                : []),
            ],
          },
        ],
        share: [
          `${a(minor)} = ${b(final)}${fee ? `, with a ${s.fee.trim()}% fee` : ''}`,
          `1 ${s.from} = ${trim(rate)} ${s.to}. ${source}.`,
        ],
      };
    })(s);
  },
};

/* ----------------------------------------------------------------------- wedding */

export interface WeddingState {
  currency: string;
  budget: string;
  guests: string;
  rows: { what: string; percent: string }[];
}

const wedding = {
  defaults: {
    currency: 'USD',
    budget: '20000',
    guests: '80',
    rows: [
      ['Venue and food', '45'],
      ['Photo and video', '12'],
      ['Flowers, decor', '10'],
      ['Clothes, beauty', '9'],
      ['Music', '7'],
      ['Transport, stay', '3'],
      ['Rings', '2'],
      ['Invites, gifts', '2'],
      ['For surprises', '10'],
    ].map(([what, percent]) => ({ what, percent })),
  } as WeddingState,
  compute: guard('Budget', (s: WeddingState): Outcome => {
    const label = 'Budget for each guest';
    const m = cash(s.currency);
    const total = parseAmount(s.budget, currencyDigits(s.currency));
    const guests = s.guests.trim() ? parseCount(s.guests, 100000) : 0;
    const bps = s.rows.map((r) => optional(r.percent, 2));
    if (total === null) return nothing(label, 'Enter your total budget.');
    if (guests === null) return nothing(label, 'Enter the guests as a whole number.');
    if (bps.some((b) => b === null))
      return nothing(label, 'Enter every percentage as a plain number.');
    const used = sum(bps as number[]);
    if (used > 10000)
      return nothing(
        label,
        `Your plan is ${m(Math.round((total * (used - 10000)) / 10000))} over the budget, at ${(used / 100).toLocaleString('en-US')}% of it. Bring it down to 100% or less.`,
      );
    // The unplanned part takes a share too, so the rounded lines add up to the budget.
    const amounts = splitWeighted(total, [...(bps as number[]), 10000 - used]);
    const left = amounts[s.rows.length];
    const rows: Row[] = [
      ...s.rows.map((r, i) => ({
        k: nameOf([r.what], 0, 'Item').replace(/^Item 1$/, `Item ${i + 1}`),
        v: m(amounts[i]),
        part: amounts[i],
      })),
      ...(used < 10000 ? [{ k: 'Not planned yet', v: m(left), part: left }] : []),
    ];
    return {
      label: guests ? label : 'Total budget',
      value: m(guests ? Math.round(total / guests) : total),
      sub: `${m(total - left)} planned, ${m(left)} left to plan`,
      sections: [{ title: 'Where the budget goes', rows }],
      share: [`Wedding budget: ${m(total)}`, ...lines(rows)],
    };
  }),
};

/* ----------------------------------------------------------------- travel budget */

export interface TravelState {
  currency: string;
  travellers: string;
  days: string;
  nights: string;
  getting: string;
  stay: string;
  food: string;
  local: string;
  fun: string;
  buffer: string;
}

const travel = {
  defaults: {
    currency: 'USD',
    travellers: '2',
    days: '7',
    nights: '6',
    getting: '400',
    stay: '120',
    food: '40',
    local: '10',
    fun: '25',
    buffer: '10',
  } as TravelState,
  compute: guard('Trip', (s: TravelState): Outcome => {
    const label = 'Trip total';
    const digits = currencyDigits(s.currency);
    const m = cash(s.currency);
    const travellers = parseCount(s.travellers, 100);
    const days = parseCount(s.days, 366);
    const nights = /^0*$/.test(s.nights.trim()) ? 0 : parseCount(s.nights, 366);
    const bufferBp = optional(s.buffer, 2);
    const money5 = [s.getting, s.stay, s.food, s.local, s.fun].map((x) => optional(x, digits));
    if (travellers === null || days === null || nights === null)
      return nothing(label, 'Enter at least 1 traveller and 1 day, in whole numbers.');
    if (bufferBp === null || money5.some((x) => x === null))
      return nothing(label, 'Enter every cost as a plain number.');
    const [getting, stay, food, local, fun] = money5 as number[];
    const r = travelBudget({
      travellers,
      days,
      nights,
      bufferBp,
      getting,
      stay,
      food,
      local,
      fun,
    });
    const row = (k: string, n: number): Row => ({ k, v: m(n), part: n });
    const rows = [
      row('Getting there', r.getting),
      row('Place to stay', r.stay),
      row('Food and drink', r.food),
      row('Local transport', r.local),
      row('Activities', r.fun),
      row('Extra for surprises', r.buffer),
    ];
    return {
      label,
      value: m(r.total),
      sub: `${m(r.perPerson)} for each of ${plural(travellers, 'traveller')}`,
      sections: [{ title: 'Where it goes', rows }],
      share: [
        `Trip budget: ${m(r.total)} for ${plural(travellers, 'traveller')}, ${plural(days, 'day')}`,
        ...lines(rows),
        `Per person: ${m(r.perPerson)}`,
      ],
    };
  }),
};

/* ------------------------------------------------------------------ trip wrapped */

export const KINDS = ['Food', 'Drinks', 'Stay', 'Travel', 'Fun', 'Shopping', 'Other'];

export interface WrappedState {
  currency: string;
  title: string;
  people: string[];
  rows: { what: string; kind: string; amount: string; paidBy: number }[];
}

const wrapped = {
  defaults: {
    currency: 'USD',
    title: 'Our trip',
    people: people(3),
    rows: [
      { what: 'Beach house', kind: 'Stay', amount: '600', paidBy: 0 },
      { what: 'Tacos', kind: 'Food', amount: '45', paidBy: 1 },
      { what: 'Boat tour', kind: 'Fun', amount: '150', paidBy: 1 },
    ],
  } as WrappedState,
  compute: guard('Recap', (s: WrappedState): Outcome => {
    const label = 'We spent';
    const digits = currencyDigits(s.currency);
    const m = cash(s.currency);
    const amounts = s.rows.map((r) => optional(r.amount, digits));
    if (amounts.some((a) => a === null))
      return nothing(label, 'Enter every amount as a plain number.');
    const w = tripWrapped(
      s.people.length,
      s.rows.map((r, i) => ({ ...r, amount: amounts[i] as number })),
    );
    if (!w) return nothing(label, 'Add an expense to see your recap.');
    const rows: Row[] = [
      { k: 'Per person', v: m(w.perPerson) },
      { k: `Biggest: ${w.biggest.what.trim() || w.biggest.kind}`, v: m(w.biggest.amount) },
      { k: `Most went on ${w.topKind[0].toLowerCase()}`, v: m(w.topKind[1]) },
      { k: `Paid the most: ${nameOf(s.people, w.topPayer)}`, v: m(w.topPaid) },
      {
        k: `First to reach for the bill: ${nameOf(s.people, w.mostOften)}`,
        v: plural(w.mostTimes, 'time'),
      },
    ];
    return {
      label,
      value: m(w.total),
      sub: `On ${plural(w.count, 'thing')}, between ${plural(s.people.length, 'person', 'people')}`,
      sections: [{ title: `${s.title.trim() || 'Our trip'}, wrapped`, rows }],
      share: [s.title.trim() || 'Our trip', `We spent: ${m(w.total)}`, ...lines(rows)],
    };
  }),
};

/* ----------------------------------------------------------------- every tool here */

/** Guest stay (lib/guest-stay.ts) and the CSV viewer (lib/splitwise-csv.ts) keep their own modules. */
export const calcTools = {
  'split-bill-calculator': bill,
  'rent-split-calculator': rent,
  'trip-expense-calculator': trip,
  'restaurant-bill-calculator': restaurant,
  'used-furniture-price-calculator': furniture,
  'noisy-neighbour-cost-calculator': noise,
  'contents-insurance-calculator': insurance,
  'tools/family-trip': family,
  'tools/airbnb-split': airbnb,
  'tools/fuel-cost': fuel,
  'tools/electricity-split': electricity,
  'tools/couple-split': couple,
  'tools/income-split': income,
  'tools/settle-up': settleUp,
  'tools/currency': currency,
  'tools/wedding-budget': wedding,
  'tools/travel-budget': travel,
  'tools/trip-wrapped': wrapped,
};

export type ToolSlug = keyof typeof calcTools;
export type ToolState<K extends ToolSlug> = (typeof calcTools)[K]['defaults'];

/** The answer for a tool's starting inputs with some of them changed. */
export function answer<K extends ToolSlug>(slug: K, seed: Partial<ToolState<K>>): Outcome {
  const tool = calcTools[slug] as unknown as {
    defaults: ToolState<K>;
    compute: (s: ToolState<K>) => Outcome;
  };
  return tool.compute({ ...tool.defaults, ...seed });
}

/** The answer in a few lines, for a worked example. */
export function brief(o: Outcome): string[] {
  return [
    ...new Set([
      ...(o.value === null ? [] : [`${o.label}: ${o.value}`]),
      ...(o.sections[0] ? lines(o.sections[0].rows) : []),
    ]),
  ];
}
