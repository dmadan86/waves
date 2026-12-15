import { answersMarkdown } from '@/content/answers';
import { absoluteUrl } from '@/lib/site';

/** `/en/answers.md` — the answers hub as Markdown. English only, like the page. */
export function generateStaticParams() {
  return [{ locale: 'en' }];
}

export const dynamic = 'force-static';
export const dynamicParams = false;

export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (locale !== 'en') return new Response('Not found', { status: 404 });

  return new Response(answersMarkdown(absoluteUrl('/en/answers')), {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
      // The HTML page is the canonical URL; this file is its Markdown twin.
      Link: `<${absoluteUrl('/en/answers')}>; rel="canonical"`,
    },
  });
}
