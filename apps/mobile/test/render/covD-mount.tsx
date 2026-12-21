/**
 * Client-side mount helpers for covD-* render tests. Use with
 * `// @vitest-environment happy-dom` at the top of the test file: the tree is
 * mounted with react-dom/client (react-native → react-native-web), so effects
 * run and presses / text changes can be driven.
 */
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { ThemeProvider } from '@waves/ui';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export type Mounted = {
  el: HTMLElement;
  root: Root;
  /** Visible text with whitespace collapsed. */
  text: () => string;
  /** Element by testID. */
  byId: (id: string) => HTMLElement | null;
  /** First element whose aria-label matches. */
  byLabel: (label: string | RegExp) => HTMLElement | null;
  /** Press (click) the element with this testID / aria-label / visible text. */
  press: (target: string | RegExp) => Promise<void>;
  /** Type into the nth text input (or the one with this testID / placeholder). */
  type: (target: string | number, value: string) => Promise<void>;
  rerender: (node: ReactElement) => Promise<void>;
  unmount: () => Promise<void>;
};

const match = (s: string | null | undefined, t: string | RegExp) =>
  s != null && (typeof t === 'string' ? s === t : t.test(s));

/** Flush pending promises and timers-in-microtasks inside act. */
export async function flush(times = 3): Promise<void> {
  for (let i = 0; i < times; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

export async function mount(node: ReactElement): Promise<Mounted> {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  const wrap = (n: ReactElement) => <ThemeProvider forceScheme="light">{n}</ThemeProvider>;
  await act(async () => root.render(wrap(node)));
  await flush(2);

  const find = (t: string | RegExp): HTMLElement | null => {
    const all = Array.from(el.querySelectorAll<HTMLElement>('*'));
    if (typeof t === 'string') {
      const id = el.querySelector<HTMLElement>(`[data-testid="${t}"]`);
      if (id) return id;
    }
    const byAria = all.find((n) => match(n.getAttribute('aria-label'), t));
    if (byAria) return byAria;
    // Deepest element whose own text matches; climb to the nearest clickable.
    const leaves = all.filter((n) => {
      const txt = n.textContent?.trim().replace(/\s+/g, ' ');
      return (
        match(txt, t) &&
        !Array.from(n.children).some((c) => match(c.textContent?.trim().replace(/\s+/g, ' '), t))
      );
    });
    const leaf = leaves[0];
    if (!leaf) return null;
    let cur: HTMLElement | null = leaf;
    while (cur && cur !== el) {
      if (cur.getAttribute('role') === 'button' || cur.tabIndex >= 0) return cur;
      cur = cur.parentElement;
    }
    return leaf;
  };

  const m: Mounted = {
    el,
    root,
    text: () => (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
    byId: (id) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`),
    byLabel: (label) =>
      Array.from(el.querySelectorAll<HTMLElement>('[aria-label]')).find((n) =>
        match(n.getAttribute('aria-label'), label),
      ) ?? null,
    press: async (t) => {
      const target = find(t);
      if (!target) throw new Error(`press: nothing matches ${String(t)}\n${m.text()}`);
      await act(async () => {
        target.click();
      });
      await flush(2);
    },
    type: async (t, value) => {
      const inputs = Array.from(el.querySelectorAll<HTMLInputElement>('input, textarea'));
      const input =
        typeof t === 'number'
          ? inputs[t]
          : (inputs.find((i) => i.getAttribute('data-testid') === t || i.placeholder === t) ??
            null);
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
      await flush(1);
    },
    unmount: async () => {
      await act(async () => root.unmount());
      el.remove();
    },
  };
  return m;
}
