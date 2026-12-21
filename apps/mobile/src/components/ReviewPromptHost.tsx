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
  saveReviewState,
  subscribeReviewPending,
} from '@/lib/reviewPrompt/store';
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
  const [open, setOpen] = useState(false);
  const state = useRef<rp.ReviewPromptState | null>(null);
  const signedIn = Boolean(session);
  const inVoice = pathname.startsWith('/voice');

  // Start the install-age clock at the first launch after this build, not at the first save.
  useEffect(() => {
    void loadReviewState().then(saveReviewState);
  }, []);

  useEffect(() => {
    if (!on || !pending || open || inVoice) return;
    const timer = setTimeout(() => {
      void (async () => {
        clearReviewPending();
        const now = Date.now();
        const current = await loadReviewState(now);
        const version = buildIdentity().version ?? 'unknown';
        const verdict = rp.decideReviewPrompt(current, {
          now,
          appVersion: version,
          sessionHadError: sessionHadError(),
          signedIn,
        });
        if (!verdict.ask) return;
        const shown = rp.recordPromptShown(current, { now, appVersion: version });
        state.current = shown;
        await saveReviewState(shown);
        trackFeature('review_prompt_shown');
        setOpen(true);
      })().catch(() => {});
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [on, pending, open, inVoice, signedIn]);

  const answer = useCallback((outcome: rp.ReviewOutcome, event: FeatureName, then?: () => void) => {
    setOpen(false);
    trackFeature(event);
    if (state.current) {
      const next = rp.recordPromptOutcome(state.current, outcome);
      state.current = next;
      void saveReviewState(next);
    }
    then?.();
  }, []);

  if (!open) return null;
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
