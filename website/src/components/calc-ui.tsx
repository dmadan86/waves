'use client';

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import { Check, Close, Copy, Lock, Share } from '@/components/icons';
import { amountError, groupAmount, parseAmount } from '@/lib/calc-format';
import type { Outcome, Section } from '@/lib/calc-results';

/* The pieces every calculator is built from. Nothing here is sent, saved or tracked. */

/* ------------------------------------------------------------------------- state */

type Store = {
  s: object;
  /** What to go back to, right after a reset, an example or a removed row. */
  past: object | null;
  /** Says what just happened, on screen and to a screen reader. */
  note: string;
  /** True until something is typed: the numbers are ours, not theirs. */
  sample: boolean;
};

type Calc<S> = Omit<Store, 's' | 'past'> & {
  s: S;
  canUndo: boolean;
  set: (patch: Partial<S>) => void;
  /** For anything that throws typed work away. It can be undone. */
  replace: (next: S, note: string, sample?: boolean) => void;
  undo: () => void;
  reset: () => void;
};

const CalcContext = createContext<Calc<object> | null>(null);

/** Holds one calculator's inputs, so the examples further down the page can fill them in. */
export function CalcProvider({
  defaults,
  children,
}: {
  defaults: object;
  children: React.ReactNode;
}) {
  const start: Store = { s: defaults, past: null, note: '', sample: true };
  const [store, setStore] = useState(start);
  const replace = (next: object, note: string, sample = false) =>
    setStore((o) => ({ s: next, past: o.s, note, sample }));
  return (
    <CalcContext.Provider
      value={{
        ...store,
        canUndo: store.past !== null,
        set: (patch) =>
          setStore((o) => ({ s: { ...o.s, ...patch }, past: null, note: '', sample: false })),
        replace,
        undo: () =>
          setStore((o) => ({ s: o.past ?? o.s, past: null, note: 'Put back.', sample: false })),
        reset: () => replace(defaults, 'Back to the starting example.', true),
      }}
    >
      {children}
    </CalcContext.Provider>
  );
}

export const useCalc = <S,>() => useContext(CalcContext) as unknown as Calc<S>;

/* ------------------------------------------------------------------------ fields */

export const field =
  'h-12 w-full min-w-0 rounded-[12px] border bg-paper px-3 text-[1.0625rem] text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent scroll-mb-28';
export const labelText = 'block text-[0.9rem] font-medium text-ink';
export const hintText = 'text-[0.8rem] leading-snug text-ink-2';
export const headingText =
  'flex items-center gap-2.5 text-[1.3rem] font-semibold tracking-[-0.02em] text-ink';
const button =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-[12px] px-4 text-[0.95rem] font-semibold disabled:opacity-45';
export const primary = `${button} bg-[var(--calc-action)] text-[var(--calc-action-ink)] hover:brightness-110`;
export const quiet = `${button} border border-line bg-paper text-ink hover:bg-chip`;

export function FieldError({ id, text }: { id: string; text?: string }) {
  return text ? (
    <p id={id} className="mt-1.5 text-[0.8rem] font-medium text-down">
      {text}
    </p>
  ) : null;
}

type Base = {
  name: string;
  hint?: string;
  text: string;
  onText: (v: string) => void;
  /** Read out but not shown, where a row already says what the box is. */
  hideLabel?: boolean;
  className?: string;
};

/** A box for a number. Shows separators while it is not being edited. */
function NumberBox({
  name,
  hint,
  text,
  onText,
  hideLabel,
  className = '',
  digits,
  error,
  unit,
  placeholder,
}: Base & { digits: number; error?: string; unit?: string; placeholder?: string }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  // Dropping the separators on focus also drops the browser's selection. Put it back, or tabbing
  // in and typing would add to the old amount instead of replacing it.
  useLayoutEffect(() => {
    if (editing) input.current!.select();
  }, [editing]);
  const said = [hint && `${id}-h`, error && `${id}-e`].filter(Boolean).join(' ');
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : labelText}>
        {name}
      </label>
      <div className={`relative ${hideLabel ? '' : 'mt-1.5'}`}>
        <input
          id={id}
          ref={input}
          dir="ltr"
          className={`${field} tabular-nums ${unit ? 'pe-9' : ''} ${error ? 'border-down' : 'border-line'}`}
          inputMode="decimal"
          autoComplete="off"
          value={editing ? text : groupAmount(text, digits)}
          placeholder={placeholder}
          onFocus={() => setEditing(true)}
          onBlur={() => setEditing(false)}
          onChange={(e) => onText(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={said || undefined}
        />
        {unit ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 end-3 grid place-items-center text-[0.95rem] text-ink-2"
          >
            {unit}
          </span>
        ) : null}
      </div>
      <FieldError id={`${id}-e`} text={error} />
      {hint ? (
        <p id={`${id}-h`} className={`${hintText} mt-1.5`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Money. Blank is an error unless the amount is `optional`. */
export function Amount({
  digits,
  optional = false,
  error,
  ...rest
}: Base & { digits: number; optional?: boolean; error?: string }) {
  return (
    <NumberBox
      {...rest}
      digits={digits}
      placeholder={digits ? `0.${'0'.repeat(digits)}` : '0'}
      error={error ?? amountError(rest.text, digits, optional)}
    />
  );
}

/** A number that is not money: a distance, a percentage, hours. Up to two decimals. */
export function Plain({
  optional = false,
  max,
  ...rest
}: Base & { optional?: boolean; max?: number; unit?: string; placeholder?: string }) {
  const v = parseAmount(rest.text.trim() || 'x', 2);
  const error =
    !rest.text.trim() && optional
      ? undefined
      : v === null
        ? 'Enter a number, like 12.5.'
        : max !== undefined && v > max * 100
          ? `Enter ${max.toLocaleString('en-US')} or less.`
          : undefined;
  return <NumberBox {...rest} digits={2} error={error} />;
}

export function Text({ name, hint, text, onText, hideLabel, className = '' }: Base) {
  const id = useId();
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : labelText}>
        {name}
      </label>
      <input
        id={id}
        dir="auto"
        className={`${field} border-line ${hideLabel ? '' : 'mt-1.5'}`}
        autoComplete="off"
        maxLength={60}
        value={text}
        onChange={(e) => onText(e.target.value)}
        aria-describedby={hint ? `${id}-h` : undefined}
      />
      {hint ? (
        <p id={`${id}-h`} className={`${hintText} mt-1.5`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Select<T extends string | number>({
  name,
  value,
  onChange,
  options,
  hideLabel,
}: {
  name: string;
  value: T;
  onChange: (v: T) => void;
  options: [T, string][];
  hideLabel?: boolean;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : labelText}>
        {name}
      </label>
      <select
        id={id}
        className={`${field} border-line ${hideLabel ? '' : 'mt-1.5'}`}
        value={value}
        onChange={(e) => onChange(options[e.target.selectedIndex][0])}
      >
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

/** A whole number with a button either side. */
export function Stepper({
  name,
  one,
  text,
  min = 1,
  max,
  hint,
  error,
  onText,
}: {
  name: string;
  /** Singular noun for the buttons: "One more night". */
  one: string;
  text: string;
  min?: number;
  max: number;
  hint?: string;
  error?: string;
  onText: (v: string) => void;
}) {
  const id = useId();
  const typed = /^\d{1,6}$/.test(text.trim()) ? Number(text) : null;
  const n = typed !== null && typed >= min && typed <= max ? typed : null;
  const wrong =
    error ??
    (n === null ? `Enter a whole number from ${min} to ${max.toLocaleString('en-US')}.` : '');
  const step =
    'grid h-12 w-11 shrink-0 place-items-center text-xl text-blue hover:bg-chip disabled:text-ink-3 disabled:opacity-50 disabled:hover:bg-transparent';
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={labelText}>
        {name}
      </label>
      <div
        className={`mt-1.5 flex overflow-hidden rounded-[12px] border bg-paper focus-within:ring-2 focus-within:ring-accent ${wrong ? 'border-down' : 'border-line'}`}
      >
        <button
          type="button"
          className={step}
          aria-label={`One fewer ${one}`}
          disabled={n === null || n <= min}
          onClick={() => onText(String(n! - 1))}
        >
          <span aria-hidden="true">−</span>
        </button>
        <input
          id={id}
          className="h-12 w-full min-w-0 scroll-mb-28 bg-transparent text-center text-[1.0625rem] font-semibold tabular-nums text-ink outline-none"
          inputMode="numeric"
          autoComplete="off"
          value={text}
          onChange={(e) => onText(e.target.value)}
          aria-invalid={wrong ? true : undefined}
          aria-describedby={`${id}-h ${id}-e`}
        />
        <button
          type="button"
          className={step}
          aria-label={`One more ${one}`}
          disabled={n === null || n >= max}
          onClick={() => onText(String(n! + 1))}
        >
          <span aria-hidden="true">+</span>
        </button>
      </div>
      <FieldError id={`${id}-e`} text={wrong} />
      {hint ? (
        <p id={`${id}-h`} className={`${hintText} mt-1.5`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** One choice out of a few, as native radio buttons drawn as tiles. */
export function Tiles<T extends string>({
  legend,
  value,
  onChange,
  options,
}: {
  legend: string;
  value: T;
  onChange: (v: T) => void;
  options: [value: T, label: string, hint?: string][];
}) {
  const name = useId();
  return (
    <fieldset className="mt-5 min-w-0">
      <legend className={labelText}>{legend}</legend>
      <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(8.25rem,1fr))] gap-2">
        {options.map(([v, text, hint]) => (
          <label
            key={v}
            className="relative flex min-h-12 cursor-pointer flex-col justify-center rounded-[12px] border border-line bg-paper py-2 ps-3 pe-8 has-checked:border-accent has-checked:bg-accent-wash has-checked:shadow-[inset_0_0_0_1px_var(--w-accent)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
          >
            <input
              type="radio"
              name={name}
              value={v}
              checked={value === v}
              onChange={() => onChange(v)}
              className="peer sr-only"
            />
            <span className="text-[0.92rem] leading-tight font-semibold text-ink">{text}</span>
            {hint ? <span className={`${hintText} mt-0.5`}>{hint}</span> : null}
            <span
              aria-hidden="true"
              className="absolute end-2 top-2 hidden h-5 w-5 place-items-center rounded-full bg-accent text-accent-ink peer-checked:grid"
            >
              <Check className="h-3.5 w-3.5" />
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/* The browser's own currency list, read after hydration: server and browser lists can differ. */
let currencyList: [code: string, name: string][] | null = null;
const noList: [string, string][] = [];
function readCurrencies() {
  if (!currencyList) {
    try {
      const names = new Intl.DisplayNames(['en'], { type: 'currency' });
      currencyList = Intl.supportedValuesOf('currency').map((c) => [c, names.of(c) ?? c]);
    } catch {
      currencyList = noList;
    }
  }
  return currencyList;
}
const never = () => () => {};

/** A currency, found by code or by name. Any three-letter code is accepted. */
export function CurrencyBox({
  name,
  code,
  onCode,
  inline = false,
}: {
  name: string;
  code: string;
  onCode: (code: string) => void;
  /** Label beside a short box, for the corner of a panel. */
  inline?: boolean;
}) {
  const id = useId();
  const list = useSyncExternalStore(never, readCurrencies, () => noList);
  const [draft, setDraft] = useState<string | null>(null);

  /** A code, a full name, or enough of a name to mean one currency. */
  const find = (text: string): string | null => {
    const s = text.trim().toLowerCase();
    if (/^[a-z]{3}$/.test(s)) return s.toUpperCase();
    if (!s) return null;
    const exact = list.find(([, name]) => name.toLowerCase() === s);
    if (exact) return exact[0];
    const some = list.filter(([, name]) => name.toLowerCase().includes(s));
    return some.length === 1 ? some[0][0] : null;
  };

  return (
    <div className={inline ? 'flex items-center gap-2' : 'min-w-0'}>
      <label htmlFor={id} className={inline ? 'text-[0.85rem] text-ink-2' : labelText}>
        {name}
      </label>
      <input
        id={id}
        className={`${field} border-line font-semibold ${inline ? '!h-11 !w-28' : 'mt-1.5'}`}
        list={`${id}-l`}
        autoComplete="off"
        spellCheck={false}
        value={draft ?? code}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setDraft(e.target.value);
          const next = /^[A-Za-z]{3}$/.test(e.target.value.trim()) ? find(e.target.value) : null;
          if (next) onCode(next);
        }}
        onBlur={() => {
          const next = draft === null ? null : find(draft);
          if (next && next !== code) onCode(next);
          setDraft(null);
        }}
        aria-describedby={`${id}-h`}
      />
      <span id={`${id}-h`} className="sr-only">
        Search by name or three-letter code.
      </span>
      <datalist id={`${id}-l`}>
        {list.map(([c, name]) => (
          <option key={c} value={c}>
            {name}
          </option>
        ))}
      </datalist>
    </div>
  );
}

/* ------------------------------------------------------------- people and lists */

export const MAX_PEOPLE = 20;
export const without = <T,>(list: T[], i: number) => list.filter((_, j) => j !== i);
export const at = <T,>(list: T[], i: number, patch: Partial<T>) =>
  list.map((x, j) => (j === i ? { ...x, ...patch } : x));
/** Sets one text in a list, filling any gap before it. */
export const textAt = (list: string[], i: number, v: string) =>
  Array.from({ length: Math.max(list.length, i + 1) }, (_, j) => (j === i ? v : (list[j] ?? '')));

export function Remove({ what, onClick }: { what: string; onClick: () => void }) {
  return (
    <button type="button" className="calc-remove" aria-label={`Remove ${what}`} onClick={onClick}>
      <Close className="h-4 w-4" />
    </button>
  );
}

export function Add({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button type="button" className={`${quiet} mt-3`} onClick={onClick} disabled={disabled}>
      <span aria-hidden="true">+</span> {children}
    </button>
  );
}

/** Names in compact rows, with an optional box beside each. */
export function PeopleRows({
  legend,
  names,
  onName,
  onAdd,
  onRemove,
  min = 2,
  value,
}: {
  legend: string;
  names: string[];
  onName: (next: string[]) => void;
  onAdd: () => void;
  onRemove: (i: number) => void;
  min?: number;
  /** Draws the box beside a name. */
  value?: (i: number, name: string) => React.ReactNode;
}) {
  return (
    <fieldset className="mt-5 min-w-0">
      <legend className={labelText}>{legend}</legend>
      <ul className="mt-2 space-y-2">
        {names.map((n, i) => (
          <li key={i} className="flex items-start gap-2">
            <Text
              className="flex-1"
              hideLabel
              name={`Name of person ${i + 1}`}
              text={n}
              onText={(v) => onName(textAt(names, i, v))}
            />
            {value ? (
              <div className="w-[6.5rem] shrink-0 min-[380px]:w-[8.5rem]">
                {value(i, n.trim() || `Person ${i + 1}`)}
              </div>
            ) : null}
            {names.length > min ? (
              <Remove what={n.trim() || `person ${i + 1}`} onClick={() => onRemove(i)} />
            ) : null}
          </li>
        ))}
      </ul>
      <Add onClick={onAdd} disabled={names.length >= MAX_PEOPLE}>
        Add person
      </Add>
    </fieldset>
  );
}

/** Tick-boxes, one per person. */
export function Checks({
  legend,
  names,
  checked,
  onChange,
}: {
  legend: string;
  names: string[];
  checked: boolean[];
  onChange: (next: boolean[]) => void;
}) {
  return (
    <fieldset className="mt-2 min-w-0">
      <legend className={hintText}>{legend}</legend>
      <div className="flex flex-wrap gap-x-4">
        {names.map((n, i) => (
          <label key={i} className="flex min-h-11 items-center gap-2 text-[0.92rem] text-ink">
            <input
              type="checkbox"
              className="h-5 w-5 accent-[var(--w-accent)]"
              checked={checked[i] ?? false}
              onChange={(e) =>
                onChange(names.map((_, j) => (j === i ? e.target.checked : (checked[j] ?? false))))
              }
            />
            <bdi className="break-words">{n.trim() || `Person ${i + 1}`}</bdi>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** One entry of a list: an expense, a debt, a family. */
export function Entry({
  what,
  onRemove,
  children,
}: {
  what: string;
  /** Left out for the last entry, which cannot go. */
  onRemove?: () => void;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-start gap-1 rounded-[14px] border border-line p-3">
      <div className="min-w-0 flex-1">{children}</div>
      {onRemove ? <Remove what={what} onClick={onRemove} /> : null}
    </li>
  );
}

/* ------------------------------------------------------------------------ layout */

/** The panel people type in, with its heading and Reset. */
export function InputPanel({
  title,
  icon,
  currency,
  children,
}: {
  title: string;
  icon?: React.ReactNode;
  /** Shown as a small box in the corner, for the tools with one currency. */
  currency?: { code: string; onCode: (code: string) => void };
  children: React.ReactNode;
}) {
  const { note, canUndo, undo, reset, sample } = useCalc<object>();
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  // Removing the last row takes the focused button with it; hand focus to Undo, not to the page.
  useEffect(() => {
    if (canUndo && document.activeElement === document.body) {
      back.current?.focus({ preventScroll: true });
    }
  }, [canUndo, note]);
  return (
    <section
      ref={panel}
      tabIndex={-1}
      aria-labelledby={id}
      className="calc-panel min-w-0 p-4 outline-none sm:p-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 id={id} className={headingText}>
          {icon}
          {title}
        </h2>
        <div className="flex items-center gap-1">
          {currency ? <CurrencyBox inline name="Currency" {...currency} /> : null}
          <button
            type="button"
            className="-me-2 h-11 rounded-md px-2 text-sm font-medium text-blue hover:underline"
            onClick={reset}
          >
            Reset
          </button>
        </div>
      </div>
      <p className={`${hintText} mt-1 flex min-h-6 flex-wrap items-center gap-x-2`}>
        <span>{note || (sample ? 'Sample numbers. Type over them with yours.' : '')}</span>
        {canUndo ? (
          <button
            ref={back}
            type="button"
            className="-my-2.5 min-h-11 rounded-md px-1 font-semibold text-blue underline underline-offset-4"
            onClick={() => {
              undo();
              panel.current!.focus({ preventScroll: true });
            }}
          >
            Undo
          </button>
        ) : null}
      </p>
      <div className="mt-2">{children}</div>
    </section>
  );
}

/** Inputs beside the answer on a wide screen, above it on a narrow one. */
export function CalcLayout({
  children,
  full = false,
}: {
  children: React.ReactNode;
  /** One column, for tools whose answer needs the whole width. */
  full?: boolean;
}) {
  return (
    <div>
      <div
        className={
          full
            ? 'grid gap-4 min-[801px]:gap-6'
            : 'grid gap-4 min-[801px]:grid-cols-[1.45fr_1fr] min-[801px]:gap-6'
        }
      >
        {children}
      </div>
      <p className="mt-4 flex items-center justify-center gap-2 text-[0.85rem] text-ink-2">
        <Lock className="h-4 w-4 shrink-0" /> Your numbers stay on this device.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------------ result */

const COLORS = [1, 2, 3, 4, 5, 6].map((n) => `var(--calc-${n})`);

export function Rows({ section }: { section: Section }) {
  const parts = section.rows.filter((r) => r.part);
  const total = parts.reduce((a, r) => a + r.part!, 0);
  // One stacked bar while every part can have its own colour, a thin bar per row after that.
  const stacked = parts.length > 1 && section.rows.length <= COLORS.length;
  const thin = parts.length > 1 && !stacked;
  return (
    <section className="mt-5">
      <h3 className="text-[1rem] font-semibold text-ink">{section.title}</h3>
      {stacked ? (
        <div
          aria-hidden="true"
          className="mt-2.5 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-chip"
        >
          {section.rows.map((r, i) =>
            r.part ? (
              <span
                key={i}
                className="calc-part"
                style={{ flex: `${r.part} 1 0`, background: COLORS[i] }}
              />
            ) : null,
          )}
        </div>
      ) : null}
      <dl className="mt-2.5 space-y-2">
        {section.rows.map((r, i) => (
          <div
            key={i}
            className={`flex flex-wrap items-baseline justify-between gap-x-3 text-[0.95rem] ${thin ? 'calc-thin' : ''}`}
            style={
              thin && r.part !== undefined
                ? ({ '--part': `${(r.part / total) * 100}%` } as React.CSSProperties)
                : undefined
            }
          >
            <dt className="flex min-w-0 items-baseline gap-2 break-words text-ink">
              {stacked && r.part !== undefined ? (
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: COLORS[i] }}
                />
              ) : null}
              <bdi className="min-w-0 break-words">{r.k}</bdi>
            </dt>
            <dd className="ms-auto min-w-0 text-end font-semibold break-words tabular-nums text-ink">
              <bdi>{r.v}</bdi>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The big number, sized so a long one still fits. */
export function Hero({
  id,
  label,
  value,
  sub,
  valueRef,
}: {
  id: string;
  label: string;
  value: string | null;
  sub?: string;
  valueRef: React.Ref<HTMLParagraphElement>;
}) {
  const text = value ?? '—';
  const size =
    text.length > 16 ? 'text-[1.4rem]' : text.length > 9 ? 'text-[2.2rem]' : 'text-[3.5rem]';
  return (
    <div className="rounded-[16px] bg-[var(--calc-summary)] px-4 py-4 sm:px-5">
      <h2 id={id} className="text-[1rem] font-semibold break-words text-ink">
        <bdi>{label}</bdi>
      </h2>
      <p
        ref={valueRef}
        className={`${size} mt-1 leading-[1.1] font-bold tracking-[-0.03em] break-words tabular-nums text-blue`}
      >
        <bdi>{text}</bdi>
      </p>
      {sub ? <p className="mt-1.5 text-[0.9rem] break-words text-ink-2">{sub}</p> : null}
    </div>
  );
}

/** Keeps the answer in reach on a phone while the big number is still further down the page. */
function PhoneBar({
  label,
  value,
  amount,
  panel,
}: {
  label: string;
  value: string | null;
  /** The big number. */
  amount: React.RefObject<HTMLElement | null>;
  panel: React.RefObject<HTMLElement | null>;
}) {
  const [below, setBelow] = useState(false);
  useEffect(() => {
    const seen = new IntersectionObserver(
      ([e]) => setBelow(e.intersectionRatio < 1),
      // The top edge is far above the screen, so everything already scrolled past counts as seen
      // and a jump from the page end back to the top still fires.
      { threshold: 1, rootMargin: '1000000px 0px 0px 0px' },
    );
    seen.observe(amount.current!);
    return () => seen.disconnect();
  }, [amount]);
  if (!below) return null;
  return (
    <div className="calc-bar fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] shadow-[0_-6px_20px_rgb(10_50_110/0.12)] min-[801px]:hidden">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0">
          <span className="block truncate text-[0.78rem] text-ink-2">
            <bdi>{label}</bdi>
          </span>
          <span className="block truncate text-[1.25rem] leading-tight font-bold tabular-nums text-blue">
            <bdi>{value ?? '—'}</bdi>
          </span>
        </p>
        <button
          type="button"
          className={`${primary} shrink-0`}
          onClick={() => {
            panel.current!.scrollIntoView({ block: 'start' });
            panel.current!.focus({ preventScroll: true });
          }}
        >
          View breakdown
        </button>
      </div>
    </div>
  );
}

/** Prints the message alone, from a throwaway frame, so the page around it stays out. */
function printText(text: string) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
  document.body.append(frame);
  const doc = frame.contentDocument!;
  const pre = doc.createElement('pre');
  pre.style.cssText = 'font:16px/1.6 system-ui,sans-serif;white-space:pre-wrap';
  pre.textContent = text;
  doc.body.append(pre);
  frame.contentWindow!.addEventListener('afterprint', () => frame.remove());
  frame.contentWindow!.focus();
  frame.contentWindow!.print();
}

/** Copy and Share for a text message, with the exact message on show before anything leaves. */
function SendResult({
  message,
  title,
  hint,
}: {
  /** Empty while there is no answer. */
  message: string;
  title: string;
  hint: string;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const [status, setStatus] = useState('');
  const [canShare, setCanShare] = useState(false);

  const openPreview = (text = '') => {
    setCanShare(typeof navigator.share === 'function');
    setStatus(text);
    if (!dialog.current!.open) dialog.current!.showModal();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setStatus('Copied.');
    } catch {
      openPreview('Copying was blocked. The message is selected, so you can copy it yourself.');
      box.current!.focus();
      box.current!.select();
    }
  };
  const share = async () => {
    try {
      await navigator.share({ text: message });
      setStatus('');
    } catch (e) {
      // Closing the share sheet is a choice, not a failure.
      if ((e as Error).name !== 'AbortError') setStatus('Sharing did not work. Try Copy.');
    }
  };

  return (
    <>
      <div className="flex gap-2 pt-5">
        <button
          type="button"
          className={`${primary} flex-1`}
          disabled={!message}
          onClick={() => openPreview()}
        >
          <Share className="h-5 w-5" /> Share breakdown
        </button>
        <button type="button" className={quiet} disabled={!message} onClick={copy}>
          <Copy className="h-5 w-5" /> Copy
        </button>
      </div>
      <p role="status" className="mt-2 min-h-5 text-center text-[0.8rem] text-ink-2">
        {status}
      </p>
      <dialog
        ref={dialog}
        aria-labelledby={id}
        onClose={() => setStatus('')}
        className="calc-dialog m-auto w-[min(30rem,92vw)] rounded-[20px] border border-line bg-surface p-5 text-ink"
      >
        <h2 id={id} className="text-[1.2rem] font-semibold">
          {title}
        </h2>
        <p className={`${hintText} mt-1`}>{hint}</p>
        <textarea
          ref={box}
          readOnly
          dir="auto"
          rows={12}
          aria-label="Message"
          value={message}
          className="mt-3 w-full resize-none rounded-[12px] border border-line bg-paper p-3 text-[1rem] leading-relaxed text-ink"
        />
        <p role="status" className="min-h-5 text-[0.85rem] text-ink-2">
          {status}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {canShare ? (
            <button type="button" className={primary} onClick={share}>
              <Share className="h-5 w-5" /> Share
            </button>
          ) : null}
          <button type="button" className={canShare ? quiet : primary} onClick={copy}>
            <Copy className="h-5 w-5" /> Copy
          </button>
          <button type="button" className={quiet} onClick={() => printText(message)}>
            Print
          </button>
          <button
            type="button"
            className={`${quiet} ms-auto`}
            onClick={() => dialog.current!.close()}
          >
            Close
          </button>
        </div>
      </dialog>
    </>
  );
}

const SHARE_HINT =
  'This is exactly what is copied or shared. It leaves this device only if you send it.';

/** The answer: the big number, what it is made of, and ways to send it. */
export function ResultPanel({
  o,
  from,
  title = 'Message to share',
  hint = SHARE_HINT,
  children,
}: {
  o: Outcome;
  /** The tool's name, for the last line of the message. Left out if the message has its own. */
  from?: string;
  title?: string;
  hint?: string;
  /** Extra actions or a preview, under the breakdown. */
  children?: React.ReactNode;
}) {
  const { note } = useCalc<object>();
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const amount = useRef<HTMLParagraphElement>(null);
  const [fits, setFits] = useState(false);
  // Follows the page on a wide screen, but only when all of it is on screen at once.
  useEffect(() => {
    const check = () => setFits(panel.current!.offsetHeight <= window.innerHeight - 32);
    const size = new ResizeObserver(check);
    size.observe(panel.current!);
    window.addEventListener('resize', check);
    return () => {
      size.disconnect();
      window.removeEventListener('resize', check);
    };
  }, []);
  const message = o.share
    ? [...o.share, ...(from ? ['', `Worked out with the Waves ${from.toLowerCase()}.`] : [])].join(
        '\n',
      )
    : '';
  return (
    <section
      ref={panel}
      tabIndex={-1}
      aria-labelledby={id}
      className={`calc-panel min-w-0 scroll-mt-4 self-start p-4 outline-none sm:p-7 ${fits ? 'min-[801px]:sticky min-[801px]:top-4' : ''}`}
    >
      <Hero id={id} label={o.label} value={o.value} sub={o.sub} valueRef={amount} />
      {o.note ? (
        <p className="mt-3 text-[0.9rem] leading-relaxed break-words text-ink-2">{o.note}</p>
      ) : null}
      {o.sections.map((x) => (
        <Rows key={x.title} section={x} />
      ))}
      {children}
      <SendResult message={message} title={title} hint={hint} />
      {/* The one place a changed answer is read out. */}
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {note ? `${note} ` : ''}
        {o.value === null
          ? `No answer yet. ${o.note ?? ''}`
          : `${o.label}: ${o.value}. ${o.sub ?? ''}`}
      </p>
      <PhoneBar label={o.label} value={o.value} amount={amount} panel={panel} />
    </section>
  );
}

/** Fills in the calculator from a worked example. What was typed can be put back with Undo. */
export function UseExample({
  state,
  title,
  className = '',
}: {
  state: object;
  title: string;
  className?: string;
}) {
  const { replace } = useCalc<object>();
  return (
    <button
      type="button"
      className={`min-h-11 rounded-md px-2 text-[0.9rem] font-semibold whitespace-nowrap text-blue underline underline-offset-4 ${className}`}
      aria-label={`Use example: ${title}`}
      onClick={() => {
        replace(state, `Example filled in: ${title}.`, true);
        document.getElementById('calculator')!.scrollIntoView({ block: 'start' });
      }}
    >
      Use example
    </button>
  );
}
