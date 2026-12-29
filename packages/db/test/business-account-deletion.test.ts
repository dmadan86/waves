import { randomUUID } from 'node:crypto';

import type { Client } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { connect } from './helpers';

/**
 * Deleting an account ends that person's part in every business: the work stops on that day, the records stay, and
 * nothing about a business (suspended, two-step, a team, cash in hand) may stand in the way. The one exception is
 * the only owner of a business that still has people in it.
 */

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

type Row = Record<string, unknown>;
const one = async <T = Row>(sql: string, args: unknown[] = []) =>
  (await db.query(sql, args)).rows[0] as T;
const as = (who: string | null) =>
  db.query("SELECT set_config('request.jwt.claims',$1,true)", [
    who ? JSON.stringify({ sub: who, role: 'authenticated' }) : '',
  ]);
/** The refusal of one statement ('' when accepted), with the transaction still usable after it. */
async function refusal(sql: string, args: unknown[] = []): Promise<string> {
  await db.query('SAVEPOINT s');
  try {
    await db.query(sql, args);
    return '';
  } catch (error) {
    await db.query('ROLLBACK TO SAVEPOINT s');
    return (error as Error).message;
  }
}

async function person(name: string) {
  const id = randomUUID();
  await as(null);
  await db.query(
    "INSERT INTO public.profiles(id,display_name,default_currency) VALUES($1,$2,'INR')",
    [id, name],
  );
  return id;
}
/** A place in a business: for an account, or for a name the owner typed. */
async function join(group: string, role: string, who: { profile?: string; typed?: string }) {
  const id = randomUUID();
  await as(null);
  await db.query(
    'INSERT INTO business.group_members(id,group_id,profile_id,ghost_name,role) VALUES($1,$2,$3,$4,$5)',
    [id, group, who.profile ?? null, who.typed ?? null, role],
  );
  return id;
}
async function company(zone = 'UTC') {
  const owner = await person('Olive Owner');
  const group = randomUUID();
  await db.query(
    "INSERT INTO business.groups(id,name,type,time_zone) VALUES($1,'Ganesh','company',$2)",
    [group, zone],
  );
  return { owner, group, boss: await join(group, 'admin', { profile: owner }) };
}
async function erase(who: string) {
  await as(who);
  return refusal('SELECT public.waves_delete_my_account(NULL)');
}
const gone = async (who: string) =>
  (await db.query('SELECT 1 FROM public.profiles WHERE id=$1', [who])).rowCount === 0;
const member = (id: string) =>
  one(
    `SELECT profile_id, ghost_name, role::text, left_at IS NOT NULL AS left, removed_at IS NOT NULL AS removed,
            employment_ended_on::text AS ended, manager_id FROM business.group_members WHERE id=$1`,
    [id],
  );
const former = (role: string, ended: string | null) => ({
  profile_id: null,
  ghost_name: 'Former member',
  role,
  left: true,
  removed: ended !== null,
  ended,
  manager_id: null,
});
const day = async (by = 0) =>
  (await one<{ d: string }>('SELECT (current_date+$1::int)::text AS d', [by])).d;
const pendingLeave = async (group: string, id: string) => {
  const leave = randomUUID();
  await db.query(
    `INSERT INTO business.company_leave(id,group_id,member_id,kind,start_day,end_day,status,created_by)
     VALUES($1,$2,$3,'other',current_date+5,current_date+6,'pending',$3)`,
    [leave, group, id],
  );
  return leave;
};
const task = async (group: string, by: string, helpers: string[]) => {
  const id = randomUUID();
  await db.query(
    "INSERT INTO business.company_work_tasks(id,group_id,title,day,helper_ids,member_id,created_by) VALUES($1,$2,'Tiles',current_date,$3,$4,$4)",
    [id, group, helpers, by],
  );
  return id;
};
const invite = async (group: string, manager: string, by: string) => {
  const id = randomUUID();
  await db.query(
    `INSERT INTO business.invites(id,group_id,token_hash,created_by,company_manager_id,expires_at)
     VALUES($1::uuid,$2,$1::uuid::text,$3,$4,now()+interval '7 days')`,
    [id, group, by, manager],
  );
  return id;
};
const wages = (group: string, id: string, from: string, to: string) => [
  'SELECT business.waves_company_wage_pay($1,gen_random_uuid(),$2::date,$3::date,current_date,$4)',
  [
    group,
    from,
    to,
    JSON.stringify([
      {
        memberId: id,
        paymentEntryId: randomUUID(),
        calcMode: 'days_rate',
        days: '3',
        rateMinor: '50000',
        claimIds: [],
        expectedGrossMinor: '150000',
        expectedRecoveryMinor: '0',
        expectedNetMinor: '150000',
      },
    ]),
  ],
];

describe('an employee', () => {
  it('stops being employed that day; the records and the wages owed stay', async () => {
    const { owner, group, boss } = await company();
    const ravi = await person('Ravi Profile');
    const id = await join(group, 'member', { profile: ravi });
    await db.query(
      "UPDATE business.group_members SET employee_id='E-7',daily_rate_minor=50000,created_at=now()-interval '30 days' WHERE id=$1",
      [id],
    );
    const leave = await pendingLeave(group, id);
    const job = await task(group, boss, [id]);
    await as(owner);
    const attend = 'SELECT business.waves_company_attendance_set($1,$2,current_date,$3,NULL)';
    expect(await refusal(attend, [group, id, 'present'])).toBe('');

    expect(await erase(ravi)).toBe('');

    expect(await gone(ravi)).toBe(true);
    expect(await member(id)).toEqual(former('member', await day()));
    expect(await one('SELECT status FROM business.company_leave WHERE id=$1', [leave])).toEqual({
      status: 'rejected',
    });
    expect(
      await one('SELECT helper_ids FROM business.company_work_tasks WHERE id=$1', [job]),
    ).toEqual({ helper_ids: [] });
    expect(
      await one(
        `SELECT (SELECT employee_id FROM business.group_members WHERE id=$1) AS number,
                (SELECT count(*)::int FROM business.company_attendance WHERE member_id=$1) AS days`,
        [id],
      ),
    ).toEqual({ number: 'E-7', days: 1 });

    await as(owner);
    expect(await refusal(attend, [group, id, 'absent'])).toContain('UNKNOWN_MEMBER');
    const [tooLong, lateArgs] = wages(group, id, await day(-3), await day(1));
    expect(await refusal(tooLong as string, lateArgs as unknown[])).toContain('NOT_ALLOWED');
    const [owed, owedArgs] = wages(group, id, await day(-4), await day(-1));
    expect(await refusal(owed as string, owedArgs as unknown[])).toBe('');
  });

  it("counts the last day in the business's time zone", async () => {
    for (const zone of ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
      const { group } = await company(zone);
      const who = await person('Ravi');
      const id = await join(group, 'member', { profile: who });
      expect(await erase(who)).toBe('');
      const { d } = await one<{ d: string }>('SELECT (now() AT TIME ZONE $1)::date::text AS d', [
        zone,
      ]);
      expect(await member(id)).toEqual(former('member', d));
    }
  });

  it('keeps the date of someone whose employment ended before', async () => {
    const { owner, group } = await company();
    const who = await person('Ravi');
    const id = await join(group, 'member', { profile: who });
    await as(owner);
    await db.query(
      "SELECT business.waves_company_employment_set($1,$2,false,current_date-20,'Moved',p_reason=>'resigned')",
      [group, id],
    );
    expect(await erase(who)).toBe('');
    expect(await member(id)).toEqual(former('member', await day(-20)));
    expect(
      await one('SELECT employment_reason AS r FROM business.group_members WHERE id=$1', [id]),
    ).toEqual({ r: 'resigned' });
  });
});

describe('a manager', () => {
  it('releases the team and cancels the open invites', async () => {
    const { owner, group } = await company();
    const who = await person('Meera');
    const id = await join(group, 'manager', { profile: who });
    const [ravi, sita] = [
      await join(group, 'member', { typed: 'Ravi' }),
      await join(group, 'member', { profile: await person('Sita') }),
    ];
    await db.query('UPDATE business.group_members SET manager_id=$1 WHERE id=ANY($2)', [
      id,
      [ravi, sita],
    ]);
    const link = await invite(group, id, who);

    expect(await erase(who)).toBe('');

    expect(await member(id)).toEqual(former('manager', await day()));
    for (const mate of [ravi, sita])
      expect(await member(mate)).toMatchObject({ manager_id: null, left: false });
    expect((await member(ravi)).ghost_name).toBe('Ravi');
    expect(
      await one(
        'SELECT revoked_at IS NOT NULL AS revoked, created_by FROM business.invites WHERE id=$1',
        [link],
      ),
    ).toEqual({ revoked: true, created_by: null });
    // The owner can give the released people to somebody else.
    const next = await join(group, 'manager', { profile: await person('Next') });
    await as(owner);
    expect(
      await refusal('UPDATE business.group_members SET manager_id=$1 WHERE id=$2', [next, ravi]),
    ).toBe('');
  });

  it('may leave holding cash: the balance stays, and the owner can take it back', async () => {
    const { owner, group } = await company();
    const who = await person('Meera');
    const id = await join(group, 'manager', { profile: who });
    await as(owner);
    const post =
      'SELECT business.waves_company_pool_post($1,gen_random_uuid(),$2,$3,$4,NULL,current_date,$5)';
    const balance = async () =>
      (
        await one<{ b: string }>(
          "SELECT business.waves_company_pool_balance($1,$2)->>'balance' AS b",
          [group, id],
        )
      ).b;
    await db.query(post, [group, id, 'allocation', 90000, null]);

    expect(await erase(who)).toBe('');

    expect(await member(id)).toEqual(former('manager', await day()));
    await as(owner);
    expect(await balance()).toBe('90000');
    expect(await refusal(post, [group, id, 'allocation', 1, null])).toContain('INVALID_MANAGER');
    expect(await refusal(post, [group, id, 'pool_return', 90000, 'Handed over'])).toBe('');
    expect(await balance()).toBe('0');
  });
});

it('a vendor is marked as left; the ledger and the typed name stay', async () => {
  const { group, boss } = await company();
  const who = await person('Vikram Profile');
  const id = await join(group, 'vendor', { profile: who });
  const vendor = randomUUID();
  await db.query(
    "INSERT INTO business.company_vendors(id,group_id,name,member_id,added_by) VALUES($1,$2,'Vikram Steel',$3,$4)",
    [vendor, group, id, boss],
  );
  expect(await erase(who)).toBe('');
  expect(await member(id)).toEqual(former('vendor', null));
  expect(
    await one('SELECT name,member_id,deleted_at FROM business.company_vendors WHERE id=$1', [
      vendor,
    ]),
  ).toEqual({ name: 'Vikram Steel', member_id: null, deleted_at: null });
});

describe('an owner', () => {
  it('one of two is marked as left, and the other becomes the only one', async () => {
    const { owner, group } = await company();
    const second = await person('Second');
    const id = await join(group, 'admin', { profile: second });
    await join(group, 'member', { profile: await person('Ravi') });
    expect(await erase(second)).toBe('');
    expect(await member(id)).toEqual(former('admin', null));
    expect(await erase(owner)).toContain(`LAST_OWNER_COMPANY: ${group}`);
  });

  it.each(['', ', also when it is suspended', ', also behind two-step'])(
    'the last one is refused with the business named, and nothing is changed anywhere%s',
    async (state) => {
      const { owner, group, boss } = await company();
      await join(group, 'member', { profile: await person('Ravi') });
      const other = await company();
      const elsewhere = await join(other.group, 'member', { profile: owner });
      if (state.includes('suspended'))
        await db.query('UPDATE business.groups SET suspended_at=now() WHERE id=$1', [group]);
      if (state.includes('two-step'))
        await db.query('UPDATE business.groups SET require_two_step=true WHERE id=$1', [group]);
      expect(await erase(owner)).toContain(`LAST_OWNER_COMPANY: ${group}`);
      expect(await gone(owner)).toBe(false);
      for (const id of [boss, elsewhere])
        expect(await member(id)).toMatchObject({ profile_id: owner, left: false, ended: null });
    },
  );

  it('the last one may go when nobody with an account is left', async () => {
    const { owner, group, boss } = await company();
    await join(group, 'member', { typed: 'Ravi' });
    expect(await erase(owner)).toBe('');
    expect(await member(boss)).toEqual(former('admin', null));
  });
});

describe('no state of a business stands in the way', () => {
  it.each([
    ['suspended', 'suspended_at=now()'],
    ['lapsed', 'slot_lapsed_at=now()'],
    ['two-step', 'require_two_step=true'],
    ['deleted', 'deleted_at=now()'],
  ])('%s', async (_, state) => {
    const { owner, group, boss } = await company();
    const [staff, manager, vendor, coOwner] = [
      await person('Ravi'),
      await person('Meera'),
      await person('Vikram'),
      await person('Second'),
    ];
    const ids = {
      staff: await join(group, 'member', { profile: staff }),
      manager: await join(group, 'manager', { profile: manager }),
      mate: await join(group, 'member', { typed: 'Sita' }),
      vendor: await join(group, 'vendor', { profile: vendor }),
      coOwner: await join(group, 'admin', { profile: coOwner }),
    };
    await db.query('UPDATE business.group_members SET manager_id=$1 WHERE id=ANY($2)', [
      ids.manager,
      [ids.staff, ids.mate],
    ]);
    // Somebody the co-owner removed earlier, still under the manager.
    const removed = await join(group, 'member', { typed: 'Old' });
    await db.query(
      'UPDATE business.group_members SET manager_id=$1,removed_by=$2,left_at=now(),removed_at=now() WHERE id=$3',
      [ids.manager, coOwner, removed],
    );
    await db.query(
      "INSERT INTO business.company_vendors(id,group_id,name,member_id,added_by) VALUES(gen_random_uuid(),$1,'Vikram Steel',$2,$3)",
      [group, ids.vendor, boss],
    );
    const leave = await pendingLeave(group, ids.staff);
    const job = await task(group, boss, [ids.staff]);
    const link = await invite(group, ids.manager, coOwner);
    await as(owner);
    await db.query(
      "SELECT business.waves_company_pool_post($1,gen_random_uuid(),$2,'allocation',90000,NULL,current_date,NULL)",
      [group, ids.manager],
    );
    await as(null);
    await db.query(`UPDATE business.groups SET ${state} WHERE id=$1`, [group]);

    // The co-owner first: their removal record sits on a row whose manager is about to go too.
    for (const who of [coOwner, staff, manager, vendor]) expect(await erase(who)).toBe('');

    const today = await day();
    expect(await member(ids.staff)).toEqual(former('member', today));
    expect(await member(ids.manager)).toEqual(former('manager', today));
    expect(await member(ids.vendor)).toEqual(former('vendor', null));
    expect(await member(ids.coOwner)).toEqual(former('admin', null));
    expect(await member(ids.mate)).toMatchObject({ manager_id: null, left: false });
    expect(
      await one(
        `SELECT (SELECT status FROM business.company_leave WHERE id=$1) AS leave,
                (SELECT cardinality(helper_ids) FROM business.company_work_tasks WHERE id=$2) AS helpers,
                (SELECT revoked_at IS NOT NULL FROM business.invites WHERE id=$3) AS revoked`,
        [leave, job, link],
      ),
    ).toEqual({ leave: 'rejected', helpers: 0, revoked: true });
  });

  it('and the guards are back once the deletion is done', async () => {
    const { owner, group } = await company();
    const who = await person('Ravi');
    await join(group, 'member', { profile: who });
    const mate = await join(group, 'member', { typed: 'Sita' });
    await db.query('UPDATE business.groups SET suspended_at=now() WHERE id=$1', [group]);
    expect(await erase(who)).toBe('');
    await as(owner);
    expect(
      await refusal('UPDATE business.group_members SET left_at=now(),ghost_name=$2 WHERE id=$1', [
        mate,
        'Changed',
      ]),
    ).toBe('COMPANY_BLOCKED');
  });
});

describe('two businesses', () => {
  it('ends the place in each, by its own rules', async () => {
    const [first, second] = [await company('Pacific/Kiritimati'), await company('UTC')];
    const who = await person('Meera');
    const a = await join(first.group, 'manager', { profile: who });
    const b = await join(second.group, 'vendor', { profile: who });
    expect(await erase(who)).toBe('');
    const { d } = await one<{ d: string }>(
      "SELECT (now() AT TIME ZONE 'Pacific/Kiritimati')::date::text AS d",
    );
    expect(await member(a)).toEqual(former('manager', d));
    expect(await member(b)).toEqual(former('vendor', null));
  });

  it('a fault in one still erases the person there, finishes the other and leaves a warning', async () => {
    const [bad, good] = [await company(), await company()];
    const who = await person('Meera Profile');
    const a = await join(bad.group, 'manager', { profile: who });
    const b = await join(good.group, 'manager', { profile: who });
    const mate = await join(bad.group, 'member', { typed: 'Sita' });
    await db.query('UPDATE business.group_members SET manager_id=$1 WHERE id=$2', [a, mate]);
    const leave = await pendingLeave(bad.group, a);
    // Something nobody foresaw: this business refuses every departure.
    await db.query(`CREATE FUNCTION pg_temp.fault() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN IF NEW.group_id='${bad.group}' AND NEW.left_at IS NOT NULL THEN RAISE EXCEPTION 'FAULT'; END IF; RETURN NEW; END $$`);
    await db.query(
      'CREATE TRIGGER fault BEFORE UPDATE ON business.group_members FOR EACH ROW EXECUTE FUNCTION pg_temp.fault()',
    );
    const warnings: string[] = [];
    const heard = (notice: { message?: string }) => warnings.push(notice.message ?? '');
    db.on('notice', heard);
    expect(await erase(who)).toBe('');
    db.off('notice', heard);

    expect(await gone(who)).toBe(true);
    expect(await member(a)).toMatchObject({
      profile_id: null,
      ghost_name: 'Former member',
      left: false,
    });
    expect(await member(mate)).toMatchObject({ manager_id: null });
    expect(await one('SELECT status FROM business.company_leave WHERE id=$1', [leave])).toEqual({
      status: 'rejected',
    });
    expect(await member(b)).toEqual(former('manager', await day()));
    expect(warnings.join('\n')).toContain(`business ${bad.group} member ${a}`);
    expect(warnings.join('\n')).not.toMatch(/Meera/);

    // The owner sees a "Former member" who still counts as employed, and ends it with the usual button.
    await db.query('DROP TRIGGER fault ON business.group_members');
    await as(bad.owner);
    expect(
      await refusal(
        'SELECT business.waves_company_employment_set($1,$2,false,current_date,NULL,NULL)',
        [bad.group, a],
      ),
    ).toBe('');
    expect(await member(a)).toEqual(former('manager', await day()));
  });
});

it('a second try after a finished deletion changes nothing', async () => {
  const { group } = await company();
  const who = await person('Ravi');
  const id = await join(group, 'member', { profile: who });
  expect(await erase(who)).toBe('');
  const row = 'SELECT to_jsonb(m) AS row FROM business.group_members m WHERE id=$1';
  const before = await one(row, [id]);
  expect(await erase(who)).toBe('');
  expect(await one(row, [id])).toEqual(before);
});

it('the profile name is gone from the business; what the owner typed stays', async () => {
  const { owner, group, boss } = await company();
  const who = await person('Zebulon Quartz');
  const id = await join(group, 'manager', { profile: who });
  await db.query("UPDATE business.group_members SET employee_id='E-9' WHERE id=$1", [id]);
  const typed = await join(group, 'member', { typed: 'Ravi Kumar' });
  await db.query('UPDATE business.group_members SET manager_id=$1 WHERE id=$2', [id, typed]);
  await as(who);
  await db.query(
    "SELECT business.waves_company_attendance_set($1,$2,current_date,'present',NULL)",
    [group, typed],
  );
  await task(group, boss, [id]);
  expect(await erase(who)).toBe('');

  await as(owner);
  expect(
    await one(
      "SELECT string_agg(display_name,',' ORDER BY display_name) AS names FROM business.waves_company_people($1)",
      [group],
    ),
  ).toMatchObject({ names: expect.stringContaining('Ravi Kumar') });
  const tables = await db.query(
    "SELECT tablename AS t FROM pg_tables WHERE schemaname='business' ORDER BY 1",
  );
  // What was already sent to other people keeps the name they were told; the privacy page says so.
  const sent = ['notifications', 'activity_log'];
  const found: string[] = [];
  for (const { t } of tables.rows as { t: string }[]) {
    const { rowCount } = await db.query(
      `SELECT 1 FROM business."${t}" x WHERE to_jsonb(x)::text ILIKE '%Zebulon%' LIMIT 1`,
    );
    if (rowCount && !sent.includes(t)) found.push(t);
  }
  expect(found).toEqual([]);
});
