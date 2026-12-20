/**
 * The Ask Waves chat, bound to the phone: today's session (one per local day,
 * sealed in AsyncStorage on this phone only, never synced; `sessionStore`) with
 * any attached statement, the on-device answers, the
 * model call with its consent sheet and its price, the top-up when credits run
 * out, exports, and the masked log. The decisions are the pure modules beside
 * this one (`route`, `answer`, `records`, `credits`, `exportAsk`, `chips`);
 * this hook only gathers the data they read and keeps the messages.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';
import { useFocusEffect } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { loanOutstanding, parseStatementDigest, type StatementDigest } from '@waves/core';
import { isRtlLayout } from '@waves/ui';

import { useGroups, useOwedByGroup, usePeopleBalances } from '@/data/hooks';
import { trackFeature } from '@/lib/events';
import { todayIso, usePersonalLedger } from '@/data/personal';
import { usePersonalDates } from '@/data/personalDates';
import { useRentalStore } from '@/data/personalWealth';
import { usePersonalVehicles } from '@/data/vehicles';
import { fill, useStrings } from '@/i18n';
import { askCost } from '@/lib/adCreditsPure';
import { queryCredits } from '@/lib/adCredits';
import { ensureAiConsent } from '@/lib/aiConsent';
import { chooseChatChips } from '@/lib/askChips';
import { logAskExchange, logAskFeedback } from '@/lib/askLog/client';
import type { MaskContext } from '@/lib/askLog/mask';
import { compactMoney, shortDate } from '@/lib/assistantAnswers';
import { useViewerId } from '@/lib/auth';
import { useDefaultCurrency } from '@/lib/currency';
import { localDayKey } from '@/lib/dates/day';
import { friendlyError } from '@/lib/errors';
import { router } from '@/lib/navigation';
import { billRows } from '@/lib/personalUpcoming';
import { callSpendingAsk } from '@/lib/spendingAsk/client';
import { defaultAskRange } from '@/lib/spendingAsk/useSpendingAsk';
import { useDismissedSubscriptions } from '@/lib/subscriptionDismissed';
import { subscriptionRows } from '@/lib/subscriptions';
import { useToast } from '@/lib/toast';
import { useAdGate } from '@/lib/useAdGate';
import { useAssistantAnswerer } from '@/lib/useAssistantAnswerer';
import { useEntitlement } from '@/lib/useEntitlement';
import { useRewardedAdOffer } from '@/lib/useRewardedAdOffer';
import { watchCreditAd } from '@/lib/watchCreditAd';

import { actionCard, answerRequest, type AskData } from './answer';
import { onAttachment, takeAttachment } from './attachmentHandoff';
import { followUpsFor, topChips } from './chips';
import {
  costLine,
  atZeroCredits,
  creditLevel,
  nudgeFor,
  rerunSettled,
  shouldRerun,
  topupCard,
  topupNext,
  usageFrom,
  type PlanUsage,
} from './credits';
import {
  exportFileName,
  exportHasTotal,
  exportHtml,
  exportRows,
  exportWhen,
  exportWorkbook,
  previousExport,
} from './exportAsk';
import {
  canShare,
  discardFile,
  preparePdf,
  prepareXlsx,
  shareFile,
  type PreparedFile,
} from './exportShare';
import { capMessages, mergeLoaded, nextTurn, updateTopup, withAttachment } from './history';
import { readChildRecord, type AskRecords } from './records';
import { baseQuery, intentOf, nearestChips, routeAsk } from './route';
import { scopeGroups } from './scope';
import { openAskToday, saveAskDay } from './sessionStore';
import { shouldTurnDay } from './sessions';
import type {
  AskAnswerMessage,
  AskCard,
  AskChat,
  AskChipSpec,
  AskExportAsk,
  AskExportTarget,
  AskIntent,
  AskMessage,
  AskRequest,
  AskSource,
} from './types';

/** How far ahead "upcoming dues" looks. */
const DUE_DAYS = 30;
/** A repeating payment that is a loan instalment. */
const EMI = /\bemi\b|\bloan\b|\bmortgage\b|ईएमआई|லோன்/iu;

/** How a model call ended: the result's kind, or the consent sheet declined. */
type ModelOutcome = Awaited<ReturnType<typeof callSpendingAsk>>['kind'] | 'declined';

export function useAskChat(options: { space?: string; householdName?: string } = {}) {
  const { space } = options;
  const { t, locale } = useStrings();
  const s = t.askChat;
  const v2 = t.askV2;
  const viewerId = useViewerId();
  const { isPaid } = useEntitlement();
  const currency = useDefaultCurrency();
  const ledger = usePersonalLedger();
  // Personal reads no Family or Company group: each has its own chat (lib/ask/scope).
  const answerer = useAssistantAnswerer({ personalOnly: true });
  const people = usePeopleBalances(viewerId, true);
  const owed = useOwedByGroup(viewerId, 'owed', true);
  const owe = useOwedByGroup(viewerId, 'owe', true);
  const allGroups = useGroups();
  const groups = useMemo(
    () => ({ data: scopeGroups(undefined, allGroups.data ?? []) }),
    [allGroups.data],
  );
  const { vehicles, licences } = usePersonalVehicles();
  const savedDates = usePersonalDates();
  const store = useRentalStore();
  // The same "not a subscription" marks the Subscriptions screen hides.
  const dismissedSubs = useDismissedSubscriptions(viewerId);
  const adGate = useAdGate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const wallet = useQuery({
    queryKey: ['credits', viewerId],
    queryFn: queryCredits,
    enabled: !!viewerId,
    staleTime: 30_000,
  });

  const [chat, setChat] = useState<AskChat | null>(null);
  const [thinking, setThinking] = useState(false);
  const [asking, setAsking] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [usage, setUsage] = useState<PlanUsage | null>(null);
  // The calm in-chat nudges already given this session (once at low, once at zero).
  const nudged = useRef({ low: false, zero: false });
  const creditsOffer = useRewardedAdOffer();
  const [watching, setWatching] = useState(false);
  const consentAnswer = useRef<((yes: boolean) => void) | null>(null);
  const chatRef = useRef<AskChat | null>(null);

  // The day the chat on screen belongs to. Saves go to it, so an answer that
  // lands after midnight stays with its question.
  const dayRef = useRef<string | null>(null);
  // Bumped when the day has turned while the screen was away: today is read afresh.
  const [dayTick, setDayTick] = useState(0);
  const [day, setDay] = useState<string | null>(null);

  // Today's session: read once per account and per day; a fresh random chat id when there is none.
  useEffect(() => {
    if (!viewerId) return;
    let live = true;
    const today = localDayKey(Date.now());
    dayRef.current = today;
    void openAskToday(viewerId, today, randomUUID, space)
      .catch(() => null)
      .then((stored) => {
        if (!live) return;
        setDay(today);
        const pending = chatRef.current;
        // A question asked before the session finished loading is kept, after it.
        if (!stored) {
          const fresh = pending ?? { chatId: randomUUID(), messages: [] };
          chatRef.current = fresh;
          setChat(fresh);
          return;
        }
        const merged = mergeLoaded(stored, pending);
        chatRef.current = merged;
        setChat(merged);
        if (merged !== stored) void saveAskDay(viewerId, today, merged, space);
      });
    return () => {
      live = false;
    };
  }, [viewerId, dayTick, space]);

  const save = useCallback(
    (next: AskChat) => {
      chatRef.current = next;
      setChat(next);
      if (viewerId && dayRef.current) void saveAskDay(viewerId, dayRef.current, next, space);
    },
    [viewerId, space],
  );

  const append = useCallback(
    (...messages: AskMessage[]) => {
      const base = chatRef.current ?? { chatId: randomUUID(), messages: [] };
      save({ ...base, messages: capMessages([...base.messages, ...messages]) });
    },
    [save],
  );

  // A statement read by the statement screen (opened with `for=ask`) lands here.
  const attach = useCallback(
    (digest: StatementDigest | null) => {
      const base = chatRef.current ?? { chatId: randomUUID(), messages: [] };
      save(withAttachment(base, digest));
    },
    [save],
  );
  useEffect(() => {
    const takeIt = (): void => {
      const digest = takeAttachment();
      if (!digest) return;
      attach(digest);
      toast.show(v2.attachSaved);
    };
    takeIt();
    return onAttachment(takeIt);
  }, [attach, toast, v2.attachSaved]);

  const groupNames = useMemo(() => {
    const names = new Set<string>();
    for (const g of groups.data ?? []) if (g.name?.trim()) names.add(g.name.trim());
    for (const r of [...owed.data.rows, ...owe.data.rows])
      if (r.groupName.trim()) names.add(r.groupName);
    return [...names];
  }, [groups.data, owed.data.rows, owe.data.rows]);

  const someoneOwes = useMemo(
    () => (people.data ?? []).some((p) => BigInt(p.net) > 0n),
    [people.data],
  );

  const chips = useMemo(() => {
    if (space) return [];
    const today = todayIso();
    const picked = chooseChatChips({
      txns: ledger.txns,
      currency,
      today,
      hasRepeating: ledger.recurrings.some((r) => r.active && r.txnKind === 'expense'),
      someoneOwes,
    });
    return topChips(
      picked,
      today,
      s,
      (key) => t.categories[key as keyof typeof t.categories] ?? key,
    );
  }, [space, ledger.txns, ledger.recurrings, currency, someoneOwes, s, t]);

  // The Kids screens ship with the Kids feature; its strings are the cheapest sign they are here.
  const kidsScreens = 'kids' in t;

  const records = useCallback((): AskRecords => {
    const today = todayIso();
    const children = store.records
      .filter((r) => (r.record_kind as string) === 'child')
      .flatMap((r) => {
        const child = readChildRecord(r.id, r.data);
        return child ? [child] : [];
      });
    const anyChildKind = store.records.some((r) => (r.record_kind as string) === 'child');
    const categoryName = (key: string | null): string =>
      key ? (t.categories[key as keyof typeof t.categories] ?? key) : '';
    return {
      vehicles,
      licences,
      loans: ledger.loans
        .filter((l) => l.status === 'active')
        .map((l) => ({
          id: l.id,
          direction: l.direction,
          counterpart: l.counterpart,
          outstanding: loanOutstanding(l, ledger.txns),
          currency: l.currency,
        })),
      emis: ledger.recurrings
        .filter(
          (r) =>
            r.active &&
            r.txnKind === 'expense' &&
            (EMI.test(r.note ?? '') || EMI.test(r.category ?? '')),
        )
        .map((r) => ({
          key: r.id,
          title: r.note?.trim() || categoryName(r.category),
          date: r.nextDate,
          amount: r.amount,
          currency: r.currency,
        })),
      subscriptions: subscriptionRows(ledger.txns, { today, dismissed: dismissedSubs }).map(
        (row) => ({
          key: row.key,
          title: row.name,
          date: row.nextDate,
          amount: row.amount,
          currency: row.currency,
          monthly: row.monthly,
        }),
      ),
      dates: savedDates.map((d) => ({
        id: d.id,
        title: d.name ? `${d.name} · ${t.dates.kinds[d.label]}` : t.dates.kinds[d.label],
        day: d.day,
        month: d.month,
      })),
      children: anyChildKind ? children : null,
      kidsScreens,
      strings: v2,
      renewalLabel: (kind) => t.vehicles.renewalKinds[kind] ?? kind,
    };
  }, [store.records, vehicles, licences, ledger, savedDates, t, v2, kidsScreens, dismissedSubs]);

  const data = useCallback((): AskData => {
    const answer = answerer.context();
    const today = answer.today;
    return {
      answer,
      strings: s,
      groupNames,
      people: (people.data ?? []).map((p) => ({
        key: p.person_key,
        name: p.display_name,
        currency: p.currency,
        net: BigInt(p.net),
      })),
      groupNets: [
        ...owed.data.rows.map((r) => ({
          groupName: r.groupName,
          currency: r.currency,
          net: r.total,
        })),
        ...owe.data.rows.map((r) => ({
          groupName: r.groupName,
          currency: r.currency,
          net: -r.total,
        })),
      ],
      bills: billRows(ledger.txns, ledger.recurrings, currency, today, DUE_DAYS).map((b) => ({
        key: b.key,
        title:
          b.title?.trim() ||
          (b.category ? (t.categories[b.category as keyof typeof t.categories] ?? b.category) : ''),
        date: b.date ?? today,
        inDays: b.inDays,
        amount: b.amount ?? 0n,
        currency: b.currency ?? currency,
      })),
      records: records(),
    };
  }, [
    answerer,
    s,
    groupNames,
    people.data,
    owed.data.rows,
    owe.data.rows,
    ledger,
    currency,
    t,
    records,
  ]);

  const mask = useCallback((): MaskContext => {
    const names = new Set<string>();
    const merchants = new Set<string>();
    const notes = new Set<string>();
    const add = (set: Set<string>, value: string | null | undefined): void => {
      const v = value?.trim();
      if (v) set.add(v);
    };
    for (const p of people.data ?? []) add(names, p.display_name);
    for (const g of answerer.context().data.groups)
      for (const e of g.expenses) {
        add(merchants, e.payee);
        add(notes, e.notes);
        for (const n of e.memberNames) add(names, n);
      }
    // The private ledger: where it was spent, who a loan is with, and the notes.
    for (const txn of ledger.txns) {
      add(merchants, txn.place);
      add(notes, txn.note);
    }
    for (const r of ledger.recurrings) add(notes, r.note);
    for (const l of ledger.loans) {
      add(names, l.counterpart);
      add(notes, l.note);
    }
    // Vehicles and licences: names and registrations are the person's own.
    for (const v of vehicles) {
      add(names, v.name);
      add(notes, v.registration);
    }
    for (const l of licences) add(names, l.holderName);
    // Every group's name is scrubbed from what is logged, Family and Company ones too: a Personal
    // question may still name one.
    const allGroupNames = new Set(groupNames);
    for (const g of allGroups.data ?? []) if (g.name?.trim()) allGroupNames.add(g.name.trim());
    return {
      people: [...names],
      groups: [...allGroupNames],
      merchants: [...merchants],
      notes: [...notes],
    };
  }, [answerer, people.data, groupNames, allGroups.data, ledger, vehicles, licences]);

  const log = useCallback(
    (entry: {
      turn: number;
      question: string;
      chip: string | null;
      intent: AskIntent | null;
      source: AskSource;
      card: AskCard;
      eventId?: string | null;
    }) => {
      const current = chatRef.current;
      if (!current) return;
      // Names not loaded yet cannot be masked: skip this turn rather than send them.
      if (people.data === undefined) return;
      logAskExchange(
        {
          chatId: current.chatId,
          turn: entry.turn,
          question: entry.question,
          chip: entry.chip,
          intent: entry.intent,
          source: entry.source,
          answerKind: entry.card.kind,
          aiReply: entry.card.kind === 'ai' ? entry.card.answer.answer : null,
          plan: isPaid ? 'pro' : 'free',
          locale,
          appVersion: Constants.expoConfig?.version ?? '',
          eventId: entry.eventId ?? null,
        },
        mask(),
      );
    },
    [isPaid, locale, mask, people.data],
  );

  const answerMessage = (
    turn: number,
    source: AskSource,
    intent: AskIntent | null,
    request: AskRequest | null,
    card: AskCard,
    followUps: AskChipSpec[],
  ): AskAnswerMessage => ({
    id: randomUUID(),
    role: 'answer',
    at: Date.now(),
    turn,
    source,
    intent,
    request,
    card,
    followUps,
  });

  // The consent question is a bottom sheet, handed to ensureAiConsent as its `confirm`.
  const confirm = (): Promise<boolean> =>
    new Promise((resolve) => {
      consentAnswer.current = resolve;
      setConsentOpen(true);
    });
  const answerConsent = (yes: boolean): void => {
    setConsentOpen(false);
    consentAnswer.current?.(yes);
    consentAnswer.current = null;
  };

  /** Phone answers given while out of credits say the model could add more. */
  const quickMark = (): { quick?: true } =>
    atZeroCredits(isPaid, wallet.data) ? { quick: true } : {};

  const refreshCredits = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ['credits', viewerId] }),
    [queryClient, viewerId],
  );

  /**
   * The model, on every plan: the server takes the Pro allowance, else
   * credits, else says 402. `eventId` is the call's id (a retry of the same
   * call is charged once); `origin` the id the question was first asked as,
   * kept on a top-up card so the re-run after an ad happens once per question.
   * A re-run (`rerun`) that fails on the network appends nothing: its card
   * stays at "Try again" and the caller says why.
   */
  const askModel = async (
    question: string,
    turn: number,
    opts: { eventId?: string; origin?: string; rerun?: boolean } = {},
  ): Promise<{ kind: ModelOutcome; error?: string }> => {
    // From the consent check on, so the space cannot be switched under a question in flight.
    setAsking(true);
    try {
      return await askModelNow(question, turn, opts);
    } finally {
      setAsking(false);
    }
  };
  const askModelNow = async (
    question: string,
    turn: number,
    opts: { eventId?: string; origin?: string; rerun?: boolean },
  ): Promise<{ kind: ModelOutcome; error?: string }> => {
    const sp = t.spendingAsk;
    if (!(await ensureAiConsent(viewerId, confirm, t))) {
      if (opts.rerun) return { kind: 'declined', error: t.spacePrivacy.aiDeclined };
      const card: AskCard = { kind: 'error', text: t.spacePrivacy.aiDeclined, declined: true };
      append(answerMessage(turn, 'ai', null, null, card, []));
      return { kind: 'declined' };
    }
    setThinking(true);
    const eventId = opts.eventId ?? randomUUID();
    const range = defaultAskRange(todayIso(), 'this');
    const attachment = space ? null : parseStatementDigest(chatRef.current?.attachment ?? null);
    const result = await callSpendingAsk({
      question,
      ...range,
      ...(space ? { space } : { currency }),
      eventId,
      ...(attachment ? { attachment } : {}),
    });
    setThinking(false);
    let card: AskCard;
    let afterAnswer: AskAnswerMessage | null = null;
    const refusal = topupCard(result, question, {
      credits: wallet.data,
      strings: v2,
      eventId: opts.origin ?? eventId,
      rerun: opts.rerun,
    });
    if (result.kind === 'ok') {
      card = { kind: 'ai', answer: result.answer };
      const plan = usageFrom(result.charge);
      if (plan) setUsage(plan);
      if (result.charge?.source === 'credits') {
        void refreshCredits();
        const left = result.charge.creditsLeft;
        const level = left === null ? 'ok' : creditLevel(left, askCost(wallet.data));
        const nudge = isPaid || left === null ? null : nudgeFor(level, nudged.current);
        if (nudge && left !== null) {
          nudged.current[nudge] = true;
          afterAnswer = answerMessage(
            turn,
            'no_match',
            null,
            null,
            { kind: 'credits', level: nudge, left },
            [],
          );
        }
      }
    } else if (refusal) {
      card = refusal;
      void refreshCredits();
    } else {
      const text =
        result.kind === 'quota'
          ? fill(sp.quota, { limit: result.limit })
          : result.kind === 'rate'
            ? sp.rate
            : result.kind === 'unavailable'
              ? sp.unavailable
              : result.kind === 'eventUsed'
                ? v2.askAgain
                : sp.failed;
      if (opts.rerun) return { kind: result.kind, error: text };
      card = { kind: 'error', text };
    }
    append(answerMessage(turn, 'ai', null, null, card, []));
    if (afterAnswer) append(afterAnswer);
    log({ turn, question, chip: null, intent: null, source: 'ai', card, eventId });
    return { kind: result.kind };
  };

  /**
   * What an export holds: what the sentence named, or for "this"/"that" the
   * answer just before it (a model answer's figures included). A sentence
   * that names something with no rows, or a previous answer without any,
   * gets a "can't export that" reply rather than some other table.
   */
  const exportTarget = (asked: AskExportAsk, today: string): AskExportTarget | null => {
    if (asked.request) return { kind: 'request', request: asked.request };
    if (!asked.deictic) return null;
    const previous = previousExport(chatRef.current?.messages ?? []);
    if (previous === 'cant') return null;
    // Nothing asked yet: "give me an excel" is this month's expenses.
    if (previous === 'none')
      return { kind: 'request', request: { kind: 'list', query: baseQuery(today) } };
    return previous;
  };

  /**
   * Make and share the file. The file is built first (spreadsheet written,
   * page printed, share sheet there), and only then the same gate as every
   * export (`export_rewarded`: free pays with credits or an ad, Pro never sees
   * it), so nothing is charged for a file this phone cannot make. Returns the
   * card, or null when the gate was declined.
   */
  const makeExport = async (
    format: AskExportAsk['format'],
    target: AskExportTarget,
  ): Promise<AskCard | null> => {
    const d = data();
    const when = exportWhen(target, d);
    const rows = exportRows(target, d, v2.personal);
    if (!rows.length)
      return {
        kind: 'text',
        text: when ? fill(v2.exportNothing, { when }) : v2.exportNothingAll,
      };
    const today = todayIso();
    const title = when ? fill(v2.exportTitle, { when }) : v2.exportTitleAll;
    let prepared: PreparedFile | null = null;
    try {
      if (!(await canShare())) return { kind: 'error', text: v2.exportFailed };
      if (format === 'xlsx') {
        prepared = prepareXlsx(exportWorkbook(rows, v2), exportFileName('xlsx', today));
      } else {
        prepared = await preparePdf(
          exportHtml(rows, v2, {
            title,
            generatedOn: shortDate(today, locale),
            dir: isRtlLayout() ? 'rtl' : 'ltr',
            money: (minor, cur) => compactMoney(minor, cur, locale),
            total: exportHasTotal(target),
          }),
        );
        if (!prepared) return { kind: 'error', text: v2.exportPdfMissing };
      }
      if (!(await adGate.requireAd('export_rewarded'))) {
        discardFile(prepared);
        return null;
      }
      await shareFile(prepared, title);
    } catch (caught) {
      if (prepared) discardFile(prepared);
      return { kind: 'error', text: friendlyError(caught, v2.exportFailed, 'ask.export') };
    }
    const n = rows.length;
    return {
      kind: 'export',
      format,
      rows: n,
      target,
      text: when
        ? fill(format === 'xlsx' ? v2.exportReadyXlsx : v2.exportReadyPdf, { n, when })
        : fill(format === 'xlsx' ? v2.exportReadyXlsxAll : v2.exportReadyPdfAll, { n }),
    };
  };

  /** A typed (or spoken) question: phone first, the model last. */
  const ask = async (raw: string): Promise<void> => {
    const question = raw.trim();
    if (!question || thinking) return;
    trackFeature('ask_question');
    const turn = nextTurn(chatRef.current?.messages ?? []);
    append({ id: randomUUID(), role: 'question', text: question, at: Date.now() });
    const today = todayIso();
    const atZero = atZeroCredits(isPaid, wallet.data);
    // Out of credits: the model is not called; a kind reply with "Add credits" and the nearest free chips.
    const hold = (): void => {
      nudged.current.zero = true;
      const card: AskCard = {
        kind: 'credits',
        level: 'zero',
        left: wallet.data?.credits ?? 0,
        blocked: true,
        plain: Boolean(space),
      };
      append(
        answerMessage(
          turn,
          'no_match',
          null,
          null,
          card,
          space ? [] : nearestChips(question, chips),
        ),
      );
      log({ turn, question, chip: null, intent: null, source: 'no_match', card });
    };
    // A household's questions are about the group's shared spend, which only the server reads.
    if (space) {
      if (atZero) hold();
      else await askModel(question, turn);
      return;
    }
    const route = routeAsk(question, { today, isPro: isPaid, groupNames, currency });
    if (route.source === 'ai') {
      if (atZero) hold();
      else await askModel(question, turn);
      return;
    }
    // A command: what was understood, and a way into the voice screen's review. Never written here.
    if (route.source === 'action') {
      const card = actionCard(
        route.action,
        s,
        (minor, cur) => compactMoney(minor, cur, locale),
        currency,
        (iso) => shortDate(iso, locale),
      );
      append(answerMessage(turn, 'action', route.intent, null, card, []));
      log({ turn, question, chip: null, intent: route.intent, source: 'action', card });
      return;
    }
    if (route.source === 'export') {
      const target = exportTarget(route.ask, today);
      let card: AskCard | null;
      if (!target) card = { kind: 'text', text: v2.exportCant };
      else {
        setThinking(true);
        card = await makeExport(route.ask.format, target);
        setThinking(false);
      }
      if (!card) return;
      append(answerMessage(turn, 'export', 'export', null, card, []));
      log({ turn, question, chip: null, intent: 'export', source: 'export', card });
      return;
    }
    const request = route.request;
    const card = answerRequest(request, data());
    const followUps = followUpsFor(request, today, s);
    append({
      ...answerMessage(turn, 'phone', route.intent, request, card, followUps),
      ...quickMark(),
    });
    log({ turn, question, chip: null, intent: route.intent, source: 'phone', card });
  };

  /** A chip: its request is answered directly, no words parsed. */
  const askChip = (chip: AskChipSpec): void => {
    if (thinking) return;
    // A chip is answered from Personal's own ledger: a Family or Company chat asks its words instead.
    if (space) {
      void ask(chip.label);
      return;
    }
    if (chip.request.kind === 'addExpense') {
      router.push({ pathname: '/personal/entry', params: { kind: 'expense' } });
      return;
    }
    const today = todayIso();
    const turn = nextTurn(chatRef.current?.messages ?? []);
    const intent = intentOf(chip.request);
    const card = answerRequest(chip.request, data());
    append(
      { id: randomUUID(), role: 'question', text: chip.label, at: Date.now() },
      {
        ...answerMessage(
          turn,
          'chip',
          intent,
          chip.request,
          card,
          followUpsFor(chip.request, today, s),
        ),
        ...quickMark(),
      },
    );
    log({ turn, question: chip.label, chip: chip.id, intent, source: 'chip', card });
  };

  /**
   * Run a top-up card's question again: once per question (by the event id
   * it was first asked as), never after a refusal. The card is done when the
   * re-run comes back with an answer or a refusal (which brings its own card);
   * a network error keeps it at "Try again", which re-runs with the same id
   * and needs no ad.
   */
  const rerun = async (
    messageId: string,
    card: Extract<AskCard, { kind: 'topup' }>,
    runId: string,
  ): Promise<void> => {
    if (!chatRef.current) return;
    // Claimed before the call: a second tap, or the chat reloading, can never run it twice.
    save(updateTopup(chatRef.current, messageId, { retry: runId }));
    const result = await askModel(card.question, nextTurn(chatRef.current?.messages ?? []), {
      eventId: runId,
      origin: card.eventId,
      rerun: true,
    });
    if (!chatRef.current) return;
    if (rerunSettled(result.kind)) save(updateTopup(chatRef.current, messageId, { done: true }));
    else {
      // That id is spent: the next tap ("Try again", the person asking again) gets a new one.
      if (result.kind === 'eventUsed')
        save(updateTopup(chatRef.current, messageId, { retry: randomUUID() }));
      if (result.error) toast.show(result.error, 'negative');
    }
  };

  /**
   * Watch an ad for credits. From a top-up card (`messageId`): once the
   * server says the credits landed, the pending question runs again, once per
   * question. From the low-balance nudge, or a card whose question already had
   * its re-run: credits only. A card at "Try again" re-runs without an ad.
   */
  const reruns = useRef(new Set<string>());
  const watchAd = async (messageId?: string): Promise<void> => {
    if (!viewerId || watching || thinking) return;
    const current = chatRef.current;
    const message = messageId
      ? current?.messages.find((m) => m.id === messageId && m.role === 'answer')
      : undefined;
    const card = message?.role === 'answer' && message.card.kind === 'topup' ? message.card : null;
    if (messageId && !card) return;
    const next = card ? topupNext(card, current?.messages ?? [], reruns.current) : 'credits';
    if (next === 'none') return;
    if (card && messageId && next === 'retry' && card.retry) {
      await rerun(messageId, card, card.retry);
      return;
    }
    setWatching(true);
    let outcome: string;
    try {
      outcome = await watchCreditAd(viewerId, 'voluntary', 'credit_voluntary');
    } catch {
      outcome = 'failed';
    }
    setWatching(false);
    void refreshCredits();
    if (!shouldRerun(outcome)) {
      toast.show(
        outcome === 'unavailable'
          ? v2.topupUnavailable
          : outcome === 'pending'
            ? v2.topupPending
            : v2.topupNotCredited,
        outcome === 'pending' ? 'positive' : 'negative',
      );
      return;
    }
    toast.show(v2.topupDone);
    if (!card || !messageId || !chatRef.current) return;
    if (next !== 'rerun') {
      save(updateTopup(chatRef.current, messageId, { done: true }));
      return;
    }
    if (card.eventId) reruns.current.add(card.eventId);
    await rerun(messageId, card, randomUUID());
  };

  /** "Share again" on an export card: the same rows, through the same gate. */
  const shareAgain = async (messageId: string): Promise<void> => {
    const m = chatRef.current?.messages.find((x) => x.id === messageId);
    if (!m || m.role !== 'answer' || m.card.kind !== 'export' || thinking) return;
    setThinking(true);
    const card = await makeExport(m.card.format, m.card.target);
    setThinking(false);
    if (card && (card.kind === 'text' || card.kind === 'error')) toast.show(card.text, 'negative');
  };

  const feedback = (messageId: string, value: 'up' | 'down'): void => {
    const current = chatRef.current;
    if (!current) return;
    let turn: number | null = null;
    const messages = current.messages.map((m) => {
      if (m.id !== messageId || m.role !== 'answer') return m;
      turn = m.turn;
      return { ...m, feedback: value };
    });
    if (turn === null) return;
    save({ ...current, messages });
    logAskFeedback(current.chatId, turn, value);
  };

  const newChat = (): void => {
    save({ chatId: randomUUID(), messages: [], attachment: null });
    nudged.current = { low: false, zero: false };
  };

  /**
   * The day turned while the screen was away (past midnight): today starts
   * empty and the day before joins the earlier sessions. Checked when the
   * screen gains focus or the app comes back, never in the middle of an answer.
   */
  const busyRef = useRef(false);
  useEffect(() => {
    busyRef.current = thinking || asking || watching;
  }, [thinking, asking, watching]);
  const turnDay = useCallback((): void => {
    if (!shouldTurnDay(dayRef.current, localDayKey(Date.now()), busyRef.current)) return;
    chatRef.current = null;
    setChat(null);
    nudged.current = { low: false, zero: false };
    setDayTick((n) => n + 1);
  }, []);
  useFocusEffect(turnDay);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') turnDay();
    });
    return () => sub.remove();
  }, [turnDay]);

  /** The price line for what is typed now; null when the phone answers it for free. */
  const costFor = useCallback(
    (text: string): string | null => {
      const said = text.trim();
      if (!said) return null;
      const willAskModel =
        !!space || routeAsk(said, { today: todayIso(), groupNames, currency }).source === 'ai';
      return costLine(willAskModel, { isPaid, usage, credits: wallet.data, strings: v2 });
    },
    [space, groupNames, currency, isPaid, usage, wallet.data, v2],
  );

  return {
    ready: chat !== null,
    /** The local day the chat on screen belongs to (today, unless it turned while open). */
    day,
    messages: chat?.messages ?? [],
    attachment: chat?.attachment ?? null,
    chips,
    thinking: thinking || watching,
    /** An answer is on its way, from the consent check on: the space must not change. */
    busy: thinking || asking || watching,
    isPaid,
    kidsScreens,
    ask,
    askChip,
    feedback,
    newChat,
    costFor,
    wallet: wallet.data ?? null,
    addCredits: () => void creditsOffer.offer('voice', { homeCredits: true, userInitiated: true }),
    creditsSheet: creditsOffer.sheet,
    watchAd,
    shareAgain,
    attachStatement: () => router.push({ pathname: '/captures/statement', params: { for: 'ask' } }),
    removeAttachment: () => attach(null),
    adSheet: adGate.sheet,
    consent: {
      visible: consentOpen,
      onAllow: () => answerConsent(true),
      onNotNow: () => answerConsent(false),
    },
  };
}
