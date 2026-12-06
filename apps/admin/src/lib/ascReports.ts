import { createPrivateKey, createSign } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

import { mergeDays, parseAscSegment, type StoreDay, type StoreReport } from './uninstalls';

/**
 * App Store Connect Analytics Reports API, "App Store Installation and
 * Deletion". Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY (the .p8 text),
 * ASC_APP_ID (numeric Apple id). The first request for an app takes about a
 * day before any report exists.
 */
const API = 'https://api.appstoreconnect.apple.com/v1';
const REPORT_NAME = 'App Store Installation and Deletion';

const b64 = (v: string | Buffer) => Buffer.from(v).toString('base64url');

function jwt(keyId: string, issuer: string, pem: string): string {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64(JSON.stringify({ alg: 'ES256', kid: keyId, typ: 'JWT' }))}.${b64(
    JSON.stringify({ iss: issuer, iat: now, exp: now + 600, aud: 'appstoreconnect-v1' }),
  )}`;
  const sig = createSign('SHA256')
    .update(unsigned)
    .sign({ key: createPrivateKey(pem.replace(/\\n/g, '\n')), dsaEncoding: 'ieee-p1363' });
  return `${unsigned}.${b64(sig)}`;
}

interface Doc<T = Record<string, unknown>> {
  data: { id: string; attributes: T }[];
}

export async function ascReport(): Promise<StoreReport> {
  const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY, ASC_APP_ID } = process.env;
  if (!ASC_KEY_ID || !ASC_ISSUER_ID || !ASC_PRIVATE_KEY || !ASC_APP_ID) {
    return { status: 'not_connected' };
  }
  try {
    const auth = { authorization: `Bearer ${jwt(ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY)}` };
    const get = async <T>(path: string): Promise<Doc<T>> => {
      const res = await fetch(`${API}${path}`, { headers: auth, cache: 'no-store' });
      if (!res.ok) throw new Error(`App Store Connect answered ${res.status} for ${path}`);
      return (await res.json()) as Doc<T>;
    };

    const requests = await get<{ accessType: string }>(
      `/apps/${ASC_APP_ID}/analyticsReportRequests`,
    );
    const request = requests.data.find((r) => r.attributes.accessType === 'ONGOING');
    if (!request) {
      const res = await fetch(`${API}/analyticsReportRequests`, {
        method: 'POST',
        headers: { ...auth, 'content-type': 'application/json' },
        body: JSON.stringify({
          data: {
            type: 'analyticsReportRequests',
            attributes: { accessType: 'ONGOING' },
            relationships: { app: { data: { type: 'apps', id: ASC_APP_ID } } },
          },
        }),
      });
      if (!res.ok) throw new Error(`Requesting the report failed (${res.status})`);
      return {
        status: 'pending',
        message: 'Report requested; Apple takes about a day to generate it.',
      };
    }

    const reports = await get(
      `/analyticsReportRequests/${request.id}/reports?filter[name]=${encodeURIComponent(REPORT_NAME)}`,
    );
    const report = reports.data[0];
    if (!report) {
      return {
        status: 'pending',
        message: 'Apple has not generated this report yet (about a day).',
      };
    }
    const instances = await get(
      `/analyticsReports/${report.id}/instances?filter[granularity]=DAILY&limit=60`,
    );
    const days: StoreDay[] = [];
    for (const inst of instances.data) {
      const segments = await get<{ url: string }>(`/analyticsReportInstances/${inst.id}/segments`);
      for (const seg of segments.data) {
        const file = await fetch(seg.attributes.url, { cache: 'no-store' });
        if (!file.ok) throw new Error(`Report segment download failed (${file.status})`);
        const bytes = Buffer.from(await file.arrayBuffer());
        const text = (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes).toString(
          'utf8',
        );
        days.push(...parseAscSegment(text));
      }
    }
    if (days.length === 0) {
      return { status: 'pending', message: 'No daily data delivered yet.' };
    }
    return { status: 'ok', days: mergeDays(days) };
  } catch (e) {
    return {
      status: 'error',
      message: e instanceof Error ? e.message : 'App Store reports failed',
    };
  }
}
