/**
 * The pure half of live transcription: turning Deepgram's streaming messages
 * into one transcript, and the small byte helpers the PCM path needs. No
 * sockets, no native modules — everything here is unit-tested.
 */

export interface TranscriptState {
  /** Finalised segments, in order. */
  readonly finals: readonly string[];
  /** The current not-yet-final segment (replaced by every interim result). */
  readonly interim: string;
  /**
   * Deepgram's other hypotheses for each final segment (`channel.alternatives[1..]`),
   * parallel to `finals`. Empty arrays when the stream sent only one.
   */
  readonly finalAlts?: readonly (readonly string[])[];
  /** The other hypotheses for the interim segment. */
  readonly interimAlts?: readonly string[];
}

export const EMPTY_TRANSCRIPT: TranscriptState = {
  finals: [],
  interim: '',
  finalAlts: [],
  interimAlts: [],
};

/** The most whole-sentence alternatives handed on. */
const MAX_STREAM_ALTERNATIVES = 5;

interface ResultsMessage {
  type?: unknown;
  is_final?: unknown;
  channel?: { alternatives?: { transcript?: unknown }[] };
}

/** Parse a socket text frame; null when it is not a JSON object. */
export function parseMessage(raw: unknown): ResultsMessage | null {
  if (typeof raw !== 'string') return null;
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === 'object' ? (value as ResultsMessage) : null;
  } catch {
    return null;
  }
}

/** Fold one Deepgram message into the transcript. Non-result messages pass through. */
export function applyMessage(state: TranscriptState, message: unknown): TranscriptState {
  const parsed = typeof message === 'string' ? parseMessage(message) : (message as ResultsMessage);
  if (!parsed || (parsed.type !== undefined && parsed.type !== 'Results')) return state;
  const alternatives = parsed.channel?.alternatives;
  if (!Array.isArray(alternatives)) return state;
  const raw = alternatives[0]?.transcript;
  const text = typeof raw === 'string' ? raw.trim() : '';
  const others = segmentAlternatives(alternatives, text);
  const finalAlts = state.finalAlts ?? state.finals.map(() => []);
  if (parsed.is_final === true) {
    // An empty final just closes the segment — its interim is spent.
    return text
      ? {
          finals: [...state.finals, text],
          interim: '',
          finalAlts: [...finalAlts, others],
          interimAlts: [],
        }
      : { finals: state.finals, interim: '', finalAlts, interimAlts: [] };
  }
  return { finals: state.finals, interim: text, finalAlts, interimAlts: others };
}

/** A segment's other hypotheses: alternatives[1..], trimmed, non-empty, unlike the top one. */
function segmentAlternatives(alternatives: unknown[], top: string): string[] {
  const out: string[] = [];
  for (const entry of alternatives.slice(1)) {
    const raw = (entry as { transcript?: unknown } | null)?.transcript;
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (text && text !== top && !out.includes(text)) out.push(text);
  }
  return out;
}

/**
 * Whole-sentence alternatives for the streamed transcript, best first: the
 * full text with one segment swapped for one of its other hypotheses. Empty
 * when Deepgram returned a single alternative per segment (its default).
 */
export function streamAlternatives(state: TranscriptState): string[] {
  const segments = [...state.finals, state.interim];
  const alts = [...(state.finalAlts ?? state.finals.map(() => [])), state.interimAlts ?? []];
  const top = fullText(state);
  const out: string[] = [];
  for (let i = 0; i < segments.length; i++) {
    for (const alt of alts[i] ?? []) {
      const sentence = segments
        .map((segment, j) => (j === i ? alt : segment))
        .filter(Boolean)
        .join(' ')
        .trim();
      if (sentence && sentence !== top && !out.includes(sentence)) out.push(sentence);
      if (out.length >= MAX_STREAM_ALTERNATIVES) return out;
    }
  }
  return out;
}

/** What the captions show while speaking: finals plus the live tail. */
export function liveText(state: TranscriptState): string {
  return [...state.finals, state.interim].filter(Boolean).join(' ');
}

/**
 * The transcript to send: every final segment, plus an interim tail that never
 * got finalised (the socket closed or the wait timed out before it did).
 */
export function fullText(state: TranscriptState): string {
  return liveText(state).trim();
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP: Record<string, number> = Object.fromEntries(
  [...B64].map((char, index) => [char, index]),
);

/** Base64 → bytes without relying on a global `atob`. Ignores padding and whitespace. */
export function base64ToBytes(input: string): Uint8Array {
  const clean = input.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let buffer = 0;
  let bits = 0;
  let index = 0;
  for (const char of clean) {
    buffer = (buffer << 6) | (B64_LOOKUP[char] ?? 0);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[index++] = (buffer >> bits) & 0xff;
    }
  }
  return out.subarray(0, index);
}

/** Loudness of a little-endian 16-bit PCM chunk, 0…1 (RMS, lightly boosted for speech). */
export function pcmLevel(bytes: Uint8Array): number {
  const samples = Math.floor(bytes.length / 2);
  if (samples === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples; i++) {
    let value = bytes[i * 2]! | (bytes[i * 2 + 1]! << 8);
    if (value & 0x8000) value -= 0x10000;
    sum += value * value;
  }
  const rms = Math.sqrt(sum / samples) / 32768;
  return Math.max(0, Math.min(1, rms * 6));
}

/**
 * What a refused stream means for the mic. A 402 is the month's allowance spent
 * (`VOICE_AGENT_QUOTA`, or a streaming budget's own code), and the badge says
 * so; every other failure (offline, 5xx, a bad body) is a plain "could not
 * stream". The status decides, so a new 402 code needs no change here.
 */
export type StreamTokenFailure = 'quota' | 'error';

export function streamTokenFailure(status: number | null | undefined): StreamTokenFailure {
  return status === 402 ? 'quota' : 'error';
}

/**
 * The `voice-stream` relay. The phone streams to it, not to Deepgram: the relay
 * holds the Deepgram socket and its server-side caps (20 s of audio, 25 s of
 * wall time, 5 s idle). See supabase/functions/voice-stream/handler.ts.
 */
export const RELAY_PROTOCOL = 'waves-voice-v1';

/** The languages a person can say they speak (the app's own four). */
export const SPOKEN_LANGUAGES = ['en', 'ta', 'hi', 'ar'] as const;

/** The chosen languages when there are two or more known ones, else none (single-language mode). */
export function multiLanguages(chosen: readonly string[] | undefined): string[] {
  const known = SPOKEN_LANGUAGES.filter((code) => chosen?.includes(code));
  return known.length > 1 ? known : [];
}

/** The relay's WebSocket URL: the functions base with ws(s), plus where and in what language. */
export function relayStreamUrl(
  functionsBase: string,
  request: {
    readonly groupId?: string | null;
    readonly locale: string;
    readonly languages?: readonly string[];
  },
): string {
  const base = functionsBase.replace(/^http(s?):\/\//i, (_m, s: string) => `ws${s}://`);
  const params = new URLSearchParams({ locale: request.locale });
  if (request.groupId) params.set('groupId', request.groupId);
  const langs = multiLanguages(request.languages);
  if (langs.length) params.set('langs', langs.join(','));
  return `${base}/voice-stream?${params.toString()}`;
}

/**
 * The subprotocols the app offers: the relay's own (which it selects) and the
 * access token as `jwt-<token>` — a WebSocket upgrade cannot carry an
 * Authorization header from React Native or a browser, and a subprotocol, unlike
 * a query string, stays out of access logs.
 */
export function relayProtocols(accessToken: string): string[] {
  return [RELAY_PROTOCOL, `jwt-${accessToken}`];
}

/**
 * Why the relay closed before the stream was ready. A refusal arrives as close
 * code 4000 + the HTTP status (4402: the month is spent); anything else — a
 * dropped connection, 1006 — is a plain failure.
 */
export function relayCloseFailure(code: number | null | undefined): StreamTokenFailure {
  return typeof code === 'number' && code >= 4000 && code < 5000
    ? streamTokenFailure(code - 4000)
    : 'error';
}

/** Whether a relay message is its "Deepgram is connected" signal. */
export function isRelayReady(data: unknown): boolean {
  if (typeof data !== 'string' || !data.includes('"Ready"')) return false;
  try {
    return (JSON.parse(data) as { type?: unknown } | null)?.type === 'Ready';
  } catch {
    return false;
  }
}

/** 16 kHz mono 16-bit PCM: bytes per second of audio. */
export const PCM_BYTES_PER_SECOND = 16000 * 2;

/**
 * The audio heard before the stream's socket is open. The mic starts on the
 * press; the entitlement, the token and the socket arrive later, and without
 * this the first words fell into that gap. Chunks are held in order until a
 * sink is attached, then all of them go first and every later chunk follows
 * live. Holding stops at `maxBytes` (one whole session's worth) — the session
 * ends there anyway, and the start of the sentence is what matters.
 */
export interface PcmBuffer<T extends { byteLength: number }> {
  /** A chunk from the mic: held, or sent straight on once attached. */
  push: (chunk: T) => void;
  /** Send everything held, in order, then forward each new chunk as it comes. */
  attach: (sink: (chunk: T) => void) => void;
  /** Drop everything held and ignore whatever still arrives. */
  discard: () => void;
  /** Bytes held and not yet sent. */
  heldBytes: () => number;
  /** Every chunk kept since the press (up to the cap), sent or not — for the batch fallback. */
  chunks: () => T[];
}

export function createPcmBuffer<T extends { byteLength: number }>(maxBytes: number): PcmBuffer<T> {
  let held: T[] = [];
  const kept: T[] = [];
  let keptBytes = 0;
  let bytes = 0;
  let sink: ((chunk: T) => void) | null = null;
  let dropped = false;
  return {
    push: (chunk) => {
      if (dropped) return;
      if (keptBytes + chunk.byteLength <= maxBytes) {
        kept.push(chunk);
        keptBytes += chunk.byteLength;
      }
      if (sink) {
        sink(chunk);
        return;
      }
      if (bytes + chunk.byteLength > maxBytes) return;
      held.push(chunk);
      bytes += chunk.byteLength;
    },
    attach: (next) => {
      if (dropped) return;
      const queued = held;
      held = [];
      bytes = 0;
      for (const chunk of queued) next(chunk);
      sink = next;
    },
    discard: () => {
      dropped = true;
      held = [];
      kept.length = 0;
      keptBytes = 0;
      bytes = 0;
      sink = null;
    },
    heldBytes: () => bytes,
    chunks: () => [...kept],
  };
}

/**
 * How long a session timer still has, counted from when the recorder actually
 * started rather than from when the stream opened — but never less than
 * `floorMs`, so audio flushed from the buffer gets a moment to be transcribed.
 */
export function remainingFrom(
  startedAt: number,
  now: number,
  totalMs: number,
  floorMs: number,
): number {
  return Math.max(floorMs, totalMs - Math.max(0, now - startedAt));
}

/** Standard base64 of raw bytes (the inverse of {@link base64ToBytes}). */
export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    out += i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? B64[n & 63] : '=';
  }
  return out;
}

/** Chunks of audio as one array. */
export function joinChunks(chunks: readonly ArrayBuffer[]): Uint8Array {
  const out = new Uint8Array(chunks.reduce((sum, c) => sum + c.byteLength, 0));
  let at = 0;
  for (const chunk of chunks) {
    out.set(new Uint8Array(chunk), at);
    at += chunk.byteLength;
  }
  return out;
}

/** Less than this much audio (0.3 s) is a click, not a sentence: not worth a batch call. */
export const BATCH_MIN_BYTES = Math.round(PCM_BYTES_PER_SECOND * 0.3);

/**
 * The live stream would not attach: keep the recorder running and transcribe the
 * whole clip when the hold ends, instead of dropping the audio for the phone's
 * recogniser. Not for the monthly allowance (the batch call is refused too) and
 * not once the mic has gone.
 */
export function batchAfterAttachFailure(failure: StreamTokenFailure, micLive: boolean): boolean {
  return failure === 'error' && micLive;
}
