'use client';

import {
  Add,
  Amount,
  CalcLayout,
  Checks,
  CurrencyBox,
  Entry,
  InputPanel,
  PeopleRows,
  Plain,
  ResultPanel,
  Select,
  Text,
  Tiles,
  at,
  hintText,
  labelText,
  textAt,
  useCalc,
  without,
} from '@/components/calc-ui';
import {
  BELONGINGS,
  CONDITION_LABEL,
  calcTools,
  nameOf,
  type BillState,
  type FurnitureState,
  type InsuranceState,
  type NoiseState,
  type RentState,
  type RestaurantState,
  type TripState,
} from '@/lib/calc-results';
import {
  CLAIM_CHANCE,
  FURNITURE_LIFE,
  TYPICAL_CLAIM_SHARE,
  type ClaimChance,
  type Condition,
  type FurnitureType,
} from '@/lib/home-math';
import { parseAmount } from '@/lib/calc-format';
import { currencyDigits, formatMinor, sumMinor } from '@/lib/split-math';

/* The screens of the calculators at the top level of the site. The sums are in lib/calc-results.ts. */

const two = 'grid gap-3 sm:grid-cols-2 sm:gap-4';
const newPerson = (names: string[]) => [...names, `Person ${names.length + 1}`];
export const paidByOptions = (names: string[]): [number, string][] =>
  names.map((_, i) => [i, nameOf(names, i)]);

/** Who paid, once person `i` is gone: nobody else paid for it, so the caller blanks the amount. */
export const payerAfter = (paidBy: number, i: number) =>
  paidBy === i ? 0 : paidBy > i ? paidBy - 1 : paidBy;

/* ------------------------------------------------------------------ split a bill */

export function SplitBillCalculator() {
  const { s, set, replace } = useCalc<BillState>();
  const digits = currencyDigits(s.currency);
  const n = s.people.length;
  return (
    <CalcLayout>
      <InputPanel
        title="The bill"
        currency={{ code: s.currency, onCode: (currency) => set({ currency }) }}
      >
        {s.mode !== 'items' ? (
          <Amount
            name="Bill total"
            digits={digits}
            text={s.total}
            onText={(total) => set({ total })}
          />
        ) : null}
        <Tiles
          legend="How do you want to split it?"
          value={s.mode}
          onChange={(mode) => set({ mode })}
          options={[
            ['equal', 'Equally'],
            ['amounts', 'By amounts'],
            ['shares', 'By shares'],
            ['percent', 'By percent'],
            ['items', 'Item by item'],
          ]}
        />
        <PeopleRows
          legend="Who is sharing"
          names={s.people}
          onName={(people) => set({ people })}
          onAdd={() =>
            set({
              people: newPerson(s.people),
              shares: textAt(s.shares, n, '1'),
              items: s.items.map((it) => ({ ...it, people: [...it.people, true] })),
            })
          }
          onRemove={(i) =>
            replace(
              {
                ...s,
                people: without(s.people, i),
                amounts: without(s.amounts, i),
                shares: without(s.shares, i),
                percent: without(s.percent, i),
                items: s.items.map((it) => ({ ...it, people: without(it.people, i) })),
              },
              `${nameOf(s.people, i)} removed.`,
            )
          }
          value={
            s.mode === 'amounts'
              ? (i, name) => (
                  <Amount
                    hideLabel
                    optional
                    name={`${name}: amount`}
                    digits={digits}
                    text={s.amounts[i] ?? ''}
                    onText={(v) => set({ amounts: textAt(s.amounts, i, v) })}
                  />
                )
              : s.mode === 'shares'
                ? (i, name) => (
                    <Plain
                      hideLabel
                      optional
                      name={`${name}: shares`}
                      unit="×"
                      text={s.shares[i] ?? ''}
                      onText={(v) => set({ shares: textAt(s.shares, i, v) })}
                    />
                  )
                : s.mode === 'percent'
                  ? (i, name) => (
                      <Plain
                        hideLabel
                        optional
                        max={100}
                        name={`${name}: percent`}
                        unit="%"
                        text={s.percent[i] ?? ''}
                        onText={(v) => set({ percent: textAt(s.percent, i, v) })}
                      />
                    )
                  : undefined
          }
        />
        {s.mode === 'items' ? (
          <div className="mt-5">
            <h3 className={labelText}>Items</h3>
            <ul className="mt-2 space-y-2">
              {s.items.map((it, k) => (
                <Entry
                  key={k}
                  what={`item ${k + 1}`}
                  onRemove={
                    s.items.length > 1
                      ? () =>
                          replace({ ...s, items: without(s.items, k) }, `Item ${k + 1} removed.`)
                      : undefined
                  }
                >
                  <Amount
                    optional
                    name={`Item ${k + 1} price`}
                    digits={digits}
                    text={it.amount}
                    onText={(amount) => set({ items: at(s.items, k, { amount }) })}
                  />
                  <Checks
                    legend="Shared by"
                    names={s.people}
                    checked={it.people}
                    onChange={(people) => set({ items: at(s.items, k, { people }) })}
                  />
                </Entry>
              ))}
            </ul>
            <Add
              onClick={() =>
                set({ items: [...s.items, { amount: '', people: s.people.map(() => true) }] })
              }
            >
              Add item
            </Add>
          </div>
        ) : null}
      </InputPanel>
      <ResultPanel o={calcTools['split-bill-calculator'].compute(s)} from="Split bill calculator" />
    </CalcLayout>
  );
}

/* -------------------------------------------------------------------------- rent */

export function RentSplitCalculator() {
  const { s, set, replace } = useCalc<RentState>();
  return (
    <CalcLayout>
      <InputPanel
        title="Rent and rooms"
        currency={{ code: s.currency, onCode: (currency) => set({ currency }) }}
      >
        <Amount
          name="Total rent per month"
          hint="For the whole home"
          digits={currencyDigits(s.currency)}
          text={s.rent}
          onText={(rent) => set({ rent })}
        />
        <Tiles
          legend="How do you want to split it?"
          value={s.mode}
          onChange={(mode) => set({ mode })}
          options={[
            ['equal', 'Equally', 'Rooms are about the same'],
            ['size', 'By room size', 'A bigger room pays more'],
          ]}
        />
        <PeopleRows
          legend={s.mode === 'size' ? 'Roommates and room sizes' : 'Roommates'}
          names={s.people}
          onName={(people) => set({ people })}
          onAdd={() => set({ people: newPerson(s.people) })}
          onRemove={(i) =>
            replace(
              { ...s, people: without(s.people, i), sizes: without(s.sizes, i) },
              `${nameOf(s.people, i)} removed.`,
            )
          }
          value={
            s.mode === 'size'
              ? (i, name) => (
                  <Plain
                    hideLabel
                    optional
                    name={`${name}: room size`}
                    placeholder="Size"
                    text={s.sizes[i] ?? ''}
                    onText={(v) => set({ sizes: textAt(s.sizes, i, v) })}
                  />
                )
              : undefined
          }
        />
        {s.mode === 'size' ? (
          <p className={`${hintText} mt-2`}>
            Square feet or square metres, as long as it is the same for every room. Leave out shared
            space such as the kitchen.
          </p>
        ) : null}
      </InputPanel>
      <ResultPanel o={calcTools['rent-split-calculator'].compute(s)} from="Rent split calculator" />
    </CalcLayout>
  );
}

/* -------------------------------------------------------------------------- trip */

export function TripExpenseCalculator() {
  const { s, set, replace } = useCalc<TripState>();
  const digits = currencyDigits(s.currency);
  return (
    <CalcLayout>
      <InputPanel
        title="Trip expenses"
        currency={{ code: s.currency, onCode: (currency) => set({ currency }) }}
      >
        <PeopleRows
          legend="Who is on the trip"
          names={s.people}
          onName={(people) => set({ people })}
          onAdd={() =>
            set({
              people: newPerson(s.people),
              spends: s.spends.map((x) => ({ ...x, among: [...x.among, true] })),
            })
          }
          onRemove={(i) =>
            replace(
              {
                ...s,
                people: without(s.people, i),
                spends: s.spends.map((x) => ({
                  ...x,
                  amount: x.paidBy === i ? '' : x.amount,
                  paidBy: payerAfter(x.paidBy, i),
                  among: without(x.among, i),
                })),
              },
              `${nameOf(s.people, i)} removed, with what they paid.`,
            )
          }
        />
        <h3 className={`${labelText} mt-5`}>Who paid for what</h3>
        <ul className="mt-2 space-y-2">
          {s.spends.map((x, k) => (
            <Entry
              key={k}
              what={x.what.trim() || `expense ${k + 1}`}
              onRemove={
                s.spends.length > 1
                  ? () =>
                      replace(
                        { ...s, spends: without(s.spends, k) },
                        `${x.what.trim() || `Expense ${k + 1}`} removed.`,
                      )
                  : undefined
              }
            >
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1.4fr_1fr_1fr]">
                <Text
                  className="col-span-2 sm:col-span-1"
                  name="What for"
                  text={x.what}
                  onText={(what) => set({ spends: at(s.spends, k, { what }) })}
                />
                <Amount
                  optional
                  name="Amount"
                  digits={digits}
                  text={x.amount}
                  onText={(amount) => set({ spends: at(s.spends, k, { amount }) })}
                />
                <Select
                  name="Paid by"
                  value={x.paidBy}
                  onChange={(paidBy) => set({ spends: at(s.spends, k, { paidBy }) })}
                  options={paidByOptions(s.people)}
                />
              </div>
              <Checks
                legend="Shared by"
                names={s.people}
                checked={x.among}
                onChange={(among) => set({ spends: at(s.spends, k, { among }) })}
              />
            </Entry>
          ))}
        </ul>
        <Add
          onClick={() =>
            set({
              spends: [
                ...s.spends,
                { what: '', amount: '', paidBy: 0, among: s.people.map(() => true) },
              ],
            })
          }
        >
          Add expense
        </Add>
      </InputPanel>
      <ResultPanel
        o={calcTools['trip-expense-calculator'].compute(s)}
        from="Trip expense calculator"
      />
    </CalcLayout>
  );
}

/* -------------------------------------------------------------------- restaurant */

export function RestaurantBillCalculator() {
  const { s, set, replace } = useCalc<RestaurantState>();
  const digits = currencyDigits(s.currency);
  return (
    <CalcLayout>
      <InputPanel
        title="The bill"
        currency={{ code: s.currency, onCode: (currency) => set({ currency }) }}
      >
        <Amount
          name="Food and drink, before tax"
          digits={digits}
          text={s.food}
          onText={(food) => set({ food })}
        />
        <div className={`${two} mt-1`}>
          <div>
            <Tiles
              legend="Tax"
              value={s.taxMode}
              onChange={(taxMode) => set({ taxMode })}
              options={[
                ['percent', 'Percent'],
                ['amount', 'Amount'],
              ]}
            />
            <div className="mt-2">
              {s.taxMode === 'percent' ? (
                <Plain
                  hideLabel
                  optional
                  name="Tax percent"
                  unit="%"
                  text={s.taxPercent}
                  onText={(taxPercent) => set({ taxPercent })}
                />
              ) : (
                <Amount
                  hideLabel
                  optional
                  name="Tax on the receipt"
                  digits={digits}
                  text={s.taxAmount}
                  onText={(taxAmount) => set({ taxAmount })}
                />
              )}
            </div>
          </div>
          <div>
            <Tiles
              legend="Tip"
              value={s.tipOn}
              onChange={(tipOn) => set({ tipOn })}
              options={[
                ['pre', 'Before tax'],
                ['post', 'On the total'],
              ]}
            />
            <div className="mt-2">
              <Plain
                hideLabel
                optional
                name="Tip percent"
                unit="%"
                text={s.tip}
                onText={(tip) => set({ tip })}
              />
            </div>
          </div>
        </div>
        <Tiles
          legend="How do you want to split it?"
          value={s.mode}
          onChange={(mode) => set({ mode })}
          options={[
            ['equal', 'Equally', 'Everyone pays the same'],
            ['food', 'By what each ordered', 'Tax and tip follow the food'],
          ]}
        />
        <PeopleRows
          legend={s.mode === 'food' ? 'Who is paying, and what they ordered' : 'Who is paying'}
          min={1}
          names={s.people}
          onName={(people) => set({ people })}
          onAdd={() => set({ people: newPerson(s.people) })}
          onRemove={(i) =>
            replace(
              { ...s, people: without(s.people, i), foods: without(s.foods, i) },
              `${nameOf(s.people, i)} removed.`,
            )
          }
          value={
            s.mode === 'food'
              ? (i, name) => (
                  <Amount
                    hideLabel
                    optional
                    name={`${name}: own food and drink`}
                    digits={digits}
                    text={s.foods[i] ?? ''}
                    onText={(v) => set({ foods: textAt(s.foods, i, v) })}
                  />
                )
              : undefined
          }
        />
      </InputPanel>
      <ResultPanel
        o={calcTools['restaurant-bill-calculator'].compute(s)}
        from="Restaurant bill calculator"
      />
    </CalcLayout>
  );
}

/* --------------------------------------------------------------------- household */

export function UsedFurnitureCalculator() {
  const { s, set } = useCalc<FurnitureState>();
  return (
    <CalcLayout>
      <InputPanel
        title="The item"
        currency={{ code: s.currency, onCode: (currency) => set({ currency }) }}
      >
        <div className={two}>
          <Amount
            name="Price when new"
            digits={currencyDigits(s.currency)}
            text={s.price}
            onText={(price) => set({ price })}
          />
          <Plain
            name="Age in years"
            hint="Half a year is 0.5"
            text={s.age}
            onText={(age) => set({ age })}
          />
        </div>
        <Tiles
          legend="What is it?"
          value={s.type}
          onChange={(type) => set({ type })}
          options={(Object.keys(FURNITURE_LIFE) as FurnitureType[]).map((k) => [
            k,
            FURNITURE_LIFE[k].label,
            `Usual life ${FURNITURE_LIFE[k].years} years`,
          ])}
        />
        <Tiles
          legend="Condition"
          value={s.condition}
          onChange={(condition) => set({ condition })}
          options={(Object.keys(CONDITION_LABEL) as Condition[]).map((k) => [
            k,
            CONDITION_LABEL[k],
          ])}
        />
      </InputPanel>
      <ResultPanel
        o={calcTools['used-furniture-price-calculator'].compute(s)}
        from="Used furniture price calculator"
      />
    </CalcLayout>
  );
}

export function NoisyNeighbourCalculator() {
  const { s, set } = useCalc<NoiseState>();
  return (
    <CalcLayout>
      <InputPanel title="Disturbed nights">
        <div className={two}>
          <Plain
            name="Nights disturbed per week"
            max={7}
            text={s.nights}
            onText={(nights) => set({ nights })}
          />
          <Plain
            name="Hours of sleep lost per night"
            max={24}
            text={s.hours}
            onText={(hours) => set({ hours })}
          />
          <Plain name="For how many months" text={s.months} onText={(months) => set({ months })} />
        </div>
        <details
          className="group mt-5 rounded-[14px] border border-line px-4"
          open={s.rate ? true : undefined}
        >
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-[0.95rem] [&::-webkit-details-marker]:hidden font-medium text-ink">
            Put a value on your time (optional)
            <span
              aria-hidden="true"
              className="text-xl leading-none text-blue transition-transform group-open:rotate-45"
            >
              +
            </span>
          </summary>
          <div className={`${two} pb-4`}>
            <Amount
              optional
              name="What an hour is worth to you"
              hint="Your hourly pay, for example"
              digits={currencyDigits(s.currency)}
              text={s.rate}
              onText={(rate) => set({ rate })}
            />
            <CurrencyBox
              name="Currency"
              code={s.currency}
              onCode={(currency) => set({ currency })}
            />
          </div>
        </details>
      </InputPanel>
      <ResultPanel
        o={calcTools['noisy-neighbour-cost-calculator'].compute(s)}
        from="Noisy neighbour cost calculator"
      />
    </CalcLayout>
  );
}

export function ContentsInsuranceCalculator() {
  const { s, set } = useCalc<InsuranceState>();
  const digits = currencyDigits(s.currency);
  // Once anything is in the list, its sum is the value; typing a value clears the list.
  const listed = s.list.some((x) => x.trim());
  const plain = s.list.every((x) => !x.trim() || parseAmount(x, digits) !== null);
  const total = listed && plain ? sumMinor(s.list, digits) : null;
  return (
    <CalcLayout>
      <InputPanel
        title="What you own"
        currency={{ code: s.currency, onCode: (currency) => set({ currency }) }}
      >
        <Amount
          name="Cost to replace your belongings"
          hint={listed ? 'Added up from the list below. Typing here clears the list.' : undefined}
          digits={digits}
          optional={listed}
          text={listed ? (total === null ? '' : formatMinor(total, digits)) : s.value}
          onText={(value) => set({ value, list: BELONGINGS.map(() => '') })}
        />
        <details className="group mt-4 rounded-[14px] border border-line px-4">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-[0.95rem] [&::-webkit-details-marker]:hidden font-medium text-ink">
            Not sure? Add your belongings up
            <span
              aria-hidden="true"
              className="text-xl leading-none text-blue transition-transform group-open:rotate-45"
            >
              +
            </span>
          </summary>
          <p className={hintText}>Enter roughly what each group would cost to buy again.</p>
          <div className={`${two} pt-3 pb-4`}>
            {BELONGINGS.map((name, i) => (
              <Amount
                key={name}
                optional
                name={name}
                digits={digits}
                text={s.list[i]}
                onText={(v) => set({ list: textAt(s.list, i, v) })}
              />
            ))}
          </div>
        </details>
        <h3 className="mt-6 border-t border-line pt-5 text-[1.05rem] font-semibold text-ink">
          The policy
        </h3>
        <div className={`${two} mt-3`}>
          <Amount
            name="Premium per year"
            digits={digits}
            text={s.premium}
            onText={(premium) => set({ premium })}
          />
          <Amount
            name="Deductible (excess)"
            hint="What you pay first on a claim"
            digits={digits}
            text={s.excess}
            onText={(excess) => set({ excess })}
          />
        </div>
        <Tiles
          legend="Chance of a claim in a year"
          value={s.chance}
          onChange={(chance) => set({ chance })}
          options={(Object.keys(CLAIM_CHANCE) as ClaimChance[]).map((k) => [
            k,
            `${k[0].toUpperCase()}${k.slice(1)}`,
            `${Math.round(CLAIM_CHANCE[k] * 100)}% a year`,
          ])}
        />
        <p className={`${hintText} mt-2`}>
          These are settings to choose from, not statistics for your area. One claim is assumed to
          cost {TYPICAL_CLAIM_SHARE * 100}% of what you own.
        </p>
      </InputPanel>
      <ResultPanel
        o={calcTools['contents-insurance-calculator'].compute(s)}
        from="Renters insurance calculator"
      />
    </CalcLayout>
  );
}
