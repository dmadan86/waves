/**
 * A short-lived, stateless token that lets ONE verified Telegram user take over ONE ghost
 * member. The bot mints it in a private chat (where Telegram tells us the real user id);
 * `invite-accept` verifies it. Format: `<memberId>.<chatId>.<expiresMs>.<hmac-hex>`.
 *
 * Single use without a table: taking the ghost makes it a non-ghost, so a second use finds
 * nothing to take. The secret (CLAIM_TOKEN_SECRET) is shared by both functions.
 */

export const CLAIM_TTL_MS = 30 * 60 * 1000;

async function hmacHex(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function signClaim(
  secret: string,
  claim: { memberId: string; chatId: number },
  nowMs: number,
): Promise<string> {
  const body = `${claim.memberId}.${claim.chatId}.${nowMs + CLAIM_TTL_MS}`;
  return `${body}.${await hmacHex(secret, body)}`;
}

/** The claim the token carries, or null when it is forged, malformed or expired. */
export async function verifyClaim(
  secret: string | undefined,
  token: string,
  nowMs: number,
): Promise<{ memberId: string; chatId: number } | null> {
  const parts = token.split('.');
  if (!secret || parts.length !== 4) return null;
  const [memberId, chat, expires, sig] = parts as [string, string, string, string];
  const body = `${memberId}.${chat}.${expires}`;
  const want = await hmacHex(secret, body);
  let diff = want.length ^ sig.length;
  for (let i = 0; i < want.length; i += 1) diff |= want.charCodeAt(i) ^ (sig.charCodeAt(i) || 0);
  const chatId = Number(chat);
  if (diff !== 0 || !Number.isInteger(chatId) || !(Number(expires) > nowMs)) return null;
  return { memberId, chatId };
}
