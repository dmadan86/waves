/**
 * Who paid, in which group, and how it is split — read out of a spoken sentence.
 *
 * "vivek paid 500 rupees in goa trip group for dinner", "vivek and renee split
 * 500 equally", "i paid 1200 for cab split with arjun and meera": the amount and
 * description are the easy half. This reads the social half — the payer, the
 * group, the people, the way it divides — into one structured {@link VoiceIntent}
 * that the review screen can pre-fill and show back. Pure: no clock (except the
 * `now` it is given), no network, no model.
 *
 * Input is a transcript as speech-to-text hands it back: lowercase or not, no
 * punctuation, Indian English with Hindi grammar mixed in ("vivek ne 500 diya
 * dinner ka"). Spoken numbers are expected as digits already (the mobile
 * pipeline folds "five hundred" first); "2k" and "three fifty" are folded here.
 *
 * Nothing is guessed silently. A name that fits nobody stays `unresolved`, one
 * that fits two people stays `ambiguous`, and `notes` records every assumption
 * (a defaulted payer, a fuzzy name, a percentage order) so the screen can say
 * what it understood and ask about the rest.
 */

import { guessCategory, type CategoryId } from '../category/categories';
import { isCurrencyCode, minorUnitScale } from '../money/currency';
import type { GroupUnits } from '../group/units';
import { normaliseDigits } from '../text/digits';
import { normaliseSpokenAmounts } from '../text/spokenAmount';
import { foldSpokenAmountWords, majorToMinor, maskNonMoneyNumbers } from './amounts';
import {
  isMeWord,
  nameKey,
  bindGroupNameNumbers,
  createSpokenGroupResolver,
  groupEndsInNumber,
  groupNameWords,
  numberHomophone,
  resolveSpokenName,
  type GroupResolution,
  type LearnedName,
  type NameResolution,
  type NameSpan,
  type VoiceGroupCandidate,
  type VoiceNameCandidate,
} from './names';

export type VoiceSplitMode = 'equal' | 'exact' | 'percent' | 'full_on' | 'units';

/**
 * `resolved` is filled in; `suggested` is "Did you mean …?" (the suggestion is
 * `candidates[0]`); `ambiguous` is "A or B?"; `unresolved` is nobody.
 */
export type PartyStatus = 'me' | 'resolved' | 'suggested' | 'ambiguous' | 'unresolved';

export interface VoiceParty {
  readonly kind: 'me' | 'member';
  /** As heard ("renee"), or the member's own name once resolved. */
  readonly name: string;
  readonly memberId?: string;
  readonly status: PartyStatus;
  /** Who it might be, when `ambiguous`; the suggestion first, when `suggested`. */
  readonly candidates?: readonly VoiceNameCandidate[];
  /** Matched by sound rather than spelling ("rainy" for Renee). */
  readonly fuzzy?: boolean;
  /** The words as heard, kept when `name` becomes the member's own name. */
  readonly heard?: string;
  /** How sure the sentence is that these words are a person. */
  readonly span?: NameSpan;
  /** The same words as the recogniser's other hypotheses heard them. */
  readonly alternatives?: readonly string[];
  /** Only another hypothesis had a person here: never filled in unasked. */
  readonly alternativeOnly?: boolean;
}

export interface VoicePayer extends VoiceParty {
  /** Said out loud ("vivek paid"), as opposed to assumed to be the speaker. */
  readonly explicit: boolean;
}

export interface VoiceParticipant extends VoiceParty {
  readonly exactMinor?: bigint;
  readonly percent?: number;
}

export interface VoiceGroupHint {
  readonly name: string;
  readonly groupId?: string;
  readonly status: 'resolved' | 'ambiguous' | 'unresolved';
  readonly candidates?: readonly VoiceGroupCandidate[];
}

export interface VoiceIntentItem {
  readonly amountMinor: bigint;
  readonly currency?: string;
  readonly description?: string;
}

export interface VoiceIntent {
  readonly transcript: string;
  readonly amountMinor: bigint | null;
  /** One person's share, when the amount was said "each" ("500 each"). */
  readonly eachMinor?: bigint;
  readonly currency?: string;
  readonly description?: string;
  readonly category?: CategoryId;
  /** `YYYY-MM-DD`, for the few date words understood here. */
  readonly date?: string;
  /** More than one priced expense in the sentence, each with its own words. */
  readonly items?: readonly VoiceIntentItem[];
  readonly payer: VoicePayer;
  readonly groupHint?: VoiceGroupHint;
  /** Where the group came from: spoken, the group the mic was opened in, or nowhere yet. */
  readonly groupSource: 'named' | 'current' | 'ambiguous' | 'unresolved' | 'none';
  readonly targetGroupId?: string;
  /** Who it is split between; absent means everyone in the group. */
  readonly participants?: readonly VoiceParticipant[];
  readonly everyone: boolean;
  readonly splitMode: VoiceSplitMode;
  readonly splitCount?: number;
  /**
   * When `splitMode === 'units'` and the speaker named specific families
   * ("Sharma family and Patel family"), this holds those names (lowercased) so
   * `buildVoiceSplit` can look them up in `GroupUnits` and expand them to
   * member ids. Absent means "all families".
   */
  readonly familyNames?: readonly string[];
  /** The sentence with the payer, group and split phrases taken out. */
  readonly remainder: string;
  /** Every assumption and doubt, as short codes for the screen to explain. */
  readonly notes: readonly string[];
  /**
   * Someone other than the speaker paid, or the people or the way it divides
   * were named — beyond "I paid, split equally among the group". A group named
   * on its own is not counted: it is where the expense goes, not who owes what.
   */
  readonly hasSocialDetail: boolean;
}

export interface VoiceIntentContext {
  /** Members of the group being spoken into, when it is already known. */
  readonly members?: readonly VoiceNameCandidate[];
  readonly groups?: readonly VoiceGroupCandidate[];
  /** The group the mic was opened inside, used when the sentence names none. */
  readonly currentGroupId?: string | null;
  readonly now?: Date;
  /**
   * The recogniser's other hypotheses for the same utterance, best first (its
   * n-best list without the top one). Names are scored across all of them.
   */
  readonly alternatives?: readonly string[];
  /** This user's confirmed corrections for the group being spoken into. */
  readonly learned?: readonly LearnedName[];
  /**
   * Families (units) defined in the group being spoken into. When present, the
   * parser can recognise "split by family" / "per family" / "family wise" and
   * produce a `units` split mode. Also used to expand a spoken family name
   * ("Sharma family") into all its member ids in `buildVoiceSplit`.
   */
  readonly families?: GroupUnits | null;
}

/** What the reader settled by hand, per heard phrase ({@link nameKey}): member id. */
export type NamePicks = Readonly<Record<string, string>>;

export interface ResolvePeopleOptions {
  readonly learned?: readonly LearnedName[];
  readonly picks?: NamePicks;
}

/** A clear leader exists for the phrase, filled in or only suggested. */
function leads(resolution: NameResolution): boolean {
  return resolution.status === 'resolved' || resolution.status === 'suggested';
}

/* ───────────────────────────── vocabulary ───────────────────────────── */

const CURRENCY_WORDS = new Map<string, string>([
  ['rupees', 'INR'],
  ['rupee', 'INR'],
  ['rupaye', 'INR'],
  ['rupaiye', 'INR'],
  ['rs', 'INR'],
  ['inr', 'INR'],
  ['dollars', 'USD'],
  ['dollar', 'USD'],
  ['usd', 'USD'],
  ['bucks', 'USD'],
  ['dirhams', 'AED'],
  ['dirham', 'AED'],
  ['aed', 'AED'],
  ['pounds', 'GBP'],
  ['pound', 'GBP'],
  ['gbp', 'GBP'],
  ['quid', 'GBP'],
  ['euros', 'EUR'],
  ['euro', 'EUR'],
  ['eur', 'EUR'],
  ['aud', 'AUD'],
  ['cad', 'CAD'],
  ['₹', 'INR'],
  ['$', 'USD'],
  ['€', 'EUR'],
  ['£', 'GBP'],
]);

const SYMBOLS = new Set(['₹', '$', '€', '£']);

/** A spoken currency word or symbol ("dollars", "rs", "€") to its ISO code; null when it is none. */
export function spokenCurrencyWord(word: string): string | null {
  return CURRENCY_WORDS.get(word.toLowerCase()) ?? null;
}

const LEAD_WORDS = new Set([
  'add',
  'expense',
  'new',
  'please',
  'hey',
  'hi',
  'ok',
  'okay',
  'note',
  'log',
  'record',
  'create',
  'enter',
  'book',
  'um',
  'uh',
  'so',
  'listen',
  'actually',
]);

/** Words that can never be part of a person's name when reading a name phrase. */
const NOT_NAME = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'aur',
  'for',
  'in',
  'on',
  'at',
  'to',
  'of',
  'by',
  'with',
  'from',
  'into',
  'under',
  'that',
  'this',
  'it',
  'is',
  'was',
  'were',
  'so',
  'then',
  'but',
  'because',
  'if',
  'when',
  'also',
  'just',
  'only',
  'has',
  'have',
  'had',
  'will',
  'would',
  'add',
  'expense',
  'group',
  'split',
  'equally',
  'evenly',
  'equal',
  'paid',
  'pays',
  'pay',
  'gave',
  'spent',
  'owes',
  'owe',
  'between',
  'among',
  'amongst',
  'each',
  'all',
  'everyone',
  'everybody',
  'rupees',
  'rupee',
  'rs',
  'dollars',
  'dirham',
  'dirhams',
  'today',
  'yesterday',
  'tomorrow',
  'ne',
  'ko',
  'ka',
  'ki',
  'ke',
  'se',
  'mein',
  'liye',
  'saath',
  'sath',
  'beech',
  'diya',
  'di',
  'diye',
  'kiya',
  'hai',
  'tha',
  'thi',
  'barabar',
  'baant',
  'bant',
  'aadha',
  'half',
  'percent',
  'pct',
  'people',
  'persons',
  'ways',
  'both',
  'nothing',
  'full',
  'whole',
  'entire',
  'owed',
  'back',
  'treat',
  'bill',
  'amount',
  'money',
  'total',
  'everything',
  'sab',
  'sabhi',
  'sabko',
  'poora',
  'pura',
  'saara',
  'sara',
  'not',
  'dont',
  'do',
  'did',
  'about',
  'around',
  'last',
  'night',
  'day',
  'ago',
  'before',
  'after',
  'now',
  'again',
  'inr',
  'usd',
  'aed',
  'gbp',
  'eur',
  'cab',
  'dinner',
  'lunch',
  'breakfast',
  'groceries',
  'taxi',
  'food',
  'petrol',
  'fuel',
  'movie',
  'tickets',
  'hotel',
  'rent',
  'coffee',
  'tea',
  'snacks',
]);

const EVERYONE_WORDS = new Set(['everyone', 'everybody', 'all', 'sab', 'sabhi', 'sabko', 'sabke']);

const SEPARATORS = new Set(['and', 'aur', '&', ',', 'plus', '+']);

/** Words that may follow a person's name and start the next part of the sentence. */
const AFTER_PERSON = new Set([
  'paid',
  'pays',
  'pay',
  'split',
  'equally',
  'evenly',
  'each',
  'too',
  'also',
  'only',
  'please',
  'today',
  'yesterday',
  'tonight',
  'kal',
  'aaj',
  'last',
  'this',
  'in',
  'into',
  'to',
  'on',
  'at',
  'from',
  'by',
  'with',
  'ko',
  'ke',
  'ka',
  'ki',
  'se',
  'ne',
  'mein',
  'liye',
  'owes',
  'owe',
  'rs',
]);

const PAY_VERBS = new Set([
  'paid',
  'pays',
  'paying',
  'pay',
  'gave',
  'give',
  'gives',
  'spent',
  'spend',
  'covered',
  'cover',
  'bought',
  'treated',
  'footed',
]);
const PAY_AUX = new Set([
  'has',
  'have',
  'had',
  'just',
  'also',
  'already',
  'will',
  'would',
  'then',
  'ne',
]);
const HINGLISH_PAY_VERBS = new Set([
  'diya',
  'di',
  'diye',
  'kiya',
  'kharch',
  'kharcha',
  'bhara',
  'bhare',
  'bhari',
  'chukaya',
  'pay',
  'paid',
  'kar',
]);

const SPLIT_VERBS = new Set([
  'split',
  'splitting',
  'divide',
  'divided',
  'share',
  'shared',
  'baant',
  'bant',
  'baanto',
  'bantna',
  'baantna',
  'batwara',
]);

const EQUAL_WORDS = new Set(['equally', 'evenly', 'equal', 'barabar', 'barabari']);

const SPLIT_CUE = new Set([
  ...SPLIT_VERBS,
  'owes',
  'owe',
  'between',
  'among',
  'amongst',
  'each',
  'unequally',
  'exact',
  'exactly',
  'shares',
]);

const FULL_WORDS = new Set([
  'full',
  'whole',
  'entire',
  'everything',
  'all',
  'poora',
  'pura',
  'saara',
  'sara',
  'fully',
]);

/** Words dropped from the description. */
const DESCRIPTION_STOP = new Set([
  'for',
  'on',
  'the',
  'a',
  'an',
  'of',
  'in',
  'to',
  'at',
  'ka',
  'ki',
  'ke',
  'ko',
  'ne',
  'se',
  'hai',
  'tha',
  'thi',
  'diya',
  'di',
  'diye',
  'is',
  'was',
  'it',
  'this',
  'that',
  'my',
  'our',
  'some',
  'from',
  'via',
  'into',
  'as',
  'also',
  'just',
  'only',
  'equally',
  'evenly',
  'split',
  'with',
  'by',
  'group',
  'mein',
  'me',
  'i',
  'we',
  'paid',
  'pay',
  'spent',
  'liye',
  'wala',
  'wali',
  'wale',
  'then',
  'please',
  'total',
  'amount',
  'bill',
  'worth',
  'rupees',
  'rupee',
  'rs',
  'between',
  'among',
  'and',
  'aur',
  'plus',
  'today',
  'yesterday',
  'ago',
  'day',
  'days',
  'night',
  'last',
  'about',
  'around',
  'kal',
  'aaj',
  'parso',
  'each',
  'both',
  'everyone',
  'all',
  'do',
  'karo',
  'kar',
  'dena',
  'de',
]);

/* ───────────────────────────── tokens ───────────────────────────── */

function prepare(raw: string): string {
  // Regional number words and a spoken correction are folded first; dates,
  // times, labels and quantities are hidden from the amount at the end ("flight
  // 302 at 7" names no money), so a number is only ever read as money here.
  let text = normaliseSpokenAmounts(foldSpokenAmountWords(normaliseDigits(raw.normalize('NFKC'))));
  text = text
    .toLowerCase()
    .replace(/(\p{L})['’]s\b/gu, '$1')
    .replace(/['’]/g, '')
    // Accept both western (1,000,000) and Indian (1,00,000) grouping. Remove
    // separators only when the complete grouped number is well formed.
    .replace(/\b\d{1,3}(?:,\d{3})+(?!\d)|\b\d{1,3}(?:,\d{2})*,\d{3}(?!\d)/g, (n) =>
      n.replace(/,/g, ''),
    )
    .replace(/(\p{L})-(?=\p{L})/gu, '$1 ')
    // "rs.500", "rs 500" and "₹500" all read as a number then a currency word.
    .replace(/\brs\.?(?=\s*\d)/g, 'rs ')
    .replace(/\s*[.;!?]+(?=\s|$)/g, ' ')
    .replace(/\s*[|/]\s*/g, ' ');
  text = text.replace(
    /(?<![\d,₹$€£])\b\d{10,}\b(?![\d,])/g,
    (digits, offset: number, source: string) => {
      const before = source.slice(Math.max(0, offset - 16), offset);
      const after = source.slice(offset + digits.length, offset + digits.length + 16);
      return /[₹$€£]|(?:\b(?:rupees?|rs|inr|dollars?|usd|euros?|eur|pounds?|gbp)\s*$)/i.test(
        before,
      ) || /^\s*(?:rupees?|rs|inr|dollars?|usd|euros?|eur|pounds?|gbp)\b/i.test(after)
        ? digits
        : '';
    },
  );
  text = text.replace(/\b(19\d{2}|20\d{2}|2100)\b/g, (year, _y, offset: number, source: string) =>
    /\b(?:in|of|since)\s+$/.test(source.slice(Math.max(0, offset - 8), offset)) &&
    !/[₹$€£]|\b(?:rupees?|rs|inr|dollars?|usd|euros?|eur|pounds?|gbp)\b/i.test(source)
      ? ''
      : year,
  );
  // "3 days ago" stays readable: the date words below turn it into a date.
  return maskNonMoneyNumbers(
    text,
    (span, after) =>
      /^\s*days?\s+ago\b/.test(after) || (span.detail === 'identifier' && /^\p{L}/u.test(after)),
  );
}

// A word may carry a group name's bound number: "testing\uE001" (see bindGroupNameNumbers).
const TOKEN_RE =
  /\d+[\p{L}\p{M}][\p{L}\p{M}\p{N}]*|\d+(?:\.\d+)?|[\p{L}\p{M}][\p{L}\p{M}\uE000-\uE009]*|[,:%₹$€£&+]/gu;

function tokenise(text: string): string[] {
  return text.match(TOKEN_RE) ?? [];
}

const isNumber = (token: string | undefined): boolean => token !== undefined && /^\d/.test(token);

/** Words that lead into a name and never are one, so never joined into one. */
const NEVER_PART_OF_A_NAME = new Set([
  'with',
  'for',
  'by',
  'to',
  'from',
  'on',
  'at',
  'of',
  'the',
  'between',
  'among',
  'amongst',
  'is',
  'was',
  'ne',
  'ko',
  'ka',
  'ki',
  'ke',
  'se',
]);

/** Who a phrase means among the group being spoken into. */
type NameFit = (phrase: string) => NameResolution;

/** What a recogniser writes for "paid" after a name: "madhan p 500", "bilal pit 500". */
const MISHEARD_PAID = new Set(['p', 'pid', 'pit', 'peed']);

/** What a recogniser writes for "for" between an amount and a name: "8000 phil madden". */
const MISHEARD_FOR = new Set([
  'full',
  'phil',
  'fill',
  'film',
  'fil',
  'fold',
  'folds',
  'ferry',
  'ferri',
  'fur',
  'far',
  'foe',
  'fo',
  'fore',
  'four',
]);

/** "for" run into the name after an amount: "8000 fipria", "8000 ferranu". */
const GLUED_FOR = /^(for|fer|fir|fur|far|fi|fe|fo|f)(?=[a-z]{3,}$)/;

/**
 * Undo what a recogniser does to a name it doesn't know, when the group says
 * who it must be:
 *
 * - a name split into words — "so neil" for Sunil, "job in" for Jobin, "d pack"
 *   for Deepak, "a run" for Arun — is joined back when neither word is anybody
 *   on its own but the two together are;
 * - "for" heard as "full" between an amount and a name ("8000 full renee");
 * - "paid" heard as "p" or "pit" between a name and an amount.
 */
function repairMisheard(tokens: string[], fit: NameFit | null): string[] {
  if (!fit) return tokens;
  const known = (word: string): boolean => fit(word).status !== 'unresolved';
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i] ?? '';
    const next = tokens[i + 1];
    const splittable = (word: string | undefined): word is string =>
      word !== undefined &&
      /^\p{L}+$/u.test(word) &&
      word.length <= 6 &&
      !SEPARATORS.has(word) &&
      !NEVER_PART_OF_A_NAME.has(word) &&
      !isMeWord(word) &&
      !EVERYONE_WORDS.has(word) &&
      !PAY_VERBS.has(word) &&
      !SPLIT_VERBS.has(word);
    if (
      splittable(token) &&
      splittable(next) &&
      !known(token) &&
      !known(next) &&
      leads(fit(`${token} ${next}`))
    ) {
      out.push(token + next);
      i += 1;
      continue;
    }
    const prev = out[out.length - 1];
    if (MISHEARD_FOR.has(token) && prev !== undefined && isNumber(prev) && next && known(next)) {
      out.push('for');
      continue;
    }
    const glued = GLUED_FOR.exec(token);
    if (glued && prev !== undefined && isNumber(prev) && !known(token)) {
      const rest = token.slice(glued[0].length);
      if (leads(fit(rest))) {
        out.push('for', rest);
        continue;
      }
    }
    if (
      MISHEARD_PAID.has(token) &&
      prev !== undefined &&
      /^\p{L}/u.test(prev) &&
      known(prev) &&
      isNumber(tokens[i + 1])
    ) {
      out.push('paid');
      continue;
    }
    out.push(token);
  }
  return out;
}

/**
 * "8000 for renee" comes back from a recogniser as "8004 renee" (eight thousand
 * plus four) or "80004 renee" (8000 then 4): the "for" became a digit. When the
 * word after such a number is somebody in the group, read it as the round
 * amount and "for" again. A real 8004 before a name is far rarer than this.
 */
function unglueFor(tokens: string[], fit: NameFit | null): string[] {
  if (!fit) return tokens;
  const out: string[] = [];
  tokens.forEach((token, i) => {
    const next = tokens[i + 1];
    const glued = /^[1-9]\d*4$/.test(token) && next !== undefined && /^\p{L}/u.test(next);
    if (!glued || fit(next).status === 'unresolved') {
      out.push(token);
      return;
    }
    const concatenated = token.slice(0, -1);
    const summed = Number(token) - 4;
    // "80004" is 8000 then 4; "8004" and "504" are eight thousand / five hundred plus four.
    if (/[1-9]000$/.test(concatenated)) out.push(concatenated, 'for');
    else if (summed >= 100 && summed % 100 === 0) out.push(String(summed), 'for');
    else out.push(token);
  });
  return out;
}
const isAlpha = (token: string | undefined): boolean =>
  token !== undefined && /^\p{L}/u.test(token);

function localIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function daysBefore(now: Date, days: number): string {
  const copy = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  copy.setDate(copy.getDate() - days);
  return localIso(copy);
}

/* ───────────────────────────── the parser ───────────────────────────── */

type ListKind = 'with' | 'between' | 'for' | 'subject';

interface RawName {
  readonly text: string;
  readonly everyone?: boolean;
  readonly span?: NameSpan;
}

interface SharePair {
  readonly name: string;
  readonly value: number;
  readonly percent: boolean;
}

/** Subgroups as names to listen for, so a number in one ("Room 2") is bound like a group's. */
export function unitCandidates(units: GroupUnits | null | undefined): VoiceGroupCandidate[] {
  return Object.entries(units ?? {}).map(([id, unit]) => ({ id, name: unit.name }));
}

export function parseVoiceIntent(transcript: string, ctx: VoiceIntentContext = {}): VoiceIntent {
  const now = ctx.now ?? new Date();
  const members = ctx.members ?? [];
  const groups = ctx.groups ?? [];
  const memberMode = members.length > 0;
  const learned = ctx.learned ?? [];
  const fitCache = new Map<string, NameResolution>();
  const fit: NameFit | null = memberMode
    ? (phrase) => {
        let found = fitCache.get(phrase);
        if (!found) {
          found = resolveSpokenName(phrase, members, { learned });
          fitCache.set(phrase, found);
        }
        return found;
      }
    : null;
  // A number that is part of a group's or subgroup's name ("testing 1", "Room 2") is never money.
  const bound = bindGroupNameNumbers(transcript, [...groups, ...unitCandidates(ctx.families)]);
  const tok = repairMisheard(unglueFor(tokenise(prepare(bound)), fit), fit);
  const n = tok.length;
  /** The token at `i`, or an empty string past either end. */
  const at = (i: number): string => tok[i] ?? '';
  const used: boolean[] = tok.map(() => false);
  const notes: string[] = [];
  const note = (code: string): void => {
    if (!notes.includes(code)) notes.push(code);
  };
  const mark = (from: number, to: number = from + 1): void => {
    for (let i = Math.max(0, from); i < Math.min(n, to); i += 1) used[i] = true;
  };
  const free = (i: number): boolean => i >= 0 && i < n && !used[i];

  /** A token that can be (part of) a person's name. */
  const nameLike = (i: number): boolean => {
    const t = at(i);
    if (!free(i) || !isAlpha(t)) return false;
    if (isMeWord(t) || EVERYONE_WORDS.has(t)) return true;
    if (t.length < 2) return false;
    return !NOT_NAME.has(t);
  };
  /** Does this phrase point at somebody the group actually has? */
  const knownName = (phrase: string): boolean => {
    if (isMeWord(phrase)) return true;
    return fit !== null && fit(phrase).status !== 'unresolved';
  };

  // Lead-in fillers ("add expense", "hey") leave the sentence untouched.
  for (let i = 0; i < n && LEAD_WORDS.has(at(i)); i += 1) mark(i);

  /* ── payer ── */

  let payerRaw: string | null = null;
  let payerExplicit = false;
  let transfer = false;

  /** Name tokens ending just before `end`, as far back as they go (up to three). */
  const subjectBefore = (end: number): { start: number; text: string } | null => {
    let start = end;
    while (start > 0 && end - start < 3 && nameLike(start - 1)) start -= 1;
    if (start === end) return null;
    // Members known: drop leading words that are not any member's name, so
    // "dinner vivek paid" reads "vivek".
    if (memberMode) {
      while (start < end - 1 && !knownName(tok.slice(start, end).join(' '))) start += 1;
    }
    return { start, text: tok.slice(start, end).join(' ') };
  };

  /** "arjun and meera" going backwards from `end`, as one name list. */
  const listBefore = (end: number): { start: number; names: string[] } | null => {
    const names: string[] = [];
    let cursor = end;
    let start = end;
    for (;;) {
      const phrase = subjectBefore(cursor);
      if (!phrase) break;
      names.unshift(phrase.text);
      start = phrase.start;
      let sep = phrase.start - 1;
      if (sep >= 0 && free(sep) && SEPARATORS.has(at(sep))) {
        while (sep > 0 && free(sep - 1) && SEPARATORS.has(at(sep - 1))) sep -= 1;
        cursor = sep;
        if (!nameLike(cursor - 1)) break;
        continue;
      }
      break;
    }
    return names.length > 0 ? { start, names } : null;
  };

  // "vivek ne 500 diya" — the Hindi subject marker.
  const neIdx = tok.findIndex((t, i) => t === 'ne' && free(i) && i > 0);
  if (neIdx > 0) {
    const subject = listBefore(neIdx);
    if (subject) {
      // "arjun ne mujhe 500 diya" is money handed to me, not an expense.
      const after = tok.slice(neIdx + 1, neIdx + 5);
      if (after.some((t) => t === 'mujhe' || t === 'mujhko' || t === 'mera')) transfer = true;
      else {
        payerRaw = subject.names.join(' and ');
        payerExplicit = true;
        if (subject.names.length > 1) note('multiple_payers');
        mark(subject.start, neIdx + 1);
        for (let j = neIdx + 1; j < Math.min(n, neIdx + 8); j += 1) {
          if (HINGLISH_PAY_VERBS.has(at(j)) && free(j)) {
            mark(j);
            if (at(j + 1) === 'kiya' && free(j + 1)) mark(j + 1);
            break;
          }
          if (isNumber(at(j)) && at(j + 1) === 'ka') break;
        }
      }
    }
  }

  // "paid by vivek" / "payment by vivek" / "paid by me"
  if (payerRaw === null && !transfer) {
    for (let i = 0; i < n - 2; i += 1) {
      if (!free(i) || !(at(i) === 'paid' || at(i) === 'payment' || at(i) === 'paying')) continue;
      let by = i + 1;
      while (by < n && by < i + 4 && at(by) !== 'by' && !isNumber(at(by)) && at(by) !== 'for')
        by += 1;
      if (at(by) !== 'by' || !free(by)) continue;
      const names: string[] = [];
      let j = by + 1;
      for (;;) {
        let end = j;
        while (end < n && end < j + 3 && nameLike(end)) end += 1;
        if (end === j) break;
        names.push(tok.slice(j, end).join(' '));
        j = end;
        if (j < n && free(j) && SEPARATORS.has(at(j)) && nameLike(j + 1)) j += 1;
        else break;
      }
      if (names.length === 0) continue;
      payerRaw = names.join(' and ');
      payerExplicit = true;
      if (names.length > 1) note('multiple_payers');
      mark(i, j);
      break;
    }
  }

  // "vivek paid 500", "i spent 300", "vivek gave 500 for dinner"
  if (payerRaw === null && !transfer) {
    for (let v = 0; v < n; v += 1) {
      if (!free(v) || !PAY_VERBS.has(at(v))) continue;
      const verb = at(v);
      const next = at(v + 1);
      if (verb === 'gave' || verb === 'give' || verb === 'gives') {
        // "gave 500" is a payer; "gave me 500" / "gave arjun 500" hands money over.
        const money =
          isNumber(next) || SYMBOLS.has(next ?? '') || next === 'rs' || next === 'rupees';
        if (!money) {
          if (next === 'me' || next === 'us' || (isAlpha(next) && isNumber(at(v + 2))))
            transfer = true;
          continue;
        }
      }
      if ((verb === 'paid' || verb === 'pays') && (next === 'me' || next === 'back')) {
        transfer = true;
        continue;
      }
      let end = v;
      while (end > 0 && free(end - 1) && (PAY_AUX.has(at(end - 1)) || at(end - 1) === ','))
        end -= 1;
      const subject = listBefore(end);
      if (!subject) {
        // "paid 500 for dinner" — nobody named, so the speaker paid.
        if (verb === 'paid' || verb === 'spent' || verb === 'covered') {
          mark(v);
          note('payer_default_me');
        }
        break;
      }
      // "split 2400 between me ravi and priya, ravi paid": a closing "<name> paid"
      // after a split list names one payer; the names before it are the sharers.
      const last = subjectBefore(end);
      const closing =
        v === n - 1 &&
        subject.names.length > 1 &&
        last !== null &&
        tok
          .slice(0, subject.start)
          .some((t) => ['between', 'among', 'amongst', 'with'].includes(t));
      if (closing && last) {
        payerRaw = last.text;
        payerExplicit = true;
        let from = last.start;
        while (from > 0 && free(from - 1) && SEPARATORS.has(at(from - 1))) from -= 1;
        mark(from, v + 1);
        break;
      }
      payerRaw = subject.names.join(' and ');
      payerExplicit = true;
      if (subject.names.length > 1) note('multiple_payers');
      mark(subject.start, v + 1);
      break;
    }
  }
  if (transfer) note('looks_like_transfer');

  /* ── group ── */

  let groupHint: VoiceGroupHint | undefined;
  const resolveGroup = createSpokenGroupResolver(groups);
  const groupWord = (t: string): boolean => /\p{L}/u.test(t);

  // Span trials keep real description words outside the consumed group phrase.
  const hintFrom = (phrase: string, resolution: GroupResolution): VoiceGroupHint => {
    if (resolution.status === 'resolved')
      return { name: resolution.name || phrase, groupId: resolution.id, status: 'resolved' };
    if (resolution.status === 'ambiguous')
      return { name: phrase, status: 'ambiguous', candidates: resolution.candidates };
    return { name: phrase, status: 'unresolved' };
  };

  const GROUP_LEFT_STOP = new Set([
    'in',
    'to',
    'into',
    'under',
    'for',
    'on',
    'at',
    'the',
    'a',
    'an',
    'my',
    'our',
    'ke',
    'ka',
    'ki',
    'wale',
    'wala',
    'wali',
    'mein',
    'me',
    'paid',
    'pay',
    'with',
    'split',
    'and',
    'aur',
    'by',
    'from',
    ',',
    ':',
    'ne',
    'diya',
    'of',
    'new',
    'this',
    'that',
    'called',
    'named',
    // "the latest group", "this group": a pointer, not a name.
    'latest',
    'last',
    'recent',
    'current',
    'active',
    'previous',
    'prev',
    'most',
  ]);
  const GROUP_PREPS = new Set(['in', 'to', 'into', 'under', 'for', 'on', 'at', 'inside']);
  const RIGHT_STOP = new Set([
    'for',
    'split',
    'paid',
    'pay',
    'with',
    'and',
    'aur',
    'mein',
    'me',
    'ke',
    'ka',
    'ki',
    'ko',
    'ne',
    'equally',
    'evenly',
    'between',
    'among',
    'on',
    'in',
    'to',
    ',',
    'today',
    'yesterday',
    'by',
    'at',
  ]);

  // "goa trip: dinner 500" — a name and a colon up front.
  const colon = tok.indexOf(':');
  if (colon > 0 && colon <= 5 && tok.slice(0, colon).every((t, i) => free(i) && isAlpha(t))) {
    const phrase = tok.slice(0, colon).join(' ');
    const resolution = resolveGroup(phrase, false);
    if (groups.length === 0 || resolution.status !== 'unresolved') {
      groupHint = hintFrom(phrase, resolution);
      mark(0, colon + 1);
    }
  }

  // "in goa trip group", "goa trip group mein", "to group goa trip"
  for (let g = 0; g < n && !groupHint; g += 1) {
    if (!free(g) || at(g) !== 'group') continue;
    let left = g;
    // "trip to group" may be "Trip 2 group": a number heard as "to"/"for", right
    // before "group", is part of the name — but only if a group ends in that number.
    const heardNumber = (word: string): boolean => {
      const digits = numberHomophone(word);
      return digits !== undefined && groupEndsInNumber(groups, digits);
    };
    while (
      left > 0 &&
      g - left < 4 &&
      free(left - 1) &&
      isAlpha(at(left - 1)) &&
      (!GROUP_LEFT_STOP.has(at(left - 1)) ||
        (left === g &&
          left >= 2 &&
          heardNumber(at(left - 1)) &&
          !GROUP_LEFT_STOP.has(at(left - 2))))
    )
      left -= 1;
    let phrase = tok.slice(left, g).join(' ');
    let from = left;
    let to = g + 1;
    if (!phrase) {
      // "in group goa trip": the name follows the word.
      let right = g + 1;
      while (
        right < n &&
        right - g <= 4 &&
        free(right) &&
        !RIGHT_STOP.has(at(right)) &&
        !isNumber(at(right))
      )
        right += 1;
      if (right === g + 1) continue;
      // Try the longest run first, then shorter ones — the rest is the description.
      let chosen = right;
      if (groups.length > 0) {
        for (let r = right; r > g + 1; r -= 1) {
          if (resolveGroup(tok.slice(g + 1, r).join(' '), false).status !== 'unresolved') {
            chosen = r;
            break;
          }
        }
      }
      phrase = tok.slice(g + 1, chosen).join(' ');
      to = chosen;
      from = g;
    } else if (groups.length > 0) {
      // Longest suffix of the left words that names a group ("my goa trip" → "goa trip").
      for (let l = left; l < g; l += 1) {
        if (resolveGroup(tok.slice(l, g).join(' '), false).status !== 'unresolved') {
          left = l;
          break;
        }
      }
      from = left;
      phrase = tok.slice(left, g).join(' ');
    }
    groupHint = hintFrom(phrase, resolveGroup(phrase, false));
    // The preposition and Hinglish "mein" around it go too.
    if (from > 0 && free(from - 1) && GROUP_PREPS.has(at(from - 1))) from -= 1;
    if (from > 0 && free(from - 1) && (at(from - 1) === 'ke' || at(from - 1) === 'wale')) from -= 1;
    if ((at(to) === 'mein' || at(to) === 'me') && free(to)) to += 1;
    mark(from, to);
  }

  // "in goa trip" with no "group" — only when it really is one of this person's groups.
  if (!groupHint && groups.length > 0) {
    for (let p = 0; p < n - 1 && !groupHint; p += 1) {
      if (!free(p) || !GROUP_PREPS.has(at(p))) continue;
      const strong =
        at(p) === 'in' ||
        at(p) === 'to' ||
        at(p) === 'into' ||
        at(p) === 'under' ||
        at(p) === 'inside';
      let end = p + 1;
      while (end < n && end - p <= 4 && free(end) && groupWord(at(end)) && !RIGHT_STOP.has(at(end)))
        end += 1;
      for (let r = end; r > p + 1; r -= 1) {
        const phrase = tok.slice(p + 1, r).join(' ');
        const resolution = resolveGroup(phrase, false);
        if (resolution.status === 'unresolved') continue;
        // A one-word expense category after 'for' is description even if a group shares it.
        if (!strong && /^(dinner|rent|lunch|petrol|tea|coffee|snacks|groceries)$/.test(phrase))
          continue;
        // Weak prepositions also lead descriptions; a fuzzy group needs an anchor.
        if (
          !strong &&
          !(resolution.status === 'resolved' && resolution.exact) &&
          !resolution.distinctiveAnchor
        )
          continue;
        // A weak routing phrase may also name a person. Ask instead of assigning.
        if (knownName(phrase)) {
          groupHint = hintFrom(
            phrase,
            resolution.status === 'resolved'
              ? { status: 'ambiguous', candidates: groups.filter((g) => g.id === resolution.id) }
              : resolution,
          );
          break;
        }
        groupHint = hintFrom(phrase, resolution);
        let to = r;
        if ((at(to) === 'mein' || at(to) === 'me') && free(to) && at(to) !== 'me') to += 1;
        mark(p, to);
        break;
      }
    }
  }

  // "500 for food testing1": a group's full numbered name, bound before reading
  // (bindGroupNameNumbers), names the group wherever it stands — as the
  // single-expense reader already finds it.
  for (let g = 0; g < n && !groupHint; g += 1) {
    if (!free(g) || !/[-]/u.test(at(g))) continue;
    for (let l = Math.max(0, g - 4); l <= g; l += 1) {
      if (!tok.slice(l, g + 1).every((_t, i) => free(l + i) && isAlpha(at(l + i)))) continue;
      const phrase = tok.slice(l, g + 1).join(' ');
      const resolution = resolveGroup(phrase, false);
      if (resolution.status !== 'resolved' || !resolution.exact) continue;
      groupHint = hintFrom(phrase, resolution);
      mark(l > 0 && free(l - 1) && GROUP_PREPS.has(at(l - 1)) ? l - 1 : l, g + 1);
      break;
    }
  }

  /* ── people and how it splits ── */

  const lists: { kind: ListKind; names: RawName[]; span: NameSpan }[] = [];
  let everyone = false;
  let splitMode: VoiceSplitMode = 'equal';
  let fullOnNames: RawName[] | null = null;
  /** Family names as spoken, when the sentence names specific families. */
  let spokenFamilyNames: string[] | undefined;

  /* ── family split detection ── */

  const hasFamilies =
    ctx.families !== null && ctx.families !== undefined && Object.keys(ctx.families).length > 0;

  /**
   * Phrases that mean "split across families as units". Checked before the
   * normal name-list scanning so they are consumed first.
   *
   * English:  "split by subgroup", "split by family", "per family", "family wise", "familywise",
   *           "between the families", "among families", "split between families"
   * Hindi:    "family ke hisab se", "parivaar ke anusaar"
   * Tamil:    "kudumba vaariyaaga", "kudumba vaari"
   */
  const FAMILY_WORDS = new Set([
    'family',
    'families',
    'subgroup',
    'subgroups',
    'parivaar',
    'kudumba',
    'kutumba',
  ]);
  const FAMILY_WISE_WORDS = new Set(['wise', 'wari', 'vaariyaaga', 'vaari', 'anusaar']);
  const FAMILY_BY_PREPS = new Set(['by', 'per', 'ke', 'hisab', 'se', 'wari', 'vari']);

  /** The group's subgroups, by the words of their names: "Blue Room" is "blue room". */
  const unitByWords = new Map(
    Object.values(ctx.families ?? {})
      .map((unit) => [groupNameWords(unit.name).join(' '), unit.name.toLowerCase()] as const)
      .filter(([words]) => words !== ''),
  );
  const longestUnit = Math.max(0, ...[...unitByWords.keys()].map((key) => key.split(' ').length));
  const unitAt = (from: number, to: number): string | undefined =>
    tok.slice(from, to).every((_t, k) => free(from + k))
      ? unitByWords.get(groupNameWords(tok.slice(from, to).join(' ')).join(' '))
      : undefined;

  // Subgroups said by name, on either side of the word: "Blue Room subgroup", "between subgroup
  // Sharma and subgroup Patel", "subgroups Sharma and Patel". Read before the generic phrases
  // below, which mean every subgroup and would bring in people nobody named.
  const named: { name: string; from: number; to: number; known: boolean }[] = [];
  const isBetween = (i: number): boolean => ['between', 'among', 'amongst'].includes(at(i));
  for (let i = 0; hasFamilies && i < n; i += 1) {
    const plural = at(i) === 'families' || at(i) === 'subgroups';
    if (!free(i) || !(plural || at(i) === 'family' || at(i) === 'subgroup')) continue;
    const start = named.at(-1)?.to ?? 0;
    let before = Math.max(start, i - longestUnit);
    while (before < i && !unitAt(before, i)) before += 1;
    if (before < i) {
      named.push({ name: unitAt(before, i) ?? '', from: before, to: i + 1, known: true });
      continue;
    }
    // "… Sharma and Patel subgroup": the name was already read, this is only its word.
    if (i > 0 && i === start) {
      named.push({ ...named[named.length - 1]!, from: i, to: i + 1 });
      continue;
    }
    let from = i;
    let next = i + 1;
    for (;;) {
      let end = Math.min(n, next + longestUnit);
      while (end > next && !unitAt(next, end)) end -= 1;
      if (end === next) break;
      // "split by family room rent" is a note about a room, not the subgroup Room.
      const runsOn =
        free(end) &&
        isAlpha(at(end)) &&
        !SEPARATORS.has(at(end)) &&
        !NEVER_PART_OF_A_NAME.has(at(end));
      if ((at(i - 1) === 'by' || at(i - 1) === 'per') && runsOn) break;
      named.push({ name: unitAt(next, end) ?? '', from, to: end, known: true });
      from = end;
      next = end;
      while (free(next) && SEPARATORS.has(at(next))) next += 1;
      if (next === end) break;
    }
    if (from > i || plural) continue;
    // A name this group does not have still counts, so the split stops and asks who was meant.
    const stranger = nameLike(i + 1) && !knownName(at(i + 1));
    if (
      stranger &&
      ((isBetween(i - 1) && SEPARATORS.has(at(i + 2))) ||
        (named.length > 0 && SEPARATORS.has(at(i - 1))))
    )
      named.push({ name: at(i + 1), from: i, to: i + 2, known: true });
    else if (i > start && nameLike(i - 1))
      named.push({ name: at(i - 1), from: i - 1, to: i + 1, known: false });
  }
  /** Takes the named subgroups, with the words that only join them. */
  const takeNamed = (): void => {
    spokenFamilyNames = [...new Set(named.map(({ name }) => name))];
    for (const { from, to } of named) {
      mark(from, to);
      if (free(to) && (at(to) === 'and' || at(to) === 'aur')) mark(to);
    }
  };

  // Scan for generic "split by family" / "per family" / "family wise" phrases.
  let detectedFamilySplit = named.some(({ known }) => known);
  if (detectedFamilySplit) takeNamed();
  for (let i = 0; i < n && !detectedFamilySplit; i += 1) {
    if (!free(i)) continue;
    const t = at(i);
    if (FAMILY_WORDS.has(t)) {
      // "family wise", "family wari", "families wise"
      if (free(i + 1) && FAMILY_WISE_WORDS.has(at(i + 1))) {
        mark(i, i + 2);
        detectedFamilySplit = true;
        break;
      }
      // "per family" — the word before is a preposition
      if (i > 0 && free(i - 1) && (at(i - 1) === 'per' || at(i - 1) === 'by')) {
        mark(i - 1, i + 1);
        detectedFamilySplit = true;
        break;
      }
      // "between the families", "among families", "among the families"
      if (i > 0) {
        let p = i - 1;
        if (free(p) && (at(p) === 'the' || at(p) === 'all')) p -= 1;
        if (
          p >= 0 &&
          free(p) &&
          (at(p) === 'between' || at(p) === 'among' || at(p) === 'amongst')
        ) {
          mark(p, i + 1);
          detectedFamilySplit = true;
          break;
        }
      }
      // "family ke hisab se" (Hindi)
      if (free(i + 1) && FAMILY_BY_PREPS.has(at(i + 1))) {
        let end = i + 2;
        while (end < n && free(end) && FAMILY_BY_PREPS.has(at(end))) end += 1;
        mark(i, end);
        detectedFamilySplit = true;
        break;
      }
      // bare "family" or "families" alone (e.g. after "split" verb already consumed)
      if (i > 0 && ['split', 'per', 'between', 'wise', 'divide', 'share'].includes(at(i - 1))) {
        // A consumed payer verb such as "paid" is not a split cue.
        mark(i);
        detectedFamilySplit = true;
        break;
      }
    }
  }

  // "Jones family" when the group has no such subgroup: kept as said, so the split asks who it is.
  if (!detectedFamilySplit && named.length > 0) {
    detectedFamilySplit = true;
    takeNamed();
  }

  if (detectedFamilySplit) {
    splitMode = hasFamilies ? 'units' : 'equal';
    if (!hasFamilies) note('no_families_fallback');
  }

  /** One name phrase going forward, or null. `strict` means it must be somebody known. */
  const phraseAt = (i: number, strict: boolean): { text: string; end: number } | null => {
    if (!nameLike(i)) return null;
    if (EVERYONE_WORDS.has(at(i))) return { text: at(i), end: i + 1 };
    if (memberMode && !isMeWord(at(i)) && nameLike(i + 1) && !EVERYONE_WORDS.has(at(i + 1))) {
      const two = `${at(i)} ${at(i + 1)}`;
      if (fit && leads(fit(two)) && !isMeWord(at(i + 1))) return { text: two, end: i + 2 };
    }
    if (strict && !knownName(at(i))) return null;
    return { text: at(i), end: i + 1 };
  };

  /**
   * What may follow a person in a weak slot: the end, a number or currency, a
   * separator, a date word, a split word or a preposition that starts the next
   * part ("for ravi in goa trip"). A second "for" ("for ravi for dinner") only
   * after a name filled in outright, not one that merely sounds like somebody.
   */
  const endsPersonPhrase = (i: number, names: readonly RawName[]): boolean => {
    const next = at(i);
    if (i >= n || !isAlpha(next)) return true;
    if (isMeWord(next) || EVERYONE_WORDS.has(next) || CURRENCY_WORDS.has(next)) return true;
    if (AFTER_PERSON.has(next) || SEPARATORS.has(next)) return true;
    if (next === 'for')
      return names.every(
        (name) =>
          name.everyone === true ||
          isMeWord(name.text) ||
          (memberMode &&
            resolveSpokenName(name.text, members, { learned, span: 'weak' }).status === 'resolved'),
      );
    return false;
  };

  /**
   * "arjun and meera and me" going forward; stops at the first thing that is not a name.
   * `weak` is a slot a description fits too ("for …", a bare "with …"): there
   * the names must end the phrase, or the words are a description that merely
   * sounds like somebody — "for rainy day taxi", "for a nice dinner".
   */
  const listAfter = (
    start: number,
    strict: boolean,
    weak = false,
  ): { names: RawName[]; end: number } | null => {
    const names: RawName[] = [];
    let i = start;
    for (;;) {
      const phrase = phraseAt(i, strict);
      if (!phrase) break;
      names.push({ text: phrase.text, everyone: EVERYONE_WORDS.has(phrase.text) });
      i = phrase.end;
      // "arjun ko" / "arjun ke" — Hindi markers hang off a name, unless "ke saath" follows.
      if (
        free(i) &&
        (at(i) === 'ko' || at(i) === 'ke') &&
        at(i + 1) !== 'saath' &&
        at(i + 1) !== 'sath' &&
        at(i + 1) !== 'liye' &&
        at(i + 1) !== 'beech'
      )
        i += 1;
      let j = i;
      while (j < n && free(j) && SEPARATORS.has(at(j))) j += 1;
      if (j > i && nameLike(j)) i = j;
      // Speech has no commas: "between me ravi and priya" runs "me" straight into a member.
      else if (
        (strict || (memberMode && isMeWord(phrase.text))) &&
        nameLike(i) &&
        !isMeWord(at(i)) &&
        knownName(at(i))
      )
        continue;
      else break;
    }
    // "for rose flowers" is a description, not a person: a weak list must not
    // run straight into another word that could be a name.
    if (strict && nameLike(i) && !isMeWord(at(i)) && !EVERYONE_WORDS.has(at(i))) return null;
    if (weak && !endsPersonPhrase(i, names)) return null;
    return names.length > 0 ? { names, end: i } : null;
  };

  const hasCue = tok.some((t, i) => free(i) && SPLIT_CUE.has(t));

  // "everyone" / "all of us"
  for (let e = 0; e < n; e += 1) {
    if (!free(e) || !EVERYONE_WORDS.has(at(e))) continue;
    if (at(e) === 'all' && at(e - 1) === 'on') continue;
    if (at(e) === 'all' && FULL_WORDS.has(at(e)) && (at(e + 1) === 'on' || at(e + 1) === 'for'))
      continue;
    everyone = true;
    mark(e);
    // Hinglish "sab me baant do": the postposition belongs to "everyone", not to "me".
    if (
      (at(e + 1) === 'me' || at(e + 1) === 'mein' || at(e + 1) === 'ke' || at(e + 1) === 'ko') &&
      free(e + 1)
    )
      mark(e + 1);
    if (at(e) === 'all' && at(e + 1) === 'of' && (at(e + 2) === 'us' || at(e + 2) === 'them'))
      mark(e + 1, e + 3);
    if (
      (at(e - 1) === 'for' ||
        at(e - 1) === 'among' ||
        at(e - 1) === 'between' ||
        at(e - 1) === 'with') &&
      free(e - 1)
    )
      mark(e - 1);
  }
  if (lists.some((l) => l.names.some((name) => name.everyone))) everyone = true;

  // "split with a and b", "split it between a, b and me", "split 500 among everyone"
  for (let s = 0; s < n; s += 1) {
    if (!free(s) || !SPLIT_VERBS.has(at(s))) continue;
    let c = s + 1;
    while (c < n && c - s <= 6 && !['with', 'between', 'among', 'amongst'].includes(at(c))) {
      if (SEPARATORS.has(at(c)) && !isNumber(at(c + 1))) break;
      c += 1;
    }
    if (c >= n || !['with', 'between', 'among', 'amongst'].includes(at(c))) continue;
    // "split among 3 people" names nobody.
    if (isNumber(at(c + 1)) && /^(people|persons|ppl|ways|folks|heads)$/.test(at(c + 2) ?? ''))
      continue;
    const list = listAfter(c + 1, false);
    if (!list) continue;
    lists.push({
      kind: at(c) === 'with' ? 'with' : 'between',
      names: [...list.names],
      span: 'strong',
    });
    mark(s, s + 1);
    mark(c, list.end);
    break;
  }

  // "between a, b and me" without the word split
  if (lists.length === 0) {
    for (let c = 0; c < n; c += 1) {
      if (!free(c) || !(at(c) === 'between' || at(c) === 'among' || at(c) === 'amongst')) continue;
      if (isNumber(at(c + 1))) continue;
      const list = listAfter(c + 1, memberMode);
      if (!list) continue;
      lists.push({ kind: 'between', names: [...list.names], span: 'strong' });
      mark(c, list.end);
      break;
    }
  }

  // Hinglish: "arjun aur meera ke saath split", "arjun aur meera ke beech", "... mein baant do"
  if (lists.length === 0) {
    for (let k = 1; k < n - 1; k += 1) {
      const saath = (at(k + 1) === 'saath' || at(k + 1) === 'sath') && at(k) === 'ke';
      const beech = at(k + 1) === 'beech' && at(k) === 'ke';
      const mein =
        at(k) === 'mein' &&
        tok.slice(k + 1, k + 4).some((t) => SPLIT_VERBS.has(t) || EQUAL_WORDS.has(t));
      if (!(saath || beech || mein) || !free(k)) continue;
      const list = listBefore(k);
      if (!list) continue;
      lists.push({
        kind: saath ? 'with' : 'between',
        names: list.names.map((text) => ({ text })),
        span: 'strong',
      });
      mark(list.start, k + (mein ? 1 : 2));
      break;
    }
  }

  // "for arjun and meera" — only when they really are people in the group.
  if (lists.length === 0 && memberMode) {
    for (let f = 0; f < n; f += 1) {
      if (!free(f) || at(f) !== 'for') continue;
      const list = listAfter(f + 1, true, true);
      if (!list) continue;
      lists.push({ kind: 'for', names: [...list.names], span: 'weak' });
      mark(f, list.end);
      break;
    }
  }

  // "bare with": "dinner with arjun and meera 500" — only for known people.
  if (lists.length === 0 && memberMode) {
    for (let w = 0; w < n; w += 1) {
      if (!free(w) || at(w) !== 'with') continue;
      const list = listAfter(w + 1, true, true);
      if (!list) continue;
      lists.push({ kind: 'with', names: [...list.names], span: 'weak' });
      mark(w, list.end);
      break;
    }
  }

  // "vivek and renee split 500 equally" — the people come before the verb.
  if (lists.length === 0) {
    for (let s = 1; s < n; s += 1) {
      if (!free(s) || !SPLIT_VERBS.has(at(s))) continue;
      const list = listBefore(s);
      if (!list) continue;
      // Not a description ("dinner split 500 …") unless the words are people.
      const joined = list.names.length >= 2;
      const known = list.names.every((name) => knownName(name));
      if (memberMode ? !known : !(joined && list.start === 0)) continue;
      if (!memberMode && list.start !== 0) continue;
      lists.push({ kind: 'subject', names: list.names.map((text) => ({ text })), span: 'strong' });
      mark(list.start, s + 1);
      break;
    }
  }

  // Remaining split verbs ("split 500 equally", "split it") carry no one.
  for (let s = 0; s < n; s += 1) if (free(s) && SPLIT_VERBS.has(at(s))) mark(s);

  // Equal-split words.
  for (let i = 0; i < n; i += 1) {
    if (free(i) && EQUAL_WORDS.has(at(i))) {
      mark(i);
      continue;
    }
    const pair =
      free(i) &&
      free(i + 1) &&
      ((at(i) === 'half' && at(i + 1) === 'half') ||
        (at(i) === 'aadha' && at(i + 1) === 'aadha') ||
        (at(i) === 'fifty' && at(i + 1) === 'fifty') ||
        (at(i) === '50' && at(i + 1) === '50'));
    if (pair) mark(i, i + 2);
  }

  // Full amount on one person.
  const owesFull = (): void => {
    for (let i = 0; i < n; i += 1) {
      // "i owe nothing" / "i dont owe anything" — the speaker's share is zero.
      if (
        free(i) &&
        isMeWord(at(i)) &&
        (at(i + 1) === 'owe' || at(i + 1) === 'owes') &&
        (at(i + 2) === 'nothing' || at(i + 2) === 'zero' || at(i + 2) === 'no')
      ) {
        mark(i, i + 3);
        fullOnNames = fullOnNames ?? [];
        note('speaker_owes_nothing');
        return;
      }
      if (
        free(i) &&
        isMeWord(at(i)) &&
        (at(i + 1) === 'dont' || at(i + 1) === 'do') &&
        (at(i + 2) === 'owe' || (at(i + 2) === 'not' && at(i + 3) === 'owe'))
      ) {
        const end = at(i + 2) === 'owe' ? i + 3 : i + 4;
        mark(i, end + (at(end) === 'anything' || at(end) === 'any' ? 1 : 0));
        fullOnNames = fullOnNames ?? [];
        note('speaker_owes_nothing');
        return;
      }
    }
    for (let i = 1; i < n; i += 1) {
      // "arjun owes full", "arjun owes the whole amount", "arjun owes everything"
      if (free(i) && (at(i) === 'owes' || at(i) === 'owe')) {
        let j = i + 1;
        if (at(j) === 'me' || at(j) === 'us') j += 1;
        if (at(j) === 'the' || at(j) === 'it') j += 1;
        if (FULL_WORDS.has(at(j) ?? '')) {
          const subject = subjectBefore(i);
          if (!subject || isMeWord(subject.text)) continue;
          fullOnNames = [{ text: subject.text }];
          let end = j + 1;
          if (at(end) === 'of') end += 1;
          if (at(end) === 'it' || at(end) === 'amount') end += 1;
          mark(subject.start, end);
          return;
        }
      }
    }
    for (let i = 0; i < n; i += 1) {
      // "full amount on arjun", "all on arjun", "put it all on arjun", "charge it to arjun"
      if (!free(i) || !FULL_WORDS.has(at(i))) continue;
      let j = i + 1;
      if (at(j) === 'amount') j += 1;
      if (at(j) === 'of') j += 1;
      if (at(j) === 'it') j += 1;
      if (at(j) !== 'on' && at(j) !== 'to' && at(j) !== 'for') continue;
      const phrase = phraseAt(j + 1, false);
      if (!phrase) continue;
      fullOnNames = [{ text: phrase.text }];
      let start = i;
      if (at(start - 1) === 'it') start -= 1;
      if (at(start - 1) === 'put' || at(start - 1) === 'charge') start -= 1;
      mark(start, phrase.end);
      return;
    }
    for (let i = 0; i < n; i += 1) {
      // "arjun ko poora" (Hinglish): all of it on Arjun
      if (free(i) && at(i) === 'ko' && FULL_WORDS.has(at(i + 1) ?? '') && nameLike(i - 1)) {
        fullOnNames = [{ text: at(i - 1) }];
        mark(i - 1, i + 2);
        return;
      }
    }
  };
  owesFull();

  // Exact amounts and percentages: "arjun 300 meera 200", "arjun 60 percent meera 40".
  const pairs: SharePair[] = [];
  if (fullOnNames === null) {
    const OWE_SKIP = new Set([
      'owes',
      'owe',
      'pays',
      'pay',
      'ko',
      'will',
      'is',
      'has',
      'gets',
      'get',
      'takes',
      'take',
      ':',
      '=',
      'at',
    ]);
    const CCY = new Set([...CURRENCY_WORDS.keys()]);
    const accepted = (name: string): boolean =>
      memberMode ? knownName(name) : hasCue && !EVERYONE_WORDS.has(name);
    const taken: [number, number][] = [];
    for (let i = 0; i < n; i += 1) {
      if (!nameLike(i)) continue;
      // name [owes] NUM [rupees|%|percent]
      let j = i + 1;
      while (j < n && free(j) && OWE_SKIP.has(at(j))) j += 1;
      if (!(free(j) && isNumber(at(j)))) continue;
      let end = j + 1;
      let percent = false;
      if (free(end) && (at(end) === '%' || at(end) === 'percent' || at(end) === 'pct')) {
        percent = true;
        end += 1;
      } else if (free(end) && CCY.has(at(end))) end += 1;
      if (!accepted(at(i))) continue;
      pairs.push({ name: at(i), value: Number(at(j)), percent });
      taken.push([i, end]);
      i = end - 1;
    }
    // NUM [rupees] for|to|ko NAME  ("300 for arjun 200 for meera")
    if (pairs.length < 2) {
      // Keep a lone "alice owes 300" when this reading finds nothing either.
      const loneBefore = [...pairs];
      const loneTaken = [...taken];
      pairs.length = 0;
      taken.length = 0;
      for (let i = 0; i < n; i += 1) {
        if (!(free(i) && isNumber(at(i)))) continue;
        let j = i + 1;
        let percent = false;
        if (free(j) && (at(j) === '%' || at(j) === 'percent')) {
          percent = true;
          j += 1;
        } else if (free(j) && CCY.has(at(j))) j += 1;
        if (!(free(j) && (at(j) === 'for' || at(j) === 'to' || at(j) === 'ko' || at(j) === 'by')))
          continue;
        if (!nameLike(j + 1) || !accepted(at(j + 1))) continue;
        pairs.push({ name: at(j + 1), value: Number(at(i)), percent });
        taken.push([i, j + 2]);
        i = j + 1;
      }
      if (pairs.length === 0) {
        pairs.push(...loneBefore);
        taken.push(...loneTaken);
      }
    }
    const lone =
      pairs.length === 1 && tok.some((t, i) => !used[i] && (t === 'owes' || t === 'owe'));
    if (pairs.length >= 2 || (lone && memberMode)) for (const [a, b] of taken) mark(a, b);
    else pairs.length = 0;
  }

  /* ── amount, currency, date, description ── */

  // "split 3 ways" / "between 4 people"
  let splitCount: number | undefined;
  for (let i = 0; i < n - 1; i += 1) {
    if (!(free(i) && isNumber(at(i)))) continue;
    const word = at(i + 1);
    const before = at(i - 1);
    if (
      /^(people|persons|ppl|ways|folks|heads)$/.test(word ?? '') ||
      ((before === 'between' || before === 'among' || before === 'amongst') &&
        Number.isInteger(Number(at(i))))
    ) {
      splitCount = Number(at(i));
      mark(i, /^(people|persons|ppl|ways|folks|heads)$/.test(word ?? '') ? i + 2 : i + 1);
      if (before === 'between' || before === 'among' || before === 'amongst') mark(i - 1);
    }
  }

  // Bare percentages: "split 500 60 40 with arjun".
  let bareShares: number[] | null = null;
  if (fullOnNames === null && pairs.length === 0 && (hasCue || lists.length > 0)) {
    const isMoney = (i: number): boolean => {
      const prev = at(i - 1);
      const next = at(i + 1);
      return CURRENCY_WORDS.has(prev ?? '') || CURRENCY_WORDS.has(next ?? '');
    };
    for (let i = 0; i < n - 1 && !bareShares; i += 1) {
      if (!(free(i) && isNumber(at(i)) && free(i + 1) && isNumber(at(i + 1)))) continue;
      let end = i;
      const run: number[] = [];
      while (end < n && free(end) && isNumber(at(end)) && !isMoney(end)) {
        run.push(Number(at(end)));
        end += 1;
      }
      // The longest stretch of plain numbers that adds up to 100: "500 60 40" → 60, 40.
      for (let len = run.length; len >= 2 && !bareShares; len -= 1) {
        for (let from = 0; from + len <= run.length; from += 1) {
          const part = run.slice(from, from + len);
          if (
            part.every((v) => v > 0 && v <= 100) &&
            Math.abs(part.reduce((a, b) => a + b, 0) - 100) < 1e-9
          ) {
            bareShares = part;
            mark(i + from, i + from + len);
            break;
          }
        }
      }
      i = Math.max(i, end - 1);
    }
  }

  // Amount, currency
  const amountIdx: number[] = [];
  let currency: string | undefined;
  const moneyAdjacent = new Set<number>();
  for (let i = 0; i < n; i += 1) {
    if (!free(i) || !isNumber(at(i))) continue;
    const prev = at(i - 1);
    const next = at(i + 1);
    const before = free(i - 1) && CURRENCY_WORDS.has(prev ?? '');
    const after = free(i + 1) && CURRENCY_WORDS.has(next ?? '');
    if (before || after) {
      amountIdx.push(i);
      moneyAdjacent.add(i);
      currency = currency ?? CURRENCY_WORDS.get(before ? prev : (next as string));
    }
  }
  // No currency word anywhere near a number: take free numbers that are not part of a date or ordinal.
  if (amountIdx.length === 0) {
    for (let i = 0; i < n; i += 1) {
      if (!free(i) || !isNumber(at(i))) continue;
      if (/^(days?|day|st|nd|rd|th|min|mins|hours?|kg|km)$/.test(at(i + 1) ?? '')) continue;
      amountIdx.push(i);
    }
  }
  if (!currency) {
    for (let i = 0; i < n; i += 1) {
      if (CURRENCY_WORDS.has(at(i)) && free(i)) {
        currency = CURRENCY_WORDS.get(at(i));
        break;
      }
    }
  }
  for (let p = 0; p < amountIdx.length - 1; p += 1) {
    const major = amountIdx[p] as number;
    const minor = amountIdx[p + 1] as number;
    const unit = at(major + 1);
    if (
      minor === major + 2 &&
      (((unit === 'rupee' || unit === 'rupees') && at(minor + 1) === 'paise') ||
        ((unit === 'dollar' || unit === 'dollars') && at(minor + 1) === 'cents'))
    ) {
      tok[major] = `${at(major)}.${String(Number(at(minor))).padStart(2, '0')}`;
      amountIdx.splice(p + 1, 1);
      break;
    }
  }

  const scale = (code: string | undefined): number =>
    code && isCurrencyCode(code) ? Number(minorUnitScale(code)) : 100;
  const toMinor = (value: number, code: string | undefined): bigint =>
    scale(code) > 0 ? majorToMinor(value, code ?? null) : 0n;

  // Date words.
  let date: string | undefined;
  const dateTokens = new Set<number>();
  for (let i = 0; i < n; i += 1) {
    if (!free(i)) continue;
    const t = at(i);
    if (t === 'today' || t === 'aaj') {
      date = daysBefore(now, 0);
      dateTokens.add(i);
    } else if (t === 'yesterday' || t === 'kal') {
      date = daysBefore(now, 1);
      dateTokens.add(i);
      if (t === 'kal') note('date_kal_assumed_yesterday');
    } else if (t === 'parso') {
      date = daysBefore(now, 2);
      dateTokens.add(i);
    } else if (t === 'day' && at(i + 1) === 'before' && at(i + 2) === 'yesterday') {
      date = daysBefore(now, 2);
      dateTokens
        .add(i)
        .add(i + 1)
        .add(i + 2);
    } else if (isNumber(t) && /^days?$/.test(at(i + 1) ?? '') && at(i + 2) === 'ago') {
      date = daysBefore(now, Number(t));
      dateTokens
        .add(i)
        .add(i + 1)
        .add(i + 2);
      const amt = amountIdx.indexOf(i);
      if (amt >= 0) amountIdx.splice(amt, 1);
    }
  }
  if (tok.includes('last') && tok.includes('night') && !date) date = daysBefore(now, 1);

  // Total and the per-person shares.
  const statedTotal = amountIdx[0] !== undefined ? Number(at(amountIdx[0])) : null;
  let amountMinor: bigint | null = statedTotal === null ? null : toMinor(statedTotal, currency);
  // "500 each": the number is one person's share. With a spoken count it becomes
  // the bill; without one it stays the share and the screen asks.
  let eachMinor: bigint | undefined;
  if (amountMinor !== null && amountIdx[0] !== undefined) {
    let j = amountIdx[0] + 1;
    if (CURRENCY_WORDS.has(at(j))) j += 1;
    const perWord = at(j) === 'per' && /^(?:person|head|plate|pax)$/.test(at(j + 1));
    if (at(j) === 'each' || at(j) === 'apiece' || perWord) {
      eachMinor = amountMinor;
      note('amount_each');
      if (splitCount !== undefined && splitCount > 0) amountMinor = eachMinor * BigInt(splitCount);
    }
  }
  let remainderExtra = '';
  if (pairs.length > 0 && !pairs.some((p) => p.percent)) {
    const sum = pairs.reduce((a, p) => a + p.value, 0);
    // "a 60 b 40" with a separate total of 500 is a percentage split, not ₹60 and ₹40.
    if (statedTotal !== null && sum === 100 && statedTotal !== 100)
      pairs.forEach((p, i) => (pairs[i] = { ...p, percent: true }));
    else if (statedTotal === null) {
      amountMinor = toMinor(sum, currency);
      remainderExtra = ` ${sum}`;
    }
  }

  if (amountIdx.length > 1) note('multiple_amounts');

  // Items, when several priced things were said.
  let items: VoiceIntentItem[] | undefined;
  const descriptionTokens = (from: number, to: number): string => {
    const words: string[] = [];
    for (let i = from; i < to; i += 1) {
      if (used[i] || dateTokens.has(i)) continue;
      const t = at(i);
      if (
        !isAlpha(t) ||
        (DESCRIPTION_STOP.has(t) && t !== 'and') ||
        CURRENCY_WORDS.has(t) ||
        isMeWord(t)
      )
        continue;
      if (t === 'and' || t === 'aur') {
        words.push('and');
        continue;
      }
      words.push(t);
    }
    while (words[0] === 'and') words.shift();
    while (words[words.length - 1] === 'and') words.pop();
    return words.join(' ').replace(/\b(and )+and\b/g, 'and');
  };

  if (amountIdx.length > 1 && pairs.length === 0) {
    const cuts: number[] = [];
    // Cut after each priced number when words lead ("dinner 500 cab 200"), before it when the number leads.
    const firstWord = tok.findIndex(
      (t, i) => !used[i] && isAlpha(t) && !DESCRIPTION_STOP.has(t) && !CURRENCY_WORDS.has(t),
    );
    const leadsWithNumber = firstWord === -1 || firstWord > (amountIdx[0] ?? 0);
    for (let k = 1; k < amountIdx.length; k += 1) {
      const prevAmount = amountIdx[k - 1] ?? 0;
      const here = amountIdx[k] ?? n;
      // A separator between them is the natural cut; else just before / after the number.
      let cut = -1;
      for (let i = prevAmount + 1; i < here; i += 1) {
        if (SEPARATORS.has(at(i)) || at(i) === 'then') {
          cut = i;
          break;
        }
      }
      if (cut < 0)
        cut = leadsWithNumber
          ? here
          : prevAmount + 1 + (CURRENCY_WORDS.has(at(prevAmount + 1)) ? 1 : 0);
      cuts.push(cut);
    }
    const bounds = [0, ...cuts, n];
    const built: VoiceIntentItem[] = [];
    let carry: string | undefined = currency;
    for (let b = 0; b < bounds.length - 1; b += 1) {
      const lo = bounds[b] ?? 0;
      const hi = bounds[b + 1] ?? n;
      const idx = amountIdx.find((i) => i >= lo && i < hi);
      if (idx === undefined) continue;
      const local = ((): string | undefined => {
        for (let i = lo; i < hi; i += 1)
          if (CURRENCY_WORDS.has(at(i)) && free(i)) return CURRENCY_WORDS.get(at(i));
        return undefined;
      })();
      carry = local ?? carry;
      const description = descriptionTokens(lo, hi);
      built.push({
        amountMinor: toMinor(Number(at(idx)), carry),
        ...(carry ? { currency: carry } : {}),
        ...(description ? { description } : {}),
      });
    }
    if (built.length > 1) items = built;
  }

  const description = items ? undefined : descriptionTokens(0, n) || undefined;
  const category = description ? (guessCategory(description) ?? undefined) : undefined;

  /* ── assemble people ── */

  const payerName = payerRaw ?? 'me';
  const payerIsMe = payerRaw === null || isMeWord(payerRaw);
  if (payerRaw !== null && /^(we|us|hum|humne)$/.test(payerRaw)) note('we_paid');

  const keyOf = (name: string): string => (isMeWord(name) ? 'me' : name.toLowerCase());
  const payerKey = payerIsMe ? 'me' : keyOf(payerName);

  let people: RawName[] | undefined;
  let kind: ListKind | undefined;
  if (fullOnNames !== null) {
    splitMode = 'full_on';
    // "i owe nothing" names nobody itself; whoever it was said for owes it.
    const spoken = lists[0]?.names.filter((name) => !name.everyone) ?? [];
    people = fullOnNames.length === 0 && spoken.length > 0 ? spoken : fullOnNames;
    if (people === spoken) people = spoken.map((name) => ({ ...name, span: lists[0]?.span }));
    kind = 'for';
  } else if (pairs.length > 0) {
    splitMode = pairs.some((p) => p.percent) ? 'percent' : 'exact';
    people = pairs.map((p) => ({ text: p.name, span: 'weak' }));
    kind = 'between';
  } else if (lists.length > 0) {
    const first = lists[0];
    kind = first?.kind;
    people = first?.names
      .filter((name) => !name.everyone)
      .map((name) => ({ ...name, span: first.span }));
  }
  if (bareShares) splitMode = 'percent';

  const seen = new Set<string>();
  const ordered: RawName[] = [];
  const push = (name: RawName): void => {
    const key = keyOf(name.text);
    if (seen.has(key)) return;
    seen.add(key);
    ordered.push(name);
  };
  if (people && (kind === 'with' || bareShares)) {
    // "split with arjun" — the payer and the speaker are in it too.
    push({ text: payerIsMe ? 'me' : payerName });
    if (!payerIsMe) {
      push({ text: 'me' });
      note('me_included_by_with');
    }
  }
  for (const name of people ?? []) push(name);

  let participants: VoiceParticipant[] | undefined;
  if (ordered.length > 0 || (fullOnNames !== null && fullOnNames.length === 0)) {
    if (ordered.length === 0) {
      participants = undefined;
      note('full_on_target_missing');
    } else {
      participants = ordered.map((name, index): VoiceParticipant => {
        const base: VoiceParticipant = isMeWord(name.text)
          ? { kind: 'me', name: 'me', status: 'me' }
          : {
              kind: 'member',
              name: name.text,
              status: 'unresolved',
              heard: name.text,
              span: name.span ?? 'strong',
            };
        const pair = pairs.find((p) => keyOf(p.name) === keyOf(name.text));
        if (pair && splitMode === 'exact')
          return { ...base, exactMinor: toMinor(pair.value, currency) };
        if (pair && splitMode === 'percent') return { ...base, percent: pair.value };
        if (bareShares && bareShares[index] !== undefined)
          return { ...base, percent: bareShares[index] };
        return base;
      });
      if (bareShares && bareShares.length !== participants.length) {
        note('percent_count_mismatch');
        splitMode = 'equal';
        participants = participants.map(({ percent: _percent, ...rest }) => rest);
      } else if (bareShares) note('percent_order_assumed');
      // The payer paid but is not in the split: say so rather than assume.
      if (!participants.some((p) => keyOf(p.name) === payerKey) && splitMode !== 'full_on')
        note('payer_not_in_split');
    }
  }
  if (splitMode === 'exact' && participants && statedTotal !== null) {
    const sum = participants.reduce((a, p) => a + (p.exactMinor ?? 0n), 0n);
    if (
      amountMinor !== null &&
      sum < amountMinor &&
      !participants.some((p) => keyOf(p.name) === payerKey)
    ) {
      participants = [
        ...participants,
        payerIsMe
          ? { kind: 'me', name: 'me', status: 'me', exactMinor: amountMinor - sum }
          : {
              kind: 'member',
              name: payerName,
              status: 'unresolved',
              heard: payerName,
              span: 'strong',
              exactMinor: amountMinor - sum,
            },
      ];
      note('payer_gets_remainder');
    } else if (amountMinor !== null && sum !== amountMinor) note('exact_sum_mismatch');
  }

  let payer: VoicePayer = payerIsMe
    ? { kind: 'me', name: 'me', status: 'me', explicit: payerExplicit }
    : {
        kind: 'member',
        name: payerName,
        status: 'unresolved',
        explicit: payerExplicit,
        heard: payerName,
        span: 'strong',
      };

  // Group status
  let groupSource: VoiceIntent['groupSource'] = 'none';
  let targetGroupId: string | undefined;
  if (groupHint) {
    if (groupHint.status === 'resolved') {
      groupSource = 'named';
      targetGroupId = groupHint.groupId;
    } else groupSource = groupHint.status === 'ambiguous' ? 'ambiguous' : 'unresolved';
  } else if (ctx.currentGroupId) {
    groupSource = 'current';
    targetGroupId = ctx.currentGroupId;
  }
  if (groupHint && groupHint.status === 'unresolved' && groups.length === 0)
    note('group_unchecked');

  // Identifiers stay literal through group extraction, then hide their digits
  // before the expense parser can mistake them for additional amounts.
  const remainder = maskNonMoneyNumbers(
    tok
      .map((t, i) => (used[i] ? '' : t))
      .filter(Boolean)
      .join(' ')
      .concat(remainderExtra)
      .trim(),
    (span) => span.detail !== 'identifier',
  )
    // A masked identifier ("4b") leaves no debris for the note either.
    .replace(/\S*[\uE000-\uE009]\S*/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let intent: VoiceIntent = {
    transcript,
    amountMinor,
    ...(eachMinor !== undefined ? { eachMinor } : {}),
    ...(currency ? { currency } : {}),
    ...(description ? { description } : {}),
    ...(category ? { category } : {}),
    ...(date ? { date } : {}),
    ...(items ? { items } : {}),
    payer,
    ...(groupHint ? { groupHint } : {}),
    groupSource,
    ...(targetGroupId ? { targetGroupId } : {}),
    ...(participants ? { participants } : {}),
    everyone: everyone && !participants,
    splitMode,
    ...(splitCount !== undefined ? { splitCount } : {}),
    ...(spokenFamilyNames && splitMode === 'units'
      ? { familyNames: spokenFamilyNames.map((n) => n.toLowerCase()) }
      : {}),
    remainder,
    notes,
    hasSocialDetail:
      (payerExplicit && !payerIsMe) || participants !== undefined || splitMode !== 'equal',
  };
  if (ctx.alternatives && ctx.alternatives.length > 0) intent = withAlternatives(intent, ctx);
  if (memberMode) intent = resolveIntentPeople(intent, members, { learned });
  payer = intent.payer;
  return intent;
}

/** The people slots of an intent that name somebody: the payer, then each participant. */
function personSlots(intent: VoiceIntent): { role: 'payer' | 'participant'; heard: string }[] {
  const slots: { role: 'payer' | 'participant'; heard: string }[] = [];
  if (intent.payer.kind === 'member')
    slots.push({ role: 'payer', heard: intent.payer.heard ?? '' });
  for (const party of intent.participants ?? [])
    if (party.kind === 'member') slots.push({ role: 'participant', heard: party.heard ?? '' });
  return slots;
}

/** Hypotheses beyond the top one that are worth reading. */
const MAX_ALTERNATIVES = 4;

/**
 * Read the recogniser's other hypotheses and hang what each heard in the same
 * people slots onto the parties, so the names are scored across all of them.
 *
 * The slots are lined up by role and order (the payer with the payer, the
 * second person named with the second). When the top hypothesis named nobody
 * at all but another names somebody for the same amount ("8000 for a room" /
 * "8000 for arun"), that one is read instead — but a person found only there is
 * never filled in unasked.
 */
function withAlternatives(intent: VoiceIntent, ctx: VoiceIntentContext): VoiceIntent {
  const seen = new Set([intent.transcript.trim().toLowerCase()]);
  const others: VoiceIntent[] = [];
  for (const text of ctx.alternatives ?? []) {
    const key = text.trim().toLowerCase();
    if (!key || seen.has(key) || others.length >= MAX_ALTERNATIVES) continue;
    seen.add(key);
    others.push(parseVoiceIntent(text, { ...ctx, alternatives: undefined }));
  }
  if (others.length === 0) return intent;

  const groupEvidence = [intent, ...others].flatMap((i) =>
    i.groupHint?.status === 'resolved' && i.groupHint.groupId
      ? (ctx.groups ?? []).filter((g) => g.id === i.groupHint?.groupId)
      : [...(i.groupHint?.candidates ?? [])],
  );
  const groupCandidates = [...new Map(groupEvidence.map((g) => [g.id, g])).values()].slice(0, 3);
  const askGroup =
    groupCandidates.length > 1 || (groupCandidates.length > 0 && intent.groupSource !== 'named');
  let frame = intent;
  let pool = others;
  let alternativeOnly = false;
  if (personSlots(intent).length === 0) {
    const richer = others.find(
      (other) => personSlots(other).length > 0 && other.amountMinor === intent.amountMinor,
    );
    if (richer) {
      frame = { ...richer, transcript: intent.transcript };
      pool = [intent, ...others.filter((other) => other !== richer)];
      alternativeOnly = true;
    }
  }
  const payerHeard = pool
    .filter((other) => other.payer.kind === 'member' && other.payer.explicit)
    .map((other) => other.payer.heard ?? other.payer.name);
  const participantHeard = pool.map((other) =>
    (other.participants ?? []).filter((party) => party.kind === 'member'),
  );
  const enrich = <T extends VoiceParty>(party: T, alternatives: string[]): T => {
    if (party.kind !== 'member') return party;
    const own = nameKey(party.heard ?? party.name);
    const distinct = [...new Set(alternatives.filter((heard) => nameKey(heard) !== own))];
    return {
      ...party,
      ...(distinct.length > 0 ? { alternatives: distinct } : {}),
      ...(alternativeOnly ? { alternativeOnly: true } : {}),
    };
  };
  let ordinal = 0;
  const participants = frame.participants?.map((party) => {
    if (party.kind !== 'member') return party;
    const index = ordinal;
    ordinal += 1;
    return enrich(
      party,
      participantHeard.flatMap((list) => {
        const match = list[index];
        return match ? [match.heard ?? match.name] : [];
      }),
    );
  });
  return {
    ...frame,
    ...(askGroup
      ? {
          groupHint: {
            name: intent.groupHint?.name ?? '',
            status: 'ambiguous' as const,
            candidates: groupCandidates,
          },
          groupSource: 'ambiguous' as const,
          targetGroupId: undefined,
        }
      : {}),
    payer: frame.payer.explicit ? enrich(frame.payer, payerHeard) : frame.payer,
    ...(participants ? { participants } : {}),
  };
}

/**
 * Match the payer's and participants' spoken names against a group's members.
 * Run again whenever the group changes — the same words mean different people in
 * different groups — or when the reader settles a name by hand (`picks`).
 */
export function resolveIntentPeople(
  intent: VoiceIntent,
  members: readonly VoiceNameCandidate[],
  options: ResolvePeopleOptions = {},
): VoiceIntent {
  const notes = [...intent.notes];
  const note = (code: string): void => {
    if (!notes.includes(code)) notes.push(code);
  };

  const resolve = <T extends VoiceParty>(party: T): T => {
    if (party.kind === 'me' && party.status === 'me') {
      const me = members.find((m) => m.isMe);
      return me ? { ...party, memberId: me.id } : party;
    }
    const heard = party.heard ?? party.name;
    const picked = options.picks?.[nameKey(heard)];
    const pickedMember = picked ? members.find((m) => m.id === picked) : undefined;
    if (pickedMember) {
      return {
        ...party,
        kind: pickedMember.isMe ? 'me' : 'member',
        name: pickedMember.isMe ? 'me' : pickedMember.name,
        memberId: pickedMember.id,
        status: pickedMember.isMe ? 'me' : 'resolved',
        heard,
        fuzzy: false,
        candidates: undefined,
      };
    }
    let result = resolveSpokenName(heard, members, {
      alternatives: party.alternatives,
      learned: options.learned,
      span: party.span,
    });
    // Found only in another hypothesis: offered, never filled in.
    if (party.alternativeOnly && result.status === 'resolved') {
      const id = result.id;
      const member = members.find((m) => m.id === id);
      if (member)
        result = {
          status: 'suggested',
          id: member.id,
          name: member.name,
          score: result.score,
          candidates: [member],
        };
    }
    if (result.status === 'me') {
      const me = members.find((m) => m.isMe);
      return {
        ...party,
        kind: 'me',
        name: 'me',
        status: 'me',
        heard,
        ...(me ? { memberId: me.id } : {}),
      };
    }
    if (result.status === 'resolved') {
      if (result.fuzzy) note(`name_fuzzy:${heard}->${result.name}`);
      return {
        ...party,
        kind: 'member',
        name: result.name,
        memberId: result.id,
        status: 'resolved',
        heard,
        fuzzy: result.fuzzy,
        candidates: undefined,
      };
    }
    if (result.status === 'suggested') {
      note(`name_suggested:${heard}->${result.name}`);
      return {
        ...party,
        kind: 'member',
        name: heard,
        status: 'suggested',
        heard,
        candidates: result.candidates,
        memberId: undefined,
      };
    }
    if (result.status === 'ambiguous') {
      note(`name_ambiguous:${heard}`);
      return {
        ...party,
        kind: 'member',
        name: heard,
        status: 'ambiguous',
        heard,
        candidates: result.candidates,
        memberId: undefined,
      };
    }
    note(`name_unresolved:${heard}`);
    return {
      ...party,
      kind: 'member',
      name: heard,
      status: 'unresolved',
      heard,
      memberId: undefined,
      candidates: undefined,
    };
  };

  const payer = resolve(intent.payer);
  let participants = intent.participants?.map(resolve);
  // The payer named as a member and the speaker's own row are one person.
  if (participants) {
    const seen = new Set<string>();
    participants = participants.filter((p) => {
      const key = p.memberId ?? `name:${p.name.toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  const dropNote = (code: string): boolean => !code.startsWith('payer_not_in_split');
  const kept = notes.filter(dropNote);
  if (
    participants &&
    intent.splitMode !== 'full_on' &&
    !participants.some(
      (p) =>
        (payer.memberId && p.memberId === payer.memberId) ||
        (!payer.memberId && p.name === payer.name),
    )
  )
    kept.push('payer_not_in_split');
  return { ...intent, payer, ...(participants ? { participants } : {}), notes: kept };
}
