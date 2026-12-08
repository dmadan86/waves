/**
 * Files what the Android voice widget heard as Review drafts.
 *
 * The widget never opens the app: it saves the sentence to a private folder,
 * announces "Saved for Waves Review" and leaves the reader on the home screen. This picks
 * those sentences up whenever the app is open — on mount and on every return to
 * the foreground — and writes each one as a capture-inbox draft through the
 * normal offline-first capture path, so it syncs like any other.
 *
 * Mounted beside `ClipHandoffHandler`, inside the app-lock gate: it writes to the
 * mirror, which must not be touched while the app is still locked. Renders nothing.
 */
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useCreateCapture } from '@/data/hooks';
import { useAuth } from '@/lib/auth';
import { useDefaultCurrency } from '@/lib/currency';
import { pendingWidgetVoiceDrops } from '@/lib/widgetVoiceInbox';
import { widgetVoiceCaptureInputs } from '@/lib/widgetVoiceDropPure';

export function WidgetVoiceInboxHandler() {
  const { session, loading } = useAuth();
  const ready = !loading && Boolean(session);
  const currency = useDefaultCurrency();
  const createCapture = useCreateCapture();
  // The latest of each, without re-subscribing to AppState when they change.
  const latest = useRef({ currency, create: createCapture.mutateAsync });
  useEffect(() => {
    latest.current = { currency, create: createCapture.mutateAsync };
  }, [currency, createCapture.mutateAsync]);
  const running = useRef(false);

  useEffect(() => {
    if (!ready) return;
    const ingest = async () => {
      if (running.current) return;
      running.current = true;
      try {
        for (const { drop, remove } of await pendingWidgetVoiceDrops()) {
          try {
            // One draft per currency the sentence names; every id is derived from
            // the drop's, so a pass cut short refiles the same drafts, never more.
            for (const input of widgetVoiceCaptureInputs(drop, latest.current.currency)) {
              await latest.current.create(input);
            }
            remove();
          } catch {
            // Kept on disk; the next foreground tries again with the same id.
          }
        }
      } finally {
        running.current = false;
      }
    };
    void ingest();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void ingest();
    });
    return () => sub.remove();
  }, [ready]);

  return null;
}
