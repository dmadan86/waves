/**
 * The mic's entry flow, apart from the screen: a sentence (spoken, partial or typed) becomes
 * entry drafts, each ready or waiting on a choice; the review's totals and the Save label come
 * from them; an Undo takes a saved batch back out.
 *
 * Pure: it runs the same on-device parser on every partial transcript (no network), so the
 * rows under the live words are exactly what the review will show.
 */

import {
  detectPersonalRecord,
  guessCategory,
  minorToDecimal,
  parseMinorInput,
  readsAsUndoLast,
  type CurrencyCode,
} from '@waves/core';

import { isVoiceAssistantRequest } from '@/lib/voiceAssistantRequest';
import {
  voiceAmountQuestion,
  voiceCurrencyQuestion,
  type VoiceAmountChoiceStrings,
} from '@/lib/voiceAmountChoice';
import {
  detectAddMember,
  detectBalanceQuery,
  detectMoneyIntent,
  parseVoiceExpenses,
} from '@/lib/voiceExpense';

/** Spoken notes arrive lower-case; a title reads better capitalised (locale-safe for scripts without case). */
export const capitalise = (text: string): string =>
  text ? text.charAt(0).toLocaleUpperCase() + text.slice(1) : text;

export type EntryKind = 'expense' | 'income';

export interface EntryAnswer {
  readonly key: string;
  readonly label: string;
  /** The draft's new amount (major decimal), when the answer changes it. */
  readonly amount?: string;
  readonly currency?: string;
  /** The draft becomes one entry per amount (major decimals). */
  readonly split?: readonly string[];
}

export interface EntryQuestion {
  readonly kind: 'amount' | 'currency' | 'split';
  readonly prompt: string;
  readonly answers: readonly EntryAnswer[];
}

export interface EntryDraft {
  /** Also the saved record's id, so a retry never writes a second one. */
  readonly key: string;
  readonly kind: EntryKind;
  readonly note: string;
  /** Major decimal string; what the editor types into. */
  readonly amount: string;
  readonly currency: string;
  readonly category: string | null;
  /** The category is a guess with little behind it: shown dashed, "Tap to change". */
  readonly guessed: boolean;
  readonly date: string;
  /** Open questions, asked one at a time; the entry is not saveable while any is open. */
  readonly questions: readonly EntryQuestion[];
}

export interface EntryStrings extends VoiceAmountChoiceStrings {
  /** "{first} and {second} separately" */
  twoEntries: string;
  /** "Was it {a} or {b}?" */
  wasIt: string;
}

export interface EntryContext {
  /** The space's currency: what an amount with no spoken currency is in. */
  currency: string;
  today: string;
  /** People sharing the bill, when the space splits (null: none, so no "each" answer). */
  people: number | null;
  strings: EntryStrings;
  /** A major decimal string as the screen shows it. */
  formatMajor: (major: string, currency: string) => string;
  newId: () => string;
  alternatives?: readonly string[];
}

export type ParsedEntries =
  | { kind: 'entries'; drafts: EntryDraft[] }
  /** A command or a question: the assistant's business, not an entry. */
  | { kind: 'command' }
  | { kind: 'none' };

/** Major decimal → minor units in the currency's own scale; null for nothing usable. */
export function amountMinor(amount: string, currency: string): bigint | null {
  try {
    const minor = parseMinorInput(amount.trim(), currency as CurrencyCode);
    return minor > 0n ? minor : null;
  } catch {
    return null;
  }
}

/** Settle-ups, reminders, member adds, balance questions, "undo that", questions: not entries. */
export function readsAsCommand(said: string): boolean {
  return (
    isVoiceAssistantRequest(said) ||
    readsAsUndoLast(said) ||
    detectMoneyIntent(said) !== null ||
    detectAddMember(said) !== null ||
    detectBalanceQuery(said) !== null
  );
}

const IS_OTHER = (category: string | null): boolean => category === null || category === 'other';

export function parseEntries(text: string, ctx: EntryContext): ParsedEntries {
  const said = text.trim();
  if (!said) return { kind: 'none' };
  if (readsAsCommand(said)) return { kind: 'command' };

  const record = detectPersonalRecord(said, ctx.today);
  if (record?.kind === 'bill') return { kind: 'command' };
  if (record?.kind === 'income') {
    const currency = record.currency ?? ctx.currency;
    return {
      kind: 'entries',
      drafts: [
        {
          key: ctx.newId(),
          kind: 'income',
          note: capitalise(record.note),
          amount: String(record.amountMajor),
          currency,
          category: record.category ?? null,
          guessed: false,
          date: record.date ?? ctx.today,
          questions: [],
        },
      ],
    };
  }

  const parse = parseVoiceExpenses(said, [], { alternatives: ctx.alternatives });
  if (parse.group?.kind === 'create') return { kind: 'command' };
  // Names a payer, people or a group: this flow saves "I paid, split equally", so the assistant
  // (which resolves them against the group's members) takes it instead of a wrong split.
  if (parse.intent && (parse.intent.hasSocialDetail || parse.intent.groupHint !== undefined)) {
    return { kind: 'command' };
  }
  const list = (parse.parts ?? parse.items).filter((item) => item.amountMinor > 0n);
  if (list.length === 0) return { kind: 'none' };

  const date = parse.expenseDate ?? ctx.today;
  const drafts = list.map((item): EntryDraft => {
    const currency = item.currency ?? ctx.currency;
    const category = item.category ?? guessCategory(item.note);
    return {
      key: ctx.newId(),
      kind: 'expense',
      note: capitalise(item.note.trim()),
      amount: minorToDecimal(item.amountMinor, item.currency),
      currency,
      category,
      guessed: IS_OTHER(category),
      date,
      questions: [],
    };
  });

  // The parser asks about one reading per sentence, so the questions belong to a lone entry.
  if (drafts.length === 1) {
    const only = list[0];
    const currency = drafts[0].currency;
    const show = (major: string): string => ctx.formatMajor(major, currency);
    const questions: EntryQuestion[] = [];
    const amount = voiceAmountQuestion(parse.amount, only.currency, ctx.people, ctx.strings, show);
    if (amount && amount.answers.length > 1) questions.push({ ...amount });
    if (parse.splitAlternative) {
      const [first, second] = parse.splitAlternative.map(String);
      const sum = drafts[0].amount;
      questions.push({
        kind: 'split',
        prompt: ctx.strings.wasIt.replace('{a}', show(sum)).replace('{b}', show(first)),
        answers: [
          { key: 'sum', label: show(sum), amount: sum },
          {
            key: 'two',
            label: ctx.strings.twoEntries
              .replace('{first}', show(first))
              .replace('{second}', show(second)),
            split: [first, second],
          },
        ],
      });
    }
    const dollars = voiceCurrencyQuestion(parse.amount, ctx.strings);
    if (dollars) questions.push({ ...dollars });
    drafts[0] = { ...drafts[0], questions };
  }
  return { kind: 'entries', drafts };
}

export const draftMinor = (draft: EntryDraft): bigint | null =>
  amountMinor(draft.amount, draft.currency);

/**
 * Only "which dollars?" holds an entry back. An amount or split choice already carries its likelier
 * reading (the first answer), so Save works and the other reading stays one tap away.
 */
export const blocks = (question: EntryQuestion): boolean => question.kind === 'currency';

/** Saveable: no blocking question left, and an amount that reads. */
export const isReady = (draft: EntryDraft): boolean =>
  !draft.questions.some(blocks) && draftMinor(draft) !== null;

export const needsCheckCount = (drafts: readonly EntryDraft[]): number =>
  drafts.filter((draft) => !isReady(draft)).length;

/** The open question's two amounts, for the "Heard ₹54 or ₹34" line in the editor. */
export function heardAmounts(draft: EntryDraft): [string, string] | null {
  const q = draft.questions.find((question) => question.kind === 'amount');
  const [a, b] = q?.answers ?? [];
  return a?.amount && b?.amount ? [a.amount, b.amount] : null;
}

/** Apply one answer to the entry's first question; "two entries" becomes two drafts. */
export function answerQuestion(
  drafts: readonly EntryDraft[],
  key: string,
  answerKey: string,
  newId: () => string,
): EntryDraft[] {
  return drafts.flatMap((draft): EntryDraft[] => {
    if (draft.key !== key) return [draft];
    const [question, ...rest] = draft.questions;
    const answer = question?.answers.find((a) => a.key === answerKey);
    if (!question || !answer) return [draft];
    if (answer.split) {
      return answer.split.map((amount, index) => ({
        ...draft,
        key: index === 0 ? draft.key : newId(),
        amount,
        questions: rest.filter((q) => q.kind === 'currency'),
      }));
    }
    return [
      {
        ...draft,
        amount: answer.amount ?? draft.amount,
        currency: answer.currency ?? draft.currency,
        questions: rest,
      },
    ];
  });
}

/** Typing an amount settles every amount question: the person has said which one it was. */
export function typeAmount(draft: EntryDraft, amount: string): EntryDraft {
  return {
    ...draft,
    amount,
    questions: draft.questions.filter((question) => question.kind === 'currency'),
  };
}

export interface SaveSummary {
  /** Ready entries that Save writes. */
  count: number;
  /** What the button names: one currency and one kind, else just the count. */
  label: 'none' | 'expense' | 'income' | 'mixed';
  minor: bigint;
  currency: string | null;
}

export function saveSummary(drafts: readonly EntryDraft[]): SaveSummary {
  const ready = drafts.filter(isReady);
  if (ready.length === 0) return { count: 0, label: 'none', minor: 0n, currency: null };
  const currencies = new Set(ready.map((draft) => draft.currency));
  const kinds = new Set(ready.map((draft) => draft.kind));
  const minor = ready.reduce((sum, draft) => sum + (draftMinor(draft) ?? 0n), 0n);
  if (currencies.size > 1 || kinds.size > 1)
    return { count: ready.length, label: 'mixed', minor, currency: null };
  return {
    count: ready.length,
    label: ready[0].kind,
    minor,
    currency: ready[0].currency,
  };
}

// ───────────────────────────────────────────────────────────────── saved batches ──

export interface SavedWrite {
  readonly id: string;
  readonly kind: EntryKind;
  /** Where it went: the Personal ledger, a group's expenses, or a company's entries. */
  readonly target: 'personal' | 'group' | 'company';
  readonly groupId: string | null;
}

export interface SavedBatch {
  readonly id: string;
  readonly writes: readonly SavedWrite[];
  /** What was saved, one row each on the saved card (a draft's key is its write's id). */
  readonly items: readonly EntryDraft[];
  readonly summary: SaveSummary;
  readonly date: string;
}

/** Remove every write of a batch; the ones that would not go are returned (empty: all gone). */
export async function undoBatch(
  batch: SavedBatch,
  remove: (write: SavedWrite) => Promise<void>,
): Promise<SavedWrite[]> {
  const left: SavedWrite[] = [];
  for (const write of batch.writes) {
    try {
      await remove(write);
    } catch {
      left.push(write);
    }
  }
  return left;
}

/** Where a draft is written: income always lands in the Personal ledger. */
export function writeTarget(
  draft: Pick<EntryDraft, 'kind'>,
  space: { kind: 'personal' } | { kind: 'group'; company: boolean },
): SavedWrite['target'] {
  if (draft.kind === 'income' || space.kind === 'personal') return 'personal';
  return space.company ? 'company' : 'group';
}
