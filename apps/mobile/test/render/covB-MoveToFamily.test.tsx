// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { STRINGS_BY_LANGUAGE } from '@/i18n';
import { MoveReceiptNotice, PendingMoveCleanup } from '@/components/MoveToFamily';
import { flushAll, mount } from './covB-dom';

type Move = Record<string, unknown> & { cmid: string };
const env = vi.hoisted(() => ({
  moves: [] as Move[],
  steps: {} as Record<string, string>,
  patches: [] as [string, unknown][],
  viewer: 'me' as string | null,
  local: true,
  base64: 'AAA' as string | null,
  url: 'https://x/p.jpg' as string | null,
  uploadFails: false,
  mutateFails: false,
  removed: [] as unknown[],
  uploads: [] as unknown[],
}));

vi.mock('@/lib/pendingMoves', () => ({
  readPendingMoves: async () => env.moves,
  moveStep: (m: Move) => env.steps[m.cmid] ?? 'idle',
  patchPendingMove: async (cmid: string, next: unknown) => {
    env.patches.push([cmid, next]);
  },
  afterCarryFailure: (m: Move) => ({ ...m, tries: 1 }),
}));
vi.mock('@/lib/auth', () => ({ useViewerId: () => env.viewer }));
vi.mock('@/sync', () => ({
  useSync: () => ({
    queue: [],
    mutate: async () => {
      if (env.mutateFails) throw new Error('x');
      return 'del-1';
    },
  }),
}));
vi.mock('@/lib/personalReceipt', () => ({
  isLocalReceiptRef: () => env.local,
  personalReceiptUrl: async () => env.url,
  removePersonalReceipt: async (...a: unknown[]) => {
    env.removed.push(a);
  },
}));
vi.mock('@/lib/personalPhotos', () => ({ readPersonalPhotoBase64: async () => env.base64 }));
vi.mock('@/lib/personalPhotosPure', () => ({ mimeForLocalRef: () => 'image/jpeg' }));
vi.mock('@/data/moveSpace', () => ({
  pickedFromUrl: async () => ({ base64: 'BBB', mimeType: 'image/png' }),
}));
vi.mock('@/data/api', () => ({
  uploadExpenseReceipt: async (a: unknown) => {
    if (env.uploadFails) throw new Error('up');
    env.uploads.push(a);
  },
}));

const en = STRINGS_BY_LANGUAGE.en;

beforeEach(() => {
  env.moves = [];
  env.steps = {};
  env.patches = [];
  env.viewer = 'me';
  env.local = true;
  env.base64 = 'AAA';
  env.url = 'https://x/p.jpg';
  env.uploadFails = false;
  env.mutateFails = false;
  env.removed = [];
  env.uploads = [];
});

async function run(): Promise<void> {
  const m = await mount(<PendingMoveCleanup />);
  await flushAll(10);
  expect(m.text()).toBe('');
  await m.unmount();
}

describe('PendingMoveCleanup', () => {
  it('drops, finishes, carries and deletes each move by its step', async () => {
    env.moves = [
      { cmid: 'a' },
      { cmid: 'b', receiptKey: 'k', carried: true },
      { cmid: 'c', receiptKey: 'local:1', groupId: 'g', expenseId: 'e' },
      { cmid: 'd', personalId: 'p' },
      { cmid: 'e' },
    ];
    env.steps = { a: 'drop', b: 'finish', c: 'carry', d: 'delete', e: 'idle' };
    await run();
    expect(env.patches).toEqual([
      ['a', null],
      ['b', null],
      ['c', { ...env.moves[2], carried: true }],
      ['d', { ...env.moves[3], deleteCmid: 'del-1' }],
    ]);
    expect(env.removed).toEqual([['me', 'k']]);
    expect(env.uploads[0]).toMatchObject({ base64: 'AAA', mimeType: 'image/jpeg' });
  });

  it('carries a server photo, and parks a failed carry', async () => {
    env.local = false;
    env.moves = [{ cmid: 'c', receiptKey: 'remote', groupId: 'g', expenseId: 'e' }];
    env.steps = { c: 'carry' };
    await run();
    expect(env.uploads[0]).toMatchObject({ base64: 'BBB', mimeType: 'image/png' });

    for (const setup of [
      () => (env.moves = [{ cmid: 'c' }]),
      () => {
        env.moves = [{ cmid: 'c', groupId: 'g', expenseId: 'e' }];
        env.url = null;
      },
      () => {
        env.local = true;
        env.base64 = null;
      },
      () => {
        env.base64 = 'A';
        env.uploadFails = true;
      },
    ]) {
      env.patches = [];
      setup();
      await run();
      expect(env.patches).toEqual([['c', { ...env.moves[0], tries: 1 }]]);
    }
  });

  it('a failed delete is retried later; no viewer, no delete', async () => {
    env.moves = [{ cmid: 'd', personalId: 'p' }];
    env.steps = { d: 'delete' };
    env.mutateFails = true;
    await run();
    expect(env.patches).toEqual([]);
    env.viewer = null;
    env.mutateFails = false;
    await run();
    expect(env.patches).toEqual([]);
  });
});

describe('MoveReceiptNotice', () => {
  it('is empty with no failed move', async () => {
    env.moves = [{ cmid: 'x', personalId: 'p', failed: false }];
    const m = await mount(<MoveReceiptNotice personalId="p" />);
    expect(m.text()).toBe('');
    await m.unmount();
  });

  it('retries the carry or moves without the photo', async () => {
    const move = { cmid: 'x', personalId: 'p', failed: true, tries: 3 };
    env.moves = [move];
    const m = await mount(<MoveReceiptNotice personalId="p" />);
    expect(m.text()).toContain(en.household.moveReceiptFailed);
    await m.pressText(en.household.moveReceiptRetry);
    expect(env.patches).toEqual([['x', { ...move, failed: false, tries: 0, nextAt: 0 }]]);
    expect(m.text()).toBe('');
    await m.unmount();

    env.patches = [];
    const m2 = await mount(<MoveReceiptNotice personalId="p" />);
    await m2.pressText(en.household.moveWithoutReceipt);
    expect(env.patches).toEqual([['x', { ...move, failed: false, carried: true }]]);
    await m2.unmount();
  });
});
