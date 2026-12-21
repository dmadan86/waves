import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SaveToSheet } from '@/components/SaveToSheet';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);
vi.mock('react-native-gesture-handler', async () =>
  (await import('./covC-harness')).gestureModule(await vi.importActual('react')),
);

vi.mock('@/data/hooks', () => ({
  useGroupLabeller: () => (g: { name: string }) => g.name,
  useHomeSummary: () => ({ memberCountFor: () => 3 }),
}));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ profile: { id: 'me' }, session: null, isGuest: false }),
  useViewerId: () => 'me',
}));
vi.mock('@/lib/guestGuard', () => ({ usePersonalOffered: () => true }));
vi.mock('@/lib/viewerIdentity', () => ({
  useViewerIdentity: () => ({ id: 'me', name: 'Asha', isGuest: false }),
}));

const groups = [
  {
    id: 'g1',
    name: 'Goa trip',
    type: 'trip',
    currency: 'INR',
    created_at: '2026-12-01T00:00:00Z',
    cover_emoji: '🏖️',
  },
  { id: 'g2', name: 'Flat', type: 'home', currency: 'INR', created_at: '2026-11-01T00:00:00Z' },
] as never[];
const people = [
  { personKey: 'p1', name: 'Ravi', groupId: 'g9', avatarUrl: null },
  { personKey: 'p2', name: 'Meera', groupId: 'g8', isGhost: true },
] as never[];

describe('SaveToSheet', () => {
  beforeEach(() => H.reset());

  it('lists groups, the inbox and just-me, and saves the picked one', async () => {
    const onChoose = vi.fn();
    const out = text(
      <SaveToSheet
        selection={{ kind: 'existing', groupId: 'g1' }}
        groups={groups}
        people={people}
        createRow={{ label: 'New group: Beach' }}
        onChoose={onChoose}
        onResolvePeople={vi.fn()}
      />,
    );
    expect(out).toContain('Goa trip');
    expect(out).toContain('New group: Beach');
    await H.fire(undefined, { text: 'goa' });
    expect(onChoose).toHaveBeenCalled();
  });

  it('picks people, adds a typed name and resolves them', async () => {
    const onResolvePeople = vi.fn();
    const out = text(
      <SaveToSheet
        selection={{ kind: 'people', names: ['Ravi', 'Sam'] }}
        groups={groups}
        people={people}
        onChoose={vi.fn()}
        onResolvePeople={onResolvePeople}
      />,
    );
    expect(out).toContain('Ravi');
    await H.fire(undefined, { text: 'Kiran' });
    expect(onResolvePeople).toHaveBeenCalled();
    H.reset();
    H.stateRules.push((init) => (init === '' ? 'Kiran' : H.NONE));
    text(
      <SaveToSheet
        selection={{ kind: 'people', names: ['Ravi'] }}
        groups={groups}
        people={people}
        onChoose={vi.fn()}
        onResolvePeople={onResolvePeople}
      />,
    );
    await H.fire(undefined, { text: 'Kiran' });
  });

  it('starts on a seeded contact and on each shortcut', async () => {
    for (const selection of [
      { kind: 'existing', groupId: 'g9' },
      { kind: 'me' },
      { kind: 'unassigned' },
      { kind: 'create' },
    ] as const) {
      H.reset();
      text(
        <SaveToSheet
          selection={selection}
          groups={selection.kind === 'create' ? [] : groups}
          people={people}
          createRow={{ label: 'New' }}
          onChoose={vi.fn()}
          onResolvePeople={vi.fn()}
        />,
      );
      await H.fire();
    }
    H.reset();
    H.stateRules.push((init) => (init === 'groups' ? 'people' : H.NONE));
    text(
      <SaveToSheet
        selection={{ kind: 'none' }}
        groups={groups}
        people={[]}
        onChoose={vi.fn()}
        onResolvePeople={vi.fn()}
      />,
    );
    await H.fire();
  });
});
