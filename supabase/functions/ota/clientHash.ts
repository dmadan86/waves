/** SHA-256 hex of a client id: the adoption log stores this, never the raw id. (A digest, not a signature.) */
export async function clientHash(clientId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(clientId));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
