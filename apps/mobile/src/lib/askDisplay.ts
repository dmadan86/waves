/**
 * Pure helpers for drawing a spending-ask answer: whole-unit amounts in the app's
 * currency format, the numbers as tiles, and the change pill. Nothing here asks
 * the server for more; it only re-presents what came back.
 */

import type { AskFact } from '@/lib/spendingAsk/client';
import { wholeAmount } from '@/lib/homeToday';

export interface AnswerPart {
  text: string;
  bold: boolean;
}

// "INR 1,12,750.00", "-INR 2.5", "−INR 1,000": a currency code, then a plain number.
const AMOUNT = /([-−]?)\b([A-Z]{3}) ([-−]?)(\d[\d,]*)(?:\.(\d+))?/g;

function exponentOf(code: string): number | null {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions()
      .maximumFractionDigits as number;
  } catch {
    return null; // not a real currency code: leave the text alone
  }
}

/**
 * The model's text with each "INR x.xx" rewritten as the app's whole-unit amount
 * (₹1,12,750), the amounts marked bold. Text that does not match is left as is.
 */
export function answerParts(text: string, locale: string): AnswerPart[] {
  const out: AnswerPart[] = [];
  let last = 0;
  for (const m of text.matchAll(AMOUNT)) {
    const exp = exponentOf(m[2]!);
    if (exp === null) continue;
    const frac = m[5] ?? '';
    // Round to whole units: the fraction's first digit decides.
    const whole =
      BigInt(m[4]!.replace(/,/g, '')) + (frac[0] !== undefined && frac[0] >= '5' ? 1n : 0n);
    const neg = m[1] === '-' || m[1] === '−' || m[3] === '-' || m[3] === '−';
    const shown = wholeAmount(whole * 10n ** BigInt(exp), m[2]!, locale);
    if (m.index > last) out.push({ text: text.slice(last, m.index), bold: false });
    out.push({ text: `${neg && whole !== 0n ? '−' : ''}${shown}`, bold: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), bold: false });
  return out;
}

/** Percent change from the previous period, whole and signed; null when there is no base. */
export function changePercent(facts: readonly AskFact[]): number | null {
  const spent = facts.find((f) => f.label === 'Spent this period');
  const prev = facts.find((f) => f.label === 'Spent in the previous period');
  if (!spent || !prev) return null;
  const p = BigInt(prev.amountMinor);
  if (p <= 0n) return null;
  return Number(((BigInt(spent.amountMinor) - p) * 100n) / p);
}

export type TileKind = 'spent' | 'previous' | 'change' | 'category' | 'merchant';
export interface Tile {
  kind: TileKind;
  /** The category or merchant name, for the kinds that carry one. */
  name?: string;
  amountMinor: string;
  currency: string;
}

/**
 * The server's facts as tiles. A "top merchant" that is really a category the
 * person also has (the digest reads both from notes) is dropped, not shown as a payee.
 */
export function factTiles(facts: readonly AskFact[]): Tile[] {
  const category = facts.find((f) => f.label.endsWith(': change'));
  const catName = category?.label.slice(0, -': change'.length).toLowerCase();
  return facts.flatMap((f): Tile[] => {
    const base = { amountMinor: f.amountMinor, currency: f.currency };
    if (f.label === 'Spent this period') return [{ kind: 'spent', ...base }];
    if (f.label === 'Spent in the previous period') return [{ kind: 'previous', ...base }];
    if (f.label === 'Change') return [{ kind: 'change', ...base }];
    if (f.label.endsWith(': change'))
      return [{ kind: 'category', name: f.label.slice(0, -': change'.length), ...base }];
    if (f.label.startsWith('Top merchant: ')) {
      const name = f.label.slice('Top merchant: '.length);
      return name.toLowerCase() === catName ? [] : [{ kind: 'merchant', name, ...base }];
    }
    return [];
  });
}
