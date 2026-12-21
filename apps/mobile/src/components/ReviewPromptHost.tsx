/**
 * Renders nothing until the Waves-side rules say a happy moment is the right time to ask for a
 * store review, then shows one compact "Enjoying Waves?" card. Mounted once, behind the
 * `review_prompt` flag. Never shown while the voice screen is open, so it cannot get in the way
 * of a save.
 */

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { usePathname } from 'expo-router';

import { reviewPrompt as rp } from '@waves/core';
import { Button, MODAL_ORIENTATIONS, Text, useTheme } from '@waves/ui';

import { useRouter } from '@/lib/navigation';
import { useAuth } from '@/lib/auth';
import { trackFeature } from '@/lib/events';
import type { FeatureName } from '@/lib/eventsCore';
import { buildIdentity } from '@/lib/buildIdentity';
import { useFlagEnabled } from '@/lib/flags';
import { askForStoreReview } from '@/lib/reviewPrompt/native';
import { sessionHadError } from '@/lib/reviewPrompt/session';
import {
  clearReviewPending,
  loadReviewState,
  reviewPending,
  subscribeReviewPending,
  updateReviewState,
} from '@/lib/reviewPrompt/store';
import { usePromptSlot } from '@/lib/promptQueue';
import { useStrings } from '@/i18n';

/** A beat after the save lands, so the card never races the success toast. */
const SETTLE_MS = 1500;

export function ReviewPromptHost() {
  const on = useFlagEnabled('review_prompt');
  const { session } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const theme = useTheme();
  const { t } = useStrings();
  const pending = useSyncExternalStore(subscribeReviewPending, reviewPending);
  // `want`: the rules said ask, waiting for the shared prompt slot. `open`: on screen.
  const [want, setWant] = useState(false);
  const [open, setOpen] = useState(false);
  const state = useRef<rp.ReviewPromptState | null>(null);
  const signedIn = Boolean(session);
  const eligible = on && signedIn && !pathname.startsWith('/voice');
  const granted = usePromptSlot({
    id: 'reviewPrompt',
    priority: 40,
    active: eligible && (want || open),
    delayMs: SETTLE_MS,
  });

  // Start the install-age clock at the first launch after this build, not at the first save.
  // A failed read writes nothing, so valid history is never replaced.
  useEffect(() => {
    void updateReviewState((s) => s);
  }, []);

  // A voice save is pending: ask the rules once, and only then queue for the slot.
  useEffect(() => {
    if (!eligible || !pending || want || open) return;
    let dead = false;
    void (async () => {
      const now = Date.now();
      const current = await loadReviewState(now);
      if (dead || !current) return;
      clearReviewPending();
      const verdict = rp.decideReviewPrompt(current, {
        now,
        appVersion: buildIdentity().version ?? 'unknown',
        sessionHadError: sessionHadError(),
        signedIn,
      });
      if (verdict.ask) setWant(true);
    })().catch(() => {});
    return () => {
      dead = true;
    };
  }, [eligible, pending, want, open, signedIn]);

  // The slot is ours: record the ask (re-checked against the saved state) and show it.
  useEffect(() => {
    if (!granted || !want || open) return;
    let dead = false;
    void (async () => {
      const now = Date.now();
      const appVersion = buildIdentity().version ?? 'unknown';
      let asked = false;
      const shown = await updateReviewState((s) => {
        if (dead) return s;
        const verdict = rp.decideReviewPrompt(s, {
          now,
          appVersion,
          sessionHadError: sessionHadError(),
          signedIn,
        });
        if (!verdict.ask) return s;
        asked = true;
        return rp.recordPromptShown(s, { now, appVersion });
      }, now);
      // Cancelled before the commit: stay queued. Not asked or not saved: do not open.
      if (!shown || !asked) {
        if (!dead) setWant(false);
        return;
      }
      state.current = shown;
      trackFeature('review_prompt_shown');
      setWant(false);
      setOpen(true);
    })().catch(() => setWant(false));
    return () => {
      dead = true;
    };
  }, [granted, want, open, signedIn]);

  const answer = useCallback((outcome: rp.ReviewOutcome, event: FeatureName, then?: () => void) => {
    setOpen(false);
    trackFeature(event);
    if (state.current) {
      state.current = null;
      void updateReviewState((s) => rp.recordPromptOutcome(s, outcome), Date.now(), true);
    }
    then?.();
  }, []);

  // Hidden (not dropped) while eligibility or the slot is lost, e.g. on entering /voice.
  if (!open || !eligible || !granted) return null;
  const s = t.reviewPrompt;
  const notNow = (): void => answer('not_now', 'review_prompt_not_now');
  return (
    <Modal
      supportedOrientations={MODAL_ORIENTATIONS}
      visible
      transparent
      animationType="fade"
      onRequestClose={notNow}
    >
      <View style={styles.center}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.35)' }]}
          onPress={notNow}
          accessibilityRole="button"
          accessibilityLabel={s.notNow}
        />
        <View
          style={{
            width: '86%',
            maxWidth: 360,
            padding: theme.spacing.xl,
            gap: theme.spacing.md,
            borderRadius: theme.radius.lg,
            backgroundColor: theme.color.surface,
          }}
        >
          <Text variant="heading">{s.title}</Text>
          <Text variant="body" tone="muted">
            {s.body}
          </Text>
          <Button
            label={s.yes}
            fullWidth
            onPress={() => answer('accepted', 'review_prompt_yes', () => void askForStoreReview())}
          />
          <Button
            label={s.notReally}
            variant="secondary"
            fullWidth
            onPress={() =>
              answer('not_really', 'review_prompt_not_really', () =>
                router.push('/settings/feedback'),
              )
            }
          />
          <Button label={s.notNow} variant="ghost" fullWidth onPress={notNow} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
