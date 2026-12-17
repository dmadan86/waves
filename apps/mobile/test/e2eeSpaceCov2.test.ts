import { describe, it, expect } from 'vitest';
import { FORMER, isFormer, snapshotOps } from '@/e2ee/space';
describe('E2EE space helpers', () => {
  it('recognizes former groups by prefix', () => {
    expect(isFormer(`${FORMER}g`)).toBe(true);
    expect(isFormer('g')).toBe(false);
  });
  it('maps record snapshots to merge operations', () => {
    expect(snapshotOps([{ id: 'r', value: { x: 1 } }] as never)).toEqual(expect.any(Array));
  });
});
