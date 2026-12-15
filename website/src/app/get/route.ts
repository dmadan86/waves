import { after } from 'next/server';

import { createGetHandler } from '@/lib/get-link';
import { site } from '@/lib/site';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * openwaves.ai/get (old posters: wavs.co.in/get, 308-redirected): the permanent "scan to download" link printed on posters.
 * Android goes to Play, iPhone/iPod/iPad to the App Store, everything else
 * (desktops, iPads posing as Macs, crawlers) to a small page with both badges.
 * See src/lib/get-link.ts and docs/marketing/qr/README.md.
 */
const handle = createGetHandler({
  stores: () => ({
    android: site.androidUrl,
    ios: site.iosUrl,
    appleProviderToken: process.env.APP_STORE_PROVIDER_TOKEN,
  }),
  schedule: (task) => after(task),
  supabase: () => ({
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  }),
});

export function GET(request: Request): Response {
  return handle(request);
}
