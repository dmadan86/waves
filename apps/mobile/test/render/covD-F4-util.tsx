/**
 * F4 helpers: like covD-mount, but every query reads the whole document so a
 * Modal / Sheet portal (rendered outside the mount node) is seen too.
 */
import { act, type ReactElement } from 'react';

import { flush, mount as baseMount, type Mounted } from './covD-mount';

export { flush };

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const hit = (s: string | null | undefined, t: string | RegExp) =>
  s != null && (typeof t === 'string' ? norm(s) === t : t.test(norm(s)));

export type Doc = Mounted & {
  all: () => string;
  has: (t: string | RegExp) => boolean;
  tap: (t: string | RegExp, index?: number) => Promise<void>;
  input: (t: string | number, value: string) => Promise<void>;
  labels: () => string[];
};

function findAll(t: string | RegExp): HTMLElement[] {
  const nodes = Array.from(document.body.querySelectorAll<HTMLElement>('*'));
  const out: HTMLElement[] = [];
  if (typeof t === 'string') {
    out.push(...Array.from(document.body.querySelectorAll<HTMLElement>(`[data-testid="${t}"]`)));
  }
  out.push(...nodes.filter((n) => hit(n.getAttribute('aria-label'), t)));
  const leaves = nodes.filter(
    (n) => hit(n.textContent, t) && !Array.from(n.children).some((c) => hit(c.textContent, t)),
  );
  for (const leaf of leaves) {
    let cur: HTMLElement | null = leaf;
    while (cur && cur !== document.body) {
      if (cur.getAttribute('role') === 'button' || cur.tabIndex >= 0) break;
      cur = cur.parentElement;
    }
    out.push(cur && cur !== document.body ? cur : leaf);
  }
  return out;
}

// Buttons in @waves/ui ignore a second tap inside 600ms; every tap here moves
// the clock a second on so consecutive taps all land.
const realNow = Date.now.bind(Date);
let skew = 0;
Date.now = () => realNow() + skew;

export async function mount(node: ReactElement): Promise<Doc> {
  document.body.innerHTML = '';
  const m = await baseMount(node);
  const d: Doc = {
    ...m,
    all: () => norm(document.body.textContent),
    has: (t) => (typeof t === 'string' ? d.all().includes(t) : t.test(d.all())),
    labels: () =>
      Array.from(document.body.querySelectorAll('[aria-label]')).map(
        (n) => n.getAttribute('aria-label') ?? '',
      ),
    tap: async (t, index = 0) => {
      const found = findAll(t);
      const target = found[index < 0 ? found.length + index : index];
      skew += 1000;
      if (!target) throw new Error(`tap: nothing matches ${String(t)}\n${d.all()}`);
      await act(async () => {
        target.click();
      });
      await flush(2);
    },
    input: async (t, value) => {
      const inputs = Array.from(
        document.body.querySelectorAll<HTMLInputElement>('input, textarea'),
      );
      const el =
        typeof t === 'number'
          ? inputs[t]
          : inputs.find(
              (i) =>
                i.getAttribute('data-testid') === t ||
                i.placeholder === t ||
                i.getAttribute('aria-label') === t,
            );
      if (!el) throw new Error(`input: no input ${String(t)}`);
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')?.set;
      await act(async () => {
        setter?.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await flush(1);
    },
  };
  return d;
}

type ListProps = {
  data?: readonly unknown[] | null;
  renderItem?: (info: { item: unknown; index: number }) => React.ReactNode;
  keyExtractor?: (item: unknown, index: number) => string;
  ListHeaderComponent?: React.ReactNode;
  ListFooterComponent?: React.ReactNode;
  ListEmptyComponent?: React.ReactNode;
  ItemSeparatorComponent?: React.ComponentType | null;
};

/**
 * A list that draws every row (a stand-in for FlashList / FlatList, whose
 * virtualisation draws only the first window when nothing has a layout).
 */
export function AllRows(p: ListProps): React.JSX.Element {
  const data = p.data ?? [];
  const Sep = p.ItemSeparatorComponent ?? null;
  return (
    <div>
      {p.ListHeaderComponent}
      {data.length === 0
        ? p.ListEmptyComponent
        : data.map((item, index) => (
            <div key={p.keyExtractor ? p.keyExtractor(item, index) : index}>
              {index > 0 && Sep ? <Sep /> : null}
              {p.renderItem?.({ item, index })}
            </div>
          ))}
      {p.ListFooterComponent}
    </div>
  );
}
