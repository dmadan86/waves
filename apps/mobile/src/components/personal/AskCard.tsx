/**
 * "Ask Waves" on Home, under the summary card: a doorway into the full Ask Waves screen.
 * Tapping the card or its text line opens the chat; a chip opens it with that question already
 * asked; the mic opens voice. Nothing is answered inside the card: one place to ask, not two.
 */

import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { directionalIcon, iconSize, Row, Text, useTheme } from '@waves/ui';

import { StandardCard } from '@/components/standard';
import { fill, useStrings } from '@/i18n';
import { homeChipParams } from '@/lib/ask/chips';
import type { AskChip } from '@/lib/askChips';
import { router } from '@/lib/navigation';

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
      : chip.kind === 'where'
        ? c.chipWhere
        : c.chipSubs;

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
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={c.title}
          onPress={() => openChat()}
        >
          <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
            <View
              style={{
                width: tinted ? 34 : 30,
                height: tinted ? 34 : 30,
                borderRadius: tinted ? theme.radius.pill : theme.radius.md,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: tinted ? theme.color.surface : theme.color.brandSoft,
              }}
            >
              <Ionicons
                name={tinted ? 'chatbubble-ellipses-outline' : 'sparkles'}
                size={iconSize.sm}
                color={theme.color.brand}
              />
            </View>
            <Text style={{ flex: 1, fontSize: 15, fontWeight: '700' }}>{c.title}</Text>
            <Ionicons
              name={directionalIcon('chevron-forward')}
              size={iconSize.sm}
              color={theme.color.textFaint}
            />
          </Row>
        </Pressable>

        <Row
          style={{
            alignItems: 'center',
            gap: theme.spacing.sm,
            minHeight: tinted ? 44 : 40,
            paddingStart: theme.spacing.md,
            paddingEnd: 5,
            borderRadius: theme.radius.pill,
            backgroundColor: tinted ? theme.color.surface : theme.color.surfaceMuted,
          }}
        >
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, color: theme.color.textFaint }}>
            {c.placeholder}
          </Text>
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

        {chips.length > 0 ? (
          <Row style={{ flexWrap: 'wrap', gap: theme.spacing.xs }}>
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
                  maxWidth: '100%',
                }}
              >
                <Text variant="caption" numberOfLines={1}>
                  {chipText(chip)}
                </Text>
              </Pressable>
            ))}
          </Row>
        ) : null}
      </StandardCard>
    </Pressable>
  );
}
