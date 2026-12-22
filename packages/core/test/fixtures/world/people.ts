/**
 * The cast of the shared test data.
 *
 * Entirely fictional. Addresses end in `example.com` (RFC 2606). A phone number
 * is set only where the country's regulator reserves a range for fiction (US
 * 555-01xx, UK Ofcom, Australia ACMA); everyone else has none, on purpose.
 */

export interface TestPerson {
  /** The profile id. */
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly phone: string | null;
  readonly country: string;
  readonly currency: string;
  readonly locale: string;
}

/** A fixed, well-formed v4-shaped uuid: `kind` keeps the id spaces apart. */
export function testUuid(kind: number, n: number): string {
  const hex = (value: number, width: number) => value.toString(16).padStart(width, '0');
  return `${hex(kind, 8)}-0000-4000-8000-${hex(n, 12)}`;
}

const person = (
  n: number,
  slug: string,
  name: string,
  country: string,
  currency: string,
  locale: string,
  phone: string | null = null,
): TestPerson => ({
  id: testUuid(0xa, n),
  name,
  email: `${slug}@example.com`,
  phone,
  country,
  currency,
  locale,
});

export const PEOPLE = {
  aiko: person(1, 'aiko', '森本 愛子', 'JP', 'JPY', 'ja'),
  fatima: person(2, 'fatima', 'فاطمة الريحاني', 'KW', 'KWD', 'ar'),
  kavin: person(3, 'kavin', 'கவின் செல்வன்', 'IN', 'INR', 'ta'),
  aarav: person(4, 'aarav', 'आरव मेहता', 'IN', 'INR', 'hi'),
  lena: person(5, 'lena', 'Lena Vogelsang', 'DE', 'EUR', 'de'),
  tomas: person(6, 'tomas', 'Tomás Figueirinha', 'PT', 'EUR', 'pt'),
  omar: person(7, 'omar', 'عمر الساحلي', 'KW', 'KWD', 'ar'),
  grace: person(8, 'grace', 'Grace Okonjo-Bell', 'GB', 'GBP', 'en', '+442079460123'),
  maya: person(9, 'maya', 'Maya Brookfield', 'US', 'USD', 'en', '+12025550142'),
  jack: person(10, 'jack', "Jack O'Marra", 'AU', 'AUD', 'en', '+61491570156'),
} as const satisfies Record<string, TestPerson>;

export type PersonKey = keyof typeof PEOPLE;
