/**
 * The voice chat's turns: what one spoken or typed sentence does, and the
 * thread it leaves behind. Nothing here is new reading logic — it is the hold
 * pill's pipeline (`HoldVoiceHost`: agent when it is on, else the on-device
 * parser, a draft filed first so nothing is lost) with the chat's save-at-once
 * rule (`voiceChatPure`), and the saved bar's corrections (`runTypedMessage`,
 * `runMove`) applied to the newest saved card.
 *
 * Turns run one at a time, in order, so "coffee 120" then "make it 150" always
 * corrects the coffee.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef } from 'react';
import { randomUUID } from 'expo-crypto';

import {
  computeShares,
  format,
  guessCategory,
  minorUnitScale,
  money,
  MutationKind,
  readsAsUndoLast,
  type SplitParams,
} from '@waves/core';

import { agentText, useAgentLocalData } from '@/components/VoiceAgentPanel';
import {
  useCreateCapture,
  useDeleteCapture,
  useExpenseGroups,
  useGroup,
  useVoiceAgentStatus,
} from '@/data/hooks';
import {
  useDeletePersonalRecord,
  usePersonalLedger,
  useUpsertPersonalRecord,
} from '@/data/personal';
import { serialiseExpense } from '@/data/serialiseExpense';
import { displayName, GroupType, isViewer } from '@/data/types';
import { fill, useStrings } from '@/i18n';
import { transcriptRoute } from '@/lib/assistantComposerPure';
import { readLocally, runTypedMessage, type MovePlan } from '@/lib/assistantCorrections';
import { runMove, type MoveProgress } from '@/lib/assistantMove';
import { useViewerId } from '@/lib/auth';
import { useDefaultCurrency } from '@/lib/currency';
import { todayIso } from '@/lib/expenseForm';
import { savedStateFrom, toGroupWrite, toPersonalData, type SavedState } from '@/lib/followUpApply';
import { useAssistantAnswerer } from '@/lib/useAssistantAnswerer';
import { useVoiceStreamsToCloud } from '@/lib/useVoiceRouting';
import { meterVoiceCommand, sendVoiceTranscript } from '@/lib/voiceAgent';
import {
  expenseWriteFromAction,
  personalRecordResponse,
  personalWriteFromAction,
  planVoiceAgentActions,
  type AgentExpenseWrite,
} from '@/lib/voiceAgentPlan';
import { agentFailureOf } from '@/lib/voiceAgentPure';
import {
  chatAgentAddsAtOnce,
  chatLanding,
  chatReducer,
  lastSaved,
  needsFullVoice,
  openQuestion,
  readSplitWith,
  routeTurn,
  type ChatItem,
} from '@/lib/voiceChatPure';
import { useVoiceConsent } from '@/lib/voiceConsentStore';
import { voiceSaveCurrency } from '@/lib/voiceCurrency';
import { heardCaptureInput, leftoverCaptureInput, worthFiling } from '@/lib/voiceDraftPure';
import {
  matchMemberNames,
  parseVoiceExpenses,
  resolveVoiceParticipants,
  type VoiceParseResult,
} from '@/lib/voiceExpense';
import { localParseIsConfident, parseLocally, type FastPathContext } from '@/lib/voiceFastPath';
import { learnedForGroup, voiceNameHints, withAliases } from '@/lib/voiceNames';
import { useVoiceNameMemory } from '@/lib/voiceNameStore';
import { resolveVoiceSpace } from '@/lib/voiceSpace';
import { useOpenSpaces, useVoiceAdded, useVoiceDefaultSpace } from '@/lib/voiceSpaceStore';
import { checkOnline } from '@/lib/voiceStream';
import { useSync } from '@/sync';

const EQUAL: SplitParams = { kind: 'equal' };

type ParsedItem = VoiceParseResult['items'][number];

function toMinor(amount: number, currency: string): bigint | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return BigInt(Math.round(amount * Number(minorUnitScale(currency))));
}

/** One saved expense and the group write it was saved with (null for Personal). */
interface Written {
  state: SavedState;
  write: AgentExpenseWrite | null;
}

/** What reading one new sentence came to. */
interface Read {
  saved: Written[];
  missed: boolean;
  /** The items not saved, when the reader knows them (the phone's read does). */
  leftover?: ParsedItem[];
  answer?: string | null;
  clarify?: string | null;
}

export interface VoiceChatLaunch {
  groupId: string | null;
  personal: boolean;
}

export function useVoiceChat({ groupId, personal }: VoiceChatLaunch) {
  const { t, locale } = useStrings();
  const c = t.voiceChat;
  const viewerId = useViewerId();
  const dc = useDefaultCurrency();
  const { mutate } = useSync();
  const groups = useExpenseGroups();
  const local = useAgentLocalData(viewerId);
  const createCapture = useCreateCapture();
  const deleteCapture = useDeleteCapture();
  const upsertPersonal = useUpsertPersonalRecord();
  const deletePersonal = useDeletePersonalRecord();
  const ledger = usePersonalLedger();
  const voiceAdded = useVoiceAdded();
  const nameMemory = useVoiceNameMemory(viewerId);
  const { ids: spaceIds } = useOpenSpaces();
  const { enabled: agentServerOn, ready: statusReady } = useVoiceAgentStatus();
  const consent = useVoiceConsent(viewerId);
  const streamsToCloud = useVoiceStreamsToCloud();
  const answerer = useAssistantAnswerer();

  // The same launch rules as the hold pill and the voice screen.
  const launchPersonal = personal && !groupId;
  const { defaultId: voiceDefaultId } = useVoiceDefaultSpace();
  const launchGroupId = resolveVoiceSpace({
    launchId: groupId,
    defaultId: launchPersonal ? null : voiceDefaultId,
    memberIds: spaceIds,
  });
  const launchGroup = useGroup(launchGroupId ?? '');
  const launchMembers = launchGroupId
    ? withAliases(
        (launchGroup.members.data ?? []).map((member) => ({
          id: member.id,
          name: member.profile?.display_name ?? displayName(member, viewerId),
          isMe: isViewer(member, viewerId),
        })),
        nameMemory,
        launchGroupId,
      )
    : undefined;
  const groupRows = useMemo(() => groups.data ?? [], [groups.data]);
  const groupRefs = groupRows.map((g) => ({
    id: g.id,
    name: g.name,
    currency: g.default_currency,
  }));
  const agentOn = agentServerOn && consent.state === 'granted';
  const agentOnRef = useRef(agentOn);
  useLayoutEffect(() => {
    agentOnRef.current = agentOn;
  }, [agentOn]);

  const [items, dispatch] = useReducer(chatReducer, [] as ChatItem[]);
  const itemsRef = useRef(items);
  useLayoutEffect(() => {
    itemsRef.current = items;
  }, [items]);
  // The write each saved card's group expense stands on; a move replaces it.
  const bases = useRef(new Map<string, AgentExpenseWrite | null>());
  const moves = useRef(new Map<string, MoveProgress | null>());
  const moveIds = useRef(new Map<string, string>());

  const isCompany = (id: string): boolean =>
    groupRows.find((g) => g.id === id)?.type === GroupType.Company;
  const whereOf = (state: SavedState): string =>
    state.kind === 'personal'
      ? t.voiceScreen.justYou
      : (local.groups.find((g) => g.id === state.groupId)?.name ?? '');
  const reply = (text: string, extra: Partial<Extract<ChatItem, { kind: 'reply' }>> = {}) =>
    ({ kind: 'reply', id: randomUUID(), text, ...extra }) as ChatItem;

  /* ─────────────────────────── writing ─────────────────────────── */

  const addGroup = async (to: string, write: AgentExpenseWrite): Promise<void> => {
    await mutate(MutationKind.ExpenseCreate, to, {
      ...serialiseExpense(write),
      expenseId: write.expenseId,
    });
    voiceAdded.mark(to, [write.expenseId]);
  };

  const removeState = async (state: SavedState): Promise<void> => {
    if (state.kind === 'personal') await deletePersonal.mutateAsync(state.id);
    else if (state.groupId)
      await mutate(MutationKind.ExpenseDelete, state.groupId, { expenseId: state.id });
    voiceAdded.forget(state.id);
  };

  /** Write a corrected state in place. */
  const persist = async (itemId: string, next: SavedState): Promise<boolean> => {
    try {
      if (next.kind === 'personal') {
        await upsertPersonal.mutateAsync({
          recordId: next.id,
          recordKind: 'txn',
          data: toPersonalData(next),
        });
      } else {
        const base = bases.current.get(itemId);
        if (!base || !next.groupId) return false;
        await mutate(MutationKind.ExpenseUpdate, next.groupId, {
          ...serialiseExpense(toGroupWrite(base, next)),
          expenseId: next.id,
        });
      }
      return true;
    } catch {
      return false;
    }
  };

  /** Move to another ledger: write the new entry, then remove the old one (resumable). */
  const move = (itemId: string, plan: MovePlan, from: SavedState): Promise<boolean> => {
    const ref = {
      get current() {
        return moves.current.get(itemId) ?? null;
      },
      set current(value: MoveProgress | null) {
        moves.current.set(itemId, value);
      },
    };
    return runMove(ref, plan, from, {
      writeDestination: async (p) => {
        if (p.kind === 'toGroup') await addGroup(p.groupId, p.write);
        else
          await upsertPersonal.mutateAsync({
            recordId: p.recordId,
            recordKind: 'txn',
            data: p.data,
          });
      },
      removeSource: (source) => removeState(source),
      removeDestination: async (d) => {
        if (d.kind === 'group')
          await mutate(MutationKind.ExpenseDelete, d.groupId, { expenseId: d.id });
        else await deletePersonal.mutateAsync(d.id);
      },
      completed: (p) => {
        bases.current.set(itemId, p.kind === 'toGroup' ? p.write : null);
        for (const key of [...moveIds.current.keys()])
          if (key.startsWith(`${from.id}>`)) moveIds.current.delete(key);
      },
    });
  };

  const moveIdFor = (state: SavedState, target: string | null): string => {
    const key = `${state.id}>${target ?? 'personal'}`;
    let id = moveIds.current.get(key);
    if (!id) {
      id = randomUUID();
      moveIds.current.set(key, id);
    }
    return id;
  };

  /* ─────────────────────────── reading a new sentence ─────────────────────────── */

  const readAndAdd = async (
    transcript: string,
    alternatives: readonly string[],
    followUp: { transcript: string; question: string } | null,
  ): Promise<Read> => {
    const date = todayIso();

    const addItem = async (
      landing: Exclude<ReturnType<typeof chatLanding>, { kind: 'later' }>,
      item: ParsedItem,
      day: string,
    ): Promise<Written | null> => {
      const id = randomUUID();
      const note = item.note.trim() || t.voice.anExpense;
      if (landing.kind === 'personal') {
        const currency = item.currency ?? dc;
        const amount = toMinor(item.amountMajor, currency);
        if (amount === null) return null;
        const action = {
          type: 'add_personal' as const,
          description: note,
          amountMinor: amount.toString(),
          currency,
          category: item.category ?? null,
          date: day,
        };
        await upsertPersonal.mutateAsync(personalWriteFromAction(action as never, id, date));
        return { state: savedStateFrom(action as never, null, id, date), write: null };
      }
      if (isCompany(landing.groupId)) return null;
      const group = local.groups.find((g) => g.id === landing.groupId);
      const me = group?.members.find((m) => m.isViewer);
      if (!group || !me) return null;
      const currency = voiceSaveCurrency(item.currency, group.currency, dc);
      const amount = toMinor(item.amountMajor, currency);
      if (amount === null) return null;
      const participants = resolveVoiceParticipants({
        all: group.members.map((m) => m.id),
        payer: me.id,
        members: group.members.map((m) => ({ id: m.id, name: m.name })),
        peopleText: null,
        splitCount: null,
      });
      if (participants.length === 0) return null;
      const category = item.category ?? guessCategory(note);
      const write: AgentExpenseWrite = {
        expenseId: id,
        description: note,
        category,
        expenseDate: day,
        currency,
        amount,
        splitParams: EQUAL,
        participants: [...participants],
        payers: { [me.id]: amount },
        expectedShares: Object.fromEntries(
          computeShares({ amount, currency, params: EQUAL, participants, seed: id }),
        ),
      };
      await addGroup(landing.groupId, write);
      const state = savedStateFrom(
        {
          type: 'add_expense',
          groupId: landing.groupId,
          description: note,
          amountMinor: amount.toString(),
          currency,
          category,
          date: write.expenseDate,
        } as never,
        write,
        id,
        date,
      );
      return { state, write };
    };

    // Every expense the phone read from the sentence, each with its own id.
    const basic = async (): Promise<Read> => {
      const parsed = parseVoiceExpenses(transcript, groupRefs, {
        members: launchMembers,
        currentGroupId: launchGroupId,
        alternatives,
        learned: learnedForGroup(nameMemory, launchGroupId),
      });
      const landing = chatLanding(parsed, { launchGroupId, launchPersonal }, spaceIds);
      if (landing.kind === 'later') return { saved: [], missed: true };
      const saved: Written[] = [];
      const leftover: ParsedItem[] = [];
      // One card per clause ("lunch 200, taxi 300" is two), as the review shows them.
      const each = parsed.parts ?? parsed.items;
      for (const item of each) {
        // In a run of several, an amount with no name is more likely a misheard
        // number than an expense: it stays a draft. One failed write must not
        // hide the ones that went in.
        const one =
          each.length > 1 && !item.note.trim()
            ? null
            : await addItem(landing, item, parsed.expenseDate ?? date).catch(() => null);
        if (one) saved.push(one);
        else leftover.push(item);
      }
      return { saved, missed: leftover.length > 0, leftover };
    };

    if (!agentOnRef.current) return basic();
    if (!followUp) {
      const fastContext: FastPathContext = {
        groups: groupRefs,
        currentGroupId: launchGroupId,
        membersByGroup: launchGroupId && launchMembers ? { [launchGroupId]: launchMembers } : {},
        alternatives,
        learnedByGroup: launchGroupId
          ? { [launchGroupId]: learnedForGroup(nameMemory, launchGroupId) }
          : {},
      };
      const route = transcriptRoute({
        agentOn: true,
        streamed: false,
        phoneToAgent: true,
        typed: false,
        appending: false,
        heardFromLink: false,
        answeringAgent: false,
        localConfident: () =>
          localParseIsConfident(parseLocally(transcript, fastContext), fastContext),
      });
      if (route !== 'agent') {
        if (route === 'fast' && streamsToCloud)
          void meterVoiceCommand({ transcript, locale, today: date });
        return basic();
      }
    }
    // Consent may have been withdrawn while this waited: never cross then.
    if (!agentOnRef.current) return basic();
    const result = await sendVoiceTranscript({
      transcript,
      groupId: launchGroupId,
      personal: launchPersonal,
      locale,
      today: date,
      followUp,
    });
    // Quota, offline, a bad reply: carry on with the phone's own read, quietly.
    if (result.kind !== 'ok') {
      void agentFailureOf(result);
      return followUp ? { saved: [], missed: true } : basic();
    }
    const plan = planVoiceAgentActions(result.response, local, agentText(t));
    if (plan.answer) return { saved: [], missed: false, answer: plan.answer };
    if (plan.clarify) return { saved: [], missed: true, clarify: plan.clarify };
    if (plan.cards.length === 0) return { saved: [], missed: true };
    const saved: Written[] = [];
    const leftover: ParsedItem[] = [];
    let leftoverKnown = true;
    for (const card of plan.cards) {
      const action = card.action;
      const clean = chatAgentAddsAtOnce({ cards: [card], answer: null, clarify: null });
      let one: Written | null = null;
      if (clean) {
        const id = randomUUID();
        try {
          if (action.type === 'add_personal') {
            await upsertPersonal.mutateAsync(personalWriteFromAction(action, id, date));
            one = { state: savedStateFrom(action, null, id, date), write: null };
          } else if (action.type === 'add_expense' && !isCompany(action.groupId)) {
            const write = expenseWriteFromAction(
              action,
              local.groups.find((g) => g.id === action.groupId),
              id,
              date,
            );
            if (write) {
              await addGroup(action.groupId, write);
              one = { state: savedStateFrom(action, write, id, date), write };
            }
          }
        } catch {
          one = null;
        }
      }
      if (one) {
        saved.push(one);
        continue;
      }
      if (action.type === 'add_expense' || action.type === 'add_personal') {
        const currency = action.currency ?? dc;
        leftover.push({
          amountMajor: Number(action.amountMinor) / Number(minorUnitScale(currency)),
          note: action.description ?? '',
          currency,
        } as ParsedItem);
      } else leftoverKnown = false;
    }
    return {
      saved,
      missed: saved.length < plan.cards.length,
      leftover: leftoverKnown ? leftover : undefined,
    };
  };

  /** A new sentence: a question, a command for the full screen, or expenses. */
  const readNew = async (
    text: string,
    alternatives: readonly string[],
    typed: boolean,
    asked: Extract<ChatItem, { kind: 'ask' }> | null,
  ): Promise<ChatItem[]> => {
    const date = todayIso();
    if (!asked) {
      // A money question is answered from the phone's own data, never the agent.
      const query = answerer.parse(text);
      if (query) {
        const answer = answerer.answer(query);
        return [reply(answer.text, { link: answer.link })];
      }
      if (needsFullVoice(text) || personalRecordResponse(text, date, dc) !== null)
        return [reply(c.fullVoice, { fullVoice: text })];
      if (!worthFiling(text, typed)) return [reply(c.noAmount)];
    }
    const sentence = asked ? `${asked.transcript} ${text}` : text;
    // Never lost: the sentence is a draft before anything is understood.
    const draftId = randomUUID();
    const filing = createCapture
      .mutateAsync({ captureId: draftId, ...heardCaptureInput(sentence, date, dc) })
      .then(
        () => true,
        () => false,
      );
    const dropDraft = (): void => {
      void filing
        .then((ok) => (ok ? deleteCapture.mutateAsync(draftId) : undefined))
        .catch(() => undefined);
    };
    let read: Read = { saved: [], missed: true };
    try {
      read = await readAndAdd(
        text,
        alternatives,
        asked ? { transcript: asked.transcript, question: asked.text } : null,
      );
    } catch {
      // Whatever landed is in `read`; the draft keeps the rest.
    }
    const out: ChatItem[] = read.saved.map((w) => {
      const id = randomUUID();
      bases.current.set(id, w.write);
      return {
        kind: 'saved',
        id,
        saved: w.state,
        where: whereOf(w.state),
        line: null,
        undone: false,
      };
    });
    if (read.answer) {
      dropDraft();
      return [...out, reply(read.answer)];
    }
    if (read.clarify) {
      // The question holds the sentence now; its answer files its own draft.
      dropDraft();
      return [...out, { kind: 'ask', id: randomUUID(), text: read.clarify, transcript: sentence }];
    }
    if (read.missed && out.length > 0 && (read.leftover?.length ?? 0) > 0) {
      const restId = randomUUID();
      const rest = leftoverCaptureInput(sentence, read.leftover!, date, dc);
      const swapped = await createCapture.mutateAsync({ captureId: restId, ...rest }).then(
        () => true,
        () => false,
      );
      if (swapped) {
        dropDraft();
        return [...out, { kind: 'draft', id: randomUUID(), draftId: restId }];
      }
    }
    if (read.missed) return [...out, { kind: 'draft', id: randomUUID(), draftId }];
    dropDraft();
    return out;
  };

  /* ─────────────────────────── follow-ups on the last card ─────────────────────────── */

  const matchContext = () => {
    const places: string[] = [];
    for (const txn of ledger.txns) {
      if (txn.place && !places.includes(txn.place)) places.push(txn.place);
      if (places.length >= 40) break;
    }
    return {
      places,
      categories: Object.keys(t.categories),
      categoryLabel: (id: string) => (t.categories as Record<string, string>)[id] ?? id,
    };
  };

  const undoItem = async (itemId: string): Promise<boolean> => {
    const item = itemsRef.current.find((each) => each.id === itemId);
    if (item?.kind !== 'saved' || item.undone) return false;
    try {
      await removeState(item.saved);
      dispatch({ type: 'undone', id: itemId, undone: true });
      return true;
    } catch {
      return false;
    }
  };

  const correct = async (
    item: Extract<ChatItem, { kind: 'saved' }>,
    text: string,
  ): Promise<ChatItem[]> => {
    const online = await checkOnline().catch(() => false);
    const state = item.saved;
    const result = await runTypedMessage(
      {
        text,
        state,
        today: todayIso(),
        locale,
        local,
        strings: t.corrections,
        online: online && agentOnRef.current,
        newId: (target) => moveIdFor(state, target),
        ...matchContext(),
      },
      {
        persist: (next) => persist(item.id, next),
        move: (plan, from) => move(item.id, plan, from),
        send: (message) =>
          sendVoiceTranscript({
            transcript: message,
            groupId: state.groupId,
            locale,
            today: todayIso(),
            savedExpense: { id: state.id, kind: state.kind, groupId: state.groupId },
          }),
      },
    );
    switch (result.kind) {
      case 'corrected':
        dispatch({ type: 'update', id: item.id, saved: result.next, line: result.line });
        return [reply(result.line)];
      case 'answered':
        dispatch({ type: 'update', id: item.id, saved: result.next, line: t.corrections.updated });
        return [reply(t.corrections.updated)];
      case 'undo':
        return [reply((await undoItem(item.id)) ? c.undone : c.undoFailed)];
      case 'unchanged':
      case 'undoAnswer':
        return [reply(t.corrections.unchanged)];
      case 'failed':
        return [reply(t.corrections.couldNotChange)];
      case 'offline':
        return [reply(t.corrections.needsConnection)];
      case 'unusable':
        return [reply(t.corrections.couldNotUse)];
    }
  };

  const split = async (
    item: Extract<ChatItem, { kind: 'saved' }>,
    names: string,
  ): Promise<ChatItem[]> => {
    const state = item.saved;
    if (state.kind !== 'group') return [reply(c.splitPersonal)];
    const group = local.groups.find((g) => g.id === state.groupId);
    const me = group?.members.find((m) => m.isViewer);
    if (!group || !me) return [reply(t.corrections.couldNotChange)];
    const others = group.members.filter((m) => !m.isViewer);
    const ids = matchMemberNames(
      names,
      others.map((m) => ({ id: m.id, name: m.name })),
    );
    if (ids.length === 0) return [reply(fill(c.splitNotFound, { names, group: group.name }))];
    const next: SavedState = { ...state, participants: [...new Set([me.id, ...ids])] };
    if (!(await persist(item.id, next))) return [reply(t.corrections.couldNotChange)];
    const line = fill(c.splitWith, {
      names: others
        .filter((m) => ids.includes(m.id))
        .map((m) => m.name)
        .join(', '),
    });
    dispatch({ type: 'update', id: item.id, saved: next, line });
    return [reply(line)];
  };

  /* ─────────────────────────── one turn ─────────────────────────── */

  const turn = async (
    text: string,
    alternatives: readonly string[],
    typed: boolean,
  ): Promise<ChatItem[]> => {
    const thread = itemsRef.current;
    const last = lastSaved(thread);
    const asked = agentOnRef.current ? openQuestion(thread) : null;
    const reading = last
      ? readLocally({
          text,
          state: last.saved,
          today: todayIso(),
          locale,
          local,
          ...matchContext(),
        })
      : null;
    const route = routeTurn({
      text,
      hasSaved: last !== null,
      agentAsking: asked !== null,
      undoLast: readsAsUndoLast(text),
      reading: reading?.kind ?? null,
    });
    switch (route) {
      case 'answer-agent':
        return readNew(text, alternatives, typed, asked);
      case 'undo':
        if (!last) return [reply(t.voiceScreen.nothingToDelete)];
        return [reply((await undoItem(last.id)) ? c.undone : c.undoFailed)];
      case 'split':
        return last ? split(last, readSplitWith(text) ?? '') : [];
      case 'correct':
        return last ? correct(last, text) : [];
      case 'new': {
        // Words with no expense in them, right after a save, are most likely
        // about that save ("put a note: team lunch"): the agent reads them.
        if (
          last &&
          agentOnRef.current &&
          !answerer.parse(text) &&
          !needsFullVoice(text) &&
          parseVoiceExpenses(text, groupRefs).items.length === 0
        )
          return correct(last, text);
        if (!last && readsAsUndoLast(text)) return [reply(t.voiceScreen.nothingToDelete)];
        return readNew(text, alternatives, typed, null);
      }
    }
  };

  // Turns queue: each is read in order, and the thread shows it as it lands.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const turnRef = useRef(turn);
  useEffect(() => {
    turnRef.current = turn;
  });
  const say = useCallback(
    (heard: string, alternatives: readonly string[] = [], typed = false): Promise<void> => {
      const text = heard.trim();
      if (!text) return queue.current;
      const thinkingId = randomUUID();
      dispatch({ type: 'say', id: randomUUID(), text, thinkingId });
      queue.current = queue.current.then(async () => {
        let out: ChatItem[];
        try {
          out = await turnRef.current(text, alternatives, typed);
        } catch {
          out = [{ kind: 'reply', id: randomUUID(), text: t.voiceChat.readFailed }];
        }
        dispatch({ type: 'resolve', thinkingId, items: out });
      });
      return queue.current;
    },
    [t.voiceChat.readFailed],
  );

  const undo = useCallback(async (itemId: string): Promise<boolean> => {
    // Behind any turn still being read, so a correction cannot land on an undone card.
    await queue.current;
    return undoItem(itemId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const amountOf = (state: SavedState): string =>
    format(money(state.amount, state.currency), { locale });

  return {
    items,
    say,
    undo,
    amountOf,
    agentOn,
    agentServerOn,
    statusReady,
    consent,
    streamsToCloud,
    launchGroupId,
    launchPersonal,
    hints: launchMembers ? voiceNameHints(launchMembers) : undefined,
  };
}
