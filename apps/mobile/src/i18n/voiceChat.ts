/**
 * Copy for the voice chat (`app/voice-chat.tsx`): the bar mic's one voice
 * surface, a live listening area over a chat thread. English first while the
 * screen settles; Tamil, Hindi and Arabic reuse it until the translation pass.
 */

export interface VoiceChatStrings {
  /** The header. */
  title: string;
  /** Under the wave, while the mic is open and nothing is heard yet. */
  listening: string;
  starting: string;
  /** A turn is being read. */
  reading: string;
  /** The mic is closed. */
  idle: string;
  /** The mic button's spoken names. */
  micStart: string;
  micStop: string;
  /** The live words' region name, for a screen reader. */
  heardSoFar: string;
  /** No recogniser in this build or on this phone. */
  micUnavailable: string;
  /** The microphone permission is off. */
  micDenied: string;
  /** The empty thread. */
  hint: string;
  composerPlaceholder: string;
  send: string;
  /** {text} what the speaker said, read out on their bubble. */
  youSaid: string;
  /** {where} "Personal" or the group's name. */
  savedTo: string;
  undo: string;
  undone: string;
  open: string;
  draftKept: string;
  openDraft: string;
  noAmount: string;
  fullVoice: string;
  openFullVoice: string;
  /** {names} who it is now shared with. */
  splitWith: string;
  /** {names} {group} */
  splitNotFound: string;
  splitPersonal: string;
  undoFailed: string;
  readFailed: string;
}

export const voiceChatEn: VoiceChatStrings = {
  title: 'Talk to Waves',
  listening: 'Listening…',
  starting: 'Starting the mic…',
  reading: 'Reading…',
  idle: 'Tap the mic to talk',
  micStart: 'Start talking',
  micStop: 'Stop and send what you said',
  heardSoFar: 'Heard so far',
  micUnavailable: 'Voice is not available on this phone. Type instead.',
  micDenied: 'Turn on the microphone to talk, or type instead.',
  hint: 'Say an expense like “coffee 120”. Then change it: “make it 150”, “it was yesterday”, “split with Ravi” or “undo”.',
  composerPlaceholder: 'Type an expense or a change',
  send: 'Send',
  youSaid: 'You said: {text}',
  savedTo: 'Saved to {where}',
  undo: 'Undo',
  undone: 'Taken back',
  open: 'Open',
  draftKept: 'Kept as a draft so nothing is lost. Open it to check the details.',
  openDraft: 'Open draft',
  noAmount: 'I did not catch an amount. Try “coffee 120”.',
  fullVoice: 'This one needs the full voice screen.',
  openFullVoice: 'Open voice screen',
  splitWith: 'Split with {names} ✓',
  splitNotFound: 'I could not find {names} in {group}.',
  splitPersonal: 'Open it to split it with someone.',
  undoFailed: 'Could not take that back. Try again.',
  readFailed: 'Something went wrong reading that.',
};
