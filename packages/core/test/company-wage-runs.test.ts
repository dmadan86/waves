import { describe, expect, it } from 'vitest';

import { planWageRuns, sendWageRuns, WAGE_RUN_MAX_LINES } from '../src/index';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ memberId: `m${i}` }));
const same = () => '2027-03-01';

describe('planWageRuns', () => {
  it('keeps 100 people in one run', () => {
    const chunks = planWageRuns(people(100), same);
    expect(chunks.map((c) => c.lines.length)).toEqual([100]);
  });

  it('splits 101 into 100 + 1', () => {
    expect(planWageRuns(people(101), same).map((c) => c.lines.length)).toEqual([100, 1]);
  });

  it('splits 250 into 100 + 100 + 50, nobody twice', () => {
    const chunks = planWageRuns(people(250), same);
    expect(chunks.map((c) => c.lines.length)).toEqual([100, 100, 50]);
    const ids = chunks.flatMap((c) => c.lines.map((l) => l.memberId));
    expect(new Set(ids).size).toBe(250);
    expect(Math.max(...chunks.map((c) => c.lines.length))).toBeLessThanOrEqual(WAGE_RUN_MAX_LINES);
  });

  it('never mixes pay periods and gives the same chunk the same key', () => {
    const from = (id: string) => (Number(id.slice(1)) % 2 ? '2027-03-08' : '2027-03-01');
    const chunks = planWageRuns(people(6), from);
    expect(chunks.map((c) => c.periodStart)).toEqual(['2027-03-01', '2027-03-08']);
    expect(planWageRuns(people(6), from).map((c) => c.key)).toEqual(chunks.map((c) => c.key));
    expect(new Set(chunks.map((c) => c.key)).size).toBe(2);
  });

  it('skips people with nothing due', () => {
    expect(planWageRuns(people(3), (id) => (id === 'm1' ? undefined : '2027-03-01'))).toHaveLength(
      1,
    );
  });
});

describe('sendWageRuns', () => {
  it('reports everyone paid when every run goes through, with progress', async () => {
    const chunks = planWageRuns(people(250), same);
    const progress: string[] = [];
    const result = await sendWageRuns(
      chunks,
      async () => undefined,
      (d, t) => progress.push(`${d}/${t}`),
    );
    expect(result.paid).toHaveLength(250);
    expect(result.unpaid).toHaveLength(0);
    expect(progress).toEqual(['0/3', '1/3', '2/3', '3/3']);
  });

  it('keeps going after a failed run and lists exactly who is unpaid', async () => {
    const chunks = planWageRuns(people(450), same); // 100 x4 + 50
    const failing = new Set([1, 3]);
    const sent: number[] = [];
    const result = await sendWageRuns(chunks, async (chunk) => {
      const index = chunks.indexOf(chunk);
      sent.push(index);
      if (failing.has(index)) throw new Error('OVERLAPPING_PERIOD');
    });
    expect(sent).toEqual([0, 1, 2, 3, 4]);
    expect(result.paid).toHaveLength(250);
    expect(result.unpaid).toHaveLength(200);
    const unpaidIds = new Set(result.unpaid.map((u) => u.line.memberId));
    const paidIds = new Set(result.paid.map((l) => l.memberId));
    for (const id of unpaidIds) expect(paidIds.has(id)).toBe(false);
    expect(unpaidIds.has('m100')).toBe(true);
    expect(unpaidIds.has('m0')).toBe(false);
  });

  it('a retry resends the same chunk keys, so the server replays instead of paying twice', async () => {
    const first = planWageRuns(people(150), same);
    const again = planWageRuns(people(150), same);
    expect(again.map((c) => c.key)).toEqual(first.map((c) => c.key));
  });
});
