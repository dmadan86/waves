// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Text } from 'react-native';

import { DestinationPicker } from '@/components/DestinationPicker';
import { activeStrings } from '@/i18n';
import { cleanup, find, key, mount, press, type } from './covA-dom';

const state = vi.hoisted(() => ({ personal: true }));
vi.mock('@/data/hooks', () => ({
  useGroupLabeller: () => (g: { name: string | null }) => g.name ?? 'Unnamed',
}));
vi.mock('@/lib/guestGuard', () => ({ usePersonalOffered: () => state.personal }));
vi.mock('@/lib/viewerIdentity', () => ({
  useViewerIdentity: () => ({ avatarUrl: null, name: 'Me' }),
}));
vi.mock('@/lib/auth', () => ({
  useViewerId: () => 'viewer',
  useAuth: () => ({ session: { user: { id: 'viewer' } }, loading: false }),
}));

afterEach(cleanup);

const t = activeStrings();
const group = (i: number, extra: object = {}) =>
  ({
    id: `g${i}`,
    name: `Group ${i}`,
    type: i % 2 ? 'trip' : 'home',
    cover_emoji: i === 1 ? '🏖️' : null,
    created_at: `2026-12-${String(10 + i).padStart(2, '0')}T00:00:00Z`,
    ...extra,
  }) as never;
const people = [
  { name: 'Asha', groupId: 'p1', personKey: 'a' },
  { name: 'Ravi', groupId: 'p2', personKey: 'r' },
];

describe('DestinationPicker', () => {
  it('chooses pinned defaults, the create row and a group', async () => {
    const onChoose = vi.fn();
    const m = await mount(
      <DestinationPicker
        selection={{ kind: 'me' }}
        groups={[group(1), group(2)]}
        people={people}
        t={t}
        eyebrow="Save to"
        createRow={{ label: 'New group' }}
        onChoose={onChoose}
        onResolvePeople={vi.fn()}
      />,
    );
    expect(m.text()).toContain('SAVE TO');
    expect(m.text()).toContain('🏖️');
    await press(t.captures.unassigned);
    await press(t.captures.justMePersonal);
    await press('New group');
    await press('Group 2');
    expect(onChoose.mock.calls.map((c) => c[0].kind)).toEqual([
      'unassigned',
      'me',
      'create',
      'existing',
    ]);
  });

  it('puts the shortcuts beside a subject and filters a long group list', async () => {
    const m = await mount(
      <DestinationPicker
        selection={{ kind: 'existing', groupId: 'g3' }}
        groups={Array.from({ length: 8 }, (_, i) => group(i))}
        people={[]}
        t={t}
        subject={{ leading: <Text>L</Text>, title: <Text>₹500</Text>, note: <Text>Lunch</Text> }}
        onChoose={vi.fn()}
        onResolvePeople={vi.fn()}
      />,
    );
    expect(m.text()).toContain('₹500');
    await type(t.captures.assignSearch, 'Group 3');
    expect(m.text()).toContain('Group 3');
    expect(m.text()).not.toContain('Group 4');
    await type(t.captures.assignSearch, 'zzz');
    expect(m.text()).toContain(t.captures.assignNoMatch);
  });

  it('says there are no groups and drops Just me for a guest', async () => {
    state.personal = false;
    const m = await mount(
      <DestinationPicker
        selection={{ kind: 'none' }}
        groups={[]}
        people={[]}
        t={t}
        pinned={['me']}
        emptyGroups="Nothing here"
        onChoose={vi.fn()}
        onResolvePeople={vi.fn()}
      />,
    );
    expect(m.text()).toContain('Nothing here');
    expect(m.text()).not.toContain(t.captures.justMePersonal);
    state.personal = true;
  });

  it('picks people from contacts and typed names, then confirms them', async () => {
    const onResolve = vi.fn();
    const m = await mount(
      <DestinationPicker
        selection={{ kind: 'existing', groupId: 'p1' }}
        groups={[]}
        people={people}
        t={t}
        pinned={[]}
        onChoose={vi.fn()}
        onResolvePeople={onResolve}
      />,
    );
    // Opened on People because the group is Asha's 1:1.
    expect(find(t.voice.confirmPeople)).not.toBeNull();
    await press(find('Ravi')!);
    await type(t.voice.searchPeople, 'Zed');
    expect(m.text()).toContain(t.voice.addNamed.replace('{name}', 'Zed'));
    await press(
      document.body.querySelectorAll<HTMLElement>(`[aria-label="${t.voice.addPerson}"]`)[1]!,
    );
    await type(t.voice.searchPeople, 'Kim');
    await press(t.voice.addPerson);
    await type(t.voice.searchPeople, 'Lee');
    await key(0, 'Enter');
    await type(t.voice.searchPeople, 'nobody-here');
    await type(t.voice.searchPeople, '');
    // Remove Asha via her chip (first match is the chip, label = name).
    await press(find('Asha')!);
    await press(t.voice.confirmPeople);
    expect(onResolve).toHaveBeenCalled();
    const names = onResolve.mock.calls[0]![0] as string[];
    expect(names).toContain('Ravi');
    expect(names).toContain('Zed');
  });

  it('shows the empty people prompt from the tab switch', async () => {
    const m = await mount(
      <DestinationPicker
        selection={{ kind: 'none' }}
        groups={[group(1)]}
        people={[]}
        t={t}
        onChoose={vi.fn()}
        onResolvePeople={vi.fn()}
      />,
    );
    await press(t.voice.peopleTab);
    expect(m.text()).toContain(t.voice.noPeople);
    expect(m.text()).toContain(t.voice.selectPeople);
  });
});
