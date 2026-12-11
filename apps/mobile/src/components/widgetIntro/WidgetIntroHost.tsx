/**
 * Puts the Speak widget intro on screen by itself, once it has earned it.
 *
 * Mounted on Home. The rules are `lib/widgetIntro` (pure); the turn-taking is
 * the prompt queue, so it waits behind every other prompt and spends the
 * launch's one allowance and the day/week caps like them. The sheet itself is
 * loaded only when it is about to show, so nothing here adds to cold start.
 */

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { appVersion } from '@/lib/device';
import { localDay } from '@/lib/phonePrompt';
import { usePromptSlot } from '@/lib/promptQueue';
import { loadUpdates } from '@/lib/restart';
import {
  afterNever,
  afterNotNow,
  afterShown,
  loadIntroState,
  loadTypedExpenses,
  loadWidgetSeen,
  markIntroDone,
  recordLaunch,
  saveIntroState,
  widgetIntroEligible,
  type IntroState,
} from '@/lib/widgetIntro';

const WidgetIntroSheet = lazy(() => import('@/components/widgetIntro/WidgetIntroSheet'));

/** 45: under the push ask (50) and the campaign (55); a nice-to-know, never urgent. */
const WIDGET_INTRO_PRIORITY = 45;

interface Facts {
  readonly openDays: number;
  readonly fresh: boolean;
  readonly typed: number;
  readonly hasWidget: boolean;
  readonly state: IntroState;
}

function currentBuild(): string {
  let update = 'embedded';
  try {
    update = loadUpdates()?.updateId ?? 'embedded';
  } catch {
    // keep "embedded"
  }
  return `${appVersion() ?? ''}:${update}`;
}

async function readFacts(): Promise<Facts> {
  const [launch, typed, hasWidget, state] = await Promise.all([
    recordLaunch(localDay(), currentBuild()),
    loadTypedExpenses(),
    loadWidgetSeen(),
    loadIntroState(),
  ]);
  return { openDays: launch.openDays, fresh: launch.fresh, typed, hasWidget, state };
}

/** `closing`: the sheet is animating out; it keeps the queue slot until it has left. */
type Phase = 'idle' | 'closing' | 'done';

export function WidgetIntroHost() {
  const { session, isGuest } = useAuth();
  const [facts, setFacts] = useState<Facts | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  // Set once the intro has been on screen this session: the facts then stay as
  // they were, so counting the showing cannot pull the sheet out from under them.
  const counted = useRef(false);

  // Home stays mounted under every screen opened from it, so the intro only
  // asks while Home is the screen in front. Re-read on every focus: an expense
  // typed a minute ago counts now.
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      setFocused(true);
      void readFacts().then((next) => {
        if (live && !counted.current) setFacts(next);
      });
      return () => {
        live = false;
        setFocused(false);
      };
    }, []),
  );

  const eligible =
    facts !== null &&
    widgetIntroEligible({
      signedIn: Boolean(session),
      isGuest,
      openDays: facts.openDays,
      typedExpenses: facts.typed,
      freshSession: facts.fresh,
      hasWidget: facts.hasWidget,
      state: facts.state,
      today: localDay(),
    });

  const granted = usePromptSlot({
    id: 'widget-intro',
    priority: WIDGET_INTRO_PRIORITY,
    active: phase === 'idle' ? focused && eligible : phase === 'closing',
    delayMs: 800,
  });

  // Count the showing once it is actually on screen, not when it was wanted.
  useEffect(() => {
    if (!granted || !facts || counted.current) return;
    counted.current = true;
    void saveIntroState(afterShown(facts.state));
  }, [granted, facts]);

  const close = (change?: (s: IntroState) => IntroState) => {
    if (change) void loadIntroState().then((s) => saveIntroState(change(s)));
    setPhase('closing');
  };

  if (!granted || phase === 'done') return null;
  return (
    <Suspense fallback={null}>
      <WidgetIntroSheet
        visible={phase === 'idle'}
        mode="auto"
        // Seeing the steps is as far as the app can follow; the widget then
        // announces itself the first time it opens the voice screen.
        onAdd={markIntroDone}
        onDone={() => close()}
        onNotNow={() => close((s) => afterNotNow(s, localDay()))}
        onNever={() => close(afterNever)}
        onClosed={() => setPhase('done')}
      />
    </Suspense>
  );
}
