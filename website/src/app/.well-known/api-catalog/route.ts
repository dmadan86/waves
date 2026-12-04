import { mcpEndpoint } from '@/lib/mcp-tools';
import { absoluteUrl, site } from '@/lib/site';

export const dynamic = 'force-static';

/**
 * RFC 9727 API catalog. Lists only what is live: the MCP server assistants
 * connect to. The REST developer API (apps/api) is not deployed, so it is not
 * advertised; add its entry here the day it is.
 */
export function GET() {
  return new Response(
    JSON.stringify({
      linkset: [
        {
          anchor: mcpEndpoint(site.appUrl),
          'service-desc': [
            { href: absoluteUrl('/mcp-openapi.json'), type: 'application/vnd.oai.openapi+json' },
          ],
          'service-doc': [{ href: absoluteUrl('/en/mcp'), type: 'text/html' }],
          'service-meta': [
            {
              href: `${site.appUrl}/.well-known/oauth-protected-resource/api/mcp`,
              type: 'application/json',
            },
          ],
        },
      ],
    }),
    {
      headers: {
        'Content-Type':
          'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"',
      },
    },
  );
}
