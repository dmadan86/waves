import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeChild } from '@waves/core';

import { render, resetHarness } from './support/hookHarness';

vi.mock('react', async () => {
  const h = await import('./support/hookHarness');
  return { ...h.fakeReact, default: h.fakeReact };
});

const s = vi.hoisted(() => ({
  records: [] as { id: string; record_kind: string; data: Record<string, unknown> }[],
  del: vi.fn(async (..._a: unknown[]) => undefined),
  state: null as string | null,
}));

vi.mock('expo-crypto', () => ({ randomUUID: () => 'uuid' }));
vi.mock('@/data/personalWealth', () => ({
  useRentalStore: () => ({ records: s.records, upsert: vi.fn(), del: s.del, isPending: false }),
  useSpaceCurrency: () => 'USD',
}));
vi.mock('../src/demo/store', () => ({
  demoStateSync: () => s.state,
  ensureDemoDecision: vi.fn(),
  parse: vi.fn(),
  subscribeDemoState: () => () => undefined,
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({}) }));
vi.mock('@/lib/backend', () => ({ backend: {} }));
vi.mock('@/sync', () => ({ useSync: () => ({}) }));

const kids = await import('../src/data/kids');

function child(id: string, name: string, currency = '') {
  return {
    id,
    record_kind: 'child',
    data: encodeChild({
      name,
      birthYear: 2018,
      currency,
      items: [],
      customFields: [],
      notes: null,
    } as never),
  };
}

beforeEach(() => {
  resetHarness();
  s.records = [];
  s.del.mockClear();
});

describe('useKids', () => {
  it('decodes children by name, giving a blank currency the space’s own', () => {
    s.records = [
      child('b', 'Zara'),
      child('a', 'Arjun', 'INR'),
      { id: 'x', record_kind: 'txn', data: {} },
    ];
    const list = render(() => kids.useKids('g'));
    expect(list.map((c) => c.name)).toEqual(['Arjun', 'Zara']);
    expect(list.map((c) => c.currency)).toEqual(['INR', 'USD']);
  });
  it('deleting a child removes its record', async () => {
    const writes = render(() => kids.useKidWrites('g'));
    await writes.deleteChild('a');
    expect(s.del).toHaveBeenCalledWith('a');
  });
});

describe('useDemoKnown', () => {
  it('is known once the account has a demo decision', async () => {
    const { useDemoKnown } = await import('../src/demo/useDemoActive');
    expect(render(() => useDemoKnown(null))).toBe(false);
    s.state = null;
    expect(render(() => useDemoKnown('p1'))).toBe(false);
    s.state = 'removed';
    expect(render(() => useDemoKnown('p1'))).toBe(true);
  });
});
