import { groupLabel, type GroupRow, type MemberRow } from '@waves/api-client';

import { waves } from '@/lib/waves';
import { buildFeed, loadFeedExtras } from '@/lib/globalFeed';

export interface PaletteData {
  groups: { id: string; name: string; emoji: string | null }[];
  people: { key: string; name: string; groupId: string }[];
  expenses: { id: string; name: string; groupId: string; groupName: string }[];
}

let cached: { profileId: string; at: number; data: Promise<PaletteData> } | null = null;

async function load(profileId: string): Promise<PaletteData> {
  const [rows, byGroup, activity] = await Promise.all([
    waves.myGroups(),
    waves.membersByGroup(),
    waves.recentActivity(60),
  ]);
  const label = (g: GroupRow) => groupLabel(g, byGroup.get(g.id) ?? [], profileId);
  const groups = rows.map((g) => ({ id: g.id, name: label(g), emoji: g.cover_emoji ?? null }));
  const groupName = new Map(groups.map((g) => [g.id, g.name]));
  const people: PaletteData['people'] = [];
  const seen = new Set<string>();
  for (const m of [...byGroup.values()].flat() as MemberRow[]) {
    if (m.profile_id === profileId || m.left_at) continue;
    const name = m.ghost_name?.trim() || '';
    const key = m.profile_id ?? m.id;
    if (!name || seen.has(key)) continue;
    seen.add(key);
    people.push({ key, name, groupId: m.group_id });
  }
  const expenses: PaletteData['expenses'] = [];
  try {
    const extras = await loadFeedExtras(activity);
    const { names } = buildFeed(activity, extras.comments, [], extras.expenses);
    const done = new Set<string>();
    for (const row of activity) {
      const name = row.object_id ? names.get(row.object_id) : undefined;
      if (!row.object_id || !name || done.has(row.object_id)) continue;
      done.add(row.object_id);
      expenses.push({
        id: row.object_id,
        name,
        groupId: row.group_id,
        groupName: groupName.get(row.group_id) ?? '',
      });
    }
  } catch {
    /* groups and people still work without expense names */
  }
  return { groups, people, expenses };
}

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
