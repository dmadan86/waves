'use client';

import { useRef, useState } from 'react';

import {
  Choice,
  Count,
  HowToSplit,
  ListButtons,
  Money,
  PeopleButtons,
  PersonRows,
  Results,
  btn,
  input,
  label,
  nameOf,
  num,
  panel,
  shareRows,
  useCurrency,
  usePeople,
  type People,
} from '@/components/calc-ui';
import {
  currencyDigits,
  formatMinor,
  parseMinor,
  parsePercent,
  settle,
  splitEqual,
  splitWeighted,
} from '@/lib/split-math';
import { readSplitwise, type SplitwiseBook, type SplitwiseFile } from '@/lib/splitwise-csv';
import {
  KM_PER_MILE,
  LITRES_PER_GALLON,
  convertMinor,
  coupleNet,
  crossRate,
  debtNet,
  familyTrip,
  fuelCost,
  litresUsed,
  splitFixedAndUsage,
  travelBudget,
  tripWrapped,
  type Economy,
  type FuelUnit,
} from '@/lib/tool-math';

/* Everything here runs in the browser. Nothing typed is sent, saved or tracked. */

type Row = [string, string];
const hint = 'mt-2 text-[0.8rem] text-ink-3';

/** "Ana pays Ben" lines for a set of balances. */
const payRows = (net: number[], name: (i: number) => string, fmt: (n: number) => string): Row[] =>
  settle(net).map((p) => [`${name(p.from)} pays ${name(p.to)}`, fmt(p.amount)]);

function Text({ text, onText, name }: { text: string; onText: (v: string) => void; name: string }) {
  return (
    <label className="block">
      <span className={label}>{name}</span>
      <input className={`${input} mt-1`} value={text} onChange={(e) => onText(e.target.value)} />
    </label>
  );
}

function Pick<T extends string | number>({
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
    <label className="block">
      <span className={label}>{name}</span>
      <select
        className={`${input} mt-1`}
        value={value}
        onChange={(e) => onChange(options[e.target.selectedIndex][0])}
      >
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

const peopleOptions = (people: People): [number, string][] =>
  people.names.map((_, i) => [i, nameOf(people, i)]);

/* ---------------------------------------------------------------- family trip */

export function FamilyTripCalculator() {
  const cur = useCurrency();
  const [kid, setKid] = useState('50');
  const [rows, setRows] = useState([
    { name: 'Family 1', adults: '2', kids: '2', paid: '1200' },
    { name: 'Family 2', adults: '2', kids: '0', paid: '300' },
  ]);
  const set = (k: number, patch: Partial<(typeof rows)[number]>) =>
    setRows(rows.map((r, j) => (j === k ? { ...r, ...patch } : r)));
  const name = (i: number) => rows[i].name.trim() || `Family ${i + 1}`;
  const kidPct = num(kid);
  const parsed = rows.map((r) => ({
    adults: num(r.adults || '0'),
    kids: num(r.kids || '0'),
    paid: parseMinor(r.paid || '0', cur.digits),
  }));
  const valid = kidPct !== null && parsed.every((p) => Object.values(p).every((v) => v !== null));
  const r = valid
    ? familyTrip(parsed as { adults: number; kids: number; paid: number }[], kidPct)
    : null;

  return (
    <div>
      <div className={panel}>
        <div className="grid gap-3 sm:grid-cols-2">
          {cur.field}
          <Count text={kid} onText={setKid} name="A child counts as this % of an adult" />
        </div>
        <ul className="mt-4 space-y-3">
          {rows.map((f, k) => (
            <li key={k} className="rounded-lg border border-line p-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Text text={f.name} onText={(v) => set(k, { name: v })} name="Family" />
                <Count text={f.adults} onText={(v) => set(k, { adults: v })} name="Adults" />
                <Count text={f.kids} onText={(v) => set(k, { kids: v })} name="Children" />
                <Money
                  text={f.paid}
                  onText={(v) => set(k, { paid: v })}
                  name="Paid so far"
                  digits={cur.digits}
                />
              </div>
            </li>
          ))}
        </ul>
        <ListButtons
          noun="family"
          count={rows.length}
          onAdd={() =>
            setRows([
              ...rows,
              { name: `Family ${rows.length + 1}`, adults: '2', kids: '0', paid: '' },
            ])
          }
          onRemove={() => setRows(rows.slice(0, -1))}
        />
      </div>
      <Results
        title="Each family's fair share"
        note={
          !valid
            ? 'Check the numbers: only plain amounts and counts work here.'
            : !r
              ? 'Add at least one adult.'
              : undefined
        }
        rows={
          r
            ? [...r.shares.map((s, i): Row => [name(i), cur.fmt(s)]), ['Total', cur.fmt(r.total)]]
            : []
        }
      />
      {r && r.total > 0 ? (
        <Results
          title="Who pays whom"
          note={r.net.every((v) => v === 0) ? 'Everyone is already even.' : undefined}
          rows={payRows(r.net, name, cur.fmt)}
        />
      ) : null}
    </div>
  );
}

/* ------------------------------------------------- a fixed part plus a used part */

/** Airbnb and electricity are one calculator with different words. */
function FixedAndUsage<T extends string>({
  totalName,
  totalStart,
  fixedName,
  fixedStart,
  fixedHint,
  modes,
}: {
  totalName: string;
  totalStart: string;
  fixedName: string;
  fixedStart: string;
  fixedHint: string;
  modes: { id: T; name: string; what: string; placeholder: string; start: string; hint: string }[];
}) {
  const cur = useCurrency();
  const people = usePeople(3);
  const [total, setTotal] = useState(totalStart);
  const [fixed, setFixed] = useState(fixedStart);
  const [mode, setMode] = useState<T | 'equal'>(modes[0].id);
  const [vals, setVals] = useState<Record<string, string[]>>({});
  const m = modes.find((x) => x.id === mode);
  const val = (i: number) => vals[mode]?.[i] ?? m?.start ?? '';
  const totalM = parseMinor(total, cur.digits);
  const fixedM = fixed.trim() ? parseMinor(fixed, cur.digits) : 0;

  let shares: number[] | null = null;
  let note: string | undefined;
  // The fixed part is hidden, and not used, when splitting equally.
  if (totalM === null || (m && fixedM === null)) note = 'Enter the amounts as plain numbers.';
  else if (!m || fixedM === null) shares = splitEqual(totalM, people.names.length);
  else {
    const w = people.names.map((_, i) => parseMinor(val(i) || '0', 2));
    if (w.some((x) => x === null)) note = `Enter ${m.what} as a plain number for everyone.`;
    else if (fixedM > totalM) note = 'The part shared equally is more than the total.';
    else {
      shares = splitFixedAndUsage(totalM, fixedM, w as number[]);
      if (!shares) note = `Enter ${m.what} for at least one person.`;
    }
  }

  return (
    <div>
      <div className={panel}>
        <div className="grid gap-3 sm:grid-cols-2">
          {cur.field}
          <Money text={total} onText={setTotal} name={totalName} digits={cur.digits} />
          {m ? <Money text={fixed} onText={setFixed} name={fixedName} digits={cur.digits} /> : null}
        </div>
        {m ? <p className={hint}>{fixedHint}</p> : null}
        <HowToSplit
          value={mode}
          onChange={setMode}
          options={[
            ...modes.map((x): [T | 'equal', string] => [x.id, x.name]),
            ['equal', 'Equally'],
          ]}
        />
        <PersonRows
          people={people}
          value={m ? val : undefined}
          onValue={(next) => setVals({ ...vals, [mode]: next })}
          what={m?.what}
          placeholder={m?.placeholder}
        />
        {m ? <p className={hint}>{m.hint}</p> : null}
        <PeopleButtons
          people={people}
          onRemove={(i) =>
            setVals(Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, v.slice(0, i)])))
          }
        />
      </div>
      <Results note={note} rows={shares ? shareRows(people, shares, cur.fmt) : []} />
    </div>
  );
}

export function AirbnbSplitCalculator() {
  return (
    <FixedAndUsage
      totalName="Total price of the stay, with fees"
      totalStart="900"
      fixedName="Cleaning and service fees in that total"
      fixedStart="150"
      fixedHint="Fees are shared equally, because they cost the same however long you stay."
      modes={[
        {
          id: 'nights',
          name: 'By nights stayed',
          what: 'nights stayed',
          placeholder: 'Nights',
          start: '3',
          hint: 'Type how many nights each person stays.',
        },
        {
          id: 'room',
          name: 'By room',
          what: 'room shares',
          placeholder: 'Shares',
          start: '1',
          hint: 'Give a better bed more shares: 2 for a private room, 1 for a place in a shared room, 0.5 for the sofa.',
        },
      ]}
    />
  );
}

export function ElectricitySplitCalculator() {
  return (
    <FixedAndUsage
      totalName="Total on the bill"
      totalStart="120"
      fixedName="Fixed charges in that total"
      fixedStart="30"
      fixedHint="Fixed charges (standing charge, meter rent) are shared equally, because they do not depend on use."
      modes={[
        {
          id: 'days',
          name: 'By days at home',
          what: 'days at home',
          placeholder: 'Days',
          start: '30',
          hint: 'Type how many days of the billing period each person was at home.',
        },
        {
          id: 'units',
          name: 'By meter units',
          what: 'units used',
          placeholder: 'kWh',
          start: '',
          hint: 'If rooms have their own sub-meter, type the units (kWh) each one used.',
        },
      ]}
    />
  );
}

/* ----------------------------------------------------------------------- fuel */

const ECONOMY: Record<Economy, string> = {
  mpgus: 'miles per US gallon',
  mpguk: 'miles per UK gallon',
  l100km: 'litres per 100 km',
  kml: 'km per litre',
};

export function FuelCostCalculator() {
  const cur = useCurrency();
  const [distance, setDistance] = useState('300');
  const [unit, setUnit] = useState<'mi' | 'km'>('mi');
  const [trip, setTrip] = useState<'one' | 'return'>('one');
  const [economy, setEconomy] = useState('30');
  const [economyUnit, setEconomyUnit] = useState<Economy>('mpgus');
  const [price, setPrice] = useState('3.50');
  const [per, setPer] = useState<FuelUnit>('usgal');
  const [extra, setExtra] = useState('');
  const [people, setPeople] = useState('4');

  const d = num(distance);
  const e = num(economy);
  // Pumps price to a tenth of a cent, so the price keeps three more digits than the currency.
  const priceFine = parseMinor(price, cur.digits + 3);
  const extraM = extra.trim() ? parseMinor(extra, cur.digits) : 0;
  const n = parseMinor(people, 0);
  const km =
    d === null ? null : d * (unit === 'mi' ? KM_PER_MILE : 1) * (trip === 'return' ? 2 : 1);
  const litres = km === null || e === null ? null : litresUsed(km, e, economyUnit);
  const ok = litres !== null && priceFine !== null && extraM !== null && n !== null && n >= 1;
  const fuel = ok ? fuelCost(litres, priceFine / 1000, per) : 0;
  const total = fuel + (extraM ?? 0);
  const shares = ok && n <= 100 ? splitEqual(total, n) : [];
  const used =
    litres === null
      ? ''
      : per === 'litre'
        ? `${litres.toFixed(1)} litres`
        : `${(litres / LITRES_PER_GALLON[per === 'usgal' ? 'us' : 'uk']).toFixed(1)} gallons`;

  return (
    <div>
      <div className={panel}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Count text={distance} onText={setDistance} name="Distance, one way" />
          <Pick
            value={unit}
            onChange={setUnit}
            name="Distance in"
            options={[
              ['mi', 'miles'],
              ['km', 'kilometres'],
            ]}
          />
          <Count text={economy} onText={setEconomy} name="Fuel economy" />
          <Pick
            value={economyUnit}
            onChange={setEconomyUnit}
            name="Fuel economy in"
            options={Object.entries(ECONOMY) as [Economy, string][]}
          />
          <Money text={price} onText={setPrice} name="Fuel price" digits={cur.digits} />
          <Pick
            value={per}
            onChange={setPer}
            name="Price is per"
            options={[
              ['usgal', 'US gallon'],
              ['ukgal', 'UK gallon'],
              ['litre', 'litre'],
            ]}
          />
          <Money
            text={extra}
            onText={setExtra}
            name="Tolls and parking (optional)"
            digits={cur.digits}
          />
          <Count text={people} onText={setPeople} name="People sharing the cost" />
          {cur.field}
        </div>
        <div className="mt-4">
          <Choice
            name="Trip"
            value={trip}
            onChange={setTrip}
            options={[
              ['one', 'One way'],
              ['return', 'Round trip'],
            ]}
          />
        </div>
      </div>
      <Results
        note={
          ok
            ? undefined
            : 'Enter the distance, fuel economy and price, and at least 1 person. All must be plain numbers.'
        }
        rows={
          ok
            ? [
                ['Fuel used', used],
                ['Fuel cost', cur.fmt(fuel)],
                ['Total with tolls and parking', cur.fmt(total)],
                [
                  'Each person',
                  shares.length
                    ? shares[0] === shares[shares.length - 1]
                      ? cur.fmt(shares[0])
                      : `${cur.fmt(shares[shares.length - 1])} or ${cur.fmt(shares[0])}`
                    : cur.fmt(Math.ceil(total / n)),
                ],
              ]
            : []
        }
      />
    </div>
  );
}

/* --------------------------------------------------------------------- couple */

export function CoupleSplitCalculator() {
  const cur = useCurrency();
  const [names, setNames] = useState<[string, string]>(['Person 1', 'Person 2']);
  const [mode, setMode] = useState<'half' | 'income' | 'percent'>('half');
  const [incomes, setIncomes] = useState<[string, string]>(['4000', '3000']);
  const [percent, setPercent] = useState('60');
  const [costs, setCosts] = useState([
    { what: 'Rent', amount: '1500', paidBy: 0 },
    { what: 'Groceries', amount: '400', paidBy: 1 },
  ]);
  const name = (i: number) => names[i].trim() || `Person ${i + 1}`;
  const set = (k: number, patch: Partial<(typeof costs)[number]>) =>
    setCosts(costs.map((c, j) => (j === k ? { ...c, ...patch } : c)));

  const amounts = costs.map((c) => parseMinor(c.amount || '0', cur.digits));
  const paid: [number, number] = [0, 0];
  costs.forEach((c, i) => (paid[c.paidBy] += amounts[i] ?? 0));
  const total = paid[0] + paid[1];

  let weights: [number, number] | null = [1, 1];
  let note: string | undefined;
  if (mode === 'income') {
    const inc = incomes.map((t) => parseMinor(t || '0', cur.digits));
    weights = inc[0] !== null && inc[1] !== null && inc[0] + inc[1] > 0 ? [inc[0], inc[1]] : null;
    if (!weights) note = 'Enter at least one income.';
  } else if (mode === 'percent') {
    const bp = parsePercent(percent);
    weights = bp !== null && bp <= 10000 ? [bp, 10000 - bp] : null;
    if (!weights) note = 'Enter a percentage from 0 to 100.';
  }
  if (amounts.some((a) => a === null)) {
    weights = null;
    note = 'Enter every cost as a plain number.';
  }
  const net = weights ? coupleNet(paid, weights) : null;
  const shares = weights ? splitWeighted(total, weights) : [];

  return (
    <div>
      <div className={panel}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Text text={names[0]} onText={(v) => setNames([v, names[1]])} name="Name of person 1" />
          <Text text={names[1]} onText={(v) => setNames([names[0], v])} name="Name of person 2" />
          {cur.field}
        </div>
        <HowToSplit
          value={mode}
          onChange={setMode}
          options={[
            ['half', '50/50'],
            ['income', 'By income'],
            ['percent', 'Your own percent'],
          ]}
        />
        {mode === 'income' ? (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Money
              text={incomes[0]}
              onText={(v) => setIncomes([v, incomes[1]])}
              name={`${name(0)}: monthly income`}
              digits={cur.digits}
            />
            <Money
              text={incomes[1]}
              onText={(v) => setIncomes([incomes[0], v])}
              name={`${name(1)}: monthly income`}
              digits={cur.digits}
            />
          </div>
        ) : null}
        {mode === 'percent' ? (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Count text={percent} onText={setPercent} name={`${name(0)} pays this %`} />
          </div>
        ) : null}
        <p className={`${label} mt-5`}>Shared costs this month</p>
        <ul className="mt-1 space-y-3">
          {costs.map((c, k) => (
            <li key={k} className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-3">
              <Text text={c.what} onText={(v) => set(k, { what: v })} name="What for" />
              <Money
                text={c.amount}
                onText={(v) => set(k, { amount: v })}
                name="Amount"
                digits={cur.digits}
              />
              <Pick
                value={c.paidBy}
                onChange={(v) => set(k, { paidBy: v })}
                name="Paid by"
                options={[
                  [0, name(0)],
                  [1, name(1)],
                ]}
              />
            </li>
          ))}
        </ul>
        <ListButtons
          noun="cost"
          count={costs.length}
          onAdd={() => setCosts([...costs, { what: '', amount: '', paidBy: 0 }])}
          onRemove={() => setCosts(costs.slice(0, -1))}
        />
      </div>
      <Results
        note={
          note ??
          (net === 0
            ? 'You are even.'
            : net !== null
              ? `${name(net > 0 ? 1 : 0)} pays ${name(net > 0 ? 0 : 1)} ${cur.fmt(Math.abs(net))}.`
              : undefined)
        }
        rows={
          net === null
            ? []
            : [
                [`${name(0)}'s share`, cur.fmt(shares[0])],
                [`${name(1)}'s share`, cur.fmt(shares[1])],
                ['Total shared costs', cur.fmt(total)],
              ]
        }
      />
    </div>
  );
}

/* --------------------------------------------------------------------- income */

export function IncomeSplitCalculator() {
  const cur = useCurrency();
  const people = usePeople(2);
  const [cost, setCost] = useState('2000');
  const [pay, setPay] = useState<string[]>(['5000', '3000']);
  const own = (i: number) => pay[i] ?? '';
  const costM = parseMinor(cost, cur.digits);
  const incomes = people.names.map((_, i) => parseMinor(own(i) || '0', cur.digits));
  const sum = incomes.reduce<number>((a, b) => a + (b ?? 0), 0);

  let note: string | undefined;
  if (costM === null) note = 'Enter the shared costs.';
  else if (incomes.some((x) => x === null)) note = 'Enter every salary as a plain number.';
  else if (sum === 0) note = 'Enter at least one salary.';
  const shares = note ? null : splitWeighted(costM as number, incomes as number[]);

  return (
    <div>
      <div className={panel}>
        <div className="grid gap-3 sm:grid-cols-2">
          {cur.field}
          <Money text={cost} onText={setCost} name="Shared costs per month" digits={cur.digits} />
        </div>
        <p className={`${label} mt-4`}>Name and take-home pay per month</p>
        <PersonRows
          people={people}
          value={own}
          onValue={setPay}
          what="take-home pay"
          placeholder="Pay"
        />
        <PeopleButtons people={people} onRemove={(i) => setPay(pay.slice(0, i))} />
      </div>
      <Results
        note={
          note ??
          (costM !== null && costM > sum
            ? 'The shared costs are more than everyone earns together.'
            : undefined)
        }
        rows={
          shares
            ? [
                ...shares.map((s, i): Row => [
                  `${nameOf(people, i)} (${(((incomes[i] ?? 0) / sum) * 100).toFixed(1)}%)`,
                  cur.fmt(s),
                ]),
                ['Total', cur.fmt(costM as number)],
              ]
            : []
        }
      />
      {shares ? (
        <Results
          title="Left over for each person"
          rows={shares.map((s, i): Row => [nameOf(people, i), cur.fmt((incomes[i] ?? 0) - s)])}
        />
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------------- debts */

export function SettleUpCalculator() {
  const cur = useCurrency();
  const people = usePeople(3);
  const [debts, setDebts] = useState([
    { from: 0, to: 1, amount: '50' },
    { from: 1, to: 2, amount: '50' },
    { from: 0, to: 2, amount: '20' },
  ]);
  const n = people.names.length;
  const set = (k: number, patch: Partial<(typeof debts)[number]>) =>
    setDebts(debts.map((d, j) => (j === k ? { ...d, ...patch } : d)));
  const parsed = debts.map((d) => ({ ...d, amount: parseMinor(d.amount || '0', cur.digits) }));
  const bad = parsed.some((d) => d.amount === null);
  const real = parsed
    .map((d) => ({ ...d, amount: d.amount ?? 0 }))
    .filter((d) => d.amount > 0 && d.from !== d.to);
  const net = debtNet(n, real);
  const rows = payRows(net, (i) => nameOf(people, i), cur.fmt);

  let note: string;
  if (bad) note = 'Enter every amount as a plain number.';
  else if (!real.length) note = 'Add who owes whom to see the shortest way to settle.';
  else if (!rows.length) note = 'These debts cancel out. Nobody has to pay anything.';
  else
    note = `${real.length} ${real.length === 1 ? 'debt' : 'debts'} settled with ${rows.length} ${rows.length === 1 ? 'payment' : 'payments'}:`;

  return (
    <div>
      <div className={panel}>
        {cur.field}
        <p className={`${label} mt-4`}>Who is in the group</p>
        <PersonRows people={people} />
        <PeopleButtons
          people={people}
          onRemove={(i) =>
            setDebts(
              debts.map((d) => ({
                ...d,
                // A debt with the removed person has nobody to go to; blank it rather than move it.
                amount: d.from === i || d.to === i ? '' : d.amount,
                from: Math.min(d.from, i - 1),
                to: Math.min(d.to, i - 1),
              })),
            )
          }
        />
        <p className={`${label} mt-5`}>Who owes whom</p>
        <ul className="mt-1 space-y-3">
          {debts.map((d, k) => (
            <li key={k} className="rounded-lg border border-line p-3">
              <div className="grid gap-2 sm:grid-cols-3">
                <Pick
                  value={d.from}
                  onChange={(v) => set(k, { from: v })}
                  name="This person"
                  options={peopleOptions(people)}
                />
                <Pick
                  value={d.to}
                  onChange={(v) => set(k, { to: v })}
                  name="Owes"
                  options={peopleOptions(people)}
                />
                <Money
                  text={d.amount}
                  onText={(v) => set(k, { amount: v })}
                  name="Amount"
                  digits={cur.digits}
                />
              </div>
              {d.from === d.to && d.amount ? (
                <p className={hint}>Pick two different people, or this line is ignored.</p>
              ) : null}
            </li>
          ))}
        </ul>
        <ListButtons
          noun="debt"
          count={debts.length}
          onAdd={() => setDebts([...debts, { from: 0, to: 1, amount: '' }])}
          onRemove={() => setDebts(debts.slice(0, -1))}
        />
      </div>
      <Results title="Who pays whom" note={note} rows={bad ? [] : rows} />
    </div>
  );
}

/* ------------------------------------------------------------------- currency */

export interface Rates {
  /** The day the European Central Bank published them. */
  date: string;
  /** Units per 1 USD, USD included. */
  rates: Record<string, number>;
}

export function CurrencyConverter({ data }: { data: Rates | null }) {
  const [amount, setAmount] = useState('100');
  const [from, setFrom] = useState('USD');
  const [to, setTo] = useState('EUR');
  const [own, setOwn] = useState('');
  const [fee, setFee] = useState('');
  const codes = Object.keys(data?.rates ?? {}).sort((a, b) => a.localeCompare(b));

  const fromDigits = currencyDigits(from);
  const toDigits = currencyDigits(to);
  const minor = parseMinor(amount, fromDigits);
  const ownRate = own.trim() ? Number(own.trim().replace(/,/g, '')) : null;
  const market = crossRate(data?.rates ?? {}, from, to);
  const rate = ownRate ?? market;
  const feeBp = fee.trim() ? parsePercent(fee) : 0;

  let note: string | undefined;
  if (minor === null) note = `Enter an amount in ${from || 'your currency'}.`;
  else if (ownRate !== null && !(Number.isFinite(ownRate) && ownRate > 0))
    note = 'Your own rate must be a number above zero.';
  else if (rate === null) note = 'There is no published rate for this pair. Type your own rate.';
  else if (feeBp === null) note = 'Enter the card fee as a percentage.';

  // A free field with suggestions: any currency works with your own rate.
  const code = (value: string, set: (v: string) => void, name: string) => (
    <label className="block">
      <span className={label}>{name}</span>
      <input
        className={`${input} mt-1 uppercase`}
        list="rate-currencies"
        value={value}
        maxLength={3}
        onChange={(e) => {
          set(e.target.value.toUpperCase());
          // A typed rate belongs to the pair it was typed for.
          setOwn('');
        }}
      />
    </label>
  );
  const show = (m: number, c: string, digits: number) => `${c} ${formatMinor(m, digits)}`;
  const trim = (r: number) => String(Number(r.toPrecision(6)));

  return (
    <div>
      <div className={panel}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Money text={amount} onText={setAmount} name="Amount" digits={fromDigits} />
          {code(from, setFrom, 'From')}
          {code(to, setTo, 'To')}
        </div>
        <datalist id="rate-currencies">
          {codes.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <button
          type="button"
          className={`${btn} mt-3`}
          onClick={() => {
            setFrom(to);
            setTo(from);
            setOwn('');
          }}
        >
          Swap currencies
        </button>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Text text={own} onText={setOwn} name={`Your own rate: 1 ${from} in ${to} (optional)`} />
          <Count text={fee} onText={setFee} name="Card or exchange fee % (optional)" />
        </div>
      </div>
      <Results
        note={note}
        rows={
          note || minor === null || rate === null || feeBp === null
            ? []
            : [
                [
                  show(minor, from, fromDigits),
                  show(convertMinor(minor, rate, fromDigits, toDigits), to, toDigits),
                ],
                ...(feeBp
                  ? [
                      [
                        'Cost with the fee',
                        show(convertMinor(minor, rate, fromDigits, toDigits, feeBp), to, toDigits),
                      ] as Row,
                    ]
                  : []),
                [`1 ${from}`, `${trim(rate)} ${to}`],
                [`1 ${to}`, `${trim(1 / rate)} ${from}`],
              ]
        }
      />
      <p className={hint}>
        {data
          ? `Reference rates published by the European Central Bank on ${data.date}. Your bank or card will use its own rate.`
          : 'Published rates are not available right now. Type the rate from your bank or card.'}
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------- wedding */

export const WEDDING_START: [string, string][] = [
  ['Venue, food and drink', '45'],
  ['Photo and video', '12'],
  ['Flowers and decor', '10'],
  ['Clothes and beauty', '9'],
  ['Music and entertainment', '7'],
  ['Transport and stay', '3'],
  ['Rings', '2'],
  ['Invitations and gifts', '2'],
  ['Kept aside for surprises', '10'],
];

export function WeddingBudgetCalculator() {
  const cur = useCurrency();
  const [budget, setBudget] = useState('20000');
  const [guests, setGuests] = useState('80');
  const [rows, setRows] = useState(WEDDING_START);
  const total = parseMinor(budget, cur.digits);
  const n = parseMinor(guests, 0);
  const bps = rows.map(([, p]) => parsePercent(p || '0'));
  const used = bps.reduce<number>((a, b) => a + (b ?? 0), 0);
  // The unplanned part takes a share too, so the rounded lines add up to the budget.
  const amounts =
    total === null || bps.some((b) => b === null) || used > 10000
      ? null
      : splitWeighted(total, [...(bps as number[]), 10000 - used]);

  return (
    <div>
      <div className={panel}>
        <div className="grid gap-3 sm:grid-cols-2">
          {cur.field}
          <Money text={budget} onText={setBudget} name="Total budget" digits={cur.digits} />
          <Count text={guests} onText={setGuests} name="Guests" />
        </div>
        <p className={`${label} mt-4`}>What to spend it on, in percent</p>
        <ul className="mt-1 space-y-2">
          {rows.map(([what, pct], k) => (
            <li key={k} className="grid grid-cols-[1fr_6rem] gap-2">
              <input
                aria-label={`Name of item ${k + 1}`}
                className={input}
                value={what}
                onChange={(e) =>
                  setRows(rows.map((r, j) => (j === k ? [e.target.value, r[1]] : r)))
                }
              />
              <input
                aria-label={`${what || `Item ${k + 1}`}: percent`}
                className={input}
                inputMode="decimal"
                value={pct}
                placeholder="%"
                onChange={(e) =>
                  setRows(rows.map((r, j) => (j === k ? [r[0], e.target.value] : r)))
                }
              />
            </li>
          ))}
        </ul>
        <ListButtons
          noun="item"
          count={rows.length}
          onAdd={() => setRows([...rows, ['', '']])}
          onRemove={() => setRows(rows.slice(0, -1))}
        />
      </div>
      <Results
        title="Your wedding budget"
        note={
          total === null
            ? 'Enter your total budget.'
            : used > 10000
              ? `Your plan adds up to ${formatMinor(used)}%. Bring it down to 100% or less.`
              : !amounts
                ? 'Enter every percentage as a plain number.'
                : undefined
        }
        rows={
          amounts && total !== null
            ? [
                ...rows.map(([what], i): Row => [what || `Item ${i + 1}`, cur.fmt(amounts[i])]),
                ...(used < 10000
                  ? [['Not planned yet', cur.fmt(amounts[rows.length])] as Row]
                  : []),
                ['Total', cur.fmt(total)],
                ...(n ? [['Per guest', cur.fmt(Math.round(total / n))] as Row] : []),
              ]
            : []
        }
      />
    </div>
  );
}

/* -------------------------------------------------------------- travel budget */

const TRAVEL_MONEY = [
  ['getting', 'Flights, trains and visas, per person'],
  ['stay', 'Place to stay, per night for the group'],
  ['food', 'Food and drink, per person per day'],
  ['local', 'Local transport, per person per day'],
  ['fun', 'Activities, per person per day'],
] as const;

export function TravelBudgetPlanner() {
  const cur = useCurrency();
  const [t, setT] = useState({ travellers: '2', days: '7', nights: '6', buffer: '10' });
  const [m, setM] = useState({
    getting: '400',
    stay: '120',
    food: '40',
    local: '10',
    fun: '25',
  });
  const travellers = parseMinor(t.travellers, 0);
  const days = parseMinor(t.days, 0);
  const nights = parseMinor(t.nights || '0', 0);
  const bufferBp = parsePercent(t.buffer || '0');
  const money = TRAVEL_MONEY.map(([k]) => parseMinor(m[k] || '0', cur.digits));
  const ok =
    travellers !== null &&
    travellers >= 1 &&
    days !== null &&
    days >= 1 &&
    nights !== null &&
    bufferBp !== null &&
    money.every((x) => x !== null);
  const [getting, stay, food, local, fun] = money as number[];
  const r = ok
    ? travelBudget({ travellers, days, nights, bufferBp, getting, stay, food, local, fun })
    : null;

  return (
    <div>
      <div className={panel}>
        <div className="grid gap-3 sm:grid-cols-2">
          {cur.field}
          <Count
            text={t.travellers}
            onText={(v) => setT({ ...t, travellers: v })}
            name="Travellers"
          />
          <Count text={t.days} onText={(v) => setT({ ...t, days: v })} name="Days" />
          <Count
            text={t.nights}
            onText={(v) => setT({ ...t, nights: v })}
            name="Nights to pay for"
          />
          {TRAVEL_MONEY.map(([k, name]) => (
            <Money
              key={k}
              text={m[k]}
              onText={(v) => setM({ ...m, [k]: v })}
              name={name}
              digits={cur.digits}
            />
          ))}
          <Count
            text={t.buffer}
            onText={(v) => setT({ ...t, buffer: v })}
            name="Extra for surprises, %"
          />
        </div>
      </div>
      <Results
        title="Your travel budget"
        note={r ? undefined : 'Enter at least 1 traveller and 1 day, with plain numbers.'}
        rows={
          r
            ? [
                ['Getting there', cur.fmt(r.getting)],
                ['Place to stay', cur.fmt(r.stay)],
                ['Food and drink', cur.fmt(r.food)],
                ['Local transport', cur.fmt(r.local)],
                ['Activities', cur.fmt(r.fun)],
                ['Extra for surprises', cur.fmt(r.buffer)],
                ['Total', cur.fmt(r.total)],
                ['Per person', cur.fmt(r.perPerson)],
              ]
            : []
        }
      />
    </div>
  );
}

/* --------------------------------------------------------------- trip wrapped */

const KINDS = ['Food', 'Drinks', 'Stay', 'Travel', 'Fun', 'Shopping', 'Other'];

/** Draws the recap as a square picture and downloads it. The picture never leaves the device. */
function saveCard(title: string, lines: string[]) {
  const size = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d');
  if (!c) return;
  const font = getComputedStyle(document.body).fontFamily;
  // Shrinks the type until the line fits, so a long name is never cut off.
  const write = (text: string, y: number, px: number, weight: number) => {
    let s = px;
    do c.font = `${weight} ${s}px ${font}`;
    while (c.measureText(text).width > size - 160 && (s -= 2) > 16);
    c.fillText(text, 80, y, size - 160);
  };
  c.fillStyle = '#102442';
  c.fillRect(0, 0, size, size);
  c.fillStyle = '#ffffff';
  write(title, 170, 76, 700);
  lines.forEach((l, i) => write(l, 300 + i * 95, 44, 500));
  c.fillStyle = '#cbd5e1';
  write('Made with Waves, openwaves.ai', size - 80, 32, 500);
  canvas.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'trip-recap.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
}

export function TripWrappedCalculator() {
  const cur = useCurrency();
  const people = usePeople(3);
  const [title, setTitle] = useState('Our trip');
  const [copied, setCopied] = useState('');
  const [rows, setRows] = useState([
    { what: 'Beach house', kind: 'Stay', amount: '600', paidBy: 0 },
    { what: 'Tacos', kind: 'Food', amount: '45', paidBy: 1 },
    { what: 'Boat tour', kind: 'Fun', amount: '150', paidBy: 1 },
  ]);
  const set = (k: number, patch: Partial<(typeof rows)[number]>) =>
    setRows(rows.map((r, j) => (j === k ? { ...r, ...patch } : r)));
  const n = people.names.length;
  const amounts = rows.map((r) => parseMinor(r.amount || '0', cur.digits));
  const bad = amounts.some((a) => a === null);
  const w = bad
    ? null
    : tripWrapped(
        n,
        rows.map((r, i) => ({ ...r, amount: amounts[i] ?? 0 })),
      );
  const facts: Row[] = w
    ? [
        ['We spent', cur.fmt(w.total)],
        ['Per person', cur.fmt(w.perPerson)],
        ['Things paid for', String(w.count)],
        [`Biggest: ${w.biggest.what || w.biggest.kind}`, cur.fmt(w.biggest.amount)],
        [`Most went on ${w.topKind[0].toLowerCase()}`, cur.fmt(w.topKind[1])],
        [`Paid the most: ${nameOf(people, w.topPayer)}`, cur.fmt(w.topPaid)],
        [
          `First to reach for the bill: ${nameOf(people, w.mostOften)}`,
          `${w.mostTimes} ${w.mostTimes === 1 ? 'time' : 'times'}`,
        ],
      ]
    : [];
  const heading = title.trim() || 'Our trip';
  const lines = facts.map(([k, v]) => (k.includes(':') ? `${k}, ${v}` : `${k}: ${v}`));

  return (
    <div>
      <div className={panel}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Text text={title} onText={setTitle} name="Name of the trip" />
          {cur.field}
        </div>
        <p className={`${label} mt-4`}>Who came along</p>
        <PersonRows people={people} />
        <PeopleButtons
          people={people}
          onRemove={(i) =>
            setRows(
              rows.map((r) =>
                // Nobody else paid the removed person's expenses; blank them rather than move them.
                r.paidBy >= i ? { ...r, amount: '', paidBy: 0 } : r,
              ),
            )
          }
        />
        <p className={`${label} mt-5`}>What you paid for</p>
        <ul className="mt-1 space-y-3">
          {rows.map((r, k) => (
            <li
              key={k}
              className="grid grid-cols-2 gap-2 rounded-lg border border-line p-3 sm:grid-cols-4"
            >
              <Text text={r.what} onText={(v) => set(k, { what: v })} name="What" />
              <Pick
                value={r.kind}
                onChange={(v) => set(k, { kind: v })}
                name="Kind"
                options={KINDS.map((x) => [x, x])}
              />
              <Money
                text={r.amount}
                onText={(v) => set(k, { amount: v })}
                name="Amount"
                digits={cur.digits}
              />
              <Pick
                value={r.paidBy}
                onChange={(v) => set(k, { paidBy: v })}
                name="Paid by"
                options={peopleOptions(people)}
              />
            </li>
          ))}
        </ul>
        <ListButtons
          noun="expense"
          count={rows.length}
          onAdd={() => setRows([...rows, { what: '', kind: 'Food', amount: '', paidBy: 0 }])}
          onRemove={() => setRows(rows.slice(0, -1))}
        />
      </div>
      <Results
        title={`${heading}, wrapped`}
        note={
          bad
            ? 'Enter every amount as a plain number.'
            : w
              ? undefined
              : 'Add an expense to see your recap.'
        }
        rows={facts}
      />
      {w ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" className={btn} onClick={() => saveCard(heading, lines)}>
            Save as picture
          </button>
          <button
            type="button"
            className={btn}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText([heading, ...lines].join('\n'));
                setCopied('Copied');
              } catch {
                setCopied('Your browser did not allow copying');
              }
            }}
          >
            Copy as text
          </button>
          <span role="status" className="text-[0.85rem] text-ink-2">
            {copied}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/* ----------------------------------------------------------- splitwise viewer */

const MAX_FILE = 5 * 1024 * 1024;

/** Labelled bars, longest is full width. The figure is always written out beside the bar. */
function Bars({ title, rows, fmt }: { title: string; rows: Row2[]; fmt: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <section className={`${panel} mt-4`}>
      <h3 className="text-[0.95rem] font-semibold text-ink">{title}</h3>
      <ul className="mt-3 space-y-3">
        {rows.map(([k, v]) => (
          <li key={k}>
            <div className="flex items-baseline justify-between gap-3 text-[0.9rem] text-ink">
              <span>{k}</span>
              <span className="font-semibold tabular-nums">{fmt(v)}</span>
            </div>
            <div aria-hidden="true" className="mt-1 h-2 rounded-full bg-chip">
              <div
                className="h-2 rounded-full bg-accent"
                style={{ width: `${Math.max(1, (v / max) * 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
type Row2 = [string, number];

const monthName = (m: string) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

function Book({ book, people }: { book: SplitwiseBook; people: string[] }) {
  const digits = currencyDigits(book.currency);
  const fmt = (n: number) => `${book.currency} ${formatMinor(n, digits)}`;
  const top = book.categories.slice(0, 8);
  const rest = book.categories.slice(8).reduce((a, c) => a + c[1], 0);
  return (
    <>
      <Results
        title="Overview"
        rows={[
          ['Total spent', fmt(book.spent)],
          ['Expenses', String(book.count)],
          ['Payments between people', String(book.payments)],
        ]}
      />
      <Results
        title="Balance per person"
        rows={people.map((p, i): Row => {
          const v = book.balances[i];
          return [p, v === 0 ? 'even' : v > 0 ? `is owed ${fmt(v)}` : `owes ${fmt(-v)}`];
        })}
      />
      {top.length ? (
        <Bars
          title="By category"
          rows={rest ? [...top, ['Everything else', rest]] : top}
          fmt={fmt}
        />
      ) : null}
      {book.months.length ? (
        <Bars
          title="By month"
          rows={book.months.map(([m, v]): Row2 => [monthName(m), v])}
          fmt={fmt}
        />
      ) : null}
      {book.biggest.length ? (
        <Results
          title="Biggest expenses"
          rows={book.biggest.map((b): Row => [`${b.what || 'Expense'} (${b.date})`, fmt(b.amount)])}
        />
      ) : null}
    </>
  );
}

export function SplitwiseViewer() {
  const [file, setFile] = useState<SplitwiseFile | null>(null);
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const book = file?.books.find((b) => b.currency === code) ?? file?.books[0];
  // Counts the files picked, so a slow earlier one cannot replace a later one.
  const latest = useRef(0);

  const open = async (f: File | undefined) => {
    if (!f) return;
    const mine = ++latest.current;
    setFile(null);
    setError('');
    if (f.size > MAX_FILE) return setError('This file is over 5 MB. Export one group at a time.');
    try {
      const text = await f.text();
      if (mine !== latest.current) return;
      const read = readSplitwise(text);
      if (!read)
        setError(
          'This does not look like a Splitwise export in English. It should start with Date, Description, Category, Cost and Currency, then one column per person.',
        );
      else if (!read.books.length) setError('There are no expenses in this file.');
      else {
        setFile(read);
        setCode(read.books[0].currency);
      }
    } catch {
      if (mine === latest.current) setError('This file could not be read. Try exporting it again.');
    }
  };

  return (
    <div>
      <div className={panel}>
        <label className="block">
          <span className={label}>Splitwise CSV file</span>
          <input
            type="file"
            accept=".csv,text/csv"
            aria-describedby="splitwise-file-hint"
            className="mt-2 block w-full text-[0.9rem] text-ink-2 file:me-3 file:h-10 file:rounded-md file:border file:border-line file:bg-paper file:px-4 file:text-sm file:font-medium file:text-ink"
            onChange={(e) => void open(e.target.files?.[0])}
          />
        </label>
        <p id="splitwise-file-hint" className={hint}>
          The file is read on your device and is never uploaded. This page is not affiliated with
          Splitwise.
        </p>
        <p role="alert" className="mt-2 text-[0.9rem] text-ink empty:hidden">
          {error}
        </p>
        {file && file.books.length > 1 ? (
          <div className="mt-4">
            <Choice
              name="Currency"
              value={book?.currency ?? ''}
              onChange={setCode}
              options={file.books.map((b) => [b.currency, b.currency])}
            />
          </div>
        ) : null}
        {file?.skipped ? (
          <p className={hint}>
            {file.skipped} {file.skipped === 1 ? 'row' : 'rows'} could not be read and{' '}
            {file.skipped === 1 ? 'is' : 'are'} not counted below.
          </p>
        ) : null}
      </div>
      {file && book ? <Book book={book} people={file.people} /> : null}
    </div>
  );
}
