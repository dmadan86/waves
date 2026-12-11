/**
 * Watch and widget usage for the admin console: the waves_admin_source_*
 * functions read captures of one source (parsed->>'source') and the matching
 * signal event (feature_used watch_paired / widget_tap) back out, test accounts
 * left out unless asked, service role only.
 *
 * The tables are shared with other suites, so totals are compared as a delta
 * around this suite's own rows, and breakdowns use a version unique to this run.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { connect, expectDenied } from './helpers';

let client: Client;
const version = `9.${Math.floor(Math.random() * 1e6)}.0`;
const real = randomUUID();
const other = randomUUID();
const test = randomUUID();
const anonInstall = randomUUID();
const captureIds: string[] = [];

type Summary = Record<
  | 'signal_people'
  | 'signal_people_all'
  | 'signal_events'
  | 'senders'
  | 'senders_all'
  | 'entries'
  | 'voice_entries'
  | 'made_expense',
  number
>;

async function summary(source: string, includeTest = false): Promise<Summary> {
  const { rows } = await client.query(
    `SELECT * FROM public.waves_admin_source_summary($1, 7, $2)`,
    [source, includeTest],
  );
  return Object.fromEntries(Object.entries(rows[0]).map(([k, v]) => [k, Number(v)])) as Summary;
}

const diff = (a: Summary, b: Summary) =>
  Object.fromEntries(Object.keys(a).map((k) => [k, b[k as keyof Summary] - a[k as keyof Summary]]));

const before: Record<string, Summary> = {};
const beforeWithTest: Record<string, Summary> = {};

async function capture(
  owner: string,
  parsed: object | null,
  extra: { status?: string; deleted?: boolean; personal?: boolean; daysAgo?: number } = {},
) {
  const id = randomUUID();
  captureIds.push(id);
  await client.query(
    `INSERT INTO public.captures (id, owner_user_id, expense_date, currency, amount, parsed, status,
                                  assigned_expense_id, created_at, deleted_at)
     VALUES ($1, $2, current_date, 'INR', 100, $3, $4, $5,
             now() - make_interval(days => $6), CASE WHEN $7 THEN now() END)`,
    [
      id,
      owner,
      parsed === null ? null : JSON.stringify(parsed),
      extra.status ?? 'open',
      extra.status === 'assigned' ? randomUUID() : null,
      extra.daysAgo ?? 0,
      extra.deleted ?? false,
    ],
  );
  if (extra.personal) {
    await client.query(
      `INSERT INTO public.personal_records (id, owner_user_id, record_kind) VALUES ($1, $2, 'txn')`,
      [id, owner],
    );
  }
}

const event = (
  profile: string | null,
  props: object,
  platform = 'ios',
  install: string = randomUUID(),
) =>
  client.query(
    `INSERT INTO public.app_events (install_id, profile_id, name, platform, app_version, props)
     VALUES ($1, $2, 'feature_used', $3, $4, $5)`,
    [install, profile, platform, version, JSON.stringify(props)],
  );

beforeAll(async () => {
  client = await connect();
  for (const source of ['watch', 'widget']) {
    before[source] = await summary(source);
    beforeWithTest[source] = await summary(source, true);
  }
  for (const id of [real, other, test]) {
    await client.query(
      `INSERT INTO public.profiles (id, display_name) VALUES ($1, 'watch usage')`,
      [id],
    );
  }
  await client.query(`INSERT INTO public.test_accounts (user_id) VALUES ($1)`, [test]);

  // Watch: the real person paired on two days (two events), sent three entries,
  // two by voice; one was assigned to an expense, one filed to personal.
  await event(real, { what: 'watch_paired' }, 'ios');
  await event(real, { what: 'watch_paired' }, 'ios');
  await capture(real, { source: 'watch', voiceTranscript: 'tea 20' }, { status: 'assigned' });
  await capture(
    real,
    { source: 'watch', voiceTranscript: 'lunch 200' },
    { deleted: true, personal: true },
  );
  await capture(real, { source: 'watch' });
  // Dismissed: deleted with no personal record. Not an entry.
  await capture(real, { source: 'watch' }, { deleted: true });
  // Older than the window: only in the all-time counts.
  await capture(other, { source: 'watch' }, { daysAgo: 30 });
  // A test account: out unless asked.
  await event(test, { what: 'watch_paired' }, 'android');
  await capture(test, { source: 'watch', voiceTranscript: 'x 1' });
  // Other sources do not count.
  await capture(real, { source: 'widget' });
  await capture(real, null);

  // Widget: two Speak taps signed in, one signed-out scan tap, one widget entry above.
  await event(real, { what: 'widget_tap', kind: 'speak' }, 'android');
  await event(real, { what: 'widget_tap', kind: 'speak' }, 'android');
  await event(null, { what: 'widget_tap', kind: 'scan' }, 'android', anonInstall);
  // The owner's newest app event decides an entry's platform and version.
  await client.query(
    `INSERT INTO public.app_events (install_id, profile_id, name, platform, app_version, occurred_at)
     VALUES ($1, $2, 'screen_viewed', 'android', $3, now() + interval '1 minute')`,
    [randomUUID(), real, version],
  );
});

afterAll(async () => {
  await client?.query(`DELETE FROM public.personal_records WHERE id = ANY($1)`, [captureIds]);
  await client?.query(`DELETE FROM public.captures WHERE id = ANY($1)`, [captureIds]);
  await client?.query(
    `DELETE FROM public.app_events WHERE profile_id = ANY($1) OR install_id = $2`,
    [[real, other, test], anonInstall],
  );
  await client?.query(`DELETE FROM public.test_accounts WHERE user_id = $1`, [test]);
  await client?.query(`DELETE FROM public.profiles WHERE id = ANY($1)`, [[real, other, test]]);
  await client?.end();
});

describe('waves_admin_source_summary', () => {
  it('counts watch people, entries, voice and those made into an expense', async () => {
    expect(diff(before.watch!, await summary('watch'))).toEqual({
      signal_people: 1,
      signal_people_all: 2,
      signal_events: 2,
      senders: 1,
      senders_all: 2,
      entries: 3,
      voice_entries: 2,
      made_expense: 2,
    });
  });

  it('takes test accounts in only when asked', async () => {
    const d = diff(beforeWithTest.watch!, await summary('watch', true));
    expect({ people: d.signal_people, entries: d.entries, voice: d.voice_entries }).toEqual({
      people: 2,
      entries: 4,
      voice: 3,
    });
  });

  it('counts widget taps by person, signed-out by install', async () => {
    const d = diff(before.widget!, await summary('widget'));
    expect(d).toMatchObject({ signal_people: 2, signal_events: 3, senders: 1, entries: 1 });
  });

  it('is zeros for an unknown source', async () => {
    const s = await summary('sms');
    expect(Object.values(s).every((v) => v === 0)).toBe(true);
  });
});

describe('waves_admin_source_daily', () => {
  it('has one row per day, today last, zeros filled in, days clamped', async () => {
    const { rows } = await client.query(
      `SELECT * FROM public.waves_admin_source_daily('watch', 7)`,
    );
    expect(rows).toHaveLength(7);
    expect(Number(rows[6].entries)).toBeGreaterThanOrEqual(3);
    expect(Number(rows[6].voice_entries)).toBeGreaterThanOrEqual(2);
    expect(Number(rows[6].signal_people)).toBeGreaterThanOrEqual(1);
    const { rows: one } = await client.query(
      `SELECT * FROM public.waves_admin_source_daily('watch', 0)`,
    );
    expect(one).toHaveLength(1);
    const { rows: many } = await client.query(
      `SELECT * FROM public.waves_admin_source_daily('widget', 9999)`,
    );
    expect(many).toHaveLength(365);
    const { rows: none } = await client.query(
      `SELECT * FROM public.waves_admin_source_daily('sms', 7)`,
    );
    expect(none).toEqual([]);
  });
});

describe('waves_admin_source_breakdown', () => {
  const by = async (source: string, dim: string, value: string) =>
    (
      await client.query(
        `SELECT * FROM public.waves_admin_source_breakdown($1, $2, 7, false, 50)`,
        [source, dim],
      )
    ).rows.find((r) => r.value === value);

  it("splits watch people by platform, entries by the owner's latest platform", async () => {
    const ios = await by('watch', 'platform', 'ios');
    expect(Number(ios.signal_people)).toBeGreaterThanOrEqual(1);
    const android = await by('watch', 'platform', 'android');
    expect(Number(android.entries)).toBeGreaterThanOrEqual(3);
  });

  it('splits by app version, events and entries together', async () => {
    const v = await by('watch', 'version', version);
    expect({
      people: Number(v.signal_people),
      events: Number(v.signal_events),
      senders: Number(v.senders),
      entries: Number(v.entries),
    }).toEqual({ people: 1, events: 2, senders: 1, entries: 3 });
    const w = await by('widget', 'version', version);
    expect({ people: Number(w.signal_people), entries: Number(w.entries) }).toEqual({
      people: 2,
      entries: 1,
    });
  });

  it('splits widget taps by kind and refuses an unknown dimension or source', async () => {
    const { rows } = await client.query(
      `SELECT * FROM public.waves_admin_source_breakdown('widget', 'kind', 7, false, 50)`,
    );
    expect(rows.map((r) => r.value)).toEqual(expect.arrayContaining(['speak', 'scan']));
    for (const sql of [
      `SELECT * FROM public.waves_admin_source_breakdown('widget', 'install_id', 7)`,
      `SELECT * FROM public.waves_admin_source_breakdown('sms', 'platform', 7)`,
    ]) {
      expect((await client.query(sql)).rows).toEqual([]);
    }
  });
});

describe('access', () => {
  it('is for the service role only', async () => {
    const calls = [
      `SELECT * FROM public.waves_admin_source_summary('watch', 7)`,
      `SELECT * FROM public.waves_admin_source_daily('watch', 7)`,
      `SELECT * FROM public.waves_admin_source_breakdown('watch', 'platform', 7)`,
    ];
    for (const role of ['anon', 'authenticated']) {
      for (const sql of calls) {
        await client.query('BEGIN');
        try {
          await client.query(`SET LOCAL ROLE ${role}`);
          await expectDenied(client.query(sql));
        } finally {
          await client.query('ROLLBACK');
        }
      }
    }
  });
});
