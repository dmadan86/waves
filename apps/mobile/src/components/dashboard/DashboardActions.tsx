/**
 * The quick actions along the foot of a dashboard's hero card (owner-picked design 8):
 * a hairline, then one column per action, a brand icon over its label. The last
 * one is the main action, filled and under the thumb. Home, Personal and a company's
 * Overview each pass their own.
 *
 * Every column is built the same way, top-down, so the row reads as two straight
 * lines: the icons on one, the labels on the other.
 *   - equal columns (flex 1 each, no gap between them, so nothing but the count
 *     decides a column's width);
 *   - the same ICON_SLOT box for every icon, the filled primary circle included,
 *     with the glyph centred in it;
 *   - one label style for every item, starting right under the box. A label too
 *     long for its column wraps to a second line, centred; it is never shrunk on
 *     its own, so "Add expense" keeps the size of "Remind".
 * The row aligns its columns to the top, never the centre: a two-line label must
 * not lift its own icon above the neighbours'.
 */
import type { RefObject } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { Row, Text, useTheme } from '@waves/ui';

import { TourTarget } from '@/lib/tour';
import { HERO_ACTION_ICON, HERO_ACTION_SLOT } from '@/components/dashboard/heroSizes';

/** One box for every icon in the row, so all the labels start on the same line. */
export const ICON_SLOT = HERO_ACTION_SLOT;
/** A label wraps to this many lines at most, the same for every column. */
export const LABEL_LINES = 2;
/** The smallest a column may be, top to bottom: the 44pt touch target. */
export const MIN_TARGET = 44;

export interface DashboardAction {
  readonly key: string;
  readonly label: string;
  readonly icon: keyof typeof Ionicons.glyphMap;
  /** Filled: the main action (keep it last). */
  readonly primary?: boolean;
  /** Overrides the brand ink (Credits is amber). */
  readonly iconColor?: string;
  readonly accessibilityLabel?: string;
  readonly onPress: () => void;
  readonly onLongPress?: () => void;
  /** A first-run tour step anchors here. */
  readonly tourId?: string;
  /** Measured for a menu that drops from this action (Home's "New group"). */
  readonly ref?: RefObject<View | null>;
}

export function DashboardActions({ items }: { items: readonly DashboardAction[] }) {
  const theme = useTheme();
  return (
    <Row
      gap={0}
      style={{
        // Top, not centre: see the note at the top of the file.
        alignItems: 'flex-start',
        borderTopWidth: 1,
        borderTopColor: theme.color.border,
        marginTop: theme.spacing.xs,
        paddingVertical: theme.spacing.xs,
        // A breath at both ends, so the last label never touches the card's edge.
        paddingHorizontal: theme.spacing.xs,
      }}
    >
      {items.map((a) => {
        const button = (
          <Pressable
            key={a.key}
            ref={a.ref}
            accessibilityRole="button"
            accessibilityLabel={a.accessibilityLabel ?? a.label}
            onPress={a.onPress}
            onLongPress={a.onLongPress}
            hitSlop={4}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: MIN_TARGET,
              alignItems: 'center',
              justifyContent: 'flex-start',
              gap: theme.spacing.xs,
              // The label's own breath inside the column, in place of a gap
              // between columns that would make the end columns narrower.
              paddingHorizontal: theme.spacing.xs / 2,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <View
              style={{
                width: ICON_SLOT,
                height: ICON_SLOT,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {a.primary ? (
                // The main action keeps its fill, but as a circle exactly the
                // box's height: it marks the action without pushing its label down.
                <View
                  style={{
                    width: ICON_SLOT,
                    height: ICON_SLOT,
                    borderRadius: ICON_SLOT / 2,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: theme.color.brand,
                  }}
                >
                  <Ionicons name={a.icon} size={HERO_ACTION_ICON} color={theme.color.onBrand} />
                </View>
              ) : (
                <Ionicons
                  name={a.icon}
                  size={HERO_ACTION_ICON}
                  color={a.iconColor ?? theme.color.brand}
                />
              )}
            </View>
            {/* One style for every label; wraps rather than shrinks. */}
            <Text
              variant="micro"
              tone="brand"
              numberOfLines={LABEL_LINES}
              align="center"
              style={{ alignSelf: 'stretch', fontWeight: '700' }}
            >
              {a.label}
            </Text>
          </Pressable>
        );
        return a.tourId ? (
          <TourTarget key={a.key} id={a.tourId} style={{ flex: 1 }}>
            {button}
          </TourTarget>
        ) : (
          button
        );
      })}
    </Row>
  );
}
