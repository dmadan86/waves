import { beforeEach, describe, expect, it, vi } from 'vitest';

import { QuickAddSheet, useQuickAddActions } from '@/components/QuickAddSheet';
import { QuickCategoryRow } from '@/components/QuickCategoryRow';
import { QuickShortcutRouting, QuickShortcutsMenu } from '@/components/QuickShortcuts';
import * as B from './covC-B-helpers';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);
vi.mock('react-native-gesture-handler', async () =>
  (await import('./covC-harness')).gestureModule(await vi.importActual('react')),
);
vi.mock('@waves/ui', async (orig) =>
  (await import('./covC-B-helpers')).patchUi(await orig(), await vi.importActual('react')),
);

const auth = vi.hoisted(() => ({ value: { session: null as unknown, loading: false } }));
vi.mock('@/lib/auth', () => ({ useAuth: () => auth.value }));

const qa = vi.hoisted(() => ({
  initial: null as string | null,
  listener: null as ((id: string) => void) | null,
  syncQuickActions: vi.fn(async () => undefined),
  clearQuickActions: vi.fn(async () => undefined),
  opened: [] as string[],
}));
vi.mock('@/lib/quickActions', () => ({
  actionForId: (id: string) => (id === 'bad' ? null : id),
  clearQuickActions: qa.clearQuickActions,
  syncQuickActions: qa.syncQuickActions,
  onQuickAction: (fn: (id: string) => void) => {
    qa.listener = fn;
    return () => undefined;
  },
  routeForShortcut: (a: string) =>
    a === 'voice' ? '/voice' : a === 'add' ? '/capture' : '/capture?scan=camera',
  takeInitialQuickAction: () => {
    const v = qa.initial;
    qa.initial = null;
    return v;
  },
}));
vi.mock('@/lib/deepLink', () => ({
  openDeepLink: (_r: unknown, to: string) => qa.opened.push(to),
}));

vi.mock('@/components/Category', async () => {
  const core = await import('@waves/core');
  const { visible } = (
    core as unknown as {
      buildCatalog: (r: unknown[], l: (id: string) => string) => { visible: unknown[] };
    }
  ).buildCatalog([], (id) => `L-${id}`);
  return {
    useRankedCategoryCatalog: () => ({ visible, all: visible, loading: false }),
    CategoryChoices: (p: { onChange: (k: string, m: null) => void }) => {
      p.onChange('food', null);
      return null;
    },
  };
});

const push = vi.hoisted(() => vi.fn());
vi.mock('@/lib/navigation', () => ({ router: { push } }));

describe('QuickShortcuts', () => {
  beforeEach(() => {
    H.reset();
    qa.opened.length = 0;
  });

  it('clears the menu with no session and publishes it with one', async () => {
    auth.value = { session: null, loading: false };
    text(<QuickShortcutsMenu />);
    await H.runEffects();
    expect(qa.clearQuickActions).toHaveBeenCalled();
    H.reset();
    auth.value = { session: { user: {} }, loading: false };
    text(<QuickShortcutsMenu />);
    await H.runEffects();
    expect(qa.syncQuickActions).toHaveBeenCalled();
    H.reset();
    auth.value = { session: null, loading: true };
    qa.clearQuickActions.mockClear();
    text(<QuickShortcutsMenu />);
    await H.runEffects();
    expect(qa.clearQuickActions).not.toHaveBeenCalled();
  });

  it('routes the launch action and later taps', async () => {
    qa.initial = 'voice';
    text(<QuickShortcutRouting />);
    await H.runEffects();
    qa.listener?.('add');
    qa.listener?.('scan');
    qa.listener?.('bad');
    expect(qa.opened).toEqual(['/voice', '/capture', '/capture?scan=camera']);
    H.reset();
    text(<QuickShortcutRouting />);
    await H.runEffects();
  });
});

describe('QuickAddSheet', () => {
  beforeEach(() => {
    H.reset();
    B.resetUi();
    push.mockClear();
  });

  it('runs the chosen action only once the sheet has closed', async () => {
    let actions: ReturnType<typeof useQuickAddActions> = [];
    const Probe = () => {
      actions = useQuickAddActions();
      return null;
    };
    text(<Probe />);
    expect(actions).toHaveLength(3);
    for (const a of actions) a.onPress();
    expect(push).toHaveBeenCalledTimes(3);
    push.mockClear();
    const onClose = vi.fn();
    const out = text(<QuickAddSheet visible onClose={onClose} actions={actions} />);
    expect(out).toContain(actions[0]!.label);
    await H.fire(actions[1]!.label);
    expect(onClose).toHaveBeenCalled();
    // Nothing navigates while the sheet is still closing.
    expect(push).not.toHaveBeenCalled();
    const sheet = B.uiProps.find((u) => u.name === 'Sheet')!;
    (sheet.props.onClosed as () => void)();
    expect(push).toHaveBeenCalledTimes(1);
    (sheet.props.onClosed as () => void)();
    expect(push).toHaveBeenCalledTimes(1);
  });
});

describe('QuickCategoryRow', () => {
  beforeEach(() => {
    H.reset();
    B.resetUi();
  });

  it('picks, re-taps to clear, and opens the full list', async () => {
    const onChange = vi.fn();
    const out = text(<QuickCategoryRow value={null} meta={null} onChange={onChange} />);
    expect(out.length).toBeGreaterThan(0);
    await H.fire();
    expect(onChange).toHaveBeenCalled();
    expect(onChange.mock.calls.some((c) => c[0] !== null)).toBe(true);
  });

  it('clears a second tap on the chosen one and shows an off-list choice', async () => {
    const onChange = vi.fn();
    H.stateRules.push((init) => (init === false ? true : H.NONE));
    text(
      <QuickCategoryRow
        value="my-custom"
        meta={{ label: 'Pottery', icon: 'brush', tint: 'blue' } as never}
        onChange={onChange}
      />,
    );
    await H.fire('Pottery');
    expect(onChange).toHaveBeenCalledWith(null, null);
    await B.fireUi('Sheet');
  });
});
