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
  justTellMe: string;
  readyExample: string;
  startSpeaking: string;
  orTypeExpense: string;
  finishSpeaking: string;
  gettingReady: string;
  whichAmount: string;
  differentAmount: string;
  /** {a}, {b}. */
  twoExpenses: string;
  allSet: string;
  /** {n}, {amount}. */
  savedCount: string;
  sayAnother: string;
  removeExpense: string;
  /** {category}, {date}. */
  categoryDate: string;
  /** {n}, {amount}. */
  saveMany: string;
  /** {amount}. */
  saveOneTotal: string;
  /** {n}. */
  heldBack: string;
  editExpense: string;
  tryAgain: string;
  typeInstead: string;
  errPermission: string;
  errUnavailable: string;
  errNoSpeech: string;
  errNetwork: string;
  errService: string;
  errSave: string;
  errPartial: string;
  notAnExpense: string;
  expenseSaved: string;
  /** {n}. */
  expensesSaved: string;
  total: string;
  personal: string;
  searchGroups: string;
  recentGroups: string;
  allGroups: string;
  changeGroup: string;
  noGroupMatch: string;
  savedShort: string;
  /** {n}, {amount}. */
  savedTally: string;
  openSettings: string;
  creditsBlockedPlain: string;
  discarded: string;
  undone: string;
  amountPlaceholder: string;
}

export const askWavesEn: AskWavesStrings = {
  idleTitle: 'Ask about your money',
  idleSub: 'Ask by voice or type. Answers come from your own records.',
  tryExample: 'Try an example',
  examples: ['Chai 30, auto 120', 'Dinner 800 split with Ravi', 'How much did I spend on food?'],
  speakCta: 'Tap or hold to speak',
  typePlaceholder: 'Or type…',
  starting: 'Starting',
  listening: 'Listening',
  finishing: 'Finishing',
  hint: 'Try “{example}”',
  hintExample: 'Chai 30, auto 120',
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
  justTellMe: 'Just tell me.',
  readyExample: 'Chai 30, auto 120',
  startSpeaking: 'Start speaking',
  orTypeExpense: 'Or type an expense',
  finishSpeaking: 'Finish speaking',
  gettingReady: 'Getting it ready…',
  whichAmount: 'Which amount did you mean?',
  differentAmount: 'Enter a different amount',
  twoExpenses: '2 expenses: {a} + {b}',
  allSet: 'All set.',
  savedCount: '{n} saved · {amount}',
  sayAnother: 'Say another',
  removeExpense: 'Remove expense',
  categoryDate: '{category} · {date}',
  saveMany: 'Save {n} expenses · {amount}',
  saveOneTotal: 'Save 1 expense · {amount}',
  heldBack: '{n} needs an answer and will not be saved yet',
  editExpense: 'Edit expense',
  tryAgain: 'Try again',
  typeInstead: 'Type it instead',
  errPermission: 'Waves needs the microphone to listen. You can allow it in Settings, or type it.',
  errUnavailable: 'Voice is not available on this phone right now. You can type it instead.',
  errNoSpeech: 'I did not catch anything. Try again, or type it.',
  errNetwork: 'No connection. Your words are kept. Try again when you are back online.',
  errService: 'Something went wrong on our side. Your words are kept. Try again in a moment.',
  errSave: 'Could not save. Nothing was lost. Try again.',
  errPartial: 'Some were saved and some were not. The rest are still here to try again.',
  creditsBlockedPlain: "I can't answer that one without credits. Add credits for a smarter answer.",
  discarded: 'Not saved.',
  undone: 'Removed.',
  amountPlaceholder: 'Amount',
  savedTally: '{n} saved today · {amount}',
  openSettings: 'Open settings',
  savedShort: 'Saved.',
  searchGroups: 'Search groups',
  recentGroups: 'Recent',
  allGroups: 'All groups',
  changeGroup: 'Change',
  noGroupMatch: 'No group matches.',
  expenseSaved: 'Expense saved',
  expensesSaved: '{n} expenses saved',
  total: 'Total',
  personal: 'Personal',
  notAnExpense: 'That is not an expense. To remind someone, use Remind on their balance.',
};

// Translations to follow; these languages read the English until then.
export const askWavesHi = askWavesEn;
export const askWavesTa = askWavesEn;
export const askWavesAr = askWavesEn;
