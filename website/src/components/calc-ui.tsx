'use client';

import { useId, useState } from 'react';

import { currencyDigits, formatMinor, parseMinor } from '@/lib/split-math';

/* Form pieces shared by every calculator. Nothing here is sent, saved or tracked. */

export const input =
  'h-11 w-full min-w-0 rounded-md border border-line bg-paper px-3 text-[0.95rem] text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent';
export const label = 'text-[0.8rem] font-medium text-ink-2';
export const panel = 'rounded-xl bg-surface p-4 shadow-[var(--w-shadow-sm)] sm:p-5';
export const btn =
  'inline-flex h-10 items-center justify-center rounded-md border border-line bg-paper px-4 text-sm font-medium text-ink hover:bg-chip disabled:opacity-40';
export const MAX_PEOPLE = 20;

export const CURRENCIES = [
  'USD',
  'EUR',
  'GBP',
  'INR',
  'AED',
  'AUD',
  'CAD',
  'JPY',
  'SGD',
  'NZD',
  'CHF',
];

export function useCurrency() {
  const [code, setCode] = useState('USD');
  const clean = code.trim().toUpperCase();
  const digits = currencyDigits(clean);
  const fmt = (minor: number) => `${clean} ${formatMinor(minor, digits)}`;
  const field = (
    <label className="block">
      <span className={label}>Currency (any ISO code)</span>
      <input
        className={`${input} mt-1 uppercase`}
        list="calc-currencies"
        value={code}
        maxLength={3}
        onChange={(e) => setCode(e.target.value)}
        aria-describedby="calc-currencies-hint"
      />
      <datalist id="calc-currencies">
        {CURRENCIES.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <span id="calc-currencies-hint" className="sr-only">
        Three letters, for example USD, EUR, GBP, INR or JPY.
      </span>
    </label>
  );
  return { digits, fmt, field, code: clean };
}

export function Money({
  text,
  onText,
  name,
  digits,
}: {
  text: string;
  onText: (v: string) => void;
  name: string;
  digits: number;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className="block">
      <span className={label}>{name}</span>
      <input
        id={id}
        className={`${input} mt-1`}
        inputMode="decimal"
        value={text}
        onChange={(e) => onText(e.target.value)}
        placeholder={digits ? `0.${'0'.repeat(digits)}` : '0'}
      />
    </label>
  );
}

export function Choice<T extends string>({
  value,
  onChange,
  options,
  name,
}: {
  value: T;
  onChange: (v: T) => void;
  options: [T, string][];
  name: string;
}) {
  return (
    <div role="group" aria-label={name} className="flex flex-wrap gap-2">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={`h-10 rounded-full px-4 text-sm font-medium ${
            value === v ? 'bg-accent text-accent-ink' : 'border border-line bg-paper text-ink-2'
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function Results({
  rows,
  note,
  title = 'Result',
}: {
  rows: [string, string][];
  note?: string;
  title?: string;
}) {
  return (
    <section aria-live="polite" className={`${panel} mt-4`}>
      <h3 className="text-[0.95rem] font-semibold text-ink">{title}</h3>
      {note ? <p className="mt-2 text-[0.9rem] text-ink-2">{note}</p> : null}
      {rows.length ? (
        <ul className="mt-2 divide-y divide-line">
          {rows.map(([k, v], i) => (
            <li key={i} className="flex items-baseline justify-between gap-3 py-2 text-[0.95rem]">
              <span className="text-ink">{k}</span>
              <span className="font-semibold tabular-nums text-ink">{v}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** Names, with add and remove. Returns the list and the editor. */
export function usePeople(initial: number, min = 2) {
  const [names, setNames] = useState(Array.from({ length: initial }, (_, i) => `Person ${i + 1}`));
  return { names, setNames, min };
}
export type People = ReturnType<typeof usePeople>;

export function PeopleButtons({
  people,
  onAdd,
  onRemove,
}: {
  people: People;
  onAdd?: () => void;
  onRemove?: (i: number) => void;
}) {
  return (
    <div className="mt-3 flex gap-2">
      <button
        type="button"
        className={btn}
        disabled={people.names.length >= MAX_PEOPLE}
        onClick={() => {
          people.setNames([...people.names, `Person ${people.names.length + 1}`]);
          onAdd?.();
        }}
      >
        Add person
      </button>
      <button
        type="button"
        className={btn}
        disabled={people.names.length <= people.min}
        onClick={() => {
          people.setNames(people.names.slice(0, -1));
          onRemove?.(people.names.length - 1);
        }}
      >
        Remove last
      </button>
    </div>
  );
}

export function NameInput({ people, i }: { people: People; i: number }) {
  return (
    <input
      aria-label={`Name of person ${i + 1}`}
      className={input}
      value={people.names[i]}
      onChange={(e) => people.setNames(people.names.map((n, j) => (j === i ? e.target.value : n)))}
    />
  );
}

export const nameOf = (people: People, i: number) => people.names[i].trim() || `Person ${i + 1}`;

/** Per-person rows: the name, plus an optional value box in the same row. */
export function PersonRows({
  people,
  value,
  onValue,
  what,
  placeholder,
}: {
  people: People;
  value?: (i: number) => string;
  onValue?: (next: string[]) => void;
  what?: string;
  placeholder?: string;
}) {
  return (
    <ul className="mt-4 space-y-2">
      {people.names.map((_, i) => (
        <li key={i} className="grid grid-cols-[1fr_8rem] gap-2">
          <NameInput people={people} i={i} />
          {value && onValue ? (
            <input
              aria-label={`${nameOf(people, i)}: ${what}`}
              className={input}
              inputMode="decimal"
              value={value(i)}
              placeholder={placeholder}
              onChange={(e) => {
                const next = people.names.map((_, j) => value(j));
                next[i] = e.target.value;
                onValue(next);
              }}
            />
          ) : (
            <span />
          )}
        </li>
      ))}
    </ul>
  );
}

/** Tick-boxes, one per person. */
export function PeopleChecks({
  people,
  checked,
  onChange,
}: {
  people: People;
  checked: (i: number) => boolean;
  onChange: (next: boolean[]) => void;
}) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
      {people.names.map((_, i) => (
        <label key={i} className="flex items-center gap-1.5 text-[0.85rem] text-ink-2">
          <input
            type="checkbox"
            checked={checked(i)}
            onChange={(e) =>
              onChange(people.names.map((_, j) => (j === i ? e.target.checked : checked(j))))
            }
          />
          {nameOf(people, i)}
        </label>
      ))}
    </div>
  );
}

/** "Add" and "Remove last" for a list the calculator owns. */
export function ListButtons({
  noun,
  count,
  onAdd,
  onRemove,
}: {
  noun: string;
  count: number;
  onAdd: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="mt-3 flex gap-2">
      <button type="button" className={btn} onClick={onAdd}>
        Add {noun}
      </button>
      <button type="button" className={btn} disabled={count <= 1} onClick={onRemove}>
        Remove last
      </button>
    </div>
  );
}

/** One line per person, then the total. */
export function shareRows(
  people: People,
  shares: number[],
  fmt: (n: number) => string,
): [string, string][] {
  return [
    ...shares.map((s, i): [string, string] => [nameOf(people, i), fmt(s)]),
    ['Total', fmt(shares.reduce((a, b) => a + b, 0))],
  ];
}

/** The "How to split" label and its choice buttons. */
export function HowToSplit<T extends string>(props: {
  value: T;
  onChange: (v: T) => void;
  options: [T, string][];
  label?: string;
}) {
  return (
    <div className="mt-4">
      <p className={label}>{props.label ?? 'How to split'}</p>
      <div className="mt-1">
        <Choice name="How to split" {...props} />
      </div>
    </div>
  );
}

/** A plain number (years, nights, hours) from text; null when empty or invalid. */
export const num = (t: string) => {
  const v = parseMinor(t, 2);
  return v === null ? null : v / 100;
};

export function Count({
  text,
  onText,
  name,
}: {
  text: string;
  onText: (v: string) => void;
  name: string;
}) {
  return <Money text={text} onText={onText} name={name} digits={0} />;
}
