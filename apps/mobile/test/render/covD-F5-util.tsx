/** Helpers for F5's covD tests. */
import { vi } from 'vitest';

/**
 * Buttons in @waves/ui swallow a second tap inside a short window, timed with
 * Date.now captured when the button mounts. Fake only Date (before mounting) and
 * jump it forward between presses so each press counts.
 */
export function fakeClock(): () => void {
  vi.useFakeTimers({ toFake: ['Date'] });
  return () => vi.setSystemTime(new Date(Date.now() + 5_000));
}

/** Click every element with role=button (or the given role) inside `el`. */
export function clickAll(el: HTMLElement, role = 'button', advance?: () => void): number {
  const all = Array.from(el.querySelectorAll<HTMLElement>(`[role="${role}"]`));
  for (const b of all) {
    advance?.();
    b.click();
  }
  return all.length;
}

/** The role=button whose text or label matches. */
export function button(el: HTMLElement, re: RegExp): HTMLElement {
  const all = Array.from(
    el.querySelectorAll<HTMLElement>(
      '[role="button"],[role="link"],[role="checkbox"],[role="switch"],[role="tab"],[role="radio"]',
    ),
  );
  const hit = all.filter(
    (b) => re.test(b.getAttribute('aria-label') ?? '') || re.test(b.textContent ?? ''),
  );
  const b = hit[hit.length - 1];
  if (!b) throw new Error(`no button ${re}`);
  return b;
}
