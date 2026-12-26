/**
 * A real (happy-dom) mount for the covB-* render tests: effects run, presses
 * fire. Files using it declare `// @vitest-environment happy-dom`.
 */
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { ThemeProvider } from '@waves/ui';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Each press moves the clock on, so the one-tap gate on Button lets the next one in.
let skew = 0;
const realNow = Date.now.bind(Date);
Date.now = () => realNow() + skew;
const later = (): void => {
  skew += 5_000;
};

export type Mounted = {
  el: HTMLElement;
  text: () => string;
  html: () => string;
  byLabel: (label: string) => HTMLElement | null;
  press: (label: string | RegExp) => Promise<void>;
  /** Press the innermost button-ish element whose text is `text`. */
  pressText: (text: string | RegExp) => Promise<void>;
  type: (label: string, value: string) => Promise<void>;
  rerender: (node: ReactElement) => Promise<void>;
  unmount: () => Promise<void>;
};

export async function flushAll(times = 5): Promise<void> {
  for (let i = 0; i < times; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

const live: (() => Promise<void>)[] = [];

export async function mount(node: ReactElement): Promise<Mounted> {
  // One tree at a time: a test that failed before unmounting does not leak into the next.
  while (live.length) await live.pop()?.();
  const el = document.createElement('div');
  document.body.appendChild(el);
  let root: Root | null = null;
  const wrap = (n: ReactElement) => <ThemeProvider forceScheme="light">{n}</ThemeProvider>;
  await act(async () => {
    root = createRoot(el);
    root.render(wrap(node));
  });
  await flushAll();
  // Modals portal into <body>, so lookups search the whole document.
  const scope = document.body;
  const all = () => Array.from(scope.querySelectorAll<HTMLElement>('[aria-label]'));
  const find = (label: string | RegExp) =>
    all().find((n) => {
      const l = n.getAttribute('aria-label') ?? '';
      return typeof label === 'string' ? l === label : label.test(l);
    }) ?? null;
  const unmount = async () => {
    await act(async () => root?.unmount());
    el.remove();
  };
  live.push(unmount);
  return {
    el,
    text: () => (scope.textContent ?? '').replace(/\s+/g, ' ').trim(),
    html: () => el.innerHTML,
    byLabel: (l) => find(l),
    press: async (label) => {
      const n = find(label);
      if (!n) throw new Error(`no element labelled ${String(label)}`);
      later();
      await act(async () => {
        n.click();
      });
      await flushAll();
    },
    pressText: async (wanted) => {
      const hits = Array.from(scope.querySelectorAll<HTMLElement>('*')).filter((n) => {
        const t = (n.textContent ?? '').trim();
        return typeof wanted === 'string' ? t === wanted : wanted.test(t);
      });
      const leaf = hits[hits.length - 1];
      if (!leaf) throw new Error(`no text ${String(wanted)}`);
      const target =
        (leaf.closest('[role="button"],button,[tabindex]') as HTMLElement | null) ?? leaf;
      later();
      await act(async () => {
        target.click();
      });
      await flushAll();
    },
    type: async (label, value) => {
      // The field itself, when a wrapper carries the same name (OtpInput).
      const n = (scope.querySelector(`input[aria-label="${label}"]`) ??
        find(label) ??
        scope.querySelector(`[placeholder="${label}"]`)) as HTMLInputElement | null;
      if (!n) throw new Error(`no input ${label}`);
      const proto = n.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(proto.prototype, 'value')?.set;
      await act(async () => {
        setter?.call(n, value);
        n.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await flushAll();
    },
    rerender: async (n) => {
      await act(async () => root?.render(wrap(n)));
      await flushAll();
    },
    unmount: async () => {
      const i = live.indexOf(unmount);
      if (i >= 0) live.splice(i, 1);
      await unmount();
    },
  };
}

/** Let real timers run for `ms`, inside act. */
export async function tick(ms = 5): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
  await flushAll();
}
