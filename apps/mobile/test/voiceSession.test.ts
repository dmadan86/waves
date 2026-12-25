import { describe, expect, it } from 'vitest';

import {
  initialSession,
  saveSummary,
  sessionReducer,
  sessionStateOf,
  sessionTotals,
  type Receipt,
  type SessionInput,
} from '../src/lib/voice/voiceSession';

const base: SessionInput = {
  phase: 'listening',
  micLive: false,
  saving: false,
  unresolved: 0,
  failed: false,
};
const receipt = (over: Partial<Receipt> = {}): Receipt => ({
  count: 1,
  totalMinor: 3000n,
  currency: 'INR',
  ids: ['a'],
  undoable: true,
  ...over,
});

describe('sessionStateOf', () => {
  it('walks the eight states', () => {
    expect(sessionStateOf(base)).toBe('ready');
    expect(sessionStateOf({ ...base, micLive: true })).toBe('listening');
    expect(sessionStateOf({ ...base, phase: 'thinking' })).toBe('processing');
    expect(sessionStateOf({ ...base, phase: 'review' })).toBe('review');
    expect(sessionStateOf({ ...base, phase: 'review', unresolved: 1 })).toBe('clarification');
    expect(sessionStateOf({ ...base, phase: 'review', saving: true })).toBe('saving');
    expect(sessionStateOf({ ...base, phase: 'saved' })).toBe('saved');
    expect(sessionStateOf({ ...base, phase: 'review', failed: true })).toBe('error');
  });
  it('reads the agent panel stages', () => {
    expect(sessionStateOf({ ...base, phase: 'agent', agentStage: 'working' })).toBe('processing');
    expect(sessionStateOf({ ...base, phase: 'agent', agentStage: 'ready' })).toBe('review');
    expect(sessionStateOf({ ...base, phase: 'agent', agentStage: 'question' })).toBe(
      'clarification',
    );
    expect(sessionStateOf({ ...base, phase: 'agent', agentStage: 'saved' })).toBe('saved');
  });
});

describe('saveSummary', () => {
  const row = (key: string, amount: bigint | null, over = {}) => ({
    key,
    included: true,
    amountMinor: amount,
    currency: 'INR',
    unresolved: false,
    ...over,
  });
  it('totals the ready rows and holds back unresolved ones', () => {
    const s = saveSummary([
      row('a', 12000n),
      row('b', 18000n),
      row('c', 3004400n, { unresolved: true }),
    ]);
    expect(s).toMatchObject({ keys: ['a', 'b'], count: 2, totalMinor: 30000n, held: 1 });
  });
  it('skips unticked rows and rows with no amount', () => {
    const s = saveSummary([row('a', 100n, { included: false }), row('b', null)]);
    expect(s.count).toBe(0);
    expect(s.held).toBe(1);
  });
  it('has no single total across currencies', () => {
    const s = saveSummary([row('a', 100n), row('b', 100n, { currency: 'USD' })]);
    expect(s.totalMinor).toBeNull();
  });
});

describe('sessionReducer', () => {
  it('ignores a second save while one runs and after it landed (no duplicates)', () => {
    let s = sessionReducer(initialSession, { type: 'saveRequested' });
    expect(s.stage).toBe('saving');
    s = sessionReducer(s, { type: 'saveRequested' });
    s = sessionReducer(s, { type: 'saveSucceeded', receipt: receipt() });
    expect(s.stage).toBe('saved');
    expect(sessionReducer(s, { type: 'saveRequested' })).toBe(s);
    expect(s.receipts).toHaveLength(1);
  });
  it('a failed save keeps the words and returns to review with the error', () => {
    let s = sessionReducer(initialSession, { type: 'heard', text: 'chai 30' });
    s = sessionReducer(s, { type: 'saveRequested' });
    s = sessionReducer(s, { type: 'saveFailed', kind: 'network' });
    expect(s).toMatchObject({ stage: 'idle', transcript: 'chai 30', error: { kind: 'network' } });
    expect(sessionReducer(s, { type: 'dismissError' }).error).toBeNull();
  });
  it('success only counts when saveSucceeded follows a request', () => {
    expect(sessionReducer(initialSession, { type: 'saveSucceeded', receipt: receipt() })).toBe(
      initialSession,
    );
  });
  it('undo removes the receipt; say another starts a clean run and keeps the tally', () => {
    let s = sessionReducer(initialSession, { type: 'saveRequested' });
    s = sessionReducer(s, { type: 'saveSucceeded', receipt: receipt() });
    const undone = sessionReducer(s, { type: 'undone', ids: ['a'] });
    expect(undone.receipts).toHaveLength(0);
    const next = sessionReducer(s, { type: 'sayAnother' });
    expect(next).toMatchObject({ transcript: '', stage: 'idle' });
    expect(next.receipts).toHaveLength(1);
  });
  it('sums the tally across runs in one currency', () => {
    expect(sessionTotals([receipt(), receipt({ count: 2, totalMinor: 7000n })])).toEqual({
      count: 3,
      totalMinor: 10000n,
      currency: 'INR',
    });
    expect(sessionTotals([receipt(), receipt({ currency: 'USD' })]).totalMinor).toBeNull();
  });
});
