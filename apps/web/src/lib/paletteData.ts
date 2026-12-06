import { groupLabel, type ActivityRow, type GroupRow, type MemberRow } from '@waves/api-client';

import { supabase, waves } from '@/lib/waves';

export interface PaletteData {
  groups: { id: string; name: string; emoji: string | null }[];
  people: { key: string; name: string; groupId: string; memberId: string }[];
  expenses: { id: string; name: string; groupId: string; groupName: string }[];
}

interface Raw {
  profileId: string;
  groups: readonly GroupRow[];
  byGroup: ReadonlyMap<string, readonly MemberRow[]>;
  /** profile id -> display name */
  profileNames: ReadonlyMap<string, string>;
  activity: readonly ActivityRow[];
  /** expense id -> current description */
  expenseNames: ReadonlyMap<string, string>;
}

/** Pure half of the loader: shapes what was fetched into palette rows. */
export function buildPaletteData(raw: Raw): PaletteData {
  const label = (g: GroupRow) => groupLabel(g, [...(raw.byGroup.get(g.id) ?? [])], raw.profileId);
  const groups = raw.groups.map((g) => ({
    id: g.id,
    name: label(g),
    emoji: g.cover_emoji ?? null,
  }));
  const groupName = new Map(groups.map((g) => [g.id, g.name]));

  const people: PaletteData['people'] = [];
  const seen = new Set<string>();
  for (const m of [...raw.byGroup.values()].flat()) {
    if (m.profile_id === raw.profileId || m.left_at) continue;
    // A registered member's name is on their profile; a ghost only has the typed one.
    const name =
      (m.profile_id && raw.profileNames.get(m.profile_id)?.trim()) || m.ghost_name?.trim();
    const key = m.profile_id ?? m.id;
    if (!name || seen.has(key)) continue;
    seen.add(key);
    people.push({ key, name, groupId: m.group_id, memberId: m.id });
  }

  const expenses: PaletteData['expenses'] = [];
  const done = new Set<string>();
  for (const row of raw.activity) {
    const name = row.object_id ? raw.expenseNames.get(row.object_id) : undefined;
    if (!row.object_id || !name || done.has(row.object_id)) continue;
    done.add(row.object_id);
    expenses.push({
      id: row.object_id,
      name,
      groupId: row.group_id,
      groupName: groupName.get(row.group_id) ?? '',
    });
  }
  return { groups, people, expenses };
}

/** Ids of the expenses the recent activity points at, whatever the verb. */
export function expenseIds(activity: readonly ActivityRow[]): string[] {
  return [
    ...new Set(
      activity.filter((r) => r.object_type === 'expense' && r.object_id).map((r) => r.object_id!),
    ),
  ];
}

async function load(profileId: string): Promise<PaletteData> {
  const [groups, byGroup, activity] = await Promise.all([
    waves.myGroups(),
    waves.membersByGroup(),
    waves.recentActivity(60),
  ]);

  const profileIds = [
    ...new Set([...byGroup.values()].flat().flatMap((m) => (m.profile_id ? [m.profile_id] : []))),
  ];
  const profileNames = new Map<string, string>();
  const expenseNames = new Map<string, string>();
  const ids = expenseIds(activity);
  // Both are additions: losing either keeps the rest of the palette working.
  await Promise.all([
    profileIds.length
      ? supabase
          .from('profiles')
          .select('id, display_name')
          .in('id', profileIds)
          .then(({ data }) => {
            for (const p of (data ?? []) as { id: string; display_name: string }[]) {
              profileNames.set(p.id, p.display_name);
            }
          })
      : null,
    ids.length
      ? supabase
          .from('expenses')
          .select(
            'id, currentVersion:expense_versions!expenses_current_version_id_fkey ( description )',
          )
          .in('id', ids)
          .then(({ data }) => {
            for (const e of (data ?? []) as unknown as {
              id: string;
              currentVersion: { description: string } | null;
            }[]) {
              if (e.currentVersion?.description)
                expenseNames.set(e.id, e.currentVersion.description);
            }
          })
      : null,
  ]).catch(() => undefined);

  return buildPaletteData({ profileId, groups, byGroup, profileNames, activity, expenseNames });
}

let cached: { profileId: string; at: number; data: Promise<PaletteData> } | null = null;

/** One fetch per minute per account, shared by the rail and the palette. */
export function paletteData(profileId: string): Promise<PaletteData> {
  if (cached && cached.profileId === profileId && Date.now() - cached.at < 60_000) {
    return cached.data;
  }
  const data = load(profileId);
  cached = { profileId, at: Date.now(), data };
  data.catch(() => {
    if (cached?.data === data) cached = null;
  });
  return data;
}
