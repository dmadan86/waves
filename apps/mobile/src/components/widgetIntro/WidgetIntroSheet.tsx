/**
 * "Add expenses without opening Waves": a short looping film of the Speak
 * widget (tap, listen, "Lunch 250", the row lands), the one-line pitch, and
 * how to add it. Loaded lazily (`WidgetIntroHost`, Settings), so none of this
 * is on the cold-start path.
 *
 * There is no pin-widget helper in the app, so "Add widget" shows the steps
 * for this platform instead of a system dialog. Under reduced motion the film
 * is three still frames side by side; nothing loops.
 */

import { useEffect, useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Animated, Easing, Platform, View } from 'react-native';

import { format as formatMoney, minorUnitScale, money } from '@waves/core';
import { Button, iconSize, Sheet, Text, useTheme } from '@waves/ui';

import { useStrings } from '@/i18n';
import { useDefaultCurrency } from '@/lib/currency';
import { useReducedMotion } from '@/lib/reducedMotion';
import { BEATS, introMotion, RESET, STILL_AT, type IntroBeat } from '@/lib/widgetIntroMotion';

export interface WidgetIntroSheetProps {
  readonly visible: boolean;
  /** `auto`: the queue put it on screen, so it offers "Don't show again". */
  readonly mode: 'auto' | 'manual';
  /** Tapped "Add widget" (the steps are now on screen). */
  readonly onAdd: () => void;
  /** "Not now", the scrim or a drag down, before "Add widget". */
  readonly onNotNow: () => void;
  readonly onNever: () => void;
  /** Closed after the steps were shown ("Done", the scrim or a drag). */
  readonly onDone: () => void;
  readonly onClosed?: () => void;
}

export default function WidgetIntroSheet({
  visible,
  mode,
  onAdd,
  onNotNow,
  onNever,
  onDone,
  onClosed,
}: WidgetIntroSheetProps) {
  const theme = useTheme();
  const { t } = useStrings();
  const w = t.widgetIntro;
  const [steps, setSteps] = useState(false);
  const stepList = Platform.OS === 'ios' ? w.stepsIos : w.stepsAndroid;

  const add = () => {
    setSteps(true);
    onAdd();
  };

  return (
    <Sheet
      visible={visible}
      onClose={steps ? onDone : onNotNow}
      onClosed={onClosed}
      closeLabel={t.common.close}
      padded={false}
    >
      <View style={{ paddingHorizontal: theme.spacing.lg, gap: theme.spacing.md }}>
        <IntroFilm playing={visible} />
        <Text variant="title" accessibilityRole="header">
          {w.title}
        </Text>
        <Text tone="muted">{w.body}</Text>

        {steps ? (
          <View style={{ gap: theme.spacing.sm }} accessibilityLabel={w.stepsTitle}>
            <Text variant="subheading">{w.stepsTitle}</Text>
            {stepList.map((step, i) => (
              <View
                key={step}
                style={{ flexDirection: 'row', gap: theme.spacing.sm, alignItems: 'flex-start' }}
              >
                <View
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: theme.radius.pill,
                    backgroundColor: theme.color.brandSoft,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text variant="micro" tone="brand">
                    {String(i + 1)}
                  </Text>
                </View>
                <Text style={{ flex: 1 }}>{step}</Text>
              </View>
            ))}
          </View>
        ) : null}

        <View style={{ gap: theme.spacing.sm, paddingBottom: theme.spacing.sm }}>
          {steps ? (
            <Button label={w.done} variant="brand" fullWidth onPress={onDone} />
          ) : (
            <>
              <Button label={w.addWidget} variant="brand" fullWidth onPress={add} />
              <Button label={w.notNow} variant="secondary" fullWidth onPress={onNotNow} />
              {mode === 'auto' ? (
                <Button label={w.dontShowAgain} variant="ghost" fullWidth onPress={onNever} />
              ) : null}
            </>
          )}
        </View>
      </View>
    </Sheet>
  );
}

/** The film: one loop, or three still frames under reduced motion. */
function IntroFilm({ playing }: { playing: boolean }) {
  const theme = useTheme();
  const { t } = useStrings();
  const reduceMotion = useReducedMotion();
  const motion = introMotion(reduceMotion);
  const progress = useMemo(() => new Animated.Value(0), []);
  const loopMs = motion.kind === 'loop' ? motion.durationMs : 0;

  useEffect(() => {
    if (loopMs === 0 || !playing) return undefined;
    progress.setValue(0);
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: loopMs,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [loopMs, playing, progress]);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={t.widgetIntro.filmLabel}
      style={{
        flexDirection: 'row',
        justifyContent: 'center',
        gap: theme.spacing.md,
        paddingVertical: theme.spacing.md,
        backgroundColor: theme.color.surfaceMuted,
        borderRadius: theme.radius.xxl,
      }}
    >
      {motion.kind === 'loop' ? (
        <MiniPhone progress={progress} width={132} />
      ) : (
        motion.frames.map((beat) => <StillPhone key={beat} beat={beat} />)
      )}
    </View>
  );
}

function StillPhone({ beat }: { beat: IntroBeat }) {
  const progress = useMemo(() => new Animated.Value(STILL_AT[beat]), [beat]);
  return <MiniPhone progress={progress} width={92} />;
}

/** Interpolate across a beat, holding the end values outside it. */
function span(
  progress: Animated.Value,
  input: readonly number[],
  output: readonly number[],
): Animated.AnimatedInterpolation<number> {
  return progress.interpolate({
    inputRange: [...input],
    outputRange: [...output],
    extrapolate: 'clamp',
  });
}

/** A phone's home screen with the Speak widget, drawn at `width`. */
function MiniPhone({ progress, width }: { progress: Animated.Value; width: number }) {
  const theme = useTheme();
  const { t } = useStrings();
  const currency = useDefaultCurrency();
  const u = width / 132;
  const height = 196 * u;
  const amount = formatMoney(money(250n * minorUnitScale(currency), currency));

  const [tapIn, tapOut] = BEATS.tap;
  const [listenIn, listenOut] = BEATS.listen;
  const [saidIn, saidOut] = BEATS.said;
  const [rowIn, rowOut] = BEATS.row;
  const [resetIn] = RESET;

  // The finger glides in, presses, lifts away.
  const fingerOpacity = span(progress, [0, 0.04, tapOut, tapOut + 0.04], [0, 1, 1, 0]);
  const fingerMove = span(progress, [0, tapIn], [36 * u, 0]);
  const fingerScale = span(progress, [tapIn, tapIn + 0.05, tapOut], [1, 0.78, 1]);
  const widgetScale = span(progress, [tapIn, tapIn + 0.05, tapOut], [1, 0.9, 1]);
  // Listening: the screen dims, the mic and its aura pulse twice.
  const listenOpacity = span(
    progress,
    [listenIn, listenIn + 0.04, listenOut, listenOut + 0.04],
    [0, 1, 1, 0],
  );
  const step = (listenOut - listenIn) / 2;
  const auraScale = span(
    progress,
    [listenIn, listenIn + step, listenIn + step + 0.001, listenOut],
    [1, 1.9, 1, 1.9],
  );
  const auraOpacity = span(
    progress,
    [listenIn, listenIn + step, listenIn + step + 0.001, listenOut],
    [0.55, 0, 0.55, 0],
  );
  const saidOpacity = span(progress, [saidIn, saidOut, listenOut, listenOut + 0.04], [0, 1, 1, 0]);
  // The expense row lands, stays, and the loop resets.
  const rowOpacity = span(progress, [rowIn, rowOut, resetIn, 1], [0, 1, 1, 0]);
  const rowRise = span(progress, [rowIn, rowOut], [18 * u, 0]);

  const tile = 22 * u;
  const gap = 10 * u;
  const tiles = [0, 1, 2, 3, 4, 5];

  return (
    <View
      style={{
        width,
        height,
        borderRadius: 18 * u,
        borderWidth: 3 * u,
        borderColor: theme.color.text,
        backgroundColor: theme.color.surface,
        overflow: 'hidden',
        padding: 12 * u,
      }}
    >
      {/* App icons and the Speak widget, a 1x2 pill in the first column. */}
      <View style={{ flexDirection: 'row', gap }}>
        <Animated.View
          style={{
            width: tile,
            height: tile * 2 + gap,
            borderRadius: tile / 2,
            backgroundColor: theme.color.brand,
            alignItems: 'center',
            justifyContent: 'center',
            transform: [{ scale: widgetScale }],
          }}
        >
          <Ionicons name="mic" size={14 * u} color={theme.color.onBrand} />
        </Animated.View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap, width: tile * 3 + gap * 2 }}>
          {tiles.map((i) => (
            <View
              key={i}
              style={{
                width: tile,
                height: tile,
                borderRadius: 6 * u,
                backgroundColor: theme.color.surfaceMuted,
              }}
            />
          ))}
        </View>
      </View>

      {/* The finger, over the widget. */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 12 * u + tile - 4 * u,
          start: 12 * u + 2 * u,
          width: 20 * u,
          height: 20 * u,
          borderRadius: 10 * u,
          backgroundColor: theme.color.text,
          opacity: Animated.multiply(fingerOpacity, 0.35),
          transform: [
            { translateX: fingerMove },
            { translateY: fingerMove },
            { scale: fingerScale },
          ],
        }}
      />

      {/* Listening: the mic, its aura, and what was said. */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          start: 0,
          end: 0,
          backgroundColor: theme.color.surface,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10 * u,
          opacity: listenOpacity,
        }}
      >
        <View
          style={{ width: 40 * u, height: 40 * u, alignItems: 'center', justifyContent: 'center' }}
        >
          <Animated.View
            style={{
              position: 'absolute',
              width: 40 * u,
              height: 40 * u,
              borderRadius: 20 * u,
              backgroundColor: theme.color.brand,
              opacity: auraOpacity,
              transform: [{ scale: auraScale }],
            }}
          />
          <View
            style={{
              width: 40 * u,
              height: 40 * u,
              borderRadius: 20 * u,
              backgroundColor: theme.color.brand,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="mic" size={18 * u} color={theme.color.onBrand} />
          </View>
        </View>
        <Animated.View
          style={{
            opacity: saidOpacity,
            paddingHorizontal: 8 * u,
            paddingVertical: 4 * u,
            borderRadius: theme.radius.pill,
            backgroundColor: theme.color.brandSoft,
          }}
        >
          <Text variant={u < 0.9 ? 'micro' : 'caption'} tone="brand" numberOfLines={1}>
            {`“${t.widgetIntro.spoken}”`}
          </Text>
        </Animated.View>
      </Animated.View>

      {/* The saved expense. */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          start: 8 * u,
          end: 8 * u,
          bottom: 10 * u,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6 * u,
          padding: 6 * u,
          borderRadius: 10 * u,
          backgroundColor: theme.color.surface,
          borderWidth: 1,
          borderColor: theme.color.border,
          opacity: rowOpacity,
          transform: [{ translateY: rowRise }],
        }}
      >
        <View
          style={{
            width: 20 * u,
            height: 20 * u,
            borderRadius: 10 * u,
            backgroundColor: theme.color.brandSoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="fast-food-outline" size={iconSize.xs * u} color={theme.color.brand} />
        </View>
        <Text variant="micro" style={{ flex: 1 }} numberOfLines={1}>
          {t.widgetIntro.rowTitle}
        </Text>
        <Text variant="micro" numberOfLines={1}>
          {amount}
        </Text>
      </Animated.View>
    </View>
  );
}
