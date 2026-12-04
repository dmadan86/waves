/**
 * Proof of domain ownership for the official MCP Registry (HTTP auth).
 * The registry fetches this with no redirects and wants the bare record as text/plain; the matching private
 * key stays with the owner. The proxy skips paths containing a dot, so `/.well-known/` is never locale-redirected.
 */
const PROOF = 'v=MCPv1; k=ed25519; p=jhlAZ1zkSwLFz3AEbAqQpZcaz+qzHIcHnEBVW6Afxec=\n';

export function GET() {
  return new Response(PROOF, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=300',
    },
  });
}
