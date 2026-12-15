/**
 * How the "Rewarded ads" block reads: totals over the days shown. Pure and
 * dependency-free so a test can import it (`lib/data` is `server-only`).
 */

export interface AdsDayLike {
  rewards: number | string;
  voice_rewards: number | string;
  scan_rewards: number | string;
  cap_hits: number | string;
}

const count = (value: number | string): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

export interface AdsTotals {
  rewards: number;
  voice: number;
  scan: number;
  /** Person-days that reached the daily cap. */
  capHits: number;
}

export function adsTotals(rows: readonly AdsDayLike[]): AdsTotals {
  return rows.reduce<AdsTotals>(
    (sum, row) => ({
      rewards: sum.rewards + count(row.rewards),
      voice: sum.voice + count(row.voice_rewards),
      scan: sum.scan + count(row.scan_rewards),
      capHits: sum.capHits + count(row.cap_hits),
    }),
    { rewards: 0, voice: 0, scan: 0, capHits: 0 },
  );
}

export const creditKnobs = [
  { key: 'credits_per_ad', label: 'Credits per rewarded ad', min: 1, max: 100, defaultValue: 6 },
  { key: 'voice_cost', label: 'AI voice cost', min: 1, max: 100, defaultValue: 1 },
  { key: 'scan_cost', label: 'Receipt scan cost', min: 1, max: 100, defaultValue: 2 },
  { key: 'export_cost', label: 'Export cost', min: 1, max: 100, defaultValue: 6 },
  {
    key: 'group_cost',
    label: 'Additional group cost (used only while the group_create_gate flag is on)',
    min: 1,
    max: 100,
    defaultValue: 6,
  },
  {
    key: 'free_groups',
    label: 'Free groups before the gate (used only while the group_create_gate flag is on)',
    min: 0,
    max: 100,
    defaultValue: 2,
  },
  { key: 'wallet_cap', label: 'Wallet cap', min: 1, max: 1000, defaultValue: 30 },
  {
    key: 'rewarded_daily_cap',
    label: 'All rewarded ads / day (UTC)',
    min: 0,
    max: 100,
    defaultValue: 5,
  },
  {
    key: 'rewarded_hourly_cap',
    label: 'All rewarded ads / hour',
    min: 0,
    max: 100,
    defaultValue: 2,
  },
  {
    key: 'rewarded_gap_seconds',
    label: 'Rewarded gap (seconds)',
    min: 0,
    max: 86400,
    defaultValue: 60,
  },
  {
    key: 'voluntary_daily_cap',
    label: 'Voluntary ads / day (UTC)',
    min: 0,
    max: 100,
    defaultValue: 3,
  },
  {
    key: 'voluntary_weekly_cap',
    label: 'Voluntary ads / week',
    min: 0,
    max: 700,
    defaultValue: 10,
  },
] as const;
export type CreditSettings = Record<(typeof creditKnobs)[number]['key'], number> & {
  interstitial_video_enabled: boolean;
};

export function validateCreditSettings(settings: CreditSettings): void {
  for (const knob of creditKnobs) {
    const value = settings[knob.key];
    if (!Number.isSafeInteger(value) || value < knob.min || value > knob.max)
      throw new Error(`${knob.label}: enter a whole number from ${knob.min} to ${knob.max}.`);
  }
  if (typeof settings.interstitial_video_enabled !== 'boolean')
    throw new Error('Interstitial video enabled must be a boolean.');
}

export interface CreditStat {
  day: string;
  reason: string;
  events: number | string;
  credits: number | string;
}
export function creditDays(rows: readonly CreditStat[]) {
  const days = new Map<
    string,
    { day: string; earned: number; spent: number; reasons: Record<string, number> }
  >();
  for (const row of rows) {
    const day = days.get(row.day) ?? { day: row.day, earned: 0, spent: 0, reasons: {} };
    if (row.reason.startsWith('ad_')) day.earned += count(row.credits);
    if (row.reason.startsWith('spend_')) day.spent += count(row.credits);
    day.reasons[row.reason] = (day.reasons[row.reason] ?? 0) + count(row.events);
    days.set(row.day, day);
  }
  return [...days.values()].sort((a, b) => b.day.localeCompare(a.day));
}

export function rewardedCompletions(
  rows: readonly { placement: string; completed: number | string }[],
) {
  const totals = new Map<string, number>([
    ['group_create_rewarded', 0],
    ['export_rewarded', 0],
    ['quota_rewarded', 0],
    ['credit_voluntary', 0],
    ['credit_offer', 0],
  ]);
  for (const row of rows) {
    if (totals.has(row.placement) || count(row.completed) > 0)
      totals.set(row.placement, (totals.get(row.placement) ?? 0) + count(row.completed));
  }
  return [...totals].map(([placement, completed]) => ({ placement, completed }));
}

export function bannerStats(
  rows: readonly {
    day: string;
    placement: string;
    shown: number | string;
    failed: number | string;
  }[],
  todayUtc: string,
) {
  const firstDay = new Date(`${todayUtc}T00:00:00Z`);
  firstDay.setUTCDate(firstDay.getUTCDate() - 6);
  const since = firstDay.toISOString().slice(0, 10);
  return ['review_banner', 'home_banner'].map((placement) => {
    const totals = {
      placement,
      shownToday: 0,
      failedToday: 0,
      shownLast7Days: 0,
      failedLast7Days: 0,
    };
    for (const row of rows) {
      if (row.placement !== placement || row.day < since || row.day > todayUtc) continue;
      totals.shownLast7Days += count(row.shown);
      totals.failedLast7Days += count(row.failed);
      if (row.day === todayUtc) {
        totals.shownToday += count(row.shown);
        totals.failedToday += count(row.failed);
      }
    }
    return totals;
  });
}

export const PASSIVE_PLACEMENTS = [
  'native_list',
  'home_banner',
  'review_banner',
  'activity_banner',
  'voice_banner',
  'settings_banner',
] as const;

/** Last-7-days impressions, clicks, CTR and AdMob-reported revenue per passive placement. */
export function passiveStats(
  rows: readonly {
    day: string;
    placement: string;
    shown: number | string;
    failed: number | string;
    clicked?: number | string;
    paid_micros?: number | string;
  }[],
  todayUtc: string,
) {
  const firstDay = new Date(`${todayUtc}T00:00:00Z`);
  firstDay.setUTCDate(firstDay.getUTCDate() - 6);
  const since = firstDay.toISOString().slice(0, 10);
  return PASSIVE_PLACEMENTS.map((placement) => {
    const t = { placement, shown: 0, clicked: 0, failed: 0, ctr: 0, paid: 0 };
    for (const row of rows) {
      if (row.placement !== placement || row.day < since || row.day > todayUtc) continue;
      t.shown += count(row.shown);
      t.clicked += count(row.clicked ?? 0);
      t.failed += count(row.failed);
      // Micros of the reported currency (AdMob sends the ad's currency); summed as reported.
      t.paid += count(row.paid_micros ?? 0) / 1e6;
    }
    t.ctr = t.shown ? t.clicked / t.shown : 0;
    return t;
  });
}

/** Every placement the app can log (apps/mobile/src/lib/adEvents.ts), so a quiet one still shows as a zero row. */
export const ALL_PLACEMENTS = [
  'expense_interstitial',
  'group_create_rewarded',
  'export_rewarded',
  'native_list',
  'quota_rewarded',
  'credit_voluntary',
  'credit_offer',
  'review_banner',
  'home_banner',
  'activity_banner',
  'voice_banner',
  'settings_banner',
] as const;

export interface AdPlacementRow {
  placement: string;
  requests: number | string;
  impressions: number | string;
  failed: number | string;
  completed: number | string;
  clicks: number | string;
  revenue_micros: number | string;
  /** Set only on the rows that carry paid events. */
  currency: string | null;
}

export const adFormat = (placement: string): string =>
  placement.includes('banner')
    ? 'Banner'
    : placement.startsWith('native')
      ? 'Native'
      : placement.includes('interstitial')
        ? 'Interstitial'
        : placement.includes('rewarded')
          ? 'Rewarded'
          : 'Credit offer';

/**
 * Requests = shown + failed; fill rate = shown / requests; CTR = clicks / impressions.
 * The RPC returns one extra row per currency for paid events, so rows are folded per placement.
 * Clicks, CTR and revenue stay null (shown as "—") when a placement logged no clicked or paid events.
 */
export function placementTable(rows: readonly AdPlacementRow[]) {
  const names = [...ALL_PLACEMENTS, ...rows.map((r) => r.placement)].filter(
    (name, i, all) => all.indexOf(name) === i,
  );
  return names.map((placement) => {
    const mine = rows.filter((r) => r.placement === placement);
    const sum = (key: 'requests' | 'impressions' | 'clicks') =>
      mine.reduce((s, r) => s + Number(r[key] ?? 0), 0);
    const requests = sum('requests');
    const impressions = sum('impressions');
    const clicks = sum('clicks');
    const revenue: Record<string, number> = {};
    for (const r of mine)
      if (r.currency)
        revenue[r.currency] = (revenue[r.currency] ?? 0) + Number(r.revenue_micros) / 1e6;
    const tracked = impressions > 0 || clicks > 0;
    return {
      placement,
      format: adFormat(placement),
      requests,
      impressions,
      fill: requests > 0 ? impressions / requests : null,
      clicks: tracked ? clicks : null,
      ctr: impressions > 0 ? clicks / impressions : null,
      revenue,
    };
  });
}

export const formatRevenue = (revenue: Record<string, number>): string => {
  const parts = Object.entries(revenue).map(([cur, v]) => `${cur} ${v.toFixed(2)}`);
  return parts.length ? parts.join(' · ') : '—';
};

export function placementTotals(table: ReturnType<typeof placementTable>) {
  const requests = table.reduce((s, r) => s + r.requests, 0);
  const impressions = table.reduce((s, r) => s + r.impressions, 0);
  const tracked = impressions > 0 || table.some((r) => r.clicks !== null);
  const clicks = table.reduce((s, r) => s + (r.clicks ?? 0), 0);
  const revenue: Record<string, number> = {};
  for (const r of table)
    for (const [c, v] of Object.entries(r.revenue)) revenue[c] = (revenue[c] ?? 0) + v;
  return {
    requests,
    impressions,
    fill: requests > 0 ? impressions / requests : null,
    clicks: tracked ? clicks : null,
    ctr: impressions > 0 ? clicks / impressions : null,
    revenue,
  };
}
