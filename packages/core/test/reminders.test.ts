import { describe, expect, it } from 'vitest';
import {
  applyOps,
  getMergeDiagnostics,
  validateOp,
  type MergeOp,
  type PutOp,
  type Store,
} from '../src/e2ee/merge';
import {
  buildAgenda,
  decodeReminder,
  decodeStatus,
  encodeReminder,
  encodeStatus,
  memberStatus,
  occurrenceDates,
  occurrenceMs,
  pendingFor,
  statusId,
  statusOwner,
  type Reminder,
} from '../src/reminders';
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const put = (
  id: string,
  kind: string,
  createdBy: string,
  values: Record<string, unknown>,
  clock = '100:0:dA',
): MergeOp => ({
  op: 'put',
  id,
  kind,
  createdBy,
  create: true,
  fields: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, [v, clock]])),
});
const reminder = (extra: Partial<Reminder> = {}): Reminder => ({
  id: ID,
  title: 'Pill',
  category: 'medicine',
  at: '2026-01-31T08:15',
  repeat: 'none',
  weekdays: [],
  note: '',
  assignees: [A],
  createdBy: A,
  ...extra,
});
const reminderStore = (r = reminder()): Store =>
  applyOps({}, [put(r.id, 'reminder', r.createdBy, encodeReminder(r))], '', { trusted: true });
const statusStore = (
  memberId: string,
  values: Record<string, unknown>,
  clock = '200:0:dB',
): Store =>
  applyOps(
    {},
    [
      put(
        statusId(ID, memberId, '2026-01-31'),
        'reminder_status',
        memberId,
        {
          ...encodeStatus({
            reminderId: ID,
            memberId,
            date: '2026-01-31',
            response: null,
            doneAt: null,
          }),
          ...values,
        },
        clock,
      ),
    ],
    '',
    { trusted: true },
  );
describe('reminder codecs', () => {
  it('round trips content and assignees', () =>
    expect(decodeReminder(reminderStore()[ID]!)).toMatchObject({ title: 'Pill', assignees: [A] }));
  it('writes flat assignee flags', () =>
    expect(encodeReminder(reminder()).as_aaaaaaaa_2daaaa_2d4aaa_2d8aaa_2daaaaaaaaaaaa).toBe(true));
  it('null assignee write removes the assignment', () => {
    const s = applyOps(
      reminderStore(),
      [put(ID, 'reminder', A, { ['as_' + A.replace(/-/g, '_2d')]: null }, '300:0:dA')],
      '',
      { trusted: true },
    );
    expect(decodeReminder(s[ID]!)?.assignees).toEqual([]);
  });
  it('drops malformed or blank titles', () => {
    expect(
      decodeReminder(
        applyOps({}, [put(ID, 'reminder', A, { title: ' ', at: '2026-01-01T00:00' })], '', {
          trusted: true,
        })[ID]!,
      ),
    ).toBeNull();
  });
  it('uses safe defaults for unknown category and repeat', () => {
    const s = applyOps(
      {},
      [
        put(ID, 'reminder', A, {
          title: 'x',
          at: '2026-01-01T00:00',
          category: 'alien',
          repeat: 'yearly',
        }),
      ],
      '',
      { trusted: true },
    );
    expect(decodeReminder(s[ID]!)).toMatchObject({ category: 'other', repeat: 'none' });
  });
  it('clamps title and note and deduplicates weekdays', () => {
    const s = applyOps(
      {},
      [
        put(ID, 'reminder', A, {
          title: 't'.repeat(150),
          note: 'n'.repeat(1200),
          at: '2026-01-01T00:00',
          weekdays: [4, 2, 4, 8],
        }),
      ],
      '',
      { trusted: true },
    );
    expect(decodeReminder(s[ID]!)).toMatchObject({
      title: 't'.repeat(120),
      note: 'n'.repeat(1000),
      weekdays: [2, 4],
    });
  });
  it('caps assignees at twenty', () => {
    const ids = Array.from({ length: 25 }, (_, i) => `m${i}`),
      fields = Object.fromEntries(ids.map((x) => [`as_${x}`, true]));
    const s = applyOps(
      {},
      [put(ID, 'reminder', A, { title: 'x', at: '2026-01-01T00:00', ...fields })],
      '',
      { trusted: true },
    );
    expect(decodeReminder(s[ID]!)!.assignees).toHaveLength(20);
  });
});
describe('occurrences', () => {
  const dates = (repeat: Reminder['repeat'], weekdays: number[] = []) =>
    occurrenceDates(
      reminder({ at: '2024-02-28T09:00', repeat, weekdays }),
      '2024-02-27',
      '2024-03-03',
    );
  it('none emits only first date', () => expect(dates('none')).toEqual(['2024-02-28']));
  it('daily emits every inclusive date', () =>
    expect(dates('daily')).toEqual([
      '2024-02-28',
      '2024-02-29',
      '2024-03-01',
      '2024-03-02',
      '2024-03-03',
    ]));
  it('weekly selects specific weekdays', () =>
    expect(dates('weekly', [4, 0])).toEqual(['2024-02-29', '2024-03-03']));
  it('weekly empty uses first occurrence weekday', () =>
    expect(dates('weekly')).toEqual(['2024-02-28']));
  it('monthly clamps to leap February last day then restores original day', () =>
    expect(
      occurrenceDates(
        reminder({ at: '2024-01-31T09:00', repeat: 'monthly' }),
        '2024-01-01',
        '2024-04-30',
      ),
    ).toEqual(['2024-01-31', '2024-02-29', '2024-03-31', '2024-04-30']));
  it('monthly clamps non-leap February', () =>
    expect(
      occurrenceDates(
        reminder({ at: '2023-01-31T09:00', repeat: 'monthly' }),
        '2023-02-01',
        '2023-03-31',
      ),
    ).toEqual(['2023-02-28', '2023-03-31']));
  it('never emits before start and caps output at 400', () => {
    expect(
      occurrenceDates(
        reminder({ at: '2026-02-01T00:00', repeat: 'daily' }),
        '2026-01-01',
        '2026-01-31',
      ),
    ).toEqual([]);
    expect(occurrenceDates(reminder({ repeat: 'daily' }), '2026-01-01', '2028-01-01')).toHaveLength(
      400,
    );
  });
  it('computes due time at local wall clock', () =>
    expect(new Date(occurrenceMs(reminder(), '2026-01-31')).getHours()).toBe(8));
});
describe('member and status', () => {
  it('status id is deterministic and safe', () =>
    expect(statusId(ID, A, '2026-01-31')).toMatch(/^rs:[A-Za-z0-9_:-]{1,128}$/));
  it('parses the status owner from its id', () => {
    expect(statusOwner(statusId(ID, A, '2026-01-31'))).toBe(A);
    expect(statusOwner('rs:bad')).toBeNull();
  });
  it('round trips an authenticated status', () =>
    expect(
      decodeStatus(statusStore(A, { response: 'accepted' })[statusId(ID, A, '2026-01-31')]!),
    ).toMatchObject({ response: 'accepted' }));
  it('ignores forged status creator', () => {
    const s = applyOps(
      {},
      [
        put(statusId(ID, A, '2026-01-31'), 'reminder_status', B, {
          memberId: A,
          reminderId: ID,
          date: '2026-01-31',
          response: 'accepted',
        }),
      ],
      '',
      { trusted: true },
    );
    expect(decodeStatus(s[statusId(ID, A, '2026-01-31')]!)).toBeNull();
  });
  it('rejects another sender squatting on an owner status id', () => {
    const id = statusId(ID, A, '2026-01-31');
    const forged = put(id, 'reminder_status', B, {
      ...encodeStatus({
        reminderId: ID,
        memberId: A,
        date: '2026-01-31',
        response: 'declined',
        doneAt: null,
      }),
    });
    const first = applyOps({}, [forged], B);
    expect(first[id]).toBeUndefined();
    expect(getMergeDiagnostics(first).rejected).toMatchObject([{ reason: 'status-owner' }]);
    const ownerPut = put(id, 'reminder_status', A, {
      ...encodeStatus({
        reminderId: ID,
        memberId: A,
        date: '2026-01-31',
        response: 'accepted',
        doneAt: null,
      }),
    });
    expect(decodeStatus(applyOps(first, [ownerPut], A)[id]!)).toMatchObject({
      memberId: A,
      response: 'accepted',
    });
  });
  it('loads trusted status snapshots and rejects id/member mismatches', () => {
    const id = statusId(ID, A, '2026-01-31');
    const snapshot = put(id, 'reminder_status', A, {
      ...encodeStatus({
        reminderId: ID,
        memberId: A,
        date: '2026-01-31',
        response: 'accepted',
        doneAt: null,
      }),
    });
    expect(decodeStatus(applyOps({}, [snapshot], '', { trusted: true })[id]!)).toMatchObject({
      memberId: A,
    });
    const mismatch = applyOps(
      {},
      [
        put(id, 'reminder_status', A, {
          ...encodeStatus({
            reminderId: ID,
            memberId: B,
            date: '2026-01-31',
            response: 'accepted',
            doneAt: null,
          }),
        }),
      ],
      '',
      { trusted: true },
    );
    expect(decodeStatus(mismatch[id]!)).toBeNull();
  });
  it('pending applies before the due time', () =>
    expect(memberStatus(undefined, 1000, 999)).toBe('pending'));
  it('accepted is returned before missed threshold', () =>
    expect(memberStatus({ response: 'accepted', doneAt: null } as never, 100, 200)).toBe(
      'accepted',
    ));
  it('missed applies after grace period', () =>
    expect(memberStatus(undefined, 100, 100 + 6 * 3600_000 + 1)).toBe('missed'));
  it('declined outranks missed and accepted', () =>
    expect(memberStatus({ response: 'declined', doneAt: null } as never, 0, 999999999)).toBe(
      'declined',
    ));
  it('doneAt wins over all responses', () =>
    expect(
      memberStatus({ response: 'declined', doneAt: '2026-01-01T00:00:00Z' } as never, 0, 999999999),
    ).toBe('done'));
  it('response and doneAt from concurrent phones converge in either order', () => {
    const base = put(
      statusId(ID, A, '2026-01-31'),
      'reminder_status',
      A,
      {
        ...encodeStatus({
          reminderId: ID,
          memberId: A,
          date: '2026-01-31',
          response: null,
          doneAt: null,
        }),
      },
      '100:0:dA',
    );
    const x: MergeOp = put(
        statusId(ID, A, '2026-01-31'),
        'reminder_status',
        A,
        { response: 'accepted' },
        '200:0:dA',
      ),
      y: MergeOp = put(
        statusId(ID, A, '2026-01-31'),
        'reminder_status',
        A,
        { doneAt: '2026-01-31T09:00:00Z' },
        '201:0:dB',
      );
    const a = applyOps(applyOps({}, [base], 'A', { trusted: true }), [x, y], 'A', {
        trusted: true,
      }),
      b = applyOps(applyOps({}, [base], 'A', { trusted: true }), [y, x], 'A', { trusted: true });
    expect(a).toEqual(b);
    expect(decodeStatus(a[statusId(ID, A, '2026-01-31')]!)?.response).toBe('accepted');
    expect(decodeStatus(a[statusId(ID, A, '2026-01-31')]!)?.doneAt).toBe('2026-01-31T09:00:00Z');
  });
});
describe('agenda and validation', () => {
  it('delete tombstone hides a reminder', () => {
    const s = applyOps(reminderStore(), [{ op: 'del', id: ID, hlc: '300:0:dA' }], 'A', {
      trusted: true,
    });
    expect(decodeReminder(s[ID]!)).toBeNull();
  });
  it('buckets today, upcoming and completed rows', () => {
    const r = reminder({ at: '2026-06-01T08:00', repeat: 'daily', assignees: [A] });
    let s = reminderStore(r);
    const today = new Date(2026, 5, 1, 12).getTime();
    const todayId = statusId(ID, A, '2026-06-01');
    s = applyOps(
      s,
      [
        put(
          todayId,
          'reminder_status',
          A,
          { reminderId: ID, memberId: A, date: '2026-06-01', doneAt: '2026-06-01T09:00:00Z' },
          '300:0:dA',
        ),
      ],
      'A',
      { trusted: true },
    );
    const agenda = buildAgenda(s, today, { horizonDays: 2, lookbackDays: 1 });
    expect(agenda.done.map((x) => x.date)).toContain('2026-06-01');
    expect(agenda.upcoming.map((x) => x.date)).toEqual(['2026-06-02', '2026-06-03']);
  });
  it('lists reminders with no assignees and keeps overdue rows visible', () => {
    const r = reminder({ at: '2026-06-01T08:00', assignees: [] });
    const a = buildAgenda(reminderStore(r), new Date(2026, 5, 2, 12).getTime());
    expect(a.today[0]?.members).toEqual([]);
  });
  it('pendingFor returns future assigned occurrences in time order', () => {
    const r = reminder({ at: '2026-06-01T08:00', repeat: 'daily' });
    expect(
      pendingFor(reminderStore(r), A, new Date(2026, 4, 31, 12).getTime(), 2).map((x) => x.date),
    ).toEqual(['2026-06-01', '2026-06-02']);
  });
  it('rejects invalid assignee values', () =>
    expect(validateOp(put(ID, 'reminder', A, { as_member: 'yes' })).ok).toBe(false));
  it('accepts true false and null assignee writes', () => {
    for (const v of [true, false, null])
      expect(validateOp(put(ID, 'reminder', A, { as_member: v })).ok).toBe(true);
  });
  it('rejects invalid response values', () =>
    expect(validateOp(put('rs:x', 'reminder_status', A, { response: 'maybe' })).ok).toBe(false));
  it('rejects nonstring doneAt values', () =>
    expect(validateOp(put('rs:x', 'reminder_status', A, { doneAt: 42 })).ok).toBe(false));
  it('accepts nullable doneAt and response', () =>
    expect(validateOp(put('rs:x', 'reminder_status', A, { doneAt: null, response: null })).ok).toBe(
      true,
    ));
});

describe('status ownership on delete and createdBy', () => {
  const owner = 'm-owner';
  const other = 'm-other';
  const id = statusId('r1', owner, '2027-01-01');
  const put = (createdBy: string, hlc: string): PutOp => ({
    op: 'put',
    id,
    kind: 'reminder_status',
    createdBy,
    create: true,
    fields: {
      v: [1, hlc],
      memberId: [owner, hlc],
      reminderId: ['r1', hlc],
      date: ['2027-01-01', hlc],
    },
  });
  const t = (n: number) => `${Date.now() - 1000 + n}:0:dA`;
  it('rejects another member deleting a status', () => {
    const base = applyOps({}, [put(owner, t(1))], owner);
    const after = applyOps(base, [{ op: 'del', id, hlc: t(5) }], other);
    expect(after[id]?.deleted).toBeUndefined();
    expect(applyOps(base, [{ op: 'del', id, hlc: t(5) }], owner)[id]?.deleted).toBeDefined();
  });
  it('rejects an owner-id put whose createdBy is someone else', () => {
    const out = applyOps({}, [{ ...put(other, t(1)), create: undefined } as PutOp], owner);
    expect(out[id]).toBeUndefined();
    expect(getMergeDiagnostics(out).pending).toHaveLength(0);
  });
});
