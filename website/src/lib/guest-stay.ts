/*
 * The guest stay calculator without its screen: reading what was typed, the result, and the message
 * a host sends. Relative imports with extensions, so a plain node test can load it.
 */
import { guestContribution, type StayRoom } from './home-math.ts';
import { currencyDigits, formatMinor, parseMinor } from './split-math.ts';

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

/** A whole number from 1 to `max`, or null. */
export function parseCount(text: string, max: number): number | null {
  const s = text.trim();
  if (!/^\d{1,6}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= max ? n : null;
}

/** Commas are accepted only where thousands (or lakhs) go, so "1,50" is refused, not read as 150. */
const PLAIN = /^\d*(\.\d*)?$/;
const GROUPED = /^\d{1,3}(,\d{2,3})*,\d{3}(\.\d*)?$/;

export function parseAmount(text: string, digits: number): number | null {
  const s = text.trim();
  return PLAIN.test(s) || GROUPED.test(s) ? parseMinor(s, digits) : null;
}

/** "1800.5" -> "1,800.5" for a field that is not being edited. Anything invalid is left as typed. */
export function groupAmount(text: string, digits: number): string {
  if (parseAmount(text, digits) === null) return text;
  const [whole, frac] = text.trim().replace(/,/g, '').split('.');
  const grouped = (whole || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return frac === undefined || frac === '' ? grouped : `${grouped}.${frac}`;
}

/** 10833 USD -> "$108.33", CAD -> "CA$108.33", KWD -> "KWD 6.623": never an ambiguous "$". */
export function stayMoney(minor: number, currency: string): string {
  const digits = currencyDigits(currency);
  const text = formatMinor(minor, digits);
  try {
    return (
      new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency,
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      })
        // A decimal string keeps every digit; the type here only knows numbers.
        .format(text as unknown as number)
        .replace(/\u00a0/g, ' ')
    );
  } catch {
    return `${currency} ${text}`;
  }
}

function amountError(text: string, digits: number, optional: boolean): string | undefined {
  if (!text.trim()) return optional ? undefined : 'Enter an amount, or 0.';
  if (parseAmount(text, digits) !== null) return undefined;
  // Right shape, but past what can be counted exactly.
  if (/^[\d,]{14,}(\.\d*)?$/.test(text.trim())) return 'That amount is too large.';
  const loose = /^[\d,]*\.\d+$/.test(text.trim());
  if (loose && digits === 0) return 'This currency has no decimals. Enter a whole number.';
  if (loose) return `Use a number with up to ${digits} decimals, like 1,800.50.`;
  return 'Enter a number, like 1,800. No letters or minus sign.';
}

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
    return { result: null, errors: { rent: 'These amounts are too large to work out.' } };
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
