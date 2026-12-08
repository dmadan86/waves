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

const DAY = 86_400_000;

export function summarise(rows: readonly OtaInstall[], now = new Date()): OtaGroup[] {
  const groups = new Map<string, OtaInstall[]>();
  for (const r of rows) {
    const key = `${r.platform}|${r.runtime}|${r.channel}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const week = now.getTime() - 7 * DAY;
  const out: OtaGroup[] = [];
  for (const members of groups.values()) {
    const first = members[0];
    if (!first) continue;
    const { platform, runtime, channel } = first;
    // The newest publish any check has seen (rows can lag a publish by a day).
    const published = new Map<string, { message: string | null; createdAt: string | null }>();
    for (const m of members) {
      if (m.latest_update_id && !published.has(m.latest_update_id)) {
        published.set(m.latest_update_id, {
          message: m.latest_message,
          createdAt: m.latest_created_at,
        });
      }
    }
    const byNewest = [...published.entries()].sort((a, b) =>
      (b[1].createdAt ?? '').localeCompare(a[1].createdAt ?? ''),
    );
    const newest = byNewest[0];
    const latestId = newest?.[0] ?? null;
    const active = members.filter((m) => new Date(m.last_seen).getTime() >= week);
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
      installs30: members.length,
      onLatest,
      onEmbedded,
      onOlder: active.length - onLatest - onEmbedded,
      updates: byNewest.slice(0, 5).map(([id, v]) => ({ id, ...v, running: running(id) })),
    });
  }
  return out.sort((a, b) =>
    `${a.platform}|${a.runtime}|${a.channel}`.localeCompare(
      `${b.platform}|${b.runtime}|${b.channel}`,
    ),
  );
}
