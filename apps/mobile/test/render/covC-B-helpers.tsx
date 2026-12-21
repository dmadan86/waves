/**
 * Fork-B extensions to covC-harness: a `@waves/ui` patch whose `Sheet` (and
 * any other named component) records its props and renders children inline.
 * No top-level react import: loaded from inside mock factories.
 */
type Props = Record<string, unknown>;
type AnyFn = (...a: unknown[]) => unknown;

export const uiProps: { name: string; props: Props }[] = [];

export function resetUi(): void {
  uiProps.length = 0;
}

export function patchUi<T extends Record<string, unknown>>(
  actual: T,
  react: { createElement: AnyFn; Fragment: unknown },
  names: string[] = ['Sheet'],
): T {
  const out: Record<string, unknown> = { ...actual };
  for (const name of names) {
    out[name] = (p: Props) => {
      uiProps.push({ name, props: p });
      return p.visible === false
        ? null
        : react.createElement(react.Fragment, null, p.title as never, p.children as never);
    };
  }
  return out as T;
}

/** Call every function prop recorded on `name` stubs. */
export async function fireUi(name?: string, ...args: unknown[]): Promise<number> {
  let n = 0;
  for (const u of uiProps.slice()) {
    if (name && u.name !== name) continue;
    for (const v of Object.values(u.props ?? {})) {
      if (typeof v !== 'function') continue;
      try {
        const r = (v as AnyFn)(...args);
        if (r && typeof (r as Promise<unknown>).then === 'function')
          await (r as Promise<unknown>).catch(() => undefined);
        n++;
      } catch {
        /* ignore */
      }
    }
  }
  return n;
}

/**
 * Like the harness's runEffects, but cleanups run only after pending promises
 * settle — so an effect's `.then` sees itself still live.
 */
export async function runEffectsLate(effects: AnyFn[]): Promise<void> {
  const cleanups: AnyFn[] = [];
  for (let i = 0; i < effects.length && i < 5000; i++) {
    try {
      const r = effects[i]!();
      if (typeof r === 'function') cleanups.push(r as AnyFn);
    } catch {
      /* ignore */
    }
  }
  await new Promise((r) => setTimeout(r, 0));
  for (const c of cleanups) {
    try {
      c();
    } catch {
      /* ignore */
    }
  }
}
