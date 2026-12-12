import { type CurrencyCode } from '@waves/core';

export interface ClaimLine {
  readonly id: string;
  /** YYYY-MM-DD */
  readonly date: string;
  /** ISO instant the entry was captured, or null when unknown */
  readonly capturedAt: string | null;
  readonly description: string;
  readonly category: string;
  readonly place: string | null;
  readonly amount: bigint;
  readonly currency: CurrencyCode;
  readonly photos: readonly string[];
}

export interface ClaimHeader {
  /** The claimant's own name for it ("Chennai trip"); null shows the date range instead. */
  name: string | null;
  claimant: string;
  employer: string | null;
  periodStart: string;
  periodEnd: string;
  generatedOn: string;
  reference: string;
}

export interface CurrencyTotal {
  currency: CurrencyCode;
  total: bigint;
  count: number;
}

export interface Claim {
  header: ClaimHeader;
  lines: readonly ClaimLine[];
  totals: readonly CurrencyTotal[];
  missingBills: number;
  missingPlaces: number;
}

export function claimReference(generatedOn: string, lineIds: readonly string[]): string {
  const input = [...lineIds].sort((a, b) => a.localeCompare(b)).join('\0');
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash = Math.imul(hash ^ input.charCodeAt(i), 16777619) >>> 0;
  }
  const suffix = (hash % 1679616).toString(36).toUpperCase().padStart(4, '0');
  return `C-${generatedOn.replaceAll('-', '')}-${suffix}`;
}

export function buildClaim(input: {
  claimant: string;
  employer?: string | null;
  name?: string | null;
  lines: readonly ClaimLine[];
  generatedOn: string;
  periodStart?: string;
  periodEnd?: string;
}): Claim {
  const lines = [...input.lines].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.capturedAt === null
        ? b.capturedAt === null
          ? 0
          : 1
        : b.capturedAt === null
          ? -1
          : a.capturedAt.localeCompare(b.capturedAt)) ||
      a.id.localeCompare(b.id),
  );
  const totalsByCurrency = new Map<CurrencyCode, CurrencyTotal>();
  for (const line of lines) {
    const total = totalsByCurrency.get(line.currency);
    if (total) {
      total.total += line.amount;
      total.count += 1;
    } else {
      totalsByCurrency.set(line.currency, {
        currency: line.currency,
        total: line.amount,
        count: 1,
      });
    }
  }
  const firstDate = lines[0]?.date ?? input.generatedOn;
  const lastDate = lines[lines.length - 1]?.date ?? input.generatedOn;
  const employer = input.employer?.trim() || null;
  return {
    header: {
      name: input.name?.trim() || null,
      claimant: input.claimant.trim(),
      employer,
      periodStart: input.periodStart ?? firstDate,
      periodEnd: input.periodEnd ?? lastDate,
      generatedOn: input.generatedOn,
      reference: claimReference(
        input.generatedOn,
        lines.map((line) => line.id),
      ),
    },
    lines,
    totals: [...totalsByCurrency.values()],
    missingBills: lines.filter((line) => line.photos.length === 0).length,
    missingPlaces: lines.filter((line) => !line.place?.trim()).length,
  };
}
