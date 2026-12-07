import { googleAccessToken } from './googleAuth';

import { decodeReport, mergeDays, parsePlayCsv, type StoreReport } from './uninstalls';

/**
 * Google Play bulk install reports, read from the developer's GCS bucket with a
 * service account in PLAY_REPORTS_SA_JSON. The account needs "View app
 * information and download bulk reports" in Play Console.
 */
const BUCKET = 'pubsite_prod_rev_4679870716006024425';
const PACKAGE = 'app.waves.mobile';

/** YYYYMM for this month and the one before, so 30 days always fit. */
export function reportMonths(now = new Date()): string[] {
  return [0, 1].map((back) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });
}

export async function playReport(): Promise<StoreReport> {
  const raw = process.env.PLAY_REPORTS_SA_JSON;
  if (!raw) return { status: 'not_connected' };
  try {
    const token = await googleAccessToken(
      JSON.parse(raw),
      'https://www.googleapis.com/auth/devstorage.read_only',
    );
    const days = [];
    for (const month of reportMonths()) {
      const object = encodeURIComponent(`stats/installs/installs_${PACKAGE}_${month}_overview.csv`);
      const res = await fetch(
        `https://storage.googleapis.com/storage/v1/b/${BUCKET}/o/${object}?alt=media`,
        { headers: { authorization: `Bearer ${token}` }, cache: 'no-store' },
      );
      // A new month has no file until Play writes its first day.
      if (res.status === 404) continue;
      if (!res.ok) throw new Error(`Play reports bucket answered ${res.status}`);
      days.push(...parsePlayCsv(decodeReport(new Uint8Array(await res.arrayBuffer()))));
    }
    return { status: 'ok', days: mergeDays(days) };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Play reports failed' };
  }
}
