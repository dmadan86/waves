import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MutationKind } from '@waves/core';

const s = vi.hoisted(() => ({
  mutate: vi.fn(async (..._a: unknown[]): Promise<string> => 'cid-1'),
  flush: vi.fn(async (..._a: unknown[]) => undefined),
  discard: vi.fn(async (..._a: unknown[]) => undefined),
  state: { mirror: {}, queue: [] as Record<string, unknown>[] },
  rows: [] as { id: string }[],
  members: [] as Record<string, unknown>[],
  attach: vi.fn(async (..._a: unknown[]) => undefined),
  upload: vi.fn(async (..._a: unknown[]) => undefined),
  download: vi.fn(),
  deleteFile: vi.fn(),
}));

vi.mock('@waves/core', async (orig) => ({
  ...(await orig<typeof import('@waves/core')>()),
  rowsFor: () => s.rows,
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'rnd' }));
vi.mock('expo-file-system', () => ({
  Paths: { cache: 'cache://' },
  File: Object.assign(
    function File(this: Record<string, unknown>, dir: string, name: string) {
      this.uri = `${dir}${name}`;
    },
    { downloadFileAsync: s.download },
  ),
}));
vi.mock('@/data/hooks', () => ({ useAllGroupMembers: () => s.members }));
vi.mock('@/data/companyEntries', () => ({ attachCompanyPhoto: s.attach }));
vi.mock('@/data/api', () => ({ uploadExpenseReceipt: s.upload }));
vi.mock('@/data/serialiseExpense', () => ({
  serialiseExpense: (v: Record<string, unknown>) => ({ serialised: true, ...v }),
}));
vi.mock('@/lib/auth', () => ({ useViewerId: () => 'p1' }));
vi.mock('@/sync', () => ({
  useSync: () => ({ mutate: s.mutate }),
  syncEngine: {
    flush: s.flush,
    discard: s.discard,
    getState: () => s.state,
  },
}));

const { useMoveToSpace, pickedFromUrl } = await import('../src/data/moveSpace');

const base = {
  from: { kind: 'group' as const, groupId: 'gA', id: 'e-old' },
  to: { id: 'gB', type: 'trip' } as never,
  amount: 900n,
  currency: 'INR',
  date: '2026-12-01',
  note: 'Taxi',
  category: 'transport',
  receiptUrls: async () => [] as string[],
  plan: { payerId: 'mB', participantIds: ['mB', 'mC'] },
  newId: 'e-new',
};

function fakeFile(uri: string, fail = false) {
  return {
    uri,
    base64: async () => `b64:${uri}`,
    delete: () => {
      s.deleteFile(uri);
      if (fail) throw new Error('gone');
    },
  };
}

beforeEach(() => {
  vi.useRealTimers();
  s.mutate.mockClear();
  s.mutate.mockResolvedValue('cid-1');
  s.flush.mockReset();
  s.flush.mockImplementation(async () => undefined);
  s.discard.mockClear();
  s.attach.mockClear();
  s.upload.mockClear();
  s.download.mockReset();
  s.deleteFile.mockClear();
  s.state = { mirror: {}, queue: [] };
  s.rows = [];
  s.members = [
    { id: 'mB', group_id: 'gB', profile_id: 'p1', left_at: null },
    { id: 'mC', group_id: 'gB', profile_id: 'p2', left_at: null },
    { id: 'mX', group_id: 'gB', profile_id: 'p1', left_at: '2026-01-01' },
  ];
});

describe('pickedFromUrl', () => {
  it('downloads to the cache, reads base64 and deletes the file even when delete throws', async () => {
    s.download.mockImplementation(async (_url: string, dest: { uri: string }) =>
      fakeFile(dest.uri, true),
    );
    await expect(pickedFromUrl('https://x/r.jpg')).resolves.toEqual({
      base64: 'b64:cache://move-rnd.jpg',
      mimeType: 'image/jpeg',
      uri: 'cache://move-rnd.jpg',
    });
    expect(s.deleteFile).toHaveBeenCalledWith('cache://move-rnd.jpg');
  });
});

describe('useMoveToSpace', () => {
  it('refuses when the viewer is not a member of the target', async () => {
    s.members = [];
    await expect(useMoveToSpace()(base)).rejects.toThrow('not a member');
  });

  it('creates an equal-split copy, uploads the first bill, then deletes the original', async () => {
    s.download.mockImplementation(async (_u: string, dest: { uri: string }) => fakeFile(dest.uri));
    await useMoveToSpace()({ ...base, receiptUrls: async () => ['u1', 'u2'] });
    const [kind, group, payload] = s.mutate.mock.calls[0]!;
    expect(kind).toBe(MutationKind.ExpenseCreate);
    expect(group).toBe('gB');
    expect(payload).toMatchObject({
      serialised: true,
      description: 'Taxi',
      expenseId: 'e-new',
      payers: { mB: 900n },
      participants: ['mB', 'mC'],
    });
    const shares = (payload as { expectedShares: Record<string, bigint> }).expectedShares;
    expect(shares.mB! + shares.mC!).toBe(900n);
    expect(s.upload).toHaveBeenCalledTimes(1);
    expect(s.upload).toHaveBeenCalledWith(
      expect.objectContaining({ groupId: 'gB', expenseId: 'e-new', mimeType: 'image/jpeg' }),
    );
    expect(s.mutate.mock.calls[1]).toEqual([
      MutationKind.ExpenseDelete,
      'gA',
      { expenseId: 'e-old' },
    ]);
    expect(s.flush).toHaveBeenLastCalledWith({ groupIds: ['gA', 'gB'] });
  });

  it('moves into a company as an entry with a known category, attaching every bill, then voids', async () => {
    s.download.mockImplementation(async (_u: string, dest: { uri: string }) => fakeFile(dest.uri));
    await useMoveToSpace()({
      ...base,
      from: { kind: 'company', groupId: 'cA', id: 'entry-old' },
      to: { id: 'gB', type: 'company' } as never,
      category: 'not-a-company-category',
      receiptUrls: async () => ['u1', 'u2'],
    });
    const [kind, , payload] = s.mutate.mock.calls[0]!;
    expect(kind).toBe(MutationKind.CompanyEntryCreate);
    expect(payload).toMatchObject({
      entryId: 'e-new',
      memberId: 'mB',
      entryKind: 'expense',
      data: { amount: '900', category: 'other', occurredOn: '2026-12-01', note: 'Taxi' },
    });
    expect(s.attach).toHaveBeenCalledTimes(2);
    expect(s.mutate.mock.calls[1]).toEqual([
      MutationKind.CompanyEntryVoid,
      'cA',
      { entryId: 'entry-old', reason: 'moved' },
    ]);
  });

  it('resumes when the copy already landed: no new create', async () => {
    s.rows = [{ id: 'e-new' }];
    await useMoveToSpace()(base);
    expect(s.mutate).toHaveBeenCalledTimes(1);
    expect(s.mutate.mock.calls[0]![0]).toBe(MutationKind.ExpenseDelete);
  });

  it('waits on an already queued copy instead of creating another', async () => {
    let calls = 0;
    s.state.queue = [
      { clientMutationId: 'queued-1', groupId: 'gB', payload: { expenseId: 'e-new' } },
    ];
    s.flush.mockImplementation(async () => {
      calls += 1;
      if (calls === 1) s.state.queue = [];
    });
    await useMoveToSpace()(base);
    expect(s.mutate).toHaveBeenCalledTimes(1);
    expect(s.mutate.mock.calls[0]![0]).toBe(MutationKind.ExpenseDelete);
  });

  it('discards the copy and throws when the server refused it', async () => {
    s.state.queue = [
      { clientMutationId: 'cid-1', groupId: 'gB', payload: {}, rejection: { code: 'x' } },
    ];
    await expect(useMoveToSpace()(base)).rejects.toThrow('move refused');
    expect(s.discard).toHaveBeenCalledWith('cid-1');
    expect(s.mutate).toHaveBeenCalledTimes(1);
  });

  it('does not remove the original while the copy is still queued after retries', async () => {
    vi.useFakeTimers();
    s.state.queue = [{ clientMutationId: 'cid-1', groupId: 'other', payload: {} }];
    const done = useMoveToSpace()(base).catch((e: Error) => e);
    await vi.runAllTimersAsync();
    const err = await done;
    expect((err as Error).message).toBe('copy not confirmed yet');
    expect(s.flush).toHaveBeenCalledTimes(4);
    expect(s.mutate).toHaveBeenCalledTimes(1);
  });
});
