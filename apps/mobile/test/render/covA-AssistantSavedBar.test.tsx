// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AssistantSavedBar } from '@/components/AssistantSavedBar';
import { cleanup, flush, mount, press } from './covA-dom';

const h = vi.hoisted(() => ({
  runTyped: vi.fn(),
  applyAgent: vi.fn(),
  undoSaved: vi.fn(),
  undoLast: vi.fn(),
  restore: vi.fn(),
  runMove: vi.fn(),
  online: vi.fn(async () => true),
  lastMove: vi.fn((): unknown => null),
  mutate: vi.fn(async () => undefined),
  upsert: vi.fn(async () => undefined),
  remove: vi.fn(async () => undefined),
}));

vi.mock('expo-router', async () => {
  const React = await import('react');
  return {
    useFocusEffect: (cb: () => void) => React.useEffect(cb, [cb]),
    useRouter: () => ({ push: () => undefined }),
  };
});
vi.mock('@/data/hooks', () => ({ useSyncedLoanNets: () => new Map() }));
vi.mock('@/data/personal', () => ({
  useUpsertPersonalRecord: () => ({ mutateAsync: h.upsert }),
  useDeletePersonalRecord: () => ({ mutateAsync: h.remove }),
  usePersonalLedger: () => ({
    loans: [{ id: 'l1', synced: { groupId: 'g1', expenseId: 'e9' } }],
    txns: [
      { id: 'p1', place: 'Cafe', carried: { x: 1 } },
      { id: 'p2', place: 'Cafe' },
      { id: 'p3', place: 'Mall' },
    ],
    records: [],
  }),
}));
vi.mock('@/lib/auth', () => ({ useViewerId: () => 'me' }));
vi.mock('@/data/serialiseExpense', () => ({
  serialiseExpense: (w: Record<string, unknown>) => ({ ...w }),
}));
vi.mock('@/sync', () => ({ useSync: () => ({ mirror: {}, queue: [], mutate: h.mutate }) }));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => false }));
vi.mock('@/lib/voiceStream', () => ({ checkOnline: h.online }));
vi.mock('@/lib/voiceAgent', () => ({ sendVoiceTranscript: async () => ({ kind: 'error' }) }));
vi.mock('@/lib/personalHandoff', () => ({
  lastRememberedMove: h.lastMove,
  forgetMove: () => undefined,
}));
vi.mock('@/lib/assistantMove', () => ({ runMove: h.runMove }));
vi.mock('@/lib/assistantCorrections', () => ({
  runTypedMessage: h.runTyped,
  applyAgentResponse: h.applyAgent,
  correctionLine: () => 'Moved to Goa',
}));
vi.mock('@/lib/assistantUndo', () => ({
  historyEntryFor: (r: { kind: string }) => ({ kind: r.kind === 'answered' ? 'answer' : 'move' }),
  pushHistory: (list: unknown[], e: unknown) => [...list, e],
  restoreSaved: h.restore,
  sharedDebtSettled: () => false,
  undoLastDetailed: h.undoLast,
  undoSaved: h.undoSaved,
}));
vi.mock('@/components/VoiceTypedAnswer', async () => {
  const rn = await import('react-native');
  return {
    VoiceTypedAnswer: ({ onSubmit }: { onSubmit: (t: string) => void }) => (
      <rn.Pressable accessibilityRole="button" onPress={() => onSubmit('make it 800')}>
        <rn.Text>typed-submit</rn.Text>
      </rn.Pressable>
    ),
  };
});

const personal = {
  kind: 'personal' as const,
  id: 'p1',
  groupId: null,
  description: 'Coffee',
  amount: 450n,
  currency: 'INR',
  category: 'food',
  categoryStated: true,
  date: '2026-12-17',
  notes: null,
  place: null,
  location: null,
  paymentMethod: null,
  payers: null,
  hasReceipt: false,
  reimbursable: false,
  participants: [],
};

const groupState = {
  ...personal,
  kind: 'group' as const,
  id: 'e1',
  groupId: 'g1',
  payers: { m1: 450n },
  participants: ['m1', 'm2'],
};

const local = {
  groups: [{ id: 'g1', name: 'Goa', members: [{ id: 'm1', isViewer: true }] }],
} as never;

function makeControls() {
  const reg: { exec?: (r: unknown) => Promise<unknown>; move?: (...a: unknown[]) => unknown } = {};
  const controls = {
    replaceSaved: vi.fn(),
    addFilled: vi.fn(),
    popFilled: vi.fn(),
    stop: vi.fn(),
    hold: vi.fn(),
    registerExecutor: (f: (r: unknown) => Promise<unknown>) => {
      reg.exec = f;
      return () => undefined;
    },
    registerMover: (f: (...a: unknown[]) => unknown) => {
      reg.move = f;
      return () => undefined;
    },
  };
  return { controls, reg };
}

async function renderBar(
  over: Partial<Parameters<typeof AssistantSavedBar>[0]> = {},
  state: typeof personal | typeof groupState = personal,
) {
  const { controls, reg } = makeControls();
  const onEvent = vi.fn();
  const m = await mount(
    <AssistantSavedBar
      context={{ state, where: state.kind === 'group' ? 'Goa' : 'Personal' }}
      controls={controls as never}
      groupWrite={null}
      local={local}
      today="2026-12-17"
      onEvent={onEvent}
      {...over}
    />,
  );
  return { m, controls, reg, onEvent };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.online.mockResolvedValue(true);
  h.lastMove.mockReturnValue(null);
});
afterEach(cleanup);

describe('AssistantSavedBar (mounted)', () => {
  it('undoes the expense, then restores it', async () => {
    h.undoSaved.mockResolvedValue({ ok: true, removed: personal });
    h.restore.mockResolvedValue({ ok: true, state: personal });
    const { m, controls, onEvent } = await renderBar();
    expect(m.text()).toContain('Coffee · Personal');
    await press(/^Undo .*Coffee$/);
    expect(h.undoSaved).toHaveBeenCalled();
    expect(controls.stop).toHaveBeenCalled();
    expect(onEvent).toHaveBeenCalledWith({ name: 'assistant_undo', what: 'expense', id: 'p1' });
    expect(m.text()).toContain('Removed');
    await press(/^Restore /);
    expect(h.restore).toHaveBeenCalledWith(personal, expect.anything(), { x: 1 });
    expect(m.text()).toContain('Restored ✓');
  });

  it('says so when the undo or the restore fails', async () => {
    h.undoSaved.mockResolvedValueOnce({ ok: false });
    const { m } = await renderBar();
    await press(/^Undo .*Coffee$/);
    expect(m.text()).toContain("Couldn't undo that");
    h.undoSaved.mockResolvedValueOnce({ ok: true, removed: personal });
    h.restore.mockResolvedValueOnce({ ok: false });
    await press(/^Undo .*Coffee$/);
    await press(/^Restore /);
    expect(m.text()).toContain("Couldn't undo that");
  });

  it('confirms a spoken delete, keeps or deletes', async () => {
    h.undoSaved.mockResolvedValue({ ok: true, removed: personal });
    const { m } = await renderBar({ askDelete: 1 });
    expect(m.text()).toMatch(/delete/i);
    await press('Keep');
    expect(m.text()).not.toMatch(/Delete this expense\?/);
    await m.rerender(
      <AssistantSavedBar
        context={{ state: personal, where: 'Personal' }}
        controls={makeControls().controls as never}
        groupWrite={null}
        local={local}
        today="2026-12-17"
        askDelete={2}
      />,
    );
    await press('Delete expense');
    expect(h.undoSaved).toHaveBeenCalled();
  });

  it('applies a typed correction and undoes it', async () => {
    h.runTyped.mockResolvedValue({
      kind: 'corrected',
      previous: personal,
      next: { ...personal, amount: 80000n },
      line: 'Changed to ₹800',
      fields: ['amountMinor', 'payerMemberId', 'date'],
      path: 'device',
      answers: ['amount'],
    });
    h.undoLast.mockResolvedValue({
      ok: true,
      rest: [],
      outcome: { what: 'answer', state: personal },
    });
    const { m, controls, onEvent } = await renderBar();
    await press('Change');
    expect(controls.hold).toHaveBeenCalled();
    await press('typed-submit');
    expect(h.runTyped).toHaveBeenCalled();
    expect(m.text()).toContain('Changed to ₹800');
    expect(controls.addFilled).toHaveBeenCalled();
    expect(onEvent).toHaveBeenCalledWith({
      name: 'assistant_correction',
      field: 'amount',
      path: 'device',
    });
    expect(onEvent).toHaveBeenCalledWith({
      name: 'assistant_correction',
      field: 'date',
      path: 'device',
    });
    const undos = Array.from(document.body.querySelectorAll('[role="button"]')).filter(
      (e) => e.getAttribute('aria-label') === 'Undo',
    );
    await press(undos[0] as HTMLElement);
    expect(h.undoLast).toHaveBeenCalled();
    expect(controls.popFilled).toHaveBeenCalled();
    expect(onEvent).toHaveBeenCalledWith({ name: 'assistant_undo', what: 'answer' });
  });

  it.each([
    ['unchanged', 'Nothing to change'],
    ['failed', "Couldn't change that"],
    ['offline', 'Typing needs a connection'],
    ['unusable', "I couldn't use that"],
  ])('shows the %s notice', async (kind, words) => {
    h.runTyped.mockResolvedValue({ kind });
    const { m } = await renderBar();
    await press('Change');
    await press('typed-submit');
    expect(m.text()).toContain(words);
  });

  it('turns a typed undo into a confirmation, and an answered one into a line', async () => {
    h.runTyped.mockResolvedValueOnce({ kind: 'undo' });
    const { m, controls } = await renderBar();
    await press('Change');
    await press('typed-submit');
    expect(m.text()).toMatch(/delete/i);
    h.runTyped.mockResolvedValueOnce({ kind: 'answered', answers: ['note'] });
    await press('typed-submit');
    expect(controls.addFilled).toHaveBeenCalled();
    expect(m.text()).toContain('Updated ✓');
  });

  it('undoes the last answer when typed, and reports a settled loan', async () => {
    h.runTyped.mockResolvedValueOnce({ kind: 'undoAnswer' });
    h.undoLast.mockResolvedValueOnce({ ok: false, refused: 'settled' });
    const { m } = await renderBar();
    await press('Change');
    await press('typed-submit');
    expect(m.text()).toContain('already been repaid');
  });

  it('runs the agent executor and an inline move through its own machinery', async () => {
    h.applyAgent.mockResolvedValue({
      kind: 'corrected',
      previous: groupState,
      next: groupState,
      line: 'Renamed',
      fields: ['description', 'groupId', 'currency'],
      path: 'llm',
      moved: true,
    });
    h.runMove.mockImplementation(
      async (
        _p: unknown,
        _plan: unknown,
        from: unknown,
        deps: {
          writeDestination: (p: unknown) => Promise<void>;
          removeSource: (s: unknown) => Promise<void>;
          removeDestination: (d: unknown) => Promise<void>;
          completed: (p: unknown) => void;
        },
      ) => {
        await deps.writeDestination({ kind: 'toGroup', groupId: 'g2', write: { expenseId: 'x' } });
        await deps.writeDestination({ kind: 'toPersonal', recordId: 'r', data: {} });
        h.undoSaved.mockResolvedValueOnce({ ok: true, removed: from });
        await deps.removeSource(from);
        await deps.removeDestination({ kind: 'group', groupId: 'g2', id: 'x' });
        await deps.removeDestination({ kind: 'personal', id: 'r' });
        deps.completed({ kind: 'toPersonal' });
        return true;
      },
    );
    const { m, reg, controls, onEvent } = await renderBar(
      {
        groupWrite: { expenseId: 'e1', splitParams: { kind: 'equal' } } as never,
        externalEntry: { kind: 'lend' } as never,
      },
      groupState,
    );
    expect(m.text()).toContain('Goa');
    await act(async () => {
      await reg.exec!({ kind: 'reply' });
    });
    expect(controls.stop).toHaveBeenCalled();
    expect(onEvent).toHaveBeenCalledWith({
      name: 'assistant_correction',
      field: 'group',
      path: 'llm',
    });
    let ok: unknown;
    await act(async () => {
      ok = await reg.move!({ next: groupState }, groupState);
    });
    expect(ok).toBe(true);
    expect(h.upsert).toHaveBeenCalled();
    expect(h.remove).toHaveBeenCalled();
    expect(m.text()).toContain('Moved to Goa');
    h.runMove.mockResolvedValueOnce(false);
    await act(async () => {
      ok = await reg.move!({ next: groupState }, groupState, 'line');
    });
    expect(ok).toBe(false);
    expect(m.text()).toContain("Couldn't change that");
    await flush();
  });

  it('takes a hand-off back with Undo', async () => {
    h.undoLast.mockResolvedValue({
      ok: true,
      rest: [{ kind: 'x' }],
      outcome: { what: 'handoff', state: personal },
    });
    const { m, onEvent } = await renderBar({ externalEntry: { kind: 'duplicate' } as never });
    await press(/^Undo .*Coffee$/);
    expect(h.undoLast).toHaveBeenCalled();
    expect(onEvent).toHaveBeenCalledWith({ name: 'assistant_undo', what: 'handoff' });
    expect(m.text()).toContain('Undone ✓');
  });

  it('picks up a move remembered by another screen on focus', async () => {
    h.lastMove.mockReturnValue({ personalId: 'p1' });
    h.undoSaved.mockResolvedValue({ ok: false });
    const { m } = await renderBar();
    expect(h.lastMove).toHaveBeenCalled();
    await press(/^Undo .*Coffee$/);
    expect(m.text()).toContain("Couldn't undo that");
  });
});
