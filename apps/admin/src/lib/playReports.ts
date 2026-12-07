import { createSign } from 'node:crypto';

import { decodeReport, mergeDays, parsePlayCsv, type StoreReport } from './uninstalls';

/**
 * Google Play bulk install reports, read from the developer's GCS bucket with a
 * service account in PLAY_REPORTS_SA_JSON. The account needs "View app
 * information and download bulk reports" in Play Console.
 */
const BUCKET = 'pubsite_prod_rev_4679870716006024425';
const PACKAGE = 'app.waves.mobile';

const b64 = (v: string | Buffer) => Buffer.from(v).toString('base64url');

async function accessToken(sa: { client_email: string; private_key: string }): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const claim = b64(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/devstorage.read_only',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  );
  const unsigned = `${b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${claim}`;
  const sig = createSign('RSA-SHA256').update(unsigned).sign(sa.private_key);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${b64(sig)}`,
    }),
  });
  if (!res.ok) throw new Error(`Google token request failed (${res.status})`);
  return ((await res.json()) as { access_token: string }).access_token;
}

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
    const token = await accessToken(JSON.parse(raw));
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
