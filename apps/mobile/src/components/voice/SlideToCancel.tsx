/**
 * "‹ Slide to cancel" on the voice screen while the bar's mic is held, as a
 * track with a knob that really slides.
 *
 * The finger that started the hold is on the bar's mic, and on Android that
 * touch can be lost when the voice screen is pushed over it: sliding then did
 * nothing (vivo, 2026-12-09). This track owns its own touches, so the reader can
 * always call it off here: drag the knob most of the way, or tap it.
 */

import { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text, useTheme } from '@waves/ui';

import { isRtl } from '@/i18n';

const KNOB = 52;
const TRACK = 60;
/** Share of the track the knob must travel to cancel. */
const COMMIT = 0.55;

export function SlideToCancel({ label, onCancel }: { label: string; onCancel: () => void }) {
  const theme = useTheme();
  const rtl = isRtl();
  const [x] = useState(() => new Animated.Value(0));
  // Gesture state the responder reads while a finger moves, never during render.
  const live = useRef({ width: 0, done: false, cancel: onCancel });
  useEffect(() => {
    live.current.cancel = onCancel;
  }, [onCancel]);

  // eslint-disable-next-line react-hooks/refs -- the handlers read `live` during a gesture, not in render
  const [responder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        // The knob travels toward the start of the line (left in English, right in Arabic).
        const travel = Math.max(0, Math.min(live.current.width - KNOB - 8, rtl ? g.dx : -g.dx));
        x.setValue(rtl ? travel : -travel);
      },
      onPanResponderRelease: (_, g) => {
        const travel = rtl ? g.dx : -g.dx;
        const span = Math.max(1, live.current.width - KNOB - 8);
        const tapped = Math.abs(g.dx) < 6 && Math.abs(g.dy) < 6;
        if ((tapped || travel / span >= COMMIT) && !live.current.done) {
          live.current.done = true;
          live.current.cancel();
          return;
        }
        Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start();
      },
      onPanResponderTerminate: () => {
        Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
      },
    }),
  );

  return (
    <View
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={() => onCancel()}
      onLayout={(e) => {
        live.current.width = e.nativeEvent.layout.width;
      }}
      style={{
        height: TRACK,
        borderRadius: TRACK / 2,
        backgroundColor: theme.color.surfaceMuted,
        justifyContent: 'center',
        alignSelf: 'stretch',
      }}
      {...responder.panHandlers}
    >
      <Text tone="muted" style={{ textAlign: 'center', fontWeight: '600' }}>
        {label}
      </Text>
      <Animated.View
        style={{
          position: 'absolute',
          [rtl ? 'left' : 'right']: 4,
          width: KNOB,
          height: KNOB,
          borderRadius: KNOB / 2,
          backgroundColor: theme.color.negative,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ translateX: x }],
        }}
      >
        <Ionicons name={rtl ? 'chevron-forward' : 'chevron-back'} size={22} color="#fff" />
      </Animated.View>
    </View>
  );
}
