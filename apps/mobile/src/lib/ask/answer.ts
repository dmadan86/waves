/**
 * Ask Waves answers, computed on the phone. One card per intent: a total (with
 * the change against the period before), a donut by category, a budget's
 * progress, a people list, a row list, a dated list. Every figure comes from
 * the local ledger and mirror the caller hands in; nothing here reads the
 * network, the clock or a hook, so the whole thing is testable in node.
 *
 * The sentence on each card reuses the assistant's on-device wording
 * (`answerMoneyQuestion`), so a question reads the same in the chat as it does
 * when spoken.
 */

import {
  answerSpendQuery,
  spendCategoryBlocks,
  spendRows,
  withPeriod,
  type SpendPeriodKey,
  type SpendQuery,
} from '@waves/core';

import { fill } from '@/i18n';
import {
  answerMoneyQuestion,
  compactMoney,
  groupExpensesForViewer,
  periodPhrase,
  storedCategoryKey,
  type AnswerContext,
  type SpendingLink,
} from '@/lib/assistantAnswers';
import { matchMemberNames } from '@/lib/voiceExpense';

import { expenseLineOf, SUMMARY_THRESHOLD, summaryList, viewerShareKeys } from './bigList';
import type { AskChatStrings } from './chips';
import { recordsCard, type AskRecords } from './records';
import type {
  AskAction,
  AskCard,
  AskCardLink,
  AskDonutSlice,
  AskDueLine,
  AskExpenseLine,
  AskPersonLine,
  AskRequest,
} from './types';

/** One person's open balance in one currency, from the phone's balances. */
export interface AskPersonBalance {
  key: string;
  name: string;
  currency: string;
  /** Positive: they owe me. */
  net: bigint;
}

/** My net in one group and currency. Positive: I am owed. */
export interface AskGroupNet {
  groupName: string;
  currency: string;
  net: bigint;
}

/** A bill the recurring rules expect, as the Upcoming screen lists it. */
export interface AskBill {
  key: string;
  title: string;
  date: string;
  inDays: number;
  amount: bigint;
  currency: string;
}

export interface AskData {
  /** The assistant's money-answer context: ledger, groups, catalog, strings. */
  answer: AnswerContext;
  people: readonly AskPersonBalance[];
  groupNets: readonly AskGroupNet[];
  /** Every group's name, settled ones included. */
  groupNames: readonly string[];
  bills: readonly AskBill[];
  strings: AskChatStrings;
  /** Vehicles, licences, loans, subscriptions, dates and kids, for the record answers. */
  records?: AskRecords;
}

/** How many rows a list card shows before "+n more". */
export const LIST_LIMIT = 20;
const DUE_LIMIT = 8;
/** Named slices on the donut; the rest is one grey slice. */
const DONUT_SLICES = 4;

const PREVIOUS: Readonly<Partial<Record<SpendPeriodKey, SpendPeriodKey>>> = {
  thisMonth: 'lastMonth',
  thisWeek: 'lastWeek',
  today: 'yesterday',
  thisYear: 'lastYear',
};

const abs = (n: bigint): bigint => (n < 0n ? -n : n);

function cardLink(link: SpendingLink | null): AskCardLink | undefined {
  return link
    ? { label: link.label, pathname: link.pathname, params: { ...link.params } }
    : undefined;
}

function categoryLabel(key: string | null, label: string | null, data: AskData): string {
  if (!key) return label ?? data.strings.uncategorised;
  const builtin = data.answer.categoryNames[key];
  if (builtin) return builtin;
  const custom = data.answer.data.catalog.find((c) => c.key === key);
  return custom?.label ?? label ?? key;
}

/** Whole percent from `before` to `now`; null without a base. */
export function percentChange(now: bigint, before: bigint): number | null {
  if (before <= 0n) return null;
  return Number(((now - before) * 100n) / before);
}

function mirrorRows(data: AskData) {
  return groupExpensesForViewer(data.answer.data.groups);
}

function ledgerOf(data: AskData) {
  return { txns: data.answer.data.txns, budgets: data.answer.data.budgets };
}

function catalogOf(data: AskData) {
  return { catalog: data.answer.data.catalog };
}

function spendCard(query: SpendQuery, data: AskData): AskCard {
  const said = answerMoneyQuestion(query, data.answer);
  const link = cardLink(said.link);
  if (said.status === 'noGroup' || said.status === 'empty' || said.status === 'noBudget') {
    return { kind: 'text', text: said.text, ...(link ? { link } : {}) };
  }
  const effective = said.query;
  const structured = answerSpendQuery(effective, ledgerOf(data), mirrorRows(data), catalogOf(data));

  if (effective.metric === 'budgetLeft') {
    return {
      kind: 'progress',
      text: said.text,
      lines: structured.budgets.map((b) => ({
        currency: b.currency,
        limit: b.limit.toString(),
        spent: b.spent.toString(),
        remaining: b.remaining.toString(),
      })),
      ...(link ? { link } : {}),
    };
  }
  if (effective.metric === 'max' || effective.metric === 'count') {
    const rows = spendRows(effective, ledgerOf(data), mirrorRows(data), catalogOf(data));
    const shown = effective.metric === 'max' ? 1 : 5;
    return {
      kind: 'rows',
      text: said.text,
      rows: rows.slice(0, shown).map(lineWithShare(data)),
      more: Math.max(0, rows.length - shown),
      ...(link ? { link } : {}),
    };
  }
  // A sum: the total, and how it compares with the period before when there is one.
  let change: { pct: number; period: string } | null = null;
  const prevKey = PREVIOUS[effective.periodKey];
  if (prevKey && structured.totals.length === 1) {
    const prevQuery = withPeriod(effective, prevKey, data.answer.today);
    const prev = answerSpendQuery(prevQuery, ledgerOf(data), mirrorRows(data), catalogOf(data));
    const now = structured.totals[0]!;
    const before = prev.totals.find((t) => t.currency === now.currency);
    const pct = before ? percentChange(now.minor, before.minor) : null;
    if (pct !== null) change = { pct, period: periodPhrase(prevQuery, data.answer) };
  }
  return {
    kind: 'total',
    text: said.text,
    amounts: structured.totals.map((t) => ({ minor: t.minor.toString(), currency: t.currency })),
    change,
    ...(link ? { link } : {}),
  };
}

/** Rows as card lines, a group row marked when it is my share of a bigger bill. */
function lineWithShare(
  data: AskData,
): (row: ReturnType<typeof spendRows>[number]) => AskExpenseLine {
  const shares = viewerShareKeys(data.answer.data.groups);
  return (row) => expenseLineOf(row, shares);
}

/** Category slices of one currency; the biggest four named, the rest as one. */
export function donutSlices(
  block: ReturnType<typeof spendCategoryBlocks>[number],
  label: (category: string | null, snapshot: string | null) => string,
  restLabel: string,
): AskDonutSlice[] {
  const pct = (minor: bigint): number =>
    block.total > 0n ? Math.round(Number((minor * 1000n) / block.total) / 10) : 0;
  const named = block.slices.slice(0, DONUT_SLICES).map((slice): AskDonutSlice => ({
    key: slice.category ?? '',
    label: label(slice.category, slice.label),
    category: slice.category,
    minor: slice.minor.toString(),
    percent: pct(slice.minor),
  }));
  const rest = block.slices.slice(DONUT_SLICES).reduce((sum, s) => sum + s.minor, 0n);
  return rest > 0n
    ? [
        ...named,
        {
          key: '__rest',
          label: restLabel,
          category: null,
          minor: rest.toString(),
          percent: pct(rest),
        },
      ]
    : named;
}

function whereCard(query: SpendQuery, data: AskData): AskCard {
  const when = periodPhrase(query, data.answer);
  const blocks = spendCategoryBlocks(
    spendRows(query, ledgerOf(data), mirrorRows(data), catalogOf(data)),
  );
  const block = blocks[0];
  if (!block) return { kind: 'text', text: fill(data.answer.strings.sqNothingAll, { when }) };
  const total = compactMoney(block.total, block.currency, data.answer.locale);
  return {
    kind: 'donut',
    text: fill(data.strings.whereText, { amount: total, when }),
    total: { minor: block.total.toString(), currency: block.currency },
    slices: donutSlices(
      block,
      (category, snapshot) => categoryLabel(category, snapshot, data),
      data.strings.restSlice,
    ),
  };
}

function listCard(query: SpendQuery, data: AskData): AskCard {
  const rows = spendRows(query, ledgerOf(data), mirrorRows(data), catalogOf(data));
  const when = periodPhrase(query, data.answer);
  if (!rows.length) return { kind: 'text', text: fill(data.answer.strings.sqNothingAll, { when }) };
  const text = fill(data.strings.listText, { n: rows.length, when });
  // A long list is summed up, with "See all" into the full results screen.
  if (rows.length > SUMMARY_THRESHOLD) {
    return summaryList(rows, {
      query,
      text,
      seeAllLabel: data.strings.followShowAll,
      categoryKey: storedCategoryKey(query, data.answer.data.catalog),
      labelFor: (category, snapshot) => categoryLabel(category, snapshot, data),
      shares: viewerShareKeys(data.answer.data.groups),
    });
  }
  const byDate = [...rows].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return {
    kind: 'rows',
    text,
    rows: byDate.slice(0, LIST_LIMIT).map(lineWithShare(data)),
    more: Math.max(0, rows.length - LIST_LIMIT),
  };
}

/** Open balances, biggest first; zero balances never appear. */
export function peopleLines(
  people: readonly AskPersonBalance[],
  direction: 'owed' | 'owe' | 'all',
): AskPersonLine[] {
  return people
    .filter((p) =>
      direction === 'owed' ? p.net > 0n : direction === 'owe' ? p.net < 0n : p.net !== 0n,
    )
    .sort((a, b) =>
      abs(b.net) > abs(a.net) ? 1 : abs(b.net) < abs(a.net) ? -1 : a.name.localeCompare(b.name),
    )
    .map((p) => ({ key: p.key, name: p.name, currency: p.currency, net: p.net.toString() }));
}

function owedCard(direction: 'owed' | 'owe' | 'all', data: AskData): AskCard {
  const lines = peopleLines(data.people, direction);
  const v = data.answer.strings;
  if (!lines.length) {
    return {
      kind: 'text',
      text:
        direction === 'owe'
          ? v.youOweNobody
          : direction === 'owed'
            ? v.nobodyOwes
            : data.strings.allSettled,
    };
  }
  const s = data.strings;
  return {
    kind: 'people',
    text: direction === 'owed' ? s.peopleOwed : direction === 'owe' ? s.peopleOwe : s.peopleAll,
    people: lines,
  };
}

function personCard(who: string, data: AskData): AskCard {
  const v = data.answer.strings;
  const contacts = [...new Map(data.people.map((p) => [p.key, p.name])).entries()].map(
    ([id, name]) => ({ id, name }),
  );
  const matched = matchMemberNames(who, contacts);
  if (matched.length !== 1) return { kind: 'text', text: fill(v.ansNoPerson, { name: who }) };
  const rows = data.people.filter((p) => p.key === matched[0]);
  const name = rows[0]?.name ?? who;
  const lines = peopleLines(rows, 'all');
  const top = lines[0];
  if (!top) return { kind: 'text', text: fill(v.ansSettled, { name }) };
  const net = BigInt(top.net);
  const amount = compactMoney(abs(net), top.currency, data.answer.locale);
  return {
    kind: 'people',
    text: net > 0n ? fill(v.ansTheyOweYou, { name, amount }) : fill(v.ansYouOwe, { name, amount }),
    people: lines,
  };
}

function groupBalanceCard(group: string, data: AskData): AskCard {
  const v = data.answer.strings;
  const needle = group.trim().toLocaleLowerCase();
  const name =
    data.groupNames.find((g) => g.trim().toLocaleLowerCase() === needle) ??
    data.groupNames.find((g) => g.toLocaleLowerCase().includes(needle));
  if (!name) return { kind: 'text', text: fill(v.sqNoGroup, { group }) };
  const byCurrency = new Map<string, bigint>();
  for (const n of data.groupNets) {
    if (n.groupName !== name) continue;
    byCurrency.set(n.currency, (byCurrency.get(n.currency) ?? 0n) + n.net);
  }
  const open = [...byCurrency].filter(([, net]) => net !== 0n);
  if (!open.length) return { kind: 'text', text: fill(v.ansGroupSettled, { group: name }) };
  const text = open
    .map(([currency, net]) =>
      fill(net > 0n ? v.ansGroupOwed : v.ansGroupOwe, {
        group: name,
        amount: compactMoney(abs(net), currency, data.answer.locale),
      }),
    )
    .join(' · ');
  return {
    kind: 'total',
    text,
    amounts: open.map(([currency, net]) => ({ minor: net.toString(), currency })),
    change: null,
  };
}

function upcomingCard(data: AskData): AskCard {
  const rows: AskDueLine[] = [...data.bills]
    .sort((a, b) => a.inDays - b.inDays || (a.key < b.key ? -1 : 1))
    .slice(0, DUE_LIMIT)
    .map((b) => ({
      key: b.key,
      title: b.title,
      date: b.date,
      inDays: b.inDays,
      minor: b.amount.toString(),
      currency: b.currency,
    }));
  if (!rows.length) return { kind: 'text', text: data.strings.noDues };
  return { kind: 'dated', text: fill(data.strings.duesText, { n: data.bills.length }), rows };
}

/** The card for one request the phone can answer. */
export function answerRequest(request: AskRequest, data: AskData): AskCard {
  switch (request.kind) {
    case 'spend':
      return spendCard(request.query, data);
    case 'where':
      return whereCard(request.query, data);
    case 'list':
      return listCard(request.query, data);
    case 'owed':
      return owedCard(request.direction, data);
    case 'person':
      return personCard(request.who, data);
    case 'groupBalance':
      return groupBalanceCard(request.group, data);
    case 'upcoming':
      return upcomingCard(data);
    case 'addExpense':
      return { kind: 'text', text: '' };
    case 'renewals':
    case 'licence':
    case 'loans':
    case 'subscriptions':
    case 'dates':
    case 'kids':
      return recordsCard(request, data);
  }
}

/** Names as one phrase: "Ravi", "Ravi and Sam", "Ravi, Sam and Anu". */
function namesPhrase(names: readonly string[], and: string): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} ${and} ${names[names.length - 1]}`;
}

/**
 * The card for a command: one sentence saying what was understood, and the
 * sentence itself, which the card's button hands to the voice screen's review.
 * Nothing is written here or by the card. `money` formats a minor amount; a
 * currency the sentence did not name takes `currency`. `date` formats a bill's
 * due date.
 */
export function actionCard(
  action: AskAction,
  s: AskChatStrings,
  money: (minor: bigint, currency: string) => string,
  currency: string,
  date: (iso: string) => string = (iso) => iso,
): AskCard {
  const people = namesPhrase(action.names, s.actionAnd);
  const amount = action.amount
    ? money(BigInt(action.amount.minor), action.amount.currency ?? currency)
    : '';
  let text: string;
  switch (action.kind) {
    case 'createGroup':
      text = people
        ? fill(s.actionCreateGroupWith, { name: action.group ?? '', people })
        : fill(s.actionCreateGroup, { name: action.group ?? '' });
      break;
    case 'addMember':
      text = action.group
        ? fill(s.actionAddMember, { people, group: action.group })
        : fill(s.actionAddMemberLatest, { people });
      break;
    case 'settle':
      text = amount
        ? fill(s.actionSettleAmount, { name: people, amount })
        : fill(s.actionSettle, { name: people });
      break;
    case 'remind':
      text = fill(s.actionRemind, { name: people });
      break;
    case 'income':
      text = action.note
        ? fill(s.actionIncomeFrom, { amount, note: action.note })
        : fill(s.actionIncome, { amount });
      break;
    case 'bill':
      text = fill(s.actionBill, {
        note: action.note ?? '',
        amount,
        date: action.due ? date(action.due) : '',
      });
      break;
    case 'addExpense': {
      const what = action.note
        ? fill(s.actionExpenseFor, { amount, note: action.note })
        : fill(s.actionExpense, { amount });
      text = action.group ? fill(s.actionInGroup, { action: what, group: action.group }) : what;
      break;
    }
  }
  return { kind: 'action', action: action.kind, text, heard: action.text };
}
