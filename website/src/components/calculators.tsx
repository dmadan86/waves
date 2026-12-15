'use client';

import { useId, useState } from 'react';

import {
  currencyDigits,
  formatMinor,
  parseMinor,
  parsePercent,
  restaurantSplitByFood,
  restaurantTotals,
  settle,
  splitEqual,
  splitExact,
  splitItems,
  splitPercent,
  splitWeighted,
  tripNet,
} from '@/lib/split-math';
import {
  CLAIM_CHANCE,
  CONDITION_FACTOR,
  FURNITURE_LIFE,
  STAY_ROOM,
  TYPICAL_CLAIM_SHARE,
  contentsInsurance,
  furniturePrice,
  guestContribution,
  noiseCost,
  type ClaimChance,
  type Condition,
  type FurnitureType,
  type StayRoom,
} from '@/lib/home-math';

/* Everything here runs in the browser. Nothing is sent, saved or tracked. */

const input =
  'h-11 w-full min-w-0 rounded-md border border-line bg-paper px-3 text-[0.95rem] text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent';
const label = 'text-[0.8rem] font-medium text-ink-2';
const panel = 'rounded-xl bg-surface p-4 shadow-[var(--w-shadow-sm)] sm:p-5';
const btn =
  'inline-flex h-10 items-center justify-center rounded-md border border-line bg-paper px-4 text-sm font-medium text-ink hover:bg-chip disabled:opacity-40';
const MAX_PEOPLE = 20;

const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'AED', 'AUD', 'CAD', 'JPY', 'SGD', 'NZD', 'CHF'];

function useCurrency() {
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

function Money({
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

function Choice<T extends string>({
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

function Results({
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
function usePeople(initial: number, min = 2) {
  const [names, setNames] = useState(Array.from({ length: initial }, (_, i) => `Person ${i + 1}`));
  return { names, setNames, min };
}
type People = ReturnType<typeof usePeople>;

function PeopleButtons({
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

function NameInput({ people, i }: { people: People; i: number }) {
  return (
    <input
      aria-label={`Name of person ${i + 1}`}
      className={input}
      value={people.names[i]}
      onChange={(e) => people.setNames(people.names.map((n, j) => (j === i ? e.target.value : n)))}
    />
  );
}

const nameOf = (people: People, i: number) => people.names[i].trim() || `Person ${i + 1}`;

/** Per-person rows: the name, plus an optional value box in the same row. */
function PersonRows({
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
function PeopleChecks({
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
function ListButtons({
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
function shareRows(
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
function HowToSplit<T extends string>(props: {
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

/* ------------------------------------------------------------------ split a bill */

type BillMode = 'equal' | 'amounts' | 'shares' | 'percent' | 'items';
type Item = { amount: string; people: boolean[] };

const VALUE_HINT = { amounts: 'Amount', shares: '1', percent: '%' } as const;

export function SplitBillCalculator() {
  const cur = useCurrency();
  const people = usePeople(3);
  const [total, setTotal] = useState('100');
  const [mode, setMode] = useState<BillMode>('equal');
  const [vals, setVals] = useState<string[]>([]);
  const [items, setItems] = useState<Item[]>([{ amount: '', people: [true, true, true] }]);
  const n = people.names.length;
  const val = (i: number) => vals[i] ?? (mode === 'shares' ? '1' : '');
  const perPerson = mode === 'amounts' || mode === 'shares' || mode === 'percent';

  const totalMinor = parseMinor(total, cur.digits);
  let shares: number[] | null = null;
  let note: string | undefined;

  if (mode === 'items') {
    const parsed = items.map((it) => ({
      amount: parseMinor(it.amount, cur.digits) ?? 0,
      people: it.people.flatMap((on, i) => (on && i < n ? [i] : [])),
    }));
    if (parsed.some((p) => p.amount > 0 && !p.people.length)) {
      note = 'Tick at least one person for every item.';
    } else {
      shares = splitItems(n, parsed);
    }
  } else if (totalMinor === null) {
    note = 'Enter the bill total.';
  } else if (mode === 'equal') {
    shares = splitEqual(totalMinor, n);
  } else if (mode === 'amounts') {
    const r = splitExact(
      totalMinor,
      people.names.map((_, i) => parseMinor(val(i), cur.digits) ?? 0),
    );
    if (r.diff === 0) shares = r.shares;
    else
      note =
        r.diff > 0
          ? `${cur.fmt(r.diff)} is still not assigned to anyone.`
          : `The amounts are ${cur.fmt(-r.diff)} over the total.`;
  } else if (mode === 'shares') {
    const w = people.names.map((_, i) => parseMinor(val(i), 2) ?? 0);
    if (w.every((x) => x === 0)) note = 'Give at least one person a share.';
    else shares = splitWeighted(totalMinor, w);
  } else {
    const bp = people.names.map((_, i) => parsePercent(val(i)) ?? 0);
    shares = splitPercent(totalMinor, bp);
    if (!shares) {
      const sum = bp.reduce((a, b) => a + b, 0);
      note = `Percentages add up to ${formatMinor(sum, 2)}%. They must make exactly 100%.`;
    }
  }

  const setItem = (k: number, patch: Partial<Item>) =>
    setItems(items.map((it, j) => (j === k ? { ...it, ...patch } : it)));

  return (
    <div>
      <div className={panel}>
        <div className="grid gap-3 sm:grid-cols-2">
          {cur.field}
          {mode !== 'items' ? (
            <Money text={total} onText={setTotal} name="Bill total" digits={cur.digits} />
          ) : null}
        </div>
        <HowToSplit
          value={mode}
          onChange={setMode}
          options={[
            ['equal', 'Equally'],
            ['amounts', 'By amounts'],
            ['shares', 'By shares'],
            ['percent', 'By percent'],
            ['items', 'Item by item'],
          ]}
        />
        <PersonRows
          people={people}
          value={perPerson ? val : undefined}
          onValue={setVals}
          what={perPerson ? mode : undefined}
          placeholder={perPerson ? VALUE_HINT[mode] : undefined}
        />
        <PeopleButtons
          people={people}
          onAdd={() => setItems(items.map((it) => ({ ...it, people: [...it.people, true] })))}
          onRemove={(i) =>
            setItems(items.map((it) => ({ ...it, people: it.people.filter((_, j) => j !== i) })))
          }
        />
        {mode === 'items' ? (
          <div className="mt-5">
            <p className={label}>Items (each is split equally among the people ticked)</p>
            <ul className="mt-2 space-y-3">
              {items.map((it, k) => (
                <li key={k} className="rounded-lg border border-line p-3">
                  <Money
                    text={it.amount}
                    onText={(v) => setItem(k, { amount: v })}
                    name={`Item ${k + 1} price`}
                    digits={cur.digits}
                  />
                  <PeopleChecks
                    people={people}
                    checked={(i) => it.people[i] ?? false}
                    onChange={(next) => setItem(k, { people: next })}
                  />
                </li>
              ))}
            </ul>
            <ListButtons
              noun="item"
              count={items.length}
              onAdd={() =>
                setItems([...items, { amount: '', people: people.names.map(() => true) }])
              }
              onRemove={() => setItems(items.slice(0, -1))}
            />
          </div>
        ) : null}
      </div>
      <Results note={note} rows={shares ? shareRows(people, shares, cur.fmt) : []} />
    </div>
  );
}

/* ------------------------------------------------------------------ rent */

export function RentSplitCalculator() {
  const cur = useCurrency();
  const people = usePeople(3);
  const [rent, setRent] = useState('2400');
  const [mode, setMode] = useState<'equal' | 'size'>('equal');
  const [sizes, setSizes] = useState<string[]>([]);
  const size = (i: number) => sizes[i] ?? '';
  const total = parseMinor(rent, cur.digits);

  let shares: number[] | null = null;
  let note: string | undefined;
  if (total === null) note = 'Enter the monthly rent.';
  else if (mode === 'equal') shares = splitEqual(total, people.names.length);
  else {
    const w = people.names.map((_, i) => parseMinor(size(i), 2) ?? 0);
    if (w.some((x) => x === 0)) note = 'Enter a room size for everyone.';
    else shares = splitWeighted(total, w);
  }

  return (
    <div>
      <div className={panel}>
        <div className="grid gap-3 sm:grid-cols-2">
          {cur.field}
          <Money text={rent} onText={setRent} name="Total rent per month" digits={cur.digits} />
        </div>
        <HowToSplit
          value={mode}
          onChange={setMode}
          options={[
            ['equal', 'Equally'],
            ['size', 'By room size'],
          ]}
        />
        <PersonRows
          people={people}
          value={mode === 'size' ? size : undefined}
          onValue={setSizes}
          what="room size"
          placeholder="Size"
        />
        {mode === 'size' ? (
          <p className="mt-2 text-[0.8rem] text-ink-3">
            Use any unit (square feet or square metres), as long as it is the same for every room.
          </p>
        ) : null}
        <PeopleButtons people={people} />
      </div>
      <Results note={note} rows={shares ? shareRows(people, shares, cur.fmt) : []} />
    </div>
  );
}

/* ------------------------------------------------------------------ trip */

type Spend = { what: string; amount: string; paidBy: number; among: boolean[] };

export function TripExpenseCalculator() {
  const cur = useCurrency();
  const people = usePeople(3);
  const [spends, setSpends] = useState<Spend[]>([
    { what: 'Hotel', amount: '', paidBy: 0, among: [true, true, true] },
  ]);
  const n = people.names.length;
  const set = (k: number, patch: Partial<Spend>) =>
    setSpends(spends.map((s, j) => (j === k ? { ...s, ...patch } : s)));

  const parsed = spends.map((s) => ({
    paidBy: s.paidBy,
    amount: parseMinor(s.amount, cur.digits) ?? 0,
    among: s.among.flatMap((on, i) => (on && i < n ? [i] : [])),
  }));
  const valid = parsed.filter((p) => p.amount > 0 && p.among.length > 0 && p.paidBy < n);
  const net = tripNet(n, valid);
  const pays = settle(net);
  const spent = valid.reduce((a, p) => a + p.amount, 0);

  return (
    <div>
      <div className={panel}>
        {cur.field}
        <p className={`${label} mt-4`}>Who is on the trip</p>
        <PersonRows people={people} />
        <PeopleButtons
          people={people}
          onAdd={() => setSpends(spends.map((s) => ({ ...s, among: [...s.among, true] })))}
          onRemove={(i) =>
            setSpends(
              spends.map((s) => ({
                ...s,
                paidBy: Math.min(s.paidBy, i - 1),
                among: s.among.filter((_, j) => j !== i),
              })),
            )
          }
        />
        <p className={`${label} mt-5`}>Who paid what</p>
        <ul className="mt-1 space-y-3">
          {spends.map((s, k) => (
            <li key={k} className="rounded-lg border border-line p-3">
              <div className="grid gap-2 sm:grid-cols-3">
                <label className="block">
                  <span className={label}>What for</span>
                  <input
                    className={`${input} mt-1`}
                    value={s.what}
                    onChange={(e) => set(k, { what: e.target.value })}
                  />
                </label>
                <Money
                  text={s.amount}
                  onText={(v) => set(k, { amount: v })}
                  name="Amount"
                  digits={cur.digits}
                />
                <label className="block">
                  <span className={label}>Paid by</span>
                  <select
                    className={`${input} mt-1`}
                    value={s.paidBy}
                    onChange={(e) => set(k, { paidBy: Number(e.target.value) })}
                  >
                    {people.names.map((_, i) => (
                      <option key={i} value={i}>
                        {nameOf(people, i)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <PeopleChecks
                people={people}
                checked={(i) => s.among[i] ?? false}
                onChange={(next) => set(k, { among: next })}
              />
            </li>
          ))}
        </ul>
        <ListButtons
          noun="expense"
          count={spends.length}
          onAdd={() =>
            setSpends([
              ...spends,
              { what: '', amount: '', paidBy: 0, among: people.names.map(() => true) },
            ])
          }
          onRemove={() => setSpends(spends.slice(0, -1))}
        />
      </div>
      <Results
        note={
          spent === 0
            ? 'Add what each person paid to see who owes whom.'
            : pays.length
              ? `Total spent ${cur.fmt(spent)}. This list settles everyone:`
              : `Total spent ${cur.fmt(spent)}. Everyone is already even.`
        }
        rows={pays.map((p): [string, string] => [
          `${nameOf(people, p.from)} pays ${nameOf(people, p.to)}`,
          cur.fmt(p.amount),
        ])}
      />
      {spent > 0 ? (
        <Results
          title="Balance per person"
          rows={net.map((v, i): [string, string] => [
            nameOf(people, i),
            v === 0 ? 'even' : v > 0 ? `is owed ${cur.fmt(v)}` : `owes ${cur.fmt(-v)}`,
          ])}
        />
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ restaurant */

export function RestaurantBillCalculator() {
  const cur = useCurrency();
  const people = usePeople(2, 1);
  const [food, setFood] = useState('80');
  const [taxMode, setTaxMode] = useState<'percent' | 'amount'>('percent');
  const [tax, setTax] = useState('8');
  const [tip, setTip] = useState('18');
  const [tipOn, setTipOn] = useState<'pre' | 'post'>('pre');
  const [mode, setMode] = useState<'equal' | 'food'>('equal');
  const [foods, setFoods] = useState<string[]>([]);
  const own = (i: number) => foods[i] ?? '';

  const subtotal = parseMinor(food, cur.digits);
  const taxBp = parsePercent(tax) ?? 0;
  const taxMinor = taxMode === 'amount' ? (parseMinor(tax, cur.digits) ?? 0) : undefined;
  const tipBp = parsePercent(tip) ?? 0;
  const t =
    subtotal === null
      ? null
      : restaurantTotals({ subtotal, taxBp, tipBp, tipOnTotal: tipOn === 'post', taxMinor });

  let shares: number[] | null = null;
  let note: string | undefined;
  if (!t) note = 'Enter the food and drink total before tax.';
  else if (mode === 'equal') shares = splitEqual(t.total, people.names.length);
  else {
    const f = people.names.map((_, i) => parseMinor(own(i), cur.digits) ?? 0);
    const sum = f.reduce((a, b) => a + b, 0);
    if (sum !== subtotal)
      note = `Each person's own food must add up to ${cur.fmt(subtotal ?? 0)} (now ${cur.fmt(sum)}).`;
    else shares = restaurantSplitByFood(f, t.tax + t.tip);
  }

  return (
    <div>
      <div className={panel}>
        <div className="grid gap-3 sm:grid-cols-2">
          {cur.field}
          <Money
            text={food}
            onText={setFood}
            name="Food and drink, before tax"
            digits={cur.digits}
          />
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <Choice
              name="Tax entered as"
              value={taxMode}
              onChange={setTaxMode}
              options={[
                ['percent', 'Tax %'],
                ['amount', 'Tax amount'],
              ]}
            />
            <input
              aria-label={taxMode === 'percent' ? 'Tax percent' : 'Tax amount'}
              className={`${input} mt-2`}
              inputMode="decimal"
              value={tax}
              onChange={(e) => setTax(e.target.value)}
            />
          </div>
          <div>
            <Choice
              name="Tip calculated on"
              value={tipOn}
              onChange={setTipOn}
              options={[
                ['pre', 'Tip on pre-tax'],
                ['post', 'Tip on total'],
              ]}
            />
            <input
              aria-label="Tip percent"
              className={`${input} mt-2`}
              inputMode="decimal"
              value={tip}
              onChange={(e) => setTip(e.target.value)}
              placeholder="Tip %"
            />
          </div>
        </div>
        <HowToSplit
          label={`Split between ${people.names.length}`}
          value={mode}
          onChange={setMode}
          options={[
            ['equal', 'Equally'],
            ['food', 'By what each ordered'],
          ]}
        />
        <PersonRows
          people={people}
          value={mode === 'food' ? own : undefined}
          onValue={setFoods}
          what="own food and drink"
          placeholder="Ordered"
        />
        <PeopleButtons people={people} />
      </div>
      {t ? (
        <Results
          title="Bill"
          rows={[
            ['Food and drink', cur.fmt(subtotal ?? 0)],
            ['Tax', cur.fmt(t.tax)],
            ['Tip', cur.fmt(t.tip)],
            ['Total', cur.fmt(t.total)],
          ]}
        />
      ) : null}
      <Results note={note} rows={shares ? shareRows(people, shares, cur.fmt) : []} />
    </div>
  );
}

/* ------------------------------------------------------- household checks */

/** A plain number (years, nights, hours) from text; null when empty or invalid. */
const num = (t: string) => {
  const v = parseMinor(t, 2);
  return v === null ? null : v / 100;
};

function Count({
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

export function UsedFurnitureCalculator() {
  const cur = useCurrency();
  const [price, setPrice] = useState('800');
  const [age, setAge] = useState('3');
  const [type, setType] = useState<FurnitureType>('sofa');
  const [cond, setCond] = useState<Condition>('good');
  const paid = parseMinor(price, cur.digits);
  const years = num(age);
  const r =
    paid !== null && paid > 0 && years !== null ? furniturePrice(paid, years, type, cond) : null;
  return (
    <div>
      <div className={panel}>
        <div className="grid gap-3 sm:grid-cols-3">
          {cur.field}
          <Money text={price} onText={setPrice} name="Price paid new" digits={cur.digits} />
          <Count text={age} onText={setAge} name="Age in years" />
        </div>
        <p className={`${label} mt-4`}>Item type</p>
        <Choice
          name="Item type"
          value={type}
          onChange={setType}
          options={(Object.keys(FURNITURE_LIFE) as FurnitureType[]).map((k) => [
            k,
            `${FURNITURE_LIFE[k].label} (${FURNITURE_LIFE[k].years} yr)`,
          ])}
        />
        <p className={`${label} mt-4`}>Condition</p>
        <Choice
          name="Condition"
          value={cond}
          onChange={setCond}
          options={[
            ['new', 'Like new'],
            ['good', 'Good'],
            ['fair', 'Fair'],
            ['worn', 'Worn'],
          ]}
        />
      </div>
      <Results
        title="Fair price"
        note={r ? undefined : 'Enter the price paid new and the age.'}
        rows={
          r && paid !== null
            ? [
                ['Fair price range', `${cur.fmt(r.low)} to ${cur.fmt(r.high)}`],
                ['Middle of the range', cur.fmt(r.fair)],
                ['Typical lifespan', `${r.life} years`],
                ['Life left (straight line)', `${Math.round(r.remaining * 100)}%`],
                ['Condition factor', `x ${CONDITION_FACTOR[cond]}`],
                [
                  'Math',
                  `${cur.fmt(paid)} x ${Math.round(r.remaining * 100)}% x ${CONDITION_FACTOR[cond]}, at least 10%`,
                ],
              ]
            : []
        }
      />
    </div>
  );
}

export function GuestStayCalculator() {
  const cur = useCurrency();
  const [rent, setRent] = useState('1800');
  const [utilities, setUtilities] = useState('150');
  const [food, setFood] = useState('');
  const [people, setPeople] = useState('2');
  const [nights, setNights] = useState('5');
  const [room, setRoom] = useState<StayRoom>('own');
  const rentM = parseMinor(rent, cur.digits);
  const utilM = parseMinor(utilities, cur.digits);
  const foodM = food.trim() ? parseMinor(food, cur.digits) : 0;
  const n = num(nights);
  const p = num(people);
  const r =
    rentM !== null && utilM !== null && foodM !== null && n !== null && p !== null && p >= 1
      ? guestContribution({
          rent: rentM,
          utilities: utilM,
          groceriesPerDay: foodM,
          people: p,
          nights: n,
          room,
        })
      : null;
  return (
    <div>
      <div className={panel}>
        <div className="grid gap-3 sm:grid-cols-2">
          {cur.field}
          <Money
            text={rent}
            onText={setRent}
            name="Monthly rent (whole home)"
            digits={cur.digits}
          />
          <Money
            text={utilities}
            onText={setUtilities}
            name="Monthly utilities"
            digits={cur.digits}
          />
          <Money
            text={food}
            onText={setFood}
            name="Groceries per day, whole home (optional)"
            digits={cur.digits}
          />
          <Count text={people} onText={setPeople} name="People living there" />
          <Count text={nights} onText={setNights} name="Nights the guest stays" />
        </div>
        <p className={`${label} mt-4`}>Where does the guest sleep?</p>
        <Choice
          name="Where the guest sleeps"
          value={room}
          onChange={setRoom}
          options={[
            ['own', 'Own room'],
            ['shared', 'Shared room'],
            ['sofa', 'Sofa'],
          ]}
        />
        <p className="mt-2 text-[0.8rem] text-ink-3">
          The guest counts as one more person. Rent counts in full for an own room,{' '}
          {STAY_ROOM.shared * 100}% for a shared room and {STAY_ROOM.sofa * 100}% for a sofa.
        </p>
      </div>
      <Results
        title="A fair contribution"
        note={
          r
            ? 'Many hosts waive rent for a short stay, so utilities only is a friendly option.'
            : 'Enter the rent, utilities, people and nights.'
        }
        rows={
          r
            ? [
                ['Utilities share', cur.fmt(r.utilities)],
                ['Groceries share', cur.fmt(r.groceries)],
                ['Rent share', cur.fmt(r.rent)],
                ['Full contribution', cur.fmt(r.total)],
                ['Utilities (and groceries) only', cur.fmt(r.utilitiesOnly)],
              ]
            : []
        }
      />
    </div>
  );
}

export function NoisyNeighbourCalculator() {
  const cur = useCurrency();
  const [nights, setNights] = useState('3');
  const [hours, setHours] = useState('2');
  const [rate, setRate] = useState('15');
  const [months, setMonths] = useState('3');
  const rateM = parseMinor(rate, cur.digits);
  const nw = num(nights);
  const h = num(hours);
  const m = num(months);
  const r =
    rateM !== null && nw !== null && h !== null && m !== null
      ? noiseCost({ nightsPerWeek: nw, hoursPerNight: h, hourly: rateM, months: m })
      : null;
  return (
    <div>
      <div className={panel}>
        <div className="grid gap-3 sm:grid-cols-2">
          {cur.field}
          <Money
            text={rate}
            onText={setRate}
            name="Your hourly value of time"
            digits={cur.digits}
          />
          <Count text={nights} onText={setNights} name="Nights disturbed per week" />
          <Count text={hours} onText={setHours} name="Hours of sleep lost per night" />
          <Count text={months} onText={setMonths} name="Months" />
        </div>
      </div>
      <Results
        title="What the noise is costing you"
        note={
          r
            ? 'A playful estimate, not legal advice. If it is a lot, a friendly chat with the neighbour is the best first step. If that does not help, ask your landlord or building manager.'
            : 'Fill in all the boxes.'
        }
        rows={
          r
            ? [
                ['Disturbed nights', `${Math.round(r.nights)}`],
                ['Sleep lost', `${Math.round(r.hours)} hours`],
                ['Worth', cur.fmt(r.value)],
              ]
            : []
        }
      />
    </div>
  );
}

export function ContentsInsuranceCalculator() {
  const cur = useCurrency();
  const [things, setThings] = useState('8000');
  const [premium, setPremium] = useState('150');
  const [excess, setExcess] = useState('250');
  const [chance, setChance] = useState<ClaimChance>('medium');
  const t = parseMinor(things, cur.digits);
  const pr = parseMinor(premium, cur.digits);
  const ex = parseMinor(excess, cur.digits);
  const r =
    t !== null && pr !== null && ex !== null
      ? contentsInsurance({ belongings: t, premium: pr, excess: ex, chance })
      : null;
  return (
    <div>
      <div className={panel}>
        <div className="grid gap-3 sm:grid-cols-2">
          {cur.field}
          <Money
            text={things}
            onText={setThings}
            name="Value of your belongings"
            digits={cur.digits}
          />
          <Money text={premium} onText={setPremium} name="Premium per year" digits={cur.digits} />
          <Money text={excess} onText={setExcess} name="Excess (deductible)" digits={cur.digits} />
        </div>
        <p className={`${label} mt-4`}>Chance of a claim in a year</p>
        <Choice
          name="Chance of a claim"
          value={chance}
          onChange={setChance}
          options={(Object.keys(CLAIM_CHANCE) as ClaimChance[]).map((k) => [
            k,
            `${k[0].toUpperCase()}${k.slice(1)} (${CLAIM_CHANCE[k] * 100}%)`,
          ])}
        />
        <p className="mt-2 text-[0.8rem] text-ink-3">
          A typical claim is assumed to be {TYPICAL_CLAIM_SHARE * 100}% of what you own.
        </p>
      </div>
      <Results
        title="Is it worth it?"
        note={
          r
            ? `${
                r.worth
                  ? 'On these numbers the policy is expected to pay back more than it costs.'
                  : 'On these numbers the policy costs more than it is expected to pay back. It can still be worth it for peace of mind, or if a loss would be hard to cover.'
              } This is an estimate, not financial advice.`
            : 'Enter the value, premium and excess.'
        }
        rows={
          r && pr !== null
            ? [
                ['Expected loss per year, uninsured', cur.fmt(r.expectedLoss)],
                ['Expected payout per year, insured', cur.fmt(r.expectedPayout)],
                ['Premium per year', cur.fmt(pr)],
                [
                  'Break-even chance of a claim',
                  r.breakEven === null ? 'Never pays out' : `${(r.breakEven * 100).toFixed(1)}%`,
                ],
              ]
            : []
        }
      />
    </div>
  );
}
