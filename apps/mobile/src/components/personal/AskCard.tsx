/**
 * "Ask Waves" on Home, under the summary card: a doorway into the full Ask Waves screen.
 * One compact row: the manta, the text line and the mic. Tapping the card opens the chat; a chip opens it with that question already
 * asked; the mic opens voice. Nothing is answered inside the card: one place to ask, not two.
 */

import { useEffect } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Reanimated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { iconSize, Row, Text, useTheme } from '@waves/ui';

import { StandardCard } from '@/components/standard';
import { fill, useStrings } from '@/i18n';
import { homeChipParams } from '@/lib/ask/chips';
import type { AskChip } from '@/lib/askChips';
import { router } from '@/lib/navigation';
import { useReducedMotion } from '@/lib/reducedMotion';

const FIN_STROKE = require('../../../assets/mascot/manta/fin-stroke.webp') as number;

/** The manta's own fin stroke, pre-rendered from the 3D model (scripts/render-manta-strip.mjs). */
const SHEET = { cols: 6, frames: 24, width: 168, height: 63 } as const;
/** Milliseconds per stroke: long glides with a couple of real flaps between them, never a steady beat. */
const STROKES = [4200, 1100, 1300, 5200, 4600, 1200, 5600, 1000, 1150, 1500, 6200];

/** The Ask mark: the manta gliding, its fins beating now and then. Still for reduced motion. */
export function AskMark({ width }: { width: number }) {
  const still = useReducedMotion();
  const height = Math.round((width * SHEET.height) / SHEET.width);
  const stroke = useSharedValue(0);
  useEffect(() => {
    if (still) return;
    stroke.set(
      withRepeat(
        withSequence(
          ...STROKES.map((duration, i) =>
            withTiming(i + 1, { duration, easing: Easing.inOut(Easing.sin) }),
          ),
        ),
        -1,
      ),
    );
    return () => cancelAnimation(stroke);
  }, [still, stroke]);
  const sheet = useAnimatedStyle(() => {
    const frame = Math.floor(stroke.value * SHEET.frames) % SHEET.frames;
    return {
      transform: [
        { translateX: -(frame % SHEET.cols) * width },
        { translateY: -Math.floor(frame / SHEET.cols) * height },
      ],
    };
  });
  return (
    <View style={{ width, height, overflow: 'hidden' }}>
      <Reanimated.Image
        source={FIN_STROKE}
        accessibilityIgnoresInvertColors
        fadeDuration={0}
        resizeMode="stretch"
        style={[{ width: width * SHEET.cols, height: height * (SHEET.frames / SHEET.cols) }, sheet]}
      />
    </View>
  );
}

/**
 * Where the card leads: the chat, in this space, optionally with a chip to ask at
 * once. The chip travels as its kind (`homeChipParams`), answered without reading
 * words; `label` is only what the chat shows as the question.
 */
export function askChatHref(
  space: string | undefined,
  chip?: { chip: AskChip; label: string },
): { pathname: '/personal/ask'; params: Record<string, string> } {
  const params: Record<string, string> = {};
  if (space) params.space = space;
  if (chip) {
    Object.assign(params, homeChipParams(chip.chip));
    params.q = chip.label;
    params.go = '1';
  }
  return { pathname: '/personal/ask', params };
}

export function AskCard({
  space,
  chips,
  categoryLabel,
  tinted = false,
}: {
  today?: string;
  /** A group's id when drawn on a shared space's Home. */
  space?: string;
  chips: readonly AskChip[];
  categoryLabel: (category: string) => string;
  /** A shared space's Home: a brand-tinted card, a round chat mark and a white composer. */
  tinted?: boolean;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const c = t.askCard;

  const chipText = (chip: AskChip): string =>
    chip.kind === 'up'
      ? fill(c.chipUp, { category: categoryLabel(chip.category), pct: chip.pct })
      : {
          where: c.chipWhere,
          subs: c.chipSubs,
          biggest: c.chipBiggest,
          month: c.chipMonth,
          owed: c.chipOwed,
        }[chip.kind];

  const openChat = (chip?: AskChip): void => {
    router.push(askChatHref(space, chip ? { chip, label: chipText(chip) } : undefined));
  };

  // The outer press is for touch only: a screen reader reaches the header, mic and
  // chips as their own buttons, since controls nested in one button are hidden from it.
  return (
    <Pressable accessible={false} onPress={() => openChat()}>
      <StandardCard
        style={{
          gap: theme.spacing.sm,
          borderColor: tinted ? theme.color.brandSoft : `${theme.color.brand}40`,
          ...(tinted ? { backgroundColor: theme.color.brandSoft } : null),
        }}
      >
        <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
          <AskMark width={64} />
          <Row
            style={{
              flex: 1,
              alignItems: 'center',
              minHeight: 44,
              paddingEnd: 5,
              borderRadius: theme.radius.pill,
              backgroundColor: tinted ? theme.color.surface : theme.color.surfaceMuted,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={c.title}
              onPress={() => openChat()}
              style={{
                flex: 1,
                minHeight: 44,
                justifyContent: 'center',
                paddingHorizontal: theme.spacing.md,
              }}
            >
              <Text numberOfLines={1} style={{ fontSize: 14, color: theme.color.textMuted }}>
                {c.placeholder}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={c.speak}
              hitSlop={8}
              onPress={() =>
                router.push({
                  pathname: '/voice',
                  params: space ? { group: space } : { scope: 'personal' },
                })
              }
              style={{
                width: tinted ? 34 : 30,
                height: tinted ? 34 : 30,
                borderRadius: theme.radius.pill,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.color.brand,
              }}
            >
              <Ionicons name="mic" size={iconSize.sm} color={theme.color.onBrand} />
            </Pressable>
          </Row>
        </Row>

        {chips.length > 0 ? (
          // One line that scrolls sideways, out to the card's own edges.
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginHorizontal: -(theme.spacing.md + 2) }}
            contentContainerStyle={{
              gap: theme.spacing.xs,
              paddingHorizontal: theme.spacing.md + 2,
            }}
          >
            {chips.map((chip, i) => (
              <Pressable
                key={i}
                accessibilityRole="button"
                onPress={() => openChat(chip)}
                style={{
                  borderRadius: theme.radius.pill,
                  borderWidth: 1,
                  borderColor: theme.color.border,
                  ...(tinted ? { backgroundColor: theme.color.surface } : null),
                  paddingHorizontal: theme.spacing.sm,
                  paddingVertical: 5,
                }}
              >
                <Text variant="caption" numberOfLines={1}>
                  {chipText(chip)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
      </StandardCard>
    </Pressable>
  );
}
