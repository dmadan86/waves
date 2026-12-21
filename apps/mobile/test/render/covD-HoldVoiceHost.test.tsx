// @vitest-environment happy-dom
import Module from 'node:module';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HoldVoiceHost } from '@/components/voice/HoldVoiceHost';
import type { HoldRecorderProps } from '@/components/voice/HoldRecorder';

import { flush, mount, type Mounted } from './covD-mount';
import { clearBody, en } from './covD-F1-util';

// The host requires its recorder only on a phone; answer "android" to that one
// module-level check (and to nothing else, so react-native-web stays web).
await vi.hoisted(async () => {
  const rnw = (await import('react-native-web')) as unknown as { Platform: object };
  Object.defineProperty(rnw.Platform, 'OS', {
    configurable: true,
    get: () => (new Error().stack?.includes('HoldVoiceHost') ? 'android' : 'web'),
  });
  // Its guarded require('./HoldRecorder') is Node's own require: teach it to load
  // that .tsx as a recorder stand-in that hands its props to the test.
  const nodeModule = (await import('node:module')).default as unknown as {
    _extensions: Record<string, (mod: { exports: unknown }, filename: string) => void>;
  };
  nodeModule._extensions['.tsx'] = (mod) => {
    mod.exports = {
      HoldRecorder: (p: unknown) => {
        (globalThis as { __holdRec?: unknown }).__holdRec = p;
        return null;
      },
    };
  };
});

const s = vi.hoisted(() => ({
  agentOn: false,
  streams: false,
  push: vi.fn(),
}));

vi.mock('@/data/hooks', () => ({
  useGroup: (id: string) => ({
    members: {
      data: id
        ? [
            { id: 'm1', profile_id: 'v1', profile: { display_name: 'Me' } },
            { id: 'm2', profile_id: 'p2', profile: { display_name: 'Ravi' } },
          ]
        : [],
    },
    group: { data: null },
  }),
  useVoiceAgentStatus: () => ({ enabled: s.agentOn }),
}));
vi.mock('@/lib/auth', () => ({ useViewerId: () => 'v1' }));
vi.mock('@/lib/clearance', () => ({ useBottomClearance: () => 0 }));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => false }));
vi.mock('@/lib/useVoiceRouting', () => ({ useVoiceStreamsToCloud: () => s.streams }));
vi.mock('@/lib/voiceConsentStore', () => ({ useVoiceConsent: () => ({ state: 'granted' }) }));
vi.mock('@/lib/voiceNameStore', () => ({
  useVoiceNameMemory: () => ({ v: 1, corrections: [], aliases: [] }),
}));
vi.mock('@/lib/voiceSpaceStore', () => ({
  useOpenSpaces: () => ({ ids: new Set(['g1']) }),
  useVoiceDefaultSpace: () => ({ defaultId: null }),
}));
vi.mock('@/lib/navigation', () => ({ router: { push: s.push } }));

const rec = () => (globalThis as { __holdRec?: HoldRecorderProps | null }).__holdRec!;
const onFinished = vi.fn();
let m: Mounted;

async function speak(
  heard: string,
  where: { groupId: string | null; personal: boolean } = { groupId: 'g1', personal: false },
) {
  m = await mount(<HoldVoiceHost mode="down" {...where} onFinished={onFinished} />);
  expect(rec()).not.toBeNull();
  await m.rerender(<HoldVoiceHost mode="send" {...where} onFinished={onFinished} />);
  rec().onDone(heard, []);
  await m.rerender(<HoldVoiceHost mode="off" {...where} onFinished={onFinished} />);
  await flush(4);
}

beforeEach(() => {
  (globalThis as { __holdRec?: unknown }).__holdRec = null;
  s.agentOn = false;
  s.streams = false;
  s.push.mockClear();
  onFinished.mockClear();
});
afterAll(() => {
  delete (Module as unknown as { _extensions: Record<string, unknown> })._extensions['.tsx'];
});
afterEach(async () => {
  await m?.unmount();
  clearBody();
});

describe('HoldVoiceHost', () => {
  it('shows the live card while held: clock, words, slide to cancel', async () => {
    m = await mount(
      <HoldVoiceHost mode="down" groupId="g1" personal={false} onFinished={onFinished} />,
    );
    expect(m.text()).toContain(en.voice.slideToCancel);
    expect(m.text()).toContain('0:00');
    expect(m.text()).toContain('…');
    rec().onWords('coffee forty');
    rec().onLevel?.(0.4);
    rec().onDiag?.({ engine: 'phone' } as never);
    await flush(1);
    expect(m.text()).toContain('coffee');
    expect(rec().hints).toEqual(expect.arrayContaining(['Ravi']));
  });

  it('every heard sentence goes to the editable review, and nothing is left on screen', async () => {
    await speak('coffee 40');
    expect(onFinished).toHaveBeenCalled();
    expect(s.push).toHaveBeenCalledTimes(1);
    expect(s.push).toHaveBeenCalledWith(
      expect.objectContaining({
        pathname: '/voice',
        params: expect.objectContaining({
          group: 'g1',
          heard: 'coffee 40',
          hn: expect.any(String),
        }),
      }),
    );
    expect(m.text()).toBe('');
  });

  it('a personal launch reviews as personal', async () => {
    await speak('  lunch 120 ', { groupId: null, personal: true });
    expect(s.push).toHaveBeenCalledWith(
      expect.objectContaining({
        pathname: '/voice',
        params: expect.objectContaining({ scope: 'personal', heard: 'lunch 120' }),
      }),
    );
  });

  it('a sentence not worth filing does nothing', async () => {
    await speak('   ');
    expect(onFinished).toHaveBeenCalled();
    expect(s.push).not.toHaveBeenCalled();
  });

  it('streams to the cloud recogniser only when the agent is on', async () => {
    m = await mount(
      <HoldVoiceHost mode="down" groupId="g1" personal={false} onFinished={onFinished} />,
    );
    expect(rec().cloud).toBeNull();
    await m.unmount();
    s.agentOn = true;
    s.streams = true;
    m = await mount(
      <HoldVoiceHost mode="down" groupId="g1" personal={false} onFinished={onFinished} />,
    );
    expect(rec().cloud).toEqual(
      expect.objectContaining({ groupId: 'g1', personal: false, batch: true }),
    );
  });
});
