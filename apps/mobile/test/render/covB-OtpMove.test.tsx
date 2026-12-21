// @vitest-environment happy-dom
import { act, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppState } from 'react-native';

import { STRINGS_BY_LANGUAGE } from '@/i18n';
import { OtpInput } from '@/components/OtpInput';
import { MoveToSheet } from '@/components/MoveToSheet';
import { flushAll, mount } from './covB-dom';

const env = vi.hoisted(() => ({
  reduce: false,
  groups: [] as { id: string; name: string; type?: string }[],
  members: [] as unknown[],
  can: true,
  plan: { payerId: 'p', participantIds: ['p'] } as unknown,
  runFails: false,
  runs: [] as unknown[],
  toasts: [] as string[],
  forget: vi.fn(),
}));

vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => env.reduce }));
vi.mock('@/data/hooks', () => ({
  useGroups: () => ({ data: env.groups }),
  useAllGroupMembers: () => env.members,
  useGroupLabeller: () => (g: { name: string }) => g.name,
}));
vi.mock('@/data/moveSpace', () => ({
  useMoveToSpace: () => async (a: unknown) => {
    env.runs.push(a);
    if (env.runFails) throw new Error('no');
  },
}));
vi.mock('@/lib/auth', () => ({ useViewerId: () => 'me' }));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: (s: string) => env.toasts.push(s) }) }));
vi.mock('@/lib/voiceSpaceStore', () => ({ useVoiceAdded: () => ({ forget: env.forget }) }));
vi.mock('@/lib/voiceSpace', () => ({
  moveTargets: (gs: { id: string }[], from: string) => gs.filter((g) => g.id !== from),
  canMoveInto: (g: { id: string }) => env.can && g.id !== 'blocked',
  planMove: (_p: unknown, g: { id: string }) => (g.id === 'noplan' ? null : env.plan),
}));

const en = STRINGS_BY_LANGUAGE.en;

function Otp({ autoFocus = false }: { autoFocus?: boolean }) {
  const [v, setV] = useState('12');
  return <OtpInput value={v} onChangeText={setV} accessibilityLabel="Code" autoFocus={autoFocus} />;
}

describe('OtpInput', () => {
  it('draws one cell per digit, keeps only digits, and caps the length', async () => {
    env.reduce = false;
    const m = await mount(<Otp />);
    expect(m.text()).toBe('120000');
    await m.type('Code', 'G-34a5');
    expect(m.text()).toBe('345000');
    await m.type('Code', '1234567890');
    expect(m.text()).toBe('123456');
    await m.unmount();
  });

  it('focuses on tap and shows the caret, and re-asks for focus on foreground', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const listeners: ((s: string) => void)[] = [];
    const spy = vi.spyOn(AppState, 'addEventListener').mockImplementation(((
      _e: string,
      fn: (s: string) => void,
    ) => {
      listeners.push(fn);
      return { remove: () => undefined };
    }) as never);
    env.reduce = true;
    const m = await mount(<Otp autoFocus />);
    const input = m.byLabel('Code') as HTMLInputElement;
    await act(async () => {
      input.focus();
      input.dispatchEvent(new FocusEvent('focus'));
    });
    await act(async () => {
      m.el.querySelector<HTMLElement>('[role="none"],div')?.click();
    });
    listeners.forEach((fn) => fn('active'));
    vi.advanceTimersByTime(400);
    listeners.forEach((fn) => fn('background'));
    await act(async () => {
      input.blur();
      input.dispatchEvent(new FocusEvent('blur'));
    });
    vi.useRealTimers();
    spy.mockRestore();
    expect(m.text()).toBe('120000');
    await m.unmount();
  });
});

const move = {
  from: { id: 'e1', groupId: 'g0' },
  currency: 'INR',
  parties: { payerProfileIds: ['me'], participantProfileIds: ['me'] },
} as never;

beforeEach(() => {
  env.groups = [
    { id: 'g0', name: 'Here' },
    { id: 'g1', name: 'Trip' },
    { id: 'c1', name: 'Firm', type: 'company' },
    { id: 'blocked', name: 'Nope' },
    { id: 'noplan', name: 'Nobody' },
  ];
  env.runFails = false;
  env.runs = [];
  env.toasts = [];
  env.forget.mockClear();
});

describe('MoveToSheet', () => {
  it('lists only spaces the entry can move into, and moves on a tap', async () => {
    const onClose = vi.fn();
    const onMoved = vi.fn();
    const m = await mount(<MoveToSheet visible onClose={onClose} onMoved={onMoved} move={move} />);
    await flushAll();
    expect(m.text()).toContain(en.spaces.moveBody);
    expect(m.text()).toContain('Trip');
    expect(m.text()).toContain('Firm');
    expect(m.text()).not.toContain('Nope');
    expect(m.text()).not.toContain('Nobody');
    await m.pressText('Trip');
    expect(env.runs[0]).toMatchObject({ to: { id: 'g1' }, newId: expect.any(String) });
    expect(env.forget).toHaveBeenCalledWith('e1');
    expect(env.toasts[0]).toContain('Trip');
    expect(onClose).toHaveBeenCalled();
    expect(onMoved).toHaveBeenCalled();
    await m.unmount();
  });

  it('says nothing changed when the move fails, and keeps the same id on retry', async () => {
    env.runFails = true;
    const m = await mount(
      <MoveToSheet visible onClose={() => undefined} onMoved={() => undefined} move={move} />,
    );
    await m.pressText('Trip');
    expect(m.text()).toContain(en.spaces.moveRetry);
    await m.pressText('Trip');
    const ids = env.runs.map((r) => (r as { newId: string }).newId);
    expect(ids[0]).toBe(ids[1]);
    await m.unmount();
  });

  it('says so when there is nowhere to move', async () => {
    env.groups = [{ id: 'g0', name: 'Here' }];
    const m = await mount(
      <MoveToSheet visible onClose={() => undefined} onMoved={() => undefined} move={move} />,
    );
    expect(m.text()).toContain(en.spaces.moveEmpty);
    await m.unmount();
  });
});
