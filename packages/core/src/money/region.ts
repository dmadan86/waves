/**
 * What a country spends.
 *
 * A group created in Dubai defaulting to rupees is the sort of small wrongness
 * that makes an app feel like it was written for somewhere else — which, until
 * now, it was. The currency is only ever a *default*: every group can change
 * it, every expense can override it, and nothing here decides what anything is
 * worth. It decides what the picker starts on.
 *
 * Not a complete list of the world. It covers the markets Waves is going to and
 * the ones its users travel between, and everything else falls back to the
 * caller's own default rather than to a guess. A wrong currency is worse than
 * no opinion: `INR` on a group in Berlin gets typed over once, but a plausible
 * wrong guess gets missed.
 */

import type { CurrencyCode } from './currency';

const CURRENCY_BY_COUNTRY: Readonly<Record<string, CurrencyCode>> = {
  // India, and the markets it exports people to.
  IN: 'INR',
  AE: 'AED',
  SA: 'SAR',
  QA: 'QAR',
  KW: 'KWD',
  BH: 'BHD',
  OM: 'OMR',

  // Where the rails already fit.
  BR: 'BRL',
  SG: 'SGD',
  ID: 'IDR',
  TH: 'THB',
  MY: 'MYR',
  PH: 'PHP',
  VN: 'VND',

  // Where people travel from and to.
  US: 'USD',
  CA: 'CAD',
  GB: 'GBP',
  AU: 'AUD',
  NZ: 'NZD',
  JP: 'JPY',
  CH: 'CHF',
  LK: 'LKR',
  NP: 'NPR',
  BD: 'BDT',
  PK: 'PKR',

  // The euro, spelled out per country rather than inferred — there is no rule
  // that maps a country to a currency, only a list, and pretending otherwise
  // puts euros in Poland.
  DE: 'EUR',
  FR: 'EUR',
  ES: 'EUR',
  IT: 'EUR',
  NL: 'EUR',
  PT: 'EUR',
  IE: 'EUR',
  AT: 'EUR',
  BE: 'EUR',
  GR: 'EUR',
  FI: 'EUR',
};

/**
 * The currency a group in this country most likely counts in, or null.
 *
 * Null means "no opinion" and the caller should keep whatever default it
 * already had. It is deliberately not a fallback to USD: an unrecognised
 * country is not an American one.
 */
export function currencyForCountry(countryCode: string | null | undefined): CurrencyCode | null {
  const country = (countryCode ?? '').trim().toUpperCase();
  return CURRENCY_BY_COUNTRY[country] ?? null;
}

/**
 * The table above read the other way: the country a currency is at home in.
 *
 * One answer per currency, and for a currency several countries share it is
 * the first country listed for it — the euro resolves to Germany, which only
 * matters where something national hangs off the country (a payment rail,
 * say). It never guesses: a currency the table does not know is null, and the
 * caller keeps whatever it had.
 */
const COUNTRY_BY_CURRENCY: Readonly<Record<string, string>> = Object.entries(
  CURRENCY_BY_COUNTRY,
).reduce<Record<string, string>>((acc, [country, currency]) => {
  if (!(currency in acc)) acc[currency] = country;
  return acc;
}, {});

/**
 * The country a currency belongs to, or null — `INR` is India, `AED` the
 * Emirates, `USD` the United States, `EUR` Germany (see above).
 *
 * This is what the settle screen asks when it needs to know which ways of
 * paying back fit a group: a group that counts in rupees offers UPI, whatever
 * country happens to be on its row. The group's currency is the one thing
 * about it that everybody set on purpose.
 */
export function countryForCurrency(currency: string | null | undefined): string | null {
  const code = (currency ?? '').trim().toUpperCase();
  return COUNTRY_BY_CURRENCY[code] ?? null;
}

/** Whether this looks like an ISO-3166 alpha-2 code at all. */
export function isCountryCode(value: string | null | undefined): boolean {
  return /^[A-Za-z]{2}$/.test((value ?? '').trim());
}

/**
 * The international dialing prefix for a country, as `+<digits>`.
 *
 * Same principle as the currency map: it covers the markets Waves is for and
 * the ones its users travel between, and returns null for anything else rather
 * than guessing. A null means "no opinion" — the caller keeps the field a bare
 * `+` rather than assuming +91, which is the whole point: Waves follows the
 * phone, it does not presume India.
 *
 * US and Canada share `+1`; that is correct, not a bug — the NANP is one plan.
 */
const DIALING_CODE_BY_COUNTRY: Readonly<Record<string, string>> = {
  IN: '+91',
  AE: '+971',
  SA: '+966',
  QA: '+974',
  KW: '+965',
  BH: '+973',
  OM: '+968',
  SG: '+65',
  MY: '+60',
  ID: '+62',
  TH: '+66',
  PH: '+63',
  VN: '+84',
  LK: '+94',
  NP: '+977',
  BD: '+880',
  PK: '+92',
  BR: '+55',
  GB: '+44',
  US: '+1',
  CA: '+1',
  AU: '+61',
  NZ: '+64',
  DE: '+49',
  FR: '+33',
  ES: '+34',
  IT: '+39',
  NL: '+31',
  PT: '+351',
  IE: '+353',
  CH: '+41',
  JP: '+81',
  AT: '+43',
  BE: '+32',
  GR: '+30',
  FI: '+358',
};

/**
 * The dialing prefix a phone in this country most likely uses, or null.
 *
 * Null is "no opinion", never a fallback: an unrecognised country is not India.
 * The caller decides what an empty answer looks like — a bare `+` to be typed
 * over is the right default for a sign-in field.
 */
export function dialingCodeForCountry(countryCode: string | null | undefined): string | null {
  const country = (countryCode ?? '').trim().toUpperCase();
  return DIALING_CODE_BY_COUNTRY[country] ?? null;
}

const COUNTRY_BY_TIME_ZONE: Readonly<Record<string, string>> = {
  'Asia/Kolkata': 'IN',
  'Asia/Calcutta': 'IN',
  'Asia/Dubai': 'AE',
  'Asia/Riyadh': 'SA',
  'Asia/Qatar': 'QA',
  'Asia/Kuwait': 'KW',
  'Asia/Bahrain': 'BH',
  'Asia/Muscat': 'OM',
  'Asia/Singapore': 'SG',
  'Asia/Kuala_Lumpur': 'MY',
  'Asia/Jakarta': 'ID',
  'Asia/Bangkok': 'TH',
  'Asia/Manila': 'PH',
  'Asia/Ho_Chi_Minh': 'VN',
  'Asia/Colombo': 'LK',
  'Asia/Kathmandu': 'NP',
  'Asia/Dhaka': 'BD',
  'Asia/Karachi': 'PK',
  'Europe/London': 'GB',
  'Europe/Dublin': 'IE',
  'Pacific/Auckland': 'NZ',
  'Asia/Tokyo': 'JP',
  'Europe/Berlin': 'DE',
  'Europe/Paris': 'FR',
  'Europe/Madrid': 'ES',
  'Europe/Rome': 'IT',
  'Europe/Amsterdam': 'NL',
  'Europe/Lisbon': 'PT',
  'Europe/Zurich': 'CH',
  'Europe/Vienna': 'AT',
  'Europe/Brussels': 'BE',
  'Europe/Athens': 'GR',
  'Europe/Helsinki': 'FI',
  'America/Sao_Paulo': 'BR',
};

/**
 * The country a phone sign-in field starts on: the time zone when it names a
 * stocked country (where the handset physically is — Android reports a US
 * locale for many phones elsewhere), else the first device region we stock,
 * else US only when nothing is known. The picker makes a wrong guess a tap.
 */
export function phoneCountryDefault(
  regions: readonly (string | null | undefined)[],
  timeZone?: string | null,
): string {
  const zone = timeZone ?? '';
  const fromZone = COUNTRY_BY_TIME_ZONE[zone] ?? (zone.startsWith('Australia/') ? 'AU' : null);
  if (fromZone) return fromZone;
  const region = regions.map((r) => (r ?? '').toUpperCase()).find((r) => dialingCodeForCountry(r));
  return region ?? 'US'; // shortcut: US when nothing is known, until a region is always set
}

/**
 * The countries worth showing in a picker, most relevant first.
 *
 * Ordered rather than alphabetical: somebody in the Gulf should not scroll past
 * forty countries to find theirs, and the app knows which markets it is for.
 */
export const COUNTRIES: readonly { code: string; name: string }[] = [
  { code: 'IN', name: 'India' },
  { code: 'AE', name: 'United Arab Emirates' },
  { code: 'SA', name: 'Saudi Arabia' },
  { code: 'QA', name: 'Qatar' },
  { code: 'KW', name: 'Kuwait' },
  { code: 'BH', name: 'Bahrain' },
  { code: 'OM', name: 'Oman' },
  { code: 'SG', name: 'Singapore' },
  { code: 'MY', name: 'Malaysia' },
  { code: 'ID', name: 'Indonesia' },
  { code: 'TH', name: 'Thailand' },
  { code: 'PH', name: 'Philippines' },
  { code: 'VN', name: 'Vietnam' },
  { code: 'LK', name: 'Sri Lanka' },
  { code: 'NP', name: 'Nepal' },
  { code: 'BD', name: 'Bangladesh' },
  { code: 'PK', name: 'Pakistan' },
  { code: 'BR', name: 'Brazil' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'US', name: 'United States' },
  { code: 'CA', name: 'Canada' },
  { code: 'AU', name: 'Australia' },
  { code: 'NZ', name: 'New Zealand' },
  { code: 'DE', name: 'Germany' },
  { code: 'FR', name: 'France' },
  { code: 'ES', name: 'Spain' },
  { code: 'IT', name: 'Italy' },
  { code: 'NL', name: 'Netherlands' },
  { code: 'PT', name: 'Portugal' },
  { code: 'IE', name: 'Ireland' },
  { code: 'CH', name: 'Switzerland' },
  { code: 'JP', name: 'Japan' },
  { code: 'AT', name: 'Austria' },
  { code: 'BE', name: 'Belgium' },
  { code: 'GR', name: 'Greece' },
  { code: 'FI', name: 'Finland' },
];

export function countryName(countryCode: string | null | undefined): string | null {
  const country = (countryCode ?? '').trim().toUpperCase();
  return COUNTRIES.find((entry) => entry.code === country)?.name ?? null;
}

/**
 * The flag for an ISO-3166 alpha-2 code, built from the two Unicode regional
 * indicator symbols — 'IN' becomes 🇮🇳. Returns null for a missing or malformed
 * code so the caller can show a globe or nothing, never an accidental bare
 * "IN".
 *
 * The glyph is only as good as the reader's font: some Android builds ship no
 * flag emoji and fall back to rendering the two letters. That fallback is still
 * a true, legible label, which is why this is safe to show without checking.
 */
export function countryFlag(countryCode: string | null | undefined): string | null {
  const code = (countryCode ?? '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return null;
  const base = 0x1f1e6; // 🇦 — regional indicator 'A'
  return String.fromCodePoint(base + code.charCodeAt(0) - 65, base + code.charCodeAt(1) - 65);
}

/**
 * A typed number split into the two halves a phone field actually holds.
 *
 * The sign-in card takes one string; the phone screen holds a country and the
 * local digits separately. Carrying a number between them means undoing that
 * join, and the join is not reversible by arithmetic — `+1` is the United
 * States and Canada both, and `+91` is a prefix of nothing but plenty of codes
 * are prefixes of each other. So: longest match wins, and a tie is settled by
 * `COUNTRIES` order, which is already sorted by how likely a Waves user is to
 * be in each place. That makes `+1` resolve to the United States rather than
 * flipping between two answers on identical input.
 *
 * Null for anything that is not a `+`-prefixed number in a country this app
 * stocks — the caller keeps whatever country it had guessed and puts the digits
 * in the field, which is a better answer than a confidently wrong flag.
 */
export function splitDialCode(
  raw: string | null | undefined,
): { country: string; dialCode: string; national: string } | null {
  const cleaned = (raw ?? '').replace(/[^\d+]/g, '');
  if (!cleaned.startsWith('+')) return null;
  let best: { country: string; dialCode: string } | null = null;
  for (const { code } of COUNTRIES) {
    const dialCode = DIALING_CODE_BY_COUNTRY[code];
    if (!dialCode || !cleaned.startsWith(dialCode)) continue;
    // Strictly longer only, so the first country in `COUNTRIES` order keeps a
    // tie rather than the last one overwriting it.
    if (!best || dialCode.length > best.dialCode.length) best = { country: code, dialCode };
  }
  if (!best) return null;
  return { ...best, national: cleaned.slice(best.dialCode.length) };
}

/**
 * The currency to use when a record or group carries none: the profile's, else
 * the country's, else `fallback`. Never India by assumption.
 */
export function resolveCurrency(
  profileCurrency: string | null | undefined,
  countryCode: string | null | undefined,
  fallback: CurrencyCode = 'USD', // shortcut: USD only when nothing else is known, until a region is always set
): CurrencyCode {
  const own = (profileCurrency ?? '').trim().toUpperCase();
  return own || currencyForCountry(countryCode) || fallback;
}

// Set once at startup from the device region (see mobile i18n); read wherever
// a stored currency is missing and no profile is at hand.
let deviceCurrency: CurrencyCode | (() => CurrencyCode) = 'USD'; // shortcut: USD until the app injects the device currency
export function setFallbackCurrency(currency: CurrencyCode | (() => CurrencyCode)): void {
  deviceCurrency = currency;
}
export function fallbackCurrency(): CurrencyCode {
  return typeof deviceCurrency === 'function' ? deviceCurrency() : deviceCurrency;
}

/** A weekday a region's week can open on: 0 = Sunday, 1 = Monday, 5 = Friday, 6 = Saturday. */
export type WeekStart = 0 | 1 | 5 | 6;

/**
 * Where a week does not open on Monday, from CLDR 48, for an engine with no week data (Hermes, so
 * the phone app). CLDR moves: Saudi Arabia now opens on Sunday and the UAE on Monday.
 * `calendar.test.ts` compares this with the engine's own answer for every region.
 */
const WEEK_START_BY_REGION: ReadonlyMap<string, WeekStart> = new Map(
  (
    [
      [5, 'MV'],
      [6, 'AF BH DJ DZ EG IQ IR JO KW LY OM QA SD SY'],
      [
        0,
        'AG AS BD BR BS BT BW BZ CA CO DM DO ET GT GU HK HN ID IL IN IS JM JP KE KH KR LA MH MM MO ' +
          'MT MX MZ NI NP PA PE PH PK PR PT PY SA SG SV TH TT TW UM US VE VI WS YE ZA ZW',
      ],
    ] as const
  ).flatMap(([day, regions]) => regions.split(' ').map((region) => [region, day] as const)),
);

/** The table's answer alone, never the engine's; Monday for a region it does not list. */
export function weekStartFromTable(countryCode: string | null | undefined): WeekStart {
  return WEEK_START_BY_REGION.get((countryCode ?? '').trim().toUpperCase()) ?? 1;
}

/** First day of the week by region: the engine's CLDR data where it has it, else the table. */
export function weekStartForRegion(countryCode: string | null | undefined): WeekStart {
  const country = (countryCode ?? '').trim().toUpperCase();
  try {
    // `getWeekInfo` (or the older `weekInfo`) where the engine has it; 7 = Sunday.
    const locale = new Intl.Locale(`und-${country}`) as unknown as {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    const first = (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay;
    if (country && first !== undefined) return (first % 7) as WeekStart;
  } catch {
    // fall through to the table
  }
  return weekStartFromTable(country);
}

/** The device's own IANA zone, for a group or day with no stored zone; UTC if unreadable. */
export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}
