/**
 * Matching a spoken name against the people or groups it might mean.
 *
 * Speech-to-text spells names the way they sound ("rennie", "rainy" and "reni"
 * for Renee), so an exact comparison is not enough — and a guess that quietly
 * picks the wrong person is worse than a question. Every member gets a score
 * from 0 to 1, and the result says how sure the best one is, in four tiers:
 *
 * - `resolved` (auto): a very good fit, clearly ahead of everybody else, heard
 *   where a person is expected, with nobody in the group it is easily taken
 *   for. Filled in without asking.
 * - `suggested`: one person leads, but not by enough to fill in unasked — the
 *   screen asks "Did you mean Renee?" and one tap confirms.
 * - `ambiguous` (choose): two or three fit about as well — "Ravi or Rajiv?".
 * - `unresolved`: nobody fits.
 *
 * Evidence beyond the one heard phrase can be given: the recogniser's other
 * hypotheses for the same words, names this user confirmed for this group
 * before, and how sure the sentence is that the words are a person at all.
 */

import { maskDigits, unmaskDigits } from './amounts';

export interface VoiceNameCandidate {
  readonly id: string;
  readonly name: string;
  /** This candidate is the person speaking ("Vivek" said by Vivek means "me"). */
  readonly isMe?: boolean;
  /** Names the user confirmed this person also answers to ("Ravi" for Ravindra). */
  readonly aliases?: readonly string[];
}

/** A heard phrase this user confirmed means a member of the group, `count` times. */
export interface LearnedName {
  readonly heard: string;
  readonly memberId: string;
  readonly count: number;
}

/**
 * How sure the sentence is that a phrase is a person: `strong` where only a
 * person can stand ("X paid", "paid by X", "split with X"), `weak` where a
 * description could too ("500 for X", "dinner with X").
 */
export type NameSpan = 'strong' | 'weak';

export interface NameEvidence {
  /** The same words as other recogniser hypotheses heard them, best first. */
  readonly alternatives?: readonly string[];
  /** Corrections this user made in this group, never another group's. */
  readonly learned?: readonly LearnedName[];
  /** Absent means the caller already knows it is a person (a strong span). */
  readonly span?: NameSpan;
}

export type NameResolution =
  | { readonly status: 'me' }
  | {
      readonly status: 'resolved';
      readonly id: string;
      readonly name: string;
      /** Matched by sound or near-spelling, not letter for letter. */
      readonly fuzzy: boolean;
      readonly score: number;
    }
  | {
      /** "Did you mean …?": one person leads, but not enough to fill in unasked. */
      readonly status: 'suggested';
      readonly id: string;
      readonly name: string;
      readonly score: number;
      /** The suggestion first; anybody else worth showing after. */
      readonly candidates: readonly VoiceNameCandidate[];
    }
  | { readonly status: 'ambiguous'; readonly candidates: readonly VoiceNameCandidate[] }
  | { readonly status: 'unresolved' };

/** Words that mean "the person speaking" — English, Hinglish and Hindi-in-Latin. */
const ME_WORDS = new Set([
  'me',
  'i',
  'myself',
  'mine',
  'my',
  'main',
  'mai',
  'mujhe',
  'mujhko',
  'mera',
  'mere',
  'meri',
  'we',
  'us',
  'ourselves',
  'hum',
  'humne',
]);

export function isMeWord(word: string): boolean {
  return ME_WORDS.has(word.toLowerCase());
}

/* ───────────────────────────── spelling ───────────────────────────── */

const DEVANAGARI_VOWELS: Record<string, string> = {
  अ: 'a',
  आ: 'aa',
  इ: 'i',
  ई: 'ee',
  उ: 'u',
  ऊ: 'oo',
  ऋ: 'ri',
  ए: 'e',
  ऐ: 'ai',
  ओ: 'o',
  औ: 'au',
  ऑ: 'o',
};
const DEVANAGARI_SIGNS: Record<string, string> = {
  'ा': 'aa',
  'ि': 'i',
  'ी': 'ee',
  'ु': 'u',
  'ू': 'oo',
  'ृ': 'ri',
  'े': 'e',
  'ै': 'ai',
  'ो': 'o',
  'ौ': 'au',
  'ॉ': 'o',
};
const DEVANAGARI_CONSONANTS: Record<string, string> = {
  क: 'k',
  ख: 'kh',
  ग: 'g',
  घ: 'gh',
  ङ: 'n',
  च: 'ch',
  छ: 'chh',
  ज: 'j',
  झ: 'jh',
  ञ: 'n',
  ट: 't',
  ठ: 'th',
  ड: 'd',
  ढ: 'dh',
  ण: 'n',
  त: 't',
  थ: 'th',
  द: 'd',
  ध: 'dh',
  न: 'n',
  प: 'p',
  फ: 'ph',
  ब: 'b',
  भ: 'bh',
  म: 'm',
  य: 'y',
  र: 'r',
  ल: 'l',
  ळ: 'l',
  व: 'v',
  श: 'sh',
  ष: 'sh',
  स: 's',
  ह: 'h',
  क़: 'q',
  ख़: 'kh',
  ग़: 'gh',
  ज़: 'z',
  ड़: 'r',
  ढ़: 'rh',
  फ़: 'f',
};
const ARABIC_LETTERS: Record<string, string> = {
  ا: 'a',
  أ: 'a',
  إ: 'i',
  آ: 'aa',
  ب: 'b',
  ت: 't',
  ث: 'th',
  ج: 'j',
  ح: 'h',
  خ: 'kh',
  د: 'd',
  ذ: 'dh',
  ر: 'r',
  ز: 'z',
  س: 's',
  ش: 'sh',
  ص: 's',
  ض: 'd',
  ط: 't',
  ظ: 'z',
  ع: '',
  غ: 'gh',
  ف: 'f',
  ق: 'q',
  ك: 'k',
  ل: 'l',
  م: 'm',
  ن: 'n',
  ه: 'h',
  ة: 'a',
  و: 'w',
  ي: 'y',
  ى: 'a',
  ء: '',
  ئ: 'y',
  ؤ: 'w',
};

/**
 * Hindi and Arabic script spelled out in Latin letters, roughly as an Indian or
 * Gulf English speaker would type it. A multilingual recogniser hears a name
 * inside an English sentence and writes it in its own script ("split with
 * श्रेया and me"); this turns that back into "shreya" so it can be matched.
 * The inherent "a" after the last consonant is dropped, as in speech (राघव →
 * "raghav").
 */
export function romanise(text: string): string {
  if (!/[ऀ-ॿ؀-ۿ]/u.test(text)) return text;
  const chars = [...text.normalize('NFC')];
  let out = '';
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i] ?? '';
    let next = chars[i + 1] ?? '';
    let consonant = DEVANAGARI_CONSONANTS[ch];
    if (consonant !== undefined && next === '़') {
      consonant = DEVANAGARI_CONSONANTS[ch + next] ?? consonant;
      i += 1;
      next = chars[i + 1] ?? '';
    }
    if (consonant !== undefined) {
      out += consonant;
      if (next === '्') i += 1;
      else if (DEVANAGARI_SIGNS[next] === undefined && /[ऀ-ॿ]/u.test(next)) out += 'a';
      continue;
    }
    if (DEVANAGARI_VOWELS[ch] !== undefined) out += DEVANAGARI_VOWELS[ch];
    else if (DEVANAGARI_SIGNS[ch] !== undefined) out += DEVANAGARI_SIGNS[ch];
    else if (ch === 'ं' || ch === 'ँ') out += 'n';
    else if (ch === 'ः') out += 'h';
    else if (ARABIC_LETTERS[ch] !== undefined) out += ARABIC_LETTERS[ch];
    else if (/[ऀ-ॿ؀-ۿ]/u.test(ch)) continue;
    else out += ch;
  }
  // A long ā at the end of a name is written with one "a": श्रेया is "shreya".
  return out.replace(/aa(?=[^a-z]|$)/g, 'a');
}

/** Letters only, lowercased, diacritics folded, Hindi and Arabic script spelled in Latin. */
export function nameToken(word: string): string {
  return romanise(word)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

export function nameTokens(text: string): string[] {
  return text.split(/\s+/).map(nameToken).filter(Boolean);
}

/* ───────────────────────────── sound keys ───────────────────────────── */

/**
 * How a name sounds, as letters: two spellings with the same sound key are said
 * the same way, so a recogniser could write either — "Priya"/"Pria",
 * "Sumit"/"Sumeet", "Arun"/"Arrun", "Renee"/"rainy", "Hari"/"Harry",
 * "Shwetha"/"Swetha".
 *
 * It folds the spellings Indian and Gulf English pronounce alike: aspirated and
 * retroflex letters (th, dh, bh, kh, gh as t, d, b, k, g), sh/s, v/w, ph/f, q/k,
 * z/j, doubled letters and a final "h". Vowels keep their quality in four
 * classes — a; e (and "ai"/"ay"/"ei"/"ey", the long e an Indian-English ear
 * hears in "rainy"); i (ee, ea, ie, y); u (o, oo, ou, au) — so "Renee" and
 * "Rani" stay apart.
 */
export function soundKey(word: string): string {
  return nameToken(word)
    .replace(/ph/g, 'f')
    .replace(/w/g, 'v')
    .replace(/q/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/z/g, 'j')
    .replace(/ck/g, 'k')
    .replace(/ch/g, 'C')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/(?<=[^aeiou])h/g, '')
    .replace(/h$/g, '')
    .replace(/(?<=.)(ai|ay|ei|ey)/g, 'e')
    .replace(/ee|ea|ie|(?<=.)y/g, 'i')
    .replace(/oo|ou|au|aw|o/g, 'u')
    .replace(/(.)\1+/g, '$1')
    .replace(/C/g, 'ch');
}

/**
 * A coarser sound key: {@link soundKey} with every vowel after the first read as
 * one, the way unstressed vowels blur in speech — "Mohammed"/"Muhammad",
 * "Senthil"/"sentil", "Revathi"/"ravathi" all share one.
 */
export function phoneticKey(word: string): string {
  return soundKey(word)
    .replace(/(?<=.)[aeiu]/g, 'a')
    .replace(/(.)\1+/g, '$1');
}

/**
 * A coarser key: the consonants alone, in the classes a recogniser swaps —
 * voiced and voiceless pairs (b/p, d/t, g/k, j/ch), s/sh/z, v/w/f — with the
 * vowels gone except a leading one. "Senthil" and "sintel", "Kavya" and
 * "kavia", "Chaitra" and "jetra" all share one.
 */
export function consonantKey(word: string): string {
  const token = nameToken(word);
  const lead = /^[aeiou]/.test(token) ? 'A' : '';
  const body = token
    .replace(/ph/g, 'f')
    .replace(/ck|q|x/g, 'k')
    .replace(/ch/g, 'j')
    .replace(/sh|z/g, 's')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/[bp]/g, 'B')
    .replace(/[dt]/g, 'T')
    .replace(/[gk]/g, 'K')
    .replace(/j/g, 'J')
    .replace(/[vwf]/g, 'V')
    .replace(/[aeiouyh]/g, '')
    .replace(/(.)\1+/g, '$1')
    .toUpperCase();
  return lead + body;
}

/** The consonants alone, repeats folded: "kavya" and "kaviya" are both "kvy". */
function skeleton(word: string): string {
  return word.replace(/[aeiou]/g, '').replace(/(.)\1+/g, '$1');
}

/** Edit distance of at most one (insert, delete, substitute, or swap). */
export function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  if (a.length === b.length) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true;
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  const [long, short] = a.length > b.length ? [a, b] : [b, a];
  return long.slice(i + 1) === short.slice(i);
}

/** Jaro-Winkler similarity, 0 (nothing alike) to 1 (identical). */
export function jaroWinkler(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length === 0 || b.length === 0) return 0;
  const window = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const aHit: boolean[] = [];
  const bHit: boolean[] = [];
  let matches = 0;
  for (let i = 0; i < a.length; i += 1) {
    const from = Math.max(0, i - window);
    const to = Math.min(b.length - 1, i + window);
    for (let j = from; j <= to; j += 1) {
      if (bHit[j] || a[i] !== b[j]) continue;
      aHit[i] = true;
      bHit[j] = true;
      matches += 1;
      break;
    }
  }
  if (matches === 0) return 0;
  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < a.length; i += 1) {
    if (!aHit[i]) continue;
    while (!bHit[k]) k += 1;
    if (a[i] !== b[k]) transpositions += 1;
    k += 1;
  }
  const m = matches;
  const jaro = (m / a.length + m / b.length + (m - transpositions / 2) / m) / 3;
  let prefix = 0;
  while (prefix < 4 && a[prefix] !== undefined && a[prefix] === b[prefix]) prefix += 1;
  return jaro + prefix * 0.1 * (1 - jaro);
}

export function namesSoundAlike(heard: string, name: string): boolean {
  if (heard === name) return true;
  if (Math.min(heard.length, name.length) < 4) return false;
  if (Math.min(heard.length, name.length) >= 5 && withinOneEdit(heard, name)) return true;
  const key = phoneticKey(heard);
  return key.length >= 3 && key === phoneticKey(name);
}

/* ───────────────────────────── scoring ───────────────────────────── */

/** 3 exact, 2 sounds alike, 1 same consonant skeleton, 0 unrelated. Used for group names. */
function tokenTier(heard: string, name: string): 0 | 1 | 2 | 3 {
  if (heard === name) return 3;
  // Identifiers are literal: 4b must never sound like 4c or 5b.
  if (/\p{N}/u.test(heard + name)) return 0;
  if (heard.length < 3 || name.length < 3) return 0;
  if (
    Math.min(heard.length, name.length) >= 4 &&
    Math.abs(heard.length - name.length) <= 2 &&
    (heard.startsWith(name) || name.startsWith(heard))
  )
    return 2;
  if (Math.max(heard.length, name.length) >= 4 && withinOneEdit(heard, name)) return 2;
  if (namesSoundAlike(heard, name)) return 2;
  const a = skeleton(heard);
  const b = skeleton(name);
  if (a.length >= 3 && a === b && heard[0] === name[0]) return 1;
  return 0;
}

/** Spelled the same. */
const EXACT = 1;
/** Said the same ("Hari" and "Harry"): a different spelling can't tell them apart. */
const SAME_SOUND = 0.95;
/** The most a merely similar spelling can score — always below {@link SAME_SOUND}. */
const NEAR_CAP = 0.9;
/** A short form of the name ("Matt" for Matthew): good, but never ahead of somebody actually called Matt. */
const NICKNAME = 0.78;
/** A guess below this is no guess at all. */
const ACCEPT = 0.6;
/**
 * Where the sentence says a person stands ("…paid", "split with …"), a weaker
 * likeness down to this is still worth a "Did you mean …?" — "yurugen" for
 * Murugan, "aerobine" for Aravind — but never filled in, and never enough to
 * make a word a person in the first place.
 */
const SUGGEST_FLOOR = 0.5;
/**
 * Close enough to stand in the way: a weaker likeness that can't be picked on
 * its own still stops a slightly better one from being picked over it.
 */
const CONSIDER = 0.45;
/** How far ahead of the next person a near match must be to be picked. */
const MARGIN = 0.18;
/**
 * How far ahead an exact match must be. Exact (1) against
 * same-sound (0.95) falls inside it — "harry" with both Hari and Harry in the
 * group is a question — and so does a spelling one vowel away: "rajesh" with
 * both Rajesh and Rajeesh asks.
 */
const SURE_MARGIN = 0.19;

/** Short forms people say for the full name in their contacts. */
const NICKNAMES: Record<string, readonly string[]> = {
  abdul: ['abdullah', 'abdulla'],
  abdu: ['abdullah'],
  mo: ['mohammed', 'mohammad', 'muhammad', 'mohamed'],
  moh: ['mohammed', 'mohammad', 'muhammad', 'mohamed'],
  hamoudi: ['mohammed', 'hamad', 'hamdan'],
  chris: ['christopher', 'christina', 'christine'],
  matt: ['matthew'],
  mike: ['michael'],
  mick: ['michael'],
  dan: ['daniel'],
  danny: ['daniel'],
  tom: ['thomas'],
  tommy: ['thomas'],
  ben: ['benjamin'],
  sam: ['samuel', 'samantha'],
  alex: ['alexander', 'alexandra'],
  kate: ['katherine', 'catherine', 'kathryn'],
  katie: ['katherine', 'catherine'],
  liz: ['elizabeth'],
  beth: ['elizabeth', 'bethany'],
  bob: ['robert'],
  rob: ['robert'],
  bill: ['william'],
  will: ['william'],
  dave: ['david'],
  steve: ['stephen', 'steven'],
  andy: ['andrew'],
  drew: ['andrew'],
  josh: ['joshua'],
  jake: ['jacob'],
  jim: ['james'],
  jimmy: ['james'],
  jamie: ['james'],
  jack: ['john', 'jackson'],
  johnny: ['john'],
  tony: ['anthony'],
  nick: ['nicholas'],
  pete: ['peter'],
  charlie: ['charles', 'charlotte'],
  harry: ['harold', 'henry'],
  lachie: ['lachlan'],
  maddie: ['madeleine', 'madison'],
  abhi: ['abhishek', 'abhinav'],
  raghu: ['raghav', 'raghavendra', 'raghunath'],
  venky: ['venkat', 'venkatesh'],
  balu: ['balaji', 'balakrishnan'],
  siddhu: ['siddharth'],
  sid: ['siddharth'],
  manju: ['manjunath', 'manjula'],
  shiva: ['shivakumar', 'shivaram'],
  sri: ['srinivas', 'sriram'],
  seenu: ['srinivas'],
  chinnu: ['chaitanya'],
};

/**
 * Spellings of one Arabic (and Gulf/South Asian Muslim) name that are the same
 * name, not merely alike: "Mohammed", "Muhammad", "Mohamed" and "Mohd" are one
 * person's name written by different hands or recognisers. Matched as the same
 * sound, name by name (an English word like "said" is never listed) — vowels are not folded in general, so "Hassan" and
 * "Hussein" (two names) stay apart.
 */
const ARABIC_VARIANTS: readonly (readonly string[])[] = [
  [
    'muhammad',
    'mohammed',
    'mohamed',
    'mohammad',
    'mohamad',
    'muhammed',
    'mohd',
    'muhamad',
    'mohamud',
    'mehmet',
  ],
  ['ahmed', 'ahmad', 'ahmet', 'ahamed'],
  ['mahmoud', 'mahmood', 'mahmud', 'mehmood'],
  ['yusuf', 'yousef', 'youssef', 'yousuf', 'yusef', 'yousif', 'yousaf', 'yosef'],
  ['hassan', 'hasan', 'hasaan'],
  ['hussain', 'hussein', 'husain', 'husein', 'hossein', 'hussien', 'husayn'],
  ['hasna', 'husna'],
  ['khalid', 'khaled', 'khaleed', 'chalid'],
  ['qasim', 'kasim', 'qassim', 'kassim', 'qasem', 'kassem', 'casim'],
  ['jassim', 'jasim', 'jasem', 'jassem'],
  ['omar', 'umar', 'omer'],
  ['othman', 'osman', 'uthman', 'usman', 'osmaan'],
  ['ali', 'aly'],
  ['abdullah', 'abdulla', 'abdallah', 'abdalla'],
  ['ibrahim', 'ebrahim', 'ibraheem', 'brahim'],
  ['ismail', 'ismael', 'esmail', 'ismaeel'],
  ['mustafa', 'mostafa', 'moustafa', 'mustapha', 'mostapha'],
  ['hamza', 'hamzah', 'hamzeh'],
  ['tariq', 'tarek', 'tareq', 'tarik'],
  ['rashid', 'rasheed', 'rachid', 'rasheid'],
  ['walid', 'waleed'],
  ['majid', 'majed', 'maajid', 'majeed'],
  ['hamid', 'hameed', 'hamed'],
  ['saeed', 'saied', 'sayed', 'saeid', 'syed', 'sayyid'],
  ['nasser', 'nasir', 'naser', 'nassir', 'nasr'],
  ['salim', 'saleem', 'selim', 'salem'],
  ['karim', 'kareem'],
  ['amir', 'ameer', 'emir'],
  ['faisal', 'faysal', 'faisel', 'feisal'],
  ['jamal', 'gamal', 'jamaal'],
  ['hisham', 'hesham'],
  ['bilal', 'belal'],
  ['zayed', 'zaid', 'zayd', 'zaied', 'zeyad', 'ziad', 'ziyad'],
  ['sultan', 'soltan'],
  ['mansour', 'mansoor', 'mansur'],
  ['fatima', 'fatimah', 'fatma', 'fathima'],
  ['aisha', 'ayesha', 'aysha', 'aishah', 'ayisha', 'aicha'],
  ['khadija', 'khadijah', 'khadeeja', 'khadeejah'],
  ['maryam', 'mariam', 'mariyam', 'meryem'],
  ['noura', 'nora', 'nura', 'noora'],
  ['nour', 'noor', 'nur'],
  ['zainab', 'zaynab', 'zeinab', 'zenab'],
  ['yasmin', 'yasmine', 'yasmeen', 'jasmin'],
  ['layla', 'laila', 'leila', 'leyla', 'lailah'],
  ['huda', 'hoda'],
  ['hessa', 'hissa', 'hesa'],
  ['reem', 'rheem'],
  ['salma', 'selma', 'salmah'],
  ['latifa', 'latefa', 'lateefa'],
  [
    'abdulrahman',
    'abdurrahman',
    'abdelrahman',
    'abdalrahman',
    'abdulrehman',
    'abdurahman',
    'abdelrahmane',
  ],
  ['abdulaziz', 'abdelaziz', 'abdalaziz'],
  ['abdulkarim', 'abdelkarim', 'abdulkareem'],
  ['abdulrahim', 'abdelrahim', 'abdurrahim'],
];

/** Every listed spelling → the first of its group. */
const ARABIC_VARIANT_OF = new Map<string, string>(
  ARABIC_VARIANTS.flatMap((group) => group.map((spelling) => [spelling, group[0] ?? spelling])),
);

/**
 * The Arabic article said on the front of a name: "al Mansoori", "el-Sayed",
 * "Almansoori". Only taken off when what is left is a name-length word, so
 * "Ali", "Alex" and "Elango" are left alone.
 */
const ARABIC_ARTICLE = /^(?:al|el|ul)(?=[a-z]{5,}$)/;

/** The name's spelling as one of its listed variants, or as itself. */
export function arabicVariant(token: string): string {
  return ARABIC_VARIANT_OF.get(token) ?? token;
}

/** Spoken the same as an Arabic name, by the variant list or the article alone. */
function sameArabicName(heard: string, name: string): boolean {
  if (heard === name) return true;
  const a = ARABIC_VARIANT_OF.get(heard);
  if (a !== undefined && a === ARABIC_VARIANT_OF.get(name)) return true;
  const bareHeard = heard.replace(ARABIC_ARTICLE, '');
  const bareName = name.replace(ARABIC_ARTICLE, '');
  if ((bareHeard !== heard || bareName !== name) && bareHeard === bareName) return true;
  return false;
}

/** Words a recogniser types for a name it didn't know ("rainy" for Renee): a match through one must sound the same. */
const COMMON_WORDS = new Set([
  'may',
  'man',
  'men',
  'mother',
  'father',
  'brother',
  'sister',
  'mom',
  'mum',
  'dad',
  'son',
  'sun',
  'sunny',
  'rainy',
  'run',
  'value',
  'delete',
  'omit',
  'sweater',
  'capital',
  'garlic',
  'year',
  'years',
  'class',
  'clothes',
  'russia',
  'annually',
  'divider',
  'central',
  'direct',
  'kentucky',
  'bilingual',
  'because',
  'release',
  'player',
  'full',
  'fill',
  'feel',
  'phone',
  'pay',
  'page',
  'paid',
  'repaid',
  'pit',
  'pie',
  'pin',
  'sigh',
  'side',
  'shaggy',
  'mercury',
  'weekly',
  'single',
  'cake',
  'shake',
  'mine',
  'mean',
  'meet',
  'need',
  'knee',
  'neat',
  'nice',
  'night',
  'take',
  'tell',
  'till',
  'time',
  'tea',
  'team',
  'okay',
  'yeah',
  'yes',
  'nah',
  'hello',
  'help',
  'hold',
  'hall',
  'hill',
  'more',
  'most',
  'much',
  'many',
  'money',
  'pound',
  'pounds',
  'dollar',
  'dollars',
  'rupees',
  'cash',
  'card',
  'cost',
  'costs',
  'price',
  'shop',
  'store',
  'snack',
  'snacks',
  'drink',
  'drinks',
  'beer',
  'wine',
  'pizza',
  'cafe',
  'trip',
  'flat',
  'house',
  'home',
  'work',
  'office',
  'party',
  'gift',
  'other',
  'others',
  'another',
  'some',
  'same',
  'said',
  'say',
  'says',
  'see',
  'seen',
  'sell',
  'send',
  'sent',
  'share',
  'shared',
  'there',
  'their',
  'they',
  'them',
  'then',
  'than',
  'these',
  'those',
  'what',
  'which',
  'who',
  'whom',
  'why',
  'how',
  'here',
  'where',
  'your',
  'you',
  'yours',
  'our',
  'ours',
  'his',
  'her',
  'hers',
  'him',
  'she',
  'he',
  'its',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'hundred',
  'thousand',
  'lakh',
  'lakhs',
  'crore',
  'first',
  'second',
  'third',
  'last',
  'next',
  'week',
  'month',
  'morning',
  'evening',
  'tonight',
  'dinner',
  'lunch',
  'breakfast',
  'rent',
  'fuel',
  'petrol',
  'taxi',
  'cab',
  'uber',
  'bus',
  'train',
  'flight',
  'ticket',
  'tickets',
  'movie',
  'hotel',
  'room',
  'food',
  'coffee',
  'water',
  'bill',
  'bills',
  'tip',
  'tax',
  'fee',
  'fees',
  'and',
  'or',
  'but',
  'not',
  'all',
  'any',
  'each',
  'every',
  'both',
  'half',
  'part',
  'rest',
  'only',
  'also',
  'just',
  'well',
  'good',
  'great',
  'right',
  'left',
  'back',
  'even',
  'ever',
  'never',
  'again',
  'over',
  'under',
  'into',
  'onto',
  'with',
  'without',
  'from',
  'for',
  'have',
  'has',
  'had',
  'having',
  'give',
  'gave',
  'given',
  'get',
  'got',
  'make',
  'made',
  'let',
  'put',
  'owe',
  'owes',
  'owed',
  'split',
  'equal',
  'equally',
]);

/** Respectful or familial words said around a name: "Ravi ji", "Murugan anna", "Renee chechi". */
const HONORIFICS = new Set([
  'the',
  'a',
  'an',
  'of',
  'and',
  'ji',
  'jee',
  'bhai',
  'bhaiya',
  'bhaiyya',
  'didi',
  'di',
  'dada',
  'da',
  'anna',
  'akka',
  'thambi',
  'chechi',
  'chetta',
  'chettan',
  'chettai',
  'machan',
  'kutty',
  'saar',
  'sir',
  'madam',
  'maam',
  'mam',
  'mr',
  'mrs',
  'ms',
  'miss',
  'mister',
  'dr',
  'doctor',
  'uncle',
  'aunty',
  'auntie',
  'group',
]);

/** A suffix said onto the name itself: "raviji", "muruganna", "reneechechi". */
const GLUED_HONORIFIC = /(ji|jee|bhai|anna|akka|chechi|chettan|chetta|kutty|garu|avare)$/;

/** Words dropped from a group's name before matching. */
const FILLER = new Set([
  'the',
  'a',
  'an',
  'of',
  'and',
  'ji',
  'bhai',
  'bhaiya',
  'didi',
  'sir',
  'group',
]);

/** Words that join two names: what is either side of them is never one name. */
const JOINERS = new Set(['and', 'aur', 'or', 'plus', 'with']);

/** Honorifics out, unless the honorific is all there is ("Anna" is a name too). */
function withoutHonorifics(tokens: readonly string[]): string[] {
  const kept = tokens.filter((token) => !HONORIFICS.has(token));
  return kept.length > 0 ? kept : [...tokens];
}

/** Every reading of a heard word worth trying: itself, and without a glued-on honorific. */
function heardForms(token: string): string[] {
  const forms = [token];
  const bare = token.replace(GLUED_HONORIFIC, '');
  if (bare !== token && bare.length >= 3) forms.push(bare);
  // Recognisers turn a name ending in an "ee" sound into an -ing word: "raining" for Renee.
  if (/^[a-z]{3,}ing$/.test(token)) forms.push(`${token.slice(0, -3)}y`);
  return forms;
}

/**
 * How alike a heard word and one word of a name are, from 0 to 1.
 *
 * Exact is 1, the same sound 0.95; anything else is a blend of Jaro-Winkler on
 * the sound keys, on the consonant keys and on the letters, capped below 0.9 so
 * a near spelling never ties an exact one. Words the recogniser types for a
 * name it didn't know ("value", "sweater") count only when they sound the same.
 */
export function nameSimilarity(heard: string, name: string): number {
  if (heard === name) return heard.length >= 2 ? EXACT : 0;
  if (heard.length < 2 || name.length < 2) return 0;
  if (sameArabicName(heard, name)) return SAME_SOUND;
  const heardSound = soundKey(heard);
  if (
    heardSound === soundKey(name) &&
    heardSound.length >= 2 &&
    Math.min(heard.length, name.length) >= 3
  )
    return SAME_SOUND;
  if (NICKNAMES[heard]?.includes(name)) return NICKNAME;
  if (heard.length < 4 || name.length < 3 || heardSound.length < 3) return 0;
  if (COMMON_WORDS.has(heard)) return 0;
  let score = soundAlike(heardSound, soundKey(name));
  // Recognisers rarely get the first sound wrong; when they do, it is weaker evidence.
  if (consonantKey(heard)[0] !== consonantKey(name)[0]) score -= 0.1;
  return NEAR_CAP * Math.max(0, Math.min(1, score));
}

const VOWELS = new Set(['a', 'e', 'i', 'u']);
/** Consonants a recogniser swaps for each other: voicing pairs, nasals, liquids. */
const CONSONANT_CLASS: Record<string, string> = {
  b: 'p',
  p: 'p',
  d: 't',
  t: 't',
  g: 'k',
  k: 'k',
  j: 'j',
  C: 'j',
  s: 's',
  v: 'f',
  f: 'f',
  m: 'n',
  n: 'n',
  l: 'l',
  r: 'l',
};

/**
 * Sounds an English recogniser confuses across classes: a soft g for j
 * ("Ginsey" for Jincy), j for y, v for b (Bengali "Sourav"/"Saurabh"), s for ch.
 */
const NEAR_PAIRS = new Set(['gj', 'jy', 'vb', 'fb', 'sC', 'jC', 'kC', 'tC']);

function substitutionCost(a: string, b: string): number {
  if (a === b) return 0;
  const vowelA = VOWELS.has(a);
  const vowelB = VOWELS.has(b);
  if (vowelA && vowelB) return 0.35;
  if (vowelA || vowelB) return 1;
  const classA = CONSONANT_CLASS[a];
  if (classA !== undefined && classA === CONSONANT_CLASS[b]) return 0.45;
  return NEAR_PAIRS.has(a + b) || NEAR_PAIRS.has(b + a) ? 0.6 : 1;
}

function gapCost(c: string): number {
  if (VOWELS.has(c)) return 0.45;
  return c === 'h' || c === 'y' ? 0.35 : 1;
}

/**
 * How alike two sound keys are, 0 to 1: an edit distance where the edits a
 * recogniser makes are cheap — one vowel for another, b for p, d for t, m for
 * n, l for r, a dropped vowel or h — and anything else costs a full letter,
 * scaled by the longer key.
 */
function soundAlike(a: string, b: string): number {
  const left = [...a.replace(/ch/g, 'C')];
  const right = [...b.replace(/ch/g, 'C')];
  let previous = [0];
  for (const c of right) previous.push((previous[previous.length - 1] ?? 0) + gapCost(c));
  for (const x of left) {
    const current = [(previous[0] ?? 0) + gapCost(x)];
    right.forEach((y, j) => {
      current.push(
        Math.min(
          (previous[j + 1] ?? 0) + gapCost(x),
          (current[j] ?? 0) + gapCost(y),
          (previous[j] ?? 0) + substitutionCost(x, y),
        ),
      );
    });
    previous = current;
  }
  const size = Math.max(
    left.reduce((sum, c) => sum + gapCost(c), 0),
    right.reduce((sum, c) => sum + gapCost(c), 0),
  );
  return size === 0 ? 0 : 1 - (previous[right.length] ?? 0) / size;
}

/** The best similarity of a heard word to any word of a name, any heard form. */
function bestAgainst(heard: string, nameWords: readonly string[]): number {
  let best = 0;
  for (const form of heardForms(heard))
    nameWords.forEach((word, i) => {
      const score = nameSimilarity(form, word);
      // A surname counts only when it is said, not when something like it is:
      // "reddy paid" is Mohammed Reddy, "radi paid" is not.
      best = Math.max(best, i === 0 || score >= SAME_SOUND ? score : 0);
    });
  return best;
}

interface Fit {
  readonly score: number;
  /** The score came from heard words run together ("sun eel" for Sunil). */
  readonly joined: boolean;
}

/**
 * How well the heard words fit one name, 0 to about 1.
 *
 * Word by word, every heard word must find a partner (for one or two words) and
 * the score is their mean, nudged up for each extra word matched, so a full
 * name outranks a first name. The heard words run together are tried too, since
 * a recogniser splits a name it doesn't know into words it does: "sun eel" is
 * Sunil, "nick hill" is Nikhil, "tamil selvi" is Tamilselvi. One heard word is
 * also tried against a name of two words said as one ("abdelrahman" for Abdul
 * Rahman).
 */
function fitName(heard: readonly string[], nameWords: readonly string[], canJoin: boolean): Fit {
  let total = 0;
  let matched = 0;
  for (const token of heard) {
    const best = bestAgainst(token, nameWords);
    if (best >= CONSIDER) {
      matched += 1;
      total += best;
    }
  }
  let wordwise = 0;
  if (matched > 0 && (heard.length > 2 || matched === heard.length))
    wordwise = total / matched + 0.02 * (matched - 1) - 0.05 * (heard.length - matched);
  let joined = 0;
  if (canJoin && heard.length >= 2) {
    const together = heard.join('');
    const whole = nameWords.join('');
    // Only against a word of about the same length: "vivekmeera" is two people, not Vivek.
    const comparable = [...nameWords, whole].filter(
      (word) => Math.abs(word.length - together.length) <= Math.max(2, word.length / 4),
    );
    // Run-together words are never as sure as a name said whole.
    joined = Math.min(SAME_SOUND, bestAgainst(together, comparable));
  }
  let whole = 0;
  if (heard.length === 1 && nameWords.length >= 2) {
    const said = heard[0] ?? '';
    const name = nameWords.join('');
    if (Math.abs(name.length - said.length) <= 2)
      whole = Math.min(SAME_SOUND, nameSimilarity(said, name));
  }
  const score = Math.max(wordwise, joined, whole);
  return { score, joined: joined > wordwise && joined >= whole };
}

/** A confirmed alias said exactly scores just under the name itself, so a person actually called that is asked about. */
const ALIAS = 0.97;
/** What one confirmation of a heard phrase is worth, and each further one; never more than {@link LEARNED_CAP}. */
const LEARNED_BASE = 0.8;
const LEARNED_STEP = 0.04;
const LEARNED_CAP = 0.92;
/** What each confirmation adds to a name that already fits well, at most twice. */
const LEARNED_NUDGE = 0.05;
/**
 * The bar for filling a name in unasked. Below it a clear leader is offered as
 * "Did you mean …?" instead.
 */
const AUTO = 0.7;
/** In a slot a description fits too ("500 for …"), a name must fit this well, said whole, to be filled in. */
const WEAK_AUTO = 0.8;
/**
 * A look-alike of the leader (see {@link confusablePairs}) this close to the
 * heard words makes a near match a suggestion, not a pick…
 */
const NEIGHBOUR = 0.6;
/** …and this close, even a name said exactly ("Swetha" with a Shwetha one letter away). */
const NEIGHBOUR_OF_CLEAR = 0.8;
/** Two members whose names score this alike against each other are easily taken for each other… */
const CONFUSABLE_AT = 0.5;
/** …as are two whose sound keys are this close letter for letter (Ravi and Rajiv, Arun and Tarun). */
const CONFUSABLE_SOUND = 0.8;
/** Confirmations of a learned phrase before it fills a name in unasked. */
const LEARNED_SURE = 2;

/** One member's fit to the heard words. */
interface MemberFit {
  readonly item: VoiceNameCandidate;
  readonly score: number;
  readonly joined: boolean;
  readonly via: 'name' | 'alias' | 'learned';
  /** Confirmations behind a learned fit. */
  readonly count: number;
  /** The fit by name and alias alone, before anything learned. */
  readonly raw: number;
}

/** A heard phrase as stored and compared: name words, lowercased, honorifics out. */
export function nameKey(text: string): string {
  return withoutHonorifics(nameTokens(text)).join(' ');
}

/** What a learned phrase confirmed `count` times is worth. */
function learnedScore(count: number): number {
  return Math.min(LEARNED_CAP, LEARNED_BASE + LEARNED_STEP * Math.max(1, count));
}

/**
 * Every member's fit to one heard phrase, best first (only those worth
 * considering). A learned phrase lifts its member, but never above somebody
 * whose own name was clearly said: then the two tie, and the caller asks.
 */
function scorePhrase(
  heard: string,
  candidates: readonly VoiceNameCandidate[],
  learned: readonly LearnedName[],
): MemberFit[] {
  const said = nameTokens(heard);
  const tokens = withoutHonorifics(said);
  if (tokens.length === 0) return [];
  // "sun eel" and "a run" may be Sunil and Arun; "matt and you" is two people, never "mattyou".
  const canJoin = said.length >= 2 && said.length <= 3 && !said.some((word) => JOINERS.has(word));
  const fits: MemberFit[] = [];
  for (const candidate of candidates) {
    let best: Fit = { score: 0, joined: false };
    let via: MemberFit['via'] = 'name';
    const words = withoutHonorifics(nameTokens(candidate.name));
    if (words.length > 0) {
      const plain = fitName(tokens, words, false);
      const join = canJoin ? fitName(said, words, true) : plain;
      best = join.score > plain.score ? join : plain;
    }
    for (const alias of candidate.aliases ?? []) {
      const aliasWords = withoutHonorifics(nameTokens(alias));
      if (aliasWords.length === 0) continue;
      const fit = fitName(tokens, aliasWords, false);
      if (fit.score * ALIAS > best.score) {
        best = { score: fit.score * ALIAS, joined: fit.joined };
        via = 'alias';
      }
    }
    fits.push({
      item: candidate,
      score: best.score,
      joined: best.joined,
      via,
      count: 0,
      raw: best.score,
    });
  }
  if (learned.length > 0) {
    const key = tokens.join(' ');
    for (const entry of learned) {
      if (nameKey(entry.heard) !== key) continue;
      const index = fits.findIndex((fit) => fit.item.id === entry.memberId);
      const own = fits[index];
      if (!own) continue;
      // Somebody else's name said clearly is never overridden: at most a tie.
      const clearOther = Math.max(
        0,
        ...fits.filter((fit) => fit !== own && fit.score >= SAME_SOUND).map((fit) => fit.score),
      );
      // Lifted to what the confirmations are worth, or — when the name already
      // fits better than that — nudged ahead of a look-alike it ties with.
      let score = Math.max(
        learnedScore(entry.count),
        Math.min(EXACT, own.score + LEARNED_NUDGE * Math.min(2, entry.count)),
      );
      if (clearOther > 0) score = Math.min(score, clearOther);
      if (score > own.score)
        fits[index] = { ...own, score, joined: false, via: 'learned', count: entry.count };
    }
  }
  return fits.filter((fit) => fit.score >= CONSIDER).sort((a, b) => b.score - a.score);
}

/** Every member's best fit, kept for the people a recogniser could have meant. */
export function scoreSpokenName(
  heard: string,
  candidates: readonly VoiceNameCandidate[],
  learned: readonly LearnedName[] = [],
): readonly { readonly candidate: VoiceNameCandidate; readonly score: number }[] {
  return scorePhrase(heard, candidates, learned).map((fit) => ({
    candidate: fit.item,
    score: fit.score,
  }));
}

/** The words a person goes by: their first name and every confirmed alias. */
function spokenForms(candidate: VoiceNameCandidate): string[] {
  const first = withoutHonorifics(nameTokens(candidate.name))[0];
  const aliases = (candidate.aliases ?? []).map((alias) => nameKey(alias).replace(/ /g, ''));
  return [...new Set([...(first ? [first] : []), ...aliases])].filter(Boolean);
}

const confusableCache = new WeakMap<
  readonly VoiceNameCandidate[],
  ReadonlyMap<string, ReadonlySet<string>>
>();

/**
 * Who in the group is easily taken for whom: for each member, the others whose
 * first name (or alias) sounds or spells close to theirs — Ravi and Rajiv,
 * Hassan and Hussein, Swetha and Shwetha. Worked out once per member list. A
 * name heard near one of a pair is never filled in unasked while the other is
 * close too.
 */
export function confusablePairs(
  candidates: readonly VoiceNameCandidate[],
): ReadonlyMap<string, ReadonlySet<string>> {
  const cached = confusableCache.get(candidates);
  if (cached) return cached;
  const forms = candidates.map(spokenForms);
  const pairs = new Map<string, Set<string>>();
  const link = (a: string, b: string): void => {
    pairs.set(a, (pairs.get(a) ?? new Set<string>()).add(b));
  };
  for (let i = 0; i < candidates.length; i += 1)
    for (let j = i + 1; j < candidates.length; j += 1) {
      const a = candidates[i];
      const b = candidates[j];
      if (!a || !b) continue;
      const alike = (forms[i] ?? []).some((x) =>
        (forms[j] ?? []).some(
          (y) =>
            Math.max(nameSimilarity(x, y), nameSimilarity(y, x)) >= CONFUSABLE_AT ||
            jaroWinkler(soundKey(x), soundKey(y)) >= CONFUSABLE_SOUND ||
            (x.length >= 3 && phoneticKey(x) === phoneticKey(y)),
        ),
      );
      if (alike) {
        link(a.id, b.id);
        link(b.id, a.id);
      }
    }
  confusableCache.set(candidates, pairs);
  return pairs;
}

/**
 * Members another member's alias would collide with: somebody whose own name
 * sounds like it. "Ravi" as an alias for Ravindra collides with a Ravi in the
 * group — the alias is not kept, and "ravi" stays a question.
 */
export function aliasCollisions(
  alias: string,
  memberId: string,
  candidates: readonly VoiceNameCandidate[],
): VoiceNameCandidate[] {
  const said = nameKey(alias).replace(/ /g, '');
  if (!said) return [];
  return candidates.filter(
    (candidate) =>
      candidate.id !== memberId &&
      withoutHonorifics(nameTokens(candidate.name)).some(
        (word) => nameSimilarity(said, word) >= SAME_SOUND,
      ),
  );
}

/** One heard phrase is an everyday word, not anything a name looks like. */
function everydayWord(tokens: readonly string[]): boolean {
  return tokens.length === 1 && COMMON_WORDS.has(tokens[0] ?? '');
}

/**
 * Who a spoken name means.
 *
 * "me", "I", "myself" and the Hinglish "main"/"mujhe" are the speaker; a name
 * that matches the speaker's own member row is also the speaker. Anything else
 * is scored against every member — by name, confirmed alias and learned
 * correction — and across every hypothesis the recogniser offered for the same
 * words: each member keeps its best evidence, but hypotheses that sound alike
 * are one vote, so five near-copies of a mishearing never outvote one clear
 * hearing. Two hypotheses that clearly name different people are a question.
 *
 * The best member is filled in only when it is a very good fit, clearly ahead,
 * heard where a person belongs, backed by the top hypothesis, and has no
 * look-alike in the group close behind; otherwise it is suggested. Two or three
 * about as good are `ambiguous`: the caller asks, it never tosses a coin.
 */
export function resolveSpokenName(
  heard: string,
  candidates: readonly VoiceNameCandidate[],
  evidence: NameEvidence = {},
): NameResolution {
  const said = nameTokens(heard);
  const tokens = withoutHonorifics(said);
  if (tokens.length === 0) return { status: 'unresolved' };
  if (tokens.length === 1 && isMeWord(tokens[0] ?? '')) return { status: 'me' };
  const learned = evidence.learned ?? [];

  // Each distinct hypothesis once; sound-alike ones are one cluster, one vote.
  const phrases: string[] = [];
  const seenKeys = new Set<string>();
  for (const phrase of [heard, ...(evidence.alternatives ?? [])]) {
    const key = nameKey(phrase);
    if (!key || seenKeys.has(key) || (key.split(' ').length === 1 && isMeWord(key))) continue;
    seenKeys.add(key);
    phrases.push(phrase);
  }
  const best = new Map<string, MemberFit>();
  const primary = new Map<string, number>();
  const clusters = new Map<string, MemberFit[][]>();
  phrases.forEach((phrase, index) => {
    const fits = scorePhrase(phrase, candidates, learned);
    for (const fit of fits) {
      if (index === 0) primary.set(fit.item.id, fit.score);
      const held = best.get(fit.item.id);
      if (!held || fit.score > held.score) best.set(fit.item.id, fit);
    }
    const cluster = phoneticKey(nameKey(phrase).replace(/ /g, ''));
    clusters.set(cluster, [...(clusters.get(cluster) ?? []), fits]);
  });
  if (best.size === 0) return { status: 'unresolved' };

  // Best first; between equals, the closer spelling of the first name leads the
  // question the caller asks (Jaro-Winkler only orders — it never picks).
  const spelled = tokens.join('');
  const lead = (fit: MemberFit): number => jaroWinkler(spelled, nameTokens(fit.item.name)[0] ?? '');
  const scored = [...best.values()].sort((a, b) => b.score - a.score || lead(b) - lead(a));
  const top = scored[0];
  // Only a caller that placed the words in a person's slot reaches below ACCEPT.
  const floor = evidence.span === 'strong' ? SUGGEST_FLOOR : ACCEPT;
  if (!top || top.score < floor) return { status: 'unresolved' };
  const marginFor = (score: number): number => (score >= EXACT ? SURE_MARGIN : MARGIN);
  const close = scored.filter((fit) => top.score - fit.score < marginFor(top.score));
  if (close.length > 1) {
    // The speaker and one other: still a question — never quietly "me".
    return { status: 'ambiguous', candidates: close.slice(0, 3).map((fit) => fit.item) };
  }

  // Each cluster of hypotheses votes for the member it clearly names.
  const votes = new Set<string>();
  for (const members of clusters.values()) {
    const merged = new Map<string, number>();
    for (const fits of members)
      for (const fit of fits)
        merged.set(fit.item.id, Math.max(merged.get(fit.item.id) ?? 0, fit.score));
    const ranked = [...merged.entries()].sort((a, b) => b[1] - a[1]);
    const [first, second] = ranked;
    if (first && first[1] >= ACCEPT && first[1] - (second?.[1] ?? 0) >= marginFor(first[1]))
      votes.add(first[0]);
  }
  if (votes.size > 1) {
    const voted = scored.filter((fit) => votes.has(fit.item.id));
    return { status: 'ambiguous', candidates: voted.slice(0, 3).map((fit) => fit.item) };
  }

  const partners = confusablePairs(candidates).get(top.item.id);
  const neighbourAt = top.score >= SAME_SOUND ? NEIGHBOUR_OF_CLEAR : NEIGHBOUR;
  const neighbour = scored.some(
    (fit) => fit !== top && fit.score >= neighbourAt && partners?.has(fit.item.id) === true,
  );
  const strong = (evidence.span ?? 'strong') === 'strong';
  const clearSpan = strong || (top.score >= WEAK_AUTO && !top.joined && !everydayWord(tokens));
  const backed = (primary.get(top.item.id) ?? 0) >= ACCEPT;
  // One confirmation backs a name that fits on its own; it fills in alone from the second.
  const confirmed = top.via !== 'learned' || top.count >= LEARNED_SURE || top.raw >= AUTO;
  const auto = top.score >= AUTO && clearSpan && backed && confirmed && !neighbour;
  if (auto) {
    if (top.item.isMe) return { status: 'me' };
    return {
      status: 'resolved',
      id: top.item.id,
      name: top.item.name,
      fuzzy: top.score < EXACT,
      score: top.score,
    };
  }
  const others = scored.filter((fit) => fit !== top && fit.score >= ACCEPT).slice(0, 2);
  return {
    status: 'suggested',
    id: top.item.id,
    name: top.item.name,
    score: top.score,
    candidates: [top.item, ...others.map((fit) => fit.item)],
  };
}

/** Word-by-word tiers for group names. */
function scoreAgainst(
  heard: readonly string[],
  candidateTokens: readonly string[],
  requireAll: boolean,
): { score: number; worst: number } | null {
  let score = 0;
  let worst = 3;
  const used = new Set<number>();
  let matched = 0;
  for (const token of heard) {
    let best = 0;
    let index = -1;
    candidateTokens.forEach((other, i) => {
      const tier = used.has(i) ? 0 : tokenTier(token, other);
      if (tier > best) {
        best = tier;
        index = i;
      }
    });
    if (index >= 0) {
      used.add(index);
      matched++;
      score += best;
      worst = Math.min(worst, best);
    }
  }
  if (!matched || (requireAll && matched < heard.length)) return null;
  return { score, worst };
}

export interface VoiceGroupCandidate {
  readonly id: string;
  readonly name: string | null;
}

export type GroupResolution =
  | {
      readonly status: 'resolved';
      readonly id: string;
      readonly name: string;
      /** The spoken words are the whole of the name, spelled right. */
      readonly exact: boolean;
      readonly distinctiveAnchor?: boolean;
    }
  | {
      readonly status: 'ambiguous';
      readonly candidates: readonly VoiceGroupCandidate[];
      readonly distinctiveAnchor?: boolean;
    }
  | { readonly status: 'unresolved' };

/**
 * Which group a spoken name means. "goa" finds "Goa Trip 2026" when nothing
 * else says goa; with "Goa Trip" and "Goa Flat" both present it is ambiguous
 * and the caller asks, unless more of the name was said ("goa trip").
 */
export function resolveSpokenGroup(
  heard: string,
  groups: readonly VoiceGroupCandidate[],
  allowExtraWords = true,
): GroupResolution {
  return createSpokenGroupResolver(groups)(heard, allowExtraWords);
}

/**
 * Spoken number words, per language, as they appear in group names: speech
 * recognisers write "testing one" for a group typed "testing 1". Only English
 * for now; another language adds its own table here.
 */
const GROUP_NUMBER_WORDS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  en: {
    zero: 0,
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    eleven: 11,
    twelve: 12,
    thirteen: 13,
    fourteen: 14,
    fifteen: 15,
    sixteen: 16,
    seventeen: 17,
    eighteen: 18,
    nineteen: 19,
    twenty: 20,
    thirty: 30,
    forty: 40,
    fifty: 50,
    sixty: 60,
    seventy: 70,
    eighty: 80,
    ninety: 90,
    hundred: 100,
  },
};
const NUMBER_WORD = new Map<string, number>(
  Object.values(GROUP_NUMBER_WORDS).flatMap((table) => Object.entries(table)),
);
/**
 * Words a recogniser writes for a number it heard: "trip to" for "trip 2".
 * Trusted only as the last word of the name, and only when a group ends in that number.
 */
const NUMBER_HOMOPHONES: Readonly<Record<string, string>> = { to: '2', too: '2', for: '4' };

/** "twenty one" → "21", "one" → "1"; digits stay as they are. */
function numberWordsToDigits(tokens: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i] ?? '';
    const value = NUMBER_WORD.get(token);
    if (value === undefined) {
      out.push(token);
      continue;
    }
    const next = NUMBER_WORD.get(tokens[i + 1] ?? '');
    if (
      value >= 20 &&
      value < 100 &&
      value % 10 === 0 &&
      next !== undefined &&
      next < 10 &&
      next > 0
    ) {
      out.push(String(value + next));
      i++;
    } else out.push(String(value));
  }
  return out;
}

/**
 * A group name as comparable words: lower case, accents and punctuation out,
 * "testing-one" and "testing1" both "testing 1", number words as digits.
 */
export function groupNameWords(text: string): string[] {
  // Keep combining marks in scripts such as Tamil; dropping them collapses names.
  // A number bound to a group name ({@link bindGroupNameNumbers}) reads as its digits again.
  const words = romanise(unmaskDigits(text).normalize('NFKC'))
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    // Hyphens, slashes and dots separate words; apostrophes don't ("raj's").
    .replace(/[-_/.,:;+&]+/g, ' ')
    // "testing1" is "testing 1"; "4b" stays one identifier.
    .replace(/(\p{L})(\p{N})/gu, '$1 $2')
    .split(/\s+/)
    .map((word) => word.replace(/[^\p{L}\p{M}\p{N}]/gu, ''))
    .filter(Boolean);
  return numberWordsToDigits(words);
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * "add 500 for food to testing 1 group": the "1" belongs to the group
 * "testing 1", not to the money. Where a group whose name carries a number
 * (after a word: "Trip 2", "testing 1") is said in full, its digits are glued
 * to the word before them and masked, so no amount reader takes them and the
 * group resolver still reads the name. Every voice parser runs this first.
 */
export function bindGroupNameNumbers(text: string, groups: readonly VoiceGroupCandidate[]): string {
  // Longest names first, so "Trip 21" binds before "Trip 2" could.
  const names = groups
    .map((group) => groupNameWords(group.name ?? ''))
    .filter((words) => words.slice(1).some((w) => /^\p{N}+$/u.test(w)))
    .sort((a, b) => b.join(' ').length - a.join(' ').length);
  let out = text;
  for (const words of names) {
    const parts = words.map((word, i) =>
      i > 0 && /^\p{N}+$/u.test(word)
        ? // The digits, plain or already bound.
          `(${escapeRegExp(word)}|${escapeRegExp(maskDigits(word))})`
        : `(${escapeRegExp(word)})`,
    );
    // Words apart by spaces or hyphens; a number may also be glued on ("testing1").
    const source = parts
      .map((part, i) =>
        i === 0 ? part : `[\\s\\-_]${/^\p{N}+$/u.test(words[i] ?? '') ? '*' : '+'}${part}`,
      )
      .join('');
    const pattern = new RegExp(
      `(?<![\\p{L}\\p{N}])${source}(?![\\p{L}\\p{N}\\uE000-\\uE009])`,
      'giu',
    );
    out = out.replace(pattern, (...match: unknown[]) => {
      const groupsHeard = match.slice(1, words.length + 1) as string[];
      return groupsHeard
        .map((heard, i) =>
          i > 0 && /^\p{N}+$/u.test(words[i] ?? '')
            ? maskDigits(heard)
            : i === 0
              ? heard
              : ` ${heard}`,
        )
        .join('');
    });
  }
  return out;
}

/** {@link bindGroupNameNumbers} undone: "testing" reads "testing 1" again. */
export function unbindGroupNameNumbers(text: string): string {
  return text.replace(
    /(\p{L})([-]+)/gu,
    (_m, letter: string, digits: string) => `${letter} ${unmaskDigits(digits)}`,
  );
}

/** Levenshtein distance, early-out above `max`. */
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min((prev[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
      row.push(value);
      low = Math.min(low, value);
    }
    if (low > max) return max + 1;
    prev = row;
  }
  return prev[b.length] ?? max + 1;
}

const digitsOf = (text: string): string => (text.match(/\p{N}+/gu) ?? []).join(' ');

/**
 * Groups ordered by how much they look like a heard name, for a chooser when
 * nothing matched outright. Groups that look nothing like it keep their order
 * after the ones that do.
 */
export function rankSpokenGroups<T extends VoiceGroupCandidate>(
  heard: string,
  groups: readonly T[],
): T[] {
  const spoken = groupNameWords(heard)
    .filter((t) => !FILLER.has(t))
    .join('');
  if (!spoken) return [...groups];
  const scored = groups.map((group, index) => {
    const name = groupNameWords(group.name ?? '')
      .filter((t) => !FILLER.has(t))
      .join('');
    const close = name ? jaroWinkler(spoken, name) : 0;
    const contains = name && (name.includes(spoken) || spoken.includes(name)) ? 0.1 : 0;
    return { group, index, score: Math.min(1, close + contains) };
  });
  const LIKE = 0.75;
  return scored
    .sort((a, b) => {
      const al = a.score >= LIKE;
      const bl = b.score >= LIKE;
      if (al !== bl) return al ? -1 : 1;
      if (al && b.score !== a.score) return b.score - a.score;
      return a.index - b.index;
    })
    .map((entry) => entry.group);
}

/** Does any group's name end in this number? ("Trip 2" for a heard "trip to"). */
export function groupEndsInNumber(groups: readonly VoiceGroupCandidate[], digits: string): boolean {
  return groups.some((group) => groupNameWords(group.name ?? '').at(-1) === digits);
}

/** The number a recogniser may have written as this word ("to" → "2"), if any. */
export function numberHomophone(word: string): string | undefined {
  return NUMBER_HOMOPHONES[word];
}

/** Compile once per parse; span trials reuse normalized group names. */
export function createSpokenGroupResolver(groups: readonly VoiceGroupCandidate[]) {
  const groupTokens = groupNameWords;
  const entries = groups
    .map((item) => ({
      item,
      words: groupTokens(item.name ?? '').filter((t) => !FILLER.has(t) && t !== 'group'),
    }))
    .filter((entry) => entry.words.length > 0);
  const vocabulary = new Set(entries.flatMap((entry) => entry.words));
  const endings = new Set(entries.map((entry) => entry.words.at(-1)));
  const compact = entries.map((entry) => ({ ...entry, spelled: entry.words.join('') }));
  /**
   * Last resort, the whole name spelled near-alike ("testng 1", "wifi" for "Wi-Fi"):
   * one edit per five letters, at most two, the numbers exactly the same, and one
   * group clearly closest — otherwise nothing.
   */
  const spelledClose = (tokens: readonly string[]): GroupResolution => {
    const spelled = tokens.join('');
    const letters = spelled.replace(/\p{N}/gu, '').length;
    const max = Math.min(2, Math.floor(spelled.length / 5));
    // Short names must be spelled the same ("wifi" for "Wi-Fi"); no edits below five letters.
    if (letters < 3) return { status: 'unresolved' };
    const digits = digitsOf(tokens.join(' '));
    const near = compact
      .filter((entry) => digitsOf(entry.words.join(' ')) === digits)
      .map((entry) => ({ entry, distance: editDistance(spelled, entry.spelled, max) }))
      .filter((fit) => fit.distance <= max)
      .sort((a, b) => a.distance - b.distance);
    const [best, second] = near;
    if (!best || (second && second.distance === best.distance)) return { status: 'unresolved' };
    return {
      status: 'resolved',
      id: best.entry.item.id,
      name: best.entry.item.name ?? '',
      exact: best.distance === 0,
      // A near spelling is no anchor after a weak "for": that is usually the description.
      distinctiveAnchor: best.distance === 0,
    };
  };
  return (heard: string, allowExtraWords = true): GroupResolution => {
    // Join adjacent ASR fragments before fillers remove the "a" in "go a".
    const raw = groupTokens(heard);
    // A trailing "group"/"the" is not part of the name; under it may sit "trip to" for "Trip 2".
    while (raw.length > 1 && (raw.at(-1) === 'group' || raw.at(-1) === 'the')) raw.pop();
    if (raw.length > 1) {
      const digit = NUMBER_HOMOPHONES[raw.at(-1) ?? ''];
      if (digit && endings.has(digit)) raw[raw.length - 1] = digit;
    }
    const literal = raw.filter((t) => !FILLER.has(t) && t !== 'group').join(' ');
    const hasLiteral = entries.some(({ words }) => words.join(' ') === literal);
    for (let i = 0; i < raw.length - 1; i++) {
      {
        const joined = `${raw[i] ?? ''}${raw[i + 1] ?? ''}`;
        if (!hasLiteral && vocabulary.has(joined)) raw.splice(i, 2, joined);
      }
    }
    const tokens = raw.filter((t) => !FILLER.has(t) && t !== 'group');
    if (!tokens.length) return { status: 'unresolved' };
    const generic = new Set([
      'trip',
      'trips',
      'tip',
      'flat',
      'expenses',
      'expense',
      'express',
      'expres',
      'office',
      'lunch',
      'party',
      'weekend',
      'group',
      'dinner',
      'petrol',
      'rent',
      'tea',
      'coffee',
      'snacks',
      'groceries',
    ]);
    const variants = new Set(['express', 'expres', 'expenses', 'expense', 'trip', 'trips', 'tip']);
    const scored: { item: VoiceGroupCandidate; score: number; exact: boolean; anchor: boolean }[] =
      [];
    for (const { item: group, words } of entries) {
      if (!words.length) continue;
      const exact = tokens.join(' ') === words.join(' ');
      const anchor = tokens.some(
        (t) => !generic.has(t) && words.some((w) => !generic.has(w) && tokenTier(t, w) >= 2),
      );
      // Generic words may match in strong routing slots, but cannot anchor a
      // fuzzy group after a weak preposition such as "for".
      if (!exact && !anchor && !tokens.every((t) => words.some((w) => tokenTier(t, w) >= 2)))
        continue;
      const fit = scoreAgainst(tokens, words, false);
      if (!fit) continue;
      const unexplained = tokens.filter(
        (t) => !variants.has(t) && !words.some((w) => tokenTier(t, w) > 0),
      );
      if (unexplained.length && (!allowExtraWords || !anchor)) continue;
      const covered = words.filter((w) => tokens.some((t) => tokenTier(t, w) > 0)).length;
      const score = exact
        ? 1
        : 0.7 *
            (fit.score /
              (3 *
                Math.max(1, tokens.filter((t) => words.some((w) => tokenTier(t, w) > 0)).length))) +
          (0.3 * covered) / words.length -
          0.08 * unexplained.length;
      if (score >= 0.55) scored.push({ item: group, score, exact, anchor });
    }
    scored.sort(
      (a, b) =>
        Number(b.exact) - Number(a.exact) ||
        b.score - a.score ||
        (a.item.id < b.item.id ? -1 : a.item.id > b.item.id ? 1 : 0),
    );
    const top = scored[0];
    if (!top) return spelledClose(tokens);
    const close = scored.filter((c) => (!top.exact || c.exact) && top.score - c.score < 0.15);
    if (close.length > 1 || top.score < 0.8)
      return {
        status: 'ambiguous',
        candidates: close.slice(0, 3).map((c) => c.item),
        distinctiveAnchor: top.anchor,
      };
    return {
      status: 'resolved',
      id: top.item.id,
      name: top.item.name ?? '',
      exact: top.exact,
      distinctiveAnchor: top.anchor,
    };
  };
}
