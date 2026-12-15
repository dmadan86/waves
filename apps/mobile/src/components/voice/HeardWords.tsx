/**
 * The words of a hold-to-talk capture as they arrive, wrapped over a few lines
 * instead of cut to one, each new word rising and fading in.
 *
 * Words are separate views (not nested Text) so each can be animated on its own:
 * nested Text cannot take a transform on Android. Only the newest words get a
 * fresh animation; the ones already shown keep their place. The tail is kept
 * when the sentence is long, so the latest words are always in sight.
 */

import { memo, useEffect, useState } from 'react';
import { Animated, View } from 'react-native';

import { Text, useTheme } from '@waves/ui';

/** More than this and the oldest words scroll off the top, the newest stay. */
const MAX_WORDS = 48;
const RISE = 6;
const DURATION = 180;

export function HeardWords({ words, reduceMotion }: { words: string; reduceMotion: boolean }) {
  const theme = useTheme();
  const all = words.trim() === '' ? [] : words.trim().split(/\s+/);
  const start = Math.max(0, all.length - MAX_WORDS);
  const shown = all.slice(start);

  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        columnGap: 5,
        rowGap: 2,
        justifyContent: 'center',
      }}
    >
      {start > 0 ? (
        <Text style={{ fontSize: 16, lineHeight: 22, color: theme.color.textMuted }}>…</Text>
      ) : null}
      {shown.map((word, i) => (
        // The key is the word's position in the whole sentence, so a word that
        // is already on screen is never re-mounted (and never re-animated) when
        // a later one arrives. A recogniser revising its last guess changes the
        // text in place, which is what it should look like.
        <Word key={start + i} word={word} animate={!reduceMotion} />
      ))}
    </View>
  );
}

const Word = memo(function Word({ word, animate }: { word: string; animate: boolean }) {
  const theme = useTheme();
  const [progress] = useState(() => new Animated.Value(animate ? 0 : 1));
  useEffect(() => {
    if (!animate) return;
    Animated.timing(progress, {
      toValue: 1,
      duration: DURATION,
      useNativeDriver: true,
    }).start();
  }, [animate, progress]);

  return (
    <Animated.View
      style={{
        opacity: progress,
        transform: [
          { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [RISE, 0] }) },
        ],
      }}
    >
      <Text style={{ fontSize: 16, lineHeight: 22, color: theme.color.text }}>{word}</Text>
    </Animated.View>
  );
});
