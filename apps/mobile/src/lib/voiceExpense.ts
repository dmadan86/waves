/**
 * Turning a spoken sentence into the bones of an expense — the part that needs
 * no microphone, no network and no model, so it can be tested on its own.
 *
 * "add 500 rupees to the Goa trip" carries three things a form needs: an amount,
 * a currency, and which group it belongs to. This pulls those out with plain
 * rules — a number, a currency word, a group whose name the sentence mentions —
 * and hands back whatever it is sure of, leaving the rest null for the screen to
 * ask about. It never guesses a group it is not sure of: two trips both called
 * "…trip" cancel out rather than pick one.
 *
 * A model can do better with people and split phrasing ("split with Ravi and
 * me"), and when a key is present the caller layers that on top — but the amount
 * and the group are cheap and certain here, and everyone gets them.
 */

import { joinSpokenAmounts } from '@/lib/voice/joinSpokenAmounts';
import {
  CATEGORIES,
  findAmbiguousPriceIdioms,
  foldSpokenAmountWords,
  guessCategory,
  marketForCurrency,
  isCurrencyCode,
  isVoiceAmountClear,
  majorToMinor,
  bindGroupNameNumbers,
  maskNonMoneyNumbers,
  maskRestatedShares,
  minorToDecimal,
  minorUnitScale,
  namesSoundAlike,
  normaliseDigits,
  normaliseSpokenAmounts,
  parseVoiceIntent,
  readVoiceAmounts,
  resolveSpokenDollar,
  spokenNumberValue,
  unbindGroupNameNumbers,
  unitCandidates,
  unmaskDigits,
  CategoryId,
  nameMatches,
  type VoiceAmountReading,
  type VoiceIntent,
  type VoiceIntentContext,
} from '@waves/core';
import { groupByCurrency, itemList, largest } from '@/lib/voiceItemList';

/** Above this, a voice parse is more likely corrupted or misheard than safe to book. */
export const MAX_VOICE_AMOUNT_MAJOR = 1_000_000_000;

/** Bound model-supplied notes before they reach the review UI. */
export const MAX_VOICE_NOTE_CHARS = 160;

/** Whole-command intents that must not be converted into expenses. */
const UNSUPPORTED_GLOBAL_EXPENSE_INTENT =
  /\b(?:do\s+not|don['’]t|dont|did\s+not\s+pay|didn['’]t\s+pay|didnt\s+pay|not\s+paid|cancel|remove|delete|ignore|not\s+an\s+expense)\b/i;

/** Clause-level intents that can be skipped without discarding neighbouring safe expenses. */
const UNSUPPORTED_EXPENSE_CLAUSE =
  /\b(?:refund(?:ed|s|ing)?|reimburse(?:d|ment|ments|s|ing)?|repay(?:ment|ments|s|ing)?|repaid|pay\s*back|paid\s+(?:me\s+)?back|got\s+(?:paid\s+)?back|received\s+(?:money\s+)?back)\b/i;

const SPOKEN_NEGATIVE_AMOUNT =
  /\b(?:minus|negative)\s+(?=(?:\d|zero\b|one\b|two\b|three\b|four\b|five\b|six\b|seven\b|eight\b|nine\b|ten\b|eleven\b|twelve\b|thirteen\b|fourteen\b|fifteen\b|sixteen\b|seventeen\b|eighteen\b|nineteen\b|twenty\b|thirty\b|forty\b|fourty\b|fifty\b|sixty\b|seventy\b|eighty\b|ninety\b|hundred\b|thousand\b|lakh\b|lakhs\b|crore\b|crores\b))/i;
// "we each paid" and "both paid" are the speaker's own party, not someone else.
const THIRD_PARTY_PAYER_INTENT =
  /\b(?!(?:i|we|you|each|both|all|everyone|everybody)\b)[\p{L}][\p{L}'’.-]*\s+paid\b/iu;

/**
 * "Ravi paid" is only safe to read when the payer is carried through to the
 * review (see {@link parseVoiceExpenses}); without that, the expense would be
 * booked as the speaker's own, so the clause is refused — the old behaviour,
 * still used by the single-sentence reader and the watch.
 */
function isUnsupportedVoiceExpenseClause(text: string, allowThirdPartyPayer = false): boolean {
  return (
    UNSUPPORTED_EXPENSE_CLAUSE.test(text) ||
    SPOKEN_NEGATIVE_AMOUNT.test(text) ||
    (!allowThirdPartyPayer && THIRD_PARTY_PAYER_INTENT.test(text))
  );
}

export function isUnsupportedVoiceExpenseIntent(text: string): boolean {
  return UNSUPPORTED_GLOBAL_EXPENSE_INTENT.test(text) || isUnsupportedVoiceExpenseClause(text);
}

/**
 * Solo-only markers: the whole spend is the speaker's own, so it belongs on the
 * private "Me" ledger (A48) rather than any group. "just me and Ravi" is NOT
 * solo — that is a two-person split — so a marker sitting next to another person
 * cancels it (SELF_WITH_OTHERS). English phrasings only; the model tier catches
 * the rest, and this stays certain and cheap.
 */
const SELF_ONLY_INTENT =
  /\b(?:just|only)\s+(?:for\s+)?(?:me|myself)\b|\bfor\s+myself\b|\bfor\s+my\s+own\b|\bmy\s+own\s+expense\b|\bpersonal\s+expense\b|\bby\s+myself\b|\bon\s+my\s+own\b/i;
const SELF_WITH_OTHERS =
  /\b(?:me|myself)\s+(?:and|&|\+|with|plus)\b|\b(?:and|&|\+|with|plus)\s+(?:me|myself)\b/i;

/** True when the sentence marks the spend as the speaker's alone (no split). */
export function isSelfOnlyVoiceIntent(text: string): boolean {
  return SELF_ONLY_INTENT.test(text) && !SELF_WITH_OTHERS.test(text);
}

/** Take the solo marker out so the note reads clean ("coffee just for me" → "coffee"). */
export function stripSelfOnlyPhrase(text: string): string {
  return text
    .replace(SELF_ONLY_INTENT, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function isSafeVoiceAmount(amountMajor: number): boolean {
  return Number.isFinite(amountMajor) && amountMajor > 0 && amountMajor <= MAX_VOICE_AMOUNT_MAJOR;
}

/** The minimum a group needs to be matched by name. */
export interface VoiceGroupRef {
  id: string;
  name: string | null;
  /** The group's currency, so a bare "dollars" can take it when it is a dollar. */
  currency?: string | null;
}

/**
 * A spoken major amount to its currency's minor units. A flat ×100 inflated a
 * zero-decimal currency (¥3000 → 300000 = ¥300000) and truncated a three-decimal
 * one; scaling by the currency's real exponent fixes both. Falls back to the
 * common two-decimal scale when the currency is unknown or unheard, which keeps
 * every existing INR/USD case identical.
 */
export function toVoiceMinorUnits(amountMajor: number, currency: string | null): bigint {
  // Through the number's decimal spelling, never a float multiply: 20.05 is 2005.
  return majorToMinor(amountMajor, currency && isCurrencyCode(currency) ? currency : null);
}

export interface ParsedVoiceExpense {
  /**
   * The amount in minor units, scaled by the currency's own exponent when a
   * valid ISO code was heard (so JPY is not inflated ×100, KWD not truncated),
   * falling back to a two-decimal scale when the currency is unknown or invalid.
   * Null if no amount was heard.
   */
  amountMinor: bigint | null;
  /** The amount as spoken, in major units, or null. */
  amountMajor: number | null;
  /** An ISO currency guessed from a currency word, or null. */
  currency: string | null;
  /** What is left of the sentence once the amount, currency, group and split words are removed. */
  note: string;
  /** The group the sentence names, or null when none or more than one fits. */
  groupId: string | null;
  /**
   * How many people to split among, when the sentence says so ("split among 3",
   * "3 ways") — or null. A bare count names nobody, so it can't pick members on
   * its own; matching spoken names does that ({@link matchMemberNames}). It is
   * kept mainly so the count is never mistaken for the amount.
   */
  splitCount: number | null;
  /**
   * What the amount is and whether it needs asking — the per-person share of an
   * "each", a "one fifty" that could be 1.50, a bare "dollars". Null when no
   * amount was heard. Present even when the sentence is refused for booking
   * (see `refused`), so a confirm screen can still show what was said.
   */
  amount: VoiceAmountReading | null;
  /** Why the sentence is not booked as the speaker's own expense, if it is not. */
  refused?: 'unsupported' | 'third-party-payer';
}

/**
 * Currency signals — a spoken word, an ISO code, or a symbol — to an ISO-4217
 * code. Indian-first, then the corridors this app's people actually use, then
 * the common cross-border ones. Order matters: a qualified name ("canadian
 * dollars", "sri lankan rupees") and every symbol must come before the bare
 * word it contains ("dollars", "rupees"), because {@link detectCurrency} takes
 * the first that fits.
 *
 * Deliberately left out: bare "lira"/"try" (TRY) — "try" is an ordinary English
 * verb and would mint a false currency on "I'll try the …". A code is only read
 * when it stands as its own word.
 */
export const VOICE_SUPPORTED_CURRENCY_CODES = new Set([
  'AED',
  'AUD',
  'BDT',
  'BRL',
  'CAD',
  'CHF',
  'CNY',
  'EUR',
  'GBP',
  'HKD',
  'IDR',
  'INR',
  'JPY',
  'KRW',
  'LKR',
  'MXN',
  'MYR',
  'NGN',
  'NPR',
  'NZD',
  'PHP',
  'PKR',
  'RUB',
  'SAR',
  'SGD',
  'THB',
  'TRY',
  'USD',
  'VND',
  'ZAR',
]);

const CURRENCY_SIGNALS: readonly (readonly [RegExp, string])[] = [
  // Symbols — unambiguous, so they lead.
  [/R\$/i, 'BRL'],
  [/₹/, 'INR'],
  // A prefixed dollar sign names its dollar; only the bare "$" is left to resolve.
  [/\b(?:a|au)\$/i, 'AUD'],
  [/\bc\$/i, 'CAD'],
  [/\bs\$/i, 'SGD'],
  [/\bnz\$/i, 'NZD'],
  [/\bhk\$/i, 'HKD'],
  [/\$/, 'USD'],
  [/€/, 'EUR'],
  [/£/, 'GBP'],
  [/¥/, 'JPY'],
  [/₺/, 'TRY'],
  [/₩/, 'KRW'],
  [/₫/, 'VND'],
  [/฿/, 'THB'],
  [/₦/, 'NGN'],
  [/₱/, 'PHP'],
  [/₽/, 'RUB'],
  // Qualified rupee and dollar names, before the bare words below.
  [/\bsri[\s-]?lankan\s+rupees?\b|\blkr\b/i, 'LKR'],
  [/\bnepali\s+rupees?\b|\bnpr\b/i, 'NPR'],
  [/\bpakistani\s+rupees?\b|\bpkr\b/i, 'PKR'],
  [/\bcanadian\s+dollars?\b|\bcad\b/i, 'CAD'],
  [/\b(?:australian|aussie)\s+dollars?\b|\baud\b/i, 'AUD'],
  [/\b(?:us|u\.s\.?|american)\s+dollars?\b/i, 'USD'],
  [/\bsingapore(?:an)?\s+dollars?\b|\bsgd\b/i, 'SGD'],
  [/\bnew\s+zealand\s+dollars?\b|\bnzd\b/i, 'NZD'],
  [/\bhong\s+kong\s+dollars?\b|\bhkd\b/i, 'HKD'],
  [/\bmexican\s+pesos?\b|\bmxn\b/i, 'MXN'],
  [/\bphilippine\s+pesos?\b|\bphp\b/i, 'PHP'],
  [/\bsaudi\s+riyals?\b|\bsar\b/i, 'SAR'],
  [/\bsouth\s+african\s+rands?\b|\bzar\b/i, 'ZAR'],
  [/\bbangladeshi\s+takas?\b|\bbdt\b/i, 'BDT'],
  [/\bbrazilian\s+reais\b|\bbrazilian\s+reals?\b|\bbrl\b/i, 'BRL'],
  [/\bturkish\s+liras?\b/i, 'TRY'],
  [/\bTRY\b/, 'TRY'],
  [/\b(?:indonesian\s+)?rupiahs?\b|\bidr\b|\brp\b/i, 'IDR'],
  // Bare words.
  [/\b(?:rupees?|rupaye|rupya|rs|inr)\b/i, 'INR'],
  [/\b(?:dollars?|usd|bucks?)\b/i, 'USD'],
  [/\b(?:euros?|eur)\b/i, 'EUR'],
  [/\b(?:pounds?|sterling|quid|gbp)\b/i, 'GBP'],
  [/\b(?:dirhams?|aed)\b/i, 'AED'],
  [/\b(?:yen|jpy)\b/i, 'JPY'],
  [/\b(?:won|krw)\b/i, 'KRW'],
  [/\b(?:yuan|renminbi|rmb|cny)\b/i, 'CNY'],
  [/\b(?:ringgit|myr)\b/i, 'MYR'],
  [/\b(?:baht|thb)\b/i, 'THB'],
  [/\b(?:dong|vnd)\b/i, 'VND'],
  [/\b(?:francs?|chf)\b/i, 'CHF'],
  [/\b(?:naira|ngn)\b/i, 'NGN'],
  [/\b(?:pesos?|mxn)\b/i, 'MXN'],
  [/\b(?:riyals?|sar)\b/i, 'SAR'],
  [/\b(?:rands?|zar)\b/i, 'ZAR'],
  [/\b(?:takas?|bdt)\b/i, 'BDT'],
  [/\b(?:reais|reals?|brl)\b/i, 'BRL'],
  [/\b(?:rubles?|roubles?|rub)\b/i, 'RUB'],
];

/**
 * Every alphabetic currency word and code, longest phrases first, as one
 * alternation — the shared source for the amount-adjacency, spoken-number and
 * note-stripping patterns, so a currency added above is understood everywhere
 * at once instead of drifting between four hand-kept lists.
 */
const CURRENCY_WORD_ALT = [
  'sri[\\s-]?lankan\\s+rupees?',
  'american\\s+dollars?',
  'aussie\\s+dollars?',
  'nepali\\s+rupees?',
  'pakistani\\s+rupees?',
  'canadian\\s+dollars?',
  'australian\\s+dollars?',
  'singapore(?:an)?\\s+dollars?',
  'new\\s+zealand\\s+dollars?',
  'hong\\s+kong\\s+dollars?',
  'mexican\\s+pesos?',
  'philippine\\s+pesos?',
  'saudi\\s+riyals?',
  'south\\s+african\\s+rands?',
  'bangladeshi\\s+takas?',
  'brazilian\\s+reais',
  'brazilian\\s+reals?',
  'turkish\\s+liras?',
  'indonesian\\s+rupiahs?',
  'rupiahs?',
  'idr',
  'rp',
  'rupees?',
  'rupaye',
  'rupya',
  'rs',
  'inr',
  'dollars?',
  'usd',
  'bucks?',
  'euros?',
  'eur',
  'pounds?',
  'sterling',
  'quid',
  'gbp',
  'dirhams?',
  'aed',
  'yen',
  'jpy',
  'won',
  'krw',
  'yuan',
  'renminbi',
  'rmb',
  'cny',
  'ringgit',
  'myr',
  'baht',
  'thb',
  'dong',
  'vnd',
  'francs?',
  'chf',
  'naira',
  'ngn',
  'pesos?',
  'mxn',
  'php',
  'riyals?',
  'sar',
  'rands?',
  'zar',
  'takas?',
  'bdt',
  'reais',
  'reals?',
  'brl',
  'rubles?',
  'roubles?',
  'rub',
  'turkish\\s+liras?',
  'lkr',
  'npr',
  'pkr',
  'cad',
  'aud',
  'sgd',
  'nzd',
  'hkd',
].join('|');

/** The currency symbols, as a character-class body. */
const CURRENCY_SYMBOL_CLASS = '₹$€£¥₺₩₫฿₦₱₽';
const CURRENCY_SYMBOL_RE = `(?:R\\$|[${CURRENCY_SYMBOL_CLASS}])`;

/** Words that carry no meaning for matching or for the note. */
const STOPWORDS: ReadonlySet<string> = new Set([
  'add',
  'a',
  'an',
  'and',
  'the',
  'to',
  'for',
  'in',
  'into',
  'of',
  'on',
  'spent',
  'spend',
  'paid',
  'pay',
  'was',
  // "Paid 500. It was for auto.": the pronoun is not part of the description.
  'it',
  'expense',
  'my',
  'our',
  // Greetings and filler people lead with — "hello, uh, add 500 to Goa". They
  // are neither a description nor a group name, so they must not survive into the
  // note or tip a group match. Kept to clear interjections and openers; ordinary
  // words that could name a group ("so", "well", "like") are deliberately left
  // out so a real group name is never eaten.
  'hello',
  'helo',
  'hi',
  'hii',
  'hey',
  'heya',
  'hiya',
  'yo',
  'um',
  'umm',
  'uh',
  'uhh',
  'uhm',
  'er',
  'erm',
  'hmm',
  'hmmm',
  'namaste',
  // Hindi grammar around an amount — "vivek ne 500 diya dinner ka": markers and
  // verbs, never a description or a group name.
  'ka',
  'ki',
  'ke',
  'ko',
  'ne',
  'diya',
  'diye',
  'liye',
  'mein',
  'wala',
  'wale',
  'wali',
  'ok',
  'okay',
  'please',
  'kindly',
  // Polite-request framing people wrap a command in — "can you please add 500
  // for tea shop". None of these describe an expense or name a group, so they
  // must not survive into the note ("can you tea shop") or tip a group match.
  // Left out on purpose: words that double as common first names — "will", "may",
  // "grace" — since a 1:1 friend group is named after the person, and a name that
  // collapsed to a stopword could never be matched by voice.
  'can',
  'could',
  'would',
  'should',
  'shall',
  'you',
  'your',
  'i',
  'me',
  'want',
  'wanted',
  'wants',
  'need',
  'needs',
  'let',
  'lets',
  // Split phrasing — not part of a description or a group name.
  'split',
  'splits',
  'divide',
  'share',
  'among',
  'amongst',
  'between',
  'ways',
  'way',
  'each',
  'equally',
  'equal',
  'people',
  'person',
  'ppl',
  'folks',
  'heads',
  'us',
  'with',
  'by',
  // Decimal and minor-unit words — normalisation turns "point five" and "fifty
  // paise" into digits, but any that slip through (a fraction with no currency
  // beside it) must not survive into a description or a group match.
  'point',
  'dot',
  'decimal',
  'paise',
  'paisa',
  'cent',
  'cents',
  'pence',
  'fils',
]);

/**
 * A word reduced to the letters and digits that identify it, for set lookups.
 *
 * Note that this drops combining marks along with the punctuation: `\p{M}` is
 * neither `\p{L}` nor `\p{N}`, so "மற்றும்" comes back as "மறறம" and "कॉफी" as
 * "कफ". Harmless for comparing two tokens with each other — both sides lose the
 * same marks — but fatal for a *literal* written into a lookup table, which
 * keeps its marks and can then never be matched. Every set this function is
 * used against has to be built through it (see NOTE_CONJUNCTIONS below).
 */
function noteToken(word: string): string {
  return word
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/**
 * List glue that a description keeps even though it is a stopword everywhere
 * else. "800 rupees for dress and biscuits" is one bill for two things, and the
 * note has to read back the way it was spoken — "dress biscuits" is not a
 * phrase anyone would have typed. The conjunction stays a stopword for group
 * and member matching, where it names nothing; only the note holds on to it.
 *
 * The non-English entries are the same word in the app's other locales. They
 * were never stopwords, so they already survived into notes; listing them here
 * only lets the dangling-edge tidy below reach them too.
 *
 * Stored as noteToken() output rather than as the words themselves, so the
 * written form and the looked-up form cannot drift apart. Spelling "மற்றும்"
 * out here instead would put an entry in the set that no lookup can ever reach.
 */
const NOTE_CONJUNCTIONS: ReadonlySet<string> = new Set(['and', 'और', 'மற்றும்', 'و'].map(noteToken));

/**
 * The glue a description is allowed to keep between two things: the list
 * punctuation people speak, and nothing else. Anything wider ("then") would be
 * written into notes that the tidy below has no way to take back out again.
 *
 * One class, three uses — what separatorGlue writes back and what the tidy trims
 * off the ends have to stay the same set, or a mark can be written into a note
 * that nothing can remove.
 */
const NOTE_GLUE_PUNCTUATION = String.raw`[,;]`;
const IS_NOTE_GLUE_PUNCTUATION = new RegExp(`^${NOTE_GLUE_PUNCTUATION}$`, 'u');
const LEADING_NOTE_GLUE = new RegExp(`^${NOTE_GLUE_PUNCTUATION}+\\s*`, 'u');
const TRAILING_NOTE_GLUE = new RegExp(`\\s*${NOTE_GLUE_PUNCTUATION}+$`, 'u');

/**
 * A description that starts, ends or doubles on glue, cleaned up.
 *
 * Keeping "and" in the note means it can be left stranded once the words around
 * it are taken away — a category phrase lifted out ("category food and dinner"),
 * a member's name removed ("dinner and Ravi"), or a trailing "… and" the speaker
 * never finished. The same is true of the comma that joined a list: "500 for
 * dinner, Ravi and Asha" becomes "dinner," once the names move to the split.
 * Glue joining nothing is not grammar, so it is dropped wherever it no longer
 * sits between two things.
 */
function tidyNoteConjunctions(note: string): string {
  const isConjunction = (word: string | undefined): boolean =>
    word !== undefined && NOTE_CONJUNCTIONS.has(noteToken(word));

  const kept: string[] = [];
  for (const word of note.split(/\s+/u).filter(Boolean)) {
    // A word that is only punctuation says nothing on its own. It reaches here
    // when the word it was attached to was taken away, and dropping it keeps a
    // detached comma from reading differently to an attached one.
    if (!noteToken(word)) continue;
    if (isConjunction(word) && (kept.length === 0 || isConjunction(kept[kept.length - 1])))
      continue;
    kept.push(word);
  }
  while (kept.length > 0 && isConjunction(kept[kept.length - 1])) kept.pop();
  if (kept.length === 0) return '';

  // The list punctuation left clinging to the ends once its other half is gone
  // — "dinner," where the names that followed it are now rows on the split.
  kept[0] = kept[0].replace(LEADING_NOTE_GLUE, '');
  kept[kept.length - 1] = kept[kept.length - 1].replace(TRAILING_NOTE_GLUE, '');
  return kept.filter(Boolean).join(' ');
}

/** A signed number; validation below accepts only positive values. */
const SIGNED_AMOUNT_RE = String.raw`[+-]?\s*\d[\d,]*(?:\.\d+)?`;

/** A number sitting next to a currency word or symbol — the amount, said plainly. */
const CURRENCY_ADJACENT = new RegExp(
  `${CURRENCY_SYMBOL_RE}\\s*(${SIGNED_AMOUNT_RE})|(${SIGNED_AMOUNT_RE})\\s*(?:${CURRENCY_WORD_ALT})\\b`,
  'i',
);

/**
 * A count of people to split among: "among 3", "between 4", "3 people", "3 ways".
 * Anchored to a split word or a people/ways word so the amount right after
 * "split" ("split 500 …") is never taken as the count.
 */
const SPLIT_COUNT =
  /\b(?:among|amongst|between)\s+(\d+)\b|\b(\d+)\s*(?:people|persons?|ppl|ways?|folks?|heads?)\b/i;

/** Lowercase word tokens, Unicode-normalized, punctuation and symbols stripped. */
function tokenize(text: string): string[] {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/** A matched numeric string to a positive, safe amount, commas removed — or null. */
function toAmount(raw: string | undefined): number | null {
  if (!raw) return null;
  const value = Number.parseFloat(raw.replace(/,/g, '').replace(/\s+/g, ''));
  return Number.isFinite(value) && value > 0 && value <= MAX_VOICE_AMOUNT_MAJOR ? value : null;
}

/** How many people to split among, if the sentence says — else null. */
function extractSplitCount(text: string): number | null {
  const match = text.match(SPLIT_COUNT);
  if (!match) return null;
  const count = Number.parseInt(match[1] ?? match[2] ?? '', 10);
  return Number.isFinite(count) && count > 0 ? count : null;
}

/**
 * The amount, kept apart from a split count.
 *
 * "split 500 among 3 people" has two numbers; only one is money. A number next
 * to a currency word or symbol wins outright. Failing that, the split-count
 * phrase is removed and the first number left standing is the amount — so the
 * "3" in "3 people" is never mistaken for it.
 */
function extractAmount(text: string): number | null {
  const adjacent = text.match(CURRENCY_ADJACENT);
  if (adjacent) return toAmount(adjacent[1] ?? adjacent[2]);

  const withoutCount = text.replace(SPLIT_COUNT, ' ');
  const first = withoutCount.match(new RegExp(SIGNED_AMOUNT_RE));
  return toAmount(first?.[0]);
}

/** Which currency, if any, the sentence names. First signal that fits wins. */
function detectCurrency(text: string): string | null {
  for (const [pattern, code] of CURRENCY_SIGNALS) {
    if (pattern.test(text)) return code;
  }
  return null;
}

/**
 * The group the sentence names, if exactly one fits.
 *
 * A named group's words are matched against the sentence's, ignoring the small
 * words either might share. The group with the most words in common wins — but
 * only if it wins outright: a tie (two "…trip" groups, nothing else said) is
 * treated as no match, so the screen asks rather than guessing wrong.
 */
function matchGroup(tokens: readonly string[], groups: readonly VoiceGroupRef[]): string | null {
  // Only whole names may be found outside a routing phrase. Partial token
  // overlap turns ordinary "office supplies" and "trip tickets" into groups.
  const text = tokens.join(' ');
  const full = groups.filter((g) => {
    const words = tokenize(g.name ?? '');
    if (
      words.length === 1 &&
      /^(dinner|rent|lunch|petrol|tea|coffee|snacks|groceries)$/.test(words[0])
    ) {
      return new RegExp(`(?:^| )(?:in|to|into|under|inside|group) ${words[0]}(?: |$)`).test(text);
    }
    return words.length > 0 && ` ${text} `.includes(` ${words.join(' ')} `);
  });
  if (full.length === 1) return full[0].id;
  // Preserve the established short routing form, without matching flat rent.
  if (/\b(?:for|in|to|on) (?:the )?flat$/.test(text)) {
    const flats = groups.filter((g) => g.name && /^flat\b/i.test(g.name));
    if (flats.length === 1) return flats[0].id;
  }
  return null;
}

/**
 * A phrase that points at the contextual group rather than naming one — "this
 * group" / "current group" while already looking at one, or "the latest group",
 * "last group", "my most recent group", "previous group" from the global mic.
 * The reader's group list arrives current/most-recent-first, so a hit resolves
 * to its first entry (see `parseVoiceExpenses`). The words must sit next to
 * "group": "last Goa group" names Goa and is left for `matchGroup`, not caught
 * here.
 */
const RELATIVE_GROUP =
  /\b(?:the\s+|my\s+|that\s+)?(?:this|current|active|latest|last|recent|most\s+recent|previous|prev)\s+group\b/iu;

export function detectRelativeGroup(text: string): boolean {
  return RELATIVE_GROUP.test(text);
}

/** Lift the relative-group phrase out, so "group"/"latest" never reach a note. */
export function stripRelativeGroupPhrase(text: string): string {
  return text
    .replace(new RegExp(RELATIVE_GROUP.source, 'giu'), ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * The words left once the amount, currency and named group are taken out — the
 * description someone would have typed. Numbers, currency words, the stopwords,
 * and any word from the matched group's name are all dropped.
 */
const SPLIT_COUNT_WORD_AFTER_PREPOSITION =
  '(?:\\d|zero\\b|one\\b|two\\b|three\\b|four\\b|five\\b|six\\b|seven\\b|eight\\b|nine\\b|ten\\b|eleven\\b|twelve\\b|people\\b|persons\\b|ways\\b)';
const SPLIT_WITH_CLAUSE = new RegExp(
  `\\bsplit\\b(?:(?!\\bwith\\b|\\bbetween\\b|\\bamong\\b|\\bamongst\\b).)*` +
    `\\b(?:with|between|among|amongst)\\b\\s+(?!${SPLIT_COUNT_WORD_AFTER_PREPOSITION})(.*)$`,
  'iu',
);

function splitParticipantClause(text: string | null): string | null {
  return text?.match(SPLIT_WITH_CLAUSE)?.[1]?.trim() || null;
}

function buildNote(transcript: string, matchedGroupName: string | null): string {
  const nameTokens = new Set(matchedGroupName ? tokenize(matchedGroupName) : []);
  const currencyWord = new RegExp(`\\b(?:${CURRENCY_WORD_ALT})\\b`, 'gi');
  // The group's whole phrase goes, with the word "group" on either side of it
  // ("to goa trip group" → nothing), so the note never reads "food group".
  const nameWords = matchedGroupName ? tokenize(matchedGroupName) : [];
  const groupPhrase = nameWords.length
    ? new RegExp(
        `(?<![\\p{L}\\p{N}])(?:groups?\\s+)?${nameWords
          .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
          .join('[\\s\\-_]*')}(?:\\s+groups?)?(?![\\p{L}\\p{N}])`,
        'giu',
      )
    : null;

  const words = (groupPhrase ? transcript.replace(groupPhrase, ' ') : transcript)
    .replace(SPLIT_WITH_CLAUSE, ' ')
    .replace(currencyWord, ' ')
    .replace(new RegExp(CURRENCY_SYMBOL_RE, 'g'), ' ')
    .replace(/\d[\d,]*(?:\.\d+)?/g, ' ')
    .split(/\s+/)
    .filter((word) => {
      const token = noteToken(word);
      if (!token) return false;
      // The list conjunction is the one stopword a description keeps, so two
      // things bought on one bill still read as two things.
      if (STOPWORDS.has(token) && !NOTE_CONJUNCTIONS.has(token)) return false;
      if (nameTokens.has(token)) return false;
      return true;
    })
    .join(' ');

  return tidyNoteConjunctions(words);
}

/**
 * Strip only the recognised *routing lead-in* — "assign to (group)", "put it in
 * (group)", "in this/that/another/the group", "move/save it to" — leaving the
 * destination name and the description untouched. Phrase-aware on purpose: the
 * routing verbs and pointers are not blanket stopwords, so a group literally
 * named "IT", "This" or "Group 1" still matches, and an ordinary note like
 * "for this lunch" keeps "this". The trailing "group" is only removed when a
 * word follows it (`(?=\p{L})`), so "assign to group test one" drops "group"
 * but "assign to group 1" keeps "Group 1" intact for the match.
 */
export function stripAssignmentLeadIn(text: string): string {
  return text
    .replace(
      /\b(?:assign(?:ed)?|move|save|put)\s+(?:it\s+)?(?:to|into|in)\s+(?:the\s+|this\s+|that\s+|another\s+)?(?:groups?\s+(?=\p{L}))?/giu,
      ' ',
    )
    .replace(/\bin\s+(?:this|that|another|the)\s+groups?\s+(?=\p{L})/giu, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Parse a transcript against the reader's groups. Pure: same sentence and same
 * groups always give the same answer.
 */
export function parseVoiceExpense(
  transcript: string,
  groups: readonly VoiceGroupRef[],
): ParsedVoiceExpense {
  if (isUnsupportedVoiceExpenseIntent(transcript)) {
    // "Renee paid 1200 …" is refused here on purpose: this reader has nowhere to
    // keep who paid, so booking it would make it the speaker's own. The amount
    // is still read, so a screen that can show the payer can confirm it.
    const thirdParty =
      !UNSUPPORTED_GLOBAL_EXPENSE_INTENT.test(transcript) &&
      !UNSUPPORTED_EXPENSE_CLAUSE.test(transcript) &&
      !SPOKEN_NEGATIVE_AMOUNT.test(transcript) &&
      THIRD_PARTY_PAYER_INTENT.test(transcript);
    let amount: VoiceAmountReading | null = null;
    if (thirdParty) {
      const heard = maskNonMoneyNumbers(normalizeTranscript(transcript));
      const major = extractAmount(heard);
      const currency = detectCurrency(heard);
      if (major !== null) {
        amount = readVoiceAmounts(unmaskDigits(heard), {
          currency,
          spokenCurrency: currency,
          chosenMinor: toVoiceMinorUnits(major, currency),
        });
      }
    }
    return {
      amountMinor: null,
      amountMajor: null,
      currency: null,
      note: '',
      groupId: null,
      splitCount: null,
      amount,
      refused: thirdParty ? 'third-party-payer' : 'unsupported',
    };
  }

  // Spoken numbers become digits first; every pattern below is digit-based. A
  // "plus"-joined run of amounts is summed into one before that. Common Hindi,
  // Tamil and Arabic amount/currency words are folded into the same vocabulary
  // before this step, so the deterministic path works offline in the app locales.
  // Dates, times, labels and quantities are then hidden from the amount readers.
  // A group's own number ("testing 1") is bound to its name first, so it is never money.
  const said = maskNonMoneyNumbers(
    stripAssignmentLeadIn(normalizeTranscript(bindGroupNameNumbers(transcript, groups))),
  );
  // The group and the note read the name with its number back in place.
  const named = unbindGroupNameNumbers(said);
  const tokens = tokenize(named);
  const spokenMajor = extractAmount(said);
  const spokenCurrency = detectCurrency(said);
  const dollar = spokenCurrency === 'USD' ? resolveSpokenDollar(said, null) : null;
  const currency = dollar?.currency ?? spokenCurrency;
  const groupId = matchGroup(tokens, groups);
  const matchedName = groupId ? (groups.find((group) => group.id === groupId)?.name ?? null) : null;
  const splitCount = extractSplitCount(said);

  let amountMajor = spokenMajor;
  let amountMinor = spokenMajor === null ? null : toVoiceMinorUnits(spokenMajor, currency);
  let amount: VoiceAmountReading | null = null;
  if (amountMinor !== null) {
    amount = readVoiceAmounts(unmaskDigits(said), {
      currency,
      spokenCurrency: currency,
      count: splitCount,
      chosenMinor: amountMinor,
      idioms: findAmbiguousPriceIdioms(preNormalizeVoiceInput(transcript)),
      currencyOptions: dollar?.options ?? [],
    });
    // "500 each for 3 people": the share times the people is the bill.
    if (amount.role === 'each' && amount.totalMinor !== null) {
      amountMinor = amount.totalMinor;
      amountMajor = Number(minorToDecimal(amount.totalMinor, currency));
    }
  }

  return {
    amountMinor,
    amountMajor,
    currency,
    note: buildNote(named, matchedName),
    groupId,
    splitCount,
    amount,
  };
}

/**
 * The members a sentence names, by id.
 *
 * Each member's display name is matched word-for-word against the sentence, so
 * "split with Ravi and Priya" picks Ravi and Priya out of the group. This is the
 * precise half of splitting by voice — a bare "3 people" names nobody, but named
 * people map straight to rows. Runs where the members are known (the add-expense
 * form), not in the parser, which only sees group names.
 *
 * Two-letter-plus name words only, and the split/filler words are ignored, so a
 * member called "A" or the word "with" never matches by accident.
 */
export function matchMemberNames(
  text: string,
  members: readonly { id: string; name: string }[],
): string[] {
  const heardTokens = tokenize(text);
  const heard = new Set(heardTokens);
  const memberTokens = members.map((member) => ({
    id: member.id,
    tokens: tokenize(member.name).filter((token) => token.length >= 2 && !STOPWORDS.has(token)),
  }));
  const ids = new Set<string>();
  for (const member of memberTokens) {
    if (member.tokens.some((token) => heard.has(token))) ids.add(member.id);
  }

  // Speech recognisers spell names the way they sound — "Pria" for Priya,
  // "Arrun" for Arun. A word that matched nobody exactly may still be a
  // near-miss of exactly one member's name; it counts only when it is
  // unambiguous, so a near-miss of two people never picks one for you.
  const exactNames = new Set(memberTokens.flatMap((member) => member.tokens));
  for (const word of heardTokens) {
    if (word.length < 3 || exactNames.has(word) || STOPWORDS.has(word) || /^\d/.test(word))
      continue;
    const candidates = memberTokens.filter((member) =>
      member.tokens.some((token) => namesSoundAlike(word, token)),
    );
    if (candidates.length === 1) ids.add(candidates[0].id);
  }
  return [...ids];
}

/**
 * The note with any member's name taken out.
 *
 * A spoken name is split information, not a description — "dinner with Ravi"
 * describes dinner, and Ravi becomes a row, not a word in the note. Removes
 * every member name word (two letters or more) so the description that reaches
 * the form is just what was spent on. Taking a name out can strand the "and"
 * that led to it ("dinner and Ravi"), so the leftovers are tidied afterwards.
 */
export function stripMemberNames(
  note: string,
  members: readonly { id: string; name: string }[],
): string {
  const nameTokens = new Set(
    members.flatMap((member) => tokenize(member.name)).filter((token) => token.length >= 2),
  );
  const words = note
    .split(/\s+/)
    .filter((word) => {
      const token = word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      return token !== '' && !nameTokens.has(token);
    })
    .join(' ');

  return tidyNoteConjunctions(words);
}

export function resolveVoiceParticipants(params: {
  all: readonly string[];
  payer: string;
  members: readonly { id: string; name: string }[];
  peopleText: string | null;
  splitCount: number | null;
}): string[] {
  const clause = splitParticipantClause(params.peopleText);
  const named = clause ? matchMemberNames(clause, params.members) : [];
  if (named.length === 0) return [...params.all];
  const chosen = named.includes(params.payer) ? [...named] : [...named, params.payer];
  if (params.splitCount !== null && params.splitCount !== chosen.length) return [...params.all];
  return chosen;
}

function localIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + days);
  return next;
}

const DAY_COUNT_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
};
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WEEKDAY_PHRASE = new RegExp(`\\b(?:last|on|this\\s+past)\\s+(${WEEKDAYS.join('|')})\\b`, 'i');
const ORDINAL_DAY_PHRASE = /\b(?:on\s+)?(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\b/i;

export function parseVoiceExpenseDate(text: string, now: Date = new Date()): string | null {
  if (/\bday\s+before\s+yesterday\b/i.test(text)) return localIsoDate(addDays(now, -2));
  if (/\byesterday\b/i.test(text)) return localIsoDate(addDays(now, -1));
  if (/\btomorrow\b/i.test(text)) return localIsoDate(addDays(now, 1));
  if (/\btoday\b/i.test(text)) return localIsoDate(now);

  const ago = text.match(
    new RegExp(`\\b(\\d{1,2}|${Object.keys(DAY_COUNT_WORDS).join('|')})\\s+days?\\s+ago\\b`, 'i'),
  );
  if (ago) {
    const count = /^\d/.test(ago[1]) ? Number(ago[1]) : DAY_COUNT_WORDS[ago[1].toLowerCase()];
    return localIsoDate(addDays(now, -count));
  }

  // "last Friday" / "on Friday": the most recent such day before today — an
  // expense is something that already happened.
  const weekday = text.match(WEEKDAY_PHRASE);
  if (weekday) {
    const target = WEEKDAYS.indexOf(weekday[1].toLowerCase());
    const back = (now.getDay() - target + 7) % 7 || 7;
    return localIsoDate(addDays(now, -back));
  }

  // "on the 5th": that day of this month, or last month if it is still ahead.
  const ordinal = text.match(ORDINAL_DAY_PHRASE);
  if (ordinal) {
    const day = Number(ordinal[1]);
    if (day >= 1 && day <= 31) {
      const monthOffset = day > now.getDate() ? -1 : 0;
      const date = new Date(now.getFullYear(), now.getMonth() + monthOffset, day);
      if (date.getDate() === day) return localIsoDate(date);
    }
    return null;
  }

  const iso = text.match(/\b(?:on\s+)?(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (!iso) return null;
  const year = Number(iso[1]);
  const month = Number(iso[2]);
  const day = Number(iso[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return localIsoDate(date);
}

function stripDatePhrases(text: string): string {
  // A date's digits may already be masked (see maskNonMoneyNumbers), so the
  // day phrases read both forms.
  const digit = '[0-9\\uE000-\\uE009]';
  return text
    .replace(new RegExp(`(?:\\bon\\s+)?${digit}{4}-${digit}{1,2}-${digit}{1,2}`, 'gi'), ' ')
    .replace(/\bday\s+before\s+yesterday\b/gi, ' ')
    .replace(/\b(?:today|yesterday|tomorrow)(?:['\u2019]s)?\b/gi, ' ')
    .replace(
      new RegExp(
        `(?:\\b|(?<=\\s|^))(?:${digit}{1,2}|${Object.keys(DAY_COUNT_WORDS).join('|')})\\s+days?\\s+ago\\b`,
        'gi',
      ),
      ' ',
    )
    .replace(new RegExp(`\\b(?:last|on|this\\s+past)\\s+(?:${WEEKDAYS.join('|')})\\b`, 'gi'), ' ')
    .replace(
      new RegExp(
        `(?:\\bon\\s+)?(?:\\bthe\\s+)?(?<![\\p{L}\\p{N}])${digit}{1,2}(?:st|nd|rd|th)\\b`,
        'giu',
      ),
      ' ',
    )
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

const CATEGORY_WORDS = new Map<string, CategoryId>(
  CATEGORIES.flatMap((category) => [
    [category.id, category.id],
    [category.label.toLowerCase(), category.id],
    ...category.label
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean)
      .map((word) => [word, category.id] as const),
  ]),
);

const CATEGORY_PHRASE =
  /\b(?:category|tag|label)\s+(?:as\s+)?([\p{L}\p{N}][\p{L}\p{N}& -]{0,40}?)(?=\s+(?:and|then|with|split|on|for|to|in|into|category|tag|label)\b|\s*[,;]|\s*$)/giu;

export function parseVoiceCategory(text: string): CategoryId | null {
  CATEGORY_PHRASE.lastIndex = 0;
  for (let match = CATEGORY_PHRASE.exec(text); match !== null; match = CATEGORY_PHRASE.exec(text)) {
    const phrase = match[1].trim().toLowerCase();
    if (!phrase) continue;
    const category = CATEGORY_WORDS.get(phrase);
    if (category) return category;
  }
  return null;
}

function hasCategoryInstruction(text: string): boolean {
  CATEGORY_PHRASE.lastIndex = 0;
  return CATEGORY_PHRASE.test(text);
}

function stripCategoryPhrase(text: string): string {
  CATEGORY_PHRASE.lastIndex = 0;
  return text
    .replace(CATEGORY_PHRASE, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * The last pass over a description before the review screen shows it. Lifting a
 * category phrase out can leave the conjunction that led to it hanging
 * ("category food and dinner" → "and dinner"), so the tidy runs after, not
 * before. Only notes go through here — the split/people text is read by
 * machine, not by a person, and is left exactly as spoken.
 *
 * The recogniser also ends a sentence the way it would end one in a text
 * message, so "200 for petrol" arrives as "… petrol." and the expense — and
 * every notification about it — read "petrol.". A description is a label, not
 * a sentence: the closing stop, question or exclamation mark goes.
 */
function finalizeNote(note: string): string {
  return tidyNoteConjunctions(stripCategoryPhrase(note))
    .replace(/[\s.?!…。।؟]+$/u, '')
    .trim();
}

/* ─────────────────────────────────────────────────────────────────────────
 * Several expenses in one breath, an optional "make a group", and a nudge
 * toward other languages.
 *
 * The single-expense parser above is the certain core. This layer sits on top
 * for the fuller request: "five rupees for snacks, ten for tea, shopping 1000"
 * is four expenses, not one; "make a group called Goa and add 500" both creates
 * a group and files an expense into it. None of it needs a model or a network —
 * this pure heuristic is the whole of voice parsing.
 * ───────────────────────────────────────────────────────────────────────── */

/** One expense lifted out of a possibly-multi sentence. Always has an amount. */
export interface VoiceExpenseItem {
  amountMinor: bigint;
  amountMajor: number;
  currency: string | null;
  note: string;
  category: CategoryId | null;
}

/**
 * What the sentence says to do about a group: name an existing one, ask for a
 * new one by name, or neither (the screen defaults such expenses to the capture
 * inbox, unassigned).
 */
export type VoiceGroupTarget =
  | { kind: 'existing'; groupId: string }
  | { kind: 'create'; name: string; members?: string[] }
  | null;

/** The whole of what a spoken sentence asked for. */
export interface VoiceParseResult {
  items: VoiceExpenseItem[];
  /** Two bare amounts read as one spoken number (300 and 44 → 344): the amounts as heard. */
  splitAlternative?: [number, number];
  /**
   * The same sentence read one expense per "<amount> for <thing>" clause, before the items
   * are added up into `items`. The voice review shows these as separate cards; filing to the
   * inbox keeps the summed `items`. Absent when it would equal `items`.
   */
  parts?: VoiceExpenseItem[];
  group: VoiceGroupTarget;
  /** Ranked lexical suggestions when the destination still needs confirmation. */
  groupCandidates?: { id: string; name: string }[];
  /** A split count, when one was heard — carried through for the group case. */
  splitCount: number | null;
  /** The cleaned transcript fragment that may name split participants. */
  peopleText: string | null;
  /** A deterministic spoken expense date, when one was heard. */
  expenseDate: string | null;
  /**
   * The spend is the speaker's own ("just for me"), so the screen routes the
   * batch to the private "Me" ledger (A48) instead of a group. Only ever true
   * when no group was named — an explicit group wins over a solo marker.
   */
  personal: boolean;
  /**
   * Who paid, which group and how it divides, as read from the sentence — set
   * whenever the sentence was read at all (null for a bare create-group or a
   * refused command). `intent.hasSocialDetail` says whether anything beyond "I
   * paid, split equally" was said, which is when the review must show it.
   */
  intent: VoiceIntent | null;
  /**
   * The amount of a single expense — what it stands for ("500 each" with three
   * people is 1500) and whether it has to be asked about before saving: a
   * "one fifty" that could be 1.50, recogniser alternatives that disagree, a
   * share with nobody counted, a bare "dollars". Null when nothing was heard or
   * the batch has several expenses with nothing to ask.
   */
  amount: VoiceAmountReading | null;
}

/**
 * True when the spoken amount needs no question: one expense, one reading of
 * it, one currency. The fast path may only skip the review when this holds.
 */
export function amountIsUnambiguous(result: VoiceParseResult): boolean {
  return result.items.length === 1 && isVoiceAmountClear(result.amount);
}

/**
 * When a spoken sentence is clear enough to act on at once — add now, undo
 * after — the action to take; otherwise null and the screen shows the review.
 *
 * Two cases act directly:
 *  - `create-group`: a bare "make a group called Goa" with no expense in it.
 *  - `commit-expense`: exactly one expense with a clear amount and a resolved
 *    destination: a group that exists (named, or the one the mic was opened in),
 *    or just the speaker (`groupId: null`). The group's currency and an equal
 *    split are the defaults the review would have applied anyway. A spoken date
 *    or category is carried by the save, so it does not hold the add back.
 *
 * Everything else — several expenses in a breath, a group to *create* alongside
 * an expense, an unresolved or unnamed destination, or a sentence naming a
 * payer, people or a split (they must be matched to members first) — returns
 * null so the reader sees the review.
 */
export type VoiceAutoAction =
  | { kind: 'create-group'; name: string; members?: string[] }
  | { kind: 'commit-expense'; groupId: string | null };

/** Where the mic was opened from: the destination a sentence naming none falls to. */
export interface VoiceAutoContext {
  launchGroupId?: string | null;
  launchPersonal?: boolean;
  /** Several clear expenses in one sentence ("lunch 200, taxi 300") may all be
   *  added at once — the hold-to-talk pill, which has no review to show them in. */
  allowMany?: boolean;
}

export function voiceAutoAction(
  result: VoiceParseResult,
  _context: VoiceAutoContext = {},
): VoiceAutoAction | null {
  if (
    result.group?.kind === 'create' &&
    result.items.length === 0 &&
    result.group.name.trim().length > 0
  ) {
    return {
      kind: 'create-group',
      name: result.group.name,
      ...(result.group.members ? { members: result.group.members } : {}),
    };
  }

  // Expenses always require the editable review card. The old clean-expense
  // fast path could write a misheard amount, payer, split, or destination unseen.
  return null;
}

/**
 * A spoken money-movement command that is not an expense: settling a debt or
 * reminding someone to pay. The verb and the person's name are pulled out here;
 * the screen resolves the name against the reader's people and reads the amount
 * and direction from the balance (see voice.tsx). `amount` is a spoken partial
 * for a settle ("settle 200 with Ravi"); null means settle the whole balance.
 *
 * Only explicit settle/remind verbs fire this — bare "pay"/"paid" stay expenses,
 * so "I paid 500 for dinner" is untouched. A verb with no name returns null so
 * the sentence falls through to the ordinary expense parse.
 */
export type VoiceMoneyIntent =
  { kind: 'settle'; who: string; amount: number | null } | { kind: 'remind'; who: string };

const REMIND_VERB = /\b(?:remind|nudge|send\s+(?:a\s+)?(?:payment\s+)?reminder\s+to)\b\s*/i;
const SETTLE_VERB =
  /\b(?:settle\s*up|settle|pay\s*back|pay\s*off|clear\s*up|clear\s+(?:the\s+)?(?:balance|dues?))\b\s*/i;
const MARK_SETTLED = /\bmark\s+(.+?)\s+as\s+settled\b/iu;
const NON_PERSON_REMINDER = /^\s*(?:me|myself|us|ourselves)\b/iu;
const NON_PERSON_SETTLEMENT = /\b(?:bill|receipt|expense|hotel|restaurant|tab)\b/iu;
const GENERIC_PERSON_TARGET = /^(?:everyone|everybody|all|all friends|friends|group|the group)$/iu;
const NON_MEMBER_DESTINATION =
  /\b(?:grocery|shopping|packing|todo|to-do|checklist|list|plan|itinerary|agenda)\b/iu;

function isGenericPersonTarget(text: string): boolean {
  return GENERIC_PERSON_TARGET.test(text.trim());
}

/** The person's name out of a settle/remind clause — the words a name is made
 *  of, once the amount, currency and command filler are taken away. Prefers an
 *  explicit "with X" tail; the screen's name matcher does the rest. */
function cleanWho(text: string): string {
  const withClause = text.match(/\bwith\s+(.+)$/iu);
  return (withClause ? withClause[1] : text)
    .replace(/\d[\d.,]*/g, ' ')
    .replace(
      /\b(?:up|to|for|my|me|the|a|an|friend|friends|back|off|pay|paid|paying|settle|settled|remind|nudge|now|please|today|tomorrow|tonight|later|rupees?|rupee|dollars?|dollar|euros?|euro|about|it|money|balance|dues?|owed?|owes)\b/giu,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanInviteName(name: string): string {
  return name
    .replace(/^\s*and\s+/iu, '')
    .replace(/^\s*(?:(?:the|a|an|my|all)\s+)?(?:friend|friends|person|people)\s+/iu, '')
    .trim();
}

export function detectMoneyIntent(transcript: string): VoiceMoneyIntent | null {
  const norm = normalizeTranscript(transcript);

  const remind = norm.match(REMIND_VERB);
  if (remind && remind.index !== undefined) {
    const rest = norm.slice(remind.index + remind[0].length);
    if (NON_PERSON_REMINDER.test(rest)) return null;
    const who = cleanWho(rest);
    if (who && !isGenericPersonTarget(who)) return { kind: 'remind', who };
  }

  const markedSettled = norm.match(MARK_SETTLED);
  if (markedSettled) {
    const who = cleanWho(markedSettled[1]);
    if (who && !isGenericPersonTarget(who)) return { kind: 'settle', who, amount: null };
  }

  const settle = norm.match(SETTLE_VERB);
  if (settle && settle.index !== undefined) {
    const rest = norm.slice(settle.index + settle[0].length);
    if (!/\bwith\b/iu.test(rest) && NON_PERSON_SETTLEMENT.test(rest)) return null;
    const who = cleanWho(rest);
    if (who && !isGenericPersonTarget(who))
      return { kind: 'settle', who, amount: extractAmount(rest) };
  }

  return null;
}

/**
 * A spoken "add someone to a group" — "add Ravi to the latest group", "include
 * Priya and Sam in Goa". One or more names between the verb and the "to/into/in
 * <group>" tail. The screen resolves the group (a named or relative one, via the
 * ordinary parse) and adds a ghost per name.
 *
 * Guarded against the expense it looks like: a sentence with an amount is "add
 * 500 to Goa", not a member add, so any number here returns null and the
 * sentence stays an expense. A verb with no name, a non-group destination such
 * as a shopping list, or no "to/into/in" tail returns null too. The group is NOT
 * resolved here — the caller does that and falls back to the expense parse when
 * nothing resolves.
 */
export function detectAddMember(transcript: string): { names: string[]; noGroup?: true } | null {
  const norm = normalizeTranscript(transcript);
  if (extractAmount(norm) !== null) return null;

  const match = norm.match(/\b(?:add|include|put|invite)\s+(.+?)\s+(?:to|into|in)\b\s+(.+)$/iu);
  if (match && NON_MEMBER_DESTINATION.test(match[2])) return null;
  // "add employee Ravi", "new staff Priya", "add Ravi as an employee": no group
  // named, so the caller adds to the space the mic was opened from.
  const bare = match
    ? null
    : (norm.match(new RegExp(`^\\s*(?:add|new)\\s+(?:an?\\s+|new\\s+)?${STAFF}\\s+(.+)$`, 'iu')) ??
      norm.match(new RegExp(`^\\s*add\\s+(.+?)\\s+as\\s+(?:an?\\s+|my\\s+)?${STAFF}\\s*$`, 'iu')));
  const who = match?.[1] ?? bare?.[1];
  if (!who) return null;

  const names = who
    .replace(/^\s*(?:the|a|an|my)\s+/iu, '')
    .replace(new RegExp(`^(?:new\\s+)?${STAFF}\\s+`, 'iu'), '')
    .split(/\s*,\s*|\s+and\s+|\s*&\s*/iu)
    .map(cleanInviteName)
    .filter((name) => name && !isGenericPersonTarget(name));
  if (names.length === 0) return null;
  return bare ? { names, noGroup: true } : { names };
}

const STAFF = '(?:employee|staff|worker|member)s?';

/**
 * A spoken read-only question about balances — "how much does Ravi owe me",
 * "what's my balance in Goa", "am I settled with Priya". Nothing is written; the
 * screen looks the number up and shows it. `person` carries the name to resolve;
 * `balance` is a group/overall question the screen answers by resolving the
 * group named (and shows nothing when none resolves — it is not a command).
 *
 * A person frame ("does X owe", "I owe X", "settled with X") wins; failing that,
 * a first-person balance question with no name is a `balance`. Anything without
 * a balance word, or without a question framing, returns null so an ordinary
 * expense is never mistaken for a question.
 */
export type VoiceBalanceQuery = { kind: 'person'; who: string } | { kind: 'balance' };

// Frames that name a specific person. The "I owe X" ones lead so "how much do I
// owe Priya" reads Priya, not "I"; the third-person one then excludes "i" as the
// subject so it only catches "how much does Ravi owe".
const QUERY_PERSON_FRAMES: readonly RegExp[] = [
  /\b(?:how much do i owe|what do i owe|do i owe)\s+(.+)$/iu,
  /\bhow much (?:does|do)\s+(?!i\b)(.+?)\s+owe\b/iu,
  /\bdoes\s+(.+?)\s+owe\s+me\b/iu,
  /\b(?:balance|settled(?:\s+up)?)\s+with\s+(.+)$/iu,
];

// Words a person is not — "how much do I owe overall" is a balance question,
// not a debt to someone named "overall". Stripped from a captured name; when
// nothing is left, the frame did not really name a person.
const QUERY_NON_PERSON = /\b(?:overall|in total|total|everyone|everybody|anyone|anybody|all)\b/giu;

/** Only overall directional questions; named people/groups stay in the existing flow. */
export function detectOwedDirection(transcript: string): 'owed' | 'owe' | null {
  const norm = normalizeTranscript(transcript)
    .trim()
    .replace(/[?!.]+$/u, '')
    .trim();
  const suffix =
    '(?: money)?(?: the most| most)?(?: overall| in total| across (?:all )?(?:my )?groups)?';
  if (
    new RegExp(
      '^(?:who (?:owes|owe|was|owns|knows) me|what am i owed|how much am i owed)' + suffix + '$',
      'iu',
    ).test(norm)
  )
    return 'owed';
  if (
    new RegExp(
      '^(?:who do i (?:owe|own|o)|what do i owe|how much do i owe)' + suffix + '$',
      'iu',
    ).test(norm)
  )
    return 'owe';
  return null;
}

export function detectBalanceQuery(transcript: string): VoiceBalanceQuery | null {
  const norm = normalizeTranscript(transcript);

  for (const frame of QUERY_PERSON_FRAMES) {
    const match = norm.match(frame);
    if (match) {
      const who = cleanWho(match[1]).replace(QUERY_NON_PERSON, ' ').replace(/\s+/g, ' ').trim();
      if (who) return { kind: 'person', who };
    }
  }

  if (detectOwedDirection(norm)) return { kind: 'balance' };

  const framed = /\b(?:how much|what(?:'s| is)?|do i|am i|are we)\b/iu.test(norm);
  const aboutBalance = /\b(?:balance|owe|owed|owes|settled)\b/iu.test(norm);
  if (framed && aboutBalance) return { kind: 'balance' };

  return null;
}

/**
 * Native numerals to ASCII, so "५०० रुपये" and "௫" and "٥" all read as numbers.
 *
 * The table moved to `@waves/core` when the SMS parser needed the same one: the
 * bank messages this app reads are written in the same scripts its users speak
 * in, and two copies of a numeral table is two places for a script to go
 * missing. Re-exported under the name this module has always used so nothing
 * that imports it from here has to move.
 */
export const normalizeDigits = normaliseDigits;

function normalizeCurrencyPrefixes(text: string): string {
  return text.replace(/\b(rp|idr)\.?\s*(?=\d)/gi, '$1 ');
}

/**
 * Localized number and currency words from the app's non-English locales, folded
 * into the English vocabulary the parser already understands. This is deliberately
 * a small deterministic bridge, not a translation system: the model remains the
 * broad answer for arbitrary language, while common Hindi/Tamil/Arabic amount
 * commands work even offline.
 */
const LOCALIZED_VOICE_WORDS: ReadonlyMap<string, string> = new Map([
  // Hindi currency and common amount words.
  ['रुपये', 'rupees'],
  ['रुपया', 'rupees'],
  ['रुपए', 'rupees'],
  ['रूपये', 'rupees'],
  ['रूपया', 'rupees'],
  ['रूपए', 'rupees'],
  ['पैसे', 'paise'],
  ['पैसा', 'paise'],
  ['शून्य', 'zero'],
  ['एक', 'one'],
  ['दो', 'two'],
  ['तीन', 'three'],
  ['चार', 'four'],
  ['पांच', 'five'],
  ['पाँच', 'five'],
  ['छह', 'six'],
  ['सात', 'seven'],
  ['आठ', 'eight'],
  ['नौ', 'nine'],
  ['दस', 'ten'],
  ['बीस', 'twenty'],
  ['तीस', 'thirty'],
  ['चालीस', 'forty'],
  ['पचास', 'fifty'],
  ['साठ', 'sixty'],
  ['सत्तर', 'seventy'],
  ['अस्सी', 'eighty'],
  ['नब्बे', 'ninety'],
  ['सौ', 'hundred'],
  ['हजार', 'thousand'],
  ['लाख', 'lakh'],
  ['करोड़', 'crore'],
  // Tamil currency and common amount words.
  ['ரூபாய்', 'rupees'],
  ['ரூபாய்கள்', 'rupees'],
  ['பைசா', 'paise'],
  ['பைசே', 'paise'],
  ['பூஜ்யம்', 'zero'],
  ['ஒன்று', 'one'],
  ['இரண்டு', 'two'],
  ['மூன்று', 'three'],
  ['நான்கு', 'four'],
  ['ஐந்து', 'five'],
  ['ஆறு', 'six'],
  ['ஏழு', 'seven'],
  ['எட்டு', 'eight'],
  ['ஒன்பது', 'nine'],
  ['பத்து', 'ten'],
  ['இருபது', 'twenty'],
  ['முப்பது', 'thirty'],
  ['நாற்பது', 'forty'],
  ['ஐம்பது', 'fifty'],
  ['அறுபது', 'sixty'],
  ['எழுபது', 'seventy'],
  ['எண்பது', 'eighty'],
  ['தொண்ணூறு', 'ninety'],
  ['நூறு', 'hundred'],
  ['ஆயிரம்', 'thousand'],
  ['லட்சம்', 'lakh'],
  ['கோடி', 'crore'],
  // Arabic currency and common amount words.
  ['روبية', 'rupees'],
  ['روبيات', 'rupees'],
  ['روبيه', 'rupees'],
  ['روبي', 'rupees'],
  ['درهم', 'dirhams'],
  ['دراهم', 'dirhams'],
  ['فلس', 'fils'],
  ['فلوس', 'fils'],
  ['صفر', 'zero'],
  ['واحد', 'one'],
  ['واحدة', 'one'],
  ['اثنان', 'two'],
  ['اثنين', 'two'],
  ['اثنتان', 'two'],
  ['اثنتين', 'two'],
  ['ثلاثة', 'three'],
  ['ثلاث', 'three'],
  ['أربعة', 'four'],
  ['اربعة', 'four'],
  ['أربع', 'four'],
  ['اربع', 'four'],
  ['خمسة', 'five'],
  ['خمس', 'five'],
  ['ستة', 'six'],
  ['ست', 'six'],
  ['سبعة', 'seven'],
  ['سبع', 'seven'],
  ['ثمانية', 'eight'],
  ['ثمان', 'eight'],
  ['تسعة', 'nine'],
  ['تسع', 'nine'],
  ['عشرة', 'ten'],
  ['عشر', 'ten'],
  ['عشرون', 'twenty'],
  ['ثلاثون', 'thirty'],
  ['أربعون', 'forty'],
  ['اربعون', 'forty'],
  ['خمسون', 'fifty'],
  ['ستون', 'sixty'],
  ['سبعون', 'seventy'],
  ['ثمانون', 'eighty'],
  ['تسعون', 'ninety'],
  // The same tens as people mostly say them.
  ['عشرين', 'twenty'],
  ['ثلاثين', 'thirty'],
  ['أربعين', 'forty'],
  ['اربعين', 'forty'],
  ['خمسين', 'fifty'],
  ['ستين', 'sixty'],
  ['سبعين', 'seventy'],
  ['ثمانين', 'eighty'],
  ['تسعين', 'ninety'],
  ['مئة', 'hundred'],
  ['مائة', 'hundred'],
  // Two to nine hundred are one written word each.
  ['مئتان', 'two hundred'],
  ['مئتين', 'two hundred'],
  ['مائتان', 'two hundred'],
  ['مائتين', 'two hundred'],
  ['ثلاثمئة', 'three hundred'],
  ['ثلاثمائة', 'three hundred'],
  ['أربعمئة', 'four hundred'],
  ['أربعمائة', 'four hundred'],
  ['اربعمئة', 'four hundred'],
  ['اربعمائة', 'four hundred'],
  ['خمسمئة', 'five hundred'],
  ['خمسمائة', 'five hundred'],
  ['ستمئة', 'six hundred'],
  ['ستمائة', 'six hundred'],
  ['سبعمئة', 'seven hundred'],
  ['سبعمائة', 'seven hundred'],
  ['ثمانمئة', 'eight hundred'],
  ['ثمانمائة', 'eight hundred'],
  ['ثمانيمئة', 'eight hundred'],
  ['ثمانيمائة', 'eight hundred'],
  ['تسعمئة', 'nine hundred'],
  ['تسعمائة', 'nine hundred'],
  ['ألف', 'thousand'],
  ['الف', 'thousand'],
  // Three to ten thousand take the plural ("5 آلاف"), eleven and up may take the
  // accusative ("25 ألفاً"), and two thousand is one word of its own.
  ['آلاف', 'thousand'],
  ['الاف', 'thousand'],
  ['ألاف', 'thousand'],
  ['ألفاً', 'thousand'],
  ['ألفًا', 'thousand'],
  ['الفاً', 'thousand'],
  ['الفًا', 'thousand'],
  ['ألفين', 'two thousand'],
  ['الفين', 'two thousand'],
  ['ألفان', 'two thousand'],
  ['الفان', 'two thousand'],
  ['ألفي', 'two thousand'],
  ['الفي', 'two thousand'],
  ['مليون', 'million'],
]);

const ARABIC_UNITS = new Set([
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
]);
const ARABIC_TENS = new Set([
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
]);

/** Eleven to nineteen are two written words, "five ten": the first word of each. */
const ARABIC_TEENS: ReadonlyMap<string, string> = new Map([
  ...['أحد', 'احد', 'إحدى', 'احدى'].map((w): [string, string] => [w, 'eleven']),
  ...['اثنا', 'اثني', 'اثنتا', 'اثنتي', 'إثنا', 'إثني'].map((w): [string, string] => [w, 'twelve']),
  ...['ثلاثة', 'ثلاث'].map((w): [string, string] => [w, 'thirteen']),
  ...['أربعة', 'اربعة', 'أربع', 'اربع'].map((w): [string, string] => [w, 'fourteen']),
  ...['خمسة', 'خمس'].map((w): [string, string] => [w, 'fifteen']),
  ...['ستة', 'ست'].map((w): [string, string] => [w, 'sixteen']),
  ...['سبعة', 'سبع'].map((w): [string, string] => [w, 'seventeen']),
  ...['ثمانية', 'ثماني', 'ثمان'].map((w): [string, string] => [w, 'eighteen']),
  ...['تسعة', 'تسع'].map((w): [string, string] => [w, 'nineteen']),
]);
const ARABIC_TEEN = new RegExp(
  `(?<![\\p{L}\\p{N}])(و?)(${[...ARABIC_TEENS.keys()].join('|')})\\s+عشرة?(?![\\p{L}\\p{N}])`,
  'gu',
);
const TEEN_VALUES = new Set(['ten', ...ARABIC_TEENS.values()]);

/**
 * Arabic writes "and" as a letter joined to the next word, so the rest of a
 * number ("5 آلاف و500", "ألف وخمسمئة", "خمسة وعشرون ألف") hides behind it and
 * was dropped or read as a second amount. True when `rest`, already translated,
 * continues the number that ended on `previous`. Only a smaller part does (or the
 * tens after a unit: "five and twenty"); anything else may start another expense.
 */
function continuesArabicNumber(previous: string, rest: string): boolean {
  if (ARABIC_UNITS.has(previous)) return ARABIC_TENS.has(rest);
  const small = ARABIC_UNITS.has(rest) || ARABIC_TENS.has(rest) || TEEN_VALUES.has(rest);
  if (previous.endsWith('hundred')) return small;
  if (previous.endsWith('thousand')) {
    return small || rest.endsWith('hundred') || /^\d{1,3}$/.test(rest);
  }
  return false;
}

/**
 * Whether the number starting at `parts[from]` is itself counted in thousands
 * ("50 ألف"): after a thousand that is a second amount, not the rest of the first.
 */
function countsThousands(parts: readonly string[], from: number): boolean {
  for (const part of parts.slice(from)) {
    if (!part.trim()) continue;
    const word = part.normalize('NFKC').replace(/^و/u, '');
    const value = LOCALIZED_VOICE_WORDS.get(word) ?? word;
    if (/(?:thousand|million)$/.test(value) || /^[أا]لفا$/u.test(word)) return true;
    if (!isNumberToken(value)) return false;
  }
  return false;
}

function normalizeLocalizedVoiceWords(text: string): string {
  // The word before, translated: empty once punctuation closes it, so a number
  // never runs on across a comma.
  let previous = '';
  return text
    .replace(ARABIC_TEEN, (_m, and: string, unit: string) => and + (ARABIC_TEENS.get(unit) ?? unit))
    .split(/(\s+)/)
    .map((part, index, parts) => {
      if (/^\s+$/u.test(part)) return part;
      // A token often carries leading/trailing punctuation — a comma, the Arabic
      // comma (،), a Devanagari danda (।), a full stop — as in "रुपये," or
      // "روبية،". Split that off, translate the bare word, then restore the
      // punctuation, so the currency/number word is still recognised (an exact
      // lookup of "रुपये," would miss and leave the token untranslated).
      const match = /^([\p{P}\p{S}]*)(.*?)([\p{P}\p{S}]*)$/u.exec(part);
      if (!match) return part;
      const [, prefix, core, suffix] = match;
      if (!core) {
        if (part) previous = '';
        return part;
      }
      const before = prefix ? '' : previous;
      const word = core.normalize('NFKC');
      let replacement = LOCALIZED_VOICE_WORDS.get(word);
      if (!replacement && /^[أا]لفا$/u.test(word) && isNumberToken(before)) {
        // "25 ألفا": the accusative with its marks left off. On its own the same
        // spelling can mean two thousand, so without a number it is not guessed.
        replacement = 'thousand';
      }
      if (!replacement && word.startsWith('و')) {
        const rest = word.slice(1);
        const value = LOCALIZED_VOICE_WORDS.get(rest) ?? rest;
        const second = before.endsWith('thousand') && countsThousands(parts, index);
        if (!second && continuesArabicNumber(before, value)) replacement = `and ${value}`;
        // Not part of the number before it, but still an amount of its own.
        // Digits, so the word reader cannot add it to the thousand it follows.
        else if (TEEN_VALUES.has(value) && value !== 'ten') {
          replacement = second ? `, ${NUMBER_WORDS.get(value)}` : `and ${value}`;
        }
      }
      previous = suffix ? '' : (replacement ?? word).replace(/^and /, '');
      return replacement ? `${prefix}${replacement}${suffix}` : part;
    })
    .join('');
}

/** A token that is already a number: digits, or a translated number word. */
function isNumberToken(token: string): boolean {
  return /^\d[\d.,]*$/.test(token) || NUMBER_WORDS.has(token) || token.endsWith('hundred');
}

/**
 * Everything before the price idiom: native digits, localized words, then the
 * spoken-amount folds the core owns — Hindi/Tamil/Arabic number words in Latin
 * letters ("do hazaar", "rendu aayiram", "khamsa mia"), Hindi fractions ("dedh
 * sau") and a self-correction ("fifteen sorry fifty").
 */
function preNormalizeVoiceInput(text: string): string {
  return foldSpokenAmountWords(
    normalizeLocalizedVoiceWords(normalizeCurrencyPrefixes(normalizeDigits(text))),
  );
}

function normalizeVoiceInput(text: string): string {
  // The price idiom ("three fifty", "three 50", "3 50" = 350) and "2k" shorthand
  // are folded here, before the number-word reader sums "three fifty" into 53 or
  // the amount patterns see "3" and "50" as two expenses.
  return normaliseSpokenAmounts(preNormalizeVoiceInput(text));
}

/** The whole spoken-number pipeline: a transcript to the digits every reader sees. */
function normalizeTranscript(text: string): string {
  return normalizeSpokenNumbers(collapseAdditionRuns(normalizeVoiceInput(text)));
}

/** Words for numbers, and the Indian/Western multipliers that scale them. */
const NUMBER_WORDS: ReadonlyMap<string, number> = new Map([
  ['zero', 0],
  ['one', 1],
  ['two', 2],
  ['three', 3],
  ['four', 4],
  ['five', 5],
  ['six', 6],
  ['seven', 7],
  ['eight', 8],
  ['nine', 9],
  ['ten', 10],
  ['eleven', 11],
  ['twelve', 12],
  ['thirteen', 13],
  ['fourteen', 14],
  ['fifteen', 15],
  ['sixteen', 16],
  ['seventeen', 17],
  ['eighteen', 18],
  ['nineteen', 19],
  ['twenty', 20],
  ['thirty', 30],
  ['forty', 40],
  ['fourty', 40],
  ['fifty', 50],
  ['sixty', 60],
  ['seventy', 70],
  ['eighty', 80],
  ['ninety', 90],
]);

/** Scaling words. `group` ones close off a chunk ("two thousand five hundred"). */
const NUMBER_MULTIPLIERS: ReadonlyMap<string, { factor: number; group: boolean }> = new Map([
  ['hundred', { factor: 100, group: false }],
  ['thousand', { factor: 1_000, group: true }],
  ['lakh', { factor: 100_000, group: true }],
  ['lakhs', { factor: 100_000, group: true }],
  ['lac', { factor: 100_000, group: true }],
  ['lacs', { factor: 100_000, group: true }],
  ['crore', { factor: 10_000_000, group: true }],
  ['crores', { factor: 10_000_000, group: true }],
  ['million', { factor: 1_000_000, group: true }],
  ['billion', { factor: 1_000_000_000, group: true }],
]);

/**
 * Spoken zero-fillers a person says inside a digit-by-digit amount: "two oh
 * five" (₹205), "two naught five". Speech-to-text often writes the spoken
 * "naught" as "not", so that spelling is handled too — but only inside a run,
 * never as a standalone word (see {@link spokenDigitSequence}); "not" is an
 * ordinary negation and must never mint a number on its own. Kept apart from
 * {@link NUMBER_WORDS} so the compositional adder never sums them as a value.
 */
const SPOKEN_ZERO: ReadonlyMap<string, number> = new Map([
  ['naught', 0],
  ['nought', 0],
  ['oh', 0],
  ['o', 0],
]);

/**
 * Any single word that can appear inside a spoken number. The zero-fillers and
 * "not" are included so a digit-by-digit run stays whole ("two oh five", "two
 * not five") for the callback to read; the callback, not the regex, decides
 * whether "not" is really a zero.
 */
const NUMBER_WORD_RE = [
  ...NUMBER_WORDS.keys(),
  ...NUMBER_MULTIPLIERS.keys(),
  ...SPOKEN_ZERO.keys(),
  'not',
].join('|');

/** A digit group inside a spoken run: "3", "3,000", "3.5". */
const DIGIT_VALUE_RE = String.raw`\d[\d,]*(?:\.\d+)?`;

/** One value in a run — a digit group or a number word — so "3 thousand" reads as one. */
const NUMBER_VALUE_RE = `(?:${DIGIT_VALUE_RE}|${NUMBER_WORD_RE})`;

/** Test for a lone digit token (used to tell "3 thousand" from bare "5 10"). */
const DIGIT_TOKEN = new RegExp(`^${DIGIT_VALUE_RE}$`);

/** Words that introduce a decimal fraction in speech: "point five", "dot five". */
const DECIMAL_WORD_RE = 'point|dot|decimal';

/** A spoken decimal tail — the "point five zero" after a whole number. */
const DECIMAL_TAIL_RE = `(?:[\\s-]+(?:${DECIMAL_WORD_RE})(?:[\\s-]+${NUMBER_VALUE_RE})+)`;

/** True when a run carries a spoken decimal marker. */
const HAS_DECIMAL = new RegExp(`\\b(?:${DECIMAL_WORD_RE})\\b`, 'i');

/**
 * A run of numbers, joined by spaces, hyphens or a linking "and", with an
 * optional spoken decimal tail ("hundred point five"). Digits are allowed
 * alongside words because dictation mixes them — "3 thousand", "5 lakh" — and
 * those must fold to one amount, not split into two. The second alternative
 * catches a bare fraction with no whole part ("point five"), which the callback
 * only rewrites when it sits against money.
 */
const SPOKEN_NUMBER = new RegExp(
  `\\b${NUMBER_VALUE_RE}(?:[\\s-]+(?:and[\\s-]+)?${NUMBER_VALUE_RE})*${DECIMAL_TAIL_RE}?\\b` +
    `|\\b(?:${DECIMAL_WORD_RE})(?:[\\s-]+${NUMBER_VALUE_RE})+\\b`,
  'gi',
);

/**
 * A currency word or symbol — the signal that a nearby number is money.
 *
 * The alphabetic words carry word boundaries so a short token like "rs" cannot
 * match inside an ordinary word ("person" → "pe-rs-on"): without them "one
 * person paid" would read "rs" as currency and mint a false amount.
 */
const CURRENCY_TOKEN = new RegExp(`(?:${CURRENCY_SYMBOL_RE}|\\b(?:${CURRENCY_WORD_ALT})\\b)`, 'i');

/**
 * A currency word or symbol *immediately* after a number — anchored at the start
 * of the following text. Whole-name (CURRENCY_WORD_ALT is longest-first), so a
 * three-word name like "sri lankan rupees" or "new zealand dollars" is caught
 * where a fixed two-word window would clip it and miss the currency signal. The
 * anchor keeps it to true adjacency, so a currency word later in the sentence
 * ("five hundred for dinner, 20 rupees") does not make the earlier run money.
 */
const CURRENCY_AT_START = new RegExp(`^(?:${CURRENCY_SYMBOL_RE}|(?:${CURRENCY_WORD_ALT})\\b)`, 'i');

/** Split-phrase context — a number here is a people count, still worth digitising. */
const SPLIT_BEFORE_WORD = /^(?:among|amongst|between)$/i;
const SPLIT_AFTER_WORD = /^(?:people|persons?|ppl|ways?|folks?|heads?)\b/i;

/** A minor-unit word ("fifty paise", "ninety nine cents") — the number before it is money. */
const MINOR_UNIT_AFTER = /^(?:paise|paisa|cents?|pence|fils)\b/i;

/** The word before a number that says it is what was paid: "paid fifty", "cost twenty". */
const MONEY_VERB_BEFORE = /^(?:paid|spent|spend|cost|costs|charged|worth)$/i;

/** Words a number can follow without being a price ("table for two", "at five", "I am twenty"). */
const NOT_A_PRICE_LEAD =
  /^(?:for|with|of|to|at|in|on|by|from|about|around|than|and|the|are|was|were|you|our|over|under|nearly|almost|only|just|upto|till|until|since|after|before|between|among|amongst)$/i;

/** Nothing but filler around a run: "fifty", "uh, fifty." — the number is the whole message. */
const ONLY_FILLER = /^[\s\p{P}\p{S}]*(?:(?:um+|uh+|er+|hmm+|ok|okay|so)[\s\p{P}\p{S}]*)*$/iu;

/**
 * Fold a spoken minor amount into the major one: "100 rupees 50 paise" →
 * "100.50 rupees", "20 dollars 99 cents" → "20.99 dollars". Runs after the
 * spoken numbers are digits, so both parts are already numeric. The minor part
 * is padded to two places ("5 paise" is 0.05, not 0.5) and the currency word is
 * kept so {@link detectCurrency} still reads it.
 */
function foldMinorUnits(text: string): string {
  // The shared currency alternation, so a qualified name ("Canadian dollars")
  // folds its cents too — a hand-kept subset here dropped the qualifier and lost
  // the 0.99 on "20 Canadian dollars 99 cents". The whole phrase is captured and
  // kept so detectCurrency still reads CAD, not a bare USD "dollars".
  const minorWord = '(?:paise|paisa|cents?|pence|fils)';
  const pattern = new RegExp(
    `(\\d[\\d,]*)\\s+(${CURRENCY_WORD_ALT})\\s+(?:and\\s+)?(\\d{1,2})\\s+${minorWord}\\b`,
    'gi',
  );
  // "3 pounds 60", "12 dollars 50": the pence or cents said with no word for
  // them. Only for the currencies spoken that way, and only when nothing after
  // it makes the second number a price of its own.
  const unnamedMinor = new RegExp(
    `(\\d[\\d,]*)\\s+((?:(?:us|australian|canadian)\\s+)?(?:pounds?|quid|dollars?|bucks?|euros?))\\s+(?:and\\s+)?(\\d{2})(?![\\d.,])(?!\\s*(?:${CURRENCY_WORD_ALT}|${minorWord})\\b)`,
    'gi',
  );
  return text
    .replace(
      pattern,
      (_match, major: string, currency: string, minor: string) =>
        `${major.replace(/,/g, '')}.${minor.padStart(2, '0')} ${currency}`,
    )
    .replace(
      unnamedMinor,
      (_match, major: string, currency: string, minor: string) =>
        `${major.replace(/,/g, '')}.${minor} ${currency}`,
    );
}

/**
 * A minor amount spoken on its own, with no major part before it: "39 cents" is
 * 0.39, not 39. Runs after {@link foldMinorUnits}, so "20 dollars 99 cents" has
 * already been folded and never reaches here. Paise and pence each name one
 * currency, so they become rupees and pounds; cents do not (dollar, euro, …), so
 * the word is dropped and the group's currency applies. Fils is left alone — it
 * is a hundredth of a dirham but a thousandth of a dinar.
 */
function foldBareMinorUnits(text: string): string {
  return text.replace(
    // Grouped digits too — "1,000 cents", and the Indian "1,00,000 paise" —
    // or the match skipped them and the amount was read as whole units.
    /(?<![\d.,])(\d{1,3}(?:,\d{2,3})+|\d+)\s+(paise|paisa|cents?|pence)\b/gi,
    (_match, digits: string, word: string) => {
      const minor = Number(digits.replace(/,/g, ''));
      const amount = `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, '0')}`;
      const unit = word.toLowerCase();
      if (unit.startsWith('pais')) return `${amount} rupees`;
      if (unit === 'pence') return `${amount} pounds`;
      return amount;
    },
  );
}

/**
 * Add up one run of number words: "five hundred and fifty" → 550, "hundred
 * point five" → 100.5.
 *
 * Two modes, split by a spoken decimal word. Before it, the ordinary
 * whole-number arithmetic (units add, a multiplier scales the current chunk, a
 * "group" multiplier like thousand banks it). After it, every value is read as
 * its own fraction digit — "point five zero" is ".50", not ".fifty" — because
 * that is how people speak the part after a decimal.
 */
function spokenRunToNumber(run: string): number | null {
  // A spoken decimal is read exactly by the core ("twenty point zero five" is
  // 20.05, "one point five lakh" 150000); the loop below is the fallback for the
  // spoken zeros it does not know.
  if (HAS_DECIMAL.test(run)) {
    const exact = spokenNumberValue(run);
    if (exact !== null) return Number(exact);
  }
  let total = 0;
  let current = 0;
  let seen = false;
  let fraction: string | null = null; // non-null once a decimal word is passed

  for (const word of run.toLowerCase().split(/[\s-]+/)) {
    if (!word || word === 'and') continue;

    // A stray zero-filler or a spoken-zero "not" that reached the compositional
    // path (a run with a tens word or a multiplier, so it is not a pure digit
    // string) is ignored rather than nulling the whole run — "not five hundred"
    // still reads 500, as it did before "not" was allowed to hold a run together.
    if (word === 'not' || SPOKEN_ZERO.has(word)) continue;

    if (word === 'point' || word === 'dot' || word === 'decimal') {
      // Close the whole-number part; everything after is fraction digits.
      total += current;
      current = 0;
      fraction = '';
      seen = true;
      continue;
    }

    if (fraction !== null) {
      // Fraction digits, each value contributing its own digit(s). A multiplier
      // here ("point five hundred") is not real speech — bail so the run is left
      // as spoken rather than turned into a wrong number.
      if (DIGIT_TOKEN.test(word)) {
        fraction += String(Number.parseInt(word.replace(/,/g, ''), 10));
      } else {
        const unit = NUMBER_WORDS.get(word);
        if (unit === undefined) return null;
        fraction += String(unit);
      }
      seen = true;
      continue;
    }

    // A spoken digit ("3" in "3 thousand") counts as the current chunk, so the
    // multiplier that follows scales it.
    if (DIGIT_TOKEN.test(word)) {
      current += Number.parseFloat(word.replace(/,/g, ''));
      seen = true;
      continue;
    }
    const unit = NUMBER_WORDS.get(word);
    if (unit !== undefined) {
      current += unit;
      seen = true;
      continue;
    }
    const mult = NUMBER_MULTIPLIERS.get(word);
    if (!mult) return null;
    // A bare "hundred"/"thousand" means one of them.
    current = (current === 0 ? 1 : current) * mult.factor;
    if (mult.group) {
      total += current;
      current = 0;
    }
    seen = true;
  }

  let value = total + current;
  if (fraction) value += Number.parseFloat(`0.${fraction}`);
  return seen && value > 0 ? value : null;
}

/** A word that can be one digit of a spoken digit-string: a 0–9 word or a zero-filler. */
function isSingleDigitWord(word: string): boolean {
  const unit = NUMBER_WORDS.get(word);
  if (unit !== undefined) return unit <= 9;
  return SPOKEN_ZERO.has(word);
}

/**
 * Read a run as a string of individual digits, the way an Indian-English speaker
 * dictates an amount: "two oh five" → "205", "two five" → "25". This is the
 * digit-sequence reading, distinct from the compositional arithmetic in
 * {@link spokenRunToNumber} ("twenty five" → 25, "two hundred five" → 205).
 *
 * It applies only when every word is a single digit (0–9), a spoken zero ("oh",
 * "naught"), or a "not" that speech-to-text wrote for a spoken zero. A tens word
 * (twenty…ninety), a multiplier (hundred, lakh…), a decimal or a bare digit
 * token all mean the run is compositional, so this returns null and the caller
 * falls back to {@link spokenRunToNumber}.
 *
 * "not" is the dangerous one — an ordinary negation, not a number. It is read as
 * a zero only when it sits *inside* the run, flanked on both sides by number
 * words, and only when the run is money-adjacent (`moneyAdjacent`), so a plain
 * "I did not pay 500" can never fold a phantom 0 into an amount.
 */
function spokenDigitSequence(words: readonly string[], moneyAdjacent: boolean): string | null {
  let digits = '';
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const unit = NUMBER_WORDS.get(word);
    if (unit !== undefined) {
      if (unit > 9) return null; // a tens/teens word — this run is compositional
      digits += String(unit);
      continue;
    }
    if (SPOKEN_ZERO.has(word)) {
      digits += '0';
      continue;
    }
    if (word === 'not') {
      const flanked = digits.length > 0 && i + 1 < words.length && isSingleDigitWord(words[i + 1]);
      if (!flanked || !moneyAdjacent) return null;
      digits += '0';
      continue;
    }
    return null; // a digit token, multiplier or decimal word — not a pure digit run
  }
  return digits.length > 0 ? digits : null;
}

/**
 * Rewrite spoken numbers as digits, so the digit-based patterns above see them.
 *
 * Dictation hands back what was said, and what people say is "five hundred
 * rupees", not "500 rupees" — every amount pattern here is `\d`-based, so
 * without this the sentence parses to no amount at all and the expense is
 * silently dropped.
 *
 * Deliberately conservative: a run is only rewritten when it carries a
 * multiplier ("five hundred"), sits against a currency word ("twenty rupees"),
 * or sits in a split-count phrase ("split among five", "five people") — where
 * the number is a people count that extractSplitCount, being digit-only, would
 * otherwise miss. A bare small number in any other context is left alone,
 * because "one of us" and "table for two" are ordinary speech, and turning them
 * into digits would invent an amount out of a sentence that never named one.
 */
export function normalizeSpokenNumbers(text: string): string {
  const digitised = text.replace(SPOKEN_NUMBER, (run, offset: number, whole: string) => {
    const words = run
      .toLowerCase()
      .split(/[\s-]+/)
      .filter((w: string) => w && w !== 'and');
    const hasMultiplier = words.some((w: string) => NUMBER_MULTIPLIERS.has(w));
    const hasDigit = words.some((w: string) => DIGIT_TOKEN.test(w));
    const hasDecimal = HAS_DECIMAL.test(run);
    // A run that already carries a bare digit but no scale word and no decimal is
    // left exactly as spoken: "5 10" is two amounts (two expenses), not fifteen,
    // and a lone "3000" is already a number. Only a digit joined to a scale word
    // ("3 thousand", "5 lakh") or a spoken decimal ("100 point five") is folded.
    if (hasDigit && !hasMultiplier && !hasDecimal) return run;
    const after = whole.slice(offset + run.length).trimStart();
    const before = whole.slice(0, offset).trimEnd();
    const prevWord = before.split(/\s+/).pop() ?? '';
    // Whole currency name right after the run, so a three-word qualified name
    // ("sri lankan rupees", "new zealand dollars") reads as currency where a
    // fixed two-word window clipped it and let the spoken amount slip through
    // unconverted. Anchored, so only true adjacency counts.
    const nextIsCurrency = CURRENCY_AT_START.test(after);
    const prevIsCurrency = CURRENCY_TOKEN.test(prevWord);
    const nextIsMinor = MINOR_UNIT_AFTER.test(after);
    const splitContext = SPLIT_BEFORE_WORD.test(prevWord) || SPLIT_AFTER_WORD.test(after);
    // Further signs a bare number is the amount: a spoken decimal with a whole
    // part ("twenty point zero five"), a paying verb before it ("paid fifty"),
    // or nothing else said at all ("fifty").
    const wholeDecimal = hasDecimal && !/^\s*(?:point|dot|decimal)\b/i.test(run);
    const paidBefore = MONEY_VERB_BEFORE.test(prevWord);
    const alone = ONLY_FILLER.test(before) && ONLY_FILLER.test(after);
    // "lunch fifty", "tea twenty and cab fifty": a number that closes a clause right
    // after a plain word is its price. Single digits ("lunch for two") stay words.
    const priceAfterNoun =
      /^(?:$|[,;.]|(?:and|then)\b)/i.test(after) &&
      /^[a-z]{3,}$/i.test(prevWord) &&
      !NOT_A_PRICE_LEAD.test(prevWord) &&
      (spokenRunToNumber(run) ?? 0) >= 10;
    if (
      !hasMultiplier &&
      !priceAfterNoun &&
      !nextIsCurrency &&
      !prevIsCurrency &&
      !splitContext &&
      !nextIsMinor &&
      !wholeDecimal &&
      !paidBefore &&
      !alone
    ) {
      return run;
    }
    // A money-adjacent run of only single digits ("two oh five", "two not five")
    // is a digit-string an Indian-English speaker spelled out — read it as the
    // concatenated digits, not the sum {@link spokenRunToNumber} would give.
    // "not" is treated as a spoken zero only against currency, never a split count.
    const moneyForNot = nextIsCurrency || prevIsCurrency || nextIsMinor;
    const digitSeq = spokenDigitSequence(words, moneyForNot);
    if (digitSeq !== null) return digitSeq;
    const value = spokenRunToNumber(run);
    return value === null ? run : String(value);
  });
  // Now that both parts are digits, fold a spoken minor amount ("… 50 paise")
  // into the major one, then read one spoken alone ("39 cents") as a fraction.
  return foldBareMinorUnits(foldMinorUnits(digitised));
}

/** A minor-unit word, for reading "… fifty paise" as part of an addition term. */
const MINOR_UNIT_WORD_RE = '(?:paise|paisa|cents?|pence|fils)';

/**
 * One amount in an addition run: a spoken/written number (with an optional
 * decimal tail), an optional currency word, and an optional spoken minor tail
 * ("five rupees fifty paise"). Deliberately stops at description words, so a
 * term is only ever an amount — "for tea" is never swallowed.
 */
const ADDITION_TERM_RE =
  `${NUMBER_VALUE_RE}(?:[\\s-]+(?:and[\\s-]+)?${NUMBER_VALUE_RE})*${DECIMAL_TAIL_RE}?` +
  `(?:[\\s-]+(?:${CURRENCY_WORD_ALT})\\b)?` +
  `(?:[\\s-]+(?:and[\\s-]+)?${NUMBER_VALUE_RE}[\\s-]+${MINOR_UNIT_WORD_RE}\\b)?`;

/** The explicit "add these up" signal between two amounts: the word "plus" or a "+". */
const ADDITION_CONNECTIVE_RE = String.raw`\s*(?:\bplus\b|\+)\s*`;

/**
 * A run of amounts to sum into one: a first amount, one or more "plus"/"+"-joined
 * amounts, then any number of comma-continued *bare* amounts. The comma tail only
 * extends the sum while each piece is a bare amount followed by another comma, a
 * "plus", or the end — a comma piece that carries a description ("… , 10 for tea")
 * is left for the ordinary multi-expense split, so distinct items stay distinct.
 */
const ADDITION_RUN_RE = new RegExp(
  `\\b(?:${ADDITION_TERM_RE})(?:${ADDITION_CONNECTIVE_RE}(?:${ADDITION_TERM_RE}))+` +
    `(?:\\s*,\\s*(?:${ADDITION_TERM_RE})(?=\\s*(?:,|\\+|\\bplus\\b|$)))*`,
  'gi',
);

/** Split an addition run into its terms, on "plus"/"+" or a comma. */
const ADDITION_SPLIT_RE = /\s*(?:\bplus\b|\+)\s*|\s*,\s*/i;

/** Any currency symbol or word — to find a run's primary currency and re-emit it. */
const CURRENCY_ANY_RE = new RegExp(`${CURRENCY_SYMBOL_RE}|\\b(?:${CURRENCY_WORD_ALT})\\b`, 'i');

/** A minor-unit total back to a major string, exact for the currency's own scale. */
function minorToMajorString(minor: bigint, scale: number): string {
  if (scale <= 1) return minor.toString();
  const scaleBig = BigInt(Math.round(scale));
  const whole = minor / scaleBig;
  const rem = minor % scaleBig;
  if (rem === 0n) return whole.toString();
  const fracDigits = String(scale).length - 1;
  return `${whole}.${rem.toString().padStart(fracDigits, '0')}`;
}

/**
 * Add up one "plus"-joined run into a single amount, or null to leave it be.
 *
 * The sum is done in minor units, currency-aware (so JPY is not inflated and a
 * paise/cents tail lands in the right place), to avoid float drift. A run's
 * primary currency is the first one it names; every term is read in that
 * currency, and a term that carries a *different* currency makes the whole run
 * bail (no cross-currency conversion is invented) — the sentence then keeps its
 * existing, well-tested multi-expense behaviour. The primary currency word is
 * re-emitted so downstream currency detection still reads it.
 */
function sumAdditionRun(run: string): string | null {
  const terms = run
    .split(ADDITION_SPLIT_RE)
    .map((term) => term.trim())
    .filter(Boolean);
  if (terms.length < 2) return null;

  let primaryText: string | null = null;
  for (const term of terms) {
    const match = term.match(CURRENCY_ANY_RE);
    if (match) {
      primaryText = match[0];
      break;
    }
  }
  const primaryCode = primaryText ? detectCurrency(primaryText) : null;

  let totalMinor = 0n;
  for (const term of terms) {
    // A term that names its own currency must match the run's; a differing one
    // means this is not a single-currency sum, so leave the run untouched.
    const ownCode = detectCurrency(term);
    if (ownCode && primaryCode && ownCode !== primaryCode) return null;
    // A bare term ("sixty") is read in the run's currency, so its decimals and
    // minor units scale the same as the terms that named one.
    const hasOwnCurrency = CURRENCY_ANY_RE.test(term);
    const forNorm = hasOwnCurrency || !primaryText ? term : `${term} ${primaryText}`;
    const major = extractAmount(normalizeSpokenNumbers(forNorm));
    if (major === null) return null;
    totalMinor += toVoiceMinorUnits(major, primaryCode);
  }

  const scale =
    primaryCode && isCurrencyCode(primaryCode) ? Number(minorUnitScale(primaryCode)) : 100;
  const major = minorToMajorString(totalMinor, scale);
  return primaryText ? `${major} ${primaryText}` : major;
}

/**
 * Collapse every "plus"/"+"-joined run of amounts into one summed amount, so a
 * dictated "twenty rupees plus fifty rupees plus five rupees" becomes one
 * ₹75 expense rather than three. Runs with no "plus" are untouched, so ordinary
 * comma/"and"-separated items ("5 for snacks, 10 for tea") stay separate
 * expenses, and the compositional "and" ("five hundred and fifty") is unaffected.
 */
export function collapseAdditionRuns(text: string): string {
  return text.replace(ADDITION_RUN_RE, (match) => sumAdditionRun(match) ?? match);
}

/**
 * A spoken "make a group" and the name it gives.
 *
 * Matches "create/make/start/new/open [a] [new] group [called/named/for] X",
 * where X runs to the first joining word ("and", "then", ",") or the end.
 * Returns the trimmed name and the sentence with that whole clause cut out, so
 * what remains can still be parsed for expenses ("make a group Goa and add 500
 * for lunch" leaves "add 500 for lunch"). Null when no such intent is heard.
 */
/** Words that follow "with" in a group's own name, never a person ("Friends with Benefits"). */
const NOT_A_PERSON =
  /^(?:benefits?|kids?|children|family|friends|colleagues|pets?|cousins?|parents|roommates?|flatmates?|everyone|everybody|us|me|them|all|others|team|staff|neighbou?rs?)$/iu;
const PERSON_NAME = /^\p{Lu}[\p{L}'’.-]*(?:\s+\p{Lu}[\p{L}'’.-]*){0,2}$/u;

/**
 * "goa trip with Ravi, Priya and Arjun" → the name and the people. Names only count when every
 * piece is capitalised like a name (the transcript capitalises people, not common nouns) and is
 * not a word a group name ends in; anything else leaves the name whole.
 */
function splitGroupPeople(
  after: string,
  known: readonly string[],
): { name: string; members: string[]; rest: string } | null {
  const head = after.match(/^(.*?)\s+with\s+(.+)$/iu);
  if (!head) return null;
  const pieces = (head[2] ?? '').split(/\s*,\s*|\s+(?:and|then|plus|also)\s+/iu).filter(Boolean);
  const members: string[] = [];
  for (const piece of pieces) {
    const name = piece.trim().replace(/[.\s]+$/u, '');
    // Someone the reader already knows counts in any case ("with ravi"); an unknown name has to look
    // like one (capitalised, not a word a group name ends in).
    const isKnown = known.some((person) => nameMatches(name, person));
    if (
      !isKnown &&
      (!PERSON_NAME.test(name) || name.split(/\s+/).some((word) => NOT_A_PERSON.test(word)))
    )
      break;
    members.push(name);
  }
  const name = (head[1] ?? '').trim().replace(/[.\s]+$/u, '');
  if (members.length === 0 || !name) return null;
  return { name, members, rest: pieces.slice(members.length).join(' ') };
}

export function detectCreateGroup(
  transcript: string,
  known: readonly string[] = [],
): { name: string; rest: string; members?: string[] } | null {
  const pattern =
    /\b(?:create|make|start|open|add|new)\s+(?:a\s+)?(?:new\s+)?group\s+(?:called|named|for|titled|as|:)?\s*/i;
  const head = transcript.match(pattern);
  if (!head || head.index === undefined) return null;

  const after = transcript.slice(head.index + head[0].length);
  const withPeople = splitGroupPeople(after, known);
  if (withPeople && !/^(?:and|then|plus|also)\b/i.test(withPeople.name)) {
    return {
      name: withPeople.name,
      members: withPeople.members,
      rest: (transcript.slice(0, head.index) + ' ' + withPeople.rest).trim(),
    };
  }
  // The name is everything up to a joining word that starts the next clause, or
  // the end. "with" is allowed inside names ("Friends with Kids").
  const nameMatch = after.match(/^(.*?)(?:\s+(?:and|then|plus|also)\b|\s*[,;]|$)/i);
  const name = (nameMatch?.[1] ?? after).trim().replace(/[.\s]+$/, '');
  if (!name) return null;
  // A name that opens with a joining word is not a name: "create a group and add
  // 100" names nothing. Treat the clause as missing so the rest parses normally.
  if (/^(?:and|then|plus|also)\b/i.test(name)) return null;

  // Consume the whole name match — name *and* the joining word that ended it
  // ("and", a comma) — so the joiner does not lead the leftover sentence.
  const consumed = head[0].length + (nameMatch?.[0]?.length ?? after.length);
  const rest = (
    transcript.slice(0, head.index) +
    ' ' +
    transcript.slice(head.index + consumed)
  ).trim();
  return { name, rest };
}

/**
 * What people put between two spoken expenses. Captured, not discarded, because
 * a fragment with no amount is folded back into a priced neighbour and the word
 * that joined them belongs in the description.
 *
 * The comma will not cut a number in half. "60,000 rupees" was being split into
 * "60" and "000 rupees" — one expense for sixty, with the currency stranded in
 * a fragment that was then dropped for holding no amount worth keeping. Indian
 * grouping made it worse: "1,20,000" came back as two expenses, one rupee and
 * twenty. A comma with a digit hard against it is a thousands separator, and
 * `(?!\d)` is the whole of the rule — a real separator has a space, a letter or
 * the end of the sentence after it, never another digit.
 *
 * The cost is "5,10 tea" written without the space, which now reads as five
 * hundred and ten. That is the rarer sentence, and a grouped amount is what
 * people actually say.
 */
const SEGMENT_SEPARATOR = /(\s*,(?!\d)\s*|\s+and\s+|\s*;\s*|\s+then\s+|\n+)/i;

/**
 * The mark or word that joined two fragments, written the way it would be typed
 * back into a description: ", " after a comma, " and " around a conjunction.
 *
 * Only glue the tidy above can take back out again is ever written back. A line
 * break says nothing, and "then" narrates a sequence rather than joining a list
 * — "coffee then tax" is not how anyone describes one bill, and a "then" left
 * stranded by a name or a category coming out of the note could never be
 * removed. Both collapse to the plain space the split used to leave behind.
 */
function separatorGlue(separator: string): string {
  const joiner = separator.replace(/\s+/gu, ' ').trim();
  if (IS_NOTE_GLUE_PUNCTUATION.test(joiner)) return `${joiner} `;
  return NOTE_CONJUNCTIONS.has(noteToken(joiner)) ? ` ${joiner} ` : ' ';
}

/**
 * The sentence broken into one piece per expense.
 *
 * People list expenses with commas and "and" ("5 for snacks, 10 for tea and 20
 * for the cab"), and also just by starting the next amount ("snacks 5 tea 10").
 * We split on the explicit separators first; any piece that still holds more
 * than one currency-adjacent amount is split again just before each amount, so
 * a run with no commas still comes apart. Pieces with no amount are dropped by
 * the caller.
 *
 * A piece put back together keeps the word it was split on, so a single-price
 * sentence still reads as one: "800 rupees for dress and biscuits" is one bill
 * for "dress and biscuits", never for "dress biscuits".
 */
function segmentExpenses(text: string): string[] {
  // Take out "split among 4" / "4 people" first, so the count is never scanned
  // as an amount and turned into a phantom expense. The caller keeps the count
  // separately (extractSplitCount reads the untouched body), so nothing is lost.
  const withoutCount = text.replace(new RegExp(SPLIT_COUNT.source, 'gi'), ' ');

  // With a capturing separator, split alternates fragment, separator, fragment.
  // Each fragment remembers the separator that came before it, so a fold can put
  // it back. Consecutive separators around an empty fragment ("tea,, 30") keep
  // the first, which is the one that reads.
  const parts = withoutCount.split(SEGMENT_SEPARATOR);
  const fragments: { text: string; separatorBefore: string }[] = [];
  let carriedSeparator = '';
  for (let index = 0; index < parts.length; index += 1) {
    if (index % 2 === 1) {
      if (!carriedSeparator) carriedSeparator = parts[index];
      continue;
    }
    const piece = parts[index].trim();
    if (!piece) continue;
    fragments.push({ text: piece, separatorBefore: carriedSeparator });
    carriedSeparator = '';
  }

  // A separator only starts a new expense when a *price* follows it: "5 snacks
  // and 10 tea" is two, but "bread and tea 300" is one bill whose note happens
  // to contain "and". So an amountless fragment is not its own expense — it is
  // words belonging to a neighbouring priced one. Fold each into the next priced
  // fragment (a leading label like "bread and…"); any left over at the end joins
  // the last priced fragment ("…300 and tax"). The joining word is put back with
  // the fragment so the description stays the sentence that was spoken. A wholly
  // amountless transcript keeps its single fragment, which the caller then drops
  // for having no amount.
  const hasAmount = (piece: string): boolean => /\d[\d,]*(?:\.\d+)?/.test(piece);
  const merged: string[] = [];
  let pending = '';
  let pendingSeparator = '';
  for (const fragment of fragments) {
    const glue = separatorGlue(fragment.separatorBefore);
    if (hasAmount(fragment.text)) {
      merged.push(pending ? `${pending}${glue}${fragment.text}` : fragment.text);
      pending = '';
      pendingSeparator = '';
    } else if (pending) {
      pending = `${pending}${glue}${fragment.text}`;
    } else {
      pending = fragment.text;
      // How this run of amountless words attaches to the priced fragment before
      // it, kept for the trailing case ("coffee 50 and tax").
      pendingSeparator = fragment.separatorBefore;
    }
  }
  if (pending) {
    if (merged.length > 0)
      merged[merged.length - 1] =
        `${merged[merged.length - 1]}${separatorGlue(pendingSeparator)}${pending}`;
    else merged.push(pending);
  }

  const pieces: string[] = [];
  const amountRe = /\d[\d,]*(?:\.\d+)?/g;
  for (const piece of merged) {
    // Where each amount starts. One or none leaves the piece whole; several
    // means a run with no separators ("5 snacks 10 tea"), cut just before every
    // amount after the first so each amount keeps the words that follow it. The
    // text before the first amount stays with it (a label may lead: "snacks 5").
    const starts: number[] = [];
    amountRe.lastIndex = 0;
    for (let m = amountRe.exec(piece); m !== null; m = amountRe.exec(piece)) starts.push(m.index);
    if (starts.length <= 1) {
      pieces.push(piece);
      continue;
    }
    for (let i = 0; i < starts.length; i += 1) {
      const from = i === 0 ? 0 : starts[i];
      const to = i + 1 < starts.length ? starts[i + 1] : piece.length;
      const chunk = piece.slice(from, to).trim();
      if (chunk) pieces.push(chunk);
    }
  }
  return pieces.filter(Boolean);
}

/**
 * Parse a transcript into one or more expenses, plus any group instruction.
 *
 * Pure and model-free: the whole of voice parsing, no network required.
 * A create-group clause is lifted out first; the rest is segmented, each segment
 * parsed for an amount/currency/note, and segments with no amount dropped. A
 * currency named in one segment carries to later segments that name none, so
 * "5 rupees snacks, 10 tea" makes both INR. When exactly one expense and no new
 * group are found, the named existing group (if any) is attached.
 */
export interface VoiceParseContext extends Pick<
  VoiceIntentContext,
  'members' | 'currentGroupId' | 'now' | 'learned' | 'families'
> {
  /**
   * The recogniser's other readings of the same speech (n-best), best first,
   * without the primary transcript. When they disagree with it on the amount
   * ("fifteen" / "fifty"), the result asks instead of picking; a name is
   * scored across all of them too.
   */
  readonly alternatives?: readonly string[];
  /** Names of people the reader already knows, so "create group X with ravi" reads ravi as a person. */
  readonly knownPeople?: readonly string[];
}

/** At most this many alternatives are read; the recogniser's tail is noise. */
const MAX_ALTERNATIVES = 4;

/** "3 days ago" stays readable for the date reader; every other date is hidden. */
const keepDaysAgo = (_span: unknown, after: string): boolean => /^\s*days?\s+ago\b/i.test(after);

/**
 * A group's own name said in the sentence ("snacks, QA Goa Trip") is where the
 * expense goes, not what it was for, even when the sentence did not settle on
 * that group. Whole multi-word names only: a one-word group may be a real note.
 */
function withoutGroupNames(
  note: string,
  groups: readonly VoiceGroupRef[],
  digitNamesOnly = false,
): string {
  let out = note;
  for (const group of groups) {
    const words = tokenize(group.name ?? '');
    // Said glued, the intent reader already routes it by name.
    if (digitNamesOnly && out.toLowerCase().includes((group.name ?? '').toLowerCase())) continue;
    // A name with digits ("QA2dev26NovB") is never a note, and its digits must not be read as money.
    if (
      digitNamesOnly
        ? !/\d/.test(group.name ?? '')
        : words.length < 2 && !/\d/.test(group.name ?? '')
    )
      continue;
    // A name with digits may be heard with spaces anywhere ("QA 2 dev 26 Nov B").
    const esc = (part: string): string => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const name = /\d/.test(group.name ?? '')
      ? Array.from(words.join('')).map(esc).join('\\s*')
      : words.map(esc).join('\\s+');
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${name}(?![\\p{L}\\p{N}])`, 'giu'), ' ');
  }
  return out === note ? note : out.replace(/\s{2,}/g, ' ').trim();
}

/**
 * "one lakh twenty": the other reading of a lakh/crore followed by a bare tens
 * word or number, as minor units. Spoken, it is 1,20,000 as often as 1,00,020.
 */
function lakhTailRival(text: string, currency: string | null): bigint | null {
  const m =
    /\b(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:lakhs?|lacs?|crores?)\s+(\d{1,2}|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b(?!\s*(?:thousand|hundred|k\b|lakh|crore))/i.exec(
      text,
    );
  if (!m) return null;
  const num = (word: string): number => NUMBER_WORDS.get(word.toLowerCase()) ?? Number(word);
  const scale = /^cr/i.test(/(lakhs?|lacs?|crores?)/i.exec(m[0])?.[0] ?? '') ? 10_000_000 : 100_000;
  return toVoiceMinorUnits(num(m[1]) * scale + (num(m[2]) * scale) / 100, currency);
}

/**
 * A bare amount directly joined to the next by "and" ("2000 and 500 tip") is one amount in pieces.
 * A count before a noun ("3 beers for 600", "2 coffees for 100") is not an amount: never summed.
 */
function bareJoinedByAnd(items: readonly VoiceExpenseItem[], sentence: string): boolean {
  const text = sentence.replace(/(\d),(?=\d)/g, '$1');
  return items
    .filter((item) => !item.note.trim())
    .every((item) =>
      new RegExp(`(?:^|[^\\d.])${item.amountMajor}\\s*(?:k\\s*)?and\\s+\\D?\\d`, 'i').test(text),
    );
}

/** The pieces of one amount ("2000 and 500 tip"), added up as one item. */
function sumBareItems(items: VoiceExpenseItem[]): VoiceExpenseItem {
  const amountMinor = items.reduce((sum, item) => sum + item.amountMinor, 0n);
  const top = largest(items);
  return {
    ...top,
    amountMinor,
    amountMajor: Number(minorToDecimal(amountMinor, top.currency)),
    note: items
      .map((item) => item.note.trim())
      .filter(Boolean)
      .join(' '),
  };
}

/**
 * Several priced items in one sentence become one expense per currency (the
 * amounts add up, the note lists them), unless the sentence says who owes what
 * ("Alice owes 300"): that is one split, not a list.
 */
function mergeItemsByCurrency(items: VoiceExpenseItem[], sentence: string): VoiceExpenseItem[] {
  // Bare numbers ("5 10") name no items, so nothing says they belong together.
  if (items.length < 2 || items.some((item) => !item.note.trim())) return items;
  if (/\bowes?\b|\bowed\b/i.test(sentence)) return items;
  return groupByCurrency(items).map((group) => {
    if (group.length === 1) return group[0];
    const currency = group[0].currency;
    const amountMinor = group.reduce((sum, item) => sum + item.amountMinor, 0n);
    return {
      ...largest(group),
      amountMinor,
      amountMajor: Number(minorToDecimal(amountMinor, currency)),
      note: itemList(group, currency, MAX_VOICE_NOTE_CHARS),
      category: largest(group).category ?? CategoryId.Other,
    };
  });
}

export function parseVoiceExpenses(
  transcript: string,
  groups: readonly VoiceGroupRef[],
  context: VoiceParseContext = {},
): VoiceParseResult {
  // "300 and 44" is one spoken 344; the two-expense reading rides along as a choice.
  const joined = joinSpokenAmounts(normalizeTranscript(transcript));
  if (!joined) return parseVoiceExpensesAsHeard(transcript, groups, context);
  const merged = parseVoiceExpensesAsHeard(joined.text, groups, context);
  return merged.items.length === 1
    ? { ...merged, splitAlternative: [joined.first, joined.second] }
    : parseVoiceExpensesAsHeard(transcript, groups, context);
}

function parseVoiceExpensesAsHeard(
  transcript: string,
  groups: readonly VoiceGroupRef[],
  context: VoiceParseContext,
): VoiceParseResult {
  if (UNSUPPORTED_GLOBAL_EXPENSE_INTENT.test(transcript))
    return {
      items: [],
      group: null,
      splitCount: null,
      peopleText: null,
      expenseDate: null,
      personal: false,
      intent: null,
      amount: null,
    };

  // The date is read before the non-money numbers are hidden; everything after
  // reads the masked sentence, so "on the 5th" or "at 7" is never an amount.
  // A group's own digits ("QA 2 dev 26 Nov B") are not money or a date: lifted before masking.
  // A full numbered name ("testing1", "testing 1") is bound first, so it routes like any group.
  const unmasked = withoutGroupNames(
    bindGroupNameNumbers(normalizeTranscript(transcript), [
      ...groups,
      ...unitCandidates(context.families),
    ]),
    groups,
    true,
  );
  const normalized = maskNonMoneyNumbers(unmasked, keepDaysAgo);
  const created = detectCreateGroup(normalized, context.knownPeople ?? []);

  // Who paid, which group, how it splits. When the sentence says any of that
  // (and is not a repayment — "Ravi paid me back" stays refused), the words that
  // said it are taken out before the amounts and the note are read, so "Vivek 300
  // Renee 200" is one split and not two expenses, and "Vivek" is a payer rather
  // than a word in the description.
  const intent = created
    ? null
    : parseVoiceIntent(unmasked, {
        groups,
        members: context.members,
        families: context.families,
        currentGroupId: context.currentGroupId,
        now: context.now,
        // The recogniser's other hypotheses, read the same way, so a name is
        // scored across all of them.
        alternatives: context.alternatives?.map(normalizeTranscript),
        learned: context.learned,
      });
  // Money handed over ("Vivek gave me 400") is not an expense at all. A
  // repayment ("paid me back") is already refused clause by clause below, so a
  // neighbouring safe expense in the same breath survives.
  const transfer = intent?.notes.includes('looks_like_transfer') === true;
  if (transfer && !UNSUPPORTED_EXPENSE_CLAUSE.test(normalized))
    return {
      items: [],
      group: null,
      splitCount: null,
      peopleText: null,
      expenseDate: null,
      personal: false,
      intent,
      amount: null,
    };
  const readIntent =
    intent !== null && !transfer && (intent.hasSocialDetail || intent.groupHint !== undefined);
  const sentence = readIntent ? intent.remainder : normalized;

  const expenseDate =
    parseVoiceExpenseDate(unmasked) ?? (readIntent ? (intent.date ?? null) : null);
  const category = parseVoiceCategory(sentence);
  // Strip the routing lead-in ("assign to group …", "put it in …") after any
  // create-group clause is lifted, so the destination name and the notes are
  // read from the clean remainder.
  let body = stripDatePhrases(stripAssignmentLeadIn(created ? created.rest : sentence));
  // The Hinglish day words the intent turned into a date ("kal 300 ka petrol").
  if (readIntent)
    body = body
      .replace(/\b(?:aaj|kal|parso)\b/gi, ' ')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();

  // The group is settled before the notes are built, so each note can have the
  // named group's words taken out ("dinner on the Goa trip" → note "dinner").
  let group: VoiceGroupTarget = null;
  let matchedName: string | null = null;
  if (created) {
    group = {
      kind: 'create',
      name: created.name,
      ...(created.members ? { members: created.members } : {}),
    };
  } else if (groups.length > 0 && detectRelativeGroup(body)) {
    // "the latest / last / recent group" — resolve to the most recent group.
    // The list arrives most-recent-first, so position 0 is that group. The
    // phrase is lifted before matching and note-building so "latest"/"group"
    // never tip a name match or land in a description.
    group = { kind: 'existing', groupId: groups[0].id };
    matchedName = groups[0].name;
    body = stripRelativeGroupPhrase(body);
  } else if (readIntent && intent.groupSource === 'named' && intent.targetGroupId) {
    // "…in Goa trip group": the intent read the name (fuzzily) and its words are
    // already out of the sentence.
    group = { kind: 'existing', groupId: intent.targetGroupId };
    matchedName = groups.find((candidate) => candidate.id === intent.targetGroupId)?.name ?? null;
  } else if (
    readIntent &&
    (intent.groupSource === 'ambiguous' || intent.groupSource === 'unresolved')
  ) {
    // A group was named but is not (clearly) one of the reader's: leave it for the
    // review to ask, rather than file under whichever name overlaps most.
    group = null;
  } else {
    const groupId = matchGroup(tokenize(body), groups);
    if (groupId) {
      group = { kind: 'existing', groupId };
      matchedName = groups.find((candidate) => candidate.id === groupId)?.name ?? null;
    }
  }

  // A solo marker only routes to "Me" when the sentence named no group — an
  // explicit group beats it. When it does apply, the marker is lifted from the
  // working text so it never lands in a note or gets read as a split.
  const personal = group === null && isSelfOnlyVoiceIntent(body);
  const workBody = withoutGroupNames(personal ? stripSelfOnlyPhrase(body) : body, groups);

  // The currency of the group this lands in — named, or the one the mic was
  // opened in — so a bare "dollars" in an Australian group is AUD.
  const groupCurrencyOf = (id: string | null | undefined): string | null =>
    (id ? groups.find((candidate) => candidate.id === id)?.currency : null) ?? null;
  const groupCurrency =
    group?.kind === 'existing'
      ? groupCurrencyOf(group.groupId)
      : group === null && !personal
        ? groupCurrencyOf(context.currentGroupId)
        : null;
  let currencyOptions: readonly string[] = [];
  const currencyOf = (segment: string): string | null => {
    const spoken = detectCurrency(segment);
    if (spoken !== 'USD') return spoken;
    const dollar = resolveSpokenDollar(segment, groupCurrency);
    if (!dollar) return spoken;
    if (dollar.options.length > 0) currencyOptions = dollar.options;
    return dollar.currency;
  };

  const segments = segmentExpenses(maskRestatedShares(workBody));
  const items: VoiceExpenseItem[] = [];
  let carriedCurrency: string | null = null;
  // Items whose category was guessed from the note: re-guessed if a later currency lands on them.
  const guessed = new Set<VoiceExpenseItem>();

  for (const segment of segments) {
    if (isUnsupportedVoiceExpenseClause(segment, readIntent)) continue;
    const amountMajor = extractAmount(segment);
    if (amountMajor === null) continue;
    const currency: string | null = currencyOf(segment) ?? carriedCurrency;
    if (currency) carriedCurrency = currency;
    const note = withoutGroupNames(finalizeNote(buildNote(segment, matchedName)), groups);
    const statedCategory = parseVoiceCategory(segment);
    const itemCategory =
      statedCategory ??
      (hasCategoryInstruction(segment)
        ? null
        : (category ?? guessCategory(note, marketForCurrency(currency))));
    const item: VoiceExpenseItem = {
      amountMajor,
      amountMinor: toVoiceMinorUnits(amountMajor, currency),
      currency,
      note,
      category: itemCategory,
    };
    if (!statedCategory && !category && !hasCategoryInstruction(segment)) guessed.add(item);
    items.push(item);
  }

  // Nothing segmented out but there is still a single amount — treat the whole
  // sentence as one expense, matching the single-expense parser's reach.
  // Only when a written number is still there: the body is already normalised,
  // and re-reading what is left of it ("one" once "the 3rd" is stripped) must not
  // mint an amount the sentence never had.
  if (
    items.length === 0 &&
    /\d/.test(workBody) &&
    !isUnsupportedVoiceExpenseClause(workBody, readIntent)
  ) {
    const one = parseVoiceExpense(workBody, groups);
    if (one.amountMinor !== null && one.amountMajor !== null) {
      // Read the spoken amount, not the single reader's own "each" total: the
      // count below is applied once, here.
      const major = one.amount?.eachMinor != null ? extractAmount(workBody) : one.amountMajor;
      const currency = currencyOf(workBody) ?? one.currency;
      items.push({
        amountMinor: toVoiceMinorUnits(major ?? one.amountMajor, currency),
        amountMajor: major ?? one.amountMajor,
        currency,
        note: withoutGroupNames(finalizeNote(one.note), groups),
        category,
      });
    }
  }

  const namedCurrencies = new Set(
    items.map((item) => item.currency).filter((currency) => currency),
  );
  const namedItems =
    namedCurrencies.size === 1
      ? items.map((item) => {
          const currency = item.currency ?? [...namedCurrencies][0] ?? null;
          return currency === item.currency
            ? item
            : {
                ...item,
                currency,
                amountMinor: toVoiceMinorUnits(item.amountMajor, currency),
                category: guessed.has(item)
                  ? guessCategory(item.note, marketForCurrency(currency))
                  : item.category,
              };
        })
      : items;
  const finalItems = mergeItemsByCurrency(namedItems, sentence);
  // One card per clause. A number with no thing of its own ("2000 and 500 tip for dinner")
  // is part of one larger amount, so those add up to a single expense.
  const parts: VoiceExpenseItem[] | undefined =
    namedItems.length < 2
      ? undefined
      : namedItems.some((item) => !item.note.trim())
        ? // One thing with its pieces ("2000 and 500 tip") adds up; with several things a stray bare
          // number (a group called "testing 1") is left as it was heard, never folded into them.
          namedItems.filter((item) => item.note.trim()).length === 1 &&
          bareJoinedByAnd(namedItems, sentence)
          ? [sumBareItems(namedItems)]
          : undefined
        : namedItems;

  // Solo means nobody to split with, so no people and no split count survive to
  // the review — they would only muddy a private "Me" expense.
  // The people are in the intent when it read them; the old "split with …" clause
  // is only for sentences it left alone.
  const peopleText = personal || readIntent ? '' : stripCategoryPhrase(workBody).trim();
  const splitCount = personal
    ? null
    : (extractSplitCount(workBody) ?? (readIntent ? (intent.splitCount ?? null) : null));

  // What the amount stands for, and whether it needs asking.
  let amount: VoiceAmountReading | null = null;
  let readItems = finalItems;
  if (finalItems.length === 1) {
    const [item] = finalItems;
    // The people named in the split count too: "500 each, me Priya and Sunil".
    const named = readIntent && intent.participants ? intent.participants.length : 0;
    const alternativeMinors = (context.alternatives ?? [])
      .slice(0, MAX_ALTERNATIVES)
      .filter((alternative) => alternative.trim() && alternative.trim() !== transcript.trim())
      .map((alternative) => {
        const other = parseVoiceExpenses(alternative, groups, { ...context, alternatives: [] });
        const [only] = other.items;
        if (other.items.length !== 1 || only.currency !== item.currency) return null;
        return other.amount?.eachMinor ?? only.amountMinor;
      });
    amount = readVoiceAmounts(unmaskDigits(workBody), {
      currency: item.currency,
      spokenCurrency: item.currency && currencyOptions.length === 0 ? item.currency : null,
      groupCurrency,
      count: splitCount ?? (named > 1 ? named : null),
      chosenMinor: item.amountMinor,
      idioms: findAmbiguousPriceIdioms(preNormalizeVoiceInput(transcript)),
      alternativeMinors,
      currencyOptions,
    });
    // "one lakh twenty" is 1,00,020 or 1,20,000: ask, never pick silently.
    const rival = lakhTailRival(preNormalizeVoiceInput(transcript), item.currency);
    if (rival !== null && amount.ambiguity === 'none' && item.amountMinor !== rival)
      amount = {
        ...amount,
        ambiguity: 'decimal-or-hundreds',
        options: [
          { minor: item.amountMinor, role: 'total' },
          { minor: rival, role: 'total' },
        ],
      };
    // "500 each for 3 people" is a 1500 bill; the share stays on `amount`.
    if (amount.role === 'each' && amount.totalMinor !== null) {
      const totalMinor = amount.totalMinor;
      readItems = [
        {
          ...item,
          amountMinor: totalMinor,
          amountMajor: Number(minorToDecimal(totalMinor, item.currency)),
        },
      ];
    }
  } else if (finalItems.length > 1 && currencyOptions.length > 1) {
    amount = readVoiceAmounts('', { currencyOptions });
  }

  return {
    groupCandidates: !group
      ? intent?.groupHint?.candidates?.slice(0, 3).map((g) => ({ id: g.id, name: g.name ?? '' }))
      : undefined,
    items: readItems,
    parts:
      parts && readItems === finalItems && finalItems.length !== parts.length ? parts : undefined,
    group,
    splitCount,
    peopleText: peopleText || null,
    expenseDate,
    personal,
    intent: personal ? null : intent,
    amount,
  };
}
