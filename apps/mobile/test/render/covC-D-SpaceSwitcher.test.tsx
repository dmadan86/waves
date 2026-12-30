import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SpacePill, SpaceSwitchSheet } from '@/components/SpaceSwitcher';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);

const s = vi.hoisted(() => ({
  calls: [] as unknown[],
  logo: null as string | null,
  role: 'admin',
  showBusiness: true,
  anchor: { x: 0, y: 10, width: 50, height: 20 } as unknown,
}));

vi.mock('@/components/standard', async () => {
  const { Pressable, Text } = await import('react-native');
  const { createElement: h, Fragment } = await vi.importActual<typeof import('react')>('react');
  return {
    TopSwitcherSheet: (p: { children: ReactNode; onClosed: () => void; visible: boolean }) =>
      h(Fragment, null, h(Pressable, { testID: 'closed', onPress: p.onClosed }), p.children),
    TopSwitcherRow: (p: {
      row: { title: string; id: string };
      onPress: () => void;
      onSettings?: () => void;
      leading: ReactNode;
    }) =>
      h(
        Fragment,
        null,
        p.leading,
        h(Pressable, { testID: `row:${p.row.id}`, onPress: p.onPress }, h(Text, null, p.row.title)),
        p.onSettings ? h(Pressable, { testID: `set:${p.row.id}`, onPress: p.onSettings }) : null,
      ),
    TopSwitcherAdd: (p: { onPress: () => void; label: string }) =>
      h(Pressable, { testID: 'add', onPress: p.onPress }, h(Text, null, p.label)),
  };
});
vi.mock('@/components/GroupPhoto', () => ({ useGroupPhotoUrl: () => s.logo }));
vi.mock('@/data/hooks', () => ({
  useGroups: () => ({
    data: [
      { id: 'fam', type: 'home', name: 'Home' },
      { id: 'co', type: 'company', name: 'Acme', photo_path: 'p' },
      { id: 'co2', type: 'company', name: '' },
    ],
  }),
  useHomeSummary: () => ({ membersFor: () => [], memberCountFor: () => 3 }),
}));
vi.mock('@/lib/auth', () => ({
  useViewerId: () => 'me',
  useAuth: () => ({ session: null, profile: null }),
}));
vi.mock('@/data/blocked', () => ({
  useBlockedUsers: () => ({ blockedIds: new Set(), isBlocked: () => false }),
}));
vi.mock('@/lib/measureAnchor', () => ({
  measureAnchor: (_r: unknown, done: (a: unknown) => void) => done(s.anchor),
}));
vi.mock('@/lib/companyPending', () => ({ usePendingCount: () => 2 }));
vi.mock('@/lib/navigation', () => ({
  router: new Proxy({}, { get: (_t, k) => (href: unknown) => s.calls.push([String(k), href]) }),
}));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: (m: string) => s.calls.push(m) }) }));
vi.mock('@/lib/purposeStore', () => ({ useShowBusiness: () => s.showBusiness }));
vi.mock('@/lib/useCompanyTab', () => ({
  useViewerCompanyIds: () => ['co', 'co2'],
  useViewerRole: () => s.role,
}));
vi.mock('@/lib/useSpaces', () => ({
  useRememberSpace: () => (space: string) => s.calls.push(`remember:${space}`),
}));
vi.mock('@/lib/viewerIdentity', () => ({
  useViewerIdentity: () => ({ name: 'Asha', avatarUrl: null }),
}));

describe('SpaceSwitchSheet', () => {
  beforeEach(() => {
    H.reset();
    s.calls = [];
    s.logo = null;
    s.role = 'admin';
  });

  it('lists people, money, the household and companies and moves to each', async () => {
    const out = text(
      <SpaceSwitchSheet current="personal" open onClose={() => s.calls.push('close')} />,
    );
    expect(out).toContain('Acme');
    await H.runEffects();
    for (const id of [
      'row:personal',
      'row:money',
      'row:fam',
      'row:co',
      'row:co2',
      'set:co',
      'add',
    ]) {
      await H.fire(id);
      await H.fire('closed');
    }
    expect(s.calls).toContain('remember:money');
    expect(s.calls).toContain('close');
  });

  it('hands the pick to onSelect, with a logo and another role', async () => {
    s.logo = 'https://logo';
    s.role = 'vendor';
    const picked: string[] = [];
    text(
      <SpaceSwitchSheet
        current="money"
        open={false}
        onClose={() => {}}
        onSelect={(x) => picked.push(x)}
      />,
    );
    await H.fire(/^row:co$/);
    await H.fire('closed');
    expect(picked).toEqual(['co']);
  });
});

describe('SpacePill', () => {
  beforeEach(() => {
    H.reset();
    s.calls = [];
    s.logo = null;
  });

  it('opens the switcher from the pill', async () => {
    expect(text(<SpacePill current="money" label="Money" />)).toContain('Money');
    await H.fire('Money');
    s.anchor = null;
    await H.fire('Money');
    H.reset();
    s.logo = 'https://logo';
    H.stateRules.push((init) => (init === false ? true : H.NONE));
    text(<SpacePill current="co" label="Acme" plain locked photoPath="x" />);
    await H.fire('Acme');
    text(<SpacePill current="fam" label="Home" plain />);
  });
});
