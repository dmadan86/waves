/**
 * The chips of the Ask Waves chat: the row at the top (picked on the device
 * from the person's data, `chooseChatChips`), the free catalog a no-match
 * answer draws its nearest two from, and the 2-3 follow-ups under an answer.
 * Every chip carries its request, so tapping one never parses words. Pure.
 */

import { withPeriod, type SpendPeriodKey } from '@waves/core';

import type { AskChip, ChatChip } from '@/lib/askChips';
import { fill, type UiStrings } from '@/i18n';

import { baseQuery } from './route';
import type { AskChipSpec, AskRequest } from './types';

export type AskChatStrings = UiStrings['askChat'];

/** The free questions every person can tap, in the order a tie goes to. */
export function freeCatalog(today: string, s: AskChatStrings): AskChipSpec[] {
  return [
    { id: 'month', label: s.chipMonth, request: { kind: 'spend', query: baseQuery(today) } },
    { id: 'where', label: s.chipWhere, request: { kind: 'where', query: baseQuery(today) } },
    { id: 'owed', label: s.chipOwed, request: { kind: 'owed', direction: 'owed' } },
    { id: 'dues', label: s.chipDues, request: { kind: 'upcoming' } },
    {
      id: 'budget',
      label: s.chipBudget,
      request: { kind: 'spend', query: { ...baseQuery(today), metric: 'budgetLeft' } },
    },
    {
      id: 'biggest',
      label: s.chipBiggest,
      request: { kind: 'spend', query: { ...baseQuery(today), metric: 'max' } },
    },
    {
      id: 'today',
      label: s.chipToday,
      request: { kind: 'spend', query: baseQuery(today, 'today') },
    },
  ];
}

/** The top row's chips, as the device picked them, with their requests. */
export function topChips(
  chips: readonly ChatChip[],
  today: string,
  s: AskChatStrings,
  categoryName: (key: string) => string,
): AskChipSpec[] {
  const catalog = freeCatalog(today, s);
  const byId = new Map(catalog.map((c) => [c.id, c] as const));
  return chips.flatMap((chip): AskChipSpec[] => {
    if (chip.kind === 'up') {
      return [
        {
          id: `up:${chip.category}`,
          label: fill(s.chipUp, { category: categoryName(chip.category), n: chip.pct }),
          request: { kind: 'spend', query: { ...baseQuery(today), category: chip.category } },
        },
      ];
    }
    const hit = byId.get(chip.kind);
    return hit ? [hit] : [];
  });
}

/**
 * A Home card chip as route params: its kind (and category), never its words,
 * so a chip in Tamil or Arabic is answered as surely as one in English.
 */
export function homeChipParams(chip: AskChip): Record<string, string> {
  return chip.kind === 'up' ? { chip: 'up', category: chip.category } : { chip: chip.kind };
}

/**
 * The request a Home card chip carries, read back from `homeChipParams`; null
 * for params no chip makes. "Which subscriptions do I pay?" is the dues list.
 */
export function homeChipRequest(
  params: { chip?: string; category?: string },
  today: string,
): AskRequest | null {
  switch (params.chip) {
    case 'up':
      return params.category
        ? { kind: 'spend', query: { ...baseQuery(today), category: params.category } }
        : null;
    case 'where':
      return { kind: 'where', query: baseQuery(today) };
    case 'subs':
      return { kind: 'upcoming' };
    case 'biggest':
      return { kind: 'spend', query: { ...baseQuery(today), metric: 'max' } };
    case 'month':
      return { kind: 'spend', query: baseQuery(today) };
    case 'owed':
      return { kind: 'owed', direction: 'owed' };
    default:
      return null;
  }
}

/** The period a follow-up swaps to: this ↔ last, today ↔ yesterday. */
const NEXT: Readonly<Partial<Record<SpendPeriodKey, SpendPeriodKey>>> = {
  thisMonth: 'lastMonth',
  lastMonth: 'thisMonth',
  thisWeek: 'lastWeek',
  lastWeek: 'thisWeek',
  today: 'yesterday',
  yesterday: 'today',
  thisYear: 'lastYear',
  lastYear: 'thisYear',
};

const FOLLOW_LABEL: Readonly<Record<string, keyof AskChatStrings>> = {
  lastMonth: 'followLastMonth',
  thisMonth: 'followThisMonth',
  lastWeek: 'followLastWeek',
  thisWeek: 'followThisWeek',
  yesterday: 'followYesterday',
  today: 'followToday',
  lastYear: 'followLastYear',
  thisYear: 'followThisYear',
};

/** The same request for the neighbouring period ("and last month?"), or null. */
export function otherPeriod(request: AskRequest, today: string): SpendPeriodKey | null {
  if (request.kind !== 'spend' && request.kind !== 'where' && request.kind !== 'list') return null;
  return NEXT[request.query.periodKey] ?? null;
}

/** 2-3 likely next questions under a phone answer, each answered on the phone too. */
export function followUpsFor(request: AskRequest, today: string, s: AskChatStrings): AskChipSpec[] {
  const out: AskChipSpec[] = [];
  const add: AskChipSpec = {
    id: 'add',
    label: s.followAddExpense,
    request: { kind: 'addExpense' },
  };
  if (request.kind === 'spend' || request.kind === 'where' || request.kind === 'list') {
    const other = otherPeriod(request, today);
    if (other) {
      out.push({
        id: `period:${other}`,
        label: s[FOLLOW_LABEL[other]!] as string,
        request: { ...request, query: withPeriod(request.query, other, today) },
      });
    }
    if (request.kind !== 'list' && request.query.metric !== 'budgetLeft') {
      const { compare: _compare, ...query } = request.query;
      out.push({
        id: 'all',
        label: s.followShowAll,
        request: { kind: 'list', query: { ...query, metric: 'sum' } },
      });
    }
    out.push(add);
  } else if (
    request.kind === 'owed' ||
    request.kind === 'person' ||
    request.kind === 'groupBalance'
  ) {
    if (request.kind !== 'owed' || request.direction !== 'owed') {
      out.push({
        id: 'owed',
        label: s.followWhoOwesMe,
        request: { kind: 'owed', direction: 'owed' },
      });
    }
    if (request.kind !== 'owed' || request.direction !== 'owe') {
      out.push({ id: 'owe', label: s.followWhoIOwe, request: { kind: 'owed', direction: 'owe' } });
    }
    out.push(add);
  } else if (request.kind === 'upcoming') {
    out.push({
      id: 'month',
      label: s.chipMonth,
      request: { kind: 'spend', query: baseQuery(today) },
    });
    out.push(add);
  }
  return out.slice(0, 3);
}
