import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  handleTelegram,
  MAX_MEMBERS_PER_CHAT,
  type ApplyExpenseInput,
  type Deps,
  type MemberRow,
  type Store,
  type TgUpdate,
} from './handler.ts';

/** An in-memory ledger standing in for the database. */
function fakeStore() {
  const chats = new Map<number, { groupId: string; currency: string; source: string | null }>();
  const events: { name: string; props: Record<string, string | number> }[] = [];
  let failEvents = false;
  const links = new Map<string, string>();
  const tokens = new Map<string, string>();
  const members: (MemberRow & { groupId: string })[] = [];
  const expenses: (ApplyExpenseInput & { deleted?: boolean })[] = [];
  const store: Store = {
    chat: vi.fn(async (id) => chats.get(id) ?? null),
    createChat: vi.fn(async (id, _t, currency, source) => {
      chats.set(id, { groupId: `g${id}`, currency, source });
      return `g${id}`;
    }),
    recordEvent: async (name, props) => {
      if (failEvents) throw Object.assign(new Error('db'), { code: '23514' });
      events.push({ name, props });
    },
    members: vi.fn(async (g) => members.filter((m) => m.groupId === g)),
    linkedMember: vi.fn(async (c, u) => links.get(`${c}:${u}`) ?? null),
    addGhost: async (c, g, u, name) => {
      const id = `m${members.length + 1}`;
      members.push({ id, name, groupId: g, isGhost: true, rail: null, handle: null });
      links.set(`${c}:${u}`, id);
      return id;
    },
    expensesSince: async () => 0,
    chatsCreatedSince: async () => chats.size,
    joinToken: vi.fn(async (g) => {
      tokens.set(g, tokens.get(g) ?? `tok-${g}`);
      return tokens.get(g)!;
    }),
    applyExpense: async (e) => {
      expenses.push(e);
    },
    balances: async () => {
      const per = new Map<string, bigint>();
      for (const e of expenses.filter((x) => !x.deleted)) {
        per.set(e.payerId, (per.get(e.payerId) ?? 0n) + e.amount);
        for (const [id, s] of e.shares) per.set(id, (per.get(id) ?? 0n) - s);
      }
      const cur = expenses[0]?.currency ?? 'USD';
      return { net: new Map([[cur, per]]), edges: [] };
    },
    lastExpense: async (_g, m) => {
      const e = [...expenses].reverse().find((x) => x.authorMemberId === m && !x.deleted);
      return e
        ? { id: e.expenseId, description: e.description, amount: e.amount, currency: e.currency }
        : null;
    },
    deleteExpense: async (_g, id) => {
      const e = expenses.find((x) => x.expenseId === id);
      if (e) e.deleted = true;
    },
    setPayHandle: async (m, rail, handle) => {
      const row = members.find((x) => x.id === m);
      if (row) Object.assign(row, { rail, handle });
    },
  };
  return {
    store,
    members,
    expenses,
    events,
    chats,
    failEvents: () => {
      failEvents = true;
    },
  };
}

let sent: { chat_id: number; text: string }[];
let n: number;

function deps(store: Store, env: Record<string, string> = {}): Deps {
  return {
    env: (k) => ({ TELEGRAM_WEBHOOK_SECRET: 's3cret', TELEGRAM_BOT_TOKEN: 'tok', ...env })[k],
    store,
    fetch: vi.fn(async (_url: string, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body)));
      return new Response('{}');
    }) as unknown as typeof fetch,
    now: () => new Date('2027-03-09T10:00:00Z'),
    newId: () => `exp-${(n += 1)}`,
  };
}

const post = (update: TgUpdate, secret: string | null = 's3cret') =>
  new Request('https://x/telegram-bot', {
    method: 'POST',
    headers: secret === null ? {} : { 'X-Telegram-Bot-Api-Secret-Token': secret },
    body: JSON.stringify(update),
  });

const say = (text: string, user = 1, name = 'Madan', updateId = 1): TgUpdate => ({
  update_id: updateId,
  message: {
    text,
    from: { id: user, first_name: name },
    chat: { id: -100, type: 'supergroup', title: 'Goa trip' },
  },
});

beforeEach(() => {
  sent = [];
  n = 0;
});

describe('telegram-bot webhook', () => {
  it('rejects a wrong or missing secret token and does nothing', async () => {
    const { store, members } = fakeStore();
    for (const secret of ['nope', null]) {
      const res = await handleTelegram(post(say('I paid 300 for airbnb'), secret), deps(store));
      expect(res.status).toBe(401);
    }
    expect(sent).toEqual([]);
    expect(members).toEqual([]);
  });

  it('fails closed when no secret is configured', async () => {
    const { store } = fakeStore();
    const d = deps(store, { TELEGRAM_WEBHOOK_SECRET: '' });
    expect((await handleTelegram(post(say('/help'), ''), d)).status).toBe(401);
  });

  it('answers /start with onboarding and writes nothing', async () => {
    const { store, members } = fakeStore();
    const res = await handleTelegram(post(say('/start')), deps(store));
    expect(res.status).toBe(200);
    expect(sent[0]?.text).toContain('Add me to a group');
    expect(members).toEqual([]);
  });

  it('stays silent and stores nothing for ordinary chatter', async () => {
    const { store, members } = fakeStore();
    await handleTelegram(post(say('lunch at 1? bring 2 friends')), deps(store));
    await handleTelegram(post(say('hello everyone')), deps(store));
    expect(sent).toEqual([]);
    expect(members).toEqual([]);
  });

  it('does no store lookups for ordinary group chat', async () => {
    const { store } = fakeStore();
    await handleTelegram(post(say('see you at 5')), deps(store));
    expect(store.chat).not.toHaveBeenCalled();
    expect(store.members).not.toHaveBeenCalled();
    expect(store.linkedMember).not.toHaveBeenCalled();
    expect(sent).toEqual([]);
  });

  it('turns "I paid $300 for Airbnb" into an expense split among the chat, and replies', async () => {
    const { store, members, expenses } = fakeStore();
    const d = deps(store);
    await handleTelegram(post(say('hi all', 2, 'Sam')), d); // chatter: no ghost yet
    await handleTelegram(post(say('/join', 1, 'Madan', 6)), d);
    await handleTelegram(post(say('/join', 2, 'Sam', 6)), d);
    await handleTelegram(post(say('I paid $300 for Airbnb', 1, 'Madan', 7)), d);

    expect(members.map((m) => m.name)).toEqual(['Madan', 'Sam']);
    expect(expenses).toHaveLength(1);
    expect(expenses[0]).toMatchObject({
      groupId: 'g-100',
      amount: 30000n,
      currency: 'USD',
      description: 'Airbnb',
      payerId: 'm1',
      clientMutationId: expect.stringMatching(
        /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      ),
    });
    expect(sent.at(-1)?.text).toContain('Recorded: Airbnb, 300 USD');
    expect([...expenses[0]!.shares.values()]).toEqual([15000n, 15000n]);

    // Someone who writes an expense is added too, and shares the next one.
    await handleTelegram(post(say('taxi 90 usd', 3, 'Priya', 8)), d);
    expect(members.map((m) => m.name)).toEqual(['Madan', 'Sam', 'Priya']);
    expect([...expenses[1]!.shares.values()]).toEqual([3000n, 3000n, 3000n]);
  });

  it('shows who owes whom on /balances, and /undo removes your last expense', async () => {
    const { store } = fakeStore();
    const d = deps(store);
    await handleTelegram(post(say('/join', 1, 'Madan', 0)), d);
    await handleTelegram(post(say('/join', 2, 'Sam', 0)), d);
    await handleTelegram(post(say('I paid 90 usd for taxi', 1, 'Madan', 1)), d);
    await handleTelegram(post(say('I paid 30 usd for snacks', 2, 'Sam', 2)), d);
    await handleTelegram(post(say('/balances', 2, 'Sam', 3)), d);
    expect(sent.at(-1)?.text).toContain('Madan is owed 30 USD\nSam owes 30 USD');

    await handleTelegram(post(say('/undo', 2, 'Sam', 4)), d);
    expect(sent.at(-1)?.text).toContain('Removed: Snacks');
    await handleTelegram(post(say('/balances', 2, 'Sam', 5)), d);
    expect(sent.at(-1)?.text).toContain('Madan is owed 45 USD\nSam owes 45 USD');
  });

  it('/settle lists payments and shows a pay handle once the payee shared one', async () => {
    const { store } = fakeStore();
    const d = deps(store);
    await handleTelegram(post(say('/join', 1, 'Madan', 0)), d);
    await handleTelegram(post(say('/join', 2, 'Sam', 0)), d);
    await handleTelegram(post(say('I paid 90 usd for taxi', 1, 'Madan', 1)), d);
    await handleTelegram(post(say('/settle', 2, 'Sam', 3)), d);
    expect(sent.at(-1)?.text).toContain('Madan can type /payme');

    await handleTelegram(post(say('/payme cashapp \$madan', 1, 'Madan', 4)), d);
    expect(sent.at(-1)?.text).toContain('Saved');
    await handleTelegram(post(say('/settle', 2, 'Sam', 6)), d);
    expect(sent.at(-1)?.text).toMatch(
      /Sam pays Madan [\d.]+ USD\n {2}Cash App: \$madan https:\/\/cash\.app\/%24madan\/45/,
    );
    expect(sent.at(-1)?.text).toContain('I never move money');
  });

  it('refuses account numbers in /payme', async () => {
    const { store, members } = fakeStore();
    const d = deps(store);
    await handleTelegram(post(say('I paid 10 usd for chai', 1)), d);
    await handleTelegram(post(say('/payme bank 123456789012', 1, 'Madan', 2)), d);
    expect(sent.at(-1)?.text).toContain('Use: /payme');
    expect(members[0]?.handle).toBeNull();
  });

  it('asks about a name it does not know and records nothing', async () => {
    const { store, expenses } = fakeStore();
    await handleTelegram(post(say('dinner 900 split with Zed')), deps(store));
    expect(sent.at(-1)?.text).toContain("don't know Zed");
    expect(expenses).toEqual([]);
  });

  it('ignores commands aimed at another bot and bot senders', async () => {
    const { store } = fakeStore();
    const d = deps(store, { TELEGRAM_BOT_USERNAME: 'WavesBot' });
    await handleTelegram(post(say('/balances@OtherBot')), d);
    await handleTelegram(post(say('/undo@OtherBot')), deps(store)); // username not configured
    const bot = say('I paid 300 for airbnb');
    bot.message!.from!.is_bot = true;
    await handleTelegram(post(bot), d);
    expect(sent).toEqual([]);
  });

  it('caps how many people one chat can add', async () => {
    const { store, members } = fakeStore();
    const d = deps(store);
    await handleTelegram(post(say('I paid 10 usd for chai', 1, 'U1', 1)), d);
    for (let i = 2; i <= MAX_MEMBERS_PER_CHAT; i += 1) {
      members.push({
        id: `x${i}`,
        name: `U${i}`,
        groupId: 'g-100',
        isGhost: true,
        rail: null,
        handle: null,
      });
    }
    await handleTelegram(post(say('I paid 10 usd for tea', 999, 'Late', 2)), d);
    expect(sent.at(-1)?.text).toContain("can't add more");
    expect(members.some((m) => m.name === 'Late')).toBe(false);
  });

  it('creates new chats below the global daily cap', async () => {
    const { store } = fakeStore();
    await handleTelegram(post(say('/join')), deps(store, { TELEGRAM_MAX_NEW_CHATS_PER_DAY: '2' }));
    expect(store.createChat).toHaveBeenCalledTimes(1);
    expect(sent.at(-1)?.text).toContain('Added Madan');
  });

  it('replies with the busy message at the global daily cap', async () => {
    const { store } = fakeStore();
    // One existing chat means the next one reaches a cap of one.
    await handleTelegram(
      post(say('/join', 1, 'Madan', 1)),
      deps(store, { TELEGRAM_MAX_NEW_CHATS_PER_DAY: '2' }),
    );
    const secondChat = say('/join', 2, 'Sam', 2);
    secondChat.message!.chat.id = -200;
    await handleTelegram(post(secondChat), deps(store, { TELEGRAM_MAX_NEW_CHATS_PER_DAY: '1' }));
    expect(store.createChat).toHaveBeenCalledTimes(1);
    expect(sent.at(-1)?.text).toBe('Waves is busy, please try again tomorrow');
  });

  it('honors the new chat cap environment override', async () => {
    const { store } = fakeStore();
    await handleTelegram(post(say('/join')), deps(store, { TELEGRAM_MAX_NEW_CHATS_PER_DAY: '0' }));
    expect(store.createChat).toHaveBeenCalledTimes(1);
    expect(sent.at(-1)?.text).toContain('Added Madan');
  });

  it('ends the recorded reply and /balances with a bot deep link, never a token', async () => {
    const { store } = fakeStore();
    const d = deps(store, { TELEGRAM_BOT_USERNAME: 'WavesBot' });
    await handleTelegram(post(say('I paid 300 for Airbnb')), d);
    const link = 'Open this in Waves: https://t.me/WavesBot?start=claim_-100';
    expect(sent.at(-1)?.text).toContain(link);
    await handleTelegram(post(say('/balances', 2)), d);
    expect(sent.at(-1)?.text).toContain(link);
    expect(sent.at(-1)?.text).not.toContain('/join#');
    expect(store.joinToken).not.toHaveBeenCalled();
  });

  it('adds no claim line when the bot username is not configured', async () => {
    const { store } = fakeStore();
    await handleTelegram(post(say('/balances')), deps(store));
    expect(sent.at(-1)?.text).toBe('Everyone is settled up.');
  });

  describe('private /start claim_<chat>', () => {
    const env = { CLAIM_TOKEN_SECRET: 'k', TELEGRAM_BOT_USERNAME: 'WavesBot' };
    const dm = (text: string, user: number): TgUpdate => ({
      update_id: 9,
      message: { text, from: { id: user, first_name: 'X' }, chat: { id: user, type: 'private' } },
    });

    it('gives the sender their own ghost link, and only theirs', async () => {
      const { store } = fakeStore();
      await handleTelegram(post(say('/join', 1, 'Madan', 1)), deps(store, env));
      await handleTelegram(post(say('/join', 2, 'Sam', 2)), deps(store, env));
      await handleTelegram(post(dm('/start claim_-100', 2)), deps(store, env));
      const text = sent.at(-1)!.text;
      expect(text).toContain('as Sam');
      const [, claim] = /#(\S+)~(\S+)/.exec(text)!.slice(1);
      const memberId = claim!.split('.')[0];
      expect(memberId).toBe('m2');
      expect(claim!.split('.')[1]).toBe('-100');
    });

    it('refuses someone who is not in that chat, and when no secret is set', async () => {
      const { store } = fakeStore();
      await handleTelegram(post(say('/join', 1)), deps(store, env));
      await handleTelegram(post(dm('/start claim_-100', 77)), deps(store, env));
      expect(sent.at(-1)?.text).toContain('could not find you');
      await handleTelegram(post(dm('/start claim_-100', 1)), deps(store, {}));
      expect(sent.at(-1)?.text).toContain('could not find you');
    });

    it('refuses once the member has an account', async () => {
      const { store, members } = fakeStore();
      await handleTelegram(post(say('/join', 1)), deps(store, env));
      members[0]!.isGhost = false;
      await handleTelegram(post(dm('/start claim_-100', 1)), deps(store, env));
      expect(sent.at(-1)?.text).toContain('could not find you');
    });
  });

  describe('first-party events', () => {
    const env = { CLAIM_TOKEN_SECRET: 'k', TELEGRAM_BOT_USERNAME: 'WavesBot' };
    const startgroup = (payload: string): TgUpdate => say(`/start ${payload}`, 1, 'Madan', 5);
    const names = (events: { name: string }[]) => events.map((e) => e.name);

    it('stores the startgroup payload as the chat source and records bot_chat_created', async () => {
      const { store, events, chats } = fakeStore();
      await handleTelegram(post(startgroup('reddit_dec-26')), deps(store));
      expect(chats.get(-100)?.source).toBe('reddit_dec-26');
      expect(events).toEqual([{ name: 'bot_chat_created', props: { source: 'reddit_dec-26' } }]);
      // A later /start with another payload does not overwrite or recount.
      await handleTelegram(post(startgroup('other')), deps(store));
      expect(chats.get(-100)?.source).toBe('reddit_dec-26');
      expect(events).toHaveLength(1);
    });

    it.each(['has space', 'x'.repeat(65), 'a/b', 'caf\u00e9'])(
      'drops an unsafe payload (%s): no chat, no event, plain reply',
      async (payload) => {
        const { store, events, chats } = fakeStore();
        await handleTelegram(post(startgroup(payload)), deps(store));
        expect(chats.size).toBe(0);
        expect(events).toEqual([]);
        expect(sent).toHaveLength(1);
      },
    );

    it('accepts a 64 character payload and a bare /start creates nothing', async () => {
      const { store, chats } = fakeStore();
      await handleTelegram(post(say('/start')), deps(store));
      expect(chats.size).toBe(0);
      await handleTelegram(post(startgroup('A'.repeat(64))), deps(store));
      expect(chats.get(-100)?.source).toBe('A'.repeat(64));
    });

    it('says busy at the daily cap and records nothing', async () => {
      const { store, events, chats } = fakeStore();
      await handleTelegram(
        post(startgroup('hn')),
        deps(store, { TELEGRAM_MAX_NEW_CHATS_PER_DAY: '1' }),
      );
      chats.clear();
      chats.set(-7, { groupId: 'g7', currency: 'USD', source: null });
      events.length = 0;
      await handleTelegram(
        post(startgroup('hn')),
        deps(store, { TELEGRAM_MAX_NEW_CHATS_PER_DAY: '1' }),
      );
      expect(sent.at(-1)?.text).toBe('Waves is busy, please try again tomorrow');
      expect(events).toEqual([]);
    });

    it('records chat_created without a source, then member_joined and expense_recorded with it', async () => {
      const { store, events } = fakeStore();
      await handleTelegram(post(startgroup('hn')), deps(store));
      await handleTelegram(post(say('/join', 1, 'Madan', 6)), deps(store));
      await handleTelegram(post(say('/join', 2, 'Sam', 7)), deps(store));
      await handleTelegram(post(say('/join', 2, 'Sam', 8)), deps(store));
      await handleTelegram(post(say('I paid 300 for Airbnb', 1, 'Madan', 9)), deps(store));
      expect(events).toEqual([
        { name: 'bot_chat_created', props: { source: 'hn' } },
        { name: 'bot_member_joined', props: { source: 'hn', via: 'join' } },
        { name: 'bot_member_joined', props: { source: 'hn', via: 'join' } },
        { name: 'bot_expense_recorded', props: { source: 'hn', members: 2 } },
      ]);
    });

    it('a chat made by a first message has no source key', async () => {
      const { store, events } = fakeStore();
      await handleTelegram(post(say('/join')), deps(store));
      expect(events[0]).toEqual({ name: 'bot_chat_created', props: {} });
    });

    it('a replayed update records no second expense event', async () => {
      const { store, events } = fakeStore();
      const real = store.applyExpense;
      store.applyExpense = async (e) => {
        await real(e);
        return false;
      };
      await handleTelegram(post(say('I paid 300 for Airbnb')), deps(store));
      expect(names(events)).not.toContain('bot_expense_recorded');
    });

    it('records bot_claim_opened only when a link is actually issued', async () => {
      const { store, events } = fakeStore();
      const dm = (user: number): TgUpdate => ({
        update_id: 9,
        message: {
          text: '/start claim_-100',
          from: { id: user, first_name: 'X' },
          chat: { id: user, type: 'private' },
        },
      });
      await handleTelegram(post(startgroup('hn')), deps(store, env));
      await handleTelegram(post(say('/join')), deps(store, env));
      await handleTelegram(post(dm(77)), deps(store, env));
      expect(names(events)).not.toContain('bot_claim_opened');
      await handleTelegram(post(dm(1)), deps(store, env));
      expect(events.at(-1)).toEqual({ name: 'bot_claim_opened', props: { source: 'hn' } });
    });

    it('an event failure never breaks the reply or the write', async () => {
      const { store, expenses, failEvents } = fakeStore();
      failEvents();
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      await handleTelegram(post(say('/join')), deps(store, env));
      expect(sent.at(-1)?.text).toContain('Added Madan');
      await handleTelegram(post(say('I paid 300 for Airbnb', 1, 'Madan', 2)), deps(store, env));
      expect(sent.at(-1)?.text).toContain('Recorded: Airbnb');
      expect(expenses).toHaveLength(1);
      expect(spy).toHaveBeenCalledWith('telegram-bot event failed', '23514');
      spy.mockRestore();
    });
  });

  it('/help links the privacy policy and the handler source', async () => {
    const { store } = fakeStore();
    await handleTelegram(post(say('/help')), deps(store));
    expect(sent.at(-1)?.text).toContain('https://wavs.co.in/en/privacy');
    expect(sent.at(-1)?.text).toContain('/supabase/functions/telegram-bot/handler.ts');
  });
});
