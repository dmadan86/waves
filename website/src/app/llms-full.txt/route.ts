import { answersMarkdown } from '@/content/answers';
import { getDictionary } from '@/i18n/dictionaries';
import { pageAsMarkdown } from '@/lib/markdown';
import { factsMarkdown } from '@/lib/ai-facts';
import { mcpEndpoint, mcpTools } from '@/lib/mcp-tools';
import { absoluteUrl, site } from '@/lib/site';

export const dynamic = 'force-static';

/**
 * `/llms-full.txt` — the English home page as prose, every answer from
 * /en/answers and the full MCP tool list, in one fetch, for assistants that want everything at once. Built from
 * the same sources as the page, /llms.txt and /mcp, so it cannot drift.
 */
export async function GET() {
  const t = await getDictionary('en');
  const tools = mcpTools.map(
    (tool) =>
      `- \`${tool.name}\` (${'company' in tool ? `business ${tool.kind}` : tool.kind}): ${t.mcpPage.toolDoes[tool.name]}`,
  );

  const body = [
    await pageAsMarkdown('en'),
    '',
    factsMarkdown(),
    '',
    // One level down so the hub's own `#` title sits under this document's.
    answersMarkdown(absoluteUrl('/en/answers')).replace(/^(#+) /gm, '#$1 '),
    '',
    '## MCP tools',
    '',
    `Endpoint: ${mcpEndpoint(site.appUrl)} (streamable HTTP, OAuth sign-in). Business tools work only in the one business a connection is linked to when it is approved, while its owner allows assistants; a view-only connection gets only the reads. Every tool:`,
    '',
    ...tools,
    '',
  ].join('\n');

  return new Response(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
