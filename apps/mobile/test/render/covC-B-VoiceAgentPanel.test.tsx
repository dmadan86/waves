import type { ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { agentText, VoiceAgentPanel } from '@/components/VoiceAgentPanel';
import { STRINGS_BY_LANGUAGE } from '@/i18n';
import * as B from './covC-B-helpers';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);
vi.mock('react-native-gesture-handler', async () =>
  (await import('./covC-harness')).gestureModule(await vi.importActual('react')),
);
vi.mock('@waves/ui', async (orig) =>
  (await import('./covC-B-helpers')).patchUi(await orig(), await vi.importActual('react'), [
    'IconButton',
  ]),
);

type P = Record<string, unknown>;
const S = vi.hoisted(() => ({
  plan: null as unknown,
  send: { kind: 'ok', response: {} } as unknown,
  money: null as unknown,
  badWrite: false,
  nudgeError: null as Error | null,
  fail: false,
  props: {} as Record<string, P[]>,
  mut: vi.fn(async (..._a: unknown[]) => 'id'),
  remember: vi.fn(async () => undefined),
}));
const { rec, mutation } = vi.hoisted(() => {
  const rec = (name: string, render?: (p: P) => unknown) => (p: P) => {
    (S2().props[name] ??= []).push(p);
    return (render?.(p) ?? null) as never;
  };
  const mutation = () => ({
    mutateAsync: async (...a: unknown[]) => {
      if (S2().fail) throw new Error('boom');
      return S2().mut(...a);
    },
  });

  return { rec, mutation };
});
function S2() {
  return S;
}
vi.mock('@waves/core', async (orig) => ({
  ...(await orig<object>()),
  materialiseGroups: () => [
    { id: 'g1', name: ' Flat ', default_currency: 'INR', convert_to_group_currency: true },
  ],
  materialiseMembers: () => [
    { id: 'm1', profile_id: 'me', left_at: null, profile: { display_name: 'Me' } },
    { id: 'm2', profile_id: null, left_at: null, ghost_name: 'Ravi' },
    { id: 'm3', profile_id: 'x', left_at: '2026', ghost_name: 'Gone' },
  ],
}));
vi.mock('@/sync', () => ({ useSync: () => ({ mirror: {}, queue: [] }) }));
vi.mock('@/lib/auth', () => ({ useViewerId: () => 'me' }));
vi.mock('@/data/blocked', () => ({ useBlockedUsers: () => ({ blockedIds: new Set() }) }));
vi.mock('@/lib/useAssistantAnswerer', () => ({
  useAssistantAnswerer: () => ({ parse: () => S.money }),
}));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock('@/lib/voiceAgent', () => ({ sendVoiceTranscript: async () => S.send }));
vi.mock('@/lib/voiceAgentPlan', async (orig) => ({
  ...(await orig<object>()),
  planVoiceAgentActions: () => S.plan,
  expenseWriteFromAction: () => (S.badWrite ? null : { w: 1 }),
  personalWriteFromAction: () => ({}),
  incomeWriteFromAction: () => ({}),
  billWriteFromAction: () => ({}),
}));
vi.mock('@/data/hooks', () => ({
  useAddGhostMember: mutation,
  useCreateGroup: mutation,
  useRecordSettlement: mutation,
  useWriteExpense: mutation,
}));
vi.mock('@/data/personal', () => ({ useUpsertPersonalRecord: mutation }));
vi.mock('@/data/api', () => ({
  nudgeToSettle: async () => {
    if (S.nudgeError) throw S.nudgeError;
  },
}));
vi.mock('@/lib/voiceNameStore', () => ({
  rememberNamePick: S.remember,
  useVoiceNameMemory: () => ({}),
}));
vi.mock('@/lib/voiceHeardPure', () => ({
  findHeardNames: () => [],
  swappedName: () => ({ heard: 'ravi', to: 'm2' }),
}));
vi.mock('@/lib/followUpApply', async (orig) => ({
  ...(await orig<object>()),
  savedStateFrom: () => ({ saved: true }),
}));
vi.mock('@/components/VoiceConfirmCard', () => ({ VoiceConfirmCard: rec('confirm') }));
vi.mock('@/components/VoiceFollowUps', () => ({
  VoiceFollowUps: rec('followUps', (p) =>
    (p.renderSavedBar as (b: P) => unknown)({ controls: {} }),
  ),
}));
vi.mock('@/components/AssistantSavedBar', () => ({ AssistantSavedBar: rec('savedBar') }));
vi.mock('@/components/voice/DraftRow', () => ({ DraftRow: rec('draft') }));
vi.mock('@/components/VoiceClarifyCard', () => ({ VoiceClarifyCard: rec('clarify') }));
vi.mock('@/components/VoiceTypedAnswer', () => ({ VoiceTypedAnswer: rec('typed') }));
vi.mock('@/components/AssistantAnswerCard', () => ({ AssistantMoneyAnswer: rec('money') }));
vi.mock('@/components/expense/CurrencySheet', () => ({ CurrencySheet: rec('currencySheet') }));
vi.mock('@/components/voice/VoiceFooter', () => ({
  useReportFooter: (report: unknown, spec: P) => {
    (S.props.footer ??= []).push({ report, ...spec });
  },
}));

const expense = {
  type: 'add_expense',
  groupId: 'g1',
  description: 'Dinner',
  amountMinor: '120000',
  currency: 'INR',
  paidByMemberId: 'm1',
  split: { mode: 'equal', shares: [{ memberId: 'm1' }, { memberId: 'm2' }] },
};
const personal = { type: 'add_personal', description: 'Tea', amountMinor: '5000', currency: 'INR' };
const card = (key: string, action: unknown, problem = false) => ({
  key,
  kind: 'x',
  action,
  segments: [`${key} head`, 'detail'],
  problem,
});
const plan = (extra: P = {}) => ({
  transcript: 'heard',
  cards: [],
  answer: null,
  clarify: null,
  clarifyOptions: [],
  quota: { used: 1, limit: 2, tier: 'pro' },
  ...extra,
});
const props = (extra: P = {}) => ({
  transcript: 't',
  groupId: null,
  today: '2026-12-21',
  localResponse: { schemaVersion: 1, transcript: 't', actions: [], quota: {} } as never,
  onFallback: vi.fn(),
  onUnclear: vi.fn(),
  onRetry: vi.fn(),
  onAnswer: vi.fn(),
  onClose: vi.fn(),
  onAddAnother: vi.fn(),
  onAskAgain: vi.fn(),
  renderAnswerFollowUps: () => null,
  onResolved: vi.fn(),
  onSavedBarEvent: vi.fn(),
  onSavedState: vi.fn(),
  onStage: vi.fn(),
  onFooter: vi.fn(),
  ...extra,
});

/** Make the panel's first `{}` state (status) `status`, and its second (group edits) `edits`. */
function seed(status: P, edits: P = {}, extra: (init: unknown) => unknown = () => H.NONE) {
  let objects = 0;
  H.stateRules.push((init) => {
    const r = extra(init);
    if (r !== H.NONE) return r;
    if (init && typeof init === 'object' && Object.keys(init).length === 0) {
      objects++;
      if (objects % 2 === 1) return status;
      return edits;
    }
    return H.NONE;
  });
}

async function exercise(p: P = props()): Promise<string> {
  S.props = {};
  const out = text(
    <VoiceAgentPanel {...(p as unknown as ComponentProps<typeof VoiceAgentPanel>)} />,
  );
  await B.runEffectsLate(H.effects);
  await H.fire();
  await B.fireUi('IconButton');
  for (const [name, list] of Object.entries(S.props))
    for (const one of list) {
      if (name === 'footer') {
        for (const k of ['primary', 'secondary'] as const) {
          const a = one[k] as { onPress?: () => void } | undefined;
          a?.onPress?.();
        }
        continue;
      }
      for (const [k, v] of Object.entries(one)) {
        if (typeof v !== 'function' || k.startsWith('render')) continue;
        const arg =
          k === 'onAdd'
            ? (one.action as unknown)
            : k === 'onEdit'
              ? one.draft
                ? ['k', { amount: '50', note: 'n' }]
                : undefined
              : k === 'onSubmit'
                ? 'Flat'
                : k === 'onPick'
                  ? 'USD'
                  : k === 'onGroupChange'
                    ? 'g1'
                    : 'x';
        try {
          await (Array.isArray(arg)
            ? (v as (...a: unknown[]) => unknown)(...arg)
            : (v as (a: unknown) => unknown)(arg));
        } catch {
          /* ignore */
        }
      }
    }
  await H.flush();
  return out;
}

describe('VoiceAgentPanel', () => {
  beforeEach(() => {
    H.reset();
    B.resetUi();
    Object.assign(S, { plan: null, money: null, badWrite: false, nudgeError: null, fail: false });
  });

  it('builds its strings table and asks the agent when nothing local arrived', async () => {
    expect(Object.keys(agentText({ voice: {}, fx: {} } as never))).toContain('noRateYet');
    const onFallback = vi.fn();
    S.send = { kind: 'error', reason: 'offline' };
    expect(await exercise(props({ localResponse: null, onFallback }))).toBe('');
    expect(onFallback).toHaveBeenCalled();
    H.reset();
    S.send = { kind: 'ok', response: {} };
    await exercise(props({ localResponse: null }));
  });

  it('confirms a single expense and writes it, then shows follow-ups once saved', async () => {
    S.plan = plan({ cards: [card('a', expense)] });
    await exercise();
    // A resolved single expense is a compact row; its Save is the footer's primary button
    // (the full confirm card now only opens inside the edit sheet).
    const footers = (S.props.footer ?? []) as { primary?: { onPress: () => void } }[];
    const save = footers.find((f) => f.primary)?.primary;
    expect(save).toBeDefined();
    save!.onPress();
    await H.flush();
    expect(S.mut).toHaveBeenCalled();
    H.reset();
    S.badWrite = true;
    await exercise();
    H.reset();
    S.plan = plan({ cards: [card('a', personal)] });
    await exercise();
    H.reset();
    S.plan = plan({ cards: [card('a', expense)] });
    seed({}, {}, (init) => (init === null ? { state: { s: 1 }, write: null } : H.NONE));
    await exercise();
    expect(S.props.followUps).toBeDefined();
    H.reset();
    seed({}, {}, (init) => (init === null ? { state: { s: 1 }, write: null } : H.NONE));
    await exercise(props({ renderAfterSave: () => null }));
  });

  it('answers a money question, a text answer, nothing to do, and a typed clarify', async () => {
    S.plan = plan();
    S.money = { kind: 'spend' };
    await exercise();
    expect(S.props.money).toBeDefined();
    S.money = null;
    H.reset();
    S.plan = plan({ answer: 'You spent 400.' });
    expect(await exercise()).toContain('You spent 400.');
    H.reset();
    S.plan = plan();
    await exercise();
    H.reset();
    const onAnswer = vi.fn();
    S.plan = plan({ clarify: 'Which group?' });
    expect(await exercise(props({ onAnswer }))).toContain('Which group?');
    expect(S.props.typed).toBeDefined();
    H.reset();
    S.plan = plan({
      clarify: 'Which group?',
      clarifyOptions: [{ label: 'Flat', answer: 'flat' }],
    });
    await exercise(props({ onAnswer }));
    expect(onAnswer).toHaveBeenCalled();
  });

  it('runs every kind of card through Add all', async () => {
    const cards = [
      card('e', expense),
      card('p', personal),
      card('i', {
        type: 'add_income',
        description: 'Pay',
        amountMinor: '1',
        currency: 'INR',
        category: 'salary',
      }),
      card('b', {
        type: 'add_bill',
        description: 'Rent',
        amountMinor: '1',
        currency: 'INR',
        dueDate: '2027-01-01',
      }),
      card('s', {
        type: 'record_settlement',
        groupId: 'g1',
        fromMemberId: 'm1',
        toMemberId: 'm2',
        amountMinor: '100',
        currency: 'INR',
      }),
      card('s2', {
        type: 'record_settlement',
        groupId: 'g1',
        fromMemberId: 'm1',
        toMemberId: 'm2',
        amountMinor: '100',
        currency: 'USD',
      }),
      card('n', { type: 'nudge', groupId: 'g1', toMemberId: 'm2', currency: 'INR' }),
      card('g', {
        type: 'create_group',
        name: ' Goa ',
        groupType: 'trip',
        currency: 'INR',
        memberNames: ['Ravi', 'Zed'],
      }),
      card('g2', {
        type: 'create_group',
        name: 'X',
        groupType: 'weird',
        currency: 'INR',
        memberNames: [],
      }),
      card('m', { type: 'add_member', groupId: 'g1', name: 'Ravi' }),
      card('m2', { type: 'add_member', groupId: 'g1', name: 'Neha' }),
      card('bad', expense, true),
    ];
    S.plan = plan({ cards });
    seed({}, {}, (init) => (init === 0 ? 1 : H.NONE));
    const out = await exercise();
    expect(out).toContain('s head');
    expect(S.props.draft?.length).toBeGreaterThan(0);
    H.reset();
    S.nudgeError = new Error('NUDGE_RATE_LIMIT');
    seed({}, {}, (init) => (init === 0 ? 1 : H.NONE));
    await exercise();
    H.reset();
    S.nudgeError = new Error('other');
    S.fail = true;
    seed({}, {}, (init) => (init === 0 ? 1 : H.NONE));
    await exercise();
  });

  it('shows each row status and the done reply with its next step', async () => {
    const cards = [
      card('s', { type: 'nudge', groupId: 'g1', toMemberId: 'm2', currency: 'INR' }),
      card('g', {
        type: 'create_group',
        name: 'Goa',
        groupType: 'trip',
        currency: 'INR',
        memberNames: ['Ravi'],
      }),
      card('e', expense),
    ];
    const en = STRINGS_BY_LANGUAGE.en;
    const footer = () => S.props.footer?.at(-1) as { primary?: { label: string } } | undefined;
    // `text()` keeps HTML entities, and these strings carry apostrophes.
    const plain = (raw: string) => raw.replace(/&#x27;/g, "'");
    const draft = () => S.props.draft?.[0] as { locked: boolean; caption: unknown } | undefined;
    S.plan = plan({ cards });

    // All done: the "Done — 3 things done." reply, its next step, and Done below.
    seed({ s: 'done', g: 'done', e: 'done' });
    let out = plain(await exercise());
    expect(out).toContain(en.voice.doneMany.other.replace('{n}', '3'));
    expect(out).toContain(en.voiceScreen.addAnother);
    expect(footer()?.primary?.label).toBe(en.voiceScreen.done);
    expect(draft()?.locked).toBe(true);
    H.reset();

    // Running rows lock; a failed one stays editable and says it could not run.
    seed({ s: 'running', g: 'running', e: 'failed' });
    out = plain(await exercise());
    expect(out).not.toContain(en.voice.doneMany.other.replace('{n}', '3'));
    expect(draft()).toMatchObject({
      locked: false,
      caption: { text: en.voice.agentCouldNotRun, negative: true },
    });
    H.reset();
    seed({ s: 'pending', g: 'pending', e: 'running' });
    await exercise();
    expect(draft()).toMatchObject({ locked: true, caption: null });
    H.reset();

    // A failed plain row carries the caption; a discarded row is not drawn.
    seed(
      { s: 'failed', g: 'pending', e: 'discarded' },
      { g: { currency: 'USD', picks: { 0: 0 } } },
      (init) => (init === false ? true : init === null ? 0 : H.NONE),
    );
    out = plain(await exercise());
    expect(out).toContain(en.voice.agentCouldNotRun);
    expect(out).toContain('s head');
    expect(S.props.draft).toBeUndefined();
    H.reset();
    // An invalid edit on an expense row.
    seed({}, {}, (init) => (init === null ? { amountText: '', description: '' } : H.NONE));
    S.plan = plan({ cards: [card('e', expense), card('p', personal)] });
    await exercise();
  });
});
