/**
 * The mic's entry flow on one screen: idle → listening → review → saved, nothing jumping between
 * steps. Speech or typed text becomes entries (the on-device parser, also on every partial
 * transcript); the person checks them, resolves any choice, and saves into the space the mic was
 * opened from. Commands and questions are handed to the assistant screen, not handled here.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';
import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, ScrollView, useWindowDimensions, View } from 'react-native';
import Reanimated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { currencySymbol, format as formatMoney, money, type CurrencyCode } from '@waves/core';
import { Button, iconSize, Text, useTheme } from '@waves/ui';

import { useLabelledCategoryCatalog } from '@/components/Category';
import { VoiceConsentSheet } from '@/components/VoiceConsentSheet';
import { VoiceMicPanel, warmVoiceCapture } from '@/components/VoiceMicPanel';
import type { CaptureStage } from '@/components/VoiceCapture';
import { TellHeader } from '@/components/voice/TellHeader';
import { VoiceSessionError } from '@/components/voice/VoiceSessionError';
import { useEntryWriter, type EntrySpace } from '@/hooks/voice/useEntryWriter';
import { useVoiceCaptureConfig } from '@/hooks/voice/useVoiceCaptureConfig';
import { useVoiceAgentStatus } from '@/data/hooks';
import { useStrings, plural } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { consentHold } from '@/lib/voice/consentHold';
import { useVoiceConsent } from '@/lib/voiceConsentStore';
import { hapticSuccess } from '@/lib/assistantHaptics';
import { trackAssistant } from '@/lib/assistantTelemetry';
import { useDefaultCurrency } from '@/lib/currency';
import { useReducedMotion } from '@/lib/reducedMotion';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import { dateFrom } from '@/lib/expenseDay';
import { router } from '@/lib/navigation';
import { markLinkHandled } from '@/lib/pendingLink';
import { noteWow } from '@/lib/reviewPrompt/store';
import { todayIso } from '@/lib/expenseForm';
import {
  amountMinor,
  answerQuestion,
  isReady,
  needsCheckCount,
  parseEntries,
  saveSummary,
  typeAmount,
  undoBatch,
  type EntryContext,
  type EntryDraft,
  type SavedBatch,
} from '@/lib/voiceEntry/entries';
import { isIssuedLinkNonce, issueLinkNonce } from '@/lib/voiceLinkTrustPure';
import { resolveVoiceSpace } from '@/lib/voiceSpace';
import { useOpenSpaces, useVoiceDefaultSpace } from '@/lib/voiceSpaceStore';
import { isWidgetSrc } from '@/lib/captureSource';
import { markWidgetUsed } from '@/lib/widgetIntro';

import { EntryIdle } from './EntryIdle';
import { mantaWidth } from '@/components/companion/mantaTheme';
import { MantaFlightProvider, MantaSpot, type Spot } from './MantaFlight';
import { RoundMic, SpaceChip, TypeField } from './EntryParts';
import { EntryHeard, EntryList, EntrySavedCard, type EntryFmt } from './EntryReview';

/** Held at least this long, a press is a hold: letting go finishes. Shorter is a tap. */

type Phase = 'idle' | 'listening' | 'review';

export function VoiceEntryScreen() {
  const theme = useTheme();
  const reduce = useReducedMotion();
  const { t, locale } = useStrings();
  const s = t.voiceEntry;
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const dc = useDefaultCurrency();
  const params = useLocalSearchParams<{
    group?: string;
    heard?: string;
    hn?: string;
    scope?: string;
    src?: string;
  }>();
  const catalog = useLabelledCategoryCatalog();
  const captureConfig = useVoiceCaptureConfig();

  // Same consent rule as the assistant screen: nothing streams until the person has answered the
  // consent sheet, and the mic waits for that answer so the sheet never opens over a live capture.
  const viewerId = useViewerId();
  const agentStatus = useVoiceAgentStatus();
  const voiceConsent = useVoiceConsent(viewerId);
  const [consentDeclined, setConsentDeclined] = useState(false);
  const [statusWaitOver, setStatusWaitOver] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setStatusWaitOver(true), 1500);
    return () => clearTimeout(id);
  }, []);
  const consentSheetOpen =
    agentStatus.enabled &&
    voiceConsent.ready &&
    voiceConsent.state === 'needed' &&
    !consentDeclined;
  const micHold = consentHold({
    sheetOpen: consentSheetOpen,
    agentServerOn: agentStatus.enabled,
    consentReady: voiceConsent.ready,
    statusReady: agentStatus.ready,
    lastKnownOff: agentStatus.lastKnown === false,
    statusWaitOver,
  });

  // ── where it is saved ────────────────────────────────────────────────────────────────
  const { rows: spaceRows, ids: spaceIds } = useOpenSpaces();
  const { defaultId } = useVoiceDefaultSpace();
  const launchGroup = typeof params.group === 'string' ? params.group : null;
  const launchPersonal = params.scope === 'personal' && !launchGroup;
  const initialSpace = resolveVoiceSpace({
    launchId: launchGroup,
    defaultId: launchPersonal ? null : defaultId,
    memberIds: spaceIds,
  });
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const spaceId = picked === undefined ? initialSpace : picked;
  const row = spaceRows.find((candidate) => candidate.id === spaceId);
  const space: EntrySpace = row
    ? {
        kind: 'group',
        groupId: row.id,
        name: row.name?.trim() || s.personal,
        currency: row.default_currency ?? dc,
        company: row.type === 'company',
      }
    : { kind: 'personal' };
  const currency = space.kind === 'group' ? space.currency : dc;
  const writer = useEntryWriter(space);

  // ── formatting ───────────────────────────────────────────────────────────────────────
  const today = todayIso();
  const fmt = useMemo<EntryFmt>(() => {
    const minor = (value: bigint, code: string): string =>
      formatMoney(money(value, code as CurrencyCode), { locale, trimZeros: true });
    return {
      minor,
      money: (major, code) => {
        const value = amountMinor(major, code);
        return value === null ? major : minor(value, code);
      },
      symbol: (code) => currencySymbol(code as CurrencyCode, locale),
      category: (key) => {
        const entry = catalog.all.find((candidate) => candidate.key === (key ?? 'other'));
        return (
          entry?.label ??
          (t.categories as Record<string, string>)[key ?? 'other'] ??
          t.categories.other
        );
      },
      day: (iso) =>
        iso === today
          ? s.today
          : dateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(dateFrom(iso)),
    };
  }, [catalog.all, locale, s.today, t.categories, today]);

  const context = (newId: () => string, alternatives: readonly string[] = []): EntryContext => ({
    currency,
    today,
    people: writer.people,
    alternatives,
    newId,
    formatMajor: fmt.money,
    strings: {
      amountWhich: s.wasIt,
      amountTotalOrEach: s.totalOrEach,
      amountTotal: s.total,
      amountEach: s.each,
      whichDollars: s.whichDollars,
      dollarNames: { USD: s.usDollars, AUD: s.audDollars },
      twoEntries: s.twoEntries,
      wasIt: s.wasIt,
    },
  });

  // ── state ────────────────────────────────────────────────────────────────────────────
  // Every way in is a mic button: open listening, not asking for a second tap.
  // A link that brings its own words (`heard`) goes to the review instead.
  const [phase, setPhase] = useState<Phase>(() => (params.heard ? 'idle' : 'listening'));
  const [drafts, setDrafts] = useState<EntryDraft[]>([]);
  const [heard, setHeard] = useState('');
  const [batches, setBatches] = useState<SavedBatch[]>([]);
  const [typed, setTyped] = useState('');
  const [stage, setStage] = useState<CaptureStage | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    warmVoiceCapture();
  }, []);
  useEffect(() => {
    if (isWidgetSrc(params.src)) markWidgetUsed();
  }, [params.src]);
  // One `assistant_opened` per visit, as the assistant screen reports it.
  useEffect(() => {
    trackAssistant('assistant_opened', {
      source: isWidgetSrc(params.src)
        ? 'quick'
        : params.heard
          ? 'hold'
          : launchPersonal
            ? 'personal'
            : 'mic',
    });
    // Once, from what the route said at the start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── hand-off: a command or a question is the assistant's business ──────────────────
  const handOff = (text: string): void => {
    const hn = randomUUID();
    issueLinkNonce(hn);
    const launch = launchPersonal
      ? { scope: 'personal' }
      : launchGroup
        ? { group: launchGroup }
        : {};
    router.replace({ pathname: '/voice-assistant', params: { ...launch, heard: text, hn } });
  };

  // The currency and head-count the drafts were read with: a different space re-reads them, so no
  // draft keeps the old space's currency or its total/each question.
  const contextKey = `${currency}|${writer.people}`;
  const parsedFor = useRef<{ text: string; key: string; alternatives: readonly string[] } | null>(
    null,
  );
  useEffect(() => {
    const last = parsedFor.current;
    if (!last || last.key === contextKey || drafts.length === 0) return;
    const parsed = parseEntries(last.text, context(randomUUID, last.alternatives));
    parsedFor.current = { ...last, key: contextKey };
    if (parsed.kind === 'entries') setDrafts(parsed.drafts);
    // Only the space (currency, people) changing re-reads; context() is rebuilt from them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextKey]);

  // ── a sentence in: spoken, typed or from a link ──────────────────────────────────────
  // `more`: said from the review's Add more, so the new entries join the list instead of replacing it.
  const ingest = (text: string, alternatives: readonly string[] = [], more = false): void => {
    const parsed = parseEntries(text, context(randomUUID, alternatives));
    const adding = more && drafts.length > 0;
    if (parsed.kind === 'command') {
      // Handing off would drop the unsaved list.
      if (!adding) return handOff(text);
      setError(s.errSaveFirst);
      setPhase('review');
      return;
    }
    if (parsed.kind === 'none') {
      setError(s.errNoAmount);
      setPhase(drafts.length > 0 || batches.length > 0 ? 'review' : 'idle');
      return;
    }
    setError(null);
    const said = adding ? `${heard} ${text}` : text;
    parsedFor.current = { text: said, key: contextKey, alternatives };
    setHeard(said);
    setDrafts(adding ? [...drafts, ...parsed.drafts] : parsed.drafts);
    setEditing(null);
    setTyped('');
    setPhase('review');
  };

  // Words that came in on a link (the held tab-bar mic, a widget): this app's own are read; a
  // stranger's wait in the type field for the person to send.
  const consumed = useRef<string | null>(null);
  useEffect(() => {
    const words = typeof params.heard === 'string' ? params.heard.trim() : '';
    if (!words) return;
    const nonce = typeof params.hn === 'string' && params.hn ? params.hn : words;
    if (consumed.current === nonce) return;
    consumed.current = nonce;
    void markLinkHandled(AsyncStorage, nonce);
    if (!isIssuedLinkNonce(params.hn)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot reaction to a new link param
      setTyped(words);
      return;
    }
    ingest(words);
    // ingest reads live state; it runs once per link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.heard, params.hn]);

  // ── the mic ──────────────────────────────────────────────────────────────────────────
  const begin = (): void => {
    setError(null);
    setStage(null);
    setAttempt((current) => current + 1);
    setPhase('listening');
  };
  const backFromMic = (): void =>
    setPhase(drafts.length > 0 || batches.length > 0 ? 'review' : 'idle');

  const liveRows = useMemo(() => {
    if (phase !== 'listening' || !stage?.transcript) return [];
    let i = 0;
    const parsed = parseEntries(
      stage.transcript,
      context(() => `live${(i += 1)}`),
    );
    return parsed.kind === 'entries'
      ? parsed.drafts.map((draft) => ({
          key: draft.key,
          label: draft.note || fmt.category(draft.category),
          amount: fmt.money(draft.amount, draft.currency),
          category: draft.category,
          note: draft.note,
          income: draft.kind === 'income',
        }))
      : [];
    // context() is rebuilt from the values below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, stage?.transcript, fmt, currency, writer.people]);

  // ── review edits ─────────────────────────────────────────────────────────────────────
  const patch = (key: string, change: Partial<EntryDraft>): void =>
    setDrafts((list) => list.map((d) => (d.key === key ? { ...d, ...change } : d)));
  const remove = (key: string): void => {
    setDrafts((list) => list.filter((d) => d.key !== key));
    setEditing((current) => (current === key ? null : current));
    // The last one discarded with nothing saved: back to the idle page.
    if (drafts.length === 1 && batches.length === 0) {
      setHeard('');
      setPhase('idle');
    }
  };
  const restart = (): void => {
    setDrafts([]);
    setHeard('');
    setEditing(null);
    setError(null);
    setPhase(batches.length > 0 ? 'review' : 'idle');
  };

  // ── save and undo ────────────────────────────────────────────────────────────────────
  const summary = saveSummary(drafts);
  const toCheck = needsCheckCount(drafts);
  const save = async (): Promise<void> => {
    if (saving || summary.count === 0) return;
    setSaving(true);
    setError(null);
    const ready = drafts.filter(isReady);
    try {
      const { written, failed } = await writer.save(ready);
      const landed = new Set(written.map((write) => write.id));
      const batch: SavedBatch = {
        id: randomUUID(),
        writes: written,
        items: ready.filter((draft) => landed.has(draft.key)),
        summary: saveSummary(ready.filter((draft) => landed.has(draft.key))),
        date: ready[0]?.date ?? today,
      };
      setBatches((list) => [...list, batch]);
      setDrafts((list) => list.filter((draft) => !landed.has(draft.key)));
      setEditing(null);
      hapticSuccess();
      trackAssistant('assistant_command', {
        path: 'fast',
        outcome: 'confirmed',
        scope: space.kind === 'personal' ? 'personal' : 'group',
      });
      if (written.some((write) => write.kind === 'expense')) noteWow('voice_expense');
      if (failed.length > 0) setError(s.errSave);
    } catch {
      setError(s.errSave);
    } finally {
      setSaving(false);
    }
  };
  const undo = async (batch: SavedBatch): Promise<void> => {
    setUndoing(true);
    const left = await undoBatch(batch, writer.remove);
    setBatches((list) =>
      left.length === 0
        ? list.filter((candidate) => candidate.id !== batch.id)
        : list.map((candidate) =>
            candidate.id === batch.id ? { ...candidate, writes: left } : candidate,
          ),
    );
    if (left.length > 0) setError(s.errUndo);
    // Everything taken back and nothing left to review: the idle page again, nothing stale on it.
    else if (batches.length === 1 && drafts.length === 0) {
      setHeard('');
      setPhase('idle');
    }
    setUndoing(false);
  };

  const close = (): void => {
    if (router.canGoBack()) router.back();
    else router.dismissTo('/');
  };

  // ── pieces ───────────────────────────────────────────────────────────────────────────
  const capFailed =
    phase === 'listening' &&
    (stage?.status === 'permission' || stage?.status === 'error' || stage?.status === 'noSpeech');
  const reviewing = drafts.length > 0;
  const live =
    phase === 'listening' && !capFailed
      ? {
          stage,
          rows: liveRows,
          cheer: { n: liveRows.length, big: false },
          onStop: () => stage?.onMicPress(),
        }
      : null;
  const celebrating = !reviewing && batches.length > 0 && phase !== 'listening';
  // Nothing yet: the idle page, which also stays under the listening page so a held mic keeps its touch.
  const showIdle = !reviewing && batches.length === 0 && !heard;
  const reviewScroll = useSharedValue(0);
  // The review's scroll view starts fresh each time it appears.
  useEffect(() => {
    if (showIdle) reviewScroll.set(0);
  }, [showIdle, reviewScroll]);
  // The single manta's spot: the big hero (idle page, listening), beside the words, or celebrating.
  const spot: Spot =
    phase === 'listening' || showIdle ? 'hero' : celebrating ? 'done' : heard ? 'heard' : 'hero';
  const fade = (ms = 220) => (reduce ? undefined : FadeIn.duration(ms));
  const fadeOut = (ms = 180) => (reduce ? undefined : FadeOut.duration(ms));
  const saveLabel =
    summary.label === 'none'
      ? s.nothingReady
      : saving
        ? s.saving
        : summary.label === 'mixed'
          ? s.saveMixed.replace('{n}', String(summary.count))
          : (summary.label === 'income' ? s.saveIncome : s.saveExpense).replace(
              '{amount}',
              fmt.minor(summary.minor, summary.currency ?? currency),
            );
  const spaces = spaceRows
    .filter((candidate) => spaceIds.has(candidate.id))
    .map((candidate) => ({
      id: candidate.id,
      name: candidate.name?.trim() || s.personal,
      type: candidate.type,
    }));
  const chip = (
    <SpaceChip
      space={space}
      spaces={spaces}
      people={writer.people}
      onChange={(next) => setPicked(next)}
    />
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.color.bg }}>
      <MantaFlightProvider
        spot={spot}
        scroll={reviewScroll}
        mood={
          live
            ? live.stage?.status === 'processing'
              ? 'processing'
              : 'listening'
            : celebrating
              ? 'success'
              : 'idle'
        }
        level={live?.stage?.level ?? null}
        cheer={live ? live.cheer : celebrating ? { n: batches.length, big: true } : undefined}
        hidden={capFailed}
      >
        <TellHeader
          title={reviewing ? (drafts.length > 1 ? s.reviewMany : s.reviewOne) : s.title}
          onClose={close}
          closeLabel={s.close}
          onRestart={reviewing || heard ? restart : undefined}
          restartLabel={s.startOver}
        />
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          {showIdle ? (
            <Reanimated.View key="idle" style={{ flex: 1 }} entering={fade()} exiting={fadeOut()}>
              <EntryIdle
                typed={typed}
                onType={setTyped}
                onSubmit={ingest}
                onStart={begin}
                live={live}
              />
            </Reanimated.View>
          ) : (
            <Reanimated.View key="review" style={{ flex: 1 }} entering={fade()} exiting={fadeOut()}>
              <ScrollView
                style={{ flex: 1 }}
                scrollEventThrottle={16}
                onScroll={(e) => {
                  reviewScroll.set(e.nativeEvent.contentOffset.y);
                }}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{
                  gap: theme.spacing.md,
                  paddingHorizontal: theme.spacing.lg,
                  paddingBottom: theme.spacing.lg,
                }}
              >
                {heard ? <EntryHeard key={heard} text={heard} onSubmit={ingest} /> : null}
                {celebrating ? (
                  // Joy on a save: the one manta flies here, twirls and bursts bubbles per saved batch.
                  <View style={{ alignItems: 'center' }}>
                    <MantaSpot spot="done" width={mantaWidth(96, winW)} />
                  </View>
                ) : null}
                {batches.map((batch) => (
                  <Reanimated.View
                    key={batch.id}
                    entering={reduce ? undefined : FadeInDown.springify().damping(18)}
                    exiting={fadeOut()}
                    layout={reduce ? undefined : LinearTransition.springify().damping(18)}
                  >
                    <EntrySavedCard
                      fmt={fmt}
                      batch={batch}
                      busy={undoing}
                      onUndo={() => void undo(batch)}
                    />
                  </Reanimated.View>
                ))}
                {reviewing ? (
                  <>
                    <View
                      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}
                    >
                      <Text style={{ fontWeight: '700', flex: 1 }}>
                        {plural(locale, drafts.length, s.found)}
                      </Text>
                      {toCheck > 0 ? (
                        <Text variant="caption" tone="muted">
                          {s.toCheck.replace('{n}', String(toCheck))}
                        </Text>
                      ) : null}
                    </View>
                    {chip}
                    <EntryList
                      drafts={drafts}
                      fmt={fmt}
                      editingKey={editing}
                      onEdit={setEditing}
                      onAnswer={(key, answerKey) =>
                        setDrafts((list) => answerQuestion(list, key, answerKey, randomUUID))
                      }
                      onAmount={(key, text) =>
                        setDrafts((list) =>
                          list.map((d) => (d.key === key ? typeAmount(d, text) : d)),
                        )
                      }
                      onChange={patch}
                      onRemove={remove}
                    />
                    {drafts.every((d) => isReady(d)) ? (
                      <Text variant="caption" tone="muted" align="center">
                        {s.tapEditSwipe}
                      </Text>
                    ) : null}
                  </>
                ) : null}
                {error ? (
                  <Text variant="caption" align="center" style={{ color: theme.color.negative }}>
                    {error}
                  </Text>
                ) : null}
              </ScrollView>
              {reviewing ? (
                <View
                  style={{
                    gap: theme.spacing.xs,
                    paddingHorizontal: theme.spacing.lg,
                    paddingTop: theme.spacing.sm,
                    paddingBottom: insets.bottom + theme.spacing.sm,
                  }}
                >
                  {toCheck > 0 ? (
                    <Text variant="micro" tone="muted" align="center">
                      {plural(locale, toCheck, s.needChoice)}
                    </Text>
                  ) : null}
                  <View
                    style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}
                  >
                    <RoundMic
                      testID="entry-add-more"
                      icon="mic"
                      size={52}
                      label={s.addMore}
                      onPress={begin}
                    />
                    <View style={{ flex: 1 }}>
                      <Button
                        testID="entry-save"
                        label={saveLabel}
                        variant="brand"
                        fullWidth
                        disabled={summary.count === 0 || saving}
                        icon={
                          summary.count > 0 && !saving ? (
                            <Ionicons
                              name="checkmark"
                              size={iconSize.md}
                              color={theme.color.onBrand}
                            />
                          ) : undefined
                        }
                        onPress={() => void save()}
                      />
                    </View>
                  </View>
                </View>
              ) : (
                <View
                  style={{
                    gap: theme.spacing.xs,
                    paddingHorizontal: theme.spacing.lg,
                    paddingTop: theme.spacing.xs,
                    paddingBottom: insets.bottom + theme.spacing.sm,
                  }}
                >
                  <Text variant="caption" tone="muted" align="center">
                    {s.anythingElse}
                  </Text>
                  <TypeField
                    value={typed}
                    onChangeText={setTyped}
                    onSubmit={ingest}
                    placeholder={s.typePlaceholder}
                    trailing={<RoundMic icon="mic" size={48} label={s.speak} onPress={begin} />}
                  />
                </View>
              )}
            </Reanimated.View>
          )}
          {phase === 'listening' ? (
            <Reanimated.View
              entering={fade(200)}
              exiting={fadeOut(200)}
              // From the first page, listening stays on that page: this layer only hosts the mic.
              style={
                showIdle && !capFailed
                  ? { position: 'absolute', width: 0, height: 0, overflow: 'hidden' }
                  : {
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      backgroundColor: theme.color.bg,
                      paddingBottom: capFailed ? insets.bottom : 0,
                    }
              }
            >
              {capFailed ? (
                <VoiceSessionError
                  kind={
                    stage?.status === 'permission'
                      ? 'permission'
                      : stage?.status === 'noSpeech'
                        ? 'noSpeech'
                        : 'unavailable'
                  }
                  onRetry={begin}
                  onType={backFromMic}
                  onSettings={() => void Linking.openSettings()}
                />
              ) : showIdle ? null : (
                // After a save ("Anything else?"), listening looks exactly like the first page.
                <EntryIdle
                  typed={typed}
                  onType={setTyped}
                  onSubmit={(text) => ingest(text, [], true)}
                  onStart={begin}
                  live={live}
                />
              )}
              <VoiceMicPanel
                key={attempt}
                noSuggestions
                autoStart={!micHold}
                groupId={space.kind === 'group' ? space.groupId : null}
                {...captureConfig}
                onStage={setStage}
                onDone={(text, info) => {
                  const said = text.trim();
                  if (said) ingest(said, info.alternatives ?? [], true);
                  else backFromMic();
                }}
              />
            </Reanimated.View>
          ) : null}
        </KeyboardAvoidingView>
        <VoiceConsentSheet
          visible={consentSheetOpen}
          onAllow={voiceConsent.allow}
          onNotNow={() => setConsentDeclined(true)}
        />
      </MantaFlightProvider>
    </View>
  );
}
