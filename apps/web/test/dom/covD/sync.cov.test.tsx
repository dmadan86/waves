import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/** A plain stub, not vi.fn: a vi.fn switched to throwing leaks the throw in vitest 4. */
let impl: (...a: unknown[]) => unknown = () => undefined;
const once: unknown[] = [];
const calls: unknown[][] = [];
const invoke = {
  mockResolvedValue: (v: unknown) => {
    impl = async () => v;
  },
  mockResolvedValueOnce(v: unknown) {
    once.push(v);
    return invoke;
  },
  mockImplementation: (f: (...a: unknown[]) => unknown) => {
    impl = f;
  },
  mockReset: () => {
    impl = () => undefined;
    once.length = 0;
    calls.length = 0;
  },
  mock: { calls },
};
vi.mock('@/lib/waves', () => ({
  supabase: {
    functions: {
      invoke: async (...a: unknown[]) => {
        calls.push(a);
        return once.length ? once.shift() : impl(...a);
      },
    },
  },
  waves: {},
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ profileId: null }) }));

type Mod = typeof import('../../../src/lib/sync');
let s: Mod;
beforeAll(async () => {
  s = await import('../../../src/lib/sync');
});
beforeEach(() => invoke.mockReset());

const group = (id: string, seq: number) => ({
  table: 'groups',
  groupId: id,
  seq,
  row: { id, name: id },
});
const expense = (id: string, groupId: string, seq: number) => ({
  table: 'expenses',
  groupId,
  seq,
  row: { id, group_id: groupId },
});
const answer = (data: Record<string, unknown>) => ({ data, error: null });

describe('postSync', () => {
  it('fills missing arrays and sends the web device id', async () => {
    invoke.mockResolvedValue(answer({}));
    const out = await s.postSync({ g1: 3 });
    expect(out).toMatchObject({ outcomes: [], changes: [], cursors: {} });
    expect((calls[0]![1] as { body: Record<string, unknown> }).body).toMatchObject({
      deviceId: 'web',
      cursors: { g1: 3 },
    });
  });

  it('throws the server message from a JSON refusal body, or the error message', async () => {
    invoke.mockResolvedValue({
      data: null,
      error: Object.assign(new Error('raw'), {
        context: new Response(JSON.stringify({ message: 'No access', code: 'FORBIDDEN' })),
      }),
    });
    await expect(s.postSync({})).rejects.toMatchObject({ message: 'No access', code: 'FORBIDDEN' });
    invoke.mockResolvedValue({
      data: null,
      error: Object.assign(new Error('raw'), { context: new Response('not json') }),
    });
    await expect(s.postSync({})).rejects.toMatchObject({ message: 'raw' });
    invoke.mockResolvedValue({ data: null, error: { nothing: true } });
    await expect(s.postSync({})).rejects.toMatchObject({ message: 'Sync failed' });
  });
});

describe('pull', () => {
  it('pages until hasMore is false and keeps the server cursors', async () => {
    invoke
      .mockResolvedValueOnce(
        answer({ changes: [group('g1', 1)], cursors: { g1: 1 }, hasMore: true }),
      )
      .mockResolvedValueOnce(answer({ changes: [expense('e1', 'g1', 2)], cursors: { g1: 2 } }));
    const mirror = await s.pull();
    expect(calls).toHaveLength(2);
    expect(mirror.cursors.g1).toBe(2);
    expect(Object.keys(mirror.tables.groups ?? {})).toEqual(['g1']);
    expect(Object.keys(mirror.tables.expenses ?? {})).toEqual(['e1']);
  });

  it('refuses a page that does not advance', async () => {
    invoke.mockResolvedValue(answer({ changes: [], cursors: {}, hasMore: true }));
    await expect(s.pull()).rejects.toThrow('Sync did not advance');
  });

  it('drops every row of a group the server no longer lists', async () => {
    invoke.mockResolvedValue(
      answer({
        changes: [group('g1', 1), group('g2', 1), expense('e1', 'g1', 2), expense('e2', 'g2', 2)],
        cursors: { g1: 2, g2: 2 },
        memberOf: ['g1'],
        companyVisible: {},
      }),
    );
    const mirror = await s.pull();
    expect(Object.keys(mirror.tables.groups ?? {})).toEqual(['g1']);
    expect(Object.keys(mirror.tables.expenses ?? {})).toEqual(['e1']);
  });

  it('keeps everything when memberOf lists every group', async () => {
    invoke.mockResolvedValue(
      answer({ changes: [group('g1', 1)], cursors: { g1: 1 }, memberOf: ['g1'] }),
    );
    const mirror = await s.pull();
    expect(Object.keys(mirror.tables.groups ?? {})).toEqual(['g1']);
  });
});

type Sent = { clientMutationId: string };
/** Answer each call from what it sent. */
const respond = (make: (sent: Sent[]) => Record<string, unknown>) =>
  invoke.mockImplementation(async (_name: unknown, options: unknown) => {
    const sent = ((options as { body?: { mutations?: Sent[] } })?.body?.mutations ?? []) as Sent[];
    return answer(make(sent));
  });

describe('send', () => {
  it('folds in an applied write', async () => {
    respond((sent) => ({
      outcomes: sent.map((m) => ({ clientMutationId: m.clientMutationId, status: 'applied' })),
      changes: [group('g1', 1)],
      cursors: { g1: 1 },
    }));
    const mirror = await s.send(await emptyMirror(), 'group.update' as never, 'g1', { a: 1 });
    expect(mirror.tables.groups?.g1).toBeTruthy();
    const sent = (calls[0]![1] as { body: { mutations: unknown[] } }).body.mutations[0];
    expect(sent).toMatchObject({ kind: 'group.update', groupId: 'g1', payload: { a: 1 } });
  });

  it('throws a rejection with its code after folding the rest', async () => {
    respond((sent) => ({
      outcomes: sent.map((m) => ({
        clientMutationId: m.clientMutationId,
        status: 'rejected',
        code: 'NOPE',
        message: 'Not allowed',
      })),
      changes: [group('g9', 1)],
      cursors: { g9: 1 },
    }));
    const folded = vi.fn();
    await expect(
      s.send(await emptyMirror(), 'group.update' as never, 'g1', {}, folded),
    ).rejects.toMatchObject({ message: 'Not allowed', code: 'NOPE' });
    expect(folded.mock.calls[0]![0].tables.groups.g9).toBeTruthy();

    respond((sent) => ({
      outcomes: sent.map((m) => ({ clientMutationId: m.clientMutationId, status: 'rejected' })),
    }));
    await expect(
      s.send(await emptyMirror(), 'group.update' as never, 'g1', {}),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('keeps an applied write when the follow-up page fails', async () => {
    let n = 0;
    invoke.mockImplementation(async (_name: unknown, options: unknown) => {
      n += 1;
      if (n > 1) throw new Error('offline');
      const sent = (options as { body: { mutations: Sent[] } }).body.mutations;
      return answer({
        outcomes: [{ clientMutationId: sent[0]!.clientMutationId, status: 'applied' }],
        changes: [group('g1', 1)],
        cursors: { g1: 1 },
        hasMore: true,
      });
    });
    const mirror = await s.send(await emptyMirror(), 'group.update' as never, 'g1', {});
    expect(mirror.tables.groups?.g1).toBeTruthy();
  });
});

async function emptyMirror() {
  const { emptyMirror: empty } = await import('@waves/core');
  return empty();
}

describe('useSync', () => {
  it('throws outside its provider', async () => {
    const { renderToString } = await import('react-dom/server');
    function Probe() {
      s.useSync();
      return null;
    }
    expect(() => renderToString(<Probe />)).toThrow('useSync must be used inside SyncProvider');
  });
});
