/**
 * The advanced voice flow (Pro, behind the `voice_agent` flag): the sentence the mic
 * just streamed goes to the `voice-agent` function, and what comes back is shown
 * as one plain list (one row per proposed action, tap to fix, ✕ to drop) — nothing
 * is written until a person taps the screen's one Add button. Each added action
 * runs through the same hooks the rest of the app writes with, so the offline
 * queue and sync behave as everywhere else.
 *
 * If the agent cannot be reached or the allowance is spent, the panel hands the
 * transcript back to the screen (`onFallback`), which carries on with
 * the basic path exactly as it does without the flag.
 */

import { useBlockedUsers } from '@/data/blocked';
import { withoutBlocked } from '@/lib/voiceAgentListPure';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { randomUUID } from 'expo-crypto';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, View } from 'react-native';

import {
  defaultMatchIndex,
  format as formatMoney,
  materialiseGroups,
  money,
  materialiseMembers,
  type VoiceAgentAction,
  type VoiceAgentResponse,
} from '@waves/core';
import { sanitiseMinorInput } from '@waves/core';
import { Button, Card, Divider, IconButton, iconSize, Sheet, Text, useTheme } from '@waves/ui';

import { isFinalAgentTextAnswer } from '@/lib/voiceAnswerFollowUps';
import { DraftRow } from '@/components/voice/DraftRow';
import { useReportFooter, type FooterSpec } from '@/components/voice/VoiceFooter';

import { AssistantMoneyAnswer } from '@/components/AssistantAnswerCard';
import { VoiceClarifyCard } from '@/components/VoiceClarifyCard';
import { VoiceTypedAnswer } from '@/components/VoiceTypedAnswer';
import { VoiceConfirmCard } from '@/components/VoiceConfirmCard';
import { AssistantSavedBar, type SavedBarEvent } from '@/components/AssistantSavedBar';
import { VoiceFollowUps } from '@/components/VoiceFollowUps';
import { PickChip } from '@/components/assistant/inline/PickChip';
import { CurrencySheet } from '@/components/expense/CurrencySheet';
import { DoneMoment } from '@/components/standard/DoneMoment';
import { hapticSelect } from '@/lib/assistantHaptics';
import { findHeardNames, swappedName } from '@/lib/voiceHeardPure';
import { learnedForGroup, withAliases } from '@/lib/voiceNames';
import { rememberNamePick, useVoiceNameMemory } from '@/lib/voiceNameStore';

import { nudgeToSettle } from '@/data/api';
import {
  useAddGhostMember,
  useCreateGroup,
  useRecordSettlement,
  useWriteExpense,
} from '@/data/hooks';
import { useUpsertPersonalRecord } from '@/data/personal';
import { GroupType, isViewer, type GroupRow, type MemberRow } from '@/data/types';
import { fill, useStrings, type UiStrings } from '@/i18n';
import { AmountReadingHint } from '@/components/voice/ExpenseClarification';
import { ExpenseReviewList } from '@/components/voice/ExpenseReview';
import { initialFields, resolveConfirm } from '@/lib/voiceConfirmPure';
import { useViewerId } from '@/lib/auth';
import { sendVoiceTranscript } from '@/lib/voiceAgent';
import type { AgentStage } from '@/lib/voiceFlowPure';
import { followUpsAllowed } from '@/lib/assistantCorrections';
import type { UndoEntry } from '@/lib/assistantUndo';
import { savedStateFrom, type SavedState } from '@/lib/followUpApply';
import { agentFailureOf } from '@/lib/voiceAgentPure';
import { clarifyOptionViews, otherGroupChoices, typedFollowUp } from '@/lib/voiceClarifyPure';
import type { ConfirmableAction } from '@/lib/voiceConfirmPure';
import {
  actionLabel,
  applyGroupEdit,
  currencyShown,
  editedAction,
  listFooter,
  personCandidates,
  personView,
  resolveGroupPeople,
  replyAfter,
  replyBefore,
  rowEditFrom,
  type CardStatus,
  type GroupEdit,
  type NextStep,
  type PersonPick,
  type RowEdit,
} from '@/lib/voiceAgentListPure';
import type { AgentFailure } from '@/lib/voiceEnginePure';
import {
  billWriteFromAction,
  expenseWriteFromAction,
  incomeWriteFromAction,
  personalWriteFromAction,
  planVoiceAgentActions,
  type AgentCard,
  type AgentLocalData,
  type AgentLocalGroup,
  type AgentExpenseWrite,
  type AgentPlan,
  type VoiceAgentText,
} from '@/lib/voiceAgentPlan';
import { markSessionError } from '@/lib/reviewPrompt/session';
import { useToast } from '@/lib/toast';
import { useAssistantAnswerer } from '@/lib/useAssistantAnswerer';
import { useSync } from '@/sync';

export type AgentFallbackReason = AgentFailure;

export interface VoiceAgentPanelProps {
  /** What the mic heard (streamed live) — sent to the agent, and what the fallback carries on with. */
  transcript: string;
  /** The group the mic was opened from, if any. */
  groupId: string | null;
  /**
   * A reply worked out on the phone (income or a bill the on-device reader
   * understood): shown and confirmed exactly like the agent's, and the agent is
   * never called.
   */
  localResponse?: VoiceAgentResponse | null;
  personal?: boolean;
  today: string;
  /** The agent could not help; run the basic on-device path instead. */
  onFallback: (reason: AgentFallbackReason) => void;
  /**
   * The agent wants to ask something instead of acting. Never asked first: the
   * screen keeps the sentence as a draft and shows one optional question.
   */
  onUnclear?: () => void;
  /** Open the mic again. After a clarifying question, `followUp` carries what
   *  was said and asked, so the next clip is read as the answer. */
  onRetry: (followUp?: { transcript: string; question: string }) => void;
  /** A tapped option answers the question: send `answer` as the reply. */
  onAnswer: (followUp: { transcript: string; question: string }, answer: string) => void;
  /** This clip answers the agent's earlier question. */
  followUp?: { transcript: string; question: string } | null;
  /** Everything is confirmed or discarded; Done leaves the screen. */
  onClose: () => void;
  /** Speak another command on this same screen, after a save. */
  onAddAnother?: () => void;
  onAskAgain?: () => void;
  renderAnswerFollowUps?: () => ReactNode;
  /**
   * What the person sees after a single expense is saved, in place of the
   * follow-up questions. The screen passes this for a Free account (the Pro
   * teaser); omitted, the follow-ups run as before.
   */
  renderAfterSave?: (saved: SavedState) => ReactNode;
  /** One command has ended: how, and whether it was a personal or a group expense. */
  onResolved?: (
    outcome: 'confirmed' | 'discarded',
    scope: 'personal' | 'group',
    /** True only when at least one expense was written (not income, a bill, a group, a payment). */
    expense: boolean,
  ) => void;
  /** A correction or undo on the saved bar, for telemetry. */
  onSavedBarEvent?: (event: SavedBarEvent) => void;
  /** The saved expense, on the add and after each edit (the screen's Added list). */
  onSavedState?: (state: SavedState) => void;
  /** Where the panel is (reading, proposal, question, saved), for the stage above it. */
  onStage?: (stage: AgentStage) => void;
  /** The screen's footer button for this panel: Add, or Done and Add another. */
  onFooter?: (spec: FooterSpec | null) => void;
}

export function agentText(t: UiStrings): VoiceAgentText {
  const v = t.voice;
  return {
    add: v.agentAdd,
    paid: v.agentPaid,
    you: v.agentYou,
    splitEqual: v.agentSplitEqual,
    splitJustPayer: v.agentNotSplit,
    splitExact: v.agentSplitExact,
    splitPercent: v.agentSplitPercent,
    splitShares: v.agentSplitShares,
    justYou: v.agentJustYou,
    income: v.agentIncome,
    bill: v.agentBill,
    due: v.agentDue,
    settle: v.agentSettle,
    remind: v.agentRemind,
    createGroup: v.agentCreateGroup,
    withPeople: v.agentWithPeople,
    addMember: v.agentAddMember,
    unknownGroup: v.agentUnknownGroup,
    unknownPerson: v.agentUnknownPerson,
    noRateYet: t.fx.noRateYet,
  };
}

/** The reader's groups and who is in them, read from the local mirror. */
export function useAgentLocalData(viewerId: string | null): AgentLocalData {
  const { mirror, queue } = useSync();
  // A blocked person is never named or linked, here as everywhere else (see hooks.ts).
  const { blockedIds } = useBlockedUsers();
  return useMemo(() => {
    const groups: AgentLocalGroup[] = [];
    for (const group of materialiseGroups(mirror, queue) as unknown as GroupRow[]) {
      const members = (
        materialiseMembers(mirror, queue, { groupId: group.id }) as unknown as MemberRow[]
      ).filter((member) => member.left_at === null);
      groups.push({
        id: group.id,
        name: group.name?.trim() || '',
        currency: group.default_currency,
        convertsToGroupCurrency: group.convert_to_group_currency === true,
        photoPath: group.photo_path,
        coverEmoji: group.cover_emoji,
        units: group.units,
        members: withoutBlocked(members, blockedIds).map((member) => ({
          id: member.id,
          name: member.profile?.display_name ?? member.ghost_name ?? '',
          isViewer: isViewer(member, viewerId),
          avatarUrl: member.profile?.avatar_url ?? null,
          profileId: member.profile_id ?? null,
          email: member.invite_email ?? null,
          phone: member.invite_phone ?? null,
        })),
      });
    }
    return { groups };
  }, [mirror, queue, viewerId, blockedIds]);
}

const GROUP_TYPES: readonly string[] = Object.values(GroupType);

export function VoiceAgentPanel({
  transcript,
  groupId,
  localResponse,
  personal,
  today,
  onFallback,
  onUnclear,
  onRetry,
  onAnswer,
  followUp,
  onClose,
  renderAfterSave,
  onAddAnother,
  onAskAgain,
  renderAnswerFollowUps,
  onResolved,
  onSavedBarEvent,
  onSavedState,
  onStage,
  onFooter,
}: VoiceAgentPanelProps) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const viewerId = useViewerId();
  const local = useAgentLocalData(viewerId);
  const answerer = useAssistantAnswerer();
  const text = useMemo(() => agentText(t), [t]);

  const [response, setResponse] = useState<Awaited<ReturnType<typeof sendVoiceTranscript>> | null>(
    () => (localResponse ? { kind: 'ok', response: localResponse } : null),
  );
  const asked = useRef(false);
  // Latest callbacks, so the one call below never re-fires on a new closure.
  const fallbackRef = useRef(onFallback);
  useEffect(() => {
    fallbackRef.current = onFallback;
  });

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    // Read on the phone already: nothing to ask.
    if (localResponse) return;
    let live = true;
    void sendVoiceTranscript({
      transcript,
      groupId,
      personal,
      locale,
      today,
      followUp,
    }).then((result) => {
      if (!live) return;
      if (result.kind === 'ok') setResponse(result);
      else fallbackRef.current(agentFailureOf(result));
    });
    return () => {
      live = false;
    };
    // The sentence, group and locale are fixed for this panel's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // "300 and 44" read as one 344 until the owner picks "2 expenses".
  const [keepSeparate, setKeepSeparate] = useState(false);
  const plan: AgentPlan | null = useMemo(
    () =>
      response?.kind === 'ok'
        ? planVoiceAgentActions(response.response, local, text, keepSeparate)
        : null,
    [response, local, text, keepSeparate],
  );

  const unclearRef = useRef(onUnclear);
  useEffect(() => {
    unclearRef.current = onUnclear;
  });
  const clarifies = Boolean(plan?.clarify);
  useEffect(() => {
    if (clarifies) unclearRef.current?.();
  }, [clarifies]);

  const [status, setStatus] = useState<Record<string, CardStatus>>({});
  const statusOf = (key: string): CardStatus => status[key] ?? 'pending';
  const setCardStatus = useCallback((key: string, next: CardStatus): void => {
    setStatus((current) => ({ ...current, [key]: next }));
  }, []);
  const [confirmAllSeq, setConfirmAllSeq] = useState(0);
  // Set once the single confirmed expense is saved: the follow-up questions take over.
  const [savedFollowUp, setSavedFollowUp] = useState<{
    state: SavedState;
    write: AgentExpenseWrite | null;
  } | null>(null);

  // A hand-off the follow-ups did (a lend, a duplicate removed), so the bar can undo it.
  const [handoff, setHandoff] = useState<UndoEntry | null>(null);

  // What was changed on a create-group card: its currency, and who each name is.
  const [groupEdits, setGroupEdits] = useState<Record<string, GroupEdit>>({});
  // The cards as they will run: a create-group card carries its picked currency and people.
  const cards = useMemo(
    () =>
      (plan?.cards ?? []).map((card) =>
        card.action.type === 'create_group'
          ? { ...card, action: applyGroupEdit(card.action, groupEdits[card.key], local) }
          : card,
      ),
    [plan, groupEdits, local],
  );
  const replyText = useMemo(
    () => ({
      createGroup: t.voiceScreen.replyCreateGroup,
      createGroupSolo: t.voiceScreen.replyCreateGroupSolo,
      one: t.voiceScreen.replyOne,
      many: t.voice.replyMany,
      and: t.voiceScreen.replyAnd,
      doneGroup: t.voiceScreen.doneGroup,
      doneExpense: t.voiceScreen.doneExpense,
      donePayment: t.voiceScreen.donePayment,
      doneMany: t.voice.doneMany,
      done: t.voiceScreen.doneGeneric,
    }),
    [t],
  );

  const toast = useToast();
  const rows = cards.map((card) => ({
    problem: card.problem,
    status: statusOf(card.key),
  }));
  const savedExpense = cards.some(
    (card) =>
      statusOf(card.key) === 'done' &&
      (card.action.type === 'add_expense' || card.action.type === 'add_personal'),
  );
  const footer = listFooter(rows);
  const anyDone = rows.some((row) => row.status === 'done');
  // One proposed expense and nothing else: the confirmation card, with its fields
  // editable in place. Anything more (several actions, a settle-up, an answer or
  // a question) is the list below.
  const first =
    plan && !plan.answer && !plan.clarify && followUpsAllowed(plan.cards)
      ? plan.cards[0]
      : undefined;
  const solo = first && confirmable(first.action) ? first.action : null;

  // Tell the screen where this panel is, so the stage above it (mic, status line,
  // transcript) says the same thing without being rebuilt.
  const stage: AgentStage = !plan
    ? 'working'
    : savedFollowUp || (footer.kind === 'done' && anyDone)
      ? 'saved'
      : plan.clarify
        ? 'question'
        : 'ready';
  const stageRef = useRef(onStage);
  useEffect(() => {
    stageRef.current = onStage;
  });
  useEffect(() => {
    stageRef.current?.(stage);
  }, [stage]);

  // The one action under the panel. The confirmation card reports its own Add;
  // otherwise it is Add / Add all for the list, then Done and Add another.
  const finish = (): void => {
    if (anyDone) toast.show(t.voice.agentDone);
    onResolved?.(anyDone ? 'confirmed' : 'discarded', 'group', savedExpense);
    onClose();
  };
  const another = (resolved: boolean): FooterSpec['secondary'] =>
    onAddAnother
      ? {
          label: t.voiceScreen.addAnother,
          onPress: () => {
            if (resolved) onResolved?.('confirmed', 'group', savedExpense);
            onAddAnother();
          },
        }
      : undefined;
  const finalTextAnswer = isFinalAgentTextAnswer(plan);
  const spec: FooterSpec =
    finalTextAnswer && onAskAgain
      ? { primary: { label: t.voiceScreen.askSomethingElse, onPress: onAskAgain } }
      : savedFollowUp
        ? { primary: { label: t.voiceScreen.done, onPress: onClose }, secondary: another(false) }
        : plan?.clarify || solo
          ? {}
          : footer.kind === 'add'
            ? {
                primary: {
                  // Names what will really happen, from the parsed actions still to run.
                  label: actionLabel(
                    locale,
                    cards
                      .filter(
                        (card) =>
                          !card.problem &&
                          (statusOf(card.key) === 'pending' || statusOf(card.key) === 'failed'),
                      )
                      .map((card) => card.action),
                    {
                      createGroup: t.voiceScreen.actCreateGroup,
                      addExpense: t.voiceScreen.addExpense,
                      recordPayment: t.voiceScreen.actRecordPayment,
                      remind: t.voiceScreen.actRemind,
                      addPerson: t.voiceScreen.actAddPerson,
                      save: t.voiceScreen.actSave,
                      doAll: t.voice.actDoAll,
                      none: t.voiceScreen.actNone,
                    },
                  ),
                  disabled: footer.disabled,
                  onPress: () => setConfirmAllSeq((current) => current + 1),
                },
              }
            : footer.kind === 'done'
              ? {
                  primary: { label: t.voiceScreen.done, onPress: finish },
                  secondary: footer.addAnother ? another(true) : undefined,
                }
              : {};
  useReportFooter(solo && !savedFollowUp ? undefined : onFooter, spec);

  // The stage above already says "Understanding…" with its busy mic: no second wait.
  if (!plan) return null;

  const nothing = plan.cards.length === 0 && !plan.answer && !plan.clarify;
  // A question about the person's own spend is answered here from the ledger,
  // whatever the server said: it cannot see the personal ledger at all.
  const moneyQuery = plan.cards.length === 0 ? answerer.parse(plan.transcript || transcript) : null;

  if (solo && first) {
    if (savedFollowUp) {
      return renderAfterSave ? (
        renderAfterSave(savedFollowUp.state)
      ) : (
        <VoiceFollowUps
          initial={savedFollowUp.state}
          groupWrite={savedFollowUp.write}
          local={local}
          today={today}
          onClose={onClose}
          onUndoable={setHandoff}
          onSavedStateChange={onSavedState}
          addNow
          heard={plan.transcript || transcript}
          renderSavedBar={(bar) => (
            <AssistantSavedBar
              context={bar}
              controls={bar.controls}
              groupWrite={savedFollowUp.write}
              local={local}
              today={today}
              externalEntry={handoff}
              onEvent={onSavedBarEvent}
            />
          )}
        />
      );
    }
    return (
      <ConfirmExpense
        action={solo}
        joinedFrom={plan.joinedFrom}
        onSplitJoined={() => setKeepSeparate(true)}
        transcript={plan.transcript || transcript}
        local={local}
        today={today}
        onFooter={onFooter}
        onAdded={(saved) => {
          setCardStatus(first.key, 'done');
          onResolved?.('confirmed', solo.type === 'add_personal' ? 'personal' : 'group', true);
          // Pro-only by construction: this panel exists only where the agent does.
          setSavedFollowUp(saved);
          onSavedState?.(saved.state);
        }}
      />
    );
  }

  return (
    <View style={{ gap: theme.spacing.md }}>
      {moneyQuery ? (
        <AssistantMoneyAnswer query={moneyQuery} onNavigate={onClose} voiceStyle />
      ) : plan.clarify && clarifyOptionViews(plan.clarifyOptions).length > 0 ? (
        <VoiceClarifyCard
          question={plan.clarify}
          options={plan.clarifyOptions}
          moreChoices={otherGroupChoices(
            clarifyOptionViews(plan.clarifyOptions),
            local.groups.map((group) => ({
              name: group.name,
              // Who else is in it, so two groups with similar names tell apart.
              detail: group.members
                .filter((member) => !member.isViewer && member.name)
                .map((member) => member.name)
                .slice(0, 3)
                .join(', '),
            })),
          )}
          onPick={(answer) =>
            onAnswer(
              { transcript: plan.transcript || transcript, question: plan.clarify ?? '' },
              answer,
            )
          }
        />
      ) : plan.clarify || nothing ? (
        <Card>
          <View style={{ gap: theme.spacing.sm }}>
            <Text accessibilityRole="header" style={{ fontWeight: '700' }}>
              {plan.clarify ?? t.voice.agentNothingToDo}
            </Text>
            {plan.clarify ? (
              <VoiceTypedAnswer
                autoFocus={false}
                onSubmit={(typed) => {
                  const follow = typedFollowUp(
                    typed,
                    plan.transcript || transcript,
                    plan.clarify ?? '',
                  );
                  if (follow) {
                    const { answer, ...followUp } = follow;
                    onAnswer(followUp, answer);
                  }
                }}
                onVoice={() =>
                  onRetry({
                    transcript: plan.transcript || transcript,
                    question: plan.clarify ?? '',
                  })
                }
              />
            ) : null}
          </View>
        </Card>
      ) : plan.answer ? (
        <Card>
          <Text variant="subheading">{plan.answer}</Text>
        </Card>
      ) : null}

      {finalTextAnswer ? renderAnswerFollowUps?.() : null}

      {/* A question open means nothing else is shown until it is answered. */}
      {!plan.clarify && cards.some((card) => statusOf(card.key) !== 'discarded') ? (
        <>
          <ReplyLine
            cards={cards.filter((card) => statusOf(card.key) !== 'discarded')}
            statusOf={statusOf}
            replyText={replyText}
            onAnother={another(true)?.onPress}
          />
          <Card padded={false} style={{ overflow: 'hidden' }}>
            {cards
              .filter((card) => statusOf(card.key) !== 'discarded')
              .map((card, index) => (
                <View key={card.key}>
                  {index > 0 ? <Divider /> : null}
                  <AgentRow
                    card={card}
                    spoken={
                      plan.cards.find((original) => original.key === card.key)?.action ??
                      card.action
                    }
                    groupEdit={groupEdits[card.key]}
                    onGroupEdit={(next) =>
                      setGroupEdits((current) => ({ ...current, [card.key]: next }))
                    }
                    local={local}
                    today={today}
                    status={statusOf(card.key)}
                    onStatus={(next) => setCardStatus(card.key, next)}
                    confirmAllSeq={confirmAllSeq}
                  />
                </View>
              ))}
          </Card>
        </>
      ) : null}
    </View>
  );
}

/**
 * The one assistant-style line above the cards: what is about to happen, in plain
 * words; once everything has run, "Done — …" with the next steps as chips.
 */
function ReplyLine({
  cards,
  statusOf,
  replyText,
  onAnother,
}: {
  cards: readonly AgentCard[];
  statusOf: (key: string) => CardStatus;
  replyText: Parameters<typeof replyBefore>[2];
  onAnother?: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const settled = cards.every((card) => statusOf(card.key) === 'done');
  if (!settled) {
    const text = replyBefore(
      locale,
      cards
        .filter((card) => !card.problem && statusOf(card.key) !== 'done')
        .map((card) => card.action),
      replyText,
    );
    return text ? <Text variant="subheading">{text}</Text> : null;
  }
  const actions = cards.map((card) => card.action);
  const { text, steps } = replyAfter(locale, actions, replyText);
  const labels: Record<NextStep, string> = {
    addFirstExpense: t.voiceScreen.stepAddFirstExpense,
    addAnother: t.voiceScreen.addAnother,
  };
  // Both steps speak the next sentence on this same screen: no route jump.
  const offered = onAnother ? steps : [];
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
        <DoneMoment size={iconSize.md} />
        <Text variant="subheading" style={{ flex: 1 }}>
          {text}
        </Text>
      </View>
      {offered.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
          {offered.map((step) => (
            <PickChip
              key={step}
              selected={false}
              label={labels[step]}
              onPress={() => {
                hapticSelect();
                onAnother?.();
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function confirmable(action: VoiceAgentAction): action is ConfirmableAction {
  return action.type === 'add_expense' || action.type === 'add_personal';
}

/** Writes the confirmed expense, the same way the list's Add does — only on the
 *  reader's Add tap: a spoken expense is never written unseen. */
function ConfirmExpense({
  action,
  joinedFrom,
  onSplitJoined,
  transcript,
  local,
  today,
  onAdded,
  onFooter,
}: {
  action: ConfirmableAction;
  /** The two amounts read as this one: offered back as two expenses. */
  joinedFrom?: [string, string];
  onSplitJoined?: () => void;
  transcript: string;
  local: AgentLocalData;
  today: string;
  onAdded: (saved: { state: SavedState; write: AgentExpenseWrite | null }) => void;
  onFooter?: (spec: FooterSpec | null) => void;
}) {
  // Minted once, so a retry after a failure reuses the id and appends no duplicate.
  const [expenseId] = useState(() => randomUUID());
  const initialGroupId = action.type === 'add_expense' ? action.groupId : '';
  const [groupId, setGroupId] = useState(initialGroupId);
  const writeExpense = useWriteExpense(groupId);
  const upsertPersonal = useUpsertPersonalRecord();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const viewerId = useViewerId();
  const nameMemory = useVoiceNameMemory(viewerId);

  // Who was swapped for whom on the card before Add answers the heard names.
  const learnFromEdit = (resolved: ConfirmableAction): void => {
    if (action.type !== 'add_expense' || resolved.type !== 'add_expense') return;
    if (resolved.groupId !== action.groupId) return;
    const people = (a: typeof action): string[] => [
      ...new Set([a.paidByMemberId, ...a.split.shares.map((share) => share.memberId)]),
    ];
    const members = withAliases(
      (local.groups.find((g) => g.id === action.groupId)?.members ?? []).map((m) => ({
        id: m.id,
        name: m.name,
        isMe: m.isViewer,
      })),
      nameMemory,
      action.groupId,
    );
    const names = findHeardNames(
      transcript,
      members,
      people(action),
      learnedForGroup(nameMemory, action.groupId),
    );
    const swap = swappedName(names, people(action), people(resolved));
    if (swap)
      void rememberNamePick(viewerId, {
        heard: swap.heard,
        memberId: swap.to,
        groupId: action.groupId,
        members,
      });
  };

  const add = async (resolved: ConfirmableAction): Promise<void> => {
    setBusy(true);
    setFailed(false);
    try {
      let groupWrite: AgentExpenseWrite | null = null;
      if (resolved.type === 'add_personal') {
        await upsertPersonal.mutateAsync(personalWriteFromAction(resolved, expenseId, today));
      } else {
        const group = local.groups.find((candidate) => candidate.id === resolved.groupId);
        const write = expenseWriteFromAction(resolved, group, expenseId, today);
        if (!write) throw new Error('expense does not hold together');
        await writeExpense.mutateAsync(write);
        groupWrite = write;
      }
      learnFromEdit(resolved);
      onAdded({ state: savedStateFrom(resolved, groupWrite, expenseId, today), write: groupWrite });
    } catch {
      markSessionError();
      setFailed(true);
      setBusy(false);
    }
  };

  const { t, locale } = useStrings();
  const theme = useTheme();
  const [editing, setEditing] = useState(false);
  const [sheetFooter, setSheetFooter] = useState<FooterSpec | null>(null);
  const youLabel = t.voice.agentYou;
  const group =
    action.type === 'add_expense' ? local.groups.find((g) => g.id === action.groupId) : undefined;
  // One entry reads as the same compact row as several; only an expense that still lacks its
  // group keeps the full card, because the group is its open question.
  const compact = action.type === 'add_personal' || !!group;
  const fields = useMemo(() => initialFields(action, local, youLabel), [action, local, youLabel]);
  const resolution = useMemo(
    () => resolveConfirm(action, fields, fields, local, youLabel, t.voice.anExpense),
    [action, fields, local, youLabel, t.voice.anExpense],
  );
  const minorText = (minor: string, currency: string): string => {
    try {
      return formatMoney(money(BigInt(minor), currency), { locale, trimZeros: true });
    } catch {
      return minor;
    }
  };
  const amountText = minorText(action.amountMinor, action.currency);
  const [kept, setKept] = useState(false);
  const categoryLabel = fields.category
    ? ((t.categories as Record<string, string>)[fields.category] ?? null)
    : null;
  const row = {
    key: expenseId,
    category: fields.category,
    title: fields.description.trim() || t.voice.anExpense,
    secondary: categoryLabel
      ? fill(t.askWaves.categoryDate, { category: categoryLabel, date: t.askWaves.today })
      : t.askWaves.today,
    amountText,
    unresolved: false,
    hint: Boolean(joinedFrom) && !kept,
  };
  useReportFooter(editing || !compact ? undefined : onFooter, {
    primary: {
      label: busy
        ? t.voiceScreen.statusSaving
        : fill(t.askWaves.saveOneTotal, { amount: amountText }),
      disabled: !resolution.ok || busy,
      onPress: () => {
        if (resolution.ok) void add(resolution.action);
      },
    },
  });

  const card = (
    <VoiceConfirmCard
      action={action}
      transcript={transcript}
      local={local}
      busy={busy}
      failed={failed}
      onGroupChange={(next) => setGroupId(next ?? '')}
      onAdd={(resolved) => void add(resolved)}
      onFooter={compact ? setSheetFooter : onFooter}
    />
  );
  if (!compact) return card;
  return (
    <View style={{ gap: theme.spacing.md }}>
      <ExpenseReviewList
        rows={[row]}
        editLabel={t.askWaves.editExpense}
        onOpen={() => setEditing(true)}
        renderQuestion={() =>
          joinedFrom && onSplitJoined && !kept ? (
            <AmountReadingHint
              joined={amountText}
              split={fill(t.askWaves.twoExpenses, {
                a: minorText(joinedFrom[0], action.currency),
                b: minorText(joinedFrom[1], action.currency),
              })}
              onKeep={() => setKept(true)}
              onSplit={onSplitJoined}
            />
          ) : null
        }
      />
      <Text variant="caption" tone="muted">
        {group ? group.name : t.voice.agentJustYou}
      </Text>
      {failed ? <Text tone="muted">{t.voice.agentCouldNotRun}</Text> : null}
      <Sheet
        visible={editing}
        onClose={() => {
          setEditing(false);
          // The card's edits are dropped on close, so the group they picked goes with them:
          // the footer Save writes the original action through the original group.
          setGroupId(initialGroupId);
        }}
        title={t.askWaves.editExpense}
        closeLabel={t.common.close}
      >
        <ScrollView style={{ maxHeight: 460 }} keyboardShouldPersistTaps="handled">
          {editing ? card : null}
        </ScrollView>
        {sheetFooter?.primary ? (
          <Button
            label={sheetFooter.primary.label}
            fullWidth
            disabled={sheetFooter.primary.disabled}
            onPress={sheetFooter.primary.onPress}
          />
        ) : null}
      </Sheet>
    </View>
  );
}

/**
 * One proposed action as a plain row: "₹8,000 · Groceries" for an expense (tap to
 * fix the amount or words, ✕ to drop it), the one-line summary for anything else.
 * It writes itself when the list's Add button bumps `confirmAllSeq`.
 */
function AgentRow({
  card,
  spoken,
  groupEdit,
  onGroupEdit,
  local,
  today,
  status,
  onStatus,
  confirmAllSeq,
}: {
  card: AgentCard;
  /** The action as heard, before a create-group card's picks were applied. */
  spoken: VoiceAgentAction;
  groupEdit?: GroupEdit;
  onGroupEdit: (next: GroupEdit) => void;
  local: AgentLocalData;
  today: string;
  status: CardStatus;
  onStatus: (next: CardStatus) => void;
  confirmAllSeq: number;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const youLabel = t.voice.agentYou;

  // The amount and words a person has fixed in place; null until they touch the row.
  const [edit, setEdit] = useState<RowEdit | null>(null);
  const proposed = card.action;
  const expense = confirmable(proposed) ? proposed : null;
  const value = edit ?? (expense ? rowEditFrom(expense, local, youLabel) : null);
  const edited =
    expense && edit ? editedAction(expense, local, youLabel, t.voice.anExpense, edit) : null;
  const invalid = expense !== null && edit !== null && edited === null;
  const action: VoiceAgentAction = edited ?? proposed;
  const actionGroupId = 'groupId' in action ? action.groupId : '';

  // Minted once per row, so a retry after a failure reuses the same ids and
  // appends no duplicate (the same pattern the basic review uses).
  const [expenseId] = useState(() => randomUUID());
  const [newGroupId] = useState(() => randomUUID());
  const [newMemberId] = useState(() => randomUUID());

  const writeExpense = useWriteExpense(actionGroupId);
  const recordSettlement = useRecordSettlement(actionGroupId);
  const createGroup = useCreateGroup();
  const addGhost = useAddGhostMember(action.type === 'create_group' ? newGroupId : actionGroupId);
  const upsertPersonal = useUpsertPersonalRecord();

  const group = local.groups.find((candidate) => candidate.id === actionGroupId);

  const run = async (): Promise<void> => {
    if (card.problem || invalid) return;
    onStatus('running');
    try {
      switch (action.type) {
        case 'add_expense': {
          const write = expenseWriteFromAction(action, group, expenseId, today);
          if (!write) throw new Error('expense does not hold together');
          await writeExpense.mutateAsync(write);
          break;
        }
        case 'add_personal': {
          await upsertPersonal.mutateAsync(personalWriteFromAction(action, expenseId, today));
          break;
        }
        case 'add_income':
          await upsertPersonal.mutateAsync(incomeWriteFromAction(action, expenseId, today));
          break;
        case 'add_bill':
          await upsertPersonal.mutateAsync(billWriteFromAction(action, expenseId));
          break;
        case 'record_settlement':
          // The plan marks a rate-less settle as a problem; this is the floor.
          if (group?.convertsToGroupCurrency && action.currency !== group.currency) {
            throw new Error('no rate yet');
          }
          await recordSettlement.mutateAsync({
            groupId: action.groupId,
            fromMemberId: action.fromMemberId,
            toMemberId: action.toMemberId,
            amount: BigInt(action.amountMinor),
            rail: 'cash',
            currency: action.currency,
          });
          break;
        case 'nudge':
          try {
            await nudgeToSettle({
              groupId: action.groupId,
              toMemberId: action.toMemberId,
              currency: action.currency,
            });
          } catch (caught) {
            // "Already reminded today" is a normal answer, not a failure.
            const message = caught instanceof Error ? caught.message : '';
            if (!/NUDGE_RATE_LIMIT/i.test(message)) throw caught;
          }
          break;
        case 'create_group':
          await createGroup.mutateAsync({
            groupId: newGroupId,
            creatorMemberId: newMemberId,
            name: action.name.trim(),
            type: (GROUP_TYPES.includes(action.groupType)
              ? action.groupType
              : GroupType.Other) as GroupType,
            currency: action.currency,
          });
          // A person already on Waves is added as themselves, a matched placeholder
          // keeps its contact; only "new" is a bare placeholder.
          for (const person of resolveGroupPeople(
            spoken.type === 'create_group' ? spoken.memberNames : action.memberNames,
            groupEdit,
            local,
          )) {
            if (person.name) await addGhost.mutateAsync(person);
          }
          break;

        case 'add_member': {
          const exists = group?.members.some(
            (member) => member.name.trim().toLowerCase() === action.name.trim().toLowerCase(),
          );
          if (!exists) await addGhost.mutateAsync(action.name.trim());
          break;
        }
      }
      onStatus('done');
    } catch {
      markSessionError();
      onStatus('failed');
    }
  };
  // The list's Add bumps the sequence; every row still waiting (or that failed) runs itself.
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });
  const lastSeq = useRef(0);
  useEffect(() => {
    if (confirmAllSeq === lastSeq.current) return;
    lastSeq.current = confirmAllSeq;
    if (status === 'pending' || status === 'failed') void runRef.current();
  }, [confirmAllSeq, status]);

  const done = status === 'done';
  const busy = status === 'running';
  const caption = card.problem
    ? { text: t.voice.agentProblem, negative: true }
    : invalid
      ? { text: t.voice.confirmNeedAmount, negative: true }
      : status === 'failed'
        ? { text: t.voice.agentCouldNotRun, negative: true }
        : null;

  if (expense && value) {
    return (
      <DraftRow
        draft={{
          key: card.key,
          amount: value.amountText,
          note: value.description,
          category: (edited ?? expense).category ?? null,
        }}
        currency={expense.currency}
        locale={locale}
        locked={done || busy}
        onEdit={(_key, patch) =>
          setEdit({
            amountText:
              patch.amount !== undefined
                ? sanitiseMinorInput(patch.amount, expense.currency)
                : value.amountText,
            description: patch.note ?? value.description,
          })
        }
        onRemove={() => onStatus('discarded')}
        fallbackNote={t.voice.anExpense}
        editLabel={t.common.edit}
        removeLabel={t.captures.delete}
        amountLabel={t.captures.amount}
        noteLabel={t.captures.description}
        notePlaceholder={t.captures.descriptionPlaceholder}
        caption={caption}
      />
    );
  }

  if (action.type === 'create_group' && spoken.type === 'create_group') {
    return (
      <GroupCardRow
        headline={card.segments[0] ?? ''}
        action={action}
        spoken={spoken.memberNames}
        local={local}
        edit={groupEdit}
        onEdit={onGroupEdit}
        locked={done || busy}
        caption={caption?.text ?? null}
        done={done}
        onDiscard={() => onStatus('discarded')}
      />
    );
  }

  const [headline, ...rest] = card.segments;
  return (
    <View style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ flex: 1, gap: 2, padding: theme.spacing.md }}>
        <Text style={{ fontWeight: '600' }}>{headline}</Text>
        {rest.length > 0 ? (
          <Text variant="caption" tone="muted">
            {rest.join(' · ')}
          </Text>
        ) : null}
        {caption ? (
          <Text variant="caption" tone="negative">
            {caption.text}
          </Text>
        ) : null}
      </View>
      {done ? (
        <View style={{ padding: theme.spacing.md }}>
          <Ionicons name="checkmark-circle" size={iconSize.md} color={theme.color.brand} />
        </View>
      ) : busy ? null : (
        <IconButton label={t.captures.delete} onPress={() => onStatus('discarded')}>
          <Ionicons name="close" size={iconSize.md} color={theme.color.textFaint} />
        </IconButton>
      )}
    </View>
  );
}

/**
 * A create-group card: the name, a tappable currency, and each person with where
 * they were matched from ("Joseph · from Goa trip") or "new". Tapping a person
 * opens their matches in place, with "New person" last — one question at a time.
 */
function GroupCardRow({
  headline,
  action,
  spoken,
  local,
  edit,
  onEdit,
  locked,
  caption,
  done,
  onDiscard,
}: {
  headline: string;
  action: Extract<VoiceAgentAction, { type: 'create_group' }>;
  /** The names as heard. */
  spoken: readonly string[];
  local: AgentLocalData;
  edit?: GroupEdit;
  onEdit: (next: GroupEdit) => void;
  locked: boolean;
  caption: string | null;
  done: boolean;
  onDiscard: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [pickingCurrency, setPickingCurrency] = useState(false);
  const s = t.voiceScreen;

  const pickFor = (index: number, candidates: ReturnType<typeof personCandidates>): PersonPick =>
    edit?.picks && index in edit.picks
      ? (edit.picks[index] ?? null)
      : defaultMatchIndex(spoken[index] ?? '', candidates);
  const setPick = (index: number, pick: PersonPick): void => {
    hapticSelect();
    onEdit({ ...edit, picks: { ...edit?.picks, [index]: pick } });
    setOpenIndex(null);
  };

  return (
    <View style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ fontWeight: '600', flex: 1 }}>{headline}</Text>
        {done ? (
          <Ionicons name="checkmark-circle" size={iconSize.md} color={theme.color.brand} />
        ) : locked ? null : (
          <IconButton label={t.captures.delete} onPress={onDiscard}>
            <Ionicons name="close" size={iconSize.md} color={theme.color.textFaint} />
          </IconButton>
        )}
      </View>
      <View style={{ flexDirection: 'row' }}>
        <PickChip
          selected={false}
          icon="cash-outline"
          label={currencyShown(locale, action.currency)}
          disabled={locked}
          onPress={() => setPickingCurrency(true)}
        />
      </View>
      {spoken.map((name, index) => {
        const candidates = personCandidates(name, local);
        const view = personView(name, candidates, pickFor(index, candidates), {
          from: s.personFrom,
          isNew: s.personNew,
        });
        return (
          <View key={`${name}-${index}`} style={{ gap: theme.spacing.xs }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${view.name}, ${view.note}`}
              disabled={locked || view.choices === 0}
              onPress={() => setOpenIndex(openIndex === index ? null : index)}
              style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 }}
            >
              <Ionicons name="person-outline" size={iconSize.sm} color={theme.color.textFaint} />
              <Text>{view.name}</Text>
              <Text variant="caption" tone="muted">
                · {view.note}
              </Text>
              {view.choices > 0 && !locked ? (
                <Ionicons name="chevron-down" size={iconSize.sm} color={theme.color.textFaint} />
              ) : null}
            </Pressable>
            {openIndex === index && !locked ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
                {candidates.map((candidate, at) => (
                  <PickChip
                    key={candidate.name}
                    selected={pickFor(index, candidates) === at}
                    label={`${candidate.name} · ${s.personFrom.replace('{group}', candidate.from)}`}
                    onPress={() => setPick(index, at)}
                  />
                ))}
                <PickChip
                  selected={pickFor(index, candidates) === null}
                  label={s.personNewPerson}
                  onPress={() => setPick(index, null)}
                />
              </View>
            ) : null}
          </View>
        );
      })}
      {caption ? (
        <Text variant="caption" tone="negative">
          {caption}
        </Text>
      ) : null}
      {pickingCurrency ? (
        <CurrencySheet
          value={action.currency}
          onPick={(code) => {
            onEdit({ ...edit, currency: code });
            setPickingCurrency(false);
          }}
          onClose={() => setPickingCurrency(false)}
        />
      ) : null}
    </View>
  );
}
