'use client';

import { useEffect, useRef } from 'react';

import {
  Add,
  Amount,
  CalcLayout,
  CurrencyBox,
  Entry,
  InputPanel,
  MAX_PEOPLE,
  PeopleRows,
  Plain,
  ResultPanel,
  Select,
  Stepper,
  Text,
  Tiles,
  at,
  field,
  hintText,
  labelText,
  quiet,
  textAt,
  useCalc,
  without,
  FieldError,
} from '@/components/calc-ui';
import { paidByOptions, payerAfter } from '@/components/calculators';
import {
  KINDS,
  calcTools,
  nameOf,
  type CoupleState,
  type CurrencyState,
  type FamilyState,
  type FixedState,
  type FuelState,
  type IncomeState,
  type Outcome,
  type Rates,
  type SettleState,
  type TravelState,
  type WeddingState,
  type WrappedState,
} from '@/lib/calc-results';
import { currencyDigits } from '@/lib/split-math';
import type { Economy } from '@/lib/tool-math';

/* The screens of the calculators under /tools. The sums are in lib/calc-results.ts. */

const two = 'grid gap-3 sm:grid-cols-2 sm:gap-4';
const newPerson = (names: string[]) => [...names, `Person ${names.length + 1}`];

/* ------------------------------------------------------------------- family trip */

export function FamilyTripCalculator() {
  const { s, set, replace } = useCalc<FamilyState>();
  return (
    <CalcLayout>
      <InputPanel
        title="The families"
        currency={{ code: s.currency, onCode: (currency) => set({ currency }) }}
      >
        <ul className="space-y-2">
          {s.families.map((f, k) => {
            const name = nameOf([f.name], 0, 'Family').replace(/^Family 1$/, `Family ${k + 1}`);
            const put = (patch: Partial<typeof f>) => set({ families: at(s.families, k, patch) });
            return (
              <Entry
                key={k}
                what={name}
                onRemove={
                  s.families.length > 2
                    ? () => replace({ ...s, families: without(s.families, k) }, `${name} removed.`)
                    : undefined
                }
              >
                <div className={two}>
                  <Text name="Family" text={f.name} onText={(v) => put({ name: v })} />
                  <Amount
                    optional
                    name="Paid so far"
                    digits={currencyDigits(s.currency)}
                    text={f.paid}
                    onText={(paid) => put({ paid })}
                  />
                  <Stepper
                    name="Adults"
                    one="adult"
                    min={0}
                    max={99}
                    text={f.adults}
                    onText={(adults) => put({ adults })}
                  />
                  <Stepper
                    name="Children"
                    one="child"
                    min={0}
                    max={99}
                    text={f.kids}
                    onText={(kids) => put({ kids })}
                  />
                </div>
              </Entry>
            );
          })}
        </ul>
        <Add
          disabled={s.families.length >= MAX_PEOPLE}
          onClick={() =>
            set({
              families: [
                ...s.families,
                { name: `Family ${s.families.length + 1}`, adults: '2', kids: '0', paid: '' },
              ],
            })
          }
        >
          Add family
        </Add>
        <div className={`${two} mt-5`}>
          <Plain
            name="A child counts as"
            unit="%"
            hint="Of an adult. 100 counts everyone the same, 0 leaves children out."
            text={s.kid}
            onText={(kid) => set({ kid })}
          />
        </div>
      </InputPanel>
      <ResultPanel o={calcTools['tools/family-trip'].compute(s)} from="Family holiday calculator" />
    </CalcLayout>
  );
}

/* ------------------------------------------------- a fixed part plus a used part */

type Mode = { name: string; hint: string; what: string; legend: string; unit?: string };

/** Airbnb and electricity are one calculator with different words. */
function FixedAndUsage({
  title,
  totalName,
  fixedName,
  fixedHint,
  a,
  b,
  compute,
  from,
}: {
  title: string;
  totalName: string;
  fixedName: string;
  fixedHint: string;
  a: Mode;
  b: Mode;
  compute: (s: FixedState) => Outcome;
  from: string;
}) {
  const { s, set, replace } = useCalc<FixedState>();
  const digits = currencyDigits(s.currency);
  const mode = s.mode;
  const m = mode === 'a' ? a : mode === 'b' ? b : null;
  return (
    <CalcLayout>
      <InputPanel
        title={title}
        currency={{ code: s.currency, onCode: (currency) => set({ currency }) }}
      >
        <div className={two}>
          <Amount
            name={totalName}
            digits={digits}
            text={s.total}
            onText={(total) => set({ total })}
          />
          {m ? (
            <Amount
              optional
              name={fixedName}
              hint={fixedHint}
              digits={digits}
              text={s.fixed}
              onText={(fixed) => set({ fixed })}
            />
          ) : null}
        </div>
        <Tiles
          legend="How do you want to split the rest?"
          value={mode}
          onChange={(v) => set({ mode: v })}
          options={[
            ['a', a.name, a.hint],
            ['b', b.name, b.hint],
            ['equal', 'Equally', 'The whole total'],
          ]}
        />
        <PeopleRows
          legend={m ? m.legend : 'Who is sharing'}
          names={s.people}
          onName={(people) => set({ people })}
          onAdd={() => set({ people: newPerson(s.people) })}
          onRemove={(i) =>
            replace(
              { ...s, people: without(s.people, i), a: without(s.a, i), b: without(s.b, i) },
              `${nameOf(s.people, i)} removed.`,
            )
          }
          value={
            m && mode !== 'equal'
              ? (i, name) => (
                  <Plain
                    hideLabel
                    optional
                    name={`${name}: ${m.what}`}
                    placeholder={m.unit}
                    text={s[mode][i] ?? ''}
                    onText={(v) =>
                      set(mode === 'a' ? { a: textAt(s.a, i, v) } : { b: textAt(s.b, i, v) })
                    }
                  />
                )
              : undefined
          }
        />
      </InputPanel>
      <ResultPanel o={compute(s)} from={from} />
    </CalcLayout>
  );
}

export function AirbnbSplitCalculator() {
  return (
    <FixedAndUsage
      title="The stay"
      totalName="Total price, with fees"
      fixedName="Cleaning and service fees in it"
      fixedHint="Shared equally, once"
      a={{
        name: 'By nights',
        hint: 'People stay for different nights',
        what: 'nights stayed',
        legend: 'Who is staying, and how many nights',
        unit: 'Nights',
      }}
      b={{
        name: 'By room',
        hint: 'Better beds pay more',
        what: 'room shares',
        legend: 'Room shares: 2 private room, 1 shared room, 0.5 sofa',
        unit: 'Shares',
      }}
      compute={calcTools['tools/airbnb-split'].compute}
      from="Airbnb cost splitter"
    />
  );
}

export function ElectricitySplitCalculator() {
  return (
    <FixedAndUsage
      title="The power bill"
      totalName="Total on the bill"
      fixedName="Fixed charges in it"
      fixedHint="Standing charge and meter rent. Shared equally"
      a={{
        name: 'By days at home',
        hint: 'Someone was away',
        what: 'days at home',
        legend: 'Days at home in this billing period',
        unit: 'Days',
      }}
      b={{
        name: 'By meter units',
        hint: 'Rooms have sub-meters',
        what: 'units used',
        legend: 'Units used (kWh): this reading minus the last one',
        unit: 'kWh',
      }}
      compute={calcTools['tools/electricity-split'].compute}
      from="Electricity bill splitter"
    />
  );
}

/* -------------------------------------------------------------------------- fuel */

const ECONOMY: Record<Economy, string> = {
  mpgus: 'miles per US gallon',
  mpguk: 'miles per UK gallon',
  l100km: 'litres per 100 km',
  kml: 'km per litre',
};

export function FuelCostCalculator() {
  const { s, set } = useCalc<FuelState>();
  const digits = currencyDigits(s.currency);
  return (
    <CalcLayout>
      <InputPanel
        title="The drive"
        currency={{ code: s.currency, onCode: (currency) => set({ currency }) }}
      >
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <Plain
            name="Distance, one way"
            text={s.distance}
            onText={(distance) => set({ distance })}
          />
          <Select
            name="Distance in"
            value={s.unit}
            onChange={(unit) => set({ unit })}
            options={[
              ['mi', 'miles'],
              ['km', 'kilometres'],
            ]}
          />
          <Plain name="Fuel economy" text={s.economy} onText={(economy) => set({ economy })} />
          <Select
            name="Fuel economy in"
            value={s.economyUnit}
            onChange={(economyUnit) => set({ economyUnit })}
            options={Object.entries(ECONOMY) as [Economy, string][]}
          />
          <Amount
            name="Fuel price"
            digits={digits + 3}
            text={s.price}
            onText={(price) => set({ price })}
          />
          <Select
            name="Price is per"
            value={s.per}
            onChange={(per) => set({ per })}
            options={[
              ['usgal', 'US gallon'],
              ['ukgal', 'UK gallon'],
              ['litre', 'litre'],
            ]}
          />
        </div>
        <Tiles
          legend="Trip"
          value={s.trip}
          onChange={(trip) => set({ trip })}
          options={[
            ['one', 'One way'],
            ['return', 'Round trip', 'Doubles the distance'],
          ]}
        />
        <div className={`${two} mt-5`}>
          <Stepper
            name="People sharing the cost"
            one="person"
            max={100}
            text={s.people}
            onText={(people) => set({ people })}
          />
          <Amount
            optional
            name="Tolls and parking"
            hint="Optional. For the whole trip"
            digits={digits}
            text={s.extra}
            onText={(extra) => set({ extra })}
          />
        </div>
      </InputPanel>
      <ResultPanel o={calcTools['tools/fuel-cost'].compute(s)} from="Fuel cost calculator" />
    </CalcLayout>
  );
}

/* ------------------------------------------------------------------------ couple */

export function CoupleSplitCalculator() {
  const { s, set, replace } = useCalc<CoupleState>();
  const digits = currencyDigits(s.currency);
  const name = (i: number) => nameOf(s.names, i);
  return (
    <CalcLayout>
      <InputPanel
        title="Shared costs"
        currency={{ code: s.currency, onCode: (currency) => set({ currency }) }}
      >
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          {[0, 1].map((i) => (
            <Text
              key={i}
              name={`Person ${i + 1}`}
              text={s.names[i]}
              onText={(v) => set({ names: textAt(s.names, i, v) })}
            />
          ))}
        </div>
        <Tiles
          legend="What is fair?"
          value={s.mode}
          onChange={(mode) => set({ mode })}
          options={[
            ['half', '50/50', 'Half each'],
            ['income', 'By income', 'More pay, more share'],
            ['percent', 'Your own percent'],
          ]}
        />
        {s.mode === 'income' ? (
          <div className={`${two} mt-3`}>
            {[0, 1].map((i) => (
              <Amount
                key={i}
                optional
                name={`${name(i)}: monthly income`}
                digits={digits}
                text={s.incomes[i]}
                onText={(v) => set({ incomes: textAt(s.incomes, i, v) })}
              />
            ))}
          </div>
        ) : null}
        {s.mode === 'percent' ? (
          <div className={`${two} mt-3`}>
            <Plain
              name={`${name(0)} covers`}
              unit="%"
              max={100}
              text={s.percent}
              onText={(percent) => set({ percent })}
            />
          </div>
        ) : null}
        <h3 className={`${labelText} mt-5`}>What each of you paid this month</h3>
        <ul className="mt-2 space-y-2">
          {s.costs.map((c, k) => (
            <Entry
              key={k}
              what={c.what.trim() || `cost ${k + 1}`}
              onRemove={
                s.costs.length > 1
                  ? () =>
                      replace(
                        { ...s, costs: without(s.costs, k) },
                        `${c.what.trim() || `Cost ${k + 1}`} removed.`,
                      )
                  : undefined
              }
            >
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1.4fr_1fr_1fr]">
                <Text
                  className="col-span-2 sm:col-span-1"
                  name="What for"
                  text={c.what}
                  onText={(what) => set({ costs: at(s.costs, k, { what }) })}
                />
                <Amount
                  optional
                  name="Amount"
                  digits={digits}
                  text={c.amount}
                  onText={(amount) => set({ costs: at(s.costs, k, { amount }) })}
                />
                <Select
                  name="Paid by"
                  value={c.paidBy}
                  onChange={(paidBy) => set({ costs: at(s.costs, k, { paidBy }) })}
                  options={paidByOptions(s.names)}
                />
              </div>
            </Entry>
          ))}
        </ul>
        <Add onClick={() => set({ costs: [...s.costs, { what: '', amount: '', paidBy: 0 }] })}>
          Add cost
        </Add>
      </InputPanel>
      <ResultPanel
        o={calcTools['tools/couple-split'].compute(s)}
        from="Couple expense calculator"
        hint="This is exactly what is copied or shared. Incomes are left out."
      />
    </CalcLayout>
  );
}

/* ------------------------------------------------------------------------ income */

export function IncomeSplitCalculator() {
  const { s, set, replace } = useCalc<IncomeState>();
  const digits = currencyDigits(s.currency);
  return (
    <CalcLayout>
      <InputPanel
        title="Costs and pay"
        currency={{ code: s.currency, onCode: (currency) => set({ currency }) }}
      >
        <Amount
          name="Shared costs per month"
          hint="Rent, bills and anything else you share"
          digits={digits}
          text={s.cost}
          onText={(cost) => set({ cost })}
        />
        <PeopleRows
          legend="Take-home pay per month"
          names={s.people}
          onName={(people) => set({ people })}
          onAdd={() => set({ people: newPerson(s.people) })}
          onRemove={(i) =>
            replace(
              { ...s, people: without(s.people, i), pay: without(s.pay, i) },
              `${nameOf(s.people, i)} removed.`,
            )
          }
          value={(i, name) => (
            <Amount
              hideLabel
              optional
              name={`${name}: take-home pay`}
              digits={digits}
              text={s.pay[i] ?? ''}
              onText={(v) => set({ pay: textAt(s.pay, i, v) })}
            />
          )}
        />
      </InputPanel>
      <ResultPanel
        o={calcTools['tools/income-split'].compute(s)}
        from="Salary-based expense splitter"
        hint="This is exactly what is copied or shared. Pay, percentages and what is left are not in it."
      />
    </CalcLayout>
  );
}

/* ------------------------------------------------------------------------- debts */

export function SettleUpCalculator() {
  const { s, set, replace } = useCalc<SettleState>();
  return (
    <CalcLayout>
      <InputPanel
        title="Who owes whom"
        currency={{ code: s.currency, onCode: (currency) => set({ currency }) }}
      >
        <ul className="space-y-2">
          {s.debts.map((d, k) => (
            <Entry
              key={k}
              what={`debt ${k + 1}`}
              onRemove={
                s.debts.length > 1
                  ? () => replace({ ...s, debts: without(s.debts, k) }, `Debt ${k + 1} removed.`)
                  : undefined
              }
            >
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <Select
                  name="This person"
                  value={d.from}
                  onChange={(from) => set({ debts: at(s.debts, k, { from }) })}
                  options={paidByOptions(s.people)}
                />
                <Select
                  name="Owes"
                  value={d.to}
                  onChange={(to) => set({ debts: at(s.debts, k, { to }) })}
                  options={paidByOptions(s.people)}
                />
                <Amount
                  className="col-span-2 sm:col-span-1"
                  optional
                  name="Amount"
                  digits={currencyDigits(s.currency)}
                  text={d.amount}
                  onText={(amount) => set({ debts: at(s.debts, k, { amount }) })}
                />
              </div>
              {d.from === d.to && d.amount ? (
                <p className={`${hintText} mt-2`}>
                  Pick two different people, or this line is ignored.
                </p>
              ) : null}
            </Entry>
          ))}
        </ul>
        <Add onClick={() => set({ debts: [...s.debts, { from: 0, to: 1, amount: '' }] })}>
          Add debt
        </Add>
        <PeopleRows
          legend="Who is in the group"
          names={s.people}
          onName={(people) => set({ people })}
          onAdd={() => set({ people: newPerson(s.people) })}
          onRemove={(i) =>
            replace(
              {
                ...s,
                people: without(s.people, i),
                debts: s.debts.map((d) => ({
                  // A debt with the removed person has nobody to go to; blank it, do not move it.
                  amount: d.from === i || d.to === i ? '' : d.amount,
                  from: payerAfter(d.from, i),
                  to: payerAfter(d.to, i),
                })),
              },
              `${nameOf(s.people, i)} removed, with their debts.`,
            )
          }
        />
      </InputPanel>
      <ResultPanel
        o={calcTools['tools/settle-up'].compute(s)}
        from="Group debt settlement calculator"
      />
    </CalcLayout>
  );
}

/* ---------------------------------------------------------------------- currency */

export function CurrencyConverter({ data }: { data: Rates | null }) {
  const { s, set } = useCalc<CurrencyState>();
  const typed = s.own.trim();
  const bad = typed && !(Number(/^\d*\.?\d+$/.test(typed) ? typed : NaN) > 0);
  return (
    <CalcLayout>
      <InputPanel title="What are you converting?">
        <Amount
          name="Amount"
          digits={currencyDigits(s.from)}
          text={s.amount}
          onText={(amount) => set({ amount })}
        />
        <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-end gap-2">
          {/* A typed rate belongs to the pair it was typed for. */}
          <CurrencyBox name="From" code={s.from} onCode={(from) => set({ from, own: '' })} />
          <button
            type="button"
            className={`${quiet} !min-h-12 !px-3`}
            aria-label="Swap currencies"
            onClick={() => set({ from: s.to, to: s.from, own: '' })}
          >
            <span aria-hidden="true">⇄</span>
          </button>
          <CurrencyBox name="To" code={s.to} onCode={(to) => set({ to, own: '' })} />
        </div>
        <div className={`${two} mt-4`}>
          <Plain
            optional
            name="Card or exchange fee"
            unit="%"
            hint="Optional. Many cards add one abroad"
            text={s.fee}
            onText={(fee) => set({ fee })}
          />
          <div className="min-w-0">
            <label htmlFor="own-rate" className={labelText}>
              Your own rate: 1 {s.from} in {s.to}
            </label>
            <input
              id="own-rate"
              dir="ltr"
              inputMode="decimal"
              autoComplete="off"
              className={`${field} mt-1.5 tabular-nums ${bad ? 'border-down' : 'border-line'}`}
              value={s.own}
              onChange={(e) => set({ own: e.target.value })}
              aria-invalid={bad ? true : undefined}
              aria-describedby="own-rate-e own-rate-h"
            />
            <FieldError
              id="own-rate-e"
              text={bad ? 'Enter a number above zero, like 1.25.' : undefined}
            />
            <p id="own-rate-h" className={`${hintText} mt-1.5`}>
              Optional. Used in place of the published rate
            </p>
          </div>
        </div>
        <p className={`${hintText} mt-4`}>
          {data
            ? `Published rates are the European Central Bank’s of ${data.date}. Your bank or card will use its own.`
            : 'Published rates are not available right now. Type the rate from your bank or card.'}
        </p>
      </InputPanel>
      <ResultPanel o={calcTools['tools/currency'].compute(s, data)} from="Currency converter" />
    </CalcLayout>
  );
}

/* ----------------------------------------------------------------------- wedding */

export function WeddingBudgetCalculator() {
  const { s, set, replace } = useCalc<WeddingState>();
  return (
    <CalcLayout>
      <InputPanel
        title="Your budget"
        currency={{ code: s.currency, onCode: (currency) => set({ currency }) }}
      >
        <div className={two}>
          <Amount
            name="Total budget"
            digits={currencyDigits(s.currency)}
            text={s.budget}
            onText={(budget) => set({ budget })}
          />
          <Stepper
            name="Guests"
            one="guest"
            max={100000}
            text={s.guests}
            onText={(guests) => set({ guests })}
          />
        </div>
        <fieldset className="mt-5 min-w-0">
          <legend className={labelText}>What to spend it on, in percent</legend>
          <ul className="mt-2 space-y-2">
            {s.rows.map((r, k) => (
              <li key={k} className="flex items-start gap-2">
                <Text
                  className="flex-1"
                  hideLabel
                  name={`Name of item ${k + 1}`}
                  text={r.what}
                  onText={(what) => set({ rows: at(s.rows, k, { what }) })}
                />
                <Plain
                  className="w-[5.5rem] shrink-0"
                  hideLabel
                  optional
                  max={100}
                  unit="%"
                  name={`${r.what.trim() || `Item ${k + 1}`}: percent`}
                  text={r.percent}
                  onText={(percent) => set({ rows: at(s.rows, k, { percent }) })}
                />
                {s.rows.length > 1 ? (
                  <button
                    type="button"
                    className="calc-remove"
                    aria-label={`Remove ${r.what.trim() || `item ${k + 1}`}`}
                    onClick={() =>
                      replace(
                        { ...s, rows: without(s.rows, k) },
                        `${r.what.trim() || `Item ${k + 1}`} removed.`,
                      )
                    }
                  >
                    <span aria-hidden="true">✕</span>
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          <Add onClick={() => set({ rows: [...s.rows, { what: '', percent: '' }] })}>Add item</Add>
        </fieldset>
      </InputPanel>
      <ResultPanel
        o={calcTools['tools/wedding-budget'].compute(s)}
        from="Wedding budget calculator"
      />
    </CalcLayout>
  );
}

/* ----------------------------------------------------------------- travel budget */

export function TravelBudgetPlanner() {
  const { s, set } = useCalc<TravelState>();
  const digits = currencyDigits(s.currency);
  const money = (
    key: 'getting' | 'stay' | 'food' | 'local' | 'fun',
    name: string,
    hint: string,
  ) => (
    <Amount
      optional
      name={name}
      hint={hint}
      digits={digits}
      text={s[key]}
      onText={(v) => set({ [key]: v })}
    />
  );
  return (
    <CalcLayout>
      <InputPanel
        title="Your trip"
        currency={{ code: s.currency, onCode: (currency) => set({ currency }) }}
      >
        <div className="grid gap-3 min-[360px]:grid-cols-2 sm:grid-cols-3 sm:gap-4">
          <Stepper
            name="Travellers"
            one="traveller"
            max={100}
            text={s.travellers}
            onText={(travellers) => set({ travellers })}
          />
          <Stepper name="Days" one="day" max={366} text={s.days} onText={(days) => set({ days })} />
          <Stepper
            name="Nights to pay for"
            one="night"
            min={0}
            max={366}
            text={s.nights}
            onText={(nights) => set({ nights })}
          />
        </div>
        <h3 className="mt-6 border-t border-line pt-5 text-[1.05rem] font-semibold text-ink">
          Getting there and sleeping
        </h3>
        <div className={`${two} mt-3`}>
          {money('getting', 'Flights, trains and visas', 'Per person')}
          {money('stay', 'Place to stay', 'Per night, for the group')}
        </div>
        <h3 className="mt-6 text-[1.05rem] font-semibold text-ink">Per person, per day</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-3 sm:gap-4">
          {money('food', 'Food and drink', 'Per person, per day')}
          {money('local', 'Local transport', 'Per person, per day')}
          {money('fun', 'Activities', 'Per person, per day')}
        </div>
        <div className={`${two} mt-5`}>
          <Plain
            optional
            name="Extra for surprises"
            unit="%"
            text={s.buffer}
            onText={(buffer) => set({ buffer })}
          />
        </div>
      </InputPanel>
      <ResultPanel o={calcTools['tools/travel-budget'].compute(s)} from="Travel budget planner" />
    </CalcLayout>
  );
}

/* ------------------------------------------------------------------ trip wrapped */

const SIZE = 1080;

/** Draws the recap as a square picture. The same drawing is the preview and the download. */
function drawCard(canvas: HTMLCanvasElement, title: string, lines: string[]) {
  const c = canvas.getContext('2d');
  if (!c) return;
  const font = getComputedStyle(document.body).fontFamily;
  // Shrinks the type until the line fits, so a long name is never cut off.
  const write = (text: string, y: number, px: number, weight: number) => {
    let size = px;
    do c.font = `${weight} ${size}px ${font}`;
    while (c.measureText(text).width > SIZE - 160 && (size -= 2) > 16);
    c.fillText(text, 80, y, SIZE - 160);
  };
  c.fillStyle = '#102442';
  c.fillRect(0, 0, SIZE, SIZE);
  c.fillStyle = '#ffffff';
  write(title, 170, 76, 700);
  lines.forEach((l, i) => write(l, 300 + i * 105, 44, 500));
  c.fillStyle = '#cbd5e1';
  write('Made with Waves, openwaves.ai', SIZE - 80, 32, 500);
}

function CardPreview({ title, lines }: { title: string; lines: string[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true;
    // Drawn once the page's font is in, or the picture would keep the fallback.
    void document.fonts.ready.then(() => {
      if (live && canvas.current) drawCard(canvas.current, title, lines);
    });
    return () => {
      live = false;
    };
  }, [title, lines]);
  return (
    <div className="mt-5">
      <h3 className="text-[1rem] font-semibold text-ink">The picture</h3>
      <canvas
        ref={canvas}
        width={SIZE}
        height={SIZE}
        role="img"
        aria-label={`Picture of the recap. ${title}. ${lines.join('. ')}.`}
        className="mt-2 aspect-square w-full max-w-[24rem] rounded-[16px] bg-[#102442]"
      />
      <button
        type="button"
        className={`${quiet} mt-3`}
        onClick={async () => {
          // The preview may still be waiting for the font, so draw it here too.
          await document.fonts.ready;
          if (!canvas.current) return;
          drawCard(canvas.current, title, lines);
          canvas.current.toBlob((blob) => {
            if (!blob) return;
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'trip-recap.png';
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          });
        }}
      >
        Save as picture
      </button>
    </div>
  );
}

export function TripWrappedCalculator() {
  const { s, set, replace } = useCalc<WrappedState>();
  const o = calcTools['tools/trip-wrapped'].compute(s);
  const [title, ...lines] = o.share ?? [];
  return (
    <CalcLayout>
      <InputPanel
        title="Your trip"
        currency={{ code: s.currency, onCode: (currency) => set({ currency }) }}
      >
        <Text name="Name of the trip" text={s.title} onText={(v) => set({ title: v })} />
        <PeopleRows
          legend="Who came along"
          names={s.people}
          onName={(people) => set({ people })}
          onAdd={() => set({ people: newPerson(s.people) })}
          onRemove={(i) =>
            replace(
              {
                ...s,
                people: without(s.people, i),
                rows: s.rows.map((r) => ({
                  ...r,
                  // Nobody else paid the removed person's expenses; blank them, do not move them.
                  amount: r.paidBy === i ? '' : r.amount,
                  paidBy: payerAfter(r.paidBy, i),
                })),
              },
              `${nameOf(s.people, i)} removed, with what they paid.`,
            )
          }
        />
        <h3 className={`${labelText} mt-5`}>What you paid for</h3>
        <ul className="mt-2 space-y-2">
          {s.rows.map((r, k) => {
            const put = (patch: Partial<typeof r>) => set({ rows: at(s.rows, k, patch) });
            return (
              <Entry
                key={k}
                what={r.what.trim() || `expense ${k + 1}`}
                onRemove={
                  s.rows.length > 1
                    ? () =>
                        replace(
                          { ...s, rows: without(s.rows, k) },
                          `${r.what.trim() || `Expense ${k + 1}`} removed.`,
                        )
                    : undefined
                }
              >
                <div className="grid gap-2 min-[360px]:grid-cols-2">
                  <Text name="What" text={r.what} onText={(what) => put({ what })} />
                  <Select
                    name="Kind"
                    value={r.kind}
                    onChange={(kind) => put({ kind })}
                    options={KINDS.map((x) => [x, x])}
                  />
                  <Amount
                    optional
                    name="Amount"
                    digits={currencyDigits(s.currency)}
                    text={r.amount}
                    onText={(amount) => put({ amount })}
                  />
                  <Select
                    name="Paid by"
                    value={r.paidBy}
                    onChange={(paidBy) => put({ paidBy })}
                    options={paidByOptions(s.people)}
                  />
                </div>
              </Entry>
            );
          })}
        </ul>
        <Add
          onClick={() =>
            set({ rows: [...s.rows, { what: '', kind: 'Food', amount: '', paidBy: 0 }] })
          }
        >
          Add expense
        </Add>
      </InputPanel>
      <ResultPanel o={o} from="Friendship expense recap">
        {title ? <CardPreview key={title + lines.join()} title={title} lines={lines} /> : null}
      </ResultPanel>
    </CalcLayout>
  );
}
