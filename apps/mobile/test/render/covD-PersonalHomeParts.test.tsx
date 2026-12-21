// @vitest-environment happy-dom
import { Text } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CardTitle,
  MoneyToolsRow,
  MonthPill,
  PersonalUpcomingCard,
  PrivacyPill,
  QuickActions,
  UpcomingRowView,
  usePersonalUpcoming,
} from '@/components/personal/PersonalHomeParts';
import { activeStrings } from '@/i18n';

import { mountB, wait } from './covD-F3-util';

const h = vi.hoisted(() => ({
  push: vi.fn(),
  openPlanning: vi.fn(),
  changeRent: vi.fn(async () => undefined),
  skipRaise: vi.fn(),
  toast: vi.fn(),
  auth: { session: { user: { id: 'u1' } }, isGuest: false, profile: { country_code: 'IN' } },
}));
vi.mock('@/lib/navigation', () => ({ router: { push: h.push, back: vi.fn(), navigate: vi.fn() } }));
vi.mock('@/lib/openPlanning', () => ({ openPlanning: h.openPlanning }));
vi.mock('@/lib/auth', () => ({ useAuth: () => h.auth }));
vi.mock('@/data/personalDates', () => ({
  useDateOccurrences: () => [
    {
      key: 'k1',
      source: 'date',
      kind: 'anniversary',
      id: 'd1',
      name: 'Wedding',
      date: '2026-06-20',
      inDays: 5,
      years: null,
    },
  ],
}));
vi.mock('@/data/personalWealth', () => ({
  usePersonalWealth: () => ({ investments: [], properties: [], tenancies: [] }),
  useWealthWrites: () => ({ changeRent: h.changeRent }),
}));
vi.mock('@/data/personal', async (orig) => ({
  ...(await orig<object>()),
  usePersonalLedger: () => ({ txns: [], recurrings: [], budgets: [] }),
}));
vi.mock('@/data/vehicles', () => ({ usePersonalVehicles: () => ({ vehicles: [], licences: [] }) }));
vi.mock('@/data/kids', () => ({ useKids: () => [] }));
vi.mock('@/lib/raiseSkips', () => ({ skipRaise: h.skipRaise, useRaiseSkips: () => new Set() }));
vi.mock('@/components/IncomeSource', () => ({
  useSourceLabel: () => (c: string | null) => (c ? `src:${c}` : ''),
}));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: h.toast }) }));

const t = activeStrings();
const ph = t.personalHome;
const fmt = (a: bigint, c: string) => `${c} ${a}`;

beforeEach(() => {
  h.push.mockClear();
  h.openPlanning.mockClear();
});

const dateItem = (kind: string, source = 'date') => ({
  key: `k-${kind}`,
  source,
  kind,
  id: `id-${kind}`,
  name: 'Asha',
  date: '2026-06-20',
  inDays: 5,
  years: kind === 'work_anniversary' ? 3 : null,
});

describe('UpcomingRowView', () => {
  it('a bill row goes to its rule; overdue and today pills', async () => {
    const m = await mountB(
      <>
        <UpcomingRowView
          fmt={fmt}
          last={false}
          row={
            {
              key: 'b1',
              kind: 'bill',
              tone: 'neutral',
              inDays: -2,
              date: '2026-06-13',
              ruleId: 'r1',
              title: 'Rent',
              amount: 100n,
              currency: 'INR',
            } as never
          }
        />
        <UpcomingRowView
          fmt={fmt}
          last
          row={
            {
              key: 'b2',
              kind: 'bill',
              tone: 'neutral',
              inDays: 0,
              date: '2026-06-15',
              href: '/x',
              income: true,
            } as never
          }
        />
        <UpcomingRowView
          fmt={fmt}
          last
          row={
            {
              key: 'b3',
              kind: 'bill',
              tone: 'neutral',
              inDays: 3,
              date: '2026-06-18',
              ruleId: 'r3',
              category: null,
            } as never
          }
        />
      </>,
    );
    expect(m.text()).toContain(ph.overdue);
    expect(m.text()).toContain(ph.today);
    expect(m.text()).toContain('INR 100');
    await m.press(/Rent/, 0);
    expect(h.push).toHaveBeenCalledWith('/personal/source/r1');
    await m.press(new RegExp(ph.expected), 0);
    expect(h.push).toHaveBeenCalledWith('/x');
    await m.unmount();
  });

  it('date rows run their action or open the date', async () => {
    const m = await mountB(
      <>
        {['family_birthday', 'work_anniversary', 'festival', 'anniversary', 'my_birthday'].map(
          (k) => (
            <UpcomingRowView
              key={k}
              fmt={fmt}
              last={false}
              row={
                {
                  key: k,
                  kind: 'date',
                  tone: 'neutral',
                  inDays: 5,
                  date: null,
                  item: dateItem(k, k === 'festival' ? 'festival' : 'date'),
                } as never
              }
            />
          ),
        )}
        <UpcomingRowView
          fmt={fmt}
          last
          row={
            {
              key: 'f2',
              kind: 'date',
              tone: 'neutral',
              inDays: 5,
              date: null,
              item: { ...dateItem('my_birthday'), source: 'festival' },
            } as never
          }
        />
      </>,
    );
    const rows = m.all(/./).filter((n) => n.getAttribute('role') === 'button');
    for (const r of rows) r.click();
    await wait(20);
    expect(h.openPlanning).toHaveBeenCalled();
    expect(h.push).toHaveBeenCalledWith({
      pathname: '/dates/edit',
      params: { id: 'id-my_birthday' },
    });
    expect(h.push).toHaveBeenCalledWith('/dates');
    await m.unmount();
  });

  it('a raise row is the raise card: apply and not now', async () => {
    const prompt = {
      key: 'rz',
      tenancyId: 't',
      propertyId: 'p',
      pct: 5,
      anniversary: '2026-07-01',
      from: '2026-07-05',
      rule: { currency: 'INR' },
      oldAmount: 2000000n,
      newAmount: 2100000n,
    };
    const m = await mountB(
      <UpcomingRowView
        fmt={fmt}
        last
        row={
          { key: 'r', kind: 'bill', tone: 'neutral', inDays: 1, date: null, raise: prompt } as never
        }
      />,
    );
    await m.press(t.wealth.raiseApply);
    expect(h.changeRent).toHaveBeenCalled();
    expect(h.skipRaise).toHaveBeenCalledWith('rz');
    await wait();
    h.changeRent.mockImplementationOnce(async () => Promise.reject(new Error('x')));
    await m.press(t.wealth.raiseApply);
    expect(h.toast).toHaveBeenCalledWith(t.wealth.raiseFailed, 'negative');
    await wait();
    await m.press(t.wealth.raiseNotNow);
    expect(h.skipRaise).toHaveBeenCalledTimes(2);
    await m.unmount();
  });
});

describe('cards and strips', () => {
  it('PersonalUpcomingCard empty and full', async () => {
    const m = await mountB(<PersonalUpcomingCard rows={[]} fmt={fmt} />);
    expect(m.text()).toContain(ph.emptyUpcomingTitle);
    await m.press(ph.addBill);
    await m.press(t.vehicles.vehicles);
    expect(h.push).toHaveBeenCalledWith('/vehicles');
    await m.rerender(
      <PersonalUpcomingCard
        fmt={fmt}
        rows={
          [1, 2, 3, 4].map((i) => ({
            key: `b${i}`,
            kind: 'bill',
            tone: 'neutral',
            inDays: i,
            date: '2026-06-20',
            ruleId: `r${i}`,
            title: `Bill ${i}`,
          })) as never
        }
      />,
    );
    expect(m.text()).toContain('Bill 3');
    expect(m.text()).not.toContain('Bill 4');
    await m.press(`${t.homeToday.seeAll}, ${ph.upcomingTitle}`);
    expect(h.push).toHaveBeenCalledWith('/personal/upcoming');
    await m.unmount();
  });

  it('CardTitle badge, QuickActions, MoneyToolsRow, PrivacyPill, MonthPill', async () => {
    const tap = vi.fn();
    const m = await mountB(
      <>
        <CardTitle title="Bills" count={120} />
        <CardTitle title="Plain" action="Open" onAction={tap} />
        <QuickActions
          tiles={[1, 2, 3, 4, 5].map((i) => ({
            key: `q${i}`,
            icon: 'add',
            label: `Q${i}`,
            onPress: tap,
            tone: i % 2 ? 'brand' : 'positive',
          }))}
        />
        <MoneyToolsRow
          tiles={[{ key: 'm', icon: 'add', label: 'Tool', onPress: tap, tint: 'mint' }]}
        />
        <PrivacyPill label="Private" onPress={tap} />
        <MonthPill label="June" spokenLabel="Pick month" onPress={tap} />
        <MonthPill label="May" spokenLabel="x" />
      </>,
    );
    expect(m.text()).toContain('99+');
    await m.press('Open, Plain');
    await m.press('Q5');
    await m.press('Tool');
    await m.press('Private');
    await m.press('Pick month. June');
    expect(tap.mock.calls.length).toBeGreaterThanOrEqual(5);
    await m.unmount();
  });
});

function Upcoming({ limit }: { limit: number }) {
  const rows = usePersonalUpcoming(
    { txns: [], recurrings: [], currency: 'INR', today: '2026-06-15' },
    limit,
  );
  return <Text>{rows.map((r) => r.key).join(',') || 'none'}</Text>;
}

describe('usePersonalUpcoming', () => {
  it('merges the signed-in person’s dates, none for a guest', async () => {
    const m = await mountB(<Upcoming limit={3} />);
    expect(m.text()).not.toBe('none');
    await m.unmount();
    h.auth.isGuest = true;
    const m2 = await mountB(<Upcoming limit={0} />);
    expect(m2.text()).toBe('none');
    h.auth.isGuest = false;
    await m2.unmount();
  });
});
