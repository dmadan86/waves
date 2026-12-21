/**
 * Interaction harness for the SSR render project (covC- tests only).
 *
 * The render project server-renders components, so effects never run and
 * handlers are never called. This harness, wired in through `vi.mock` in each
 * covC- test file:
 *  - queues every `useEffect` / `useLayoutEffect` callback so a test can run
 *    them after the render (state setters are no-ops after a server render);
 *  - wraps the touchable / input primitives of react-native(-web) so their
 *    props are recorded, and a test can fire their handlers;
 *  - renders a `Modal`'s children inline while it is visible.
 *
 * The module imports nothing from react at top level: it is loaded from inside
 * the `react` mock factory.
 */

type AnyFn = (...a: unknown[]) => unknown;
type Props = Record<string, unknown>;

export const effects: AnyFn[] = [];
export const captured: { kind: string; props: Props }[] = [];

/** A rule returns NONE to leave a `useState` initial value alone. */
export const NONE = Symbol('none');
export const stateRules: ((init: unknown) => unknown)[] = [];
/** Recorded gesture callbacks (onBegin / onUpdate / onEnd ...). */
export const gestures: Record<string, AnyFn>[] = [];

export function reset(): void {
  effects.length = 0;
  captured.length = 0;
  stateRules.length = 0;
  gestures.length = 0;
}

export function patchReact<T extends Record<string, unknown>>(actual: T): T {
  const queue = (fn: AnyFn) => {
    effects.push(fn);
  };
  const base = (actual.default ?? actual) as Record<string, unknown>;
  const realUseState = base.useState as AnyFn;
  const useState = (init: unknown) => {
    if (stateRules.length === 0) return realUseState(init);
    let v = typeof init === 'function' ? (init as AnyFn)() : init;
    for (const rule of stateRules) {
      const r = rule(v);
      if (r !== NONE) {
        v = r;
        break;
      }
    }
    return realUseState(() => v);
  };
  const patched = { ...base, useEffect: queue, useLayoutEffect: queue, useState };
  return { ...actual, ...patched, default: patched } as unknown as T;
}

const WRAP = [
  'Pressable',
  'TouchableOpacity',
  'TouchableHighlight',
  'TouchableWithoutFeedback',
  'TextInput',
  'Switch',
  'ScrollView',
  'FlatList',
  'Image',
  'View',
];

export function patchRN<T extends Record<string, unknown>>(
  actual: T,
  react: { createElement: AnyFn; forwardRef: AnyFn; Fragment: unknown },
): T {
  const out: Record<string, unknown> = { ...actual };
  for (const kind of WRAP) {
    const Orig = actual[kind];
    if (!Orig) continue;
    const Wrapped = react.forwardRef((p: Props, ref: unknown) => {
      if (kind !== 'View' || Object.keys(p).some((k) => /^on[A-Z]/.test(k)))
        captured.push({ kind, props: p });
      return react.createElement(Orig, { ...p, ref });
    });
    // Keep statics like FlatList / ScrollView helpers reachable.
    for (const [k, v] of Object.entries(Orig as object))
      if (!['$$typeof', 'render', 'displayName'].includes(k))
        (Wrapped as Record<string, unknown>)[k] = v;
    out[kind] = Wrapped;
  }
  // react-native-web's dismiss reaches for `document`, absent under SSR.
  out.Keyboard = { ...(actual.Keyboard as object), dismiss: () => undefined };
  const Modal = (p: Props) =>
    p.visible === false ? null : react.createElement(react.Fragment, null, p.children);
  Modal.displayName = 'CovModal';
  out.Modal = Modal;
  return out as T;
}

export const fakeEvent = (textValue = '12'): Props => ({
  nativeEvent: {
    text: textValue,
    layout: { x: 0, y: 0, width: 320, height: 640 },
    contentOffset: { x: 0, y: 120 },
    contentSize: { width: 320, height: 2000 },
    layoutMeasurement: { width: 320, height: 640 },
    locationX: 10,
    locationY: 10,
    pageX: 10,
    pageY: 10,
    key: 'Backspace',
    selection: { start: 0, end: 0 },
    width: 320,
    height: 640,
  },
  persist() {},
  preventDefault() {},
  stopPropagation() {},
});

const settle = async (v: unknown) => {
  if (v && typeof (v as Promise<unknown>).then === 'function') {
    try {
      await v;
    } catch {
      /* the handler's own failure path ran */
    }
  }
};

/** Run every queued effect (and its cleanup). */
export async function runEffects(): Promise<number> {
  let n = 0;
  // Effects queued while running effects are run too (bounded).
  for (let i = 0; i < effects.length && i < 5000; i++) {
    try {
      const r = effects[i]!();
      n++;
      if (typeof r === 'function') {
        try {
          (r as AnyFn)();
        } catch {
          /* cleanup threw */
        }
      } else await settle(r);
    } catch {
      /* the effect needs a device */
    }
  }
  await flush();
  return n;
}

export const flush = () => new Promise((r) => setTimeout(r, 0));

/** Labels of every recorded control (accessibilityLabel / testID / placeholder). */
export function labels(): string[] {
  return captured
    .map((c) => (c.props.accessibilityLabel ?? c.props.testID ?? c.props.placeholder) as string)
    .filter(Boolean);
}

const argFor = (key: string, textValue: string): unknown[] => {
  if (key === 'onChangeText') return [textValue];
  if (key === 'onValueChange') return [true];
  if (key === 'onRequestClose' || key === 'onDismiss') return [];
  return [fakeEvent(textValue)];
};

/**
 * Fire handlers of recorded controls. `match` filters by label/testID/
 * placeholder (substring or regex); omitted, every control fires.
 */
export async function fire(
  match?: string | RegExp,
  opts: { text?: string; keys?: RegExp } = {},
): Promise<number> {
  const textValue = opts.text ?? '12';
  const keys = opts.keys ?? /^on[A-Z]/;
  let n = 0;
  const list = captured.slice();
  for (const c of list) {
    const label = String(c.props.accessibilityLabel ?? c.props.testID ?? c.props.placeholder ?? '');
    if (match && !(typeof match === 'string' ? label.includes(match) : match.test(label))) continue;
    for (const [k, v] of Object.entries(c.props)) {
      if (!keys.test(k) || typeof v !== 'function') continue;
      try {
        await settle((v as AnyFn)(...argFor(k, textValue)));
        n++;
      } catch {
        /* handler needs a device */
      }
    }
  }
  await flush();
  return n;
}

/** Call every function prop of an element-tree captured by a stub component. */
export async function callAll(props: Props, ...args: unknown[]): Promise<number> {
  let n = 0;
  for (const v of Object.values(props)) {
    if (typeof v !== 'function') continue;
    try {
      await settle((v as AnyFn)(...args));
      n++;
    } catch {
      /* ignore */
    }
  }
  return n;
}

/** A `react-native-gesture-handler` stand-in whose builders record callbacks. */
export function gestureModule(react: { createElement: AnyFn; Fragment: unknown }) {
  const make = () => {
    const rec: Record<string, AnyFn> = {};
    gestures.push(rec);
    const g: unknown = new Proxy(
      {},
      {
        get: (_t, k) => {
          if (k === 'then') return undefined;
          if (k === '__rec') return rec;
          return (...a: unknown[]) => {
            if (typeof k === 'string' && typeof a[0] === 'function') rec[k] = a[0] as AnyFn;
            return g;
          };
        },
      },
    );
    return g;
  };
  const Gesture = new Proxy({}, { get: () => () => make() });
  const Pass = (p: Props) => react.createElement(react.Fragment, null, p.children);
  return {
    Gesture,
    GestureDetector: Pass,
    GestureHandlerRootView: Pass,
    Swipeable: Pass,
    ScrollView: Pass,
    TouchableOpacity: Pass,
    FlatList: Pass,
    State: {},
    Directions: {},
  };
}

/** Call every recorded gesture callback with `event`. */
export async function fireGestures(event: Props): Promise<number> {
  let n = 0;
  for (const rec of gestures)
    for (const fn of Object.values(rec)) {
      try {
        await settle(fn(event, { state: 4 }));
        n++;
      } catch {
        /* ignore */
      }
    }
  return n;
}
