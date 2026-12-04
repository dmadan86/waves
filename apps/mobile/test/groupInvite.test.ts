/**
 * Joining a group is yours to accept: the decisions behind the invite card and
 * the "Invited · waiting" member label, and the guarantee that one person
 * entered once is added once.
 */

import { describe, expect, it, vi } from 'vitest';

import type { PickedContact } from '@/components/ContactPicker';
import type { MemberLinkForMe } from '@/data/api';
import { Language, STRINGS_BY_LANGUAGE } from '@/i18n';
import { groupTypeLabel, inviteLabel, inviteStatusByMember, splitAsks } from '@/lib/groupInvite';
import { mergePeople } from '@/lib/mergePeople';

vi.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }));

const t = STRINGS_BY_LANGUAGE[Language.En];

const ask = (over: Partial<MemberLinkForMe>): MemberLinkForMe => ({
  id: 'r1',
  group_id: 'g1',
  group_name: 'Goa',
  member_id: 'm1',
  ghost_name: 'Renny',
  requester_name: 'Asha',
  created_at: '2026-12-04T00:00:00Z',
  ...over,
});

describe('splitAsks', () => {
  it('keeps invites apart from "you are Renny" asks, and treats a missing kind as the old ask', () => {
    const { invites, links } = splitAsks([
      ask({ id: 'a', kind: 'invite' }),
      ask({ id: 'b', kind: 'link' }),
      ask({ id: 'c' }),
    ]);
    expect(invites.map((row) => row.id)).toEqual(['a']);
    expect(links.map((row) => row.id)).toEqual(['b', 'c']);
  });
});

describe('the member-list label', () => {
  it('reads Invited · waiting, then Declined, and nothing for an uninvited placeholder', () => {
    expect(inviteLabel('pending', t)).toBe('Invited · waiting');
    expect(inviteLabel('declined', t)).toBe('Declined');
    expect(inviteLabel(undefined, t)).toBeNull();
  });

  it('is written in every language', () => {
    for (const lang of [Language.En, Language.Ta, Language.Hi, Language.Ar]) {
      const strings = STRINGS_BY_LANGUAGE[lang];
      for (const key of [
        'inviteTitle',
        'inviteBody',
        'join',
        'decline',
        'invitedWaiting',
        'invitedDeclined',
      ] as const) {
        expect(strings.link[key], `${lang}.${key}`).not.toBe('');
      }
      expect(strings.link.inviteBody).toContain('{group}');
    }
  });

  it('maps member ids to their invite state', () => {
    const states = inviteStatusByMember([
      { member_id: 'a', status: 'pending' },
      { member_id: 'b', status: 'declined' },
    ]);
    expect(states.get('a')).toBe('pending');
    expect(states.get('b')).toBe('declined');
    expect(states.get('c')).toBeUndefined();
    expect(inviteStatusByMember(undefined).size).toBe(0);
  });
});

describe('groupTypeLabel', () => {
  it('names the kind of group, and is empty for one it does not know', () => {
    expect(groupTypeLabel('trip', t)).toBe(t.extras.typeTrip);
    expect(groupTypeLabel('home', t)).toBe(t.extras.typeHome);
    expect(groupTypeLabel('couple', t)).toBe(t.extras.typeCouple);
    expect(groupTypeLabel('nonsense', t)).toBe('');
    expect(groupTypeLabel(null, t)).toBe('');
  });
});

describe('one person entered once is one add', () => {
  const typed: PickedContact = { name: 'Renny', email: null, phone: null };
  const contact: PickedContact = { name: 'Renny', email: null, phone: '+919000000001' };

  it('a typed name, then the same person ticked from contacts, is one entry with the number', () => {
    expect(mergePeople([typed], [contact])).toEqual([contact]);
  });

  it('a contact, then the same name typed, is still one entry', () => {
    expect(mergePeople([contact], [typed])).toEqual([contact]);
  });

  it('is blind to case and spacing in the name', () => {
    expect(mergePeople([{ ...typed, name: ' renny ' }], [contact])).toEqual([contact]);
  });

  it('keeps two different people who share a name apart, and the same entry once', () => {
    const other: PickedContact = { name: 'Renny', email: null, phone: '+919000000002' };
    expect(mergePeople([contact], [other, contact])).toEqual([contact, other]);
  });
});
