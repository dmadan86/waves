/** Find clients already in the company while a new one is typed, so the same customer is not added twice (port of the phone's clientMatch). */

export interface MatchableClient {
  readonly id: string;
  readonly name: string;
  readonly phone: string | null;
}

/** Digits only, without a leading 0 or the +91 country code, so "+91 98765 43210" and "09876543210" agree. */
export function normalizePhone(raw: string | null | undefined): string {
  let d = (raw ?? '').replace(/\D/g, '');
  if (d.length > 10 && d.startsWith('91')) d = d.slice(2);
  return d.replace(/^0+/, '');
}

/** Phone matches (typed digits equal or end the stored number) come before name matches; at most three. */
export function matchClients<T extends MatchableClient>(
  clients: readonly T[],
  query: { name: string; phone: string },
): T[] {
  const digits = normalizePhone(query.phone);
  const byPhone =
    digits.length >= 6
      ? clients.filter((c) => {
          const stored = normalizePhone(c.phone);
          return stored !== '' && stored.endsWith(digits);
        })
      : [];
  const needle = query.name.trim().toLowerCase();
  const byName =
    needle.length >= 3
      ? clients.filter((c) => !byPhone.includes(c) && c.name.toLowerCase().includes(needle))
      : [];
  return [...byPhone, ...byName].slice(0, 3);
}
