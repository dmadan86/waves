// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fill, STRINGS_BY_LANGUAGE } from '@/i18n';
import { HouseholdHome } from '@/components/HouseholdHome';
import { OwedCard } from '@/components/OwedCard';
import { LanguageChoiceList } from '@/components/LanguageChoiceList';
import { mount } from './covB-dom';

const env = vi.hoisted(() => ({
  push: vi.fn(),
  progress: { hasBudget: false, fraction: 0, onTrack: true, left: 0n, over: 0n },
  owed: { isLoading: false, data: { rows: [] as unknown[], totals: [] as unknown[] } },
  lang: {
    stored: null as string | null,
    language: 'en',
    phoneLanguage: 'en',
    setLanguage: vi.fn(async () => undefined),
    restartNeeded: false,
  },
  canRestart: true,
  restarts: 0,
}));

vi.mock('@/lib/navigation', () => ({ router: { push: env.push } }));
vi.mock('@/lib/householdHome', () => ({
  monthProgress: () => env.progress,
  billWhen: (r: { when: unknown }) => r.when,
  billPayer: () => 'm1',
  billPaysLine: (_t: unknown, name: string, when: string) => `${name} pays ${when}`,
}));
vi.mock('@/components/Category', () => ({ CategoryBadge: () => null }));
vi.mock('@/components/household/RentalsRow', () => ({
  RentalsRow: (p: { amountText: string }) => <span>rentals {p.amountText}</span>,
}));
vi.mock('@/components/household/VehiclesRow', () => ({ VehiclesRow: () => <span>vehicles</span> }));
vi.mock('@/components/household/KidsRow', () => ({ KidsRow: () => <span>kids</span> }));
vi.mock('@/components/household/RemindersRow', () => ({
  RemindersRow: () => <span>reminders</span>,
}));
vi.mock('@/data/hooks', () => ({ useOwedByGroup: () => env.owed }));
vi.mock('@/i18n/language', () => ({ useLanguage: () => env.lang }));
vi.mock('@/lib/restart', () => ({
  canRestart: () => env.canRestart,
  restartApp: async () => {
    env.restarts += 1;
  },
}));

const en = STRINGS_BY_LANGUAGE.en;

beforeEach(() => {
  env.push.mockClear();
  env.progress = { hasBudget: false, fraction: 0, onTrack: true, left: 0n, over: 0n };
  env.owed = { isLoading: false, data: { rows: [], totals: [] } };
  env.lang = {
    stored: null,
    language: 'en',
    phoneLanguage: 'en',
    setLanguage: vi.fn(async () => undefined),
    restartNeeded: false,
  };
  env.canRestart = true;
  env.restarts = 0;
});

const rule = (id: string, when: unknown, status = 'active') => ({
  id,
  status,
  description: `Bill ${id}`,
  category: null,
  amount: 10000n,
  payers: [],
  when,
});

describe('HouseholdHome', () => {
  it('no budget: offers to set one; lists active bills with their timing', async () => {
    const onWhoPaid = vi.fn();
    const m = await mount(
      <HouseholdHome
        groupId="g"
        currency="INR"
        spent={5000n}
        budget={null}
        rules={
          [
            rule('a', { kind: 'date', date: '2026-12-25' }),
            rule('b', { kind: 'every', every: 'week' }),
            rule('c', { kind: 'every', every: 'twoWeeks' }),
            rule('d', { kind: 'every', every: 'twiceMonth' }),
            rule('e', { kind: 'every', every: 'year' }),
            rule('f', { kind: 'every', every: 'months', n: 3 }),
            rule('z', { kind: 'every', every: 'week' }, 'paused'),
          ] as never
        }
        nameOf={() => 'Asha'}
        onWhoPaid={onWhoPaid}
      />,
    );
    expect(m.text()).toContain(en.household.everyWeek);
    expect(m.text()).toContain(en.household.everyTwoWeeks);
    expect(m.text()).toContain(en.household.twiceMonth);
    expect(m.text()).toContain(en.household.everyYear);
    expect(m.text()).toContain(fill(en.household.everyMonths, { n: 3 }));
    expect(m.text()).not.toContain('Bill z');
    await m.press(en.household.whoPaidA11y);
    expect(onWhoPaid).toHaveBeenCalled();
    await m.press(en.household.noBudget);
    await m.press(/^Bill a/);
    expect(env.push.mock.calls.map((c) => c[0])).toEqual(['/group/g/budget', '/group/g/recurring']);
    await m.unmount();
  });

  it('a budget on track and over, and the couple rows', async () => {
    env.progress = { hasBudget: true, fraction: 0.4, onTrack: true, left: 6000n, over: 0n };
    const props = {
      groupId: 'g',
      currency: 'INR',
      spent: 4000n,
      budget: 10000n,
      rules: [],
      nameOf: () => 'x',
      onWhoPaid: () => undefined,
    };
    const m = await mount(<HouseholdHome {...props} rentals={{ count: 2, received: 300n }} />);
    expect(m.text()).toContain('rentals');
    expect(m.text()).toContain('kids');
    expect(m.byLabel(en.household.noBudget)).toBeNull();
    await m.unmount();
    env.progress = { hasBudget: true, fraction: 1, onTrack: false, left: 0n, over: 500n };
    const o = await mount(<HouseholdHome {...props} />);
    expect(o.text()).not.toContain('rentals');
    await o.unmount();
  });
});

describe('OwedCard', () => {
  it('reports loading, then says nobody owes', async () => {
    const onLoading = vi.fn();
    env.owed = { isLoading: true, data: { rows: [], totals: [] } };
    const a = await mount(<OwedCard profileId="me" direction="owed" onLoadingChange={onLoading} />);
    expect(onLoading).toHaveBeenCalledWith(true);
    expect(a.text()).toBe('');
    env.owed = { isLoading: false, data: { rows: [], totals: [] } };
    const b = await mount(<OwedCard profileId="me" direction="owed" onLoadingChange={onLoading} />);
    expect(b.text()).toBe(en.voice.nobodyOwes);
    const c = await mount(<OwedCard profileId="me" direction="owe" onLoadingChange={onLoading} />);
    expect(c.text()).toBe(en.voice.youOweNobody);
    await c.unmount();
  });

  it('lists groups with one or several people, and opens a group', async () => {
    env.owed = {
      isLoading: false,
      data: {
        rows: [
          {
            groupId: 'g1',
            groupName: 'Goa',
            currency: 'INR',
            coverEmoji: null,
            total: 5000n,
            people: [{ name: 'Asha', amount: 5000n }],
          },
          {
            groupId: 'g2',
            groupName: 'Flat',
            currency: 'INR',
            coverEmoji: '🏠',
            total: 9000n,
            people: [
              { name: 'Bala', amount: 4000n },
              { name: 'Chen', amount: 5000n },
            ],
          },
        ],
        totals: [{ currency: 'INR', total: 14000n }],
      },
    };
    for (const direction of ['owed', 'owe'] as const) {
      const m = await mount(
        <OwedCard profileId="me" direction={direction} onLoadingChange={() => undefined} />,
      );
      expect(m.text()).toContain('Goa');
      expect(m.text()).toContain('Chen');
      expect(m.text()).toContain(direction === 'owed' ? en.voice.owedTotal : en.voice.oweTotal);
      await m.press(/^Goa/);
      await m.unmount();
    }
    expect(env.push).toHaveBeenCalledWith({ pathname: '/group/[id]', params: { id: 'g1' } });
  });
});

describe('LanguageChoiceList', () => {
  it('lists the phone setting and every language, and picks one', async () => {
    const m = await mount(<LanguageChoiceList />);
    expect(m.text()).toContain(en.misc.followMyPhone);
    expect(m.text()).toContain(en.misc.rightToLeft);
    await m.press(/English/);
    expect(env.lang.setLanguage).toHaveBeenCalled();
    await m.unmount();
  });

  it('asks for a restart when the direction changed, with a button where it can', async () => {
    env.lang.restartNeeded = true;
    env.lang.language = 'ar';
    env.lang.stored = 'ar';
    const m = await mount(<LanguageChoiceList />);
    expect(m.text()).toContain(en.account.restartBannerMirror);
    await m.press(en.account.restartNow);
    expect(env.restarts).toBe(1);
    await m.unmount();
    env.lang.language = 'en';
    env.canRestart = false;
    const n = await mount(<LanguageChoiceList />);
    expect(n.text()).toContain(en.account.restartBannerUnmirror);
    expect(n.byLabel(en.account.restartNow)).toBeNull();
    await n.unmount();
  });
});
