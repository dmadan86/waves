/**
 * Family reminders: read from and written to the Family space's end-to-end encrypted store
 * (`e2ee/`), the same one rentals use. Reminders and each person's answer are records, so
 * nothing about them is ever readable by the server.
 */

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { randomUUID } from 'expo-crypto';

import {
  buildAgenda,
  decodeStatus,
  encodeReminder,
  encodeStatus,
  statusId,
  type e2ee,
  type Reminder,
} from '@waves/core';

import { clockId, e2eeSpace } from '@/e2ee/runtime';
import { memberLookup, useGroup } from '@/data/hooks';
import { useMyMemberId } from '@/data/personalWealth';
import { useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { memberNameById, memberNameFor } from '@/lib/memberName';

const MINUTE = 60_000;

/** This Family space's records as merge state, live. */
function useStore(groupId: string): e2ee.Store {
  const version = useSyncExternalStore(
    e2eeSpace.subscribe,
    () => e2eeSpace.version,
    () => 0,
  );
  return useMemo(
    () => Object.fromEntries(e2eeSpace.snapshot(groupId).map((r) => [r.id, r])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groupId, version],
  );
}

/** Today, Upcoming and Done; re-read every minute so "missed" appears on its own. */
export function useReminderAgenda(groupId: string) {
  const store = useStore(groupId);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), MINUTE);
    return () => clearInterval(id);
  }, []);
  return useMemo(() => buildAgenda(store, now), [store, now]);
}

export type ReminderDraft = Omit<Reminder, 'id' | 'createdBy'>;

export function useReminderWrites(groupId: string) {
  const memberId = useMyMemberId(groupId);
  const viewerId = useViewerId();
  const me = useCallback(async () => {
    if (!memberId || !viewerId) throw new Error('This space is not ready yet');
    return { memberId, clockId: await clockId(viewerId) };
  }, [memberId, viewerId]);

  const create = useCallback(
    async (draft: ReminderDraft): Promise<void> =>
      e2eeSpace.upsert(
        groupId,
        await me(),
        randomUUID(),
        'reminder',
        encodeReminder(draft),
        'family_reminder',
      ),
    [groupId, me],
  );

  /** My answer, or my "done", for one occurrence. The two live in separate fields. */
  const answer = useCallback(
    async (
      reminderId: string,
      date: string,
      change: { response: 'accepted' | 'declined' } | { done: true },
    ): Promise<void> => {
      const who = await me();
      const id = statusId(reminderId, who.memberId, date);
      // The live record, not the render's copy: another field may have just arrived.
      const rec = e2eeSpace.snapshot(groupId).find((r) => r.id === id);
      const cur = rec ? decodeStatus(rec) : null;
      const next = {
        reminderId,
        memberId: who.memberId,
        date,
        response: cur?.response ?? null,
        doneAt: cur?.doneAt ?? null,
        ...('response' in change
          ? { response: change.response }
          : { doneAt: new Date().toISOString() }),
      };
      await e2eeSpace.upsert(groupId, who, id, 'reminder_status', encodeStatus(next));
    },
    [groupId, me],
  );

  return { memberId, create, answer, ready: !!memberId };
}

/** Who can be asked to remember (people with the app, not ghosts) and how to name anyone. */
export function useFamilyPeople(groupId: string) {
  const { members, everyone } = useGroup(groupId);
  const viewerId = useViewerId();
  const { t } = useStrings();
  const opts = useMemo(
    () => ({ viewerId, someone: t.misc.someone, leftLabel: t.misc.memberLeft }),
    [viewerId, t.misc.someone, t.misc.memberLeft],
  );
  const lookup = useMemo(() => memberLookup(everyone.data), [everyone.data]);
  const people = useMemo(
    () =>
      (members.data ?? [])
        .filter((m) => m.profile_id)
        .map((m) => ({ id: m.id as string, name: memberNameFor(m, opts) })),
    [members.data, opts],
  );
  const nameOf = useCallback(
    (id: string): string => memberNameById(lookup, id, opts),
    [lookup, opts],
  );
  return { people, nameOf };
}
