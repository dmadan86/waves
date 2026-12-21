/**
 * Client-side mount helper for covA-* tests. Files that use it opt into a DOM
 * with `// @vitest-environment happy-dom`, so a component can be mounted with
 * react-dom/client, pressed and typed into, and its state transitions asserted
 * (the server-render helper in ./render can't run handlers or effects).
 */
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { ThemeProvider } from '@waves/ui';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export interface Mounted {
  root: Root;
  el: HTMLElement;
  /** Visible text of the whole document (modals portal into body). */
  text: () => string;
  rerender: (node: ReactElement) => Promise<void>;
  unmount: () => Promise<void>;
}

const mounted: Mounted[] = [];

export async function mount(node: ReactElement): Promise<Mounted> {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  const wrap = (n: ReactElement) => <ThemeProvider forceScheme="light">{n}</ThemeProvider>;
  await act(async () => root.render(wrap(node)));
  const m: Mounted = {
    root,
    el,
    text: () => (document.body.textContent ?? '').replace(/\s+/g, ' '),
    rerender: async (n) => {
      await act(async () => root.render(wrap(n)));
    },
    unmount: async () => {
      await act(async () => root.unmount());
      el.remove();
    },
  };
  mounted.push(m);
  return m;
}

/** Unmount everything mounted so far (call from afterEach). */
export async function cleanup(): Promise<void> {
  while (mounted.length) await mounted.pop()!.unmount();
  document.body.innerHTML = '';
}

/** Let pending promises and timers settle inside act. */
export async function flush(ms = 0): Promise<void> {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

function all(): HTMLElement[] {
  return Array.from(document.body.querySelectorAll<HTMLElement>('*'));
}

/** Find an element by testID, aria-label, or exact/contained visible text. */
export function find(what: string | RegExp): HTMLElement | null {
  const els = all();
  const match = (s: string | null | undefined) =>
    s != null && (typeof what === 'string' ? s === what : what.test(s));
  const byId = els.find((e) => match(e.getAttribute('data-testid')));
  if (byId) return byId;
  const byLabel = els.find((e) => match(e.getAttribute('aria-label')));
  if (byLabel) return byLabel;
  // Deepest element whose own text matches.
  const byText = els.filter((e) => match((e.textContent ?? '').trim()));
  return byText.length ? byText[byText.length - 1]! : null;
}

export function findAll(what: string | RegExp): HTMLElement[] {
  const match = (s: string | null | undefined) =>
    s != null && (typeof what === 'string' ? s === what : what.test(s));
  return all().filter(
    (e) =>
      match(e.getAttribute('data-testid')) ||
      match(e.getAttribute('aria-label')) ||
      (e.children.length === 0 && match((e.textContent ?? '').trim())),
  );
}

function pressable(e: HTMLElement): HTMLElement {
  let cur: HTMLElement | null = e;
  while (cur) {
    if (cur.getAttribute('role') === 'button' || cur.tabIndex >= 0 || cur.tagName === 'BUTTON')
      return cur;
    cur = cur.parentElement;
  }
  return e;
}

/** Click the element (or its nearest pressable ancestor). Throws if absent. */
export async function press(what: string | RegExp | HTMLElement): Promise<void> {
  const e = typeof what === 'object' && 'tagName' in what ? what : find(what);
  if (!e) throw new Error(`press: nothing matches ${String(what)}`);
  await act(async () => {
    pressable(e).click();
  });
  await flush();
}

/** Press if present; returns whether it was. */
export async function tryPress(what: string | RegExp): Promise<boolean> {
  const e = find(what);
  if (!e) return false;
  await press(e);
  return true;
}

/** Type into a TextInput (input/textarea) found by placeholder/label/testID, or the nth input. */
export async function type(what: string | RegExp | number, value: string): Promise<void> {
  const inputs = Array.from(
    document.body.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input,textarea'),
  );
  const match = (s: string | null) =>
    s != null && (typeof what === 'string' ? s === what : what instanceof RegExp && what.test(s));
  const input =
    typeof what === 'number'
      ? inputs[what]
      : inputs.find(
          (i) =>
            match(i.getAttribute('placeholder')) ||
            match(i.getAttribute('aria-label')) ||
            match(i.getAttribute('data-testid')),
        );
  if (!input) throw new Error(`type: no input matches ${String(what)}`);
  const proto = Object.getPrototypeOf(input) as object;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  await act(async () => {
    if (setter) setter.call(input, value);
    else input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await flush();
}

/** Fire a key press (e.g. Enter to submit) on the nth input. */
export async function key(index: number, k: string): Promise<void> {
  const input = document.body.querySelectorAll<HTMLElement>('input,textarea')[index];
  if (!input) throw new Error(`key: no input #${index}`);
  await act(async () => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keypress', { key: k, bubbles: true }));
  });
  await flush();
}
