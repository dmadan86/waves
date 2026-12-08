import { mcpEndpoint, mcpTools } from '@/lib/mcp-tools';
import { absoluteUrl, site } from '@/lib/site';

export const dynamic = 'force-static';

/**
 * The `service-desc` the API catalog points at. MCP is JSON-RPC over one POST
 * endpoint (Streamable HTTP), so the description is that one operation; the
 * tools themselves are listed for discovery and fetched live with `tools/list`.
 */
export function GET() {
  return Response.json({
    openapi: '3.1.0',
    info: {
      title: `${site.name} MCP server`,
      version: '1.0.0',
      description:
        'Model Context Protocol server for Waves (shared expenses, balances, settlements, business books). ' +
        `JSON-RPC 2.0 over Streamable HTTP. Tools: ${mcpTools.map((t) => t.name).join(', ')}.`,
    },
    externalDocs: { url: absoluteUrl('/en/mcp') },
    servers: [{ url: site.appUrl }],
    security: [{ oauth: [] }],
    paths: {
      [new URL(mcpEndpoint(site.appUrl)).pathname]: {
        post: {
          summary: 'Send an MCP JSON-RPC request (initialize, tools/list, tools/call)',
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { type: 'object' } } },
          },
          responses: {
            '200': { description: 'JSON-RPC response (JSON or an SSE stream)' },
            '401': { description: 'No or bad token; WWW-Authenticate names the metadata URL' },
          },
        },
      },
    },
    components: {
      securitySchemes: {
        oauth: {
          type: 'oauth2',
          description:
            'OAuth 2.1 authorization code with PKCE via Supabase Auth; dynamic client registration is open.',
          flows: {
            authorizationCode: {
              authorizationUrl: 'https://ywojpnfyxxltvihqmcni.supabase.co/auth/v1/oauth/authorize',
              tokenUrl: 'https://ywojpnfyxxltvihqmcni.supabase.co/auth/v1/oauth/token',
              scopes: { openid: 'Sign in', email: 'Email address', profile: 'Name' },
            },
          },
        },
      },
    },
  });
}
