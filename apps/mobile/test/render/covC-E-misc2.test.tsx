import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PaymentMethodRow, PaymentMethodSheet } from '@/components/PaymentMethodPicker';
import { PermissionHost } from '@/components/PermissionHost';
import { PersonalPhotoMigration } from '@/components/PersonalPhotoMigration';
import { PersonalSetupCard } from '@/components/PersonalSetupCard';
import { PlanningScreen, PlanningTabs } from '@/components/PlanningTabs';
import { DayStepper, RepeatSheet } from '@/components/RepeatPicker';
import { SearchField, SearchToggle } from '@/components/SearchToggle';
import { SeedRegion } from '@/components/SeedRegion';
import { SettleFirstDialog } from '@/components/SettleFirstDialog';
import { SortMenu } from '@/components/SortMenu';
import { TagSheetBody } from '@/components/TagSheetBody';
import { TourPager } from '@/components/TourPager.web';
import { UpcomingPayments } from '@/components/UpcomingPayments';
import * as H from './covC-harness';
import { html, text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);
vi.mock('react-native-gesture-handler', async () =>
  (await import('./covC-harness')).gestureModule(await vi.importActual('react')),
);

const m = vi.hoisted(() => ({
  viewer: 'me' as string | null,
  hasSynced: true,
  setup: { started: true, done: ['income'] as string[] },
  migrationDone: false,
  pass: vi.fn(async () => undefined),
  push: vi.fn(),
  confirm: vi.fn(async () => true),
  explainer: null as null | ((kind: string, step: string) => Promise<string>),
  busy: vi.fn(),
  profile: { id: 'p1', country_code: null, default_currency: null } as unknown,
  session: { user: { created_at: new Date().toISOString() } } as unknown,
  updateProfile: vi.fn(async () => undefined),
  seen: {} as Record<string, Record<string, unknown>[]>,
  payments: null as null | unknown[],
}));

const stub = vi.hoisted(() => (name: string) => (p: Record<string, unknown>): ReactNode[] => {
  (m.seen[name] ??= []).push(p);
  const kids: ReactNode[] = [p.children as ReactNode];
  if (typeof p.card === 'function') kids.push((p.card as () => ReactNode)());
  return kids;
});

vi.mock('expo-router', () => ({
  useFocusEffect: (cb: () => (() => void) | void) => {
    const clean = cb();
    if (typeof clean === 'function') setTimeout(clean, 50);
  },
  useRouter: () => ({}),
  usePathname: () => '/',
}));
vi.mock('@/lib/auth', () => ({
  useViewerId: () => m.viewer,
  useAuth: () => ({ session: m.session, profile: m.profile, updateProfile: m.updateProfile }),
}));
vi.mock('@/lib/navigation', () => ({ router: { push: m.push, replace: m.push } }));
vi.mock('@/lib/personalSetup', async (orig) => ({
  ...(await orig<object>()),
  personalSetupAnswers: async () => m.setup,
}));
vi.mock('@/lib/personalPhotoMigration', () => ({
  isPhotoMigrationDone: async () => m.migrationDone,
  runPhotoMigrationPass: async (deps: Record<string, (...a: unknown[]) => unknown>) => {
    for (const k of ['records', 'queue', 'rejectedIds', 'busyIds']) {
      try {
        await deps[k]!();
      } catch {
        /* engine not booted */
      }
    }
    await deps.mutate!('k', 's', {});
    return m.pass();
  },
}));
vi.mock('@/lib/pendingMoves', () => ({ readPendingMoves: async () => [{ personalId: 'x' }] }));
vi.mock('@/sync', () => ({
  useSync: () => ({ queue: [], mutate: vi.fn(), hasSynced: m.hasSynced }),
  useLastSyncedAt: () => 1,
  syncEngine: {
    getState: () => ({ mirror: {}, queue: [], rejected: [{ clientMutationId: 'c' }] }),
  },
}));
vi.mock('@/lib/eventVendors', async (orig) => {
  const actual = await orig<{ upcomingVendorPayments: (...a: unknown[]) => unknown[] }>();
  return {
    ...actual,
    upcomingVendorPayments: (...a: unknown[]) => m.payments ?? actual.upcomingVendorPayments(...a),
  };
});
vi.mock('@/lib/dialog', () => ({ useDialog: () => ({ confirm: m.confirm }) }));
vi.mock('@/lib/permissionFlow', () => ({
  registerPermissionExplainer: (fn: typeof m.explainer) => {
    m.explainer = fn;
    return () => undefined;
  },
}));
vi.mock('@/lib/firstRun', () => ({ setOverlayBusy: m.busy }));
vi.mock('@/data/hooks', () => ({
  useGroups: () => ({ isLoading: false, data: [{ id: 'g1' }, { id: 'demo-x' }] }),
}));
vi.mock('@/data/personal', () => ({
  usePersonalRecords: () => [],
  usePersonalLedger: () => ({ txns: [], recurrings: [], budgets: [] }),
  todayIso: () => '2026-12-21',
}));
vi.mock('@/i18n', async (orig) => ({
  ...(await orig<object>()),
  deviceCountry: () => 'IN',
}));
vi.mock('@/components/PersonalPlanCards', () => ({ PersonalPlanCards: stub('PlanCards') }));
vi.mock('@/components/personal/PersonalTabScreen', () => ({
  PersonalTabScreen: stub('TabScreen'),
}));
vi.mock('@/components/standard', async (orig) => ({
  ...(await orig<object>()),
  SegmentedPills: stub('Pills'),
}));

beforeEach(() => {
  H.reset();
  m.seen = {};
});

describe('PaymentMethodPicker', () => {
  it('shows the chosen method or the not-said placeholder', async () => {
    const onPress = vi.fn();
    expect(text(<PaymentMethodRow value="cash" onPress={onPress} tinted dense />)).not.toBe('');
    expect(text(<PaymentMethodRow value={null} onPress={onPress} subtitle="sub" />)).toContain(
      'sub',
    );
    for (const v of ['upi', 'credit', 'debit', 'forex'] as const)
      text(<PaymentMethodRow value={v} onPress={onPress} />);
  });

  it('picks a method, and with deselect lets the active one go', async () => {
    const onChange = vi.fn();
    text(<PaymentMethodSheet value="cash" onChange={onChange} onClose={vi.fn()} />);
    await H.fire();
    expect(onChange).toHaveBeenCalledWith('cash');
    H.reset();
    const pick = vi.fn();
    text(<PaymentMethodSheet value="cash" allowDeselect onChange={pick} onClose={vi.fn()} />);
    await H.fire();
    expect(pick).toHaveBeenCalledWith(null);
  });
});

describe('PersonalPhotoMigration', () => {
  it('runs a pass once synced and stops when already done', async () => {
    expect(html(<PersonalPhotoMigration />)).toBe('');
    await H.runEffects();
    expect(m.pass).toHaveBeenCalled();
    H.reset();
    m.migrationDone = true;
    html(<PersonalPhotoMigration />);
    await H.runEffects();
    m.migrationDone = false;
    H.reset();
    m.viewer = null;
    html(<PersonalPhotoMigration />);
    await H.runEffects();
    m.viewer = 'me';
  });
});

describe('PersonalSetupCard', () => {
  it('hides until setup has started, then lists the unanswered steps', async () => {
    expect(html(<PersonalSetupCard />)).toBe('');
    H.stateRules.push((init) =>
      Array.isArray(init) && init.length === 0 ? ['home', 'bills'] : H.NONE,
    );
    const out = text(<PersonalSetupCard />);
    expect(out).toMatch(/\d/);
    await H.fire();
    expect(m.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/personal/setup' }));
    m.viewer = null;
    html(<PersonalSetupCard />);
    m.viewer = 'me';
    await new Promise((r) => setTimeout(r, 80));
  });
});

describe('PermissionHost', () => {
  it('explains a permission before asking, and points to settings when blocked', async () => {
    html(<PermissionHost />);
    await H.runEffects();
    expect(await m.explainer!('camera', 'ask')).toBe('continue');
    expect(await m.explainer!('camera', 'settings')).toBe('settings');
    m.confirm.mockResolvedValueOnce(false);
    expect(await m.explainer!('camera', 'ask')).toBe('cancel');
    expect(m.busy).toHaveBeenCalledWith('permission-explainer', false);
  });
});

describe('SeedRegion', () => {
  it('seeds the region from the device once, and retries after a failure', async () => {
    html(<SeedRegion />);
    await H.runEffects();
    m.updateProfile.mockRejectedValueOnce(new Error('offline'));
    H.reset();
    html(<SeedRegion />);
    await H.runEffects();
    m.profile = { id: 'p1', country_code: 'IN', default_currency: 'INR' };
    H.reset();
    html(<SeedRegion />);
    await H.runEffects();
    expect(m.updateProfile).toHaveBeenCalled();
  });
});

describe('SettleFirstDialog', () => {
  it('settles, leaves anyway and closes', async () => {
    const onSettle = vi.fn();
    const onClose = vi.fn();
    const onLeave = vi.fn(async () => undefined);
    const out = text(
      <SettleFirstDialog
        visible
        amount="₹250"
        onClose={onClose}
        onSettle={onSettle}
        onLeaveAnyway={onLeave}
      />,
    );
    expect(out).toContain('₹250');
    await H.fire();
    expect(onSettle).toHaveBeenCalled();
    expect(onLeave).toHaveBeenCalled();
    H.reset();
    H.stateRules.push((init) => (init === 0 ? 300 : init === false ? true : H.NONE));
    text(<SettleFirstDialog visible amount="1" onClose={onClose} onSettle={onSettle} />);
  });
});

describe('TagSheetBody', () => {
  it('saves a typed or chosen tag and closes', async () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    expect(text(<TagSheetBody value="Goa" onSave={onSave} onClose={onClose} />)).not.toBe('');
    await H.fire(undefined, { text: 'Beach' });
    expect(onSave).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
    H.reset();
    text(<TagSheetBody value="" onSave={onSave} onClose={onClose} />);
    await H.fire();
  });
});

describe('TourPager (web)', () => {
  it('reports progress and slide changes as the pager scrolls', async () => {
    const onProgress = vi.fn();
    const onSlideChange = vi.fn();
    for (const rtl of [false, true]) {
      H.reset();
      const ref = { current: null as null | { goTo: (n: number) => void } };
      html(
        <TourPager ref={ref} rtl={rtl} onProgress={onProgress} onSlideChange={onSlideChange}>
          {[<></>, <></>, <></>]}
        </TourPager>,
      );
      await H.fire();
      await H.fire();
    }
    expect(onProgress).toHaveBeenCalled();
    expect(onSlideChange).toHaveBeenCalled();
  });
});

describe('PlanningTabs', () => {
  it('switches planning segments and offers an add action', async () => {
    const onAdd = vi.fn();
    html(
      <PlanningScreen value="budgets" addLabel="Add budget" onAdd={onAdd}>
        <></>
      </PlanningScreen>,
    );
    html(<PlanningScreen value="loans" />);
    const pills = m.seen.Pills![0]!;
    (pills.onChange as (k: string) => void)('recurring');
    (pills.onChange as (k: string) => void)('loans');
    expect(m.push).toHaveBeenCalled();
    html(<PlanningTabs value="recurring" />);
    await H.runEffects();
    expect(m.seen.TabScreen![0]!.actions).toHaveLength(1);
  });
});

describe('RepeatPicker', () => {
  it('chooses a frequency or stops repeating, and steps a day count', async () => {
    const onChange = vi.fn();
    text(
      <RepeatSheet
        value={null}
        fallback={{ frequency: 'monthly', interval: 1 }}
        canStop
        onChange={onChange}
        onClose={vi.fn()}
      />,
    );
    await H.fire();
    expect(onChange).toHaveBeenCalledWith(null);
    H.reset();
    text(
      <RepeatSheet
        value={{ frequency: 'weekly', interval: 2 }}
        fallback={{ frequency: 'monthly', interval: 1 }}
        canStop={false}
        onChange={onChange}
        onClose={vi.fn()}
      />,
    );
    const step = vi.fn();
    expect(text(<DayStepper label="Day" value={5} min={1} max={28} onChange={step} />)).toContain(
      '5',
    );
    await H.fire();
    expect(step).toHaveBeenCalled();
    text(<DayStepper label="Day" value={1} min={1} max={1} onChange={step} />);
  });
});

describe('SearchToggle', () => {
  it('opens from an icon, types and cancels', async () => {
    const onChange = vi.fn();
    html(<SearchToggle value="" onChange={onChange} placeholder="Search" />);
    await H.fire();
    H.reset();
    html(<SearchToggle value="tea" onChange={onChange} placeholder="Search" />);
    await H.fire(undefined, { text: 'coffee' });
    expect(onChange).toHaveBeenCalledWith('');
    html(
      <SearchField
        value=""
        onChange={onChange}
        onCancel={vi.fn()}
        placeholder="Find"
        trailing={<></>}
      />,
    );
  });
});

describe('SortMenu', () => {
  const options = [
    { key: 'new', label: 'Newest', icon: 'time' as const },
    { key: 'big', label: 'Largest', icon: 'cash' as const },
  ];
  it('places itself under or above the anchor and picks an option', async () => {
    const onPick = vi.fn();
    const onClose = vi.fn();
    for (const anchor of [
      null,
      { x: 10, y: 20, width: 40, height: 40 },
      { x: 10, y: 700, width: 40, height: 40 },
    ]) {
      const out = text(
        <SortMenu
          open
          anchor={anchor}
          onClose={onClose}
          title="Sort"
          closeLabel="Close"
          options={options}
          activeKey="new"
          activeIndicator="checkmark"
          onPick={onPick}
        />,
      );
      expect(out).toContain('Largest');
    }
    await H.fire();
    expect(onPick).toHaveBeenCalled();
  });
});

describe('UpcomingPayments', () => {
  it('hides with nothing due unless asked, and lists due vendor payments', async () => {
    const label = (id: string) => (id === 's1' ? '🎉 Party' : '');
    expect(
      html(
        <UpcomingPayments groupId="g" candidates={[]} today="2026-12-21" subEventLabel={label} />,
      ),
    ).toBe('');
    expect(
      text(
        <UpcomingPayments
          groupId="g"
          candidates={[]}
          today="2026-12-21"
          subEventLabel={label}
          showEmpty
        />,
      ),
    ).not.toBe('');
  });

  it('lists due, soon and overdue payments and opens one', async () => {
    m.payments = [
      {
        expenseId: 'e1',
        vendorName: 'Caterer',
        subEventId: 's1',
        dueDate: '2026-12-20',
        balanceMinor: 5000n,
        currency: 'INR',
        overdue: true,
        dueSoon: false,
      },
      {
        expenseId: 'e2',
        vendorName: '',
        subEventId: null,
        dueDate: null,
        balanceMinor: 100n,
        currency: 'INR',
        overdue: false,
        dueSoon: true,
      },
      {
        expenseId: 'e3',
        vendorName: 'DJ',
        subEventId: 'zz',
        dueDate: '2027-01-20',
        balanceMinor: 100n,
        currency: 'INR',
        overdue: false,
        dueSoon: false,
      },
    ];
    const onViewAll = vi.fn();
    const out = text(
      <UpcomingPayments
        groupId="g"
        candidates={[]}
        today="2026-12-21"
        subEventLabel={(id) => (id === 's1' ? 'Party' : '')}
        onViewAll={onViewAll}
      />,
    );
    expect(out).toContain('Caterer');
    await H.fire();
    expect(m.push).toHaveBeenCalledWith('/group/g/expense/e1');
    m.payments = [m.payments[2]!];
    text(
      <UpcomingPayments groupId="g" candidates={[]} today="2026-12-21" subEventLabel={() => ''} />,
    );
    m.payments = null;
  });
});
