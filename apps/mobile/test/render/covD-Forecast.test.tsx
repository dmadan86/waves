// @vitest-environment happy-dom
import { createElement as ce, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ForecastChart } from '@/components/forecast/ForecastChart';
import { ForecastHomeCard } from '@/components/forecast/ForecastHomeCard';
import { GoalDetailSheet } from '@/components/forecast/GoalDetailSheet';
import { GoalSheet } from '@/components/forecast/GoalSheet';
import { CashSheet, IncomeSheet } from '@/components/forecast/IncomeSheet';

import { fakeClock } from './covD-F5-util';
import { mount, type Mounted } from './covD-mount';

const h = vi.hoisted(() => ({
  push: vi.fn(),
  save: vi.fn(async () => undefined),
  fc: {
    loaded: true,
    currency: 'USD',
    view: {
      goals: [] as unknown[],
      target: null as null | { today: bigint },
      asks: [] as unknown[],
    },
  },
}));
const btn = (label: string, onClick?: () => void) =>
  ce('button', { key: label, 'aria-label': label, onClick }, label);
vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  Sheet: ({
    children,
    visible,
    onClose,
  }: {
    children: ReactNode;
    visible: boolean;
    onClose: () => void;
  }) => (visible ? ce('div', null, btn('sheet-close', onClose), children) : null),
  ChipRow: ({
    options,
    onChange,
  }: {
    options: { value: string; label: string }[];
    onChange: (v: string) => void;
  }) =>
    ce(
      'div',
      null,
      options.map((o) => btn(`chip:${o.label}`, () => onChange(o.value))),
    ),
}));
vi.mock('@/components/standard/DatePicker', () => ({
  default: ({ onChange }: { onChange: (e: { type: string }, d?: Date) => void }) =>
    ce(
      'div',
      null,
      btn('pick-date', () => onChange({ type: 'set' }, new Date('2027-05-01T12:00:00'))),
      btn('dismiss-date', () => onChange({ type: 'dismissed' })),
    ),
}));
vi.mock('@/components/wealth/parts', () => ({
  useWealthMoney: () => (n: bigint, c: string) => `${c} ${n}`,
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ session: { user: { id: 'u1' } } }) }));
vi.mock('@/lib/planNudge/settings', () => ({
  saveForecastMissing: (...a: unknown[]) => h.save(...(a as [])),
}));
vi.mock('@/lib/forecast/useForecast', () => ({ useForecast: () => h.fc }));
vi.mock('@/lib/navigation', () => ({ router: { push: (...a: unknown[]) => h.push(...a) } }));
vi.mock('@/lib/forecast/chartPath', () => ({
  bandGeometry: (points: unknown[]) =>
    points.length
      ? {
          zeroY: points.length > 1 ? 10 : null,
          band: 'M0 0',
          lowLine: 'M0 0',
          expectedLine: 'M0 0',
          lowest: points.length > 1 ? { x: 1, y: 2 } : null,
        }
      : null,
}));

const clickRe = async (m: Mounted, re: RegExp) => {
  const all = Array.from(m.el.querySelectorAll('[aria-label]')).filter((n) =>
    re.test(n.getAttribute('aria-label') ?? ''),
  ) as HTMLElement[];
  for (const n of all) await m.press(n.getAttribute('aria-label')!);
  return all.length;
};

describe('forecast', () => {
  it('ForecastHomeCard: not loaded, setup, needs, today+goal and routing', async () => {
    h.fc.loaded = false;
    const n = await mount(<ForecastHomeCard />);
    expect(n.text()).toBe('');
    await n.unmount();
    h.fc.loaded = true;

    const cases: [unknown, unknown[], unknown[], unknown][] = [
      [null, [], [], '/personal/forecast'],
      [
        null,
        [{ kind: 'income' }, { kind: 'history', weeks: 3 }],
        [],
        { pathname: '/personal/forecast', params: { open: 'income' } },
      ],
      [
        null,
        [{ kind: 'cash' }, { kind: 'history', weeks: 2 }],
        [],
        { pathname: '/personal/entry', params: { kind: 'expense' } },
      ],
      [{ today: 5000n }, [], [{ name: 'Car', status: 'tight' }], '/personal/forecast'],
      [{ today: 5000n }, [], [{ name: 'Car', status: 'short' }], '/personal/forecast'],
      [{ today: 5000n }, [], [{ name: 'Car', status: 'done' }], '/personal/forecast'],
    ];
    for (const [target, asks, goals, route] of cases) {
      h.fc.view = { target: target as never, asks, goals };
      const m = await mount(<ForecastHomeCard />);
      await m.press('forecast-home-card');
      expect(h.push).toHaveBeenLastCalledWith(route);
      await m.unmount();
    }
    expect(h.save).toHaveBeenCalledWith('u1', true);
  });

  it('ForecastChart draws when there is geometry', async () => {
    for (const points of [[], [{}], [{}, {}]]) {
      const m = await mount(
        <ForecastChart points={points as never} lowestDate="2027-01-01" summary="Chart summary" />,
      );
      expect(m.byLabel('Chart summary')).not.toBeNull();
      await m.unmount();
    }
  });

  it('GoalSheet: chips, typing, date, icon, live maths, save and delete', async () => {
    const tick = fakeClock();
    const onSave = vi.fn();
    const onDelete = vi.fn();
    const m = await mount(
      <GoalSheet
        visible
        goal={null}
        currency="USD"
        today="2026-12-17"
        onSave={onSave}
        onClose={vi.fn()}
      />,
    );
    const chips = Array.from(m.el.querySelectorAll('[aria-label^="chip:"]')) as HTMLElement[];
    chips[0]!.click();
    await m.type('goal-name', 'Bike');
    await m.type('goal-amount', '1200');
    await m.press('goal-date');
    await m.press('dismiss-date');
    await m.press('goal-date');
    await m.press('pick-date');
    const icons = Array.from(m.el.querySelectorAll('[aria-selected]')) as HTMLElement[];
    icons[icons.length - 1]?.click();
    await clickRe(m, /^Icon /);
    expect(m.byId('goal-live')).not.toBeNull();
    tick();
    await m.press('goal-save');
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Bike', target: 120000n, dueDate: '2027-05-01' }),
    );
    await m.unmount();

    const goal = {
      id: 'g1',
      name: 'Trip',
      currency: 'USD',
      target: 5000n,
      dueDate: '2026-12-01',
      saved: 6000n,
      startFrom: null,
      priority: 1,
      icon: 'car-outline',
    };
    const e = await mount(
      <GoalSheet
        visible
        goal={goal as never}
        currency="USD"
        today="2026-12-17"
        onSave={onSave}
        onDelete={onDelete}
        onClose={vi.fn()}
      />,
    );
    expect(e.text().length).toBeGreaterThan(0);
    tick();
    await e.press(/Delete/i);
    expect(onDelete).toHaveBeenCalledWith('g1');
    await e.unmount();
    vi.useRealTimers();
  });

  it('GoalDetailSheet: levers expand, statuses, edit, kid goal', async () => {
    const onEdit = vi.fn();
    const onClose = vi.fn();
    const goal = {
      id: 'g1',
      name: 'Car',
      target: 100000n,
      dueDate: '2027-06-01',
      perMonth: 5000n,
      perDay: 200n,
      status: 'short',
      shortBy: 3000n,
      fromKid: false,
      levers: [
        {
          kind: 'trim',
          savesPerMonth: 1000n,
          items: [{ category: 'food' }],
          remainderPerMonth: 200n,
          explain: ['Cut food'],
        },
        {
          kind: 'trim',
          savesPerMonth: 1000n,
          items: [{ category: 'food' }, { category: 'fun' }],
          remainderPerMonth: 0n,
          explain: ['Cut more'],
        },
        { kind: 'moveDate', newDate: '2027-09-01', explain: ['Later'] },
        { kind: 'lowerTarget', newTarget: 80000n, explain: ['Less'] },
      ],
    };
    const m = await mount(
      <GoalDetailSheet goal={goal as never} currency="USD" onEdit={onEdit} onClose={onClose} />,
    );
    expect(m.text()).toContain('Car');
    const rows = Array.from(m.el.querySelectorAll('[role="button"]')) as HTMLElement[];
    for (const r of rows.slice(0, 4)) r.click();
    await m.rerender(
      <GoalDetailSheet goal={goal as never} currency="USD" onEdit={onEdit} onClose={onClose} />,
    );
    await m.press(/^Edit$/);
    expect(onEdit).toHaveBeenCalledWith('g1');
    await m.press('sheet-close');
    expect(onClose).toHaveBeenCalled();
    for (const status of ['done', 'tight', 'onTrack']) {
      await m.rerender(
        <GoalDetailSheet
          goal={{ ...goal, status, shortBy: 0n, levers: [], fromKid: true } as never}
          currency="USD"
          onEdit={onEdit}
          onClose={onClose}
        />,
      );
    }
    await m.rerender(
      <GoalDetailSheet goal={null} currency="USD" onEdit={onEdit} onClose={onClose} />,
    );
    expect(m.text()).toBe('');
    await m.unmount();
  });

  it('IncomeSheet: every shape, weekdays, remove, save; CashSheet', async () => {
    const tick = fakeClock();
    const onSave = vi.fn();
    const m = await mount(
      <IncomeSheet
        visible
        stream={null}
        currency="USD"
        today="2026-12-17"
        onSave={onSave}
        onClose={vi.fn()}
      />,
    );
    await m.type('income-amount', '2500');
    await m.press('income-date');
    await m.press('pick-date');
    for (const re of [/^chip:.*/]) {
      const chips = Array.from(m.el.querySelectorAll('[aria-label]')).filter((n) =>
        re.test(n.getAttribute('aria-label') ?? ''),
      ) as HTMLElement[];
      for (const c of chips) {
        await m.press(c.getAttribute('aria-label')!);
        // periodic: every-months field; daily: weekday toggles; rental: end date
        const inputs = m.el.querySelectorAll('input');
        if (inputs.length > 2) await m.type(2, '6x');
        const days = Array.from(m.el.querySelectorAll('[aria-selected]')) as HTMLElement[];
        days.slice(0, 2).forEach((d) => d.click());
      }
    }
    await m.press(chipsLabel(m, 0));
    tick();
    await m.press('income-save');
    expect(onSave).toHaveBeenCalled();
    await m.unmount();

    const onRemove = vi.fn();
    const stream = {
      id: 's1',
      name: 'Salary',
      shape: 'fixed',
      currency: 'USD',
      amount: 300000n,
      cadence: 'monthly',
      interval: 1,
      secondDay: null,
      anchorDate: '2026-12-01',
      endDate: null,
      workDays: [0, 1, 2, 3, 4],
      low: null,
      expected: null,
      source: 'declared',
    };
    const e = await mount(
      <IncomeSheet
        visible
        stream={stream as never}
        currency="USD"
        today="2026-12-17"
        onSave={onSave}
        onRemove={onRemove}
        onClose={vi.fn()}
      />,
    );
    tick();
    await e.press(/Remove/i);
    expect(onRemove).toHaveBeenCalledWith('s1');
    await e.unmount();

    const cashSave = vi.fn();
    const c = await mount(
      <CashSheet visible cash={12345n} currency="USD" onSave={cashSave} onClose={vi.fn()} />,
    );
    tick();
    await c.press('cash-save');
    expect(cashSave).toHaveBeenCalledWith(12345n);
    const clear = Array.from(c.el.querySelectorAll('[role="button"]')).find(
      (b) =>
        b.getAttribute('data-testid') !== 'cash-save' &&
        b.getAttribute('aria-label') !== 'sheet-close',
    ) as HTMLElement;
    tick();
    clear.click();
    expect(cashSave).toHaveBeenCalledWith(null);
    await c.unmount();
    const c2 = await mount(
      <CashSheet visible cash={null} currency="USD" onSave={cashSave} onClose={vi.fn()} />,
    );
    await c2.type('cash-amount', '10');
    await c2.unmount();
    vi.useRealTimers();
  });
});

function chipsLabel(m: Mounted, i: number): string {
  const chips = Array.from(m.el.querySelectorAll('[aria-label^="chip:"]'));
  return chips[i]!.getAttribute('aria-label')!;
}
