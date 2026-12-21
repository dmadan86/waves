// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BankLoanDetail } from '@/components/personal/BankLoanDetail';
import { activeStrings } from '@/i18n';

import { mountB, wait } from './covD-F3-util';

const h = vi.hoisted(() => ({
  txns: [] as unknown[],
  mutateAsync: vi.fn(async (_x: unknown) => undefined),
}));
vi.mock('@/components/standard/DatePicker', () => import('./covD-F3-datepicker'));
vi.mock('@/data/personal', async (orig) => ({
  ...(await orig<object>()),
  usePersonalLedger: () => ({ txns: h.txns }),
}));
vi.mock('@/data/personalWealth', () => ({
  useRecordWrites: () => ({ upsert: { mutateAsync: h.mutateAsync, isPending: false } }),
}));

const t = activeStrings();
const lt = t.loanTerms;

const loan = {
  id: 'l1',
  direction: 'borrowed',
  counterpart: 'Bank',
  principal: 1_000_000n,
  currency: 'INR',
  note: null,
  startDate: '2026-01-05',
  status: 'active',
  kind: 'bank',
  rateBps: 1200,
  tenureMonths: 12,
  frequency: 'monthly',
  events: [
    { id: 'e1', type: 'prepay', date: '2026-03-01', amount: 50_000n, mode: 'tenure' },
    { id: 'e2', type: 'rate', date: '2026-04-01', rateBps: 1100, mode: 'emi' },
  ],
} as never;

beforeEach(() => {
  h.mutateAsync.mockReset();
  h.mutateAsync.mockImplementation(async () => undefined);
});

describe('BankLoanDetail', () => {
  it('returns nothing for a loan without terms', async () => {
    const m = await mountB(
      <BankLoanDetail loan={{ ...(loan as object), kind: 'friend' } as never} today="2026-02-01" />,
    );
    expect(m.text()).toBe('');
    await m.unmount();
  });

  it('shows the summary, schedule and timeline; marks a payment', async () => {
    const m = await mountB(<BankLoanDetail loan={loan} today="2026-02-01" />);
    expect(m.text()).toContain(lt.instalment);
    expect(m.text()).toContain(lt.schedule);
    expect(m.text()).toContain(lt.prepaid);
    expect(m.text()).toContain('11%');
    await m.press(lt.markPaid);
    expect(h.mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ recordKind: 'txn' }));
    h.mutateAsync.mockImplementationOnce(async () => {
      throw new Error('offline');
    });
    await wait();
    const before = m.text().length;
    await m.press(lt.markPaid);
    expect(h.mutateAsync).toHaveBeenCalledTimes(2);
    expect(m.text().length).toBeGreaterThan(before);
    await m.unmount();
  });

  it('records a prepayment through the event sheet', async () => {
    const m = await mountB(
      <BankLoanDetail loan={{ ...(loan as object), events: [] } as never} today="2026-02-01" />,
    );
    await m.press(lt.prepay);
    expect(m.text()).toContain(lt.whatChanges);
    await m.press(new RegExp(`^${lt.date}`));
    await m.press('pick-date');
    const amount = m.inputs()[0]!;
    expect(amount).toBeTruthy();
    await m.type(0, '500');
    await m.press(lt.modeTenure);
    await m.press(lt.save);
    expect(h.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ recordKind: 'loan', recordId: 'l1' }),
    );
    await m.unmount();
  });

  it('records a rate change, and shows a save error', async () => {
    const m = await mountB(<BankLoanDetail loan={loan} today="2026-02-01" />);
    await m.press(lt.rateChange, m.all(lt.rateChange).length - 1);
    await m.type(lt.newRate, '9,5');
    await m.press(lt.modeEmi);
    h.mutateAsync.mockImplementationOnce(async () => {
      throw new Error('nope');
    });
    await m.press(lt.save);
    expect(h.mutateAsync).toHaveBeenCalled();
    expect(m.text()).toContain(lt.whatChanges);
    await m.unmount();
  });
});
