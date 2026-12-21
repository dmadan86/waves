// @vitest-environment happy-dom
import Module from 'node:module';
import { act } from 'react';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HoldVoiceHost } from '@/components/voice/HoldVoiceHost';
import type { HoldRecorderProps } from '@/components/voice/HoldRecorder';

import { flush, mount, type Mounted } from './covD-mount';
import { clearBody, en, tap } from './covD-F1-util';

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
  decision: 'review' as 'review' | 'no-expense',
  landing: { kind: 'later' } as { kind: string; groupId?: string },
  cleanCards: false,
  confident: false,
  agentOn: false,
  streams: false,
  agentResult: { kind: 'ok', response: {} } as { kind: string; response?: unknown },
  plan: { answer: null, clarify: null, cards: [] } as Record<string, unknown>,
  mutate: vi.fn(async (..._a: unknown[]) => undefined),
  createCapture: vi.fn(async (_: unknown) => undefined),
  deleteCapture: vi.fn(async (_: unknown) => undefined),
  upsertPersonal: vi.fn(async (_: unknown) => undefined),
  deletePersonal: vi.fn(async (_: unknown) => undefined),
  mark: vi.fn(),
  forget: vi.fn(),
  push: vi.fn(),
  send: vi.fn(),
  meter: vi.fn(async () => undefined),
}));

vi.mock('@/components/VoiceAgentPanel', () => ({
  agentText: () => ({}),
  useAgentLocalData: () => ({
    groups: [
      {
        id: 'g1',
        name: 'Flat',
        currency: 'INR',
        members: [
          { id: 'm1', name: 'Me', isViewer: true },
          { id: 'm2', name: 'Ravi', isViewer: false },
        ],
      },
    ],
  }),
}));
vi.mock('@/data/hooks', () => ({
  useDeleteCapture: () => ({ mutateAsync: s.deleteCapture }),
  useCreateCapture: () => ({ mutateAsync: s.createCapture }),
  useExpenseGroups: () => ({
    data: [
      { id: 'g1', name: 'Flat', default_currency: 'INR', type: 'trip' },
      { id: 'co', name: 'Shop', default_currency: 'INR', type: 'company' },
    ],
  }),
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
vi.mock('@/data/personal', () => ({
  useDeletePersonalRecord: () => ({ mutateAsync: s.deletePersonal }),
  useUpsertPersonalRecord: () => ({ mutateAsync: s.upsertPersonal }),
}));
vi.mock('@/lib/auth', () => ({ useViewerId: () => 'v1' }));
vi.mock('@/lib/clearance', () => ({ useBottomClearance: () => 0 }));
vi.mock('@/lib/currency', () => ({ useDefaultCurrency: () => 'INR' }));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => false }));
vi.mock('@/lib/useVoiceRouting', () => ({ useVoiceStreamsToCloud: () => s.streams }));
vi.mock('@/lib/voiceConsentStore', () => ({ useVoiceConsent: () => ({ state: 'granted' }) }));
vi.mock('@/lib/voiceNameStore', () => ({
  useVoiceNameMemory: () => ({ v: 1, corrections: [], aliases: [] }),
}));
vi.mock('@/lib/voiceSpaceStore', () => ({
  useOpenSpaces: () => ({ ids: new Set(['g1']) }),
  useVoiceAdded: () => ({ mark: s.mark, forget: s.forget }),
  useVoiceDefaultSpace: () => ({ defaultId: null }),
}));
vi.mock('@/sync', () => ({ useSync: () => ({ mutate: s.mutate }) }));
vi.mock('@/lib/navigation', () => ({ router: { push: s.push } }));
vi.mock('@/lib/voiceReviewDecision', () => ({ voiceSaveDecision: () => s.decision }));
vi.mock('@/lib/holdVoicePure', async (orig) => ({
  ...(await orig<typeof import('@/lib/holdVoicePure')>()),
  holdLanding: () => s.landing,
  agentAddsAtOnce: () => s.cleanCards,
}));
vi.mock('@/lib/voiceFastPath', async (orig) => ({
  ...(await orig<typeof import('@/lib/voiceFastPath')>()),
  localParseIsConfident: () => s.confident,
}));
vi.mock('@/lib/voiceAgent', () => ({
  sendVoiceTranscript: async (a: unknown) => {
    s.send(a);
    return s.agentResult;
  },
  meterVoiceCommand: s.meter,
}));
vi.mock('@/lib/voiceAgentPlan', () => ({
  planVoiceAgentActions: () => s.plan,
  personalWriteFromAction: (a: unknown) => a,
  expenseWriteFromAction: (
    a: { description: string; amountMinor: string; currency: string; groupId: string },
    g: unknown,
    id: string,
    date: string,
  ) =>
    g
      ? {
          expenseId: id,
          description: a.description,
          category: null,
          expenseDate: date,
          currency: a.currency,
          amount: BigInt(a.amountMinor),
          splitParams: { kind: 'equal' },
          participants: ['m1'],
          payers: { m1: BigInt(a.amountMinor) },
          expectedShares: { m1: a.amountMinor },
        }
      : null,
}));

const rec = () => (globalThis as { __holdRec?: HoldRecorderProps | null }).__holdRec!;
const onFinished = vi.fn();
let m: Mounted;

async function pressFirstButton() {
  const b = m.el.querySelector<HTMLElement>('[role="button"]');
  expect(b).not.toBeNull();
  await act(async () => b!.click());
  await flush(2);
}

async function speak(heard: string, alternatives: string[] = []) {
  m = await mount(
    <HoldVoiceHost mode="down" groupId="g1" personal={false} onFinished={onFinished} />,
  );
  expect(rec()).not.toBeNull();
  await m.rerender(
    <HoldVoiceHost mode="send" groupId="g1" personal={false} onFinished={onFinished} />,
  );
  rec().onDone(heard, alternatives);
  await m.rerender(
    <HoldVoiceHost mode="off" groupId="g1" personal={false} onFinished={onFinished} />,
  );
  await flush(4);
}

beforeEach(() => {
  (globalThis as { __holdRec?: unknown }).__holdRec = null;
  s.decision = 'no-expense';
  s.landing = { kind: 'group', groupId: 'g1' };
  s.cleanCards = false;
  s.confident = false;
  s.agentOn = false;
  s.streams = false;
  s.agentResult = { kind: 'ok', response: {} };
  s.plan = { answer: null, clarify: null, cards: [] };
  for (const f of [
    s.mutate,
    s.createCapture,
    s.deleteCapture,
    s.upsertPersonal,
    s.deletePersonal,
    s.push,
    s.send,
    s.meter,
    s.mark,
    s.forget,
    onFinished,
  ])
    f.mockClear();
  s.mutate.mockImplementation(async () => undefined);
  s.deleteCapture.mockImplementation(async () => undefined);
});
afterAll(() => {
  delete (Module as unknown as { _extensions: Record<string, unknown> })._extensions['.tsx'];
});
afterEach(async () => {
  await m?.unmount();
  clearBody();
});

describe('HoldVoiceHost', () => {
  it('shows the live pill while held: clock, words, slide to cancel', async () => {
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

  it('every heard sentence goes to the editable review (the real decision)', async () => {
    s.decision = 'review';
    await speak('coffee 40');
    expect(onFinished).toHaveBeenCalled();
    expect(s.push).toHaveBeenCalledWith(
      expect.objectContaining({
        pathname: '/voice',
        params: expect.objectContaining({ group: 'g1', heard: 'coffee 40' }),
      }),
    );
    expect(s.createCapture).not.toHaveBeenCalled();
    expect(m.text()).toBe('');
  });

  it('a sentence not worth filing does nothing', async () => {
    await speak('   ');
    expect(s.createCapture).not.toHaveBeenCalled();
    expect(s.push).not.toHaveBeenCalled();
  });

  it('adds a clear group expense, opens it, and undoes it', async () => {
    await speak('coffee 40');
    expect(s.createCapture).toHaveBeenCalled();
    expect(s.mutate).toHaveBeenCalledWith('expense.create', 'g1', expect.anything());
    expect(s.mark).toHaveBeenCalledWith('g1', [expect.any(String)]);
    expect(m.text()).toContain('Flat');
    expect(s.deleteCapture).toHaveBeenCalled();
    await tap(en.voice.autoUndo);
    expect(s.mutate).toHaveBeenCalledWith('expense.delete', 'g1', expect.anything());
    expect(s.forget).toHaveBeenCalled();
    expect(m.text()).toBe('');
  });

  it('opening the added toast goes to the expense', async () => {
    await speak('coffee 40');
    await tap(/Flat/);
    expect(s.push).toHaveBeenCalledWith(expect.stringMatching(/^\/group\/g1\/expense\//));
  });

  it('a failed undo keeps the toast for another try', async () => {
    await speak('coffee 40');
    s.mutate.mockImplementation(async (kind: unknown) => {
      if (kind === 'expense.delete') throw new Error('offline');
    });
    await tap(en.voice.autoUndo);
    expect(m.text()).toContain('Flat');
  });

  it('adds to just you on a personal landing and opens the entry', async () => {
    s.landing = { kind: 'personal' };
    await speak('coffee 40');
    expect(s.upsertPersonal).toHaveBeenCalled();
    expect(m.text()).toContain(en.voiceScreen.justYou);
    await tap(new RegExp(en.voiceScreen.justYou));
    expect(s.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/personal/entry' }));
  });

  it('a personal entry is undone through the personal store', async () => {
    s.landing = { kind: 'personal' };
    await speak('coffee 40');
    await tap(en.voice.autoUndo);
    expect(s.deletePersonal).toHaveBeenCalled();
  });

  it('nothing clear stays as a draft to finish later', async () => {
    s.landing = { kind: 'later' };
    await speak('something odd');
    expect(m.text()).toContain(en.voiceScreen.unclearTitle);
    await tap(en.voiceScreen.unclearTitle);
    expect(s.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/capture' }));
  });

  it('a company space is never written from a hold', async () => {
    s.landing = { kind: 'group', groupId: 'co' };
    await speak('coffee 40');
    expect(s.mutate).not.toHaveBeenCalled();
    expect(m.text()).toContain(en.voiceScreen.unclearTitle);
  });

  it('several items: the clear ones go in, the rest become a smaller draft', async () => {
    await speak('coffee 40 and taxi 300 and 50');
    expect(s.createCapture.mock.calls.length).toBeGreaterThanOrEqual(1);
    expect(m.text().length).toBeGreaterThan(0);
    await pressFirstButton();
    expect(s.push).toHaveBeenCalled();
  });

  it('agent on: a confident phone read skips the agent but keeps the count when streaming', async () => {
    s.agentOn = true;
    s.streams = true;
    s.confident = true;
    await speak('coffee 40');
    expect(s.meter).toHaveBeenCalled();
    expect(s.send).not.toHaveBeenCalled();
    expect(rec()).not.toBeNull();
  });

  it('agent on: a failed agent read falls back to the phone', async () => {
    s.agentOn = true;
    s.agentResult = { kind: 'offline' };
    await speak('coffee 40');
    expect(s.send).toHaveBeenCalled();
    expect(s.mutate).toHaveBeenCalledWith('expense.create', 'g1', expect.anything());
  });

  it('agent on: a question keeps the whole sentence in review', async () => {
    s.agentOn = true;
    s.plan = { answer: 'You spent 40', clarify: null, cards: [] };
    await speak('how much did I spend');
    expect(m.text()).toContain(en.voiceScreen.unclearTitle);
  });

  it('agent on: clean cards are added, unsure ones go to review, summed in one line', async () => {
    s.agentOn = true;
    s.cleanCards = true;
    s.plan = {
      answer: null,
      clarify: null,
      cards: [
        {
          problem: false,
          action: {
            type: 'add_expense',
            groupId: 'g1',
            description: 'Lunch',
            amountMinor: '20000',
            currency: 'INR',
          },
        },
        {
          problem: false,
          action: {
            type: 'add_personal',
            description: 'Book',
            amountMinor: '5000',
            currency: 'INR',
            category: null,
            date: '2026-01-01',
          },
        },
        {
          problem: false,
          action: {
            type: 'add_expense',
            groupId: 'co',
            description: 'Stock',
            amountMinor: '100',
            currency: 'INR',
          },
        },
      ],
    };
    await speak('lunch 200 book 50 stock 1');
    expect(s.mutate).toHaveBeenCalledWith('expense.create', 'g1', expect.anything());
    expect(s.upsertPersonal).toHaveBeenCalled();
    await pressFirstButton();
    expect(s.push).toHaveBeenCalledWith('/captures');
  });

  it('agent on: an unsure non-add keeps the sentence as it was said', async () => {
    s.agentOn = true;
    s.cleanCards = false;
    s.plan = {
      answer: null,
      clarify: null,
      cards: [{ problem: true, action: { type: 'settle', groupId: 'g1' } }],
    };
    await speak('settle with ravi');
    expect(m.text()).toContain(en.voiceScreen.unclearTitle);
  });

  it('two holds in a row are read in turn', async () => {
    m = await mount(
      <HoldVoiceHost mode="down" groupId="g1" personal={false} onFinished={onFinished} />,
    );
    const r = rec();
    await m.rerender(
      <HoldVoiceHost mode="off" groupId="g1" personal={false} onFinished={onFinished} />,
    );
    r.onDone('coffee 40', []);
    r.onDone('tea 20', []);
    await flush(6);
    expect(s.mutate.mock.calls.filter((c) => c[0] === 'expense.create').length).toBe(2);
    expect(m.text().length).toBeGreaterThan(0);
  });
});
