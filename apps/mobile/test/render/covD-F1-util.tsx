/** Body-wide helpers for covD-F1 tests: popups/sheets portal outside the mount node. */
import { act } from 'react';

import { STRINGS_BY_LANGUAGE } from '@/i18n';

import { flush } from './covD-mount';

/** The English strings the components read in tests (device language is en). */
export const en = STRINGS_BY_LANGUAGE.en;

/** Every text on the page, portals included. */
export const bodyText = (): string => (document.body.textContent ?? '').replace(/\s+/g, ' ').trim();

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const hit = (s: string | null | undefined, t: string | RegExp) =>
  typeof t === 'string' ? norm(s) === t : t.test(norm(s));

/** All elements under body whose aria-label or own text matches. */
export function findAll(t: string | RegExp): HTMLElement[] {
  const all = Array.from(document.body.querySelectorAll<HTMLElement>('*'));
  const aria = all.filter((n) => hit(n.getAttribute('aria-label'), t));
  if (aria.length) return aria;
  const ids = typeof t === 'string' ? all.filter((n) => n.getAttribute('data-testid') === t) : [];
  if (ids.length) return ids;
  return all.filter(
    (n) => hit(n.textContent, t) && !Array.from(n.children).some((c) => hit(c.textContent, t)),
  );
}

/** Click the first (or nth) match, climbing to the nearest pressable. */
export async function tap(t: string | RegExp, nth = 0): Promise<void> {
  const leaf = findAll(t)[nth];
  if (!leaf) throw new Error(`tap: nothing matches ${String(t)}\n${bodyText()}`);
  let cur: HTMLElement | null = leaf;
  while (cur && cur !== document.body) {
    if (cur.getAttribute('role') === 'button' || cur.tabIndex >= 0) break;
    cur = cur.parentElement;
  }
  const target = cur && cur !== document.body ? cur : leaf;
  await act(async () => {
    target.click();
  });
  await flush(2);
}

/** Set the value of the nth input anywhere on the page. */
export async function typeAt(nth: number, value: string): Promise<void> {
  const input = Array.from(document.body.querySelectorAll<HTMLInputElement>('input, textarea'))[
    nth
  ];
  if (!input) throw new Error(`typeAt: no input ${nth}`);
  const setter = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(input) as object,
    'value',
  )?.set;
  await act(async () => {
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await flush(1);
}

/** Remove everything a previous test left in the body. */
export function clearBody(): void {
  document.body.innerHTML = '';
}
