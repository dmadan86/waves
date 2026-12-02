/**
 * What voice does with a sentence spoken inside a company, beyond "add my own
 * expense" — pure, so the rules are tested apart from the screen.
 *
 * A company is not a split ledger: the only thing voice writes there is the
 * speaker's own expense entry. A sentence about an advance, wages, bata,
 * attendance or an approval must never be saved as that ("advance 5000 to Ravi"
 * would become the owner's own 5,000 claim), so it is caught here and the
 * person is told where it is added. A question about what is waiting for
 * approval is answered from the entries already on the phone.
 */

import { COMPANY_EXPENSE_CATEGORIES, parseSpendQuery, type CompanyEntry } from '@waves/core';

import { compactMoney, shortDate } from '@/lib/assistantAnswers';
import { fill } from '@/i18n';

export type CompanyVoiceAsk = 'approvals' | 'unsupported';

const APPROVAL = /approv|मंज\u093c?ूरी|ஒப்புதல|موافق/iu;
const ASKING =
  /\b(?:pending|waiting|awaiting|what|how many|any|baaki|kitn\w*|evlo|ethana)\b|बाकी|कितन|நிலுவை|எத்தனை|كم|معلق/iu;
const PAY =
  /\b(?:advance|salary|salaries|wages?|payroll|bata|batta|allowance|per diem|reimburse\w*)\b|एडवांस|अग्रिम|वेतन|तनख्वाह|भत्ता|முன்பண|சம்பள|கூலி|سلفة|راتب|رواتب|أجور/iu;
// "present" is also a gift ("present 500"), so these count only with no figure said.
const ATTENDANCE =
  /\b(?:present|absent|attendance|on leave|half day|checked? in)\b|हाज\u093c?िरी|வருகை|حضور|غياب/iu;
const DAYS_WORKED = /\bworked\s+\S+\s+days?\b/iu;

/** Null: an ordinary sentence (the speaker's own expense, or nothing to do with the company). */
export function companyVoiceAsk(text: string): CompanyVoiceAsk | null {
  // NFC: one spelling of a nukta letter (ज़), however the keyboard or recogniser wrote it.
  text = text.normalize('NFC');
  const figure = /\p{N}/u.test(text);
  if (APPROVAL.test(text)) return !figure && ASKING.test(text) ? 'approvals' : 'unsupported';
  if (PAY.test(text) || DAYS_WORKED.test(text)) return 'unsupported';
  if (!figure && ATTENDANCE.test(text)) return 'unsupported';
  return null;
}

const WHO = /\b(?:who|kisne|kaun|yaar)\b|कौन|किसने|யார்|مين|من الذي|من أكثر/iu;
const FUEL =
  /\b(?:fuel|petrol|diesel|gas|cng)\b|ईंधन|पेट्रोल|डीज़ल|டீசல்|பெட்ரோல்|எரிபொருள்|وقود|بنزين|ديزل/iu;

export interface CompanySpendStrings {
  readonly voiceSpendAll: string;
  readonly voiceSpendAllCat: string;
  readonly voiceSpendMine: string;
  readonly voiceSpendMineCat: string;
  readonly voiceSpendNone: string;
  readonly voiceSpendTop: string;
}

/**
 * "How much did we spend on fuel this month", "who spent most": answered from the
 * company entries on the phone, reusing the personal question parser. Own-entries
 * privacy: only an owner or manager sees anyone else's entries (the view already
 * holds just their team's); everyone else is answered from their own alone, so a
 * "who spent most" can never name a colleague. Null: not a spend question.
 */
export function companySpendAnswer(input: {
  readonly text: string;
  readonly today: string;
  readonly entries: readonly CompanyEntry[];
  readonly meId: string | undefined;
  readonly isAdmin: boolean;
  readonly currency: string;
  readonly locale: string;
  /** Member id to display name. */
  readonly names: ReadonlyMap<string, string>;
  readonly categoryName: (key: string) => string;
  readonly strings: CompanySpendStrings;
}): string | null {
  // A claim is spend, and "claimed" is not a word the personal parser knows.
  const query = parseSpendQuery(input.text.replace(/\bclaim(?:ed|s)?\b/gi, 'spent'), input.today);
  if (!query || query.metric === 'budgetLeft') return null;

  const visible = input.entries.filter(
    (e) =>
      !e.deleted &&
      e.kind === 'expense' &&
      e.status !== 'rejected' &&
      e.currency === input.currency &&
      e.occurredOn >= query.period.from &&
      e.occurredOn <= query.period.to &&
      (input.isAdmin || (!e.paidByCompany && e.memberId === input.meId)),
  );
  const keys = new Set([
    ...COMPANY_EXPENSE_CATEGORIES,
    ...visible.map((e) => e.category ?? 'other'),
  ]);
  const lower = input.text.toLowerCase();
  // The company's own category words first: "fuel" is a company category, not the personal "travel".
  const category = FUEL.test(input.text)
    ? 'fuel'
    : ([...keys]
        .filter((k) => k !== 'other')
        .find((k) => lower.includes(k) || lower.includes(input.categoryName(k).toLowerCase())) ??
      query.category);
  const rows = category ? visible.filter((e) => (e.category ?? 'other') === category) : visible;

  const period =
    query.period.from === query.period.to
      ? shortDate(query.period.from, input.locale)
      : `${shortDate(query.period.from, input.locale)} – ${shortDate(query.period.to, input.locale)}`;
  const money = (minor: bigint): string => compactMoney(minor, input.currency, input.locale);
  const total = rows.reduce((sum, e) => sum + e.amount, 0n);
  if (rows.length === 0) return fill(input.strings.voiceSpendNone, { period });

  if (input.isAdmin && WHO.test(input.text)) {
    const byPerson = new Map<string, bigint>();
    for (const e of rows)
      if (e.memberId) byPerson.set(e.memberId, (byPerson.get(e.memberId) ?? 0n) + e.amount);
    const top = [...byPerson].sort(([ai, a], [bi, b]) =>
      a === b ? (ai < bi ? -1 : 1) : a > b ? -1 : 1,
    )[0];
    if (top)
      return fill(input.strings.voiceSpendTop, {
        name: input.names.get(top[0]) ?? '',
        amount: money(top[1]),
        period,
      });
  }
  const label = category ? input.categoryName(category) : '';
  const template = input.isAdmin
    ? category
      ? input.strings.voiceSpendAllCat
      : input.strings.voiceSpendAll
    : category
      ? input.strings.voiceSpendMineCat
      : input.strings.voiceSpendMine;
  return fill(template, { amount: money(total), category: label, period });
}

export interface ApprovalsStrings {
  readonly voicePendingNone: string;
  readonly voicePendingReview: string;
  readonly voicePendingMine: string;
}

/**
 * "Waiting for your approval: 3 · ₹4,200". `reviewing`: the entries are other
 * people's that this person can approve; otherwise they are the speaker's own.
 */
export function approvalsAnswer(input: {
  readonly amounts: readonly bigint[];
  readonly reviewing: boolean;
  readonly currency: string;
  readonly locale: string;
  readonly strings: ApprovalsStrings;
}): string {
  if (input.amounts.length === 0) return input.strings.voicePendingNone;
  const total = input.amounts.reduce((sum, amount) => sum + amount, 0n);
  return fill(input.reviewing ? input.strings.voicePendingReview : input.strings.voicePendingMine, {
    count: input.amounts.length,
    amount: compactMoney(total, input.currency, input.locale),
  });
}
