/** Pure counting for the App updates page (rows come from waves_admin_ota_installs). */

/** An install's most recent manifest check. */
export interface OtaInstall {
  client_hash: string;
  platform: string;
  runtime: string;
  channel: string;
  current_update_id: string | null;
  embedded_update_id: string | null;
  latest_update_id: string | null;
  latest_message: string | null;
  latest_created_at: string | null;
  last_seen: string;
}

export interface UpdateLine {
  id: string;
  message: string | null;
  createdAt: string | null;
  /** Installs active in the last 7 days that are running this update now. */
  running: number;
}

export interface OtaGroup {
  platform: string;
  runtime: string;
  channel: string;
  latest: { id: string; message: string | null; createdAt: string | null } | null;
  installs7: number;
  installs30: number;
  /** Of the installs active in the last 7 days. */
  onLatest: number;
  onEmbedded: number;
  onOlder: number;
  updates: UpdateLine[];
}

type Pointer = { message: string | null; createdAt: string | null };

const DAY = 86_400_000;

export function summarise(rows: readonly OtaInstall[], now = new Date()): OtaGroup[] {
  const groups = new Map<string, OtaInstall[]>();
  for (const r of rows) {
    const key = `${r.platform}|${r.runtime}|${r.channel}`;
    // Update ids are UUIDs; the ota handler matches them case-insensitively, so do the same.
    const row = {
      ...r,
      current_update_id: r.current_update_id?.toLowerCase() ?? null,
      embedded_update_id: r.embedded_update_id?.toLowerCase() ?? null,
      latest_update_id: r.latest_update_id?.toLowerCase() ?? null,
    };
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const week = now.getTime() - 7 * DAY;
  const out: OtaGroup[] = [];
  for (const members of groups.values()) {
    const first = members[0];
    if (!first) continue;
    const { platform, runtime, channel } = first;
    // The newest publish any check has seen (rows can lag a publish by a day).
    const published = new Map<string, Pointer>();
    for (const m of members) {
      if (m.latest_update_id && !published.has(m.latest_update_id)) {
        published.set(m.latest_update_id, {
          message: m.latest_message,
          createdAt: m.latest_created_at,
        });
      }
    }
    const newestFirst = (entries: Iterable<[string, Pointer]>) =>
      [...entries].sort((a, b) => (b[1].createdAt ?? '').localeCompare(a[1].createdAt ?? ''));
    // "Latest" comes only from published pointers, never from what an install runs.
    const newest = newestFirst(published.entries())[0];
    const latestId = newest?.[0] ?? null;
    // An update installs still run can drop out of every latest_update_id once a newer one
    // ships. Keep it listed (message and date unknown, so it sorts last) so its count has a row.
    // There is no publication history: an update nobody checked in with is not shown.
    const active = members.filter((m) => new Date(m.last_seen).getTime() >= week);
    const listed = new Map(published);
    for (const m of active) {
      const cur = m.current_update_id;
      if (cur && cur !== m.embedded_update_id && !listed.has(cur)) {
        listed.set(cur, { message: null, createdAt: null });
      }
    }
    const byNewest = newestFirst(listed.entries());
    const running = (id: string) => active.filter((m) => m.current_update_id === id).length;
    const onLatest = latestId ? running(latestId) : 0;
    const onEmbedded = active.filter(
      (m) =>
        !(latestId && m.current_update_id === latestId) &&
        (!m.current_update_id || m.current_update_id === m.embedded_update_id),
    ).length;
    out.push({
      platform,
      runtime,
      channel,
      latest: newest ? { id: newest[0], ...newest[1] } : null,
      installs7: active.length,
      // The page may fetch a longer window than 30 days.
      installs30: members.filter((m) => new Date(m.last_seen).getTime() >= now.getTime() - 30 * DAY)
        .length,
      onLatest,
      onEmbedded,
      onOlder: active.length - onLatest - onEmbedded,
      updates: byNewest.slice(0, 5).map(([id, v]) => ({ id, ...v, running: running(id) })),
    });
  }
  // Production first, then the other channels; platform, then runtime descending.
  return out.sort(
    (a, b) =>
      Number(b.channel === 'production') - Number(a.channel === 'production') ||
      a.channel.localeCompare(b.channel) ||
      a.platform.localeCompare(b.platform) ||
      b.runtime.localeCompare(a.runtime, undefined, { numeric: true }),
  );
}

export const trackKey = (g: Pick<OtaGroup, 'platform' | 'runtime' | 'channel'>) =>
  `${g.platform}|${g.runtime}|${g.channel}`;

/** Sum of the counts across the groups shown (the summary row). */
export function totals(groups: readonly OtaGroup[]) {
  const t = { installs7: 0, installs30: 0, onLatest: 0, onEmbedded: 0, onOlder: 0 };
  for (const g of groups) for (const k of Object.keys(t) as (keyof typeof t)[]) t[k] += g[k];
  return t;
}
