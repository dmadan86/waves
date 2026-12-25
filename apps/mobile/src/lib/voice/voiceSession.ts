/**
 * The Tell Waves session as a pure state machine (the VoiceSessionController's
 * brain). Two parts:
 *
 *  - {@link sessionStateOf}: which of the eight states the screen is in, read
 *    from the voice screen's own flags, so the UI and the tests speak one vocabulary.
 *  - {@link sessionReducer}: what the session keeps across a "Say another" run:
 *    the words, the save lifecycle (idempotent: a second save while one is
 *    running or after it has landed is ignored), the receipt with its Undo, and
 *    the error that keeps the words and drafts.
 *
 * No React, no I/O. The screen dispatches events as things happen.
 */

export type SessionState =
  'ready' | 'listening' | 'processing' | 'clarification' | 'review' | 'saving' | 'saved' | 'error';

export interface SessionInput {
  /** The screen's phase: listening, thinking, review, agent, committing, saved, answer. */
  phase: string;
  /** The mic is open and capturing. */
  micLive: boolean;
  /** The agent panel's stage, when the agent is answering. */
  agentStage?: 'working' | 'ready' | 'question' | 'saved';
  /** A Save is running. */
  saving: boolean;
  /** Rows that cannot be saved until the person answers a question. */
  unresolved: number;
  /** A recoverable failure is on screen. */
  failed: boolean;
}

export function sessionStateOf(input: SessionInput): SessionState {
  if (input.failed) return 'error';
  if (input.saving) return 'saving';
  switch (input.phase) {
    case 'listening':
      return input.micLive ? 'listening' : 'ready';
    case 'thinking':
    case 'committing':
      return 'processing';
    case 'review':
      return input.unresolved > 0 ? 'clarification' : 'review';
    case 'agent':
      if (input.agentStage === 'saved') return 'saved';
      if (input.agentStage === 'question') return 'clarification';
      return input.agentStage === 'ready' ? 'review' : 'processing';
    case 'saved':
    case 'answer':
      return 'saved';
    default:
      return 'ready';
  }
}

// ──────────────────────────────────────────────────────────────── rows ──

export interface ReviewRow {
  key: string;
  included: boolean;
  /** Minor units; null when no valid amount. */
  amountMinor: bigint | null;
  currency: string;
  /** Needs an answer (an amount in doubt) before it may be saved. */
  unresolved: boolean;
}

export interface SaveSummary {
  /** The rows that will be written, in order. */
  keys: string[];
  count: number;
  /** The total, when every saved row shares one currency; otherwise null. */
  totalMinor: bigint | null;
  currency: string | null;
  /** Rows held back: ticked but unresolved or without an amount. */
  held: number;
}

/** What Save writes: ticked rows with a valid amount that are not waiting on an answer. */
export function saveSummary(rows: readonly ReviewRow[]): SaveSummary {
  const ticked = rows.filter((row) => row.included);
  const ready = ticked.filter((row) => !row.unresolved && row.amountMinor !== null);
  const currencies = new Set(ready.map((row) => row.currency));
  const single = currencies.size === 1;
  return {
    keys: ready.map((row) => row.key),
    count: ready.length,
    totalMinor: single ? ready.reduce((sum, row) => sum + (row.amountMinor ?? 0n), 0n) : null,
    currency: single ? (ready[0]?.currency ?? null) : null,
    held: ticked.length - ready.length,
  };
}

// ─────────────────────────────────────────────────────────────── session ──

export interface Receipt {
  count: number;
  totalMinor: bigint | null;
  currency: string | null;
  /** The ids written, for Undo. */
  ids: string[];
  /** Whether Undo can safely take every one back (a single, persisted expense). */
  undoable: boolean;
  /** What each saved row shows (words, category, amount), for the confirmation list. */
  rows?: ReceiptRow[];
  /** Where they went: "Personal" or the group's name. */
  where?: string;
}

export interface ReceiptRow {
  key: string;
  title: string;
  category: string | null;
  amount: bigint;
  currency: string;
}

export interface SessionData {
  /** What the person said (or typed) for the run in progress. */
  transcript: string;
  stage: 'idle' | 'saving' | 'saved';
  /** Receipts of this run's saves, newest last; "Say another" starts a new run. */
  receipts: Receipt[];
  /** A recoverable failure: the words and drafts are kept. */
  error: { kind: SessionError; detail?: string } | null;
}

export type SessionError =
  | 'permission'
  | 'unavailable'
  | 'noSpeech'
  | 'noAmount'
  | 'network'
  | 'service'
  | 'partialSave'
  | 'saveFailed';

export type SessionEvent =
  | { type: 'heard'; text: string }
  | { type: 'saveRequested' }
  | { type: 'saveSucceeded'; receipt: Receipt }
  | { type: 'saveFailed'; kind?: SessionError; partialIds?: string[] }
  | { type: 'undone'; ids: string[] }
  | { type: 'failed'; kind: SessionError; detail?: string }
  | { type: 'dismissError' }
  | { type: 'sayAnother' };

export const initialSession: SessionData = {
  transcript: '',
  stage: 'idle',
  receipts: [],
  error: null,
};

export function sessionReducer(state: SessionData, event: SessionEvent): SessionData {
  switch (event.type) {
    case 'heard':
      return { ...state, transcript: event.text, error: null };
    case 'saveRequested':
      // Idempotent: a double tap, or a tap after the save landed, changes nothing.
      return state.stage === 'idle' ? { ...state, stage: 'saving', error: null } : state;
    case 'saveSucceeded':
      return state.stage === 'saving'
        ? { ...state, stage: 'saved', receipts: [...state.receipts, event.receipt] }
        : state;
    case 'saveFailed':
      return state.stage === 'saving'
        ? {
            ...state,
            stage: 'idle',
            error: { kind: event.kind ?? 'saveFailed', detail: event.partialIds?.join(',') },
          }
        : state;
    case 'undone': {
      const gone = new Set(event.ids);
      const receipts = state.receipts.filter((r) => !r.ids.every((id) => gone.has(id)));
      return { ...state, stage: 'idle', receipts };
    }
    case 'failed':
      return { ...state, error: { kind: event.kind, detail: event.detail } };
    case 'dismissError':
      return { ...state, error: null };
    case 'sayAnother':
      return { ...state, transcript: '', stage: 'idle', error: null };
  }
}

/** The session's running tally across "Say another" runs: "3 saved · ₹450". */
export function sessionTotals(receipts: readonly Receipt[]): {
  count: number;
  totalMinor: bigint | null;
  currency: string | null;
} {
  const currencies = new Set(receipts.map((r) => r.currency));
  const single = currencies.size === 1 && !currencies.has(null);
  return {
    count: receipts.reduce((n, r) => n + r.count, 0),
    totalMinor: single ? receipts.reduce((sum, r) => sum + (r.totalMinor ?? 0n), 0n) : null,
    currency: single ? ([...currencies][0] ?? null) : null,
  };
}
