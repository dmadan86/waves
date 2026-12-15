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

function Results({ rows, note }: { rows: [string, string][]; note?: string }) {
  return (
    <section aria-live="polite" className={`${panel} mt-4`}>
      <h3 className="text-[0.95rem] font-semibold text-ink">Result</h3>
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

/* ------------------------------------------------------------------ split a bill */

type BillMode = 'equal' | 'amounts' | 'shares' | 'percent' | 'items';
type Item = { amount: string; people: boolean[] };

export function SplitBillCalculator() {
  const cur = useCurrency();
  const people = usePeople(3);
  const [total, setTotal] = useState('100');
  const [mode, setMode] = useState<BillMode>('equal');
  const [vals, setVals] = useState<string[]>(['', '', '']);
  const [items, setItems] = useState<Item[]>([{ amount: '', people: [true, true, true] }]);
  const n = people.names.length;
  const val = (i: number) => vals[i] ?? (mode === 'shares' ? '1' : '');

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
        <div className="mt-4">
          <p className={label}>How to split</p>
          <div className="mt-1">
            <Choice
              name="How to split"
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
          </div>
        </div>
        <ul className="mt-4 space-y-2">
          {people.names.map((_, i) => (
            <li key={i} className="grid grid-cols-[1fr_8rem] gap-2">
              <NameInput people={people} i={i} />
              {mode === 'amounts' || mode === 'shares' || mode === 'percent' ? (
                <input
                  aria-label={`${nameOf(people, i)}: ${mode === 'amounts' ? 'amount' : mode === 'shares' ? 'shares' : 'percent'}`}
                  className={input}
                  inputMode="decimal"
                  value={val(i)}
                  placeholder={mode === 'amounts' ? 'Amount' : mode === 'shares' ? '1' : '%'}
                  onChange={(e) => {
                    const next = people.names.map((_, j) => val(j));
                    next[i] = e.target.value;
                    setVals(next);
                  }}
                />
              ) : (
                <span />
              )}
            </li>
          ))}
        </ul>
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
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                    {people.names.map((_, i) => (
                      <label
                        key={i}
                        className="flex items-center gap-1.5 text-[0.85rem] text-ink-2"
                      >
                        <input
                          type="checkbox"
                          checked={it.people[i] ?? false}
                          onChange={(e) =>
                            setItem(k, {
                              people: people.names.map((_, j) =>
                                j === i ? e.target.checked : (it.people[j] ?? false),
                              ),
                            })
                          }
                        />
                        {nameOf(people, i)}
                      </label>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                className={btn}
                onClick={() =>
                  setItems([...items, { amount: '', people: people.names.map(() => true) }])
                }
              >
                Add item
              </button>
              <button
                type="button"
                className={btn}
                disabled={items.length <= 1}
                onClick={() => setItems(items.slice(0, -1))}
              >
                Remove last
              </button>
            </div>
          </div>
        ) : null}
      </div>
      <Results
        note={note}
        rows={
          shares
            ? [
                ...shares.map((s, i): [string, string] => [nameOf(people, i), cur.fmt(s)]),
                ['Total', cur.fmt(shares.reduce((a, b) => a + b, 0))],
              ]
            : []
        }
      />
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
        <div className="mt-4">
          <p className={label}>How to split</p>
          <div className="mt-1">
            <Choice
              name="How to split"
              value={mode}
              onChange={setMode}
              options={[
                ['equal', 'Equally'],
                ['size', 'By room size'],
              ]}
            />
          </div>
        </div>
        <ul className="mt-4 space-y-2">
          {people.names.map((_, i) => (
            <li key={i} className="grid grid-cols-[1fr_8rem] gap-2">
              <NameInput people={people} i={i} />
              {mode === 'size' ? (
                <input
                  aria-label={`${nameOf(people, i)}: room size`}
                  className={input}
                  inputMode="decimal"
                  placeholder="Size"
                  value={size(i)}
                  onChange={(e) => {
                    const next = people.names.map((_, j) => size(j));
                    next[i] = e.target.value;
                    setSizes(next);
                  }}
                />
              ) : (
                <span />
              )}
            </li>
          ))}
        </ul>
        {mode === 'size' ? (
          <p className="mt-2 text-[0.8rem] text-ink-3">
            Use any unit (square feet or square metres), as long as it is the same for every room.
          </p>
        ) : null}
        <PeopleButtons people={people} />
      </div>
      <Results
        note={note}
        rows={
          shares
            ? [
                ...shares.map((s, i): [string, string] => [nameOf(people, i), cur.fmt(s)]),
                ['Total', cur.fmt(shares.reduce((a, b) => a + b, 0))],
              ]
            : []
        }
      />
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
        <ul className="mt-1 space-y-2">
          {people.names.map((_, i) => (
            <li key={i}>
              <NameInput people={people} i={i} />
            </li>
          ))}
        </ul>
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
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                <span className="text-[0.8rem] text-ink-3">Shared by</span>
                {people.names.map((_, i) => (
                  <label key={i} className="flex items-center gap-1.5 text-[0.85rem] text-ink-2">
                    <input
                      type="checkbox"
                      checked={s.among[i] ?? false}
                      onChange={(e) =>
                        set(k, {
                          among: people.names.map((_, j) =>
                            j === i ? e.target.checked : (s.among[j] ?? false),
                          ),
                        })
                      }
                    />
                    {nameOf(people, i)}
                  </label>
                ))}
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            className={btn}
            onClick={() =>
              setSpends([
                ...spends,
                { what: '', amount: '', paidBy: 0, among: people.names.map(() => true) },
              ])
            }
          >
            Add expense
          </button>
          <button
            type="button"
            className={btn}
            disabled={spends.length <= 1}
            onClick={() => setSpends(spends.slice(0, -1))}
          >
            Remove last
          </button>
        </div>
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
        <section className={`${panel} mt-4`}>
          <h3 className="text-[0.95rem] font-semibold text-ink">Balance per person</h3>
          <ul className="mt-2 divide-y divide-line">
            {net.map((v, i) => (
              <li key={i} className="flex justify-between gap-3 py-2 text-[0.95rem]">
                <span className="text-ink">{nameOf(people, i)}</span>
                <span className="tabular-nums text-ink-2">
                  {v === 0 ? 'even' : v > 0 ? `is owed ${cur.fmt(v)}` : `owes ${cur.fmt(-v)}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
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
        <div className="mt-4">
          <p className={label}>Split between {people.names.length}</p>
          <div className="mt-1">
            <Choice
              name="How to split"
              value={mode}
              onChange={setMode}
              options={[
                ['equal', 'Equally'],
                ['food', 'By what each ordered'],
              ]}
            />
          </div>
        </div>
        <ul className="mt-4 space-y-2">
          {people.names.map((_, i) => (
            <li key={i} className="grid grid-cols-[1fr_8rem] gap-2">
              <NameInput people={people} i={i} />
              {mode === 'food' ? (
                <input
                  aria-label={`${nameOf(people, i)}: own food and drink`}
                  className={input}
                  inputMode="decimal"
                  placeholder="Ordered"
                  value={own(i)}
                  onChange={(e) => {
                    const next = people.names.map((_, j) => own(j));
                    next[i] = e.target.value;
                    setFoods(next);
                  }}
                />
              ) : (
                <span />
              )}
            </li>
          ))}
        </ul>
        <PeopleButtons people={people} />
      </div>
      {t ? (
        <section className={`${panel} mt-4`}>
          <h3 className="text-[0.95rem] font-semibold text-ink">Bill</h3>
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-y-1 text-[0.95rem]">
            <dt className="text-ink-2">Food and drink</dt>
            <dd className="text-right tabular-nums">{cur.fmt(subtotal ?? 0)}</dd>
            <dt className="text-ink-2">Tax</dt>
            <dd className="text-right tabular-nums">{cur.fmt(t.tax)}</dd>
            <dt className="text-ink-2">Tip</dt>
            <dd className="text-right tabular-nums">{cur.fmt(t.tip)}</dd>
            <dt className="font-semibold text-ink">Total</dt>
            <dd className="text-right font-semibold tabular-nums">{cur.fmt(t.total)}</dd>
          </dl>
        </section>
      ) : null}
      <Results
        note={note}
        rows={
          shares
            ? [
                ...shares.map((s, i): [string, string] => [nameOf(people, i), cur.fmt(s)]),
                ['Total', cur.fmt(shares.reduce((a, b) => a + b, 0))],
              ]
            : []
        }
      />
    </div>
  );
}
