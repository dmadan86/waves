/**
 * Turns what the `voice-agent` function proposed into things a person can read
 * and confirm, using only the local mirror (names, group names, money).
 *
 * Pure: no React, no backend. The screen feeds it the response and a snapshot of
 * the reader's groups and members, and renders the cards it returns. Nothing the
 * model proposes is trusted — an id that is not in the mirror, an amount that is
 * not an integer, or a split that does not add up marks the card `problem`, which
 * the screen shows as "couldn't match" with Confirm disabled (Edit still works
 * for an expense, so a near miss is one tap from fixed).
 */

import {
  computeShares,
  detectPersonalRecord,
  encodeRecurring,
  encodeTxn,
  format,
  getDefaultLocale,
  guessCategory,
  isCurrencyCode,
  majorToMinor,
  marketForCurrency,
  money,
  unitsSplitParams,
  type GroupUnits,
  type SplitParams,
  type VoiceAgentAction,
  type VoiceAgentResponse,
  type VoiceClarifyOption,
  VOICE_AGENT_SCHEMA_VERSION,
} from '@waves/core';

import { formatDay } from '@/lib/dates/format';
import { itemList, largest } from '@/lib/voiceItemList';
import { joinSpokenAmounts } from '@/lib/voice/joinSpokenAmounts';
import { repairExpenseWords } from '@/lib/voice/repairHeardExpense';

export interface AgentLocalMember {
  id: string;
  name: string;
  isViewer: boolean;
  /** Stored avatar value, for the confirmation tiles. */
  avatarUrl?: string | null;
  /** The account, when the person is on Waves (a placeholder has none). */
  profileId?: string | null;
  /** A placeholder's contact details. */
  email?: string | null;
  phone?: string | null;
}

export interface AgentLocalGroup {
  id: string;
  name: string;
  currency: string;
  members: readonly AgentLocalMember[];
  /** The group settles in its own currency (ADR-003 amendment): a debt in any
   *  other currency is a bill with no rate yet, never something to settle. */
  convertsToGroupCurrency?: boolean;
  /** What the group's tile in the confirmation screen wears. */
  photoPath?: string | null;
  coverEmoji?: string | null;
  /** The group's families, for a by-family split the agent proposes. */
  units?: GroupUnits | null;
}

export interface AgentLocalData {
  groups: readonly AgentLocalGroup[];
}

/** The words a card is built from — supplied by the screen from i18n. */
export interface VoiceAgentText {
  add: string; // 'Add {amount}'
  paid: string; // '{name} paid'
  you: string; // 'You'
  splitEqual: string; // 'split equally with {names}'
  splitJustPayer: string; // 'not split'
  splitExact: string; // 'split by amounts: {parts}'
  splitPercent: string; // 'split by percent: {parts}'
  splitShares: string; // 'split by shares: {parts}'
  justYou: string; // 'Just for you'
  income: string; // 'Income {amount}'
  bill: string; // 'Bill {amount}'
  due: string; // 'Due {date}'
  settle: string; // '{from} paid {to} {amount}'
  remind: string; // 'Remind {name} to settle'
  createGroup: string; // 'Create group {name}'
  withPeople: string; // 'with {names}'
  addMember: string; // 'Add {name} to {group}'
  unknownGroup: string;
  unknownPerson: string;
  /** On a settle or reminder in a currency the group does not settle in. */
  noRateYet: string;
}

/**
 * A settle or a reminder in a currency its group does not settle in, in a group
 * that settles in its own: the debt comes from a bill with no rate yet, and the
 * server refuses to record it. Such a card is a problem — never run. The same
 * rule as `isRatelessTransfer` (lib/settleCurrency).
 */
function ratelessIn(group: AgentLocalGroup | undefined, currency: string): boolean {
  return Boolean(group?.convertsToGroupCurrency && currency !== group.currency);
}

export type AgentCardKind = VoiceAgentAction['type'];

export interface AgentCard {
  key: string;
  kind: AgentCardKind;
  action: VoiceAgentAction;
  /** The pieces of the one-line summary, joined with " · " by the screen. */
  segments: string[];
  /** The ids or amounts did not resolve against the local data. */
  problem: boolean;
}

export interface AgentPlan {
  transcript: string;
  cards: AgentCard[];
  answer: string | null;
  clarify: string | null;
  /** Tappable answers to `clarify`, when the agent offered them. */
  clarifyOptions: VoiceClarifyOption[];
  quota: VoiceAgentResponse['quota'];
  /** Two bare amounts read as one number: the amounts as the agent returned them. */
  joinedFrom?: [string, string];
}

const fill = (template: string, values: Record<string, string>): string =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '');

function parseMinor(value: string): bigint | null {
  if (!/^\d+$/.test(value)) return null;
  const parsed = BigInt(value);
  return parsed > 0n ? parsed : null;
}

function formatMinor(minor: bigint, currency: string): string {
  try {
    return format(money(minor, currency));
  } catch {
    return `${minor.toString()} ${currency}`;
  }
}

/** The signed-in reader's own spoken name is "You". */
function memberName(member: AgentLocalMember, text: VoiceAgentText): string {
  return member.isViewer ? text.you : member.name;
}

/**
 * The agent proposes one action per priced item; the review shows one expense
 * per currency (same rule as the on-device parse). Only plain equal splits with
 * the same group, payer, people and date are merged: a sentence that gives
 * different payers or shares per item stays as the agent sent it.
 */
export function mergeAgentExpenses(actions: readonly VoiceAgentAction[]): VoiceAgentAction[] {
  type Spend = Extract<VoiceAgentAction, { type: 'add_expense' | 'add_personal' }>;
  const keyOf = (action: VoiceAgentAction): string | null => {
    if (action.type !== 'add_expense' && action.type !== 'add_personal') return null;
    if (parseMinor(action.amountMinor) === null) return null;
    const tail = `${action.currency}|${action.date ?? ''}`;
    if (action.type === 'add_personal') return `p|${tail}`;
    if (action.split.mode !== 'equal') return null;
    const people = action.split.shares.map((share) => share.memberId).sort();
    return `e|${action.groupId}|${action.paidByMemberId}|${people.join(',')}|${tail}`;
  };
  const buckets = new Map<string, Spend[]>();
  for (const action of actions) {
    const key = keyOf(action);
    if (key) buckets.set(key, [...(buckets.get(key) ?? []), action as Spend]);
  }
  return actions.flatMap((action) => {
    const key = keyOf(action);
    const rows = key ? buckets.get(key) : undefined;
    if (!rows || rows.length < 2) return [action];
    if (rows[0] !== action) return [];
    const items = rows.map((row) => ({
      note: row.description,
      amountMinor: BigInt(row.amountMinor),
      category: row.category,
    }));
    const total = items.reduce((sum, item) => sum + item.amountMinor, 0n);
    return [
      {
        ...rows[items.indexOf(largest(items))],
        amountMinor: total.toString(),
        description: itemList(items, action.currency),
      },
    ];
  });
}

/**
 * "Three hundred forty four" heard as "300 and 44" comes back from the agent as two expenses.
 * When the sentence is only those two bare amounts, they are one spoken number: the pair becomes
 * one expense at the sum (the first action keeps its words and payer).
 */
export function joinSpokenAgentAmounts(
  actions: readonly VoiceAgentAction[],
  transcript: string,
): { actions: VoiceAgentAction[]; from?: [string, string] } {
  const same = { actions: [...actions] };
  const heard = joinSpokenAmounts(transcript);
  const [a, b] = actions;
  if (!heard || actions.length !== 2 || !a || !b) return same;
  if (a.type !== b.type || (a.type !== 'add_expense' && a.type !== 'add_personal')) return same;
  if (b.type !== a.type || a.currency !== b.currency) return same;
  // Two shared expenses join only when group, payer and an equal split are identical.
  if (a.type === 'add_expense' && b.type === 'add_expense') {
    const sameWho =
      a.groupId === b.groupId &&
      a.paidByMemberId === b.paidByMemberId &&
      a.split.mode === 'equal' &&
      b.split.mode === 'equal' &&
      JSON.stringify(a.split.shares) === JSON.stringify(b.split.shares);
    if (!sameWho) return same;
  }
  const first = parseMinor(a.amountMinor);
  const second = parseMinor(b.amountMinor);
  if (first === null || second === null) return same;
  // Same scale as the words: 30000 + 4400 minor for 300 and 44.
  if (first * BigInt(heard.second) !== second * BigInt(heard.first)) return same;
  return {
    actions: [{ ...a, amountMinor: (first + second).toString() }],
    from: [a.amountMinor, b.amountMinor],
  };
}

export function planVoiceAgentActions(
  response: VoiceAgentResponse,
  local: AgentLocalData,
  text: VoiceAgentText,
  /** The owner chose "2 expenses" for a "300 and 44" the plan had read as 344. */
  keepSeparate = false,
): AgentPlan {
  const groups = new Map(local.groups.map((group) => [group.id, group]));
  const cards: AgentCard[] = [];

  const joined = keepSeparate
    ? { actions: response.actions }
    : joinSpokenAgentAmounts(response.actions, response.transcript);
  mergeAgentExpenses(joined.actions)
    .map((action) => repairExpenseWords(action, response.transcript))
    .forEach((action, index) => {
      const key = `${index}:${action.type}`;
      const card = (segments: string[], problem: boolean): void => {
        cards.push({ key, kind: action.type, action, segments, problem });
      };

      switch (action.type) {
        case 'add_expense': {
          const group = groups.get(action.groupId);
          const minor = parseMinor(action.amountMinor);
          const payer = group?.members.find((member) => member.id === action.paidByMemberId);
          const shareMembers = action.split.shares.map((share) =>
            group?.members.find((member) => member.id === share.memberId),
          );
          const problem =
            !group || minor === null || !payer || shareMembers.some((member) => !member);
          const amount = minor === null ? action.amountMinor : formatMinor(minor, action.currency);
          const segments = [fill(text.add, { amount }), action.description];
          segments.push(group?.name ?? text.unknownGroup);
          segments.push(
            payer ? fill(text.paid, { name: memberName(payer, text) }) : text.unknownPerson,
          );
          segments.push(splitPhrase(action, group, payer, text));
          card(segments, problem);
          return;
        }
        case 'add_personal': {
          const minor = parseMinor(action.amountMinor);
          const amount = minor === null ? action.amountMinor : formatMinor(minor, action.currency);
          card([fill(text.add, { amount }), action.description, text.justYou], minor === null);
          return;
        }
        case 'add_income': {
          const minor = parseMinor(action.amountMinor);
          const amount = minor === null ? action.amountMinor : formatMinor(minor, action.currency);
          card([fill(text.income, { amount }), action.description, text.justYou], minor === null);
          return;
        }
        case 'add_bill': {
          const minor = parseMinor(action.amountMinor);
          const amount = minor === null ? action.amountMinor : formatMinor(minor, action.currency);
          card(
            [
              fill(text.bill, { amount }),
              action.description,
              fill(text.due, { date: dueLabel(action.dueDate) }),
            ],
            minor === null || !/^\d{4}-\d{2}-\d{2}$/.test(action.dueDate),
          );
          return;
        }
        case 'record_settlement': {
          const group = groups.get(action.groupId);
          const from = group?.members.find((member) => member.id === action.fromMemberId);
          const to = group?.members.find((member) => member.id === action.toMemberId);
          const minor = parseMinor(action.amountMinor);
          const noRate = ratelessIn(group, action.currency);
          card(
            [
              fill(text.settle, {
                from: from ? memberName(from, text) : text.unknownPerson,
                to: to ? memberName(to, text) : text.unknownPerson,
                amount: minor === null ? action.amountMinor : formatMinor(minor, action.currency),
              }),
              group?.name ?? text.unknownGroup,
              ...(noRate ? [text.noRateYet] : []),
            ],
            !group ||
              !from ||
              !to ||
              minor === null ||
              action.fromMemberId === action.toMemberId ||
              noRate,
          );
          return;
        }
        case 'nudge': {
          const group = groups.get(action.groupId);
          const to = group?.members.find((member) => member.id === action.toMemberId);
          const noRate = ratelessIn(group, action.currency);
          card(
            [
              fill(text.remind, { name: to ? memberName(to, text) : text.unknownPerson }),
              group?.name ?? text.unknownGroup,
              ...(noRate ? [text.noRateYet] : []),
            ],
            !group || !to || noRate,
          );
          return;
        }
        case 'create_group': {
          const names = action.memberNames.filter((name) => name.trim().length > 0);
          const segments = [fill(text.createGroup, { name: action.name }), action.currency];
          if (names.length > 0) segments.push(fill(text.withPeople, { names: names.join(', ') }));
          card(segments, action.name.trim().length === 0);
          return;
        }

        case 'add_member': {
          const group = groups.get(action.groupId);
          card(
            [fill(text.addMember, { name: action.name, group: group?.name ?? text.unknownGroup })],
            !group || action.name.trim().length === 0,
          );
          return;
        }
      }
    });

  return {
    transcript: response.transcript,
    cards,
    answer: response.answer?.trim() ? response.answer.trim() : null,
    clarify: response.clarify?.trim() ? response.clarify.trim() : null,
    clarifyOptions: response.clarify?.trim() ? [...(response.clarifyOptions ?? [])] : [],
    quota: response.quota,
    ...('from' in joined && joined.from ? { joinedFrom: joined.from } : null),
  };
}

/** "10 Dec 2026", in the phone's locale; the ISO date itself when it will not format. */
function dueLabel(iso: string): string {
  return formatDay(iso, getDefaultLocale());
}

function splitPhrase(
  action: Extract<VoiceAgentAction, { type: 'add_expense' }>,
  group: AgentLocalGroup | undefined,
  payer: AgentLocalMember | undefined,
  text: VoiceAgentText,
): string {
  const named = (memberId: string): string => {
    const member = group?.members.find((candidate) => candidate.id === memberId);
    return member ? memberName(member, text) : text.unknownPerson;
  };
  const { mode, shares } = action.split;
  if (mode === 'equal') {
    const others = shares.filter((share) => share.memberId !== payer?.id);
    return others.length === 0
      ? text.splitJustPayer
      : fill(text.splitEqual, { names: others.map((share) => named(share.memberId)).join(', ') });
  }
  const parts = shares
    .map((share) => {
      const value =
        mode === 'exact' && /^\d+$/.test(share.value ?? '')
          ? formatMinor(BigInt(share.value as string), action.currency)
          : mode === 'percent'
            ? `${share.value ?? ''}%`
            : (share.value ?? '');
      return `${named(share.memberId)} ${value}`;
    })
    .join(', ');
  return fill(
    mode === 'exact' ? text.splitExact : mode === 'percent' ? text.splitPercent : text.splitShares,
    { parts },
  );
}

/** What `useWriteExpense().mutateAsync` takes, derived from a proposed expense. */
export interface AgentExpenseWrite {
  expenseId: string;
  description: string;
  category: string | null;
  expenseDate: string;
  currency: string;
  amount: bigint;
  splitParams: SplitParams;
  participants: string[];
  payers: Record<string, bigint>;
  expectedShares: Record<string, bigint>;
}

/**
 * The personal-ledger record for an expense just for you — the one encoding both
 * the confirmation screen and the card list's Confirm write, so the two cannot
 * drift. `recordId` is minted by the caller once per card, as for a group expense.
 */
export function personalWriteFromAction(
  action: Extract<VoiceAgentAction, { type: 'add_personal' }>,
  recordId: string,
  today: string,
): { recordId: string; recordKind: 'txn'; data: Record<string, unknown> } {
  const description = action.description.trim();
  return {
    recordId,
    recordKind: 'txn',
    data: encodeTxn({
      kind: 'expense',
      amount: BigInt(action.amountMinor),
      currency: action.currency,
      category: action.category ?? guessCategory(description, marketForCurrency(action.currency)),
      note: description,
      date: action.date ?? today,
      loanId: null,
      recurringId: null,
    }),
  };
}

/** The personal-ledger income entry for money that came in, written like an expense. */
export function incomeWriteFromAction(
  action: Extract<VoiceAgentAction, { type: 'add_income' }>,
  recordId: string,
  today: string,
): { recordId: string; recordKind: 'txn'; data: Record<string, unknown> } {
  return {
    recordId,
    recordKind: 'txn',
    data: encodeTxn({
      kind: 'income',
      amount: BigInt(action.amountMinor),
      currency: action.currency,
      category: action.category,
      note: action.description.trim(),
      date: action.date ?? today,
      loanId: null,
      recurringId: null,
    }),
  };
}

/**
 * Income or a bill read on the phone (`detectPersonalRecord`), as the one card the
 * agent would have proposed for it (`add_income` / `add_bill`), so the screen shows
 * the same confirm and writes it the same way, with no network. Null when the
 * sentence is neither. The amount is in the currency the sentence names, else
 * `currency`, the reader's default; income keeps the day the sentence names.
 * Nothing is metered: `quota` is empty.
 */
export function personalRecordResponse(
  transcript: string,
  today: string,
  currency: string,
): VoiceAgentResponse | null {
  const record = detectPersonalRecord(transcript, today);
  if (!record) return null;
  const spoken = record.currency ?? currency;
  const amountMinor = majorToMinor(
    record.amountMajor,
    isCurrencyCode(spoken) ? spoken : null,
  ).toString();
  if (amountMinor === '0') return null;
  const action: VoiceAgentAction =
    record.kind === 'income'
      ? {
          type: 'add_income',
          description: record.note,
          amountMinor,
          currency: spoken,
          category: record.category,
          date: record.date,
        }
      : {
          type: 'add_bill',
          description: record.note,
          amountMinor,
          currency: spoken,
          dueDate: record.dueDate,
        };
  return {
    schemaVersion: VOICE_AGENT_SCHEMA_VERSION,
    transcript,
    actions: [action],
    quota: { used: 0, limit: 0, tier: 'free' },
  };
}

/**
 * The upcoming item for a bill: the same one-off manual reminder rule the Personal
 * "Add reminder" sheet saves (due that day, ends that day, never auto-posted).
 */
export function billWriteFromAction(
  action: Extract<VoiceAgentAction, { type: 'add_bill' }>,
  recordId: string,
): { recordId: string; recordKind: 'recurring'; data: Record<string, unknown> } {
  return {
    recordId,
    recordKind: 'recurring',
    data: encodeRecurring({
      txnKind: 'expense',
      amount: BigInt(action.amountMinor),
      currency: action.currency,
      category: guessCategory(action.description, marketForCurrency(action.currency)),
      note: action.description.trim(),
      cadence: 'monthly',
      interval: 1,
      secondDay: null,
      anchorDate: action.dueDate,
      nextDate: action.dueDate,
      endDate: action.dueDate,
      autoPost: false,
      active: true,
    }),
  };
}

/**
 * The write for a proposed expense, or null when it does not hold together (bad
 * amount, an unknown member, shares that do not add up). `expenseId` is minted by
 * the caller once per card so a retry appends no duplicate.
 */
export function expenseWriteFromAction(
  action: Extract<VoiceAgentAction, { type: 'add_expense' }>,
  group: AgentLocalGroup | undefined,
  expenseId: string,
  today: string,
): AgentExpenseWrite | null {
  const amount = parseMinor(action.amountMinor);
  if (!group || amount === null) return null;
  const known = new Set(group.members.map((member) => member.id));
  if (!known.has(action.paidByMemberId)) return null;
  const participants = [...new Set(action.split.shares.map((share) => share.memberId))];
  if (participants.length === 0 || participants.some((id) => !known.has(id))) return null;

  let splitParams: SplitParams;
  try {
    const valueOf = (memberId: string): string =>
      action.split.shares.find((share) => share.memberId === memberId)?.value ?? '';
    switch (action.split.mode) {
      case 'equal':
        splitParams = { kind: 'equal' };
        break;
      case 'exact':
        splitParams = {
          kind: 'exact',
          amounts: Object.fromEntries(participants.map((id) => [id, BigInt(valueOf(id))])),
        };
        break;
      case 'percent':
        splitParams = {
          kind: 'percent',
          basisPoints: Object.fromEntries(
            participants.map((id) => [id, Math.round(Number(valueOf(id)) * 100)]),
          ),
        };
        break;
      case 'shares':
        splitParams = {
          kind: 'shares',
          weights: Object.fromEntries(participants.map((id) => [id, Number(valueOf(id))])),
        };
        break;
      case 'units':
        splitParams = group.units ? unitsSplitParams(group.units, participants) : { kind: 'equal' };
        break;
    }
    const shares = computeShares({
      amount,
      currency: action.currency,
      params: splitParams,
      participants,
      seed: expenseId,
    });
    return {
      expenseId,
      description: action.description.trim(),
      category: action.category ?? null,
      expenseDate: action.date ?? today,
      currency: action.currency,
      amount,
      splitParams,
      participants,
      payers: { [action.paidByMemberId]: amount },
      expectedShares: Object.fromEntries(shares),
    };
  } catch {
    return null;
  }
}

/** Whole percent of the allowance left: rounded down, never 0 while one remains. */
export function percentLeft(left: number, limit: number): number {
  if (left <= 0 || limit <= 0) return 0;
  return Math.min(100, Math.max(1, Math.floor((left * 100) / limit)));
}

/** The "76% of your advanced commands left this month" numbers. */
export function quotaLeft(quota: VoiceAgentResponse['quota']): {
  left: number;
  limit: number;
  /** Whole percent left, rounded down; 1 while any remain, 0 only at none. */
  percent: number;
  trial: boolean;
  /** With `trial`: when the pool closes. */
  until: string | null;
} {
  const left = Math.max(0, quota.limit - quota.used);
  return {
    left,
    limit: quota.limit,
    percent: percentLeft(left, quota.limit),
    trial: quota.trial === true,
    until: quota.trial === true && quota.until ? quota.until : null,
  };
}
