/**
 * Domain-verification challenge for the Muse connector platform.
 *
 * Muse asks for `muse-challenge=<token>`, as plain text and nothing else, at
 * `/.well-known/muse-challenge/<token>` on the MCP host. The token is a public
 * proof (anyone can fetch it), not a secret. Any other token is a plain 404.
 */

const TOKENS = new Set(['5e47f18035a117cf7194ccf4b5a48c10a2a4e45241b247ce79c948992b4e45ea']);

export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return [...TOKENS].map((token) => ({ token }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKENS.has(token)) return new Response('Not found', { status: 404 });
  return new Response(`muse-challenge=${token}`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
