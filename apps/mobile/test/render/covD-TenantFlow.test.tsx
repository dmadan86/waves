// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TENANT_STEPS, TenantFlow } from '@/components/wealth/TenantFlow';
import { activeStrings, fill } from '@/i18n';

import { mountB, skipTapGates } from './covD-F3-util';

vi.mock('@/components/standard/DatePicker', () => import('./covD-F3-datepicker'));
vi.mock('@/lib/navigation', () => ({ router: { back: vi.fn(), push: vi.fn() } }));

const t = activeStrings();
const w = t.wealth;
const cont = t.personalSetup.cont;

beforeEach(() => {
  vi.restoreAllMocks();
  skipTapGates();
});

describe('TenantFlow', () => {
  it('walks every step to a monthly tenant with escalation', async () => {
    const done = vi.fn();
    const m = await mountB(
      <TenantFlow
        currency="INR"
        region="IN"
        today="2026-06-01"
        offset={1}
        total={TENANT_STEPS + 1}
        onSkip={vi.fn()}
        onDone={done}
      />,
    );
    expect(m.text()).toContain(w.tenantNameQ);
    await m.type(0, '  Ravi ');
    await m.type(w.tenantPhone, '98765');
    await m.press(cont);
    expect(m.text()).toContain(w.rentQ);
    await m.type(0, '25000');
    await m.press(w.frequencies.quarterly);
    await m.press(w.frequencies.monthly);
    await m.press(cont);
    expect(m.text()).toContain(w.invDayQ);
    await m.press(`${t.personalSetup.dayLabel} +`);
    await m.press(cont);
    await m.type(0, '50000');
    await m.press(cont);
    expect(m.text()).toContain(w.startEndQ);
    await m.press(w.endDate);
    await m.press('pick-date');
    await m.press(cont);
    expect(m.text()).toContain(w.escalationQ);
    await m.press(fill(w.escalationPct, { pct: 5 }));
    expect(done).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Ravi',
        phone: '98765',
        frequency: 'monthly',
        day: 2,
        endDate: '2026-05-17',
        escalationPct: 5,
      }),
    );
    await m.unmount();
  });

  it('weekly rent asks for a start date; skips and overlap', async () => {
    const done = vi.fn();
    const skip = vi.fn();
    const others = [{ start: '2020-01-01', end: '2020-12-31' }];
    const m = await mountB(
      <TenantFlow
        currency="INR"
        region="US"
        today="2026-06-01"
        offset={0}
        total={TENANT_STEPS}
        onSkip={skip}
        onDone={done}
        others={others as never}
      />,
    );
    await m.press(t.personalSetup.skip);
    expect(skip).toHaveBeenCalled();
    await m.type(0, 'Sam');
    await m.press(cont);
    await m.type(0, '100');
    await m.press(w.frequencies.weekly);
    await m.press(cont);
    expect(m.text()).toContain(w.invStartQ);
    await m.press(t.personalSetup.skip);
    // deposit: skip
    await m.press(t.personalSetup.skip);
    expect(m.text()).toContain(w.startEndQ);
    await m.press(t.personalSetup.skip);
    await m.press(t.personalSetup.skip);
    expect(done).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Sam',
        frequency: 'weekly',
        escalationPct: null,
        deposit: 0n,
      }),
    );
    await m.unmount();
  });

  it('an overlapping start blocks Continue', async () => {
    const done = vi.fn();
    const others = [{ start: '2026-01-01', end: null }];
    const m = await mountB(
      <TenantFlow
        currency="INR"
        region="IN"
        today="2026-06-01"
        offset={0}
        total={TENANT_STEPS}
        onSkip={vi.fn()}
        onDone={done}
        others={others as never}
      />,
    );
    await m.type(0, 'Ann');
    await m.press(cont);
    await m.type(0, '100');
    await m.press(cont);
    await m.press(cont);
    await m.press(cont);
    expect(m.text()).toContain(w.startEndQ);
    expect(m.text()).toContain(w.errOverlap);
    await m.press(cont);
    expect(m.text()).toContain(w.startEndQ);
    expect(m.text()).not.toContain(w.escalationQ);
    expect(done).not.toHaveBeenCalled();
    await m.unmount();
  });

  it('picks no escalation', async () => {
    const done = vi.fn();
    const m = await mountB(
      <TenantFlow
        currency="INR"
        region="IN"
        today="2026-06-01"
        offset={0}
        total={TENANT_STEPS}
        onSkip={vi.fn()}
        onDone={done}
      />,
    );
    await m.type(0, 'Ann');
    await m.press(cont);
    await m.type(0, '100');
    await m.press(cont);
    await m.press(cont);
    await m.press(cont);
    expect(m.text()).toContain(w.startEndQ);
    expect(m.text()).not.toContain(w.errOverlap);
    await m.press(cont);
    expect(m.text()).toContain(w.escalationQ);
    await m.press(w.escalationNone);
    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Ann', escalationPct: null }),
    );
    await m.unmount();
  });
});
