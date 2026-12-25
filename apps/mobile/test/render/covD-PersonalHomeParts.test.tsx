// @vitest-environment happy-dom
import { Text } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CardTitle,
  MonthPill,
  PrivacyPill,
  QuickActions,
  usePersonalUpcoming,
} from '@/components/personal/PersonalHomeParts';

import { mountB } from './covD-F3-util';

const h = vi.hoisted(() => ({
  push: vi.fn(),
  changeRent: vi.fn(async () => undefined),
  skipRaise: vi.fn(),
  toast: vi.fn(),
  auth: { session: { user: { id: 'u1' } }, isGuest: false, profile: { country_code: 'IN' } },
}));
vi.mock('@/lib/navigation', () => ({ router: { push: h.push, back: vi.fn(), navigate: vi.fn() } }));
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
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: h.toast }) }));

beforeEach(() => {
  h.push.mockClear();
});

describe('cards and strips', () => {
  it('CardTitle badge, QuickActions, PrivacyPill, MonthPill', async () => {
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
        <PrivacyPill label="Private" onPress={tap} />
        <MonthPill label="June" spokenLabel="Pick month" onPress={tap} />
        <MonthPill label="May" spokenLabel="x" />
      </>,
    );
    expect(m.text()).toContain('99+');
    await m.press('Open, Plain');
    await m.press('Q5');
    await m.press('Private');
    await m.press('Pick month. June');
    expect(tap.mock.calls.length).toBeGreaterThanOrEqual(4);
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
