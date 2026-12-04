/**
 * Domain-verification challenge for the ChatGPT / Codex plugin directory.
 *
 * The OpenAI plugins portal shows a token and asks for it, as plain text and
 * nothing else, at `/.well-known/openai-apps-challenge` on the MCP host. The
 * token comes from the portal, so it is set as the env var
 * `OPENAI_APPS_CHALLENGE` rather than written here; with the var unset there is
 * nothing to prove and the path is a plain 404.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(): Response {
  const token = process.env.OPENAI_APPS_CHALLENGE?.trim();
  if (!token) return new Response('Not found', { status: 404 });
  return new Response(token, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
