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

import { compactMoney } from '@/lib/assistantAnswers';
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
