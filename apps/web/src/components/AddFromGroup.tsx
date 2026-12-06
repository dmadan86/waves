'use client';

/** Add the people of another of your groups here, by name, skipping anyone already in. */

import { useEffect, useState } from 'react';

import { GroupType, type GroupRow, type Member } from '@waves/api-client';

import { useStrings } from '@/i18n-context';
import { friendlyError } from '@/lib/errors';
import { clonePeople } from '@/lib/groupSetup';
import { waves } from '@/lib/waves';

export function AddFromGroup({
  groupId,
  profileId,
  here,
  onAdded,
}: {
  groupId: string;
  profileId: string;
  /** Members already in this group. */
  here: readonly Member[];
  onAdded: () => void;
}) {
  const { t } = useStrings();
  const g = t.groupsDepth;
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void waves
      .myGroups()
      .then((rows) => {
        if (active)
          setGroups(rows.filter((row) => row.id !== groupId && row.type !== GroupType.Company));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [groupId]);

  if (groups.length === 0) return null;

  const add = async (sourceId: string) => {
    setBusy(true);
    setNote(null);
    try {
      const have = new Set(
        here
          .filter((member) => !member.left_at)
          .map((member) => (member.ghost_name ?? member.profile?.display_name ?? '').toLowerCase()),
      );
      const names = clonePeople(await waves.members(sourceId), profileId).filter(
        (name) => !have.has(name.toLowerCase()),
      );
      if (names.length === 0) {
        setNote(g.addFromGroupNone);
        return;
      }
      await Promise.all(names.map((name) => waves.addGhostMember({ groupId, name })));
      setNote(g.addFromGroupDone.replace('{n}', String(names.length)));
      onAdded();
    } catch (caught) {
      setNote(
        friendlyError(caught, 'web.members.addFromGroup', {
          fallback: t.errors.couldNotSave,
          offline: t.errors.offline,
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel">
      <label className="field">
        <span className="field-label">{g.addFromGroup}</span>
        <select
          defaultValue=""
          disabled={busy}
          onChange={(event) => {
            const id = event.target.value;
            event.target.value = '';
            if (id) void add(id);
          }}
        >
          <option value="">{g.addFromGroupPick}</option>
          {groups.map((row) => (
            <option key={row.id} value={row.id}>
              {row.cover_emoji ?? '👥'} {row.name?.trim() || t.join.aGroup}
            </option>
          ))}
        </select>
      </label>
      {note ? (
        <p className="faint" role="status">
          {note}
        </p>
      ) : null}
    </section>
  );
}
