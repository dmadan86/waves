/**
 * Pay links for a bill: where the person really pays (a biller page or, in India, a UPI link).
 * Pure. Waves never moves money, so a saved link is the whole "payment" integration.
 */

import { minorUnitScale, type CurrencyCode } from '@waves/core';

const WEB = /^https?:\/\/[^\s/?#]+[^\s]*$/i;
const UPI = /^upi:\/\/pay\?[^\s]*\bpa=[^\s&]+[^\s]*$/i;
/** A bare UPI ID (name@bank), offered only for INR bills. */
const VPA = /^[a-z0-9._-]{2,}@[a-z][a-z0-9.-]{1,}$/i;

/** The link to save, or null. Only http(s) and upi: pass; anything else (javascript:, tel:, data:) is rejected. */
export function parsePayLink(input: string, currency: string): string | null {
  const text = input.trim();
  if (!text || text.length > 500) return null;
  if (WEB.test(text) || UPI.test(text)) return text;
  if (currency === 'INR' && VPA.test(text))
    return `upi://pay?pa=${encodeURIComponent(text)}&cu=INR`;
  return null;
}

/** A UPI link with no amount gets the bill's amount at pay time; every other link opens as saved. */
export function resolvePayLink(link: string, amount: bigint, currency: string): string {
  if (!UPI.test(link) || currency !== 'INR' || /[?&]am=/i.test(link)) return link;
  const scale = minorUnitScale(currency as CurrencyCode);
  const whole = amount / scale;
  const frac = String(amount % scale).padStart(String(scale).length - 1, '0');
  return `${link}&am=${whole}.${frac}`;
}

/** Short text for a saved link: the site, or "UPI". */
export function payLinkLabel(link: string): string {
  if (/^upi:/i.test(link)) return 'UPI';
  return link.replace(/^https?:\/\//i, '').split(/[/?#]/)[0] ?? link;
}
