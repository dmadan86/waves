/**
 * Serves Waves Business updates from a folder on this computer, so a real update can be tried on a phone without
 * Cloudflare. For development only; nothing deploys it. The answers come from the real handler, with the real rule on
 * runtimes; only the bucket is a folder. See "Try an update without Cloudflare" in docs/ota.md.
 *
 *   deno run --no-config --node-modules-dir=none --allow-net --allow-env --allow-read \
 *     scripts/business-ota-local.ts <folder> [port]
 *
 * <folder> holds what the publisher would upload, so it starts with `ota/`.
 */

import { businessOtaText } from '../supabase/functions/business-ota/bucket.ts';
import { handleOta } from '../supabase/functions/ota/handler.ts';

const [folder, port = '54390'] = Deno.args;
if (!folder) {
  console.error('usage: business-ota-local.ts <folder> [port]');
  Deno.exit(1);
}

const KEY = /^ota\/(?!.*(?:^|\/)\.\.?(?:\/|$))[A-Za-z0-9._+/-]+$/;

async function file(key: string): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!KEY.test(key)) return null;
  try {
    return await Deno.readFile(`${folder}/${key}`);
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) return null;
    throw error;
  }
}

const getText = businessOtaText(
  async (_bucket, key) => {
    const bytes = await file(key);
    return bytes && new TextDecoder().decode(bytes);
  },
  () => folder,
);

Deno.serve({ hostname: '127.0.0.1', port: Number(port) }, async (request) => {
  const { pathname } = new URL(request.url);
  let response: Response;
  if (pathname === '/functions/v1/business-ota') {
    response = await handleOta(request, { getText });
  } else {
    const bytes = await file(decodeURIComponent(pathname.slice(1)));
    response = bytes ? new Response(bytes) : new Response('not found', { status: 404 });
  }
  console.log(
    request.method,
    pathname,
    response.status,
    request.headers.get('expo-runtime-version') ?? '',
    request.headers.get('expo-channel-name') ?? '',
  );
  return response;
});
