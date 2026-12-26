/*
 * The guest stay calculator without its screen: reading what was typed, the result, and the message
 * a host sends. Relative imports with extensions, so a plain node test can load it.
 */
import { guestContribution, type StayRoom } from './home-math.ts';
import { amountError, money as stayMoney, parseAmount, parseCount } from './calc-format.ts';
import type { Outcome } from './calc-results.ts';
import { currencyDigits } from './split-math.ts';

export { groupAmount, money as stayMoney, parseAmount, parseCount } from './calc-format.ts';

export interface StayInputs {
  currency: string;
  residents: string;
  nights: string;
  room: StayRoom;
  rent: string;
  utilities: string;
  groceries: string;
}

export const STAY_DEFAULTS: StayInputs = {
  currency: 'USD',
  residents: '2',
  nights: '5',
  room: 'own',
  rent: '1800',
  utilities: '150',
  groceries: '',
};

/** The fixed examples in the table under the calculator. */
export const STAY_EXAMPLES: StayInputs[] = [
  STAY_DEFAULTS,
  { ...STAY_DEFAULTS, room: 'shared' },
  { ...STAY_DEFAULTS, room: 'sofa', groceries: '12' },
];

export const ROOM_LABEL: Record<StayRoom, string> = {
  own: 'Own room',
  shared: 'Shared room',
  sofa: 'Sofa',
};

/** Keeps the arithmetic inside whole-number range; far past any real home or visit. */
export const STAY_MAX = { residents: 99, nights: 365 } as const;

export type StayField = 'residents' | 'nights' | 'rent' | 'utilities' | 'groceries';
export type StayErrors = Partial<Record<StayField, string>>;

export type StayResult = ReturnType<typeof guestContribution> & {
  nights: number;
  perNight: number;
};

/** The one computation behind the first render, edits, the example table and the shared message. */
export function computeStay(o: StayInputs): { result: StayResult | null; errors: StayErrors } {
  const digits = currencyDigits(o.currency);
  const residents = parseCount(o.residents, STAY_MAX.residents);
  const nights = parseCount(o.nights, STAY_MAX.nights);
  const errors: StayErrors = {};
  if (residents === null)
    errors.residents = `Enter a whole number from 1 to ${STAY_MAX.residents}.`;
  if (nights === null) errors.nights = `Enter a whole number from 1 to ${STAY_MAX.nights}.`;
  for (const f of ['rent', 'utilities', 'groceries'] as const) {
    const e = amountError(o[f], digits, f === 'groceries');
    if (e) errors[f] = e;
  }
  if (residents === null || nights === null || Object.keys(errors).length) {
    return { result: null, errors };
  }
  const r = guestContribution({
    rent: parseAmount(o.rent, digits) ?? 0,
    utilities: parseAmount(o.utilities, digits) ?? 0,
    groceriesPerDay: o.groceries.trim() ? (parseAmount(o.groceries, digits) ?? 0) : 0,
    people: residents,
    nights,
    room: o.room,
  });
  if (!Number.isSafeInteger(r.total)) {
    // No one field is wrong, so none is marked; stayOutcome says it.
    return { result: null, errors };
  }
  return { result: { ...r, nights, perNight: Math.round(r.total / nights) }, errors };
}

export const nightsText = (n: number) => `${n} ${n === 1 ? 'night' : 'nights'}`;

/** What the guest receives: their own shares only, never the household's bills or head count. */
export function stayMessage(o: StayInputs, r: StayResult): string {
  const m = (x: number) => stayMoney(x, o.currency);
  return [
    `Your stay: ${nightsText(r.nights)}, ${ROOM_LABEL[o.room].toLowerCase()} (amounts in ${o.currency})`,
    '',
    `Rent: ${m(r.rent)}`,
    `Utilities: ${m(r.utilities)}`,
    `Groceries: ${m(r.groceries)}`,
    `Total: ${m(r.total)}`,
    '',
    `Without rent: ${m(r.utilitiesOnly)}`,
    '',
    'This is an estimate from the Waves guest stay cost calculator. We can agree on a different amount.',
  ].join('\n');
}

/** The same result in the shape every calculator shows (calc-results.ts). */
export function stayOutcome(o: StayInputs): Outcome {
  const { result: r, errors } = computeStay(o);
  const m = (x: number) => stayMoney(x, o.currency);
  if (!r) {
    return {
      label: 'Guest’s share',
      value: null,
      sub: Object.keys(errors).length
        ? 'Check the highlighted fields to see the amount.'
        : 'These amounts are too large to work out.',
      sections: [],
    };
  }
  return {
    label: 'Guest’s share',
    value: m(r.total),
    sub: `${m(r.perNight)} per night · ${nightsText(r.nights)}`,
    sections: [
      {
        title: 'Cost breakdown',
        rows: [
          { k: 'Rent', v: m(r.rent), part: r.rent },
          { k: 'Utilities', v: m(r.utilities), part: r.utilities },
          { k: 'Groceries', v: m(r.groceries), part: r.groceries },
        ],
      },
      { title: 'If you waive rent', rows: [{ k: 'Without rent', v: m(r.utilitiesOnly) }] },
    ],
    share: stayMessage(o, r).split('\n'),
  };
}
