import { isLocale, locales } from '@/i18n/config';
import { pageAsMarkdown } from '@/lib/markdown';
import { absoluteUrl } from '@/lib/site';

/** `/en/index.md`, `/ta/index.md`, and so on — one per language. */
export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export const dynamic = 'force-static';

export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) return new Response('Not found', { status: 404 });

  return new Response(await pageAsMarkdown(locale), {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
      // `/{locale}` with `Accept: text/markdown` is rewritten here, so a cache
      // must key this body on Accept or a browser could be handed Markdown.
      // Set here, not only in the proxy: the route's own Vary replaced the
      // proxy's on the rewritten response.
      Vary: 'Accept',
      // The HTML page is the canonical URL; this file is its Markdown twin.
      Link: `<${absoluteUrl(`/${locale}`)}>; rel="canonical"`,
    },
  });
}
