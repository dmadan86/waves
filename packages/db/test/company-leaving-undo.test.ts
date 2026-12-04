import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, expectDenied, seedGroup, setCompanyEntryBackDays } from './helpers';

// 0 owner, 1 manager, 2 other manager, 3 employee of 1, 4 employee with no manager, 5 employee of 2.
let db: Client;
let g: Awaited<ReturnType<typeof seedGroup>>;
async function as<T>(i: number, run: () => Promise<T>): Promise<T> {
  await db.query('SAVEPOINT actor_scope');
  try {
    await db.query("SELECT set_config('request.jwt.claims',$1,true)", [
      JSON.stringify({ sub: g.profileIds[i], role: 'authenticated' }),
    ]);
    await db.query('SET LOCAL ROLE authenticated');
    return await run();
  } catch (error) {
    await db.query('ROLLBACK TO SAVEPOINT actor_scope');
    throw error;
  } finally {
    await db.query('RESET ROLE');
    await db.query("SELECT set_config('request.jwt.claims','',true)");
    await db.query('RELEASE SAVEPOINT actor_scope');
  }
}
async function isolated(run: () => Promise<void>) {
  await db.query('BEGIN');
  try {
    await run();
  } finally {
    await db.query('ROLLBACK');
  }
}
async function denied(run: () => Promise<unknown>) {
  await db.query('SAVEPOINT expected_failure');
  try {
    return await expectDenied(run());
  } finally {
    await db.query('ROLLBACK TO SAVEPOINT expected_failure');
    await db.query('RELEASE SAVEPOINT expected_failure');
  }
}
const entry = async (member: number, kind = 'expense', amount = '100') => {
  const id = randomUUID();
  await as(0, () =>
    db.query('SELECT waves_company_entry_create($1,$2,$3,$4,$5)', [
      g.groupId,
      id,
      g.memberIds[member],
      kind,
      JSON.stringify({ amount, occurredOn: '2026-11-10' }),
    ]),
  );
  return id;
};
const row = async (id: string) =>
  (await db.query('SELECT * FROM company_entries WHERE id=$1', [id])).rows[0];
const writeoff = (actor: number, member: number, amount: string, reason = 'Left, will not repay') =>
  as(actor, () =>
    db.query('SELECT waves_company_advance_writeoff($1,$2,$3,$4,$5)', [
      g.groupId,
      randomUUID(),
      g.memberIds[member],
      amount,
      reason,
    ]),
  );
const reimburse = async (actor: number, member: number, claimIds: string[], expected: string) => {
  const id = randomUUID();
  const claims = await Promise.all(
    claimIds.map(async (entryId) => ({ entryId, expectedVersion: (await row(entryId)).version })),
  );
  const res = await as(actor, () =>
    db.query('SELECT waves_company_reimburse($1,$2,$3,$4,$5,$6,$7,$8,$9)', [
      g.groupId,
      id,
      g.memberIds[member],
      JSON.stringify(claims),
      '[]',
      new Date().toISOString().slice(0, 10),
      '2026-12-01',
      expected,
      null,
    ]),
  );
  return res.rows[0].waves_company_reimburse as string | null;
};
const wage = (
  actor: number,
  member: number,
  start: string,
  end: string,
  fixed: string,
  recovery = '0',
  claimIds: string[] = [],
  run = randomUUID(),
) => {
  const payment = randomUUID();
  const gross = String(Number(fixed));
  return as(actor, () =>
    db.query('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
      g.groupId,
      run,
      start,
      end,
      end,
      JSON.stringify([
        {
          paymentEntryId: payment,
          memberId: g.memberIds[member],
          calcMode: 'typed',
          fixedMinor: fixed,
          claimIds,
          expectedGrossMinor: gross,
          expectedRecoveryMinor: recovery,
          expectedNetMinor: String(Number(gross) - Number(recovery)),
        },
      ]),
    ]),
  ).then(() => ({ run, payment }));
};
// Triggers freeze paid rows, so move the clock on them with triggers off (inside the test's rolled-back transaction).
const backdate = async (table: string, id: string, column: string, interval: string) => {
  await db.query('SET LOCAL session_replication_role=replica');
  await db.query(`UPDATE ${table} SET ${column}=now()-interval '${interval}' WHERE id=$1`, [id]);
  await db.query('SET LOCAL session_replication_role=origin');
};
const reimburseUndo = (actor: number, id: string, reason = 'Wrong amount') =>
  as(actor, () => db.query('SELECT waves_company_reimburse_undo($1,$2)', [id, reason]));
const wageUndo = (actor: number, run: string, member: number, reason = 'Wrong amount') =>
  as(actor, () =>
    db.query('SELECT waves_company_wage_undo($1,$2,$3)', [run, g.memberIds[member], reason]),
  );

beforeAll(async () => {
  const c = await connect();
  await setCompanyEntryBackDays(c, 36500);
  await c.end();
});
afterAll(async () => {
  const c = await connect();
  await setCompanyEntryBackDays(c, 92);
  await c.end();
});
beforeAll(async () => {
  db = await connect();
  g = await seedGroup(db, { memberCount: 6 });
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  g.groupId = randomUUID();
  await db.query(
    "INSERT INTO groups(id,type,default_currency,country_code,created_by) VALUES($1,'company','INR','IN',$2)",
    [g.groupId, g.profileIds[0]],
  );
  const roles = ['admin', 'manager', 'manager', 'member', 'member', 'member'];
  for (let i = 0; i < 6; i++)
    await db.query(
      'INSERT INTO group_members(id,group_id,profile_id,role,manager_id) VALUES($1,$2,$3,$4,$5)',
      [
        g.memberIds[i],
        g.groupId,
        g.profileIds[i],
        roles[i],
        i === 3 ? g.memberIds[1] : i === 5 ? g.memberIds[2] : null,
      ],
    );
});
afterAll(async () => {
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  await db.end();
});

describe('final settlement: write off an advance', () => {
  it('clears the advance so a later payout is not netted against it, and stays frozen', async () => {
    await isolated(async () => {
      await entry(4, 'advance', '4200');
      const claim = await entry(4, 'expense', '1000');
      // Without a write-off the advance outweighs the claim: nothing is paid.
      expect(await reimburse(0, 4, [claim], '1000')).toBeNull();
      const w = (await writeoff(0, 4, '4200')).rows[0].waves_company_advance_writeoff;
      expect((await row(w)).entry_kind).toBe('advance_writeoff');
      expect((await row(w)).status).toBe('approved');
      expect((await row(w)).note).toBe('Left, will not repay');
      const paid = await reimburse(0, 4, [claim], '1000');
      expect(paid).not.toBeNull();
      expect((await row(paid!)).amount).toBe('1000');
      // The write-off is linked into the payout and can no longer be edited or voided.
      expect((await row(w)).reimbursement_id).toBe(paid);
      await denied(() => db.query('UPDATE company_entries SET amount=1 WHERE id=$1', [w]));
      await denied(() =>
        as(0, () => db.query('SELECT waves_company_entry_void($1,$2)', [w, 'oops'])),
      );
    });
  });

  it('is owner only, needs a reason, and cannot exceed what is owed', async () => {
    await isolated(async () => {
      await entry(3, 'advance', '500');
      expect(await denied(() => writeoff(1, 3, '100'))).toMatch(/ADMIN_ONLY/);
      expect(await denied(() => writeoff(3, 3, '100'))).toMatch(/ADMIN_ONLY/);
      expect(await denied(() => writeoff(0, 3, '100', '   '))).toMatch(/REASON_REQUIRED/);
      expect(await denied(() => writeoff(0, 3, '0'))).toMatch(/INVALID_DATA/);
      expect(await denied(() => writeoff(0, 3, '501'))).toMatch(/WRITEOFF_TOO_HIGH/);
      expect(await denied(() => writeoff(0, 0, '1'))).toMatch(/UNKNOWN_MEMBER/);
      await writeoff(0, 3, '300');
      // 200 is still owed: a second write-off cannot clear more than that.
      expect(await denied(() => writeoff(0, 3, '201'))).toMatch(/WRITEOFF_TOO_HIGH/);
      await writeoff(0, 3, '200');
    });
  });

  it('is idempotent on the entry id and works for someone already not employed', async () => {
    await isolated(async () => {
      await entry(4, 'advance', '300');
      await as(0, () =>
        db.query('SELECT waves_company_employment_set($1,$2,false,NULL,NULL,false,NULL,$3)', [
          g.groupId,
          g.memberIds[4],
          'absconded',
        ]),
      );
      expect(
        (
          await db.query('SELECT employment_reason FROM group_members WHERE id=$1', [
            g.memberIds[4],
          ])
        ).rows[0].employment_reason,
      ).toBe('absconded');
      const id = randomUUID();
      const call = (amount: string) =>
        as(0, () =>
          db.query('SELECT waves_company_advance_writeoff($1,$2,$3,$4,$5)', [
            g.groupId,
            id,
            g.memberIds[4],
            amount,
            'Absconded',
          ]),
        );
      await call('300');
      await call('300');
      expect(
        Number(
          (
            await db.query(
              "SELECT count(*) FROM company_entries WHERE entry_kind='advance_writeoff'",
            )
          ).rows[0].count,
        ),
      ).toBe(1);
      expect(await denied(() => call('299'))).toMatch(/IDEMPOTENCY_CONFLICT/);
    });
  });

  it('records the leaving reason, rejects an unknown one and clears it on restore', async () => {
    await isolated(async () => {
      const set = (reason: string | null, employed = false) =>
        as(0, () =>
          db.query('SELECT waves_company_employment_set($1,$2,$3,NULL,NULL,false,NULL,$4)', [
            g.groupId,
            g.memberIds[5],
            employed,
            reason,
          ]),
        );
      expect(await denied(() => set('fired-lol'))).toMatch(/INVALID_DATA|check/);
      await set('deceased');
      const read = async () =>
        (
          await db.query('SELECT employment_reason FROM group_members WHERE id=$1', [
            g.memberIds[5],
          ])
        ).rows[0].employment_reason;
      expect(await read()).toBe('deceased');
      await set(null, true);
      expect(await read()).toBeNull();
      // The column is only writable through the RPC.
      await as(0, () =>
        db.query("UPDATE group_members SET employment_reason='other' WHERE id=$1", [
          g.memberIds[5],
        ]),
      ).catch(() => undefined);
      expect(await read()).toBeNull();
    });
  });
});

describe('ending employment tidies what is left open', () => {
  it('C0146 C0147: declines pending leave and removes them as a task helper', async () => {
    await isolated(async () => {
      const leave = randomUUID();
      await db.query(
        "INSERT INTO company_leave(id,group_id,member_id,start_day,end_day,kind,status,created_by) VALUES($1,$2,$3,'2026-12-20','2026-12-21','casual','pending',$3)",
        [leave, g.groupId, g.memberIds[4]],
      );
      const task = randomUUID();
      await db.query(
        "INSERT INTO company_work_tasks(id,group_id,member_id,day,title,created_by,helper_ids) VALUES($1,$2,$3,'2026-12-20','Gate',$4,$5)",
        [task, g.groupId, g.memberIds[3], g.memberIds[0], [g.memberIds[4], g.memberIds[5]]],
      );
      await as(0, () =>
        db.query('SELECT waves_company_employment_set($1,$2,false)', [g.groupId, g.memberIds[4]]),
      );
      expect(
        (await db.query('SELECT status FROM company_leave WHERE id=$1', [leave])).rows[0].status,
      ).toBe('rejected');
      expect(
        (await db.query('SELECT helper_ids FROM company_work_tasks WHERE id=$1', [task])).rows[0]
          .helper_ids,
      ).toEqual([g.memberIds[5]]);
    });
  });
});

describe('C0317 wage paid to the wrong worker', () => {
  it('voids that one line of the run and the right worker can then be paid', async () => {
    await isolated(async () => {
      const wrong = await wage(0, 4, '2026-11-01', '2026-11-15', '1000');
      await denied(() =>
        as(0, () => db.query('SELECT waves_company_entry_void($1,$2)', [wrong.payment, 'wrong'])),
      );
      await wageUndo(0, wrong.run, 4, 'Paid the wrong worker');
      expect((await row(wrong.payment)).deleted_at).not.toBeNull();
      const right = await wage(0, 3, '2026-11-01', '2026-11-15', '1000');
      expect((await row(right.payment)).deleted_at).toBeNull();
    });
  });
});

describe('write-off guards', () => {
  it('freezes the advance it was sized against, but still lets a payout link it', async () => {
    await isolated(async () => {
      const adv = await entry(4, 'advance', '100');
      await writeoff(0, 4, '100');
      expect(
        await denied(() =>
          as(0, () =>
            db.query('SELECT waves_company_entry_update($1,$2)', [adv, '{"amount":"40"}']),
          ),
        ),
      ).toMatch(/ENTRY_FROZEN/);
      const claim = await entry(4, 'expense', '120');
      expect(await reimburse(0, 4, [claim], '120')).not.toBeNull();
      expect((await row(adv)).reimbursement_id).not.toBeNull();
    });
  });
  it('does not reveal an entry kind to someone with no authority over it', async () => {
    await isolated(async () => {
      const a = await entry(5, 'expense', '10');
      const paid = (await reimburse(0, 5, [a], '10'))!;
      const plain = await entry(5, 'reimbursement', '5');
      expect(await denied(() => reimburseUndo(1, paid))).toMatch(/NOT_ALLOWED/);
      expect(await denied(() => reimburseUndo(1, plain))).toMatch(/NOT_ALLOWED/);
    });
  });
});

describe('undo a reimbursement', () => {
  it('puts covered claims back to approved, voids the payout and allows paying again', async () => {
    await isolated(async () => {
      const a = await entry(3, 'expense', '700');
      const b = await entry(3, 'expense', '300');
      const paid = (await reimburse(0, 3, [a, b], '1000'))!;
      expect((await row(a)).status).toBe('reimbursed');
      expect(await denied(() => reimburseUndo(0, paid, '  '))).toMatch(/REASON_REQUIRED/);
      await reimburseUndo(0, paid, 'Paid the wrong person');
      expect((await row(paid)).deleted_at).not.toBeNull();
      expect((await row(paid)).void_reason).toBe('Paid the wrong person');
      for (const id of [a, b]) {
        expect((await row(id)).status).toBe('approved');
        expect((await row(id)).reimbursement_id).toBeNull();
      }
      // Replay is a no-op, and the claims can be paid again.
      await reimburseUndo(0, paid, 'again');
      expect(await reimburse(0, 3, [a, b], '1000')).not.toBeNull();
    });
  });

  it('releases advances that the payout netted, and refuses once a later payment depends on it', async () => {
    await isolated(async () => {
      const adv = await entry(4, 'advance', '400');
      const claim = await entry(4, 'expense', '1000');
      const id = randomUUID();
      await as(0, () =>
        db.query('SELECT waves_company_reimburse($1,$2,$3,$4,$5,$6,$7,$8,$9)', [
          g.groupId,
          id,
          g.memberIds[4],
          JSON.stringify([{ entryId: claim, expectedVersion: 1 }]),
          '[]',
          new Date().toISOString().slice(0, 10),
          '2026-12-01',
          '600',
          null,
        ]),
      );
      expect((await row(id)).amount).toBe('600');
      expect((await row(adv)).reimbursement_id).toBe(id);
      await backdate('company_entries', id, 'created_at', '2 hours');
      // A later wage run (recovery nothing left to take) now depends on this payout.
      await wage(0, 4, '2026-12-01', '2026-12-15', '1000');
      expect(await denied(() => reimburseUndo(0, id))).toMatch(/UNDO_LATER_DEPENDS/);
    });
    await isolated(async () => {
      const adv = await entry(4, 'advance', '400');
      const claim = await entry(4, 'expense', '1000');
      const id = (await reimburse(0, 4, [claim], '600'))!;
      await reimburseUndo(0, id);
      expect((await row(adv)).reimbursement_id).toBeNull();
      expect((await row(claim)).status).toBe('approved');
    });
  });

  it('checks who may undo', async () => {
    await isolated(async () => {
      const a = await entry(3, 'expense', '700');
      const paid = (await reimburse(1, 3, [a], '700'))!;
      expect(await denied(() => reimburseUndo(3, paid))).toMatch(/NOT_ALLOWED/);
      expect(await denied(() => reimburseUndo(2, paid))).toMatch(/NOT_ALLOWED/);
      expect(await denied(() => reimburseUndo(4, paid))).toMatch(/NOT_ALLOWED/);
      // The author manager, for their own team, within 24 hours.
      await backdate('company_entries', paid, 'created_at', '25 hours');
      expect(await denied(() => reimburseUndo(1, paid))).toMatch(/NOT_ALLOWED/);
      await backdate('company_entries', paid, 'created_at', '1 hour');
      await reimburseUndo(1, paid);
      expect((await row(a)).status).toBe('approved');
    });
  });

  it('refuses a plain cash entry and tells the employee', async () => {
    await isolated(async () => {
      const a = await entry(3, 'expense', '700');
      const paid = (await reimburse(0, 3, [a], '700'))!;
      const plain = await entry(3, 'reimbursement', '50');
      expect(await denied(() => reimburseUndo(0, plain))).toMatch(/NOT_UNDOABLE/);
      await reimburseUndo(0, paid, 'Duplicate');
      const n = await db.query(
        "SELECT title,body FROM notifications WHERE kind='company_payment_undone' AND profile_id=$1",
        [g.profileIds[3]],
      );
      expect(n.rows).toHaveLength(1);
      expect(n.rows[0].body).toBe('Duplicate');
    });
  });
});

describe('undo a wage payment', () => {
  it('voids the line, releases folded claims and the recovery, and the period can be paid again', async () => {
    await isolated(async () => {
      await entry(4, 'advance', '400');
      const { run, payment } = await wage(0, 4, '2026-11-01', '2026-11-15', '1000', '400');
      expect((await row(payment)).recovery_minor).toBe('400');
      expect(await denied(() => wageUndo(0, run, 4, ''))).toMatch(/REASON_REQUIRED/);
      expect(await denied(() => wageUndo(3, run, 4))).toMatch(/NOT_ALLOWED/);
      await wageUndo(0, run, 4, 'Typed 10 days too many');
      expect((await row(payment)).deleted_at).not.toBeNull();
      expect((await row(payment)).void_reason).toBe('Typed 10 days too many');
      // Recovery is released: the same advance is recovered again in a corrected run.
      await wage(0, 4, '2026-11-01', '2026-11-15', '900', '400');
      await wageUndo(0, run, 4); // replay of the voided one stays a no-op
    });
  });

  it('sends a claim folded into the run back to approved', async () => {
    await isolated(async () => {
      const claim = randomUUID();
      await as(0, () =>
        db.query('SELECT waves_company_entry_create($1,$2,$3,$4,$5)', [
          g.groupId,
          claim,
          g.memberIds[4],
          'allowance',
          JSON.stringify({ days: '2', rateMinor: '100', occurredOn: '2026-11-10' }),
        ]),
      );
      const run = randomUUID();
      const version = (await row(claim)).version;
      await as(0, () =>
        db.query('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
          g.groupId,
          run,
          '2026-11-01',
          '2026-11-15',
          '2026-11-15',
          JSON.stringify([
            {
              paymentEntryId: randomUUID(),
              memberId: g.memberIds[4],
              calcMode: 'typed',
              fixedMinor: '1000',
              claimIds: [{ entryId: claim, expectedVersion: version }],
              expectedGrossMinor: '1200',
              expectedRecoveryMinor: '0',
              expectedNetMinor: '1200',
            },
          ]),
        ]),
      );
      expect((await row(claim)).status).toBe('reimbursed');
      await wageUndo(0, run, 4);
      expect((await row(claim)).status).toBe('approved');
      expect((await row(claim)).reimbursement_id).toBeNull();
    });
  });

  it('refuses when a later period depends on it, and for a manager without the team or time', async () => {
    await isolated(async () => {
      const first = await wage(0, 4, '2026-11-01', '2026-11-15', '1000');
      const second = await wage(0, 4, '2026-11-16', '2026-11-30', '1000');
      expect(await denied(() => wageUndo(0, first.run, 4))).toMatch(/UNDO_LATER_DEPENDS/);
      await wageUndo(0, second.run, 4);
      await wageUndo(0, first.run, 4);
    });
    await isolated(async () => {
      const mine = await wage(1, 3, '2026-11-01', '2026-11-15', '500');
      expect(await denied(() => wageUndo(2, mine.run, 3))).toMatch(/NOT_ALLOWED/);
      await backdate('company_entries', mine.payment, 'created_at', '30 hours');
      expect(await denied(() => wageUndo(1, mine.run, 3))).toMatch(/NOT_ALLOWED/);
      await wageUndo(0, mine.run, 3);
    });
  });

  it('refuses once a reimbursement has taken the recovery into account', async () => {
    await isolated(async () => {
      await entry(4, 'advance', '400');
      const { run } = await wage(0, 4, '2026-11-01', '2026-11-15', '1000', '400');
      const claim = await entry(4, 'expense', '100');
      expect(await reimburse(0, 4, [claim], '100')).not.toBeNull();
      expect(await denied(() => wageUndo(0, run, 4))).toMatch(/UNDO_LATER_DEPENDS/);
    });
  });
});

describe('void a client bill payment', () => {
  const total = async (id: string) =>
    (
      await db.query(
        'SELECT status,paid_minor::text,payments,voided_payments FROM company_documents WHERE id=$1',
        [id],
      )
    ).rows[0];
  const bill = async () => {
    const id = randomUUID();
    await as(1, () =>
      db.query('SELECT waves_company_doc_save($1,$2,$3)', [
        g.groupId,
        id,
        JSON.stringify({
          docType: 'bill',
          customerName: 'Ravi',
          docDate: '2026-11-14',
          items: [{ description: 'Work', qtyMilli: '1000', rateMinor: '10000' }],
        }),
      ]),
    );
    return id;
  };
  const pay = async (id: string, amount: number) => {
    const p = randomUUID();
    await as(1, () =>
      db.query('SELECT waves_company_doc_payment($1,$2,$3,$4)', [id, p, amount, '2026-11-15']),
    );
    return p;
  };
  const voidPay = (actor: number, doc: string, p: string, reason = 'Cheque bounced') =>
    as(actor, () => db.query('SELECT waves_company_doc_payment_void($1,$2,$3)', [doc, p, reason]));

  it('removes the payment, recomputes the status and keeps it for audit', async () => {
    await isolated(async () => {
      const id = await bill();
      const total0 = Number((await total(id)).paid_minor);
      expect(total0).toBe(0);
      const p1 = await pay(id, 4000);
      const p2 = await pay(id, 6000);
      expect((await total(id)).status).toBe('paid');
      expect(await denied(() => voidPay(0, id, p1, ' '))).toMatch(/REASON_REQUIRED/);
      await voidPay(0, id, p2);
      let r = await total(id);
      expect(r.status).toBe('part_paid');
      expect(r.paid_minor).toBe('4000');
      expect(r.payments).toHaveLength(1);
      expect(r.voided_payments[0].reason).toBe('Cheque bounced');
      await voidPay(0, id, p2); // replay
      await voidPay(0, id, p1);
      r = await total(id);
      expect(r.status).toBe('unpaid');
      expect(r.paid_minor).toBe('0');
      // It can be recorded again.
      await pay(id, 10000);
      expect((await total(id)).status).toBe('paid');
    });
  });

  it('checks who may void', async () => {
    await isolated(async () => {
      const id = await bill();
      const p = await pay(id, 4000);
      expect(await denied(() => voidPay(3, id, p))).toMatch(/NOT_ALLOWED/);
      expect(await denied(() => voidPay(2, id, p))).toMatch(/NOT_ALLOWED/);
      expect(await denied(() => voidPay(0, id, randomUUID()))).toMatch(/NOT_ALLOWED/);
      // Bill payments carry neither author nor time, so the creator may not void them either.
      expect(await denied(() => voidPay(1, id, p))).toMatch(/NOT_ALLOWED/);
      await voidPay(0, id, p);
      // A replayed payment request does not bring a voided payment back.
      await as(1, () =>
        db.query('SELECT waves_company_doc_payment($1,$2,$3,$4)', [id, p, 4000, '2026-11-15']),
      );
      expect((await total(id)).paid_minor).toBe('0');
    });
  });
});
