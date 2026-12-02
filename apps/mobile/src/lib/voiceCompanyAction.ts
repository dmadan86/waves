/**
 * Company entries and attendance by voice, for an owner or manager — pure, so the
 * rules are tested apart from the screen.
 *
 * The phone parser reads "advance 2000 to Ravi", "bata 300 for Kumar", "Suresh absent
 * yesterday"; {@link planCompanyVoice} resolves the person against the people THIS
 * viewer may record for and says what the card shows: a confirmation, or a question.
 * Nothing here writes. A name that is unknown, close but unsure, or shared by two
 * people is a question, never a guess.
 *
 * Server rules this mirrors (waves_company_entry_create / waves_company_attendance_set):
 *  - owner: advance, wages, allowance (bata), expense for anyone; manager: advance and
 *    allowance for their own team only, never wages (the server refuses NOT_ALLOWED);
 *  - a manager's advance is paid from their pool (the server sets the funding manager);
 *  - attendance: owner, or the person's manager; only live employees (role member);
 *  - an employee is never offered any of it: the caller passes no people.
 */

import {
  decimalToMinor,
  findAmountSpans,
  foldSpokenAmountWords,
  resolveSpokenName,
  type VoiceNameCandidate,
} from '@waves/core';

export type CompanyVoiceKind = 'advance' | 'wages' | 'allowance';
export type VoiceAttendance = 'present' | 'half' | 'absent';

export type CompanyVoiceIntent =
  | {
      readonly type: 'add_company_entry';
      readonly kind: CompanyVoiceKind;
      /** Decimal text of the first money figure said, or null when none was. */
      readonly amount: string | null;
      readonly heard: string;
      readonly date: string;
    }
  | {
      readonly type: 'set_attendance';
      readonly status: VoiceAttendance;
      readonly heard: string;
      readonly date: string;
    };

const KIND: readonly [RegExp, CompanyVoiceKind][] = [
  [/\badvance\b/i, 'advance'],
  [/\b(?:wages?|salary|salaries)\b/i, 'wages'],
  [/\b(?:bata|batta|allowance|per diem)\b/i, 'allowance'],
];
const STATUS: readonly [RegExp, VoiceAttendance][] = [
  [/\bhalf[\s-]?day\b/i, 'half'],
  [/\babsent\b/i, 'absent'],
  [/\bpresent\b/i, 'present'],
];
const FILLER = new Set(
  (
    'mark marked put set as to for give gave given pay paid rs rupee rupees inr of the a an ' +
    'today yesterday day days before ago half present absent advance wages wage salary salaries ' +
    'bata batta allowance per diem record add entry please was is on at from and ki ko ka hai aaj'
  ).split(' '),
);

function addDays(iso: string, delta: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const at = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + delta));
  return at.toISOString().slice(0, 10);
}

/** today / yesterday / day before yesterday / N days ago; anything else is today. */
function readDay(text: string, today: string): string {
  if (/\bday\s+before\s+yesterday\b/i.test(text)) return addDays(today, -2);
  if (/\byesterday\b/i.test(text)) return addDays(today, -1);
  const ago = /\b(\d{1,2})\s+days?\s+ago\b/i.exec(text);
  return ago ? addDays(today, -Number(ago[1])) : today;
}

/** Null: not a company entry or attendance sentence (the caller falls back as before). */
export function parseCompanyVoice(raw: string, today: string): CompanyVoiceIntent | null {
  const text = foldSpokenAmountWords(raw);
  const spans = findAmountSpans(text).filter((s) => s.role === 'total' || s.role === 'each');
  const date = readDay(text, today);
  const status = STATUS.find(([re]) => re.test(text))?.[1];
  const kind = KIND.find(([re]) => re.test(text))?.[1];
  // "present 500" is a gift: attendance only when no money was said.
  if (status && spans.length === 0 && !kind) {
    return { type: 'set_attendance', status, heard: heardName(text, spans), date };
  }
  if (kind) {
    return {
      type: 'add_company_entry',
      kind,
      amount: spans[0]?.value ?? null,
      heard: heardName(text, spans),
      date,
    };
  }
  return null;
}

/** What is left once the money, the day and the command words are taken out: the name. */
function heardName(text: string, spans: readonly { start: number; end: number }[]): string {
  let rest = text;
  for (const s of [...spans].sort((a, b) => b.start - a.start)) {
    rest = rest.slice(0, s.start) + ' ' + rest.slice(s.end);
  }
  return (rest.match(/[\p{L}][\p{L}'.-]*/gu) ?? [])
    .filter((word) => !FILLER.has(word.toLowerCase()))
    .join(' ');
}

export interface CompanyVoicePerson {
  readonly id: string;
  readonly name: string;
}

export interface CompanyVoiceContext {
  readonly today: string;
  readonly currency: string;
  readonly isOwner: boolean;
  /** Whom this viewer may record money for (an owner: everyone, a manager: their team). */
  readonly entryPeople: readonly CompanyVoicePerson[];
  /** Whom this viewer may mark: live employees in their remit. */
  readonly attendancePeople: readonly CompanyVoicePerson[];
}

export type CompanyVoiceWrite =
  | {
      readonly type: 'add_company_entry';
      readonly kind: CompanyVoiceKind;
      readonly memberId: string;
      readonly name: string;
      readonly amount: bigint;
      readonly date: string;
    }
  | {
      readonly type: 'set_attendance';
      readonly status: VoiceAttendance;
      readonly memberId: string;
      readonly name: string;
      readonly date: string;
    };

export type CompanyVoiceAsk = 'amount' | 'who' | 'unknown' | 'which' | 'ownerOnly';

export type CompanyVoicePlan =
  | { readonly status: 'confirm'; readonly write: CompanyVoiceWrite }
  | {
      readonly status: 'ask';
      readonly reason: CompanyVoiceAsk;
      readonly heard?: string;
      readonly names?: readonly string[];
    };

export function planCompanyVoice(
  intent: CompanyVoiceIntent,
  ctx: CompanyVoiceContext,
): CompanyVoicePlan {
  if (intent.type === 'add_company_entry' && intent.kind === 'wages' && !ctx.isOwner) {
    return { status: 'ask', reason: 'ownerOnly' };
  }
  const people = intent.type === 'set_attendance' ? ctx.attendancePeople : ctx.entryPeople;
  if (!intent.heard) return { status: 'ask', reason: 'who' };
  const candidates: VoiceNameCandidate[] = people.map((p) => ({ id: p.id, name: p.name }));
  const found = resolveSpokenName(intent.heard, candidates, { span: 'strong' });
  if (found.status === 'ambiguous' || found.status === 'suggested') {
    // Close but not sure, or two people alike: ask, never pick.
    return {
      status: 'ask',
      reason: 'which',
      names: found.candidates.map((c) => c.name),
    };
  }
  if (found.status !== 'resolved') {
    return { status: 'ask', reason: 'unknown', heard: intent.heard };
  }
  if (intent.type === 'set_attendance') {
    return {
      status: 'confirm',
      write: {
        type: 'set_attendance',
        status: intent.status,
        memberId: found.id,
        name: found.name,
        date: intent.date,
      },
    };
  }
  const amount = intent.amount ? decimalToMinor(intent.amount, ctx.currency) : null;
  if (amount === null || amount <= 0n) return { status: 'ask', reason: 'amount' };
  return {
    status: 'confirm',
    write: {
      type: 'add_company_entry',
      kind: intent.kind,
      memberId: found.id,
      name: found.name,
      amount,
      date: intent.date,
    },
  };
}

export interface CompanyVoiceStrings {
  readonly entryCard: string;
  readonly attendanceCard: string;
  readonly whenToday: string;
  readonly whenYesterday: string;
  readonly askAmount: string;
  readonly askWho: string;
  readonly askUnknown: string;
  readonly askWhich: string;
  readonly ownerOnly: string;
}

/** The line on the card: the confirmation names the kind, the person and the day. */
export function companyVoiceLine(
  plan: CompanyVoicePlan,
  input: {
    readonly today: string;
    readonly strings: CompanyVoiceStrings;
    readonly kindLabel: Record<CompanyVoiceKind, string>;
    readonly statusLabel: Record<VoiceAttendance, string>;
    readonly money: (minor: bigint) => string;
    readonly fill: (template: string, values: Record<string, string>) => string;
  },
): string {
  const { strings, fill } = input;
  if (plan.status === 'ask') {
    switch (plan.reason) {
      case 'amount':
        return strings.askAmount;
      case 'who':
        return strings.askWho;
      case 'ownerOnly':
        return strings.ownerOnly;
      case 'unknown':
        return fill(strings.askUnknown, { name: plan.heard ?? '' });
      case 'which':
        return fill(strings.askWhich, { names: (plan.names ?? []).join(', ') });
    }
  }
  const { write } = plan;
  const when =
    write.date === input.today
      ? strings.whenToday
      : write.date === addDays(input.today, -1)
        ? strings.whenYesterday
        : write.date;
  return write.type === 'add_company_entry'
    ? fill(strings.entryCard, {
        kind: input.kindLabel[write.kind],
        amount: input.money(write.amount),
        name: write.name,
        when,
      })
    : fill(strings.attendanceCard, {
        status: input.statusLabel[write.status],
        name: write.name,
        when,
      });
}
