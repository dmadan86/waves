/**
 * The Ask Waves chat, bound to the phone: its history (AsyncStorage, this phone
 * only, never synced), the on-device answers, the Pro model call with its
 * consent sheet, and the masked log. The decisions are the pure modules beside
 * this one (`route`, `answer`, `chips`); this hook only gathers the data they
 * read and keeps the messages.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';

import { useGroups, useOwedByGroup, usePeopleBalances } from '@/data/hooks';
import { todayIso, usePersonalLedger } from '@/data/personal';
import { fill, useStrings } from '@/i18n';
import { ensureAiConsent } from '@/lib/aiConsent';
import { chooseChatChips } from '@/lib/askChips';
import { logAskExchange, logAskFeedback } from '@/lib/askLog/client';
import type { MaskContext } from '@/lib/askLog/mask';
import { compactMoney, shortDate } from '@/lib/assistantAnswers';
import { useViewerId } from '@/lib/auth';
import { useDefaultCurrency } from '@/lib/currency';
import { router } from '@/lib/navigation';
import { billRows } from '@/lib/personalUpcoming';
import { callSpendingAsk } from '@/lib/spendingAsk/client';
import { defaultAskRange } from '@/lib/spendingAsk/useSpendingAsk';
import { useAssistantAnswerer } from '@/lib/useAssistantAnswerer';
import { useEntitlement } from '@/lib/useEntitlement';

import { actionCard, answerRequest, type AskData } from './answer';
import { followUpsFor, freeCatalog, topChips } from './chips';
import { capMessages, historyKey, mergeLoaded, nextTurn, parseChat } from './history';
import { intentOf, nearestChips, routeAsk } from './route';
import type {
  AskAnswerMessage,
  AskCard,
  AskChat,
  AskChipSpec,
  AskIntent,
  AskMessage,
  AskRequest,
  AskSource,
} from './types';

/** How far ahead "upcoming dues" looks. */
const DUE_DAYS = 30;

export function useAskChat(options: { space?: string; householdName?: string } = {}) {
  const { space } = options;
  const { t, locale } = useStrings();
  const s = t.askChat;
  const viewerId = useViewerId();
  const { isPaid } = useEntitlement();
  const currency = useDefaultCurrency();
  const ledger = usePersonalLedger();
  const answerer = useAssistantAnswerer();
  const people = usePeopleBalances(viewerId);
  const owed = useOwedByGroup(viewerId, 'owed');
  const owe = useOwedByGroup(viewerId, 'owe');
  const groups = useGroups();

  const [chat, setChat] = useState<AskChat | null>(null);
  const [thinking, setThinking] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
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
    };
  }, [answerer, s, groupNames, people.data, owed.data.rows, owe.data.rows, ledger, currency, t]);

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
    return {
      people: [...names],
      groups: groupNames,
      merchants: [...merchants],
      notes: [...notes],
    };
  }, [answerer, people.data, groupNames, ledger]);

  const log = useCallback(
    (entry: {
      turn: number;
      question: string;
      chip: string | null;
      intent: AskIntent | null;
      source: AskSource;
      card: AskCard;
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

  const upsell = (title: string, body: string, chipsFor: AskChipSpec[]): AskCard => ({
    kind: 'upsell',
    text: title,
    body,
    chips: chipsFor,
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

  const askModel = async (question: string, turn: number): Promise<void> => {
    const sp = t.spendingAsk;
    if (!(await ensureAiConsent(viewerId, confirm, t))) {
      const card: AskCard = { kind: 'error', text: t.spacePrivacy.aiDeclined, declined: true };
      append(answerMessage(turn, 'ai', null, null, card, []));
      return;
    }
    setThinking(true);
    const range = defaultAskRange(todayIso(), 'this');
    const result = await callSpendingAsk({
      question,
      ...range,
      ...(space ? { space } : { currency }),
    });
    setThinking(false);
    let card: AskCard;
    if (result.kind === 'ok') card = { kind: 'ai', answer: result.answer };
    else if (result.kind === 'paid') card = upsell(s.proTitle, sp.paywallBody, []);
    else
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
    log({ turn, question, chip: null, intent: null, source: 'ai', card });
  };

  /** A typed (or spoken) question: phone first, the model last. */
  const ask = async (raw: string): Promise<void> => {
    const question = raw.trim();
    if (!question || thinking) return;
    const turn = nextTurn(chatRef.current?.messages ?? []);
    append({ id: randomUUID(), role: 'question', text: question, at: Date.now() });
    const today = todayIso();
    // A household's questions are about the group's shared spend, which only the server reads.
    if (space) {
      if (isPaid) return askModel(question, turn);
      const card = upsell(
        s.proTitle,
        fill(s.householdNote, { name: options.householdName ?? '' }),
        [],
      );
      append(answerMessage(turn, 'pro_prompt', null, null, card, []));
      log({ turn, question, chip: null, intent: null, source: 'pro_prompt', card });
      return;
    }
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
      append(answerMessage(turn, 'phone', route.intent, null, card, []));
      log({ turn, question, chip: null, intent: route.intent, source: 'phone', card });
      return;
    }
    let card: AskCard;
    let followUps: AskChipSpec[] = [];
    let request: AskRequest | null = null;
    let intent: AskIntent | null = null;
    if (route.source === 'phone') {
      request = route.request;
      intent = route.intent;
      card = answerRequest(request, data());
      followUps = followUpsFor(request, today, s);
    } else if (route.source === 'pro_prompt') {
      intent = route.intent;
      card = upsell(s.proTitle, s.proCompareBody, []);
    } else {
      card = upsell(s.noMatchTitle, s.noMatchBody, nearestChips(question, freeCatalog(today, s)));
    }
    append(answerMessage(turn, route.source, intent, request, card, followUps));
    log({ turn, question, chip: null, intent, source: route.source, card });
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
    save({ chatId: randomUUID(), messages: [] });
  };

  return {
    ready: chat !== null,
    messages: chat?.messages ?? [],
    chips,
    thinking,
    isPaid,
    ask,
    askChip,
    feedback,
    newChat,
    consent: {
      visible: consentOpen,
      onAllow: () => answerConsent(true),
      onNotNow: () => answerConsent(false),
    },
  };
}
