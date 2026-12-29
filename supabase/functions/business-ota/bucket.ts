/**
 * Where Waves Business updates are read from: its own bucket, with its own read-only key, and only runtimes named
 * `business-…`.
 *
 * Everything else reads as "not there", which the handler answers with "no update". So an app start never fails on a
 * setting that is missing, and a mistake here cannot hand one app the other's code.
 */

import { AwsClient } from 'npm:aws4fetch@1';

/** Text of one object in the bucket, or null when it is absent. */
export type ReadObject = (key: string) => Promise<string | null>;

/** For all the reads of one request together. A phone that gets no answer in time starts with the code it has. */
export const READ_TIMEOUT_MS = 5_000;

const BUSINESS_RUNTIME = /^ota\/business-/;

export function onlyBusinessRuntimes(read: ReadObject): ReadObject {
  return async (key) => (BUSINESS_RUNTIME.test(key) ? await read(key) : null);
}

/** Never `R2_*` or `OTA_R2_BUCKET`: those belong to personal Waves. */
const SETTINGS = [
  'BUSINESS_OTA_R2_ACCOUNT_ID',
  'BUSINESS_OTA_R2_BUCKET',
  'BUSINESS_OTA_READ_ACCESS_KEY_ID',
  'BUSINESS_OTA_READ_SECRET_ACCESS_KEY',
] as const;

/** The reads of one request. */
export function businessBucket(): ReadObject {
  const [account, bucket, accessKeyId, secretAccessKey] = SETTINGS.map((name) =>
    Deno.env.get(name),
  );
  if (!account || !bucket || !accessKeyId || !secretAccessKey) {
    const missing = SETTINGS.filter((name) => !Deno.env.get(name));
    console.error(`business-ota: no updates are served, not set: ${missing.join(', ')}`);
    return () => Promise.resolve(null);
  }

  // No retries: the client would wait longer than the phone should.
  const client = new AwsClient({
    accessKeyId,
    secretAccessKey,
    service: 's3',
    region: 'auto',
    retries: 0,
  });
  const signal = AbortSignal.timeout(READ_TIMEOUT_MS);
  return onlyBusinessRuntimes(async (key) => {
    const path = key.split('/').map(encodeURIComponent).join('/');
    const response = await client.fetch(
      `https://${account}.r2.cloudflarestorage.com/${bucket}/${path}`,
      { signal },
    );
    if (response.status === 404) {
      await response.body?.cancel();
      return null;
    }
    // The shared handler calls both apps `ota`, so the message names this one.
    if (!response.ok) throw new Error(`Business OTA: R2 read failed: ${response.status}`);
    return await response.text();
  });
}
