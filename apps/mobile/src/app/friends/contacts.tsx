/**
 * Browsing the phone's address book to add somebody to a group.
 *
 * The address book never leaves the device — `ContactPicker` reads it, searches
 * it and shows it locally, and only the people ticked are sent anywhere.
 * There is deliberately no "which of my contacts already use Waves" here: that
 * feature requires uploading the whole book, and it turns an address book into
 * a membership oracle for anybody who later reaches the server (ADR-006).
 *
 * A person in Waves always belongs to a group, because a debt is between people
 * *about something*. So picking contacts asks the one question that has to be
 * answered — which group — rather than inventing floating "friends" that owe
 * nobody anything. The whole lot goes into one group: picking six people for a
 * trip and then answering "which group?" six times is the same answer six
 * times.
 *
 * What the screen adds to the bare picker is memory. It knows who you have
 * already written down — every ghost in every group you are in — so a contact
 * you added last summer says where they already are instead of looking new, and
 * the group step will not write them into the same group a second time. That
 * knowledge is assembled on this device from the local mirror; the address book
 * still goes nowhere.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ActivityIndicator, ScrollView, View } from 'react-native';

import {
  Avatar,
  AvatarStack,
  Button,
  Callout,
  Card,
  Row,
  Screen,
  SectionHeader,
  Text,
  useTabBarClearance,
  useTheme,
} from '@waves/ui';

import {
  LargeTitle,
  useCollapsingTitle,
  type TitleCollapse,
} from '@/components/standard/CollapsingTitle';
import { PlainHeader } from '@/components/standard/PlainHeader';
import { fill, plural, useStrings } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { sameAddress } from '@/lib/contactMatch';
import { requestPhonePrompt } from '@/lib/phonePrompt';

import { type PickedContact } from '@/components/ContactPicker';
import { ContactPickerScene } from '@/components/ContactPickerScene';
import { queueAddGhost, useGroupLabeller, useGroups } from '@/data/hooks';
import { useKnownContacts } from '@/data/knownContacts';
import { type MemberRow } from '@/data/types';
import { useAuth } from '@/lib/auth';
import { useSync } from '@/sync';
import { router } from '@/lib/navigation';
import { PersonAvatar } from '@/components/PersonAvatar';
import { LIST_TILE, ListCard, ListItem } from '@/components/standard';

export default function ContactsScreen(): React.JSX.Element {
  const [collapseRef, collapse] = useCollapsingTitle();
  const theme = useTheme();
  const { t, locale } = useStrings();
  const queryClient = useQueryClient();
  // The account's own country, read before the device's — see `normalisePhone`
  // in `components/ContactPicker` for why a device's Region setting is not
  // trusted alone.
  const { profile } = useAuth();
  const { mutate } = useSync();

  const [picked, setPicked] = useState<readonly PickedContact[]>([]);
  const [added, setAdded] = useState<number | null>(null);
  const [skipped, setSkipped] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Read off the mirror rather than the wire (ADR-005). The group list was a
  // network query, which meant the last step of this screen — "which group?" —
  // was the one part of it that needed signal, on the screen most likely to be
  // used on a trip.
  const groups = useGroups();
  const { index: known, membersByGroup } = useKnownContacts();

  /**
   * How many of the people picked are already in each group.
   *
   * Computed for every group at once so the "which group?" step can say it on
   * each row before anything is written, rather than making somebody pick a
   * group to find out. Matching is by address (`sameAddress`), not by name: two
   * flatmates called Ravi are two members, and a name test would silently
   * refuse to add the second one.
   */
  const alreadyIn = useMemo(() => {
    const counts = new Map<string, number>();
    for (const group of groups.data) {
      const members = membersByGroup.get(group.id) ?? [];
      counts.set(group.id, picked.filter((contact) => isMember(members, contact)).length);
    }
    return counts;
  }, [groups.data, membersByGroup, picked]);

  /**
   * Everybody picked, into the one group, one call each.
   *
   * Anyone already in that group is skipped rather than written again: the
   * server would happily make a second ghost with the same number, and the
   * group would end up owing money to two copies of one person — a mess the
   * merge screen exists to clean up, and one worth not making in the first
   * place.
   *
   * A failure part-way leaves the earlier ones added, and says whose name did
   * not make it. Adding five people is five separate acts, not a transaction:
   * throwing away four good ones because the fifth had a number the server
   * would not take is a worse answer than telling you about the fifth.
   */
  const add = useMutation({
    mutationFn: async ({
      groupId,
      contacts,
    }: {
      groupId: string;
      contacts: readonly PickedContact[];
    }) => {
      const members = membersByGroup.get(groupId) ?? [];
      const fresh = contacts.filter((contact) => !isMember(members, contact));
      const failed: string[] = [];
      for (const contact of fresh) {
        try {
          await queueAddGhost(
            mutate,
            groupId,
            { name: contact.name, email: contact.email, phone: contact.phone },
            profile?.country_code,
          );
        } catch (caught) {
          failed.push(contact.name);
          // Report each real failure for its side effect (the raw server message
          // goes to Sentry); its return is discarded — the user is not shown a
          // transport error, but whose names did not make it, below.
          friendlyError(caught, t.misc.couldNotAddGeneric, 'contacts.add');
        }
      }
      // A partial failure is a normal outcome, not an exception: the names that
      // did not make it ride back in the result, so nothing raw is thrown and
      // onError is left for a genuine transport failure of the whole call.
      return {
        added: fresh.length - failed.length,
        skipped: contacts.length - fresh.length,
        failed,
      };
    },
    onSuccess: async ({ added, skipped, failed }, { groupId }) => {
      // Only announce a count when at least one landed; on a total failure the
      // error below carries the whole story.
      setAdded(added > 0 ? added : null);
      if (added > 0) requestPhonePrompt();
      setSkipped(skipped);
      setPicked([]);
      setError(failed.length > 0 ? fill(t.misc.couldNotAdd, { names: failed.join(', ') }) : null);
      await queryClient.invalidateQueries({ queryKey: ['members', groupId] });
      await queryClient.invalidateQueries({ queryKey: ['people', 'balances'] });
    },
    onError: (caught: unknown) => {
      // Reached only when the whole operation fails unexpectedly — a raw
      // transport or server error — so friendlyError with the generic fallback
      // is exactly right here (per-contact failures are handled in the loop).
      setError(friendlyError(caught, t.misc.couldNotAddGeneric, 'contacts.add'));
    },
  });

  // A single group is the only answer to "which group?", so use it (once per pick).
  const soleGroup = groups.data.length === 1 ? groups.data[0].id : null;
  const autoPicked = useRef<unknown>(null);
  useEffect(() => {
    if (!soleGroup || picked.length === 0 || autoPicked.current === picked || add.isPending) return;
    autoPicked.current = picked;
    add.mutate({ groupId: soleGroup, contacts: picked });
  }, [soleGroup, picked, add]);

  // Nothing picked yet: the same scenic picker the group forms use, so there is
  // one contact-picking screen. Also shown after an add (picked is cleared), with
  // the outcome said under its title — and when nothing was added but somebody was
  // skipped, because ticking five people and hearing nothing reads as a failure.
  if (picked.length === 0) {
    const outcome =
      added !== null || skipped > 0 || error
        ? [
            added !== null
              ? fill(t.misc.contactsAdded, { count: plural(locale, added, t.misc.peopleCount) })
              : '',
            skipped > 0 ? plural(locale, skipped, t.misc.alreadyThereSkipped) : '',
            error ?? '',
          ]
            .filter(Boolean)
            .join(' ')
        : undefined;
    return (
      <ContactPickerScene
        onConfirm={setPicked}
        known={known}
        subtitle={outcome}
        // The person who is not in the address book at all. Waves already has a
        // screen that takes a typed name and makes the one-to-one group behind
        // it, so this points at that rather than growing a second way to invent
        // a person.
        escape={{
          label: t.misc.someoneNotInContacts,
          onPress: () => router.push('/friends/add-person' as never),
        }}
      />
    );
  }

  // The group step keeps its plain page: it is a question about the people
  // picked, not the address book.
  return (
    <Screen edges={['bottom']}>
      <PlainHeader title={t.misc.fromYourContacts} collapse={collapse} />
      <View
        style={{
          flex: 1,
          paddingHorizontal: theme.spacing.xl,
          paddingBottom: theme.spacing.md,
          gap: theme.spacing.lg,
        }}
      >
        <ChooseGroup
          collapseRef={collapseRef}
          collapse={collapse}
          contacts={picked}
          groups={groups.data}
          alreadyIn={alreadyIn}
          busy={add.isPending}
          error={error}
          onCancel={() => {
            if (add.isPending) return;
            setPicked([]);
            setError(null);
          }}
          onChoose={(groupId) => add.mutate({ groupId, contacts: picked })}
        />
      </View>
    </Screen>
  );
}

/**
 * Which group this person joins.
 *
 * Groups only — no "add without a group" — because a member with no group has
 * nothing to owe or be owed, and would sit in the app looking like a mistake.
 */
function ChooseGroup({
  collapseRef,
  collapse,
  contacts,
  groups,
  alreadyIn,
  busy,
  error,
  onCancel,
  onChoose,
}: {
  collapseRef: ReturnType<typeof useCollapsingTitle>[0];
  collapse: TitleCollapse;
  contacts: readonly PickedContact[];
  groups: readonly { id: string; name: string | null; cover_emoji: string | null }[];
  /** How many of `contacts` each group already holds, keyed by group id. */
  alreadyIn: ReadonlyMap<string, number>;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onChoose: (groupId: string) => void;
}): React.JSX.Element {
  const labelOf = useGroupLabeller();
  const theme = useTheme();
  const clearance = useTabBarClearance();
  const { t, locale } = useStrings();
  const only = contacts.length === 1 ? contacts[0] : undefined;
  const names = contacts.map((contact) => contact.name);

  return (
    <ScrollView
      ref={collapseRef}
      scrollEventThrottle={16}
      contentContainerStyle={{ paddingBottom: clearance, gap: theme.spacing.xl }}
      showsVerticalScrollIndicator={false}
    >
      <LargeTitle collapse={collapse} title={t.misc.fromYourContacts} />
      <Card style={{ gap: theme.spacing.xs }}>
        <Row style={{ gap: theme.spacing.md }}>
          {only ? (
            <PersonAvatar name={only.name} size={44} />
          ) : (
            <AvatarStack names={names} size={36} />
          )}
          <View style={{ flex: 1 }}>
            <Text variant="subheading" numberOfLines={1}>
              {only ? only.name : plural(locale, contacts.length, t.misc.peopleCount)}
            </Text>
            <Text variant="micro" tone="muted" numberOfLines={2}>
              {only ? (only.email ?? only.phone ?? t.misc.noAddress) : names.join(', ')}
            </Text>
          </View>
        </Row>
      </Card>

      <SectionHeader title={only ? t.misc.addToWhichGroup : t.misc.addThemAllToWhichGroup} />

      {groups.length === 0 ? (
        <Card style={{ gap: theme.spacing.md }}>
          <Text variant="caption" tone="muted">
            {t.extras.noGroupsYet}
          </Text>
          <Button
            label={t.misc.startAGroup}
            variant="secondary"
            onPress={() => router.push('/new-group')}
          />
        </Card>
      ) : (
        <ListCard>
          {groups.map((group, index) => {
            const here = alreadyIn.get(group.id) ?? 0;
            // Every person picked is already in here, so there is nothing this
            // row could do. Said, not hidden: a group that vanishes from the
            // list reads as data lost rather than as a question answered.
            const full = here >= contacts.length;
            return (
              <View key={group.id} style={full ? { opacity: 0.5 } : undefined}>
                <ListItem
                  divider={index > 0}
                  title={labelOf(group)}
                  subtitle={
                    full
                      ? t.misc.everyoneAlreadyIn
                      : here > 0
                        ? plural(locale, here, t.misc.alreadyInCount)
                        : undefined
                  }
                  leading={
                    <Avatar
                      name={labelOf(group)}
                      emoji={group.cover_emoji ?? undefined}
                      size={LIST_TILE}
                    />
                  }
                  onPress={busy || full ? undefined : () => onChoose(group.id)}
                  chevron={!full}
                />
              </View>
            );
          })}
        </ListCard>
      )}

      {busy ? <ActivityIndicator color={theme.color.brand} /> : null}
      {error ? <Callout tone="negative">{error}</Callout> : null}

      <Text variant="micro" tone="muted">
        {t.extras.ghostShareNote}
      </Text>

      <Button label={t.misc.pickDifferentPeople} variant="ghost" onPress={onCancel} />
    </ScrollView>
  );
}

/**
 * Whether this contact is already one of the group's members.
 *
 * Matched on the address the invite was written to, never on the name: two
 * people called Ravi in one flat are two members, and a name test would refuse
 * to add the second of them while giving no reason anybody could act on.
 */
function isMember(members: readonly MemberRow[], contact: PickedContact): boolean {
  return members.some((member) =>
    sameAddress(
      { email: member.invite_email ?? null, phone: member.invite_phone ?? null },
      contact,
    ),
  );
}
