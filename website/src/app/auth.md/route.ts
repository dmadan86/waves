import { mcpEndpoint, mcpMetadataUrl } from '@/lib/mcp-tools';
import { absoluteUrl, site } from '@/lib/site';

export const dynamic = 'force-static';

const issuer = 'https://ywojpnfyxxltvihqmcni.supabase.co/auth/v1';

/**
 * `/auth.md`: how an AI agent gets access to Waves, in one self-contained page.
 * The authorization server is Supabase Auth, whose metadata we cannot extend
 * with an `agent_auth` block, so the registration steps live here.
 */
export function GET() {
  const body = `# Waves auth.md

How an AI agent or assistant connects to Waves on behalf of a person.

## Agent audience

AI assistants and agents (Claude, ChatGPT, custom MCP clients) acting for one Waves user. Every call runs as that user: an agent can never see or change more than the person could in the app.

## What you get access to

- MCP server: ${mcpEndpoint(site.appUrl)} (Streamable HTTP, JSON-RPC 2.0)
- Description: ${absoluteUrl('/mcp-openapi.json')}
- Docs: ${absoluteUrl('/en/mcp')}

## Discovery

1. Call the MCP endpoint without a token. It answers 401 with \`WWW-Authenticate\` naming the protected-resource metadata.
2. Protected-resource metadata (RFC 9728): ${mcpMetadataUrl(site.appUrl)}
3. Authorization server metadata (RFC 8414): ${issuer}/.well-known/oauth-authorization-server (issuer \`${issuer}\`)

## Registration endpoint

No API keys, no email to us.

- register_uri: \`${issuer}/oauth/clients/register\` (\`POST\`)
- Body: \`client_name\` and \`redirect_uris\`. Public clients use \`token_endpoint_auth_method: none\`.

## Supported methods

- \`oauth2_dynamic_client_registration\` (RFC 7591), then \`authorization_code\` with PKCE (RFC 7636).

## Getting a token

- Authorization code with PKCE (S256): ${issuer}/oauth/authorize, then ${issuer}/oauth/token.
- Scopes: \`openid\`, \`email\`, \`profile\` (add \`offline_access\` for a refresh token).
- The person signs in to Waves and approves the connection on a consent page. For a business, they choose which one business the connection may use.

## Credential use

Send the access token as \`Authorization: Bearer <token>\` on every request to ${mcpEndpoint(site.appUrl)}. Tokens expire; refresh with the refresh token. The person can revoke the connection at any time from Waves settings, which stops all access at once.

## Contact

${site.supportEmail}
`;
  return new Response(body, { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
}
