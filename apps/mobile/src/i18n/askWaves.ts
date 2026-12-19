/** Copy for Ask Waves' voice entry: the listening area, the idle page and the expense card. */

export interface AskWavesStrings {
  idleTitle: string;
  idleSub: string;
  tryExample: string;
  examples: readonly [string, string, string];
  speakCta: string;
  typePlaceholder: string;
  starting: string;
  listening: string;
  finishing: string;
  /** {example}. */
  hint: string;
  hintExample: string;
  tapToFinish: string;
  cancel: string;
  done: string;
  youSaid: string;
  foundOne: string;
  /** {n}: entries still needing a choice. */
  toCheck: string;
  /** {options}: "A, B or C". */
  wasIt: string;
  or: string;
  pickAmount: string;
  nothingReady: string;
  /** {amount}. */
  save: string;
  saving: string;
  /** {amount}, {date}. */
  savedLine: string;
  undo: string;
  discard: string;
  edit: string;
  anythingElse: string;
  today: string;
  couldNotSave: string;
  tellTitle: string;
  reviewTitle: string;
  reviewTitleMany: string;
  tellIdleTitle: string;
  tellIdleSub: string;
  tellExamples: readonly [string, string, string];
  typeEntry: string;
  review: string;
  startOver: string;
  /** {n}. */
  foundMany: string;
  /** {n}. */
  needsChoice: string;
}

export const askWavesEn: AskWavesStrings = {
  idleTitle: 'What did you spend?',
  idleSub: 'Say it or type it. You check every entry before it is saved.',
  tryExample: 'Try an example',
  examples: ['Chai 30, auto 120', 'Dinner 800 split with Ravi', 'How much did I spend on food?'],
  speakCta: 'Tap or hold to speak',
  typePlaceholder: 'Or type…',
  starting: 'Starting',
  listening: 'Listening',
  finishing: 'Finishing',
  hint: 'Try “{example}”',
  hintExample: 'dinner 800 split with Ravi',
  tapToFinish: 'Tap anywhere to finish',
  cancel: 'Cancel',
  done: 'Done',
  youSaid: 'What you said',
  foundOne: 'Found 1 entry',
  toCheck: '{n} to check',
  wasIt: 'Was it {options}?',
  or: 'or',
  pickAmount: 'Pick the amount to save',
  nothingReady: 'Nothing ready to save yet',
  save: 'Save {amount} expense',
  saving: 'Saving…',
  savedLine: 'Saved 1 entry · {amount} · {date}',
  undo: 'Undo',
  discard: 'Discard',
  edit: 'Edit',
  anythingElse: 'Anything else?',
  today: 'Today',
  couldNotSave: 'Could not save. Try again.',
  tellTitle: 'Tell Waves',
  reviewTitle: 'Review entry',
  reviewTitleMany: 'Review entries',
  tellIdleTitle: 'What did you spend?',
  tellIdleSub: 'Speak naturally. You can review several entries before saving.',
  tellExamples: [
    'Chai 30, auto 120',
    'Lunch 250, taxi 300, coffee 80',
    'Dinner 800 split with Ravi',
  ],
  typeEntry: 'Or type an entry',
  review: 'Review',
  startOver: 'Start over',
  foundMany: 'Found {n} entries',
  needsChoice: '{n} needs a choice before it can be saved',
};

// Translations to follow; these languages read the English until then.
export const askWavesHi = askWavesEn;
export const askWavesTa = askWavesEn;
export const askWavesAr = askWavesEn;
