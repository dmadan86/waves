export const dynamic = 'force-static';

/** Glama connector ownership claim for in.co.wavs/waves. */
export function GET() {
  return Response.json({
    $schema: 'https://glama.ai/mcp/schemas/connector.json',
    claim: 'glama_claim_E3jXzeY_bDMgQqPgMeV2v3L-BVoX-5_t',
  });
}
