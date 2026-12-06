/**
 * telegram-bot -- Telegram webhook -> Waves ledger.
 *
 * A Telegram group chat is one Waves group; each person who writes in it is one
 * member (a ghost named from their Telegram display name). "I paid 300 for
 * Airbnb" becomes a real expense through `waves_apply_expense`, the same RPC
 * `expense-write` and `/sync` use, with shares computed by `@waves/core`.
 *
 * Everything the handler needs from the outside is in `Deps`, so the whole flow
 * is unit-tested against an in-memory store (handler.test.ts).
 *
 * Privacy: ordinary chatter is read in memory and dropped. Nothing is stored or
 * logged unless the line is an expense or a command addressed to the bot.
 */

import { signClaim } from '../_shared/claimToken.ts';
import {
  buildPaymentUri,
  HandleKind,
  isValidHandle,
  minorToDecimal,
  railById,
  simplifyKeepingGhostsDirect,
  type NetBalances,
  type PairwiseEdge,
} from '../_shared/core.js';
import {
  equalShares,
  HELP_TEXT,
  looksLikeMoney,
  memberNameFrom,
  money,
  mutationId,
  planExpense,
  sanitizeSource,
  START_TEXT,
  type ChatMember,
} from './logic.ts';

/** Most people one chat can add as members: caps a stranger flooding ghosts in. */
export const MAX_MEMBERS_PER_CHAT = 50;
/** Most expenses one chat may add per minute. */
export const MAX_EXPENSES_PER_MINUTE = 20;
/** Maximum new Telegram chats mapped in a rolling 24-hour period. */
export const DEFAULT_MAX_NEW_CHATS_PER_DAY = 200;

export interface TgUser {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  last_name?: string;
  username?: string;
}
export interface TgUpdate {
  update_id: number;
  message?: {
    text?: string;
    from?: TgUser;
    chat: { id: number; type: string; title?: string };
  };
  my_chat_member?: {
    chat: { id: number; type: string };
    new_chat_member?: { status?: string };
  };
}

export type BotEvent =
  'bot_chat_created' | 'bot_member_joined' | 'bot_expense_recorded' | 'bot_claim_opened';

export interface ChatRow {
  groupId: string;
  currency: string;
  /** The sanitized `startgroup` payload the chat was created with. */
  source?: string | null;
}

export interface MemberRow extends ChatMember {
  readonly isGhost: boolean;
  readonly rail: string | null;
  readonly handle: string | null;
}

export interface ApplyExpenseInput {
  groupId: string;
  expenseId: string;
  authorMemberId: string;
  description: string;
  currency: string;
  amount: bigint;
  payerId: string;
  shares: ReadonlyMap<string, bigint>;
  clientMutationId: string;
  expenseDate: string;
}

/** Everything the bot reads and writes. The real one is store.ts; tests use a fake. */
export interface Store {
  chat(chatId: number): Promise<ChatRow | null>;
  createChat(
    chatId: number,
    title: string,
    currency: string,
    source: string | null,
  ): Promise<string>;
  /** First-party analytics row (`app_events`). Callers must never let a failure reach the reply. */
  recordEvent(name: BotEvent, props: Record<string, string | number>): Promise<void>;
  members(groupId: string): Promise<MemberRow[]>;
  linkedMember(chatId: number, tgUserId: number): Promise<string | null>;
  addGhost(chatId: number, groupId: string, tgUserId: number, name: string): Promise<string>;
  expensesSince(groupId: string, sinceIso: string): Promise<number>;
  chatsCreatedSince(sinceIso: string): Promise<number>;
  /** The group's durable join token: reused when it exists, minted once when it does not. */
  joinToken(groupId: string): Promise<string | null>;
  /** False when the RPC reports a replay (Telegram retried the update); anything else is a fresh write. */
  applyExpense(input: ApplyExpenseInput): Promise<boolean | void>;
  balances(groupId: string): Promise<{ net: NetBalances; edges: PairwiseEdge[] }>;
  lastExpense(
    groupId: string,
    memberId: string,
  ): Promise<{ id: string; description: string; amount: bigint; currency: string } | null>;
  deleteExpense(groupId: string, expenseId: string, memberId: string): Promise<void>;
  setPayHandle(memberId: string, rail: string, handle: string): Promise<void>;
}

export interface Deps {
  env: (name: string) => string | undefined;
  store: Store;
  fetch: typeof fetch;
  now: () => Date;
  newId: () => string;
}

function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const OK = () => new Response('ok');

export async function handleTelegram(request: Request, deps: Deps): Promise<Response> {
  if (request.method !== 'POST') return new Response('method not allowed', { status: 405 });
  const secret = deps.env('TELEGRAM_WEBHOOK_SECRET');
  const given = request.headers.get('X-Telegram-Bot-Api-Secret-Token') ?? '';
  // No secret configured means the webhook is not set up: refuse, never fail open.
  if (!secret || !sameSecret(secret, given)) return new Response('unauthorized', { status: 401 });
  const token = deps.env('TELEGRAM_BOT_TOKEN');
  if (!token) return new Response('not configured', { status: 500 });

  let update: TgUpdate;
  try {
    update = (await request.json()) as TgUpdate;
  } catch {
    return OK();
  }

  const reply = async (chatId: number, text: string): Promise<void> => {
    try {
      await deps.fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      });
    } catch {
      // Telegram is down or the bot was removed: nothing to retry, and 200 stops Telegram's own retries.
    }
  };

  try {
    await route(update, deps, reply);
  } catch (error) {
    // Codes only, never message text or names.
    console.error('telegram-bot failed', (error as { code?: string }).code ?? 'UNKNOWN');
    const chatId = update.message?.chat.id;
    if (chatId !== undefined)
      await reply(chatId, 'Something went wrong on my side. Try again in a minute.');
  }
  return OK();
}

type Reply = (chatId: number, text: string) => Promise<void>;

/** Record an event; a failure is logged (code only) and never reaches the reply. */
async function track(
  deps: Deps,
  name: BotEvent,
  source: string | null | undefined,
  extra: Record<string, string | number> = {},
): Promise<void> {
  try {
    await deps.store.recordEvent(name, { ...(source ? { source } : {}), ...extra });
  } catch (error) {
    console.error('telegram-bot event failed', (error as { code?: string }).code ?? 'UNKNOWN');
  }
}

async function route(update: TgUpdate, deps: Deps, reply: Reply): Promise<void> {
  const joined = update.my_chat_member;
  if (
    joined &&
    joined.chat.type !== 'private' &&
    ['member', 'administrator'].includes(joined.new_chat_member?.status ?? '')
  ) {
    await reply(
      joined.chat.id,
      'Hi! I keep track of who paid what. Write "I paid 300 for Airbnb" and I will split it between everyone here. /help shows the rest.',
    );
    return;
  }

  const message = update.message;
  const text = message?.text?.trim();
  const from = message?.from;
  if (!message || !text || !from || from.is_bot) return;
  const chatId = message.chat.id;

  const command = /^\/([a-z_]+)(?:@(\w+))?(?:\s+([\s\S]*))?$/i.exec(text);
  const verb = command?.[1]?.toLowerCase();
  const wanted = deps.env('TELEGRAM_BOT_USERNAME')?.toLowerCase();
  // "/balances@OtherBot" is for another bot in the same chat.
  if (command?.[2] && command[2].toLowerCase() !== wanted) return;

  if (message.chat.type === 'private') {
    const claimChat =
      verb === 'start' ? /^claim_(-?\d{1,20})$/.exec(command?.[3]?.trim() ?? '') : null;
    if (claimChat) return reply(chatId, await claimText(deps, Number(claimChat[1]), from));
    await reply(chatId, verb === 'help' ? HELP_TEXT : START_TEXT);
    return;
  }

  if (verb === 'start' || verb === 'help') {
    // "t.me/<bot>?startgroup=<payload>" makes Telegram send "/start <payload>" here: that is
    // the one moment the source is known, so a valid payload maps the chat now.
    const source = verb === 'start' ? sanitizeSource(command?.[3]?.trim()) : null;
    if (source) {
      const known = await deps.store.chat(chatId);
      const made = known
        ? null
        : await ensureChat(deps, chatId, message.chat.title ?? 'Telegram group', null, source);
      if (made === 'busy') {
        await reply(chatId, 'Waves is busy, please try again tomorrow');
        return;
      }
    }
    await reply(chatId, verb === 'help' ? HELP_TEXT : START_TEXT);
    return;
  }

  if (!command && !looksLikeMoney(text)) return;

  const { store } = deps;
  const known = await store.chat(chatId);
  const senderName = memberNameFrom(from);

  if (!command) {
    // Ordinary chat. Cheap look first, with a stand-in for a sender we have not met: no writes for chatter.
    const existing = known ? await store.members(known.groupId) : [];
    const linked = known ? await store.linkedMember(chatId, from.id) : null;
    const asked = linked ?? '__sender';
    const roster = linked ? existing : [...existing, { id: '__sender', name: senderName }];
    if (planExpense(text, roster, asked, deps.now()).kind === 'ignore') return;
  } else if (!['join', 'balances', 'settle', 'undo', 'payme'].includes(verb ?? '')) {
    return; // someone else's command
  }

  const ctx = await ensureSender(deps, chatId, message.chat.title ?? 'Telegram group', from, known);
  if (ctx === 'busy') {
    await reply(chatId, 'Waves is busy, please try again tomorrow');
    return;
  }
  if (ctx === 'full') {
    await reply(chatId, `This chat already has ${MAX_MEMBERS_PER_CHAT} people. I can't add more.`);
    return;
  }

  if (ctx.newMember) {
    await track(deps, 'bot_member_joined', ctx.source, {
      via: verb === 'join' ? 'join' : 'message',
    });
  }

  if (command) {
    if (verb === 'join')
      return reply(chatId, `Added ${senderName}. I will include you when expenses are split.`);
    if (verb === 'balances') return reply(chatId, await balancesText(deps, ctx.groupId, chatId));
    if (verb === 'settle') return reply(chatId, await settleText(store, ctx.groupId));
    if (verb === 'undo') return reply(chatId, await undo(store, ctx));
    return reply(chatId, await payme(store, ctx.memberId, command[3] ?? ''));
  }

  const members = await store.members(ctx.groupId);
  const plan = planExpense(text, members, ctx.memberId, deps.now());
  if (plan.kind === 'ignore') return;
  if (plan.kind === 'ask') return reply(chatId, plan.text);

  const since = new Date(deps.now().getTime() - 60_000).toISOString();
  if ((await store.expensesSince(ctx.groupId, since)) >= MAX_EXPENSES_PER_MINUTE) {
    return reply(chatId, 'That is a lot of expenses at once. Wait a minute and try again.');
  }

  const currency = plan.currency ?? ctx.currency;
  const expenseId = deps.newId();
  const shares = equalShares(plan.amountMinor, currency, plan.participantIds, expenseId);
  const written = await store.applyExpense({
    groupId: ctx.groupId,
    expenseId,
    authorMemberId: ctx.memberId,
    description: plan.description,
    currency,
    amount: plan.amountMinor,
    payerId: plan.payerId,
    shares,
    clientMutationId: await mutationId(chatId, update.update_id),
    expenseDate: deps.now().toISOString().slice(0, 10),
  });
  if (written !== false)
    await track(deps, 'bot_expense_recorded', ctx.source, { members: shares.size });

  const names = new Map(members.map((m) => [m.id, m.name]));
  const each = shares.size > 0 ? [...shares.values()][0] : 0n;
  const lines = [
    `Recorded: ${plan.description}, ${money(plan.amountMinor, currency)}`,
    `Paid by ${names.get(plan.payerId) ?? 'someone'}, split ${shares.size} ways (${money(each, currency)} each).`,
    '',
    await balancesText(deps, ctx.groupId, chatId).catch(
      () => '(Balances unavailable right now: type /balances.)',
    ),
    ...(shares.size < 2
      ? [
          '',
          'Nobody else has joined yet, so nothing is owed. Ask everyone to type /join, then /undo and send this again.',
        ]
      : []),
    '',
    'Wrong? /undo removes it.',
  ];
  await reply(chatId, lines.join('\n'));
}

interface Ctx {
  groupId: string;
  memberId: string;
  currency: string;
  source: string | null;
  /** The sender was linked just now. */
  newMember: boolean;
}

/** Map the chat to a group, creating it (and counting it) on first use. */
async function ensureChat(
  deps: Deps,
  chatId: number,
  title: string,
  known: ChatRow | null,
  source: string | null,
): Promise<(ChatRow & { source: string | null }) | 'busy'> {
  if (known) return { ...known, source: known.source ?? null };
  const { store } = deps;
  const configured = Number(deps.env('TELEGRAM_MAX_NEW_CHATS_PER_DAY'));
  const cap =
    Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_MAX_NEW_CHATS_PER_DAY;
  const since = new Date(deps.now().getTime() - 24 * 60 * 60 * 1000).toISOString();
  if ((await store.chatsCreatedSince(since)) >= cap) return 'busy';
  const groupId = await store.createChat(chatId, title.slice(0, 100), 'USD', source);
  await track(deps, 'bot_chat_created', source);
  return { groupId, currency: 'USD', source };
}

/** Map the chat to a group and the sender to a member, creating each on first use. */
async function ensureSender(
  deps: Deps,
  chatId: number,
  title: string,
  from: TgUser,
  known: ChatRow | null,
): Promise<Ctx | 'full' | 'busy'> {
  const { store } = deps;
  const chat = await ensureChat(deps, chatId, title, known, null);
  if (chat === 'busy') return 'busy';
  const { groupId, currency, source } = chat;
  let memberId = await store.linkedMember(chatId, from.id);
  const newMember = !memberId;
  if (!memberId) {
    if ((await store.members(groupId)).length >= MAX_MEMBERS_PER_CHAT) return 'full';
    memberId = await store.addGhost(chatId, groupId, from.id, memberNameFrom(from));
  }
  return { groupId, memberId, currency, source, newMember };
}

/**
 * Group side of the claim: only a deep link to the bot, never a token. The private chat it
 * opens is where Telegram tells us who is asking (see `claimText`).
 */
function claimLine(deps: Deps, chatId: number): string[] {
  const bot = deps.env('TELEGRAM_BOT_USERNAME');
  return bot ? ['', `Open this in Waves: https://t.me/${bot}?start=claim_${chatId}`] : [];
}

/**
 * Private /start claim_<chatId>: the sender's real Telegram id picks the ghost, so nobody can
 * ask for somebody else's. Replies with a 30 minute link that only takes that one ghost.
 */
async function claimText(deps: Deps, groupChatId: number, from: TgUser): Promise<string> {
  const { store } = deps;
  const none = 'I could not find you in that group, or you already have a Waves account there.';
  const secret = deps.env('CLAIM_TOKEN_SECRET');
  if (!secret) return none;
  try {
    const known = await store.chat(groupChatId);
    const memberId = known ? await store.linkedMember(groupChatId, from.id) : null;
    const me =
      known && memberId
        ? (await store.members(known.groupId)).find((m) => m.id === memberId)
        : null;
    if (!known || !me?.isGhost) return none;
    const joinToken = await store.joinToken(known.groupId);
    if (!joinToken) return none;
    const claim = await signClaim(
      secret,
      { memberId: me.id, chatId: groupChatId },
      deps.now().getTime(),
    );
    await track(deps, 'bot_claim_opened', known.source);
    const base = deps.env('WAVES_WEB_URL') ?? 'https://app.wavs.co.in';
    return [
      `Open this to keep your history as ${me.name} in Waves. The link works for 30 minutes. Keep it private, whoever opens it first gets the place:`,
      `${base}/join#${joinToken}~${claim}`,
    ].join('\n');
  } catch {
    return 'Something went wrong on my side. Try again in a minute.';
  }
}

async function balancesText(deps: Deps, groupId: string, chatId: number): Promise<string> {
  const { store } = deps;
  const [members, { net }] = await Promise.all([store.members(groupId), store.balances(groupId)]);
  const names = new Map(members.map((m) => [m.id, m.name]));
  const lines: string[] = [];
  for (const [currency, per] of net) {
    for (const [id, balance] of per) {
      if (balance === 0n) continue;
      const who = names.get(id) ?? 'Someone';
      lines.push(
        balance > 0n
          ? `${who} is owed ${money(balance, currency)}`
          : `${who} owes ${money(-balance, currency)}`,
      );
    }
  }
  const summary = lines.length > 0 ? lines : ['Everyone is settled up.'];
  return [...summary, ...claimLine(deps, chatId)].join('\n');
}

async function settleText(store: Store, groupId: string): Promise<string> {
  const [members, { net, edges }] = await Promise.all([
    store.members(groupId),
    store.balances(groupId),
  ]);
  const byId = new Map(members.map((m) => [m.id, m]));
  const ghosts = new Set(members.filter((m) => m.isGhost).map((m) => m.id));
  const transfers = simplifyKeepingGhostsDirect(net, edges, ghosts);
  if (transfers.length === 0) return 'Everyone is settled up.';
  const lines: string[] = [];
  for (const t of transfers) {
    const to = byId.get(t.to);
    lines.push(
      `${byId.get(t.from)?.name ?? 'Someone'} pays ${to?.name ?? 'someone'} ${money(t.amount, t.currency)}`,
    );
    if (to?.rail && to.handle) {
      const link = buildPaymentUri(
        {
          railId: to.rail,
          handle: to.handle,
          payeeName: to.name,
          amount: t.amount,
          currency: t.currency,
        },
        minorToDecimal,
      );
      lines.push(
        `  ${railById(to.rail)?.label ?? to.rail}: ${to.handle}${link?.kind === 'web' ? ` ${link.uri}` : ''}`,
      );
    } else {
      lines.push(`  ${to?.name ?? 'They'} can type /payme to show how to be paid.`);
    }
  }
  lines.push('', 'I never move money. Pay in your own app, then tell each other.');
  return lines.join('\n');
}

async function undo(store: Store, ctx: Ctx): Promise<string> {
  const last = await store.lastExpense(ctx.groupId, ctx.memberId);
  if (!last) return 'You have no expense here to remove.';
  await store.deleteExpense(ctx.groupId, last.id, ctx.memberId);
  return `Removed: ${last.description}, ${money(last.amount, last.currency)}.`;
}

async function payme(store: Store, memberId: string, args: string): Promise<string> {
  const [rail, handle] = args.trim().split(/\s+/);
  const known = rail ? railById(rail.toLowerCase()) : null;
  const usage = 'Use: /payme upi name@bank  (or paypal, venmo, cashapp, wise, zelle ...)';
  if (!rail || !handle) return usage;
  // Account numbers (bank, wire) have no business in a group chat.
  if (!known || known.handle === HandleKind.None || known.handle === HandleKind.Account)
    return usage;
  if (!isValidHandle(known.id, handle)) return `That doesn't look like a valid ${known.label} id.`;
  await store.setPayHandle(memberId, known.id, handle);
  return `Saved. People who owe you will see your ${known.label} id in /settle.`;
}
