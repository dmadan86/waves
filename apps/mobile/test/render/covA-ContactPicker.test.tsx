// @vitest-environment happy-dom
import { act } from 'react';
import { AppState, Linking } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ContactPicker } from '@/components/ContactPicker';
import { ContactPickerScene, TranslucentBackButton } from '@/components/ContactPickerScene';
import { activeStrings, plural } from '@/i18n';
import { buildKnownIndex } from '@/lib/contactMatch';
import { cleanup, find, flush, mount, press, type } from './covA-dom';

const perms = vi.hoisted(() => ({
  get: vi.fn(),
  request: vi.fn(),
  all: vi.fn(),
}));

vi.mock('expo-contacts', () => ({
  ContactField: {
    FULL_NAME: 'fullName',
    GIVEN_NAME: 'givenName',
    FAMILY_NAME: 'familyName',
    EMAILS: 'emails',
    PHONES: 'phones',
  },
  Contact: { getAllDetails: (...a: unknown[]) => perms.all(...a) },
  getPermissionsAsync: () => perms.get(),
  requestPermissionsAsync: () => perms.request(),
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ profile: { country_code: 'IN' } }) }));
vi.mock('@/components/PersonAvatar', () => ({ PersonAvatar: () => null }));
vi.mock('@/lib/permissionFlow', () => ({
  ensurePermission: async (_k: string, ops: { request: () => Promise<unknown> }) => {
    await ops.request();
    return 'proceed';
  },
}));

const t = activeStrings();

const rows = [
  { fullName: 'Asha Rao', emails: [{ address: ' Asha@Example.test ' }] },
  { givenName: 'Bala', familyName: 'Krishnan', phones: [{ number: '+91 98765 43210' }] },
  { fullName: 'Chitra', phones: [{ number: '123' }] }, // too short a number, no email → dropped
  { fullName: '9 Lives', emails: [{ address: 'nine@example.test' }] },
  { fullName: 'Devi', emails: [{ address: 'devi@example.test' }] },
];

beforeEach(() => {
  perms.get.mockResolvedValue({ granted: true, canAskAgain: true, accessPrivileges: 'all' });
  perms.request.mockResolvedValue({ granted: true, canAskAgain: true });
  perms.all.mockResolvedValue(rows);
});
afterEach(cleanup);

async function settle(): Promise<void> {
  await flush(5);
  await flush(5);
}

describe('ContactPicker', () => {
  it('lists contacts in letter sections, ticks people and confirms the set', async () => {
    const onConfirm = vi.fn();
    const m = await mount(
      <ContactPicker
        onConfirm={onConfirm}
        compact
        existing={new Set(['nine@example.test'])}
        known={buildKnownIndex([
          {
            id: 'g1',
            label: 'Goa',
            members: [{ name: 'Asha Rao', email: 'asha@example.test', phone: null }],
          },
        ])}
        escape={{ label: 'Add someone new', onPress: vi.fn() }}
      />,
    );
    await settle();
    const text = m.text();
    expect(text).toContain('Asha Rao');
    expect(text).toContain('Bala Krishnan');
    expect(text).not.toContain('Chitra');
    expect(text).toContain('Add someone new');
    expect(text).toContain(t.pickers.splitWithBefore);
    expect(text).toContain(t.pickers.nobodyPickedYet);

    // 9 Lives is already in the group: locked.
    expect(
      find(new RegExp(t.pickers.alreadyAddedName.replace('{name}', '9 Lives'))),
    ).not.toBeNull();

    await press(/^Bala Krishnan/);
    expect(m.text()).toContain(t.pickers.clearAllSelected);
    await press(new RegExp(`^${t.pickers.filterSelected}`));
    expect(m.text()).toContain('Bala Krishnan');
    await press(new RegExp(`^${t.pickers.filterAll}`));
    // Confirm with Bala.
    await press(plural('en-US', 1, t.pickers.addPeopleToWaves));
    expect(onConfirm).toHaveBeenCalledWith([
      expect.objectContaining({ name: 'Bala Krishnan', phone: expect.any(String) }),
    ]);

    // Remove via the strip, then clear all.
    await press(new RegExp(t.pickers.removeName.replace('{name}', 'Bala Krishnan')));
    expect(m.text()).toContain(t.pickers.nobodyPickedYet);
    await press(/^Asha Rao/);
    await press(t.pickers.clearAllSelected);
    expect(m.text()).toContain(t.pickers.nobodyPickedYet);
  });

  it('filters by search, shows no-match state, and clears the search', async () => {
    const escape = vi.fn();
    const m = await mount(
      <ContactPicker onConfirm={vi.fn()} escape={{ label: 'Add new', onPress: escape }} />,
    );
    await settle();
    await type(t.pickers.searchContacts, 'zzzz');
    expect(m.text()).toContain(t.pickers.noContactMatches);
    await press('Add new');
    expect(escape).toHaveBeenCalled();
    await type(t.pickers.searchContacts, 'asha');
    expect(m.text()).toContain('Asha Rao');
    expect(m.text()).not.toContain('Bala');
    await press(t.pickers.clearSearch);
    expect(m.text()).toContain('Bala');
    expect(m.text()).toContain(t.pickers.onlyPickedAreSent);
  });

  it('confirms a single person on the tap', async () => {
    const onConfirm = vi.fn();
    const known = buildKnownIndex([
      {
        id: 'a',
        label: 'Goa',
        members: [{ name: 'Asha Rao', email: 'asha@example.test', phone: null }],
      },
      {
        id: 'b',
        label: 'Flat',
        members: [{ name: 'Asha Rao', email: 'asha@example.test', phone: null }],
      },
    ]);
    await mount(<ContactPicker onConfirm={onConfirm} single known={known} />);
    await settle();
    await press(/^Bala Krishnan/);
    expect(onConfirm).toHaveBeenCalledWith([expect.objectContaining({ name: 'Bala Krishnan' })]);
  });

  it('opens with initial picks ticked and shows the limited-access note', async () => {
    perms.get.mockResolvedValue({ granted: true, canAskAgain: true, accessPrivileges: 'limited' });
    const m = await mount(
      <ContactPicker
        onConfirm={vi.fn()}
        compact
        initialSelected={[{ name: 'Asha Rao', email: 'asha@example.test', phone: null }]}
      />,
    );
    await settle();
    expect(m.text()).toContain(t.pickers.contactsLimited);
    expect(m.text()).toContain(t.pickers.clearAllSelected);
  });

  it('shows an empty book', async () => {
    perms.all.mockResolvedValue([]);
    const m = await mount(<ContactPicker onConfirm={vi.fn()} />);
    await settle();
    expect(m.text()).toContain(t.pickers.noneHasEmailOrNumber);
  });

  it('asks again and shows the denied state with a settings door', async () => {
    perms.get.mockResolvedValue({ granted: false, canAskAgain: true });
    perms.request.mockResolvedValue({ granted: false, canAskAgain: false });
    const openSettings = vi.fn(async () => undefined);
    (Linking as unknown as { openSettings: unknown }).openSettings = openSettings;
    const listeners: ((s: string) => void)[] = [];
    vi.spyOn(AppState, 'addEventListener').mockImplementation(((
      _e: string,
      fn: (s: string) => void,
    ) => {
      listeners.push(fn);
      return { remove: () => undefined };
    }) as never);
    const m = await mount(<ContactPicker onConfirm={vi.fn()} />);
    await settle();
    expect(perms.request).toHaveBeenCalled();
    expect(m.text()).toContain(t.pickers.contactsDeniedTitle);
    await press(t.pickers.openSettings);
    expect(openSettings).toHaveBeenCalled();
    // Coming back from settings with the switch on reloads.
    perms.get.mockResolvedValue({ granted: true, canAskAgain: true });
    await act(async () => listeners.forEach((fn) => fn('active')));
    await settle();
    expect(m.text()).toContain('Asha Rao');
    vi.restoreAllMocks();
  });

  it('says the book is unavailable when reading fails, and retries', async () => {
    perms.all.mockRejectedValueOnce(new Error('boom'));
    const m = await mount(<ContactPicker onConfirm={vi.fn()} />);
    await settle();
    expect(m.text()).toContain(t.pickers.contactsUnavailableTitle);
    await press(t.pickers.tryAgain);
    await settle();
    expect(m.text()).toContain('Asha Rao');
  });

  it('says unavailable when the permission check throws', async () => {
    perms.get.mockRejectedValue(new Error('no module'));
    const m = await mount(<ContactPicker onConfirm={vi.fn()} />);
    await settle();
    expect(m.text()).toContain(t.pickers.contactsUnavailableTitle);
  });

  it('seeks through the index rail', async () => {
    await mount(<ContactPicker onConfirm={vi.fn()} />);
    await settle();
    const rail = find(t.pickers.jumpToLetter);
    expect(rail).not.toBeNull();
  });
});

describe('ContactPickerScene', () => {
  it('draws the header, subtitle and the compact picker', async () => {
    const m = await mount(<ContactPickerScene onConfirm={vi.fn()} subtitle="Pick friends" />);
    await settle();
    expect(m.text()).toContain(t.misc.fromYourContacts);
    expect(m.text()).toContain('Pick friends');
    expect(m.text()).toContain('Asha Rao');
    await press(t.common.back);
  });

  it('falls back to the default subtitle', async () => {
    const m = await mount(<ContactPickerScene onConfirm={vi.fn()} />);
    expect(m.text()).toContain(t.pickers.fromYourContactsSubtitle);
  });

  it('back button answers its press', async () => {
    const onPress = vi.fn();
    await mount(<TranslucentBackButton dark label="Go back" onPress={onPress} />);
    await press('Go back');
    expect(onPress).toHaveBeenCalled();
  });
});
