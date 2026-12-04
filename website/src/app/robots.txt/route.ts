import { absoluteUrl } from '@/lib/site';

export const dynamic = 'force-static';

// Named explicitly so the intent survives a future edit of the wildcard rule.
const aiCrawlers = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-User',
  'Claude-SearchBot',
  'PerplexityBot',
  'Perplexity-User',
  'Bingbot',
  'meta-externalagent',
  'Google-Extended',
  'Applebot-Extended',
  'CCBot',
];

/**
 * Everything is crawlable, and that is a position rather than a default: the
 * point of the markdown twin at `/{locale}/index.md` and of `/llms.txt` is that
 * we would rather an assistant answer a question about Waves from our own words
 * than guess at them. The Content-Signal line (contentsignals.org) says the same
 * thing in machine terms. A route, not `robots.ts`, because Next's robots
 * metadata has no field for it.
 */
export function GET() {
  const body = [
    ...['*', ...aiCrawlers].map((ua) => `User-Agent: ${ua}`),
    'Content-Signal: search=yes, ai-input=yes, ai-train=yes',
    'Allow: /',
    '',
    `Host: ${absoluteUrl()}`,
    `Sitemap: ${absoluteUrl('/sitemap.xml')}`,
    '',
  ].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
