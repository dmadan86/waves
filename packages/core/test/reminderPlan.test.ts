import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyOps, type MergeOp, type Store } from '../src/e2ee/merge';
import {
  encodeReminder,
  encodeStatus,
  planReminderAlarms,
  reminderAlarmId,
  statusId,
  type Reminder,
} from '../src';

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const R = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const NOW = new Date(2026, 0, 10, 12, 0).getTime();

const put = (
  id: string,
  kind: string,
  by: string,
  values: Record<string, unknown>,
  c = '100:0:dA',
): MergeOp => ({
  op: 'put',
  id,
  kind,
  createdBy: by,
  create: true,
  fields: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, [v, c]])),
});
const rem = (x: Partial<Reminder> = {}): Reminder => ({
  id: R,
  title: 'Pill',
  category: 'medicine',
  at: '2026-01-11T08:00',
  repeat: 'none',
  weekdays: [],
  note: 'with food',
  assignees: [A],
  createdBy: A,
  ...x,
});
const storeOf = (r: Reminder, ...extra: MergeOp[]): Store =>
  applyOps({}, [put(r.id, 'reminder', r.createdBy, encodeReminder(r)), ...extra], '', {
    trusted: true,
  });
const status = (
  member: string,
  date: string,
  v: { response?: 'accepted' | 'declined'; doneAt?: string },
) =>
  put(
    statusId(R, member, date),
    'reminder_status',
    member,
    encodeStatus({
      reminderId: R,
      memberId: member,
      date,
      response: v.response ?? null,
      doneAt: v.doneAt ?? null,
    }),
    '200:0:dA',
  );

describe('planReminderAlarms', () => {
  it('plans an assigned future occurrence with a stable id', () => {
    const [a] = planReminderAlarms(storeOf(rem()), A, NOW);
    expect(a?.identifier).toBe(reminderAlarmId(R, '2026-01-11'));
    expect(a?.title).toBe('Pill');
    expect(a?.fireAt).toBe(new Date(2026, 0, 11, 8, 0).getTime());
  });
  it('same id on every re-plan and on another phone', () => {
    const s = storeOf(rem({ repeat: 'daily' }));
    expect(planReminderAlarms(s, A, NOW)).toEqual(planReminderAlarms({ ...s }, A, NOW));
    expect(new Set(planReminderAlarms(s, A, NOW).map((x) => x.identifier)).size).toBe(14);
  });
  it('ids differ by reminder and by date', () => {
    expect(reminderAlarmId(R, '2026-01-11')).not.toBe(reminderAlarmId(R, '2026-01-12'));
    expect(reminderAlarmId(R, '2026-01-11')).not.toBe(reminderAlarmId(B, '2026-01-11'));
  });
  it('skips reminders not assigned to this member', () => {
    expect(planReminderAlarms(storeOf(rem()), B, NOW)).toEqual([]);
  });
  it('skips an occurrence the member marked done or declined, keeps accepted', () => {
    const base = rem({ repeat: 'daily' });
    const dates = (s: Store) => planReminderAlarms(s, A, NOW).map((x) => x.date);
    expect(
      dates(storeOf(base, status(A, '2026-01-11', { doneAt: '2026-01-11T09:00:00Z' }))),
    ).not.toContain('2026-01-11');
    expect(dates(storeOf(base, status(A, '2026-01-11', { response: 'declined' })))).not.toContain(
      '2026-01-11',
    );
    expect(dates(storeOf(base, status(A, '2026-01-11', { response: 'accepted' })))).toContain(
      '2026-01-11',
    );
  });
  it("another member's decline does not cancel mine", () => {
    const s = storeOf(
      rem({ assignees: [A, B] }),
      status(B, '2026-01-11', { response: 'declined' }),
    );
    expect(planReminderAlarms(s, A, NOW)).toHaveLength(1);
    expect(planReminderAlarms(s, B, NOW)).toHaveLength(0);
  });
  it('drops past occurrences and respects the cap', () => {
    expect(planReminderAlarms(storeOf(rem({ at: '2026-01-09T08:00' })), A, NOW)).toEqual([]);
    expect(planReminderAlarms(storeOf(rem({ repeat: 'daily' })), A, NOW, { cap: 3 })).toHaveLength(
      3,
    );
  });
  it('a deleted reminder plans nothing', () => {
    const s = applyOps(storeOf(rem()), [{ op: 'del', id: R, hlc: '900:0:dA' }], '', {
      trusted: true,
    });
    expect(planReminderAlarms(s, A, NOW)).toEqual([]);
  });
  it('is soonest first and independent of op order (property)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 5 }), { minLength: 1, maxLength: 6 }),
        (days) => {
          const ops = [...new Set(days)].map((d) =>
            put(
              `${R.slice(0, 8)}-${d}000-4ccc-8ccc-cccccccccccc`,
              'reminder',
              A,
              encodeReminder({ ...rem(), at: `2026-01-${String(11 + d).padStart(2, '0')}T08:00` }),
            ),
          );
          const fwd = applyOps({}, ops, '', { trusted: true });
          const rev = applyOps({}, [...ops].reverse(), '', { trusted: true });
          const p = planReminderAlarms(fwd, A, NOW);
          expect(p).toEqual(planReminderAlarms(rev, A, NOW));
          expect(p.map((x) => x.fireAt)).toEqual([...p.map((x) => x.fireAt)].sort((x, y) => x - y));
        },
      ),
    );
  });
});
