// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { STRINGS_BY_LANGUAGE } from '@/i18n';
import { LinkRequestsCard } from '@/components/LinkRequestsCard';
import { mount } from './covB-dom';

type Opts = { onSuccess: (v: unknown) => void; onError: (e: unknown) => void };
const env = vi.hoisted(() => ({
  mutation: () => ({
    isPending: false,
    mutate: (vars: unknown, o: Opts) => {
      env.calls.push(vars);
      if (env.fail) o.onError(new Error('boom'));
      else o.onSuccess(env.verdict);
    },
  }),
  asks: [] as unknown[],
  family: [] as unknown[],
  verdict: { ok: true } as unknown,
  fail: false,
  flush: vi.fn(async () => undefined),
  expect: vi.fn(),
  calls: [] as unknown[],
}));

vi.mock('@/data/hooks', () => ({
  useMyMemberLinks: () => ({ data: env.asks }),
  useMyFamilyInvites: () => ({ data: env.family }),
  useDecideMemberLink: env.mutation,
  useAnswerGroupInvite: env.mutation,
  useAnswerFamilyInvite: env.mutation,
}));
vi.mock('@/sync', () => ({ useSync: () => ({ flush: env.flush }) }));
vi.mock('@/lib/groupArrival', () => ({ expectGroup: env.expect }));
vi.mock('@/components/PersonAvatar', () => ({ PersonAvatar: () => null }));

const en = STRINGS_BY_LANGUAGE.en;

beforeEach(() => {
  env.asks = [];
  env.family = [];
  env.verdict = { ok: true };
  env.fail = false;
  env.calls = [];
  vi.clearAllMocks();
});

describe('LinkRequestsCard', () => {
  it('draws nothing on Home when nothing waits, and says so on its own screen', async () => {
    const home = await mount(<LinkRequestsCard />);
    expect(home.text()).toBe('');
    await home.unmount();
    const screen = await mount(<LinkRequestsCard showEmpty />);
    expect(screen.text()).toBe(en.link.empty);
    await screen.unmount();
  });

  it('accepts a member link and shows the joined note', async () => {
    env.asks = [
      { id: 'l1', kind: 'link', group_name: 'Goa', requester_name: 'Madan', ghost_name: 'Renny' },
    ];
    const m = await mount(<LinkRequestsCard />);
    expect(m.text()).toContain(en.link.cardTitle);
    expect(m.text()).toContain('Renny');
    await m.press(en.link.accept);
    expect(env.calls).toEqual([{ requestId: 'l1', accept: true }]);
    expect(m.text()).toContain('Goa');
    await m.press(en.link.notMe);
    expect(m.text()).toContain(en.link.declined);
    env.verdict = { ok: false, reason: 'NOT_PENDING' };
    await m.press(en.link.accept);
    env.fail = true;
    await m.press(en.link.accept);
    expect(m.text()).not.toContain(en.link.declined);
    await m.unmount();
  });

  it('a link with no names falls back to placeholders', async () => {
    env.asks = [{ id: 'l2', kind: 'link' }];
    const m = await mount(<LinkRequestsCard />);
    expect(m.text()).toContain(en.misc.someone);
    await m.unmount();
  });

  it('joins and declines a group invite', async () => {
    env.asks = [
      { id: 'i1', kind: 'invite', group_name: 'Flat', requester_name: 'Asha', group_type: 'home' },
      { id: 'i2', kind: 'invite' },
    ];
    const m = await mount(<LinkRequestsCard />);
    expect(m.text()).toContain(en.link.inviteTitle);
    expect(m.text()).toContain(en.extras.typeHome);
    await m.press(en.link.join);
    expect(env.calls[0]).toEqual({ requestId: 'i1', accept: true });
    await m.press(en.link.decline);
    expect(m.text()).toContain(en.link.inviteDeclined);
    env.verdict = { ok: false, reason: 'X' };
    await m.press(en.link.join);
    env.fail = true;
    await m.press(en.link.join);
    await m.unmount();
  });

  it('answers a family invite and pulls the group in on accept', async () => {
    env.family = [
      { id: 'f1', group_name: 'Home', invited_by_name: 'Amma', group_type: 'trip' },
      { id: 'f2' },
    ];
    env.verdict = { ok: true, group_id: 'g9' };
    const m = await mount(<LinkRequestsCard />);
    expect(m.text()).toContain(en.family.inviteCardTitle);
    expect(m.text()).toContain('Amma');
    await m.press(en.link.join);
    expect(env.expect).toHaveBeenCalledWith('g9');
    expect(env.flush).toHaveBeenCalledWith(['g9']);
    await m.press(en.link.decline);
    expect(m.text()).toContain(en.link.inviteDeclined);
    for (const [reason, msg] of [
      ['NOT_PENDING', en.family.inviteNotPending],
      ['NOT_FOUND', en.family.inviteNotPending],
      ['NOT_YOURS', en.family.inviteNotYours],
      ['PHONE_REQUIRED', en.family.joinNeedsPhone],
      ['REMOVED', en.family.inviteRemoved],
      ['OTHER', en.link.failed],
    ] as const) {
      env.verdict = { ok: false, reason };
      await m.press(en.link.join);
      expect(m.text()).toContain(msg);
    }
    env.fail = true;
    await m.press(en.link.join);
    await m.unmount();
  });
});
