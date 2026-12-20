/**
 * The Ask Waves chat's data shapes. Pure and JSON-safe: a chat is kept on the
 * phone as JSON, so every amount here is a minor-unit string, never a bigint.
 */

import type { RenewalKind, SpendQuery, StatementDigest } from '@waves/core';

import type { AskAnswer } from '@/lib/spendingAsk/client';

/** What the phone can answer. Every kind is computed from local data only. */
export type AskRequest =
  /** Totals, a category, budget left, biggest, count, a day, a merchant, a person, a group. */
  | { kind: 'spend'; query: SpendQuery }
  /** Where the money went: the period grouped by category. */
  | { kind: 'where'; query: SpendQuery }
  /** Every expense the question matches ("show all"). */
  | { kind: 'list'; query: SpendQuery }
  /** Who owes me / who I owe / every open balance. */
  | { kind: 'owed'; direction: 'owed' | 'owe' | 'all' }
  /** "Do I owe Ravi", "how much does Ravi owe me". */
  | { kind: 'person'; who: string }
  /** "What's my balance in Goa trip". */
  | { kind: 'groupBalance'; group: string }
  /** Bills the recurring rules expect soon. */
  | { kind: 'upcoming' }
  /** Not a question: a chip that opens Add expense. */
  | { kind: 'addExpense' }
  /** Vehicle renewals (insurance, PUC, service, FC, road tax); null kind = every renewal. */
  | { kind: 'renewals'; renewal: RenewalKind | null }
  /** When each driving licence expires. */
  | { kind: 'licence' }
  /** Loans still open, and the EMIs coming up. */
  | { kind: 'loans' }
  /** Repeating charges found in the ledger. */
  | { kind: 'subscriptions' }
  /** Birthdays, anniversaries and other saved dates. */
  | { kind: 'dates' }
  /** The kids' fees (child records), or spend tagged to kids and school. */
  | { kind: 'kids'; spend?: boolean };

/** A file the chat can hand over: a spreadsheet or a PDF. */
export type AskExportFormat = 'xlsx' | 'pdf';

/** "Give me this in Excel": what to export, read on the phone. */
export interface AskExportAsk {
  format: AskExportFormat;
  /**
   * The rows behind it. Null with `deictic` means "the previous answer's"
   * ("this", "that", nothing named); null without it means the sentence names
   * something that has no rows to export (a balance, a person).
   */
  request: AskRequest | null;
  deictic: boolean;
}

/**
 * A command typed into the chat rather than a question: "create group Goa trip
 * with Ravi", "add Priya to Goa trip", "lunch 500 split with Ravi", "settle up
 * with Ravi", "remind Sam", "got 20000 salary", "electricity 2400 due on the
 * 10th". Read on the phone with the voice screen's own readers, and never
 * written from the chat: the answer hands the sentence to the voice screen's
 * review, which saves only on a tap.
 */
export type AskActionKind =
  'createGroup' | 'addMember' | 'addExpense' | 'income' | 'bill' | 'settle' | 'remind';

/** What the phone understood a command to be. JSON-safe: the amount is a minor-unit string. */
export interface AskAction {
  kind: AskActionKind;
  /** The sentence as typed, handed to the voice screen as it is. */
  text: string;
  /** The group named: the one to create, or a known one to add to. */
  group: string | null;
  /** People named: the new group's members, the people to add, or who to settle with or remind. */
  names: string[];
  /** The expense's amount, for `addExpense`. */
  amount: { minor: string; currency: string | null } | null;
  /** What the expense was for, or where income came from / what a bill is for. */
  note: string | null;
  /** A bill's due date (YYYY-MM-DD). */
  due?: string;
}

/** The free catalog's intents, plus the one Pro intent this screen recognises (compare). */
export type AskIntent =
  | 'total'
  | 'category'
  | 'where'
  | 'budgetLeft'
  | 'biggest'
  | 'count'
  | 'whoOwesMe'
  | 'whoIOwe'
  | 'balances'
  | 'doIOwe'
  | 'groupBalance'
  | 'upcoming'
  | 'day'
  | 'merchant'
  | 'withPerson'
  | 'groupSpend'
  | 'list'
  | 'addExpense'
  | 'compare'
  | 'renewals'
  | 'licence'
  | 'loans'
  | 'subscriptions'
  | 'dates'
  | 'kids'
  | 'export'
  /** A command, logged as `action:<kind>`. */
  | `action:${AskActionKind}`;

/**
 * Where an answer came from. Logged as-is (`p_source`). `pro_prompt` and
 * `no_match` are no longer produced (every unread question goes to the model)
 * but stay readable in stored chats.
 */
export type AskSource = 'chip' | 'phone' | 'ai' | 'action' | 'export' | 'pro_prompt' | 'no_match';

export interface AskChipSpec {
  /** Stable within one list; also the chip name that is logged. */
  id: string;
  label: string;
  request: AskRequest;
}

export interface AskAmount {
  minor: string;
  currency: string;
}

export interface AskCardLink {
  label: string;
  pathname: string;
  params: Record<string, string>;
}

export interface AskDonutSlice {
  key: string;
  label: string;
  /** The category key, for the badge; null for uncategorised and the rest. */
  category: string | null;
  minor: string;
  percent: number;
}

export interface AskPersonLine {
  key: string;
  name: string;
  currency: string;
  /** Positive: they owe me. Negative: I owe them. */
  net: string;
}

export interface AskExpenseLine {
  id: string;
  /** Set for my share of a group expense; null for a personal entry. */
  groupId: string | null;
  title: string;
  /** The group's name, for a group row. */
  sub: string | null;
  date: string;
  minor: string;
  currency: string;
  /** A group row whose amount is my share of a bigger bill: the card says "Your share". */
  share?: boolean;
}

export interface AskDueLine {
  key: string;
  title: string;
  date: string;
  inDays: number;
  /** Null when the amount is not known (a licence, a renewal with no premium saved). */
  minor: string | null;
  currency: string;
  /** Where a tap goes; absent opens Upcoming. */
  href?: { pathname: string; params: Record<string, string> };
}

export interface AskBudgetLine {
  currency: string;
  limit: string;
  spent: string;
  remaining: string;
}

/**
 * One "By where" line of a big list: Personal, one group, one category, or
 * the rest folded into one. Amounts are per currency (never mixed), the
 * biggest first; `label` is null where the screen words it (Personal, the rest).
 */
export interface AskBucket {
  key: string;
  kind: 'personal' | 'group' | 'category' | 'rest';
  label: string | null;
  /** The stored category key, for a category bucket's badge; null otherwise. */
  category: string | null;
  amounts: AskAmount[];
  count: number;
  /** How many buckets the rest folds together; 0 for the others. */
  folded: number;
  /** Where "Go" opens. */
  link: AskCardLink;
}

export type AskCard =
  | { kind: 'text'; text: string; link?: AskCardLink }
  | {
      kind: 'total';
      text: string;
      amounts: AskAmount[];
      /** Whole percent against the period before, and that period's label. */
      change: { pct: number; period: string } | null;
      link?: AskCardLink;
    }
  | { kind: 'donut'; text: string; total: AskAmount; slices: AskDonutSlice[] }
  | { kind: 'progress'; text: string; lines: AskBudgetLine[]; link?: AskCardLink }
  | { kind: 'people'; text: string; people: AskPersonLine[] }
  | { kind: 'rows'; text: string; rows: AskExpenseLine[]; more: number; link?: AskCardLink }
  /**
   * A big list, summed up instead of dumped: the total and count, where the
   * money went (Personal and each group, or each category when the list has one
   * source), the latest few rows, and "See all" into the full results screen.
   */
  | {
      kind: 'summaryList';
      text: string;
      totals: AskAmount[];
      count: number;
      /** The earliest and latest row dates (YYYY-MM-DD). */
      first: string;
      last: string;
      mode: 'source' | 'category';
      buckets: AskBucket[];
      latest: AskExpenseLine[];
      /** The full list: `/ask/results?req=…`. */
      seeAll: AskCardLink;
    }
  | { kind: 'dated'; text: string; rows: AskDueLine[]; link?: AskCardLink }
  | { kind: 'upsell'; text: string; body: string; chips: AskChipSpec[] }
  | { kind: 'ai'; answer: AskAnswer }
  /** A command understood on the phone: what it will do, and the sentence to review it from. */
  | { kind: 'action'; action: AskActionKind; text: string; heard: string }
  | { kind: 'error'; text: string; declined?: boolean }
  /**
   * Out of credits for an advanced answer (402 ASK_NO_CREDITS): watch an ad
   * (credits land, the question runs again once) or get Pro. `question` is the
   * one to re-run; `perAd` what one ad gives; `eventId` the question it was
   * first asked as, so the re-run happens at most once per question however
   * many cards it takes; `rerun` when this card is the answer to that re-run
   * (an ad then only adds credits); `retry` the re-run's own id when the
   * credits landed but the re-run did not come back (the button then says
   * "Try again" and needs no ad); `done` once it was re-run.
   */
  | {
      kind: 'topup';
      question: string;
      perAd: number;
      eventId?: string;
      rerun?: boolean;
      retry?: string;
      done?: boolean;
    }
  /** Free and low on (or out of) credits: a calm line with "Add credits". `blocked`: the question needed the model. */
  | {
      kind: 'credits';
      level: 'low' | 'zero';
      left: number;
      blocked?: boolean;
      /** No free questions to offer (a shared space), so the line must not point at any. */
      plain?: boolean;
    }
  /** A file made from the chat on the phone: share it again from here. */
  | {
      kind: 'export';
      format: AskExportFormat;
      text: string;
      rows: number;
      /** The rows it holds, so "share again" rebuilds the same file. */
      target: AskExportTarget;
    };

/** What an export holds: the rows a request reads, or the figures a model answer gave. */
export type AskExportTarget =
  { kind: 'request'; request: AskRequest } | { kind: 'facts'; facts: AskAnswer['facts'] };

export interface AskQuestionMessage {
  id: string;
  role: 'question';
  text: string;
  /** Epoch ms. */
  at: number;
}

export interface AskAnswerMessage {
  id: string;
  role: 'answer';
  at: number;
  /** 1-based turn within the chat; the question and its answer share it. */
  turn: number;
  source: AskSource;
  intent: AskIntent | null;
  /** The request it answered, so a follow-up can reuse it with the period changed. */
  request: AskRequest | null;
  card: AskCard;
  followUps: AskChipSpec[];
  feedback?: 'up' | 'down';
  /** A phone answer given while out of credits: says the model could add more. */
  quick?: boolean;
}

export type AskMessage = AskQuestionMessage | AskAnswerMessage;

export interface AskChat {
  /** A random id per chat, never the profile id. */
  chatId: string;
  messages: AskMessage[];
  /** A statement attached to this chat (device only), sent with each model question. */
  attachment?: StatementDigest | null;
}
