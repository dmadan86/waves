/**
 * Where Waves Business updates are read from: its own bucket, and only runtimes named `business-…`.
 *
 * Everything else reads as "not there", which the handler answers with "no update". So an app start never waits on a
 * setting that is missing, and a mistake here cannot hand one app the other's code.
 */

/** Text of one object in the bucket, or null when it is absent. */
export type ReadObject = (bucket: string, key: string) => Promise<string | null>;

const BUSINESS_RUNTIME = /^ota\/business-/;

export function businessOtaText(
  read: ReadObject,
  // Never falls back to OTA_R2_BUCKET or R2_BUCKET: those belong to personal Waves.
  bucket = () => Deno.env.get('BUSINESS_OTA_R2_BUCKET'),
): (key: string) => Promise<string | null> {
  return async (key) => {
    const name = bucket();
    return name && BUSINESS_RUNTIME.test(key) ? await read(name, key) : null;
  };
}
