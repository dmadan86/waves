/**
 * The pure half of `telegram-bot`: chat text -> a planned expense, and the
 * short replies. No network, no database, no Deno.
 *
 * The sentence is read by `parseVoiceIntent` from `@waves/core` -- the same
 * text parser the voice agent's phone side uses -- so "I paid 300 for airbnb",
 * "dinner 1200 split with Sam and Priya" and "Sam paid 50 pounds for taxi" mean
 * here exactly what they mean there. All money arithmetic is `computeShares`.
 */

import {
  computeShares,
  minorToDecimal,
  parseVoiceIntent,
  type VoiceIntent,
} from '../_shared/core.js';

/** Largest single expense the bot accepts, in minor units (10 million major at 2 decimals). */
export const MAX_AMOUNT_MINOR = 1_000_000_000n;

export interface ChatMember {
  readonly id: string;
  readonly name: string;
}

export type Plan =
  | { readonly kind: 'ignore' }
  | { readonly kind: 'ask'; readonly text: string }
  | {
      readonly kind: 'expense';
      readonly amountMinor: bigint;
      /** `null` means "the group's own currency". */
      readonly currency: string | null;
      readonly description: string;
      readonly payerId: string;
      readonly participantIds: readonly string[];
    };

/** Words that say "money" in a chat, so "see you at 5" or "I have 3 dogs" stay chat. */
const MONEY_CUE =
  /[$€£₹]|\b(?:paid|pay|spent|bought|owe[sd]?|split|rs|inr|usd|eur|gbp|aed|aud|cad|rupees?|dollars?|bucks|pounds?|euros?|dirhams?)\b/i;

export function looksLikeMoney(text: string): boolean {
  return MONEY_CUE.test(text);
}

/**
 * Turn one chat line into an expense, a question for the sender, or nothing.
 * Anything that is not clearly an expense is `ignore`: the bot must stay quiet
 * through ordinary conversation.
 */
export function planExpense(
  text: string,
  members: readonly ChatMember[],
  senderId: string,
  now: Date = new Date(),
): Plan {
  const line = text.trim();
  if (line.length === 0 || line.length > 300 || line.endsWith('?')) return { kind: 'ignore' };
  if (!looksLikeMoney(line)) return { kind: 'ignore' };

  const intent = parseVoiceIntent(line, {
    members: members.map((m) => ({ id: m.id, name: m.name })),
    now,
  });
  if (intent.amountMinor === null || intent.notes.includes('looks_like_transfer')) {
    return { kind: 'ignore' };
  }
  // Two prices in one line ("what is 2+2", "tea 10 and cake 20"): one at a time.
  if (intent.notes.includes('multiple_amounts') || (intent.items?.length ?? 0) > 1) {
    return { kind: 'ask', text: 'I saw more than one amount. Send one expense per message.' };
  }
  if (intent.amountMinor <= 0n || intent.amountMinor > MAX_AMOUNT_MINOR) {
    return { kind: 'ask', text: 'That amount is outside what I can record here.' };
  }
  if (intent.splitMode !== 'equal') {
    return {
      kind: 'ask',
      text: 'In chat I only split equally. Say who shares it, or use the Waves app for other splits.',
    };
  }

  const names = new Map(members.map((m) => [m.id, m.name]));
  const payerId = resolvePayer(intent, senderId);
  const unknown: string[] = [];
  if (payerId === null) unknown.push(intent.payer.name);

  let participantIds: string[];
  if (intent.everyone || !intent.participants) {
    participantIds = members.map((m) => m.id);
  } else {
    participantIds = [];
    for (const p of intent.participants) {
      const id = p.kind === 'me' ? senderId : p.status === 'resolved' ? p.memberId : undefined;
      if (id && names.has(id)) participantIds.push(id);
      else unknown.push(p.name);
    }
  }
  if (unknown.length > 0) {
    const people = members.map((m) => m.name).join(', ');
    return {
      kind: 'ask',
      text: `I don't know ${unknown.map((u) => u.charAt(0).toUpperCase() + u.slice(1)).join(' or ')} yet. People I know here: ${people}. Say it again with one of those names. Anyone new needs to type /join first.`,
    };
  }

  // The payer is always in their own expense's split (otherwise they would have lent all of it).
  const party = new Set(participantIds);
  if (payerId) party.add(payerId);
  // "$10 each": the number is one share, so the bill is that times the people sharing it.
  const perPerson = intent.eachMinor !== undefined && intent.amountMinor === intent.eachMinor;
  const total = perPerson ? intent.amountMinor * BigInt(party.size) : intent.amountMinor;
  if (total > MAX_AMOUNT_MINOR) {
    return { kind: 'ask', text: 'That amount is outside what I can record here.' };
  }
  return {
    kind: 'expense',
    amountMinor: total,
    currency: intent.currency ?? null,
    description: describe(intent),
    payerId: payerId as string,
    participantIds: [...party],
  };
}

function resolvePayer(intent: VoiceIntent, senderId: string): string | null {
  const { payer } = intent;
  if (payer.kind === 'me') return senderId;
  return payer.status === 'resolved' && payer.memberId ? payer.memberId : null;
}

function describe(intent: VoiceIntent): string {
  const raw = (intent.description ?? '').replace(/\s+/g, ' ').trim();
  const text = raw.length > 0 ? raw : 'Expense';
  return (text.charAt(0).toUpperCase() + text.slice(1)).slice(0, 80);
}

/** Equal split via core; the same function the server's write path recomputes with. */
export function equalShares(
  amount: bigint,
  currency: string,
  participantIds: readonly string[],
  seed: string,
): Map<string, bigint> {
  return new Map(
    computeShares({
      amount,
      currency,
      params: { kind: 'equal' },
      participants: participantIds,
      seed,
    }),
  );
}

/** "300.00 USD". Plain decimal so a copied number is never a locale surprise. */
export function money(minor: bigint, currency: string): string {
  return `${minorToDecimal(minor, currency)} ${currency}`;
}

/** A Telegram display name as a member name: trimmed, single line, no control characters. */
export function memberNameFrom(user: {
  first_name?: string;
  last_name?: string;
  username?: string;
}): string {
  const full = [user.first_name, user.last_name].filter(Boolean).join(' ');
  // eslint-disable-next-line no-control-regex
  const clean = (full || user.username || 'Friend').replace(/[\u0000-\u001f\u007f]/g, ' ');
  return clean.replace(/\s+/g, ' ').trim().slice(0, 40) || 'Friend';
}

// `PUBLIC_SITE_URL` moves the public domain without a code change; unset keeps the default.
const SITE_URL = (
  (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env.get(
    'PUBLIC_SITE_URL',
  ) || 'https://wavs.co.in'
).replace(/\/+$/, '');
const PRIVACY_URL = `${SITE_URL}/en/privacy`;
// The repo is public (checked with `gh repo view`), so this link works for anyone.
const SOURCE_URL =
  'https://github.com/dmadan86/waves/blob/main/supabase/functions/telegram-bot/handler.ts';

export const HELP_TEXT = [
  'I split group expenses. Just write them in the chat:',
  '',
  '  I paid 300 for Airbnb',
  '  dinner 1200 split with Sam and Priya',
  '  Sam paid 50 pounds for taxi',
  '',
  'Commands:',
  '/join - add yourself, so you are included in splits',
  '/balances - who owes whom',
  '/settle - how to pay everyone back, with pay links',
  '/undo - remove the last expense you added',
  '/payme <app> <id> - let me show your pay link (example: /payme upi name@bank)',
  '',
  'I never move money and I never need bank details.',
  'Ordinary chat is read in memory and dropped; only expense lines and commands are kept.',
  '',
  `Privacy policy: ${PRIVACY_URL}`,
  `Source code, so you can check: ${SOURCE_URL}`,
].join('\n');

export const START_TEXT = [
  'Hi! Add me to a group chat and I will keep track of who paid what.',
  '',
  'In the group, write things like "I paid 300 for Airbnb". Everyone who has typed /join (or written an expense) shares it equally, unless you say "split with Sam and Priya".',
  '',
  'Type /help for the short list of commands.',
].join('\n');

/**
 * A stable UUID for one Telegram update: `waves_apply_expense` replays a repeated
 * client_mutation_id as a no-op, so a retried webhook cannot record twice.
 */
export async function mutationId(chatId: number, updateId: number): Promise<string> {
  const text = new TextEncoder().encode(`telegram:${chatId}:${updateId}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', text));
  digest[6] = (digest[6]! & 0x0f) | 0x50; // UUID v5 layout
  digest[8] = (digest[8]! & 0x3f) | 0x80;
  const hex = [...digest.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/** A `startgroup` payload worth keeping as a chat's source: letters, digits, `_` and `-`, up to 64. */
export function sanitizeSource(raw: string | undefined | null): string | null {
  return raw && /^[A-Za-z0-9_-]{1,64}$/.test(raw) ? raw : null;
}
