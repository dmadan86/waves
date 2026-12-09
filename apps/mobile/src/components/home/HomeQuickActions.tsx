/**
 * The actions you start from Home — slot 1 All actions (Friends on the Groups
 * page), slot 2 Create group on Home (Join on the Groups page, else Friends),
 * settle up, add an expense — as a strip along the foot of the balance card rather than
 * a row of tiles of their own: a small disc over a one-line word in each
 * column, so the actions cost the card a band instead of the screen a block.
 *
 * Credits are not a core action: they live in All actions (Credits tile).
 *
 * Draws itself with `QuickActionsRow`, the same disc-and-label strip
 * Friends' own quick actions use — brand-tinted here, lilac there.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { Row, Text, useTheme } from '@waves/ui';

import { QuickActionsRow, type QuickAction } from '@/components/home/QuickActionsRow';
import { useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { TourTarget } from '@/lib/tour';

/** One box for every icon in the inline row, so all five labels share a baseline. */
export const ICON_SLOT = 30;

export function HomeQuickActions({
  onAddExpense,
  onAddExpenseLong,
  onSettleUp,
  onRemind,
  onJoin,
  onCreateGroup,
  leadWithFriends = false,
  canSettle = true,
  radius,
  tile = false,
  inline = false,
}: {
  onAddExpense: () => void;
  onAddExpenseLong: () => void;
  onSettleUp: () => void;
  /** Company users: opens Review, which has no tab of its own for them. */
  /** Opens Friends (the Friends screen), where each balance carries its own nudge. */
  onRemind: () => void;
  /** All groups: Join group takes Remind's place (join by code or QR). */
  onJoin?: () => void;
  /** Home: Create group takes slot 2 (opens the new-group menu). */
  onCreateGroup?: () => void;
  /** Groups page: Friends takes slot 1 in place of All actions. */
  leadWithFriends?: boolean;
  /** False when you owe nobody: Settle up would open an empty list. */
  canSettle?: boolean;
  /** The card's corner radius, which the strip's bottom corners follow. */
  radius: number;
  /** Home's own look: separate rounded tiles below the hero, not a strip inside it. */
  tile?: boolean;
  /** A row inside the balance card: Add · Settle · Remind · More, icon over label (owner-picked design 8). */
  inline?: boolean;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const actions = (
    [
      leadWithFriends
        ? {
            key: 'friends',
            label: t.friends,
            glyph: (color) => <Ionicons name="people-outline" size={28} color={color} />,
            onPress: onRemind,
          }
        : {
            key: 'all',
            label: t.allActions.open,
            glyph: (color) => <Ionicons name="grid-outline" size={28} color={color} />,
            onPress: () => router.push('/actions'),
          },
      onCreateGroup
        ? {
            key: 'create',
            label: t.newGroup,
            glyph: (color) => <Ionicons name="people-outline" size={28} color={color} />,
            onPress: onCreateGroup,
          }
        : onJoin
          ? {
              key: 'join',
              label: t.homeToday.joinGroupShort,
              glyph: (color) => <Ionicons name="people-outline" size={28} color={color} />,
              onPress: onJoin,
            }
          : {
              key: 'friends',
              label: t.friends,
              glyph: (color) => <Ionicons name="people-outline" size={28} color={color} />,
              onPress: onRemind,
            },
      // Review lives in the bottom bar for everyone; the hero never takes it (owner's call).
      canSettle
        ? {
            key: 'settle',
            label: t.homeDash.settleUp,
            glyph: (color) => <Ionicons name="cash-outline" size={28} color={color} />,
            onPress: onSettleUp,
          }
        : null,
      // Last, at the right-hand end: the one reached for most, under the thumb.
      {
        key: 'expense',
        label: t.homeDash.addExpense,
        glyph: (color) => <Ionicons name="add-circle-outline" size={28} color={color} />,
        onPress: onAddExpense,
        onLongPress: onAddExpenseLong,
        tourId: 'addExpense',
      },
    ] as (QuickAction | null)[]
  ).filter((a): a is QuickAction => a !== null);

  if (inline) {
    const items: {
      key: string;
      label: string;
      icon: keyof typeof Ionicons.glyphMap;
      primary?: boolean;
      onPress: () => void;
      onLongPress?: () => void;
      tourId?: string;
    }[] = [
      {
        key: 'remind',
        label: t.homeToday.remind,
        icon: 'notifications-outline',
        onPress: onRemind,
      },
      ...(onCreateGroup
        ? [
            {
              key: 'create',
              label: t.newGroup,
              icon: 'people-outline' as const,
              onPress: onCreateGroup,
            },
          ]
        : []),
      {
        key: 'more',
        label: t.allActions.open,
        icon: 'grid-outline',
        onPress: () => router.push('/actions'),
      },
      ...(canSettle
        ? [
            {
              key: 'settle',
              label: t.homeDash.settleUp,
              icon: 'swap-horizontal' as const,
              onPress: onSettleUp,
            },
          ]
        : []),
      // Rightmost, under the thumb, and filled so it reads as the main action.
      {
        key: 'add',
        label: t.homeDash.addExpense,
        icon: 'add',
        primary: true,
        onPress: onAddExpense,
        onLongPress: onAddExpenseLong,
        tourId: 'addExpense',
      },
    ];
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
              {/* Every icon sits in the same ICON_SLOT box, the filled Add circle
                  included: a taller primary glyph used to push its label below
                  the other four. */}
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
          // The first-run tour spotlights Add expense; without the target the step falls back to a centred card.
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

  return (
    <QuickActionsRow
      actions={actions}
      radius={radius}
      tile={tile}
      discColor={tile ? theme.color.surface : 'transparent'}
      iconColor={theme.color.brand}
      discSize={32}
      rowPadding={tile ? 0 : theme.spacing.sm}
    />
  );
}
