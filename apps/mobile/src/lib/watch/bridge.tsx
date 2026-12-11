/**
 * The phone half of the watch companion.
 *
 * Mounted once near the app root, this listens for intents the paired watch
 * sends (quick-add, voice-add, request-recent) and services them through the
 * code the app already uses — the offline capture queue and the pure voice
 * parser — then relays results back. The watch holds no ledger logic; this is
 * where its taps become real writes. See `@waves/core`'s relay contract.
 *
 * v1 services intents while the app is running or backgrounded-reachable;
 * headless delivery (phone app fully killed) is a later hardening that belongs
 * in the native transport, not here.
 */

import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { AppState } from 'react-native';

import {
  CategoryId,
  coerceRecentCount,
  format as formatMoney,
  minorUnitScale,
  money as toMoney,
  parseWatchToPhone,
  resolveWatchQuickAdd,
  type WatchRecentItem,
} from '@waves/core';

import { describeActivity, parseMoney, relativeTime } from '@/data/activity';
import {
  useCreateCapture,
  useGroups,
  useVoiceAgentStatus,
  type RecentActivityRow,
} from '@/data/hooks';
import { recentActivity } from '@/data/recentActivity';
import { trackFeatureDaily } from '@/lib/events';
import { useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useDefaultCurrency } from '@/lib/currency';
import { useRecentCount } from '@/lib/recentCount';
import { useSync } from '@/sync';
import {
  agentCall,
  deleteClip,
  readClipBase64,
  sweepStaleClips,
  transcribeFile,
} from './voiceClip';
import { captureLocationIfGranted } from '@/lib/location';
import {
  CLIP_TIMEOUT_MS,
  captureDay,
  captureWhere,
  clipFailure,
  outcomeFromTranscript,
  parseWatchClip,
  processClip,
  withTimeout,
  type WatchClip,
} from './voiceClipPure';
import {
  onWatchFile,
  onWatchMessage,
  onWatchSendFailed,
  sendToWatch,
  watchAvailable,
  watchReachable,
} from './nativeModule';

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** Local calendar date (YYYY-MM-DD) — not UTC, so an evening expense keeps its day. */
function localDate(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * Turn the recent-activity feed into the flat rows the watch renders. Pure and
 * exported so it can be tested without a device: money and time are formatted
 * here (on the phone) so the watch needs no currency tables or locale data.
 */
export function buildRecentItems(
  rows: readonly RecentActivityRow[],
  count: number,
  opts: {
    myProfileId: string | null;
    locale: string;
    fallbackCurrency: string;
    someoneLabel: string;
    personalLabel: string;
    now: number;
  },
): WatchRecentItem[] {
  return rows.slice(0, count).map((row) => {
    const parsed = parseMoney(row.payload, opts.fallbackCurrency);
    return {
      title: describeActivity(row, opts.myProfileId, null, opts.someoneLabel),
      subtitle: row.group?.name ?? opts.personalLabel,
      amountText: parsed
        ? formatMoney(toMoney(parsed.amount, parsed.currency), {
            locale: opts.locale,
          })
        : '',
      whenText: relativeTime(opts.locale, row.created_at, opts.now),
      ...repeatOf(row, parsed, opts.fallbackCurrency),
    };
  });
}

/**
 * An expense the watch can add again in one tap: one that was added, has a name,
 * and a whole amount (Quick add sends whole units, so ₹12.50 is not offered).
 */
function repeatOf(
  row: RecentActivityRow,
  parsed: { amount: bigint; currency: string } | null,
  homeCurrency: string,
): Partial<WatchRecentItem> {
  const note = typeof row.payload.description === 'string' ? row.payload.description.trim() : '';
  if (row.verb !== 'added' || !note || !parsed || parsed.amount <= 0n) return {};
  // The phone re-books a quickAdd in its own currency, so a USD row repeated
  // on an INR phone would come back as INR — offer only home-currency repeats.
  if (parsed.currency.toUpperCase() !== homeCurrency.toUpperCase()) return {};
  const scale = minorUnitScale(parsed.currency);
  if (parsed.amount % scale !== 0n) return {};
  return {
    repeatNote: note.slice(0, 80),
    repeatAmount: String(parsed.amount / scale),
    repeatCurrency: parsed.currency,
    ...(row.category?.key && (Object.values(CategoryId) as string[]).includes(row.category.key)
      ? { repeatCategory: row.category.key }
      : {}),
  };
}

/** Marks a capture as made on the watch (Review shows a ⌚ tag), as `source: 'sms'` marks bank messages. */
const WATCH_SOURCE = { source: 'watch' } as const;

export function WatchBridgeProvider({ children }: { children?: ReactNode }) {
  const createCapture = useCreateCapture();
  // The mirror, not the joined feed: the feed is built only when a list is
  // actually about to be sent, and then only its newest `count` rows. Most
  // phones have no watch, and joining every activity row on every sync for a
  // payload nobody receives was pure cost.
  const { mirror } = useSync();
  const groups = useGroups();
  const { count } = useRecentCount();
  const { session } = useAuth();
  const defaultCurrency = useDefaultCurrency();
  const { t, locale } = useStrings();
  // Until the server's answer is in, trust the one this phone last saw, so a clip
  // that arrives at launch is not demoted to the free path by a pending read.
  const voiceAgent = useVoiceAgentStatus();
  const agentEnabled = voiceAgent.ready ? voiceAgent.enabled : voiceAgent.lastKnown === true;

  // The message handler is bound once; it reads the latest of everything through
  // this ref so a new recent list or a changed setting never re-subscribes.
  const stateRef = useRef({
    mirror,
    groups: groups.data ?? [],
    count,
    myProfileId: session?.user?.id ?? null,
    defaultCurrency,
    locale,
    someone: t.misc.someone,
    personal: t.captures.unassigned,
    agentEnabled,
  });
  const createRef = useRef(createCapture);
  /** The last recent payload sent, so an unchanged list is not re-sent. */
  const lastRecentRef = useRef<string | null>(null);

  // Refs are written in an effect, never during render (react-hooks/refs): the
  // once-bound message handler reads the latest of everything through them.
  useEffect(() => {
    stateRef.current = {
      mirror,
      groups: groups.data ?? [],
      count,
      myProfileId: session?.user?.id ?? null,
      defaultCurrency,
      locale,
      someone: t.misc.someone,
      personal: t.captures.unassigned,
      agentEnabled,
    };
    createRef.current = createCapture;
  });

  /**
   * Tell the watch the phone's settings (list size and the currency a quick-add is
   * booked in). Sent on mount, on a change, and again whenever the watch speaks,
   * so a watch that missed the one-shot message (a queued transfer, a fresh
   * launch, an old build) is brought up to date by its very next message.
   */
  const sendSettings = useCallback(() => {
    const s = stateRef.current;
    sendToWatch({
      t: 'settings',
      recentCount: coerceRecentCount(s.count),
      currency: s.defaultCurrency,
      // Free records nothing: the watch dictates and sends text, which needs no Waves in front here.
      audioVoice: s.agentEnabled,
    });
  }, []);

  /**
   * Send the watch the current recent list.
   *
   * `force` is for a watch that asked (`requestRecent`): it must always get an
   * answer, because a freshly launched watch has an empty list of its own and
   * would otherwise be told nothing when the payload happens to match what the
   * last watch session was sent. The automatic push deduplicates instead, so an
   * unrelated sync tick — the mirror changes often — does not spend a
   * WatchConnectivity message re-sending rows the watch already shows.
   */
  const relayRecent = useCallback((n: number, opts?: { force?: boolean }) => {
    if (!watchAvailable()) return;
    // An automatic push only while the transport reports a reachable watch,
    // checked before anything is built, so an iPhone with no watch app awake
    // never joins or serialises the list. The watch asks for it (`requestRecent`,
    // forced) whenever its Home or Recent screen appears, so a push skipped here
    // is caught up the moment it is looked at. Android's transport reports
    // reachable unconditionally (its probe is async), so it is unchanged there.
    if (!opts?.force && !watchReachable()) return;
    const s = stateRef.current;
    // Only the newest `n`, and with no profile: the watch shows each row's
    // neutral total, never the reader's stake, so there is none to compute.
    const items = buildRecentItems(recentActivity(s.mirror, null, n), n, {
      myProfileId: s.myProfileId,
      locale: s.locale,
      fallbackCurrency: s.defaultCurrency,
      someoneLabel: s.someone,
      personalLabel: s.personal,
      now: Date.now(),
    });
    const encoded = JSON.stringify(items);
    if (!opts?.force && encoded === lastRecentRef.current) return;
    // Only remember this payload as sent once the transport handoff succeeds; a
    // failed send stays eligible for the next automatic relay, so a transient
    // failure can't leave the watch stale until it asks for the list itself.
    if (sendToWatch({ t: 'recent', items })) {
      lastRecentRef.current = encoded;
    }
  }, []);

  /**
   * Forget the cached payload when a relay is reported lost in transit.
   *
   * `relayRecent` skips a list identical to the one it last sent, and a send
   * that fails only after it left this side still counted as sent — so a lost
   * transfer pinned the watch to a stale list until the list itself changed,
   * which on a quiet ledger can be days. Clearing the cache makes the next
   * automatic relay send the same list again.
   *
   * It deliberately does not re-send here. Both platforms report this only once
   * their own retries are exhausted, so an immediate retry would fail again
   * against an unpaired or deleted watch — and each failure would ask for
   * another one. The watch also asks outright (`requestRecent`) whenever its
   * Home or Recent screen appears, which is the faster path back in practice.
   */
  useEffect(() => {
    if (!watchAvailable()) return;
    return onWatchSendFailed((kind) => {
      if (kind === null || kind === 'recent') lastRecentRef.current = null;
    });
  }, []);

  /**
   * Relay the list when it actually changes, rather than when a write is made.
   *
   * `useSync`'s `mutate` only enqueues — it does not touch the mirror — and
   * `useRecentActivity` derives purely from the mirror, so relaying straight
   * after `await mutateAsync` sent the watch the list from *before* the write
   * every time: the expense just added from the wrist was the one row it could
   * never contain. Waiting for the mirror to change means the watch is told once
   * the write has actually landed, whenever that is.
   */
  useEffect(() => {
    relayRecent(count);
    // The two label strings rather than the whole `t` object, which is a fresh
    // identity each render and would run this on every one.
  }, [
    relayRecent,
    mirror,
    count,
    defaultCurrency,
    locale,
    session?.user?.id,
    t.misc.someone,
    t.captures.unassigned,
  ]);

  // Subscribe once someone is signed in. Everything the handler needs comes from the refs
  // above. Until then nothing listens, so the native side keeps every watch expense on
  // disk instead of handing it to a handler that has no account to save it to.
  const signedIn = Boolean(session?.user?.id);
  useEffect(() => {
    if (!watchAvailable() || !signedIn) return;

    const unsubscribe = onWatchMessage((raw) => {
      const msg = parseWatchToPhone(raw);
      if (!msg) {
        // An expense this phone cannot read (a newer or older relay version, or a
        // malformed one) is answered, never dropped in silence: the watch then
        // warns instead of showing "Sent" for something that was not saved.
        const kind = (raw as { t?: unknown } | null)?.t;
        if (kind === 'quickAdd' || kind === 'voiceAdd') {
          sendToWatch({ t: 'ack', ok: false, error: 'unsupported' });
        }
        return;
      }
      // Hearing from the watch app proves it is installed and paired. Counted
      // once a day per install, never with anything the watch said.
      trackFeatureDaily('watch_paired');
      sendSettings();
      void (async () => {
        const s = stateRef.current;
        try {
          switch (msg.t) {
            case 'quickAdd': {
              // The phone decides the currency: a watch that has not confirmed
              // this phone's settings may be sending a stale default.
              const booked = resolveWatchQuickAdd(msg, s.defaultCurrency);
              await createRef.current.mutateAsync({
                // The watch's per-intent id becomes the capture id, so a
                // transport retry of the same tap is a no-op upsert, not a dup.
                captureId: msg.id,
                amount: booked.amountMinor,
                currency: booked.currency,
                description: msg.note,
                ...(msg.category ? { category: msg.category } : {}),
                expenseDate: captureDay(msg, localDate(Date.now())),
                rawText: msg.note || null,
                location: await captureWhere(msg, captureLocationIfGranted),
                parsed: WATCH_SOURCE,
              });
              // No recent relay here: the write is only queued at this point,
              // so the list would still be the pre-write one. The effect above
              // sends it when the mirror actually changes.
              sendToWatch({ t: 'ack', ok: true });
              break;
            }
            case 'voiceAdd': {
              // Every sentence lands in Review — with its amounts when they
              // were heard, else as the sentence ("amount unknown"), and with
              // a group it named pre-selected. Nothing is filed from the wrist.
              const outcome = outcomeFromTranscript(msg.transcript, {
                groups: s.groups.map((g) => ({ id: g.id, name: g.name })),
                defaultCurrency: s.defaultCurrency,
                locale: s.locale,
              });
              if (outcome.captures.length === 0) {
                sendToWatch({ t: 'ack', ok: false, error: 'no-amount' });
                break;
              }
              // The single-expense case (the common one) reuses the watch id as
              // the capture id, so a replayed utterance is idempotent. A
              // multi-expense utterance keeps server-generated ids — a replay of
              // that rarer case can duplicate, a documented v1 limitation.
              const single = outcome.captures.length === 1;
              const location = await captureWhere(msg, captureLocationIfGranted);
              for (const item of outcome.captures) {
                await createRef.current.mutateAsync({
                  captureId: single ? msg.id : undefined,
                  amount: item.amountMinor,
                  currency: item.currency,
                  description: item.note,
                  expenseDate: captureDay(msg, localDate(Date.now())),
                  rawText: msg.transcript,
                  location,
                  ...(item.targetGroupId ? { targetGroupId: item.targetGroupId } : {}),
                  parsed: { ...WATCH_SOURCE, voiceTranscript: msg.transcript },
                });
              }
              sendToWatch({ t: 'ack', ok: true });
              break;
            }
            case 'voiceClip':
              // The audio arrives as a file (`onWatchFile`); this metadata-only
              // message carries nothing to act on.
              break;
            case 'requestRecent':
              relayRecent(coerceRecentCount(msg.count), { force: true });
              break;
            case 'notifAction':
              // Wired in the notification-actions phase; acknowledge for now.
              sendToWatch({ t: 'ack', ok: false, error: 'unsupported' });
              break;
          }
        } catch {
          sendToWatch({ t: 'ack', ok: false, error: 'failed' });
        }
      })();
    });

    return unsubscribe;
    // `relayRecent` and `sendSettings` are stable: this subscribes once per sign-in.
  }, [relayRecent, sendSettings, signedIn]);

  // A voice clip recorded on the watch arrives as a file. Transcribe it (Pro:
  // the voice-agent; otherwise on this phone), save what it says the way a
  // voiceAdd does — unassigned captures, nothing auto-filed — and tell the watch
  // what happened.
  const handledClips = useRef(new Map<string, unknown>());
  /** Clips that arrived while the app was not in the foreground (free path only). */
  const deferredClips = useRef<WatchClip[]>([]);
  const nudgeText = useRef({ title: '', body: '' });
  useEffect(() => {
    nudgeText.current = { title: t.captures.watchWaitingTitle, body: t.captures.watchWaitingBody };
  });
  const runClip = useRef<(clip: WatchClip) => void>(() => undefined);
  useEffect(() => {
    runClip.current = (clip) => {
      void (async () => {
        const s = stateRef.current;
        const today = captureDay(clip.where, localDate(Date.now()));
        try {
          // Bounded, so a recogniser that never answers still ends in an answer.
          const outcome = await withTimeout(
            processClip(clip, {
              agentEnabled: s.agentEnabled,
              ctx: {
                groups: s.groups.map((g) => ({ id: g.id, name: g.name })),
                defaultCurrency: s.defaultCurrency,
                locale: s.locale,
              },
              readBase64: readClipBase64,
              callAgent: agentCall({ locale: s.locale, today }),
              transcribe: (uri) => transcribeFile(uri, s.locale),
            }),
            CLIP_TIMEOUT_MS,
            clipFailure('failed'),
          );
          const single = outcome.captures.length === 1;
          const location = await captureWhere(clip.where, captureLocationIfGranted);
          for (const item of outcome.captures) {
            await createRef.current.mutateAsync({
              captureId: single ? clip.id : undefined,
              amount: item.amountMinor,
              currency: item.currency,
              description: item.note,
              expenseDate: today,
              rawText: outcome.rawText,
              location,
              ...(item.targetGroupId ? { targetGroupId: item.targetGroupId } : {}),
              parsed: WATCH_SOURCE,
            });
          }
          const reply = { t: 'voiceResult', id: clip.id, ...outcome.result } as const;
          handledClips.current.set(clip.id, reply);
          sendToWatch(reply);
        } catch {
          // No session, a refused write: the watch must still leave "Queued".
          // Allow a redelivery of this clip to try again.
          handledClips.current.delete(clip.id);
          sendToWatch({
            t: 'voiceResult',
            id: clip.id,
            status: 'error',
            text: '',
            error: 'failed',
          });
        } finally {
          deleteClip(clip.uri);
        }
      })();
    };
  });

  // A voice clip recorded on the watch arrives as a file. Transcribe it (Pro:
  // the voice-agent; otherwise on this phone), save what it says the way a
  // voiceAdd does — unassigned captures, nothing auto-filed — and tell the watch
  // what happened, whatever happened.
  useEffect(() => {
    if (!watchAvailable()) return;
    sweepStaleClips();
    const unsubscribeFile = onWatchFile((event) => {
      const clip = parseWatchClip(event);
      if (!clip) {
        // Not decodable, so there is no clip id to answer; just drop the file.
        const uri = (event as { uri?: unknown } | null)?.uri;
        if (typeof uri === 'string') deleteClip(uri);
        return;
      }
      trackFeatureDaily('watch_paired');
      sendSettings();
      // A queued transfer can be redelivered; one clip is one outcome, but the
      // watch may have missed it, so a finished clip's answer is sent again.
      if (handledClips.current.has(clip.id)) {
        const earlier = handledClips.current.get(clip.id);
        if (earlier) sendToWatch(earlier as Parameters<typeof sendToWatch>[0]);
        deleteClip(clip.uri);
        return;
      }
      handledClips.current.set(clip.id, null);
      // On-device recognition does not run for a suspended app (it would fail
      // and wrongly tell the watch so): hold the clip until the app is in front.
      if (!stateRef.current.agentEnabled && AppState.currentState !== 'active') {
        deferredClips.current.push(clip);
        // Nothing on the phone said a watch expense was waiting; the watch just sat on "Queued".
        if (deferredClips.current.length === 1)
          void import('@/lib/watch/nudge').then((m) =>
            m.nudgeOpenWaves(nudgeText.current.title, nudgeText.current.body),
          );
        return;
      }
      runClip.current(clip);
    });
    const unsubscribeState = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const waiting = deferredClips.current;
      deferredClips.current = [];
      for (const clip of waiting) runClip.current(clip);
    });
    return () => {
      unsubscribeFile();
      unsubscribeState.remove();
    };
  }, [sendSettings]);

  // Keep the watch's copy of the settings (list size + the currency a quick-add
  // is booked in) in step with the phone.
  useEffect(() => {
    if (!watchAvailable()) return;
    sendSettings();
  }, [count, defaultCurrency, sendSettings]);

  return <>{children ?? null}</>;
}
