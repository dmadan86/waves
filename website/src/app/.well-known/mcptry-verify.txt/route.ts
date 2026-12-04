export const dynamic = 'force-static';

/** mcptry listing claim for the MCP Registry server in.co.wavs/waves. */
export function GET() {
  return new Response('mcptry-verify=mrj_UYz28Is2DzK8RXQt36bjLtcKGYxX\n', {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
