import { randomUUID } from 'node:crypto';

import type { Client } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { connect } from './helpers';

/** Business dates are the person's calendar day, not the server's (UTC); and a phone number holds a phone number. */

let db: Client;
beforeAll(async () => {
  db = await connect();
});
afterAll(async () => {
  await db.end();
});
beforeEach(async () => {
  await db.query('BEGIN');
});
afterEach(async () => {
  await db.query('ROLLBACK');
});

const one = async <T>(sql: string, args: unknown[] = []) =>
  (await db.query(sql, args)).rows[0] as T;
const as = (who: string) =>
  db.query("SELECT set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub: who, role: 'authenticated' }),
  ]);
/** The refusal of one statement, with the transaction still usable after it. */
async function refusal(sql: string, args: unknown[] = []): Promise<string> {
  await db.query('SAVEPOINT s');
  try {
    await db.query(sql, args);
    return '';
  } catch (error) {
    await db.query('ROLLBACK TO SAVEPOINT s');
    return (error as Error).message.split(':')[0]!;
  }
}

async function company() {
  const [owner, group, boss, staff] = Array.from({ length: 4 }, () => randomUUID()) as [
    string,
    string,
    string,
    string,
  ];
  await db.query(
    "INSERT INTO public.profiles(id,display_name,default_currency) VALUES($1,'Owner','INR')",
    [owner],
  );
  await db.query("INSERT INTO business.groups(id,name,type) VALUES($1,'Ganesh','company')", [
    group,
  ]);
  await db.query(
    `INSERT INTO business.group_members(id,group_id,profile_id,ghost_name,role) VALUES
       ($1,$2,$3,NULL,'admin'),($4,$2,NULL,'Ravi','member')`,
    [boss, group, owner, staff],
  );
  await as(owner);
  return { owner, group, boss, staff };
}

/** The server's day moved by `by`: +1 is India at 04:00, -1 is New York at 22:00. */
const day = async (by: number) =>
  (await one<{ d: string }>('SELECT (current_date + $1::int)::text AS d', [by])).d;

const estimate = (group: string, id: string, more: Record<string, unknown> = {}) =>
  db.query('SELECT business.waves_company_doc_save($1,$2,$3)', [
    group,
    id,
    {
      docType: 'estimate',
      customerName: 'Priya',
      docDate: '2026-12-29',
      items: [{ description: 'Tiles', qtyMilli: '1000', rateMinor: '50000' }],
      ...more,
    },
  ]);

describe("the person's own day", () => {
  it.each([
    ['04:01 in India on 29 December', '2026-12-28T22:31:00Z', '2026-12-29', '2026-12-28'],
    ['22:00 in New York on 29 December', '2026-12-30T03:00:00Z', '2026-12-29', '2026-12-30'],
  ])('%s', async (_, now, local, server) => {
    const at = (d: string | null) =>
      one<{ d: string }>('SELECT business.waves_company_day($1::date,$2::timestamptz)::text AS d', [
        d,
        now,
      ]);
    expect((await at(local)).d).toBe(local);
    expect((await at(null)).d).toBe(server);
    for (const wrong of ['2026-09-26', '2027-01-02', '2025-12-29'])
      expect(
        await refusal('SELECT business.waves_company_day($1::date,$2::timestamptz)', [wrong, now]),
      ).toBe('INVALID_DATE');
  });

  it.each([1, -1])('dates a converted bill, and a repeat keeps it (day %i)', async (by) => {
    const { group } = await company();
    const [doc, bill] = [randomUUID(), randomUUID()];
    const local = await day(by);
    await estimate(group, doc);
    const convert = (d: string | null) =>
      db.query('SELECT business.waves_company_doc_convert($1,$2,p_local_day=>$3::date)', [
        doc,
        bill,
        d,
      ]);
    expect(
      await refusal('SELECT business.waves_company_doc_convert($1,$2,p_local_day=>$3::date)', [
        doc,
        bill,
        await day(by === 1 ? 2 : -93),
      ]),
    ).toBe('INVALID_DATE');
    await convert(local);
    // The same command again, much later or from an app that sends no day.
    await convert(local);
    await convert(await day(9));
    await convert(null);
    expect(
      await db.query(
        'SELECT doc_date::text AS d FROM business.company_documents WHERE converted_from=$1',
        [doc],
      ),
    ).toMatchObject({ rows: [{ d: local }] });
  });

  it('queued offline on day 1 and sent on day 4, each keeps day 1', async () => {
    const { group, boss, staff } = await company();
    const [doc, bill, entry] = [randomUUID(), randomUUID(), randomUUID()];
    const first = await day(-3);
    await estimate(group, doc);
    await db.query(
      `INSERT INTO business.company_entries(id,group_id,member_id,entry_kind,amount,currency,calc_mode,occurred_on,status,created_by,updated_by,request_hash)
       VALUES(gen_random_uuid(),$1,$2,'advance',5000,'INR','typed',current_date-9,'approved',$3,$3,'x')`,
      [group, staff, boss],
    );
    // Twice: the first answer never reached the phone.
    for (let i = 0; i < 2; i++) {
      await db.query('SELECT business.waves_company_doc_convert($1,$2,$3::date)', [
        doc,
        bill,
        first,
      ]);
      await db.query('SELECT business.waves_company_advance_writeoff($1,$2,$3,5000,$4,$5::date)', [
        group,
        entry,
        staff,
        'Left the city',
        first,
      ]);
      await db.query(
        'SELECT business.waves_company_employment_set($1,$2,false,p_local_day=>$3::date)',
        [group, staff, first],
      );
    }
    expect(
      await one(
        `SELECT (SELECT string_agg(doc_date::text,',') FROM business.company_documents WHERE converted_from=$1) AS bill,
                (SELECT string_agg(occurred_on::text,',') FROM business.company_entries WHERE group_id=$2 AND entry_kind='advance_writeoff') AS writeoff,
                (SELECT employment_ended_on::text FROM business.group_members WHERE id=$3) AS ended`,
        [doc, group, staff],
      ),
    ).toEqual({ bill: first, writeoff: first, ended: first });
  });

  it('the limits are 92 days back and one day ahead', async () => {
    for (const [by, code] of [
      [-92, ''],
      [-93, 'INVALID_DATE'],
      [1, ''],
      [2, 'INVALID_DATE'],
    ] as const)
      expect([
        by,
        await refusal('SELECT business.waves_company_day($1::date)', [await day(by)]),
      ]).toEqual([by, code]);
  });

  it('an older app, which sends no day, still converts with the day of the company', async () => {
    const { group } = await company();
    await db.query("UPDATE business.groups SET time_zone='UTC' WHERE id=$1", [group]);
    const [doc, bill] = [randomUUID(), randomUUID()];
    await estimate(group, doc);
    await db.query('SELECT business.waves_company_doc_convert(p_doc_id=>$1,p_bill_id=>$2)', [
      doc,
      bill,
    ]);
    expect(
      await one('SELECT doc_date::text AS d FROM business.company_documents WHERE id=$1', [bill]),
    ).toEqual({ d: await day(0) });
  });

  it.each([1, -1])('dates a written-off advance, and a repeat keeps it (day %i)', async (by) => {
    const { group, boss, staff } = await company();
    await db.query(
      `INSERT INTO business.company_entries(id,group_id,member_id,entry_kind,amount,currency,calc_mode,occurred_on,status,created_by,updated_by,request_hash)
       VALUES(gen_random_uuid(),$1,$2,'advance',5000,'INR','typed',current_date-3,'approved',$3,$3,'x')`,
      [group, staff, boss],
    );
    const entry = randomUUID();
    const sql =
      'SELECT business.waves_company_advance_writeoff($1,$2,$3,$4,$5,p_local_day=>$6::date)';
    const args = [group, entry, staff, '2000', 'Left the city'];
    const local = await day(by);
    await db.query(sql, [...args, local]);
    await db.query(sql, [...args, local]);
    await db.query(sql, [...args, await day(9)]);
    await db.query('SELECT business.waves_company_advance_writeoff($1,$2,$3,$4,$5)', args);
    expect(
      (
        await db.query(
          "SELECT occurred_on::text AS d FROM business.company_entries WHERE group_id=$1 AND entry_kind='advance_writeoff'",
          [group],
        )
      ).rows,
    ).toEqual([{ d: local }]);
    // Another amount under the same id is still a conflict.
    expect(await refusal(sql, [group, entry, staff, '1000', 'Left the city', local])).toBe(
      'IDEMPOTENCY_CONFLICT',
    );
    expect(
      await refusal(sql, [group, randomUUID(), staff, '10', 'Left the city', await day(-93)]),
    ).toBe('INVALID_DATE');
  });

  it.each([1, -1])('ends employment on it, unless an end date is sent (day %i)', async (by) => {
    const { group, staff } = await company();
    const local = await day(by);
    const set = (employed: boolean, ended: string | null, d: string | null) =>
      db.query(
        'SELECT business.waves_company_employment_set($1,$2,$3,p_ended_on=>$4::date,p_local_day=>$5::date)',
        [group, staff, employed, ended, d],
      );
    const ended = async () =>
      (
        await one<{ d: string | null }>(
          'SELECT employment_ended_on::text AS d FROM business.group_members WHERE id=$1',
          [staff],
        )
      ).d;
    await set(false, null, local);
    await set(false, null, await day(9));
    expect(await ended()).toBe(local);
    await set(true, null, local);
    await set(false, '2026-11-30', local);
    expect(await ended()).toBe('2026-11-30');
  });
});

describe('the day somebody was added', () => {
  it.each([
    ['Asia/Kolkata', '2026-12-15T22:31:00Z', '2026-12-16'],
    ['America/New_York', '2026-12-16T03:00:00Z', '2026-12-15'],
    ['Not/AZone', '2026-12-15T22:31:00Z', '2026-12-15'],
  ])('is the day at the company in %s', async (zone, added, expected) => {
    const { group, staff } = await company();
    await db.query('UPDATE business.groups SET time_zone=$2 WHERE id=$1', [group, zone]);
    await db.query('UPDATE business.group_members SET created_at=$2 WHERE id=$1', [staff, added]);
    const type = (
      await one<{ id: string }>(
        "SELECT id FROM business.company_leave_types WHERE group_id=$1 AND kind='casual'",
        [group],
      )
    ).id;
    const leave = (from: string) =>
      refusal(
        "SELECT business.waves_company_leave_set($1,$2,$3,$4::date,$4::date,true,'casual',NULL)",
        [group, randomUUID(), staff, from],
      );
    const before = new Date(Date.parse(expected) - 86_400_000).toISOString().slice(0, 10);
    expect(await leave(before)).toBe('INVALID_DATA');
    // Joining after the 15th earns nothing for that month, so the day decides the balance too.
    expect(
      Number(
        (
          await one<{ n: string }>(
            "SELECT business.waves_company_leave_balance($1,$2,$3,'2026-12-31') AS n",
            [group, staff, type],
          )
        ).n,
      ),
    ).toBe(expected === '2026-12-16' ? 0 : 1);
  });

  it('the owner can set the time zone, which is what the 09:00 reminders follow', async () => {
    const { group, boss } = await company();
    const [vendor, bill] = [randomUUID(), randomUUID()];
    await db.query(
      "INSERT INTO business.company_vendors(id,group_id,name,added_by) VALUES($1,$2,'Mehta',$3)",
      [vendor, group, boss],
    );
    await db.query(
      `INSERT INTO business.company_vendor_entries(id,group_id,vendor_id,kind,amount,occurred_on,status,created_by,request_hash,due_on)
       VALUES($1,$2,$3,'bill',5000,'2026-12-01','approved',$4,'x','2026-12-29')`,
      [bill, group, vendor, boss],
    );
    await db.query('SET LOCAL ROLE authenticated');
    await db.query("UPDATE business.groups SET time_zone='America/New_York' WHERE id=$1", [group]);
    await db.query('RESET ROLE');
    // The job runs without a login.
    await db.query("SELECT set_config('request.jwt.claims','',true)");
    const sent = async (at: string) => {
      await db.query('SELECT business.waves_company_daily_reminders($1)', [at]);
      return (
        await db.query('SELECT kind FROM business.notifications WHERE group_id=$1', [group])
      ).rows.map((row: { kind: string }) => row.kind);
    };
    // 09:05 on the 30th in India is still the evening of the due day in New York: not overdue there.
    expect(await sent('2026-12-30T03:35:00Z')).toEqual([]);
    expect(await sent('2026-12-30T14:05:00Z')).toEqual(['company_vendor_bill_overdue']);
  });
});

describe("the company's day, when no day is sent", () => {
  // One of the two is on another date than UTC at any moment: 14 hours ahead, 11 behind.
  const ZONES = ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'UTC'];
  const there = async (zone: string) =>
    (await one<{ d: string }>('SELECT (now() AT TIME ZONE $1)::date::text AS d', [zone])).d;

  it.each(ZONES)('dates a new leave type, and a change keeps it (%s)', async (zone) => {
    const { group } = await company();
    await db.query('UPDATE business.groups SET time_zone=$2 WHERE id=$1', [group, zone]);
    const id = randomUUID();
    const set = (name: string) =>
      db.query(
        'SELECT business.waves_company_leave_type_set($1,$2,$3,1,false,NULL,NULL,true,false,true)',
        [group, id, name],
      );
    const starts = async () =>
      (
        await one<{ d: string }>(
          'SELECT starts_on::text AS d FROM business.company_leave_types WHERE id=$1',
          [id],
        )
      ).d;
    await set('Festival');
    expect(await starts()).toBe(await there(zone));
    await db.query("UPDATE business.company_leave_types SET starts_on='2026-04-01' WHERE id=$1", [
      id,
    ]);
    await set('Festivals');
    expect(await starts()).toBe('2026-04-01');
  });

  it.each(ZONES)('dates the leave types a new company starts with (%s)', async (zone) => {
    const { owner } = await company();
    await as(owner);
    const group = randomUUID();
    await db.query(
      "INSERT INTO business.groups(id,name,type,time_zone) VALUES($1,'Two','company',$2)",
      [group, zone],
    );
    const { rows } = await db.query(
      'SELECT starts_on::text AS d FROM business.company_leave_types WHERE group_id=$1',
      [group],
    );
    expect(rows).toEqual([{ d: await there(zone) }, { d: await there(zone) }]);
  });

  it.each(ZONES)('dates a converted bill, a write-off and a last day (%s)', async (zone) => {
    const { group, boss, staff } = await company();
    await db.query('UPDATE business.groups SET time_zone=$2 WHERE id=$1', [group, zone]);
    const [doc, bill, entry] = [randomUUID(), randomUUID(), randomUUID()];
    await estimate(group, doc);
    await db.query(
      `INSERT INTO business.company_entries(id,group_id,member_id,entry_kind,amount,currency,calc_mode,occurred_on,status,created_by,updated_by,request_hash)
       VALUES(gen_random_uuid(),$1,$2,'advance',5000,'INR','typed',current_date-9,'approved',$3,$3,'x')`,
      [group, staff, boss],
    );
    await db.query('SELECT business.waves_company_doc_convert($1,$2)', [doc, bill]);
    await db.query("SELECT business.waves_company_advance_writeoff($1,$2,$3,5000,'Left')", [
      group,
      entry,
      staff,
    ]);
    await db.query('SELECT business.waves_company_employment_set($1,$2,false)', [group, staff]);
    expect(
      await one(
        `SELECT (SELECT doc_date::text FROM business.company_documents WHERE id=$1) AS bill,
                (SELECT occurred_on::text FROM business.company_entries WHERE id=$2) AS writeoff,
                (SELECT employment_ended_on::text FROM business.group_members WHERE id=$3) AS ended`,
        [bill, entry, staff],
      ),
    ).toEqual({ bill: await there(zone), writeoff: await there(zone), ended: await there(zone) });
  });
});

// The apps offer days counted from the person's own today, which may be one day either side of the server's.
describe('the first and last day an app offers is accepted, the one after is not', () => {
  it.each([
    ['entry', -92, -1],
    ['event', -400, -1],
    ['event', 730, 1],
    ['holiday', -400, -1],
    ['holiday', 730, 1],
    ['leave', 365, 1],
  ] as const)('%s, %i days', async (what, edge, side) => {
    const { group, staff } = await company();
    const at = async (d: string) =>
      what === 'entry'
        ? refusal('SELECT business.waves_company_entry_bounds(100,$1::date,true)', [d])
        : what === 'event'
          ? refusal(
              "SELECT business.waves_company_event_set(p_group_id=>$1,p_id=>gen_random_uuid(),p_title=>'Visit',p_day=>$2::date,p_time=>NULL,p_project_id=>NULL,p_people=>'{}')",
              [group, d],
            )
          : what === 'holiday'
            ? refusal(
                "SELECT business.waves_company_holiday_set($1,gen_random_uuid(),$2::date,$2::date,'Pongal')",
                [group, d],
              )
            : refusal(
                "SELECT business.waves_company_leave_set($1,gen_random_uuid(),$2,$3::date,$3::date,false,'casual',NULL)",
                [group, staff, d],
              );
    expect(await at(await day(edge))).toBe('');
    expect(await at(await day(edge + side))).toBe('');
    expect(await at(await day(edge + 2 * side))).toMatch(/^INVALID_DAT/);
  });
});

const BAD = [
  '90000000011Kitchen tiling',
  'Kitchen',
  '12',
  '+',
  '1234567890123456',
  '98765 43210 ext',
  '98765+43210',
];

describe('phone numbers', () => {
  it.each([
    ['+91 98765 43210', '+91 98765 43210'],
    ['(080) 2345-6789', '(080) 2345-6789'],
    ['080.2345.6789', '080.2345.6789'],
    ['+1 212 555 0100 ext 12', '+1 212 555 0100 ext 12'],
    ['2125550100x12', '2125550100x12'],
    ['2125550100 #12', '2125550100 #12'],
    ['९८७६५४३२१०', '9876543210'],
    ['٩٨٧٦٥٤٣٢١٠', '9876543210'],
    ['௯௮௭௬௫௪௩௨௧௦', '9876543210'],
    ['\u202a+91\u00a098765\u201143210\u202c', '+91 98765-43210'],
    ['  ', null],
    [null, null],
  ])('accepts %s', async (typed, kept) => {
    expect(await one('SELECT business.waves_company_phone($1) AS p', [typed])).toEqual({ p: kept });
  });

  it('refuses the rest', async () => {
    for (const phone of [...BAD, '+91 98765 43210, 98765 43211'])
      expect([phone, await refusal('SELECT business.waves_company_phone($1)', [phone])]).toEqual([
        phone,
        'INVALID_PHONE',
      ]);
  });

  it('a client, a vendor, a card and a document refuse a bad number and stay editable with an old one', async () => {
    const { group, boss } = await company();
    const [client, vendor, doc] = [randomUUID(), randomUUID(), randomUUID()];
    const old = '90000000011Kitchen tiling';
    const client_ = 'SELECT business.waves_company_client_set($1,$2,$3)';
    const vendor_ = 'SELECT business.waves_company_vendor_set($1,$2,$3)';
    const vendorCard = 'SELECT business.waves_company_vendor_details_set($1,$2,$3)';
    const ownCard = 'SELECT business.waves_company_details_set($1,$2)';
    const doc_ = 'SELECT business.waves_company_doc_save($1,$2,$3)';
    const paper = {
      docType: 'estimate',
      customerName: 'Priya',
      docDate: '2026-12-29',
      items: [{ description: 'Tiles', qtyMilli: '1000', rateMinor: '50000' }],
    };
    const all = async (phone: string, name: string) => [
      await refusal(client_, [group, client, { name, phone }]),
      await refusal(vendor_, [group, vendor, { name, phone }]),
      await refusal(vendorCard, [group, vendor, { address: name, phone }]),
      await refusal(ownCard, [group, { address: name, phone }]),
      await refusal(doc_, [group, doc, { ...paper, customerName: name, customerPhone: phone }]),
    ];
    await db.query(
      "INSERT INTO business.company_vendors(id,group_id,name,added_by) VALUES($1,$2,'Mehta',$3)",
      [vendor, group, boss],
    );
    for (const phone of BAD)
      expect([phone, ...(await all(phone, 'Priya'))]).toEqual([
        phone,
        ...Array.from({ length: 5 }, () => 'INVALID_PHONE'),
      ]);
    expect(await all('+91 98765 43210', 'Priya')).toEqual(['', '', '', '', '']);

    for (const [table, column, key, id] of [
      ['company_clients', 'phone', 'id', client],
      ['company_vendors', 'phone', 'id', vendor],
      ['company_vendor_details', 'phone', 'vendor_id', vendor],
      ['company_details', 'phone', 'group_id', group],
      ['company_documents', 'customer_phone', 'id', doc],
    ])
      await db.query(`UPDATE business.${table} SET ${column}=$2 WHERE ${key}=$1`, [id, old]);
    expect(await all(old, 'Priya Homes')).toEqual(['', '', '', '', '']);
    expect(
      await one('SELECT name, phone FROM business.company_clients WHERE id=$1', [client]),
    ).toEqual({ name: 'Priya Homes', phone: old });
    expect(await all(`${old}s`, 'Priya')).toEqual(Array.from({ length: 5 }, () => 'INVALID_PHONE'));
  });

  it('staff: nothing is dropped from the number, and a repeat still answers', async () => {
    const { group } = await company();
    const add = 'SELECT business.waves_add_ghost_member($1,$2,$3,NULL,$4)';
    for (const phone of [...BAD, '+91 98765 43210 ext 12', '+91 98765 43210 Kitchen', '+91 98765'])
      expect([phone, await refusal(add, [group, 'Asha', randomUUID(), phone])]).toEqual([
        phone,
        'INVALID_PHONE',
      ]);
    expect(await refusal(add, [group, 'Asha', randomUUID(), '98765 43210'])).toBe(
      'PHONE_NEEDS_COUNTRY_CODE',
    );
    const id = randomUUID();
    await db.query(add, [group, 'Asha', id, '+٩١ 98765 43210']);
    expect(await one('SELECT invite_phone FROM business.group_members WHERE id=$1', [id])).toEqual({
      invite_phone: '+919876543210',
    });
    await db.query(add, [group, 'Asha', id, '+91 98765 43210 Kitchen']);
  });
});
