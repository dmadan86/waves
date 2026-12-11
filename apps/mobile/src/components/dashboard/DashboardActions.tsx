/**
 * The quick actions along the foot of a dashboard's hero card (owner-picked design 8):
 * a hairline, then one column per action, a brand icon over a one-line label. The last
 * one is the main action, filled and under the thumb. Home, Personal and a company's
 * Overview each pass their own.
 */
import type { RefObject } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { Row, Text, useTheme } from '@waves/ui';

import { TourTarget } from '@/lib/tour';

/** One box for every icon in the row, so all the labels share a baseline. */
export const ICON_SLOT = 30;

export interface DashboardAction {
  readonly key: string;
  readonly label: string;
  readonly icon: keyof typeof Ionicons.glyphMap;
  /** Filled: the main action (keep it last). */
  readonly primary?: boolean;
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
      style={{
        borderTopWidth: 1,
        borderTopColor: theme.color.border,
        marginTop: theme.spacing.xs,
        paddingVertical: theme.spacing.sm,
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
            accessibilityLabel={a.label}
            onPress={a.onPress}
            onLongPress={a.onLongPress}
            hitSlop={4}
            style={({ pressed }) => ({
              flex: 1,
              alignItems: 'center',
              gap: 3,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            {/* Every icon sits in the same ICON_SLOT box, the filled primary circle
                included: a taller primary glyph used to push its label below the rest. */}
            <View
              style={{
                width: ICON_SLOT,
                height: ICON_SLOT,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {a.primary ? (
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
                  <Ionicons name={a.icon} size={20} color={theme.color.onBrand} />
                </View>
              ) : (
                <Ionicons name={a.icon} size={22} color={theme.color.brand} />
              )}
            </View>
            {/* One line, shrunk to fit rather than cut to "Add expe…". */}
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              style={{
                maxWidth: '100%',
                fontSize: 12,
                fontWeight: '700',
                color: theme.color.brand,
                textAlign: 'center',
              }}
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
