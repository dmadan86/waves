// @vitest-environment happy-dom
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AddReminderSheet } from '@/components/personal/AddReminderSheet';
import { AskCard, askChatHref } from '@/components/personal/AskCard';
import { PayoffPlanner } from '@/components/personal/PayoffPlanner';
import { BillRow, OptionGrid, WalletIllustration, tintAt } from '@/components/personal/SetupParts';
import { activeStrings } from '@/i18n';

import { mountB, skipTapGates } from './covD-F3-util';

const h = vi.hoisted(() => ({
  push: vi.fn(),
  mutate: vi.fn(),
  save: vi.fn(),
  toast: vi.fn(),
  pending: false,
}));
vi.mock('@/components/standard/DatePicker', () => import('./covD-F3-datepicker'));
vi.mock('@/lib/navigation', () => ({ router: { push: h.push, back: vi.fn() } }));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: h.toast }) }));
vi.mock('@/data/personal', async (orig) => ({
  ...(await orig<object>()),
  useUpsertPersonalRecord: () => ({ mutate: h.mutate, isPending: h.pending }),
}));
vi.mock('@/data/personalDates', () => ({
  useSaveDate: () => ({ save: h.save, isPending: false }),
}));

const t = activeStrings();
const ph = t.personalHome;
const lt = t.loanTerms;

beforeEach(() => {
  vi.restoreAllMocks();
  skipTapGates();
  for (const f of [h.push, h.mutate, h.save, h.toast]) f.mockReset();
});

describe('AddReminderSheet', () => {
  it('a reminder with an amount saves a recurring bill', async () => {
    const close = vi.fn();
    h.mutate.mockImplementation((_r, o: { onSuccess: () => void }) => o.onSuccess());
    const m = await mountB(
      <AddReminderSheet visible currency="INR" today="2026-06-01" onClose={close} />,
    );
    await m.type(ph.reminderTitle, ' Insurance ');
    await m.type(ph.reminderAmount, '1500');
    await m.press(ph.repeatYearly);
    await m.press(new RegExp(`^${ph.reminderDate}: `));
    await m.press('pick-date');
    await m.press(t.common.save);
    expect(h.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ recordKind: 'recurring' }),
      expect.anything(),
    );
    expect(close).toHaveBeenCalled();
    await m.unmount();
  });

  it('a reminder without an amount saves a date; failures toast', async () => {
    h.save.mockImplementation((_d, _ok, fail: () => void) => fail());
    const m = await mountB(
      <AddReminderSheet
        visible
        currency="INR"
        today="2026-06-01"
        initialTitle="Mum"
        onClose={vi.fn()}
      />,
    );
    await m.press(t.common.save);
    expect(h.save).toHaveBeenCalledWith(
      expect.objectContaining({ label: 'other', name: 'Mum', day: 1, month: 6 }),
      expect.any(Function),
      expect.any(Function),
    );
    expect(h.toast).toHaveBeenCalledWith(t.couldNotSave, 'negative');
    h.mutate.mockImplementation((_r, o: { onError: () => void }) => o.onError());
    await m.type(ph.reminderAmount, '10');
    await m.press(t.common.save);
    expect(h.toast).toHaveBeenCalledTimes(2);
    await m.press(t.common.cancel);
    await m.unmount();
  });
});

describe('AskCard', () => {
  it('builds chat links with and without a chip', () => {
    expect(askChatHref(undefined)).toEqual({ pathname: '/personal/ask', params: {} });
    const href = askChatHref('g1', { chip: { kind: 'where' } as never, label: 'Where?' });
    expect(href.params).toMatchObject({ space: 'g1', q: 'Where?', go: '1' });
  });

  it('opens the chat, the mic and each chip', async () => {
    const chips = [
      { kind: 'up', category: 'food', pct: 20 },
      { kind: 'where' },
      { kind: 'subs' },
    ] as never;
    const m = await mountB(<AskCard chips={chips} categoryLabel={(c) => `cat:${c}`} space="g1" />);
    expect(m.text()).toContain('cat:food');
    await m.press(t.askCard.title);
    await m.press(t.askCard.speak);
    expect(h.push).toHaveBeenCalledWith({ pathname: '/voice', params: { group: 'g1' } });
    await m.press(t.askCard.chipWhere);
    await m.press(t.askCard.chipSubs);
    expect(h.push).toHaveBeenCalledTimes(4);
    await m.rerender(<AskCard chips={[]} categoryLabel={(c) => c} tinted />);
    await m.press(t.askCard.speak);
    expect(h.push).toHaveBeenLastCalledWith({ pathname: '/voice', params: { scope: 'personal' } });
    await m.unmount();
  });
});

const bank = (
  id: string,
  name: string,
  principal: bigint,
  rateBps: number,
  extra: object = {},
) => ({
  id,
  direction: 'borrowed',
  counterpart: name,
  principal,
  currency: 'INR',
  note: null,
  startDate: '2026-01-05',
  status: 'active',
  kind: 'bank',
  rateBps,
  tenureMonths: 24,
  frequency: 'monthly',
  ...extra,
});

describe('PayoffPlanner', () => {
  it('needs two loans; compares strategies and takes an extra payment', async () => {
    const one = await mountB(
      <PayoffPlanner
        loans={[bank('a', 'A', 100000n, 900)] as never}
        txns={[]}
        currency="INR"
        today="2026-06-01"
      />,
    );
    expect(one.text()).toBe('');
    await one.unmount();
    const loans = [
      bank('a', 'Car loan', 500000n, 900),
      bank('b', 'Card', 100000n, 3600),
      bank('c', 'Lent', 100000n, 100, { direction: 'lent' }),
      bank('d', 'USD', 100000n, 100, { currency: 'USD' }),
    ];
    const m = await mountB(
      <PayoffPlanner loans={loans as never} txns={[]} currency="INR" today="2026-06-01" />,
    );
    expect(m.text()).toContain(lt.planner);
    expect(m.text()).toContain('1. Card');
    await m.press(lt.snowball);
    expect(m.text()).toContain('1. Card');
    await m.type(0, '1000');
    expect(m.text()).toContain(lt.debtFree);
    await m.unmount();
  });
});

describe('SetupParts', () => {
  it('OptionGrid picks; BillRow steps the day and removes', async () => {
    const pick = vi.fn();
    const remove = vi.fn();
    function Host() {
      const [day, setDay] = useState(31);
      const [amount, setAmount] = useState(0n);
      return (
        <>
          <OptionGrid
            value="b"
            onChange={pick}
            options={[
              { value: 'a', label: 'Rent', icon: 'home-outline' },
              { value: 'b', label: 'Food', icon: 'fast-food-outline' },
              { value: 'c', label: 'Fun', icon: 'happy-outline' },
            ]}
          />
          <BillRow
            name="Power"
            icon="flash-outline"
            tintIndex={7}
            currency="INR"
            amount={amount}
            day={day}
            dayLabel="Day"
            amountLabel="amount"
            removeLabel="Remove power"
            onAmount={setAmount}
            onDay={setDay}
            onRemove={remove}
          />
          <WalletIllustration height={80} />
        </>
      );
    }
    const m = await mountB(<Host />);
    await m.press('Rent');
    expect(pick).toHaveBeenCalledWith('a');
    await m.press('Day +'); // disabled at 31
    await m.press('Day −');
    expect(m.text()).toContain('30');
    await m.type(0, '250');
    await m.press('Remove power');
    expect(remove).toHaveBeenCalled();
    expect(tintAt(6)).toBe('lilac');
    await m.unmount();
  });
});
