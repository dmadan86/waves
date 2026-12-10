/**
 * The Ask Waves chat, bound to the phone: its history (AsyncStorage, this phone
 * only, never synced) with any attached statement, the on-device answers, the
 * model call with its consent sheet and its price, the top-up when credits run
 * out, exports, and the masked log. The decisions are the pure modules beside
 * this one (`route`, `answer`, `records`, `credits`, `exportAsk`, `chips`);
 * this hook only gathers the data they read and keeps the messages.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { loanOutstanding } from '@waves/core';
import { isRtlLayout } from '@waves/ui';

import { useGroups, useOwedByGroup, usePeopleBalances } from '@/data/hooks';
import { todayIso, usePersonalLedger } from '@/data/personal';
import { usePersonalDates } from '@/data/personalDates';
import { useRentalStore } from '@/data/personalWealth';
import { usePersonalVehicles } from '@/data/vehicles';
import { fill, useStrings } from '@/i18n';
import { queryCredits } from '@/lib/adCredits';
import { ensureAiConsent } from '@/lib/aiConsent';
import { chooseChatChips } from '@/lib/askChips';
import { logAskExchange, logAskFeedback } from '@/lib/askLog/client';
import type { MaskContext } from '@/lib/askLog/mask';
import { compactMoney, shortDate } from '@/lib/assistantAnswers';
import { useViewerId } from '@/lib/auth';
import { useDefaultCurrency } from '@/lib/currency';
import { friendlyError } from '@/lib/errors';
import { router } from '@/lib/navigation';
import { billRows } from '@/lib/personalUpcoming';
import { callSpendingAsk } from '@/lib/spendingAsk/client';
import { defaultAskRange } from '@/lib/spendingAsk/useSpendingAsk';
import { subscriptionRows } from '@/lib/subscriptions';
import { useToast } from '@/lib/toast';
import { useAdGate } from '@/lib/useAdGate';
import { useAssistantAnswerer } from '@/lib/useAssistantAnswerer';
import { useEntitlement } from '@/lib/useEntitlement';
import { watchCreditAd } from '@/lib/watchCreditAd';

import { actionCard, answerRequest, type AskData } from './answer';
import { onAttachment, takeAttachment } from './attachmentHandoff';
import { followUpsFor, topChips } from './chips';
import {
  costLine,
  lowBalanceAfter,
  shouldRerun,
  topupCard,
  usageFrom,
  type PlanUsage,
} from './credits';
import {
  exportFileName,
  exportHtml,
  exportRows,
  exportWhen,
  exportWorkbook,
  previousExportable,
} from './exportAsk';
import { sharePdf, shareXlsx } from './exportShare';
import {
  capMessages,
  historyKey,
  markTopupDone,
  mergeLoaded,
  nextTurn,
  parseChat,
  withAttachment,
} from './history';
import { readChildRecord, type AskRecords } from './records';
import { baseQuery, intentOf, routeAsk } from './route';
import { sendableDigest, type StatementDigest } from './statementDigest';
import type {
  AskAnswerMessage,
  AskCard,
  AskChat,
  AskChipSpec,
  AskExportAsk,
  AskIntent,
  AskMessage,
  AskRequest,
  AskSource,
} from './types';

/** How far ahead "upcoming dues" looks. */
const DUE_DAYS = 30;
/** A repeating payment that is a loan instalment. */
const EMI = /\bemi\b|\bloan\b|\bmortgage\b|ईएमआई|லோன்/iu;
const NO_DISMISSED: ReadonlySet<string> = new Set();

export function useAskChat(options: { space?: string; householdName?: string } = {}) {
  const { space } = options;
  const { t, locale } = useStrings();
  const s = t.askChat;
  const v2 = t.askV2;
  const viewerId = useViewerId();
  const { isPaid } = useEntitlement();
  const currency = useDefaultCurrency();
  const ledger = usePersonalLedger();
  const answerer = useAssistantAnswerer();
  const people = usePeopleBalances(viewerId);
  const owed = useOwedByGroup(viewerId, 'owed');
  const owe = useOwedByGroup(viewerId, 'owe');
  const groups = useGroups();
  const { vehicles, licences } = usePersonalVehicles();
  const savedDates = usePersonalDates();
  const store = useRentalStore();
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
  const [consentOpen, setConsentOpen] = useState(false);
  const [usage, setUsage] = useState<PlanUsage | null>(null);
  const [lowBalance, setLowBalance] = useState<number | null>(null);
  const [watching, setWatching] = useState(false);
  const consentAnswer = useRef<((yes: boolean) => void) | null>(null);
  const chatRef = useRef<AskChat | null>(null);

  // History: read once per account; a fresh random chat id when there is none.
  useEffect(() => {
    if (!viewerId) return;
    let live = true;
    void AsyncStorage.getItem(historyKey(viewerId))
      .catch(() => null)
      .then((raw) => {
        if (!live) return;
        const stored = parseChat(raw);
        const pending = chatRef.current;
        // A question asked before the history finished loading is kept, after it.
        if (!stored) {
          const fresh = pending ?? { chatId: randomUUID(), messages: [] };
          chatRef.current = fresh;
          setChat(fresh);
          return;
        }
        const merged = mergeLoaded(stored, pending);
        chatRef.current = merged;
        setChat(merged);
        if (merged !== stored)
          void AsyncStorage.setItem(historyKey(viewerId), JSON.stringify(merged)).catch(
            () => undefined,
          );
      });
    return () => {
      live = false;
    };
  }, [viewerId]);

  const save = useCallback(
    (next: AskChat) => {
      chatRef.current = next;
      setChat(next);
      if (viewerId) {
        void AsyncStorage.setItem(historyKey(viewerId), JSON.stringify(next)).catch(
          () => undefined,
        );
      }
    },
    [viewerId],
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
      subscriptions: subscriptionRows(ledger.txns, { today, dismissed: NO_DISMISSED }).map(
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
  }, [store.records, vehicles, licences, ledger, savedDates, t, v2, kidsScreens]);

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
    return {
      people: [...names],
      groups: groupNames,
      merchants: [...merchants],
      notes: [...notes],
    };
  }, [answerer, people.data, groupNames, ledger, vehicles, licences]);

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

  const refreshCredits = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ['credits', viewerId] }),
    [queryClient, viewerId],
  );

  /** The model, on every plan: the server takes the Pro allowance, else credits, else says 402. */
  const askModel = async (question: string, turn: number): Promise<void> => {
    const sp = t.spendingAsk;
    if (!(await ensureAiConsent(viewerId, confirm, t))) {
      const card: AskCard = { kind: 'error', text: t.spacePrivacy.aiDeclined, declined: true };
      append(answerMessage(turn, 'ai', null, null, card, []));
      return;
    }
    setThinking(true);
    // One id per question: a retry of the same call is charged once.
    const eventId = randomUUID();
    const range = defaultAskRange(todayIso(), 'this');
    const attachment = space ? null : sendableDigest(chatRef.current?.attachment);
    const result = await callSpendingAsk({
      question,
      ...range,
      ...(space ? { space } : { currency }),
      eventId,
      ...(attachment ? { attachment } : {}),
    });
    setThinking(false);
    let card: AskCard;
    const topup = topupCard(result, question, wallet.data);
    if (result.kind === 'ok') {
      card = { kind: 'ai', answer: result.answer };
      const plan = usageFrom(result.charge);
      if (plan) setUsage(plan);
      setLowBalance(lowBalanceAfter(result.charge));
      if (result.charge?.source === 'credits') void refreshCredits();
    } else if (topup) {
      card = topup;
      void refreshCredits();
    } else
      card = {
        kind: 'error',
        text:
          result.kind === 'quota'
            ? fill(sp.quota, { limit: result.limit })
            : result.kind === 'rate'
              ? sp.rate
              : result.kind === 'unavailable'
                ? sp.unavailable
                : sp.failed,
      };
    append(answerMessage(turn, 'ai', null, null, card, []));
    log({ turn, question, chip: null, intent: null, source: 'ai', card, eventId });
  };

  /** The rows behind an export: the question's own, or the previous answer's for "this". */
  const exportRequest = (asked: AskExportAsk): AskRequest | null =>
    asked.request ??
    previousExportable(
      (chatRef.current?.messages ?? []).map((m) => (m.role === 'answer' ? m.request : null)),
    );

  /**
   * Make and share the file. The same gate as every export (`export_rewarded`:
   * free pays with credits or an ad, Pro never sees it). Returns the card, or
   * null when the gate was declined.
   */
  const makeExport = async (
    format: AskExportAsk['format'],
    request: AskRequest,
  ): Promise<AskCard | null> => {
    const d = data();
    const when = exportWhen(request, d);
    const rows = exportRows(request, d, v2.personal);
    if (!rows.length) return { kind: 'text', text: fill(v2.exportNothing, { when }) };
    if (!(await adGate.requireAd('export_rewarded'))) return null;
    const today = todayIso();
    const title = fill(v2.exportTitle, { when });
    try {
      if (format === 'xlsx') {
        await shareXlsx(exportWorkbook(rows, v2), exportFileName('xlsx', today), title);
      } else {
        const html = exportHtml(rows, v2, {
          title,
          generatedOn: shortDate(today, locale),
          dir: isRtlLayout() ? 'rtl' : 'ltr',
          money: (minor, cur) => compactMoney(minor, cur, locale),
        });
        if (!(await sharePdf(html, title))) return { kind: 'error', text: v2.exportPdfMissing };
      }
    } catch (caught) {
      return { kind: 'error', text: friendlyError(caught, v2.exportFailed, 'ask.export') };
    }
    return {
      kind: 'export',
      format,
      rows: rows.length,
      request,
      text: fill(format === 'xlsx' ? v2.exportReadyXlsx : v2.exportReadyPdf, {
        n: rows.length,
        when,
      }),
    };
  };

  /** A typed (or spoken) question: phone first, the model last. */
  const ask = async (raw: string): Promise<void> => {
    const question = raw.trim();
    if (!question || thinking) return;
    const turn = nextTurn(chatRef.current?.messages ?? []);
    append({ id: randomUUID(), role: 'question', text: question, at: Date.now() });
    const today = todayIso();
    // A household's questions are about the group's shared spend, which only the server reads.
    if (space) return askModel(question, turn);
    const route = routeAsk(question, { today, isPro: isPaid, groupNames, currency });
    if (route.source === 'ai') return askModel(question, turn);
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
      // "Export this" with nothing before it: this month's expenses.
      const request = exportRequest(route.ask) ?? { kind: 'list', query: baseQuery(today) };
      setThinking(true);
      const card = await makeExport(route.ask.format, request);
      setThinking(false);
      if (!card) return;
      append(answerMessage(turn, 'export', 'export', null, card, []));
      log({ turn, question, chip: null, intent: 'export', source: 'export', card });
      return;
    }
    const request = route.request;
    const card = answerRequest(request, data());
    const followUps = followUpsFor(request, today, s);
    append(answerMessage(turn, 'phone', route.intent, request, card, followUps));
    log({ turn, question, chip: null, intent: route.intent, source: 'phone', card });
  };

  /** A chip: its request is answered directly, no words parsed. */
  const askChip = (chip: AskChipSpec): void => {
    if (thinking) return;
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
      answerMessage(turn, 'chip', intent, chip.request, card, followUpsFor(chip.request, today, s)),
    );
    log({ turn, question: chip.label, chip: chip.id, intent, source: 'chip', card });
  };

  /**
   * Watch an ad for credits. From a top-up card (`messageId`): once the
   * server says the credits landed, the pending question runs again, once.
   * From the low-balance nudge: credits only.
   */
  const watchAd = async (messageId?: string): Promise<void> => {
    if (!viewerId || watching || thinking) return;
    const current = chatRef.current;
    const message = messageId
      ? current?.messages.find((m) => m.id === messageId && m.role === 'answer')
      : undefined;
    const card = message?.role === 'answer' && message.card.kind === 'topup' ? message.card : null;
    if (messageId && (!card || card.done)) return;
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
    setLowBalance(null);
    toast.show(v2.topupDone);
    if (!card || !messageId || !chatRef.current) return;
    // Mark first: a second tap, or the chat reloading, can never run it twice.
    save(markTopupDone(chatRef.current, messageId));
    await askModel(card.question, nextTurn(chatRef.current?.messages ?? []));
  };

  /** "Share again" on an export card: the same rows, through the same gate. */
  const shareAgain = async (messageId: string): Promise<void> => {
    const m = chatRef.current?.messages.find((x) => x.id === messageId);
    if (!m || m.role !== 'answer' || m.card.kind !== 'export' || thinking) return;
    setThinking(true);
    const card = await makeExport(m.card.format, m.card.request);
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
    setLowBalance(null);
  };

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
    messages: chat?.messages ?? [],
    attachment: chat?.attachment ?? null,
    chips,
    thinking: thinking || watching,
    isPaid,
    kidsScreens,
    ask,
    askChip,
    feedback,
    newChat,
    costFor,
    lowBalance,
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
