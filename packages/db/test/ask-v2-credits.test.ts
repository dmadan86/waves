/**
 * Ask Waves v2 (20270326090000): who pays for a model question, the refund, the
 * cost record and its merge with the phone's chat log, and the admin cost views.
 * Every test runs in a transaction that is rolled back.
 */
import { randomUUID } from 'node:crypto';

import type { Client } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { connect, expectDenied } from './helpers';

let client: Client;
let me: string;
beforeAll(async () => {
  client = await connect();
});
afterAll(async () => {
  await client?.end();
});
beforeEach(async () => {
  await client.query('BEGIN');
  await client.query(`UPDATE ad_reward_settings SET credits_per_ad=6, ask_cost=1, wallet_cap=30`);
  me = randomUUID();
  await client.query(
    `INSERT INTO profiles(id,display_name,default_currency) VALUES($1,'Asker','INR')`,
    [me],
  );
});
afterEach(async () => {
  await client.query('ROLLBACK');
});

async function rpc<T = Record<string, unknown>>(name: string, args: unknown[] = []): Promise<T> {
  return (
    await client.query(
      `SELECT public.${name}(${args.map((_, i) => `$${i + 1}`).join(',')}) AS value`,
      args,
    )
  ).rows[0].value as T;
}
const charge = (event: string, limit = 60) =>
  rpc<Record<string, unknown>>('waves_spending_ask_charge', [me, event, limit]);
const refund = (event: string) =>
  rpc<Record<string, unknown>>('waves_spending_ask_refund', [me, event]);
const deliver = (event: string, response: unknown = { answer: 'A.' }) =>
  rpc<Record<string, unknown>>('waves_spending_ask_deliver', [
    me,
    event,
    response === null ? null : JSON.stringify(response),
  ]);
const balance = () => rpc<number>('waves_credit_balance', [me]);
async function fund(amount: number) {
  await client.query(`INSERT INTO credit_ledger(profile_id,delta,reason) VALUES($1,$2,'ad_gate')`, [
    me,
    amount,
  ]);
}
async function paid() {
  await client.query(
    `INSERT INTO subscriptions(profile_id,tier,period,status,current_period_end,store,store_txn_id)
     VALUES($1,'pro','monthly','active',now()+interval '20 days','play',$2)`,
    [me, randomUUID()],
  );
}
async function savepoint<T>(run: () => Promise<T>): Promise<string> {
  await client.query('SAVEPOINT sp');
  try {
    const msg = await expectDenied(run());
    return msg;
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT sp');
  }
}

describe('waves_spending_ask_charge', () => {
  it('charges a free person one credit, once per event id', async () => {
    await fund(5);
    const event = randomUUID();
    expect(await charge(event)).toMatchObject({
      ok: true,
      source: 'credits',
      credits_left: 4,
      cost: 1,
    });
    expect(await balance()).toBe(4);
    // A retry of the same question is not charged again.
    expect(await charge(event)).toMatchObject({ ok: true, source: 'credits', duplicate: true });
    expect(await balance()).toBe(4);
  });

  it('refuses with NO_CREDITS, the balance, the cost and the per-ad amount', async () => {
    expect(await charge(randomUUID())).toEqual({
      ok: false,
      reason: 'NO_CREDITS',
      credits: 0,
      cost: 1,
      per_ad: 6,
    });
  });

  it('uses the Pro allowance first, then credits once it is spent', async () => {
    await paid();
    await fund(3);
    expect(await charge(randomUUID(), 2)).toMatchObject({
      ok: true,
      source: 'plan',
      used: 1,
      limit: 2,
    });
    expect(await charge(randomUUID(), 2)).toMatchObject({ ok: true, source: 'plan', used: 2 });
    expect(await charge(randomUUID(), 2)).toMatchObject({
      ok: true,
      source: 'credits',
      credits_left: 2,
    });
    expect(await balance()).toBe(2);
  });

  it('an undelivered event gets one more model call at most, then EVENT_USED', async () => {
    await fund(5);
    const event = randomUUID();
    await charge(event);
    // The first call died or is still running: one free retry.
    expect(await charge(event)).toMatchObject({ ok: true, duplicate: true });
    expect(await charge(event)).toEqual({ ok: false, reason: 'EVENT_USED' });
    expect(await balance()).toBe(4);
  });

  it('first call dies, the replay fails: refunded once, then the id is spent', async () => {
    await fund(5);
    const event = randomUUID();
    await charge(event); // the first call: never delivered, never refunded
    expect(await balance()).toBe(4);
    expect(await charge(event)).toMatchObject({ ok: true, duplicate: true }); // the replay
    expect(await refund(event)).toMatchObject({ ok: true, credits_left: 5 }); // it failed too
    expect(await refund(event)).toMatchObject({ ok: true, duplicate: true }); // no second refund
    expect(await charge(event)).toEqual({ ok: false, reason: 'EVENT_USED' });
    expect(await balance()).toBe(5);
    const rows = await client.query(
      `SELECT reason, delta FROM credit_ledger WHERE profile_id=$1 AND ref LIKE $2 ORDER BY ref`,
      [me, `%${event}%`],
    );
    expect(rows.rows).toEqual([
      { reason: 'spend_ask', delta: -1 },
      { reason: 'refund', delta: 1 },
    ]);
  });

  it('a delivered event replays the stored answer, free, any number of times', async () => {
    await fund(5);
    const event = randomUUID();
    await charge(event);
    expect(await deliver(event, { answer: 'You spent INR 12.00.', facts: [] })).toEqual({
      ok: true,
    });
    for (let i = 0; i < 4; i += 1) {
      expect(await charge(event)).toEqual({
        ok: true,
        source: 'credits',
        duplicate: true,
        delivered: true,
        response: { answer: 'You spent INR 12.00.', facts: [] },
      });
    }
    expect(await balance()).toBe(4);
  });

  it('a delivered answer too big to keep is EVENT_USED on replay, not a free model call', async () => {
    await fund(5);
    const event = randomUUID();
    await charge(event);
    expect(await deliver(event, { answer: 'x'.repeat(40_000) })).toEqual({ ok: true });
    const row = await client.query(
      `SELECT response, delivered_at FROM ask_charges WHERE event_id=$1`,
      [event],
    );
    expect(row.rows[0].response).toBeNull();
    expect(row.rows[0].delivered_at).not.toBeNull();
    expect(await charge(event)).toEqual({ ok: false, reason: 'EVENT_USED' });
  });

  it('never refunds a delivered charge, so a duplicate cannot give back a paid answer', async () => {
    await fund(5);
    const event = randomUUID();
    await charge(event);
    await deliver(event);
    // The handler's old bug: a replay of a delivered event, then a refund.
    expect(await refund(event)).toEqual({ ok: false, reason: 'DELIVERED' });
    expect(await balance()).toBe(4);

    await paid();
    const planned = randomUUID();
    await charge(planned, 5);
    await deliver(planned);
    expect(await refund(planned)).toEqual({ ok: false, reason: 'DELIVERED' });
    const used = await client.query(
      `SELECT count FROM ai_usage WHERE profile_id=$1 AND feature='spending_ask'`,
      [me],
    );
    expect(used.rows[0].count).toBe(1);
  });

  it('a refunded charge cannot be delivered', async () => {
    await fund(5);
    const event = randomUUID();
    await charge(event);
    await refund(event);
    expect(await deliver(event)).toEqual({ ok: false, reason: 'UNKNOWN' });
    expect(await deliver(randomUUID())).toEqual({ ok: false, reason: 'UNKNOWN' });
  });

  it("refuses another person's event id", async () => {
    await fund(5);
    const event = randomUUID();
    await charge(event);
    const other = randomUUID();
    await client.query(
      `INSERT INTO profiles(id,display_name,default_currency) VALUES($1,'Other','INR')`,
      [other],
    );
    const msg = await savepoint(() => rpc('waves_spending_ask_charge', [other, event, 60]));
    expect(msg).toMatch(/event id already used/);
  });

  it('refunds credits once, and a refunded event can be charged again', async () => {
    await fund(2);
    const event = randomUUID();
    await charge(event);
    expect(await balance()).toBe(1);
    expect(await refund(event)).toMatchObject({ ok: true, source: 'credits', credits_left: 2 });
    expect(await refund(event)).toMatchObject({ ok: true, duplicate: true });
    expect(await balance()).toBe(2);
    expect(await charge(event)).toMatchObject({ ok: true, source: 'credits', credits_left: 1 });
    const refs = await client.query(
      `SELECT reason, ref FROM credit_ledger WHERE profile_id=$1 AND ref IS NOT NULL ORDER BY created_at, ref`,
      [me],
    );
    expect(refs.rows.map((r) => r.ref).sort()).toEqual(
      [`ask:${event}:1`, `ask:${event}:2`, `ask_refund:${event}:1`].sort(),
    );
  });

  it('refunds the plan allowance to the month it was taken from', async () => {
    await paid();
    const event = randomUUID();
    await charge(event, 5);
    await refund(event);
    const used = await client.query(
      `SELECT count FROM ai_usage WHERE profile_id=$1 AND feature='spending_ask'`,
      [me],
    );
    expect(used.rows[0].count).toBe(0);
  });

  it('an unknown event refunds nothing', async () => {
    expect(await refund(randomUUID())).toEqual({ ok: false, reason: 'UNKNOWN' });
  });
});

describe('credits for ask', () => {
  it('waves_my_credits returns costs.ask and waves_spend_credits accepts ask', async () => {
    await fund(3);
    await client.query(`SELECT set_config('request.jwt.claims',$1,true)`, [
      JSON.stringify({ sub: me, role: 'authenticated' }),
    ]);
    await client.query('SET LOCAL ROLE authenticated');
    try {
      const status = await rpc<{ costs: Record<string, number> }>('waves_my_credits');
      expect(status.costs.ask).toBe(1);
      expect(await rpc('waves_spend_credits', ['ask', randomUUID()])).toMatchObject({
        ok: true,
        spent: 1,
      });
    } finally {
      await client.query('RESET ROLE');
    }
  });

  it('the gate no longer requires a plan; the flag is still the kill switch', async () => {
    await client.query(
      `UPDATE feature_flags SET enabled=true, rollout_percent=100 WHERE key='spending_ask'`,
    );
    expect(await rpc('waves_spending_ask_enabled', [me])).toBe(true);
    await client.query(`UPDATE feature_flags SET enabled=false WHERE key='spending_ask'`);
    expect(await rpc('waves_spending_ask_enabled', [me])).toBe(false);
  });
});

describe('cost record and the chat log', () => {
  const RECORD = (event: string, ok = true, cost = 0.0012) =>
    rpc('waves_spending_ask_record', [me, event, 'model/a', 900, 60, cost, 1500, 'credits', ok]);
  const write = async (chat: string, turn: number, event: string | null) => {
    await client.query(`SELECT set_config('request.jwt.claims',$1,true)`, [
      JSON.stringify({ sub: me, role: 'authenticated' }),
    ]);
    await client.query('SET LOCAL ROLE authenticated');
    try {
      await client.query(
        `SELECT public.waves_ask_log_write($1,$2,'where did [amount] go',NULL,NULL,'ai','answer','You spent [amount]','free','en','1.0.0',$3)`,
        [chat, turn, event],
      );
    } finally {
      await client.query('RESET ROLE');
    }
  };
  const rowsFor = async (event: string) =>
    (
      await client.query(
        `SELECT chat_id, turn, question, event_id, model, input_tokens, output_tokens, cost_minor::text, cost_currency, latency_ms, charge_source, ai_calls
           FROM ask_log WHERE event_id=$1`,
        [event],
      )
    ).rows;

  it('server first: the cost row becomes the phone’s turn, one row in all', async () => {
    const event = randomUUID();
    const chat = randomUUID();
    await RECORD(event);
    const before = await rowsFor(event);
    expect(before).toHaveLength(1);
    expect(before[0]).toMatchObject({
      question: null,
      model: 'model/a',
      input_tokens: 900,
      cost_minor: '0.120000',
      cost_currency: 'USD',
      ai_calls: 1,
    });
    await write(chat, 2, event);
    const after = await rowsFor(event);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({
      chat_id: chat,
      turn: 2,
      question: 'where did [amount] go',
      model: 'model/a',
      charge_source: 'credits',
    });
  });

  it('phone first: the cost folds onto the existing turn', async () => {
    const event = randomUUID();
    const chat = randomUUID();
    await write(chat, 0, event);
    await RECORD(event, false, 0);
    await RECORD(event, true, 0.001);
    const rows = await rowsFor(event);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      chat_id: chat,
      turn: 0,
      input_tokens: 1800,
      output_tokens: 120,
      ai_calls: 2,
      cost_minor: '0.100000',
    });
  });

  it('phone wrote the turn without the event id first: the server row folds in', async () => {
    const event = randomUUID();
    const chat = randomUUID();
    await write(chat, 4, null);
    await RECORD(event);
    await write(chat, 4, event);
    const rows = await rowsFor(event);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ chat_id: chat, turn: 4, model: 'model/a', ai_calls: 1 });
    const all = await client.query(`SELECT count(*)::int AS n FROM ask_log WHERE chat_id=$1`, [
      chat,
    ]);
    expect(all.rows[0].n).toBe(1);
  });

  it('writes a usage_events row per call, failures included', async () => {
    const event = randomUUID();
    await RECORD(event, false, 0);
    await RECORD(event, true, 0.0049);
    const ev = await client.query(
      `SELECT cost_minor::int AS cents, currency, metadata FROM usage_events WHERE profile_id=$1 AND kind='spending_ask' ORDER BY created_at`,
      [me],
    );
    expect(ev.rows).toHaveLength(2);
    expect(ev.rows[0].metadata).toMatchObject({ eventId: event, ok: false, model: 'model/a' });
    expect(ev.rows[1]).toMatchObject({ cents: 0, currency: 'USD' });
    expect(Number(ev.rows[1].metadata.costMinorExact)).toBeCloseTo(0.49);
  });

  it('the admin views add up calls, cost and credits, and skip test accounts', async () => {
    await fund(3);
    const event = randomUUID();
    await charge(event);
    await RECORD(event, true, 0.002);
    const day = (await client.query(`SELECT * FROM public.waves_admin_ask_costs(1, false)`))
      .rows[0];
    expect(Number(day.ai_calls)).toBeGreaterThanOrEqual(1);
    expect(Number(day.credits_spent)).toBeGreaterThanOrEqual(1);
    const top = (
      await client.query(`SELECT * FROM public.waves_admin_ask_top_users(1, false, 500)`)
    ).rows.find((r) => r.profile_id === me);
    expect(top).toMatchObject({ display_name: 'Asker', questions: '1', ai_calls: '1' });
    expect(Number(top.credits_spent)).toBe(1);
    await client.query(`INSERT INTO test_accounts(user_id) VALUES($1)`, [me]);
    const hidden = (
      await client.query(`SELECT * FROM public.waves_admin_ask_top_users(1, false, 500)`)
    ).rows.find((r) => r.profile_id === me);
    expect(hidden).toBeUndefined();
    const shown = (
      await client.query(`SELECT * FROM public.waves_admin_ask_top_users(1, true, 500)`)
    ).rows.find((r) => r.profile_id === me);
    expect(shown).toBeDefined();
  });

  it("the admin log returns each row's cost, model and payer, and skips test accounts", async () => {
    const event = randomUUID();
    await RECORD(event, true, 0.002);
    const log = async (includeTest?: boolean) => {
      const sql =
        includeTest === undefined
          ? `SELECT public.waves_admin_ask_log(1, 'ai', NULL, NULL, 500, 0) AS r`
          : `SELECT public.waves_admin_ask_log(1, 'ai', NULL, NULL, 500, 0, $1) AS r`;
      const { rows } = await client.query(sql, includeTest === undefined ? [] : [includeTest]);
      return rows[0].r as { total: number; rows: Record<string, unknown>[] };
    };
    const mine = (page: { rows: Record<string, unknown>[] }) =>
      page.rows.filter((r) => r.model === 'model/a' && r.charge_source === 'credits');
    const row = mine(await log()).find((r) => Number(r.cost_minor) > 0);
    expect(row).toMatchObject({ cost_currency: 'USD', model: 'model/a', charge_source: 'credits' });
    expect(Number(row?.cost_minor)).toBeCloseTo(0.2);

    await client.query(`UPDATE ask_log SET test_account = true WHERE event_id = $1`, [event]);
    const hiddenByDefault = mine(await log()).length;
    const hidden = mine(await log(false)).length;
    const shown = mine(await log(true)).length;
    expect(hiddenByDefault).toBe(hidden);
    expect(shown).toBe(hidden + 1);
  });
});

describe('grants', () => {
  it.each(['anon', 'authenticated'])(
    '%s cannot charge, deliver, refund, record or read the cost views',
    async (role) => {
      const calls = [
        `SELECT public.waves_spending_ask_charge('${randomUUID()}', '${randomUUID()}', 60)`,
        `SELECT public.waves_spending_ask_refund('${randomUUID()}', '${randomUUID()}')`,
        `SELECT public.waves_spending_ask_deliver('${randomUUID()}', '${randomUUID()}', '{}'::jsonb)`,
        `SELECT public.waves_spending_ask_record('${randomUUID()}', '${randomUUID()}', 'm', 1, 1, 0, 1, 'plan', true)`,
        `SELECT * FROM public.waves_admin_ask_costs(7, false)`,
        `SELECT * FROM public.waves_admin_ask_top_users(7, false, 10)`,
        `SELECT public.waves_admin_ask_log(7, NULL, NULL, NULL, 100, 0, true)`,
        `SELECT * FROM public.ask_charges`,
      ];
      for (const sql of calls) {
        await client.query('SAVEPOINT g');
        try {
          await client.query(`SET LOCAL ROLE ${role}`);
          await expectDenied(client.query(sql));
        } finally {
          await client.query('ROLLBACK TO SAVEPOINT g');
        }
      }
    },
  );
});
