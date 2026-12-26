'use client';

import {
  Amount,
  CalcLayout,
  CurrencyBox,
  InputPanel,
  ResultPanel,
  Stepper,
  headingText,
  hintText,
  labelText,
  useCalc,
} from '@/components/calc-ui';
import { Check, House, Suitcase } from '@/components/icons';
import { ROOM_LABEL, STAY_MAX, computeStay, stayOutcome, type StayInputs } from '@/lib/guest-stay';
import type { StayRoom } from '@/lib/home-math';
import { currencyDigits } from '@/lib/split-math';

const ROOMS: [StayRoom, string, string][] = [
  ['own', 'Full rent share', '0%'],
  ['shared', '50% rent share', '50%'],
  ['sofa', '25% rent share', '100%'],
];

export function GuestStayCalculator() {
  const { s, set } = useCalc<StayInputs>();
  const digits = currencyDigits(s.currency);
  const { errors } = computeStay(s);
  return (
    <CalcLayout>
      <InputPanel title="Stay details" icon={<Suitcase className="h-6 w-6 text-blue" />}>
        <div className="grid gap-3 min-[360px]:grid-cols-2 sm:gap-5">
          <Stepper
            name="Residents"
            one="resident"
            max={STAY_MAX.residents}
            text={s.residents}
            onText={(residents) => set({ residents })}
            hint="People who live there. We add the guest for you."
          />
          <Stepper
            name="Nights stayed"
            one="night"
            max={STAY_MAX.nights}
            text={s.nights}
            onText={(nights) => set({ nights })}
          />
        </div>

        <fieldset className="mt-5 min-w-0">
          <legend className={labelText}>Where will the guest sleep?</legend>
          <div className="mt-2 grid grid-cols-3 gap-2 sm:gap-3">
            {ROOMS.map(([room, rule, x]) => (
              <label
                key={room}
                className="relative flex cursor-pointer flex-col items-center rounded-[14px] border border-line bg-paper px-1.5 py-3 text-center has-checked:border-accent has-checked:bg-accent-wash has-checked:shadow-[inset_0_0_0_1px_var(--w-accent)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
              >
                <input
                  type="radio"
                  name="stay-room"
                  value={room}
                  checked={s.room === room}
                  onChange={() => set({ room })}
                  className="peer sr-only"
                />
                <span
                  aria-hidden="true"
                  className="absolute end-2 top-2 hidden h-5 w-5 place-items-center rounded-full bg-accent text-accent-ink peer-checked:grid"
                >
                  <Check className="h-3.5 w-3.5" />
                </span>
                <span
                  aria-hidden="true"
                  className="calc-room"
                  style={{ backgroundPosition: `${x} 0` }}
                />
                <span className="mt-2 text-[0.9rem] font-semibold text-ink">
                  {ROOM_LABEL[room]}
                </span>
                <span className="text-[0.78rem] leading-snug text-ink-2">{rule}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-line pt-5">
          <h3 className={headingText}>
            <House className="h-6 w-6 text-blue" /> Household costs
          </h3>
          <CurrencyBox
            inline
            name="Currency"
            code={s.currency}
            onCode={(currency) => set({ currency })}
          />
        </div>
        <p className={`${hintText} mt-1`}>
          Whole-home amounts. Changing the currency does not convert them.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
          <Amount
            name="Monthly rent"
            hint="For the whole home"
            digits={digits}
            text={s.rent}
            onText={(rent) => set({ rent })}
            error={errors.rent}
          />
          <Amount
            name="Monthly utilities"
            hint="Power, water, internet"
            digits={digits}
            text={s.utilities}
            onText={(utilities) => set({ utilities })}
          />
          <Amount
            className="col-span-2 sm:col-span-1"
            optional
            name="Daily groceries"
            hint="Optional. For everyone, guest included"
            digits={digits}
            text={s.groceries}
            onText={(groceries) => set({ groceries })}
          />
        </div>
      </InputPanel>
      <ResultPanel
        o={stayOutcome(s)}
        title="Message for your guest"
        hint="It has the guest’s shares only, not your full bills. It leaves this device only if you send it."
      />
    </CalcLayout>
  );
}
