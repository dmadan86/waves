/**
 * F3 helpers: like covD-mount, but every query searches the whole document so
 * portalled Sheets / Modals (react-native-web renders them into document.body)
 * are found too. Use with `// @vitest-environment happy-dom`.
 */
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { vi } from 'vitest';

import { ThemeProvider } from '@waves/ui';

import { flush } from './covD-mount';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export { flush };

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const match = (s: string | null | undefined, t: string | RegExp) =>
  s != null && (typeof t === 'string' ? norm(s) === t : t.test(norm(s)));

export type BodyMount = {
  text: () => string;
  has: (t: string | RegExp) => boolean;
  find: (t: string | RegExp) => HTMLElement | null;
  all: (t: string | RegExp) => HTMLElement[];
  press: (t: string | RegExp, nth?: number) => Promise<void>;
  longPress: (t: string | RegExp) => Promise<void>;
  type: (t: string | number, value: string) => Promise<void>;
  inputs: () => HTMLInputElement[];
  rerender: (n: ReactElement) => Promise<void>;
  unmount: () => Promise<void>;
};

function clickable(n: HTMLElement | null): HTMLElement | null {
  let cur = n;
  while (cur && cur !== document.body) {
    if (cur.getAttribute('role') === 'button' || cur.tabIndex >= 0) return cur;
    cur = cur.parentElement;
  }
  return n;
}

export async function mountB(node: ReactElement): Promise<BodyMount> {
  document.body.innerHTML = '';
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  const wrap = (n: ReactElement) => <ThemeProvider forceScheme="light">{n}</ThemeProvider>;
  await act(async () => root.render(wrap(node)));
  await flush(3);

  const all = (t: string | RegExp): HTMLElement[] => {
    const nodes = Array.from(document.body.querySelectorAll<HTMLElement>('*'));
    const out: HTMLElement[] = [];
    if (typeof t === 'string')
      out.push(...Array.from(document.querySelectorAll<HTMLElement>(`[data-testid="${t}"]`)));
    out.push(...nodes.filter((n) => match(n.getAttribute('aria-label'), t)));
    const leaves = nodes.filter(
      (n) =>
        match(n.textContent, t) && !Array.from(n.children).some((c) => match(c.textContent, t)),
    );
    out.push(...leaves.map((l) => clickable(l)!));
    return out;
  };
  const find = (t: string | RegExp) => all(t)[0] ?? null;
  const inputs = () =>
    Array.from(document.body.querySelectorAll<HTMLInputElement>('input, textarea'));

  const m: BodyMount = {
    text: () => norm(document.body.textContent),
    has: (t) => find(t) !== null,
    find,
    all,
    inputs,
    press: async (t, nth = 0) => {
      const target = all(t)[nth];
      if (!target) throw new Error(`press: nothing matches ${String(t)}\n${m.text()}`);
      await act(async () => {
        target.click();
      });
      await flush(3);
    },
    longPress: async (t) => {
      const target = find(t);
      if (!target) throw new Error(`longPress: nothing matches ${String(t)}`);
      await act(async () => {
        target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
      });
      await flush(2);
    },
    type: async (t, value) => {
      const list = inputs();
      const input =
        typeof t === 'number'
          ? list[t]
          : (list.find(
              (i) =>
                i.getAttribute('data-testid') === t ||
                i.placeholder === t ||
                i.getAttribute('aria-label') === t,
            ) ?? null);
      if (!input) throw new Error(`type: no input ${String(t)}`);
      const proto = Object.getPrototypeOf(input) as object;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      await act(async () => {
        setter?.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await flush(1);
    },
    rerender: async (n) => {
      await act(async () => root.render(wrap(n)));
      await flush(2);
    },
    unmount: async () => {
      await act(async () => root.unmount());
      document.body.innerHTML = '';
    },
  };
  return m;
}

/** Let real timers run (menus finish closing after CLOSE_MS + 300). */
export async function wait(ms = 700): Promise<void> {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
  await flush(2);
}

/** Press a menu row, then wait for the menu to close and run it. */
export async function pressMenu(m: BodyMount, label: string | RegExp, nth = 0): Promise<void> {
  await m.press(label, nth);
  await wait();
}

/** Hold a press long enough for react-native-web's long-press timer (500ms). */
export async function hold(m: BodyMount, label: string | RegExp, nth = 0): Promise<void> {
  const target = m.all(label)[nth];
  if (!target) throw new Error(`hold: nothing matches ${String(label)}`);
  await act(async () => {
    target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  });
  await wait(650);
  await act(async () => {
    target.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
  });
  await flush(2);
}

/**
 * Buttons hold a short tap gate (Date.now based) against double taps; a test
 * that presses the same button again at once calls this first so every read
 * of the clock moves on by a few seconds.
 */
export function skipTapGates(): void {
  let at = Date.now();
  vi.spyOn(Date, 'now').mockImplementation(() => (at += 5000));
}
