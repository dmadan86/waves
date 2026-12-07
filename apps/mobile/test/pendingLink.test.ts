import { beforeEach, describe, expect, it } from 'vitest';

import {
  MAX_HEARD_CHARS,
  FILED_REPLAY_TTL_MS,
  markLinkFiled,
  markLinkHandled,
  parseResumableLink,
  pendingLink,
  PENDING_LINK_TTL_MS,
  PLAIN_LINK_TTL_MS,
  resetPendingLink,
  stashLink,
} from '@/lib/pendingLink';

const memoryStore = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
  };
};

describe('parseResumableLink', () => {
  it('reads a widget sentence, keyed by its nonce', () => {
    const p = parseResumableLink('waves:///voice?heard=500%20for%20lunch&hn=123');
    expect(p).toEqual({ path: '/voice?heard=500+for+lunch&hn=123', base: 'voice', key: '123' });
  });
  it('keys a sentence with no nonce by the sentence', () => {
    expect(parseResumableLink('/voice?heard=hello%20there')?.key).toBe('hello there');
  });
  it('keeps bare voice and capture links, which land the app-icon shortcuts', () => {
    expect(parseResumableLink('waves:///voice')?.base).toBe('voice');
    expect(parseResumableLink('waves:///capture?category=food')?.base).toBe('capture');
  });
  it('keeps an invite only when it carries a token', () => {
    expect(parseResumableLink('/join?token=abc')).toMatchObject({ base: 'join', key: 'abc' });
    expect(parseResumableLink('/join')).toBeNull();
  });
  it('replays only allowlisted targets and params', () => {
    expect(
      parseResumableLink('waves:///voice?heard=a%20b&hn=1&resume=/settings&evil=1')?.path,
    ).toBe('/voice?heard=a+b&hn=1');
    expect(parseResumableLink('waves:///capture?category=food&x=1&scan=5')?.path).toBe(
      '/capture?scan=5&category=food',
    );
    expect(parseResumableLink('waves:///settings/backup')).toBeNull();
    expect(parseResumableLink('waves:///voice/../settings')).toBeNull();
    expect(parseResumableLink('https://voice/voice?heard=a%20b')).toBeNull();
    expect(parseResumableLink('/join?token=a/../b')).toBeNull();
    expect(parseResumableLink('/voice?heard=a&hn=../x')?.path).toBe('/voice?heard=a');
  });
  it('truncates a very long sentence', () => {
    const p = parseResumableLink(`/voice?heard=${'x'.repeat(5000)}&hn=1`);
    expect(new URLSearchParams(p!.path.split('?')[1]).get('heard')).toHaveLength(MAX_HEARD_CHARS);
  });
  it('ignores everything else', () => {
    expect(parseResumableLink('waves:///settings/lock')).toBeNull();
    expect(parseResumableLink('waves://auth?code=1')).toBeNull();
    expect(parseResumableLink('')).toBeNull();
  });
});

describe('stash and replay', () => {
  beforeEach(() => resetPendingLink());

  it('writes the link down before anything can route it, and finds it again', async () => {
    const store = memoryStore();
    await stashLink(store, 'waves:///voice?heard=600%20for%20tea&hn=9', 1000);
    expect(store.data.size).toBe(1);
    expect(await pendingLink(store, 2000)).toMatchObject({ base: 'voice', key: '9' });
  });

  it('survives a process restart (storage only)', async () => {
    const store = memoryStore();
    await stashLink(store, '/voice?heard=hi%20there&hn=1', 1000);
    resetPendingLink();
    expect((await pendingLink(store, 1500))?.path).toBe('/voice?heard=hi+there&hn=1');
  });

  it('stops once handled, and never replays a handled one after a restart', async () => {
    const store = memoryStore();
    await stashLink(store, '/voice?heard=hi%20there&hn=1', 1000);
    await markLinkHandled(store, '1');
    expect(await pendingLink(store, 1100)).toBeNull();
    resetPendingLink();
    expect(await pendingLink(store, 1100)).toBeNull();
  });

  it('replays an allowed link exactly once, and a newer tap replaces an unhandled older one', async () => {
    const store = memoryStore();
    await stashLink(store, '/voice?heard=a%20b&hn=1', 1000);
    await stashLink(store, '/voice?heard=a%20b&hn=1', 1001);
    await stashLink(store, '/voice?heard=c%20d&hn=2', 1002);
    expect((await pendingLink(store, 1100))?.key).toBe('2');
    await markLinkHandled(store, '2');
    expect(await pendingLink(store, 1200)).toBeNull();
  });

  it('a different tap is a new pending link', async () => {
    const store = memoryStore();
    await stashLink(store, '/voice?heard=a%20b&hn=1', 1000);
    await markLinkHandled(store, '1');
    await stashLink(store, '/voice?heard=c%20d&hn=2', 2000);
    expect((await pendingLink(store, 2100))?.key).toBe('2');
  });

  it('lets a plain link lapse after two minutes but keeps a sentence', async () => {
    const store = memoryStore();
    await stashLink(store, '/voice', 1000);
    expect(await pendingLink(store, 1000 + PLAIN_LINK_TTL_MS + 1)).toBeNull();
    resetPendingLink();
    await stashLink(store, '/voice?heard=a%20b&hn=1', 1000);
    expect(await pendingLink(store, 1000 + PLAIN_LINK_TTL_MS + 1)).not.toBeNull();
  });

  it('remembers the draft a sentence was filed as, so a replay reuses it', async () => {
    const store = memoryStore();
    await stashLink(store, '/voice?heard=a%20b&hn=1', 1000);
    await markLinkFiled(store, '1', 'draft-1', 2000);
    resetPendingLink();
    expect(await pendingLink(store, 3000)).toMatchObject({ key: '1', draftId: 'draft-1' });
    // Re-delivery of the same tap never starts over, so the draft id survives.
    await stashLink(store, '/voice?heard=a%20b&hn=1', 3500);
    expect((await pendingLink(store, 3600))?.draftId).toBe('draft-1');
  });

  it('replays a filed sentence only for a few minutes', async () => {
    const store = memoryStore();
    await stashLink(store, '/voice?heard=a%20b&hn=1', 1000);
    await markLinkFiled(store, '1', 'draft-1', 2000);
    expect(await pendingLink(store, 2000 + FILED_REPLAY_TTL_MS + 1)).toBeNull();
  });

  it('drops a day-old tap', async () => {
    const store = memoryStore();
    await stashLink(store, '/voice?heard=a%20b&hn=1', 1000);
    expect(await pendingLink(store, 1000 + PENDING_LINK_TTL_MS + 1)).toBeNull();
  });

  it('keeps working when storage throws', async () => {
    const broken = {
      getItem: async () => {
        throw new Error('no');
      },
      setItem: async () => {
        throw new Error('no');
      },
    };
    await stashLink(broken, '/voice?heard=a%20b&hn=1', 1000);
    expect((await pendingLink(broken, 1100))?.key).toBe('1');
  });
});
