/**
 * The actions you start from Home — slot 1 All actions (Friends on the Groups
 * page), slot 2 Create group on Home (Join on the Groups page, else Friends),
 * settle up, earn credits, add an expense — as a strip along the foot of the balance card rather than
 * a row of tiles of their own: a small disc over a one-line word in each
 * column, so the actions cost the card a band instead of the screen a block.
 *
 * Free users get a compact credits sheet. A low balance
 * highlights that action while keeping every disc and label aligned.
 *
 * Draws itself with `QuickActionsRow`, the same disc-and-label strip
 * Friends' own quick actions use — brand-tinted here, lilac there.
 */

import { useQuery } from '@tanstack/react-query';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable } from 'react-native';

import { Row, Text, useTheme } from '@waves/ui';

import { QuickActionsRow, type QuickAction } from '@/components/home/QuickActionsRow';
import { fill, plural, useStrings } from '@/i18n';
import { queryCredits } from '@/lib/adCredits';
import { useViewerId } from '@/lib/auth';
import { router } from '@/lib/navigation';
import { homeCreditsAction } from '@/lib/isHomeCreditsLow';
import { useEntitlement } from '@/lib/useEntitlement';
import { useRewardedAdOffer } from '@/lib/useRewardedAdOffer';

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
  pills = false,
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
  /** Small pill buttons inside the hero (Settle up · Remind · Expense · More) instead of the tile row. */
  pills?: boolean;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const viewerId = useViewerId();
  const { isPaid, resolving } = useEntitlement();
  const adOffer = useRewardedAdOffer();
  const credits = useQuery({
    queryKey: ['credits', viewerId],
    queryFn: queryCredits,
    enabled: !!viewerId,
  });

  const balance = credits.data?.credits;
  const creditAction = homeCreditsAction(balance, credits.data?.costs.voice);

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
      // Not while the plan is still being read: Free is the default, and the tile would vanish for Pro.
      ...(viewerId && !isPaid && !resolving
        ? [
            {
              key: 'credits',
              label: fill(t.homeDash[creditAction.labelKey], { n: balance ?? 0 }),
              badge: creditAction.badge,
              badgeColor: theme.color.brand,
              accessibilityLabel: `${plural(locale, balance ?? 0, t.credits.balance)}. ${t.homeDash.getCredits}`,
              glyph: () => <Ionicons name="flash" size={28} color={theme.color.warning} />,
              onPress: () =>
                void adOffer.offer('voice', { userInitiated: true, homeCredits: true }),
            },
          ]
        : []),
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

  if (pills) {
    const items: {
      key: string;
      label: string;
      icon: keyof typeof Ionicons.glyphMap;
      primary?: boolean;
      onPress: () => void;
      onLongPress?: () => void;
    }[] = [
      ...(canSettle
        ? [
            {
              key: 'settle',
              label: t.homeDash.settleUp,
              icon: 'cash-outline' as const,
              onPress: onSettleUp,
            },
          ]
        : []),
      {
        key: 'remind',
        label: t.homeDash.pillRemind,
        icon: 'notifications-outline',
        onPress: onRemind,
      },
      {
        key: 'expense',
        label: t.homeDash.addExpense,
        icon: 'add',
        primary: true,
        onPress: onAddExpense,
        onLongPress: onAddExpenseLong,
      },
      {
        key: 'more',
        label: t.homeDash.pillMore,
        icon: 'grid-outline',
        onPress: () => router.push('/actions'),
      },
    ];
    return (
      <Row
        style={{
          flexWrap: 'wrap',
          gap: theme.spacing.xs,
          // Same inset as the figure and its line above, so the pills line up with the text.
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: theme.spacing.md,
        }}
      >
        {items.map((a) => (
          <Pressable
            key={a.key}
            accessibilityRole="button"
            accessibilityLabel={a.label}
            onPress={a.onPress}
            onLongPress={a.onLongPress}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              minHeight: 36,
              paddingHorizontal: theme.spacing.md,
              borderRadius: theme.radius.pill,
              backgroundColor: a.primary ? theme.color.brand : theme.color.brandSoft,
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <Ionicons
              name={a.icon}
              size={16}
              color={a.primary ? theme.color.onBrand : theme.color.brand}
            />
            <Text
              style={{
                fontSize: 13,
                fontWeight: '600',
                color: a.primary ? theme.color.onBrand : theme.color.brand,
              }}
            >
              {a.label}
            </Text>
          </Pressable>
        ))}
      </Row>
    );
  }

  return (
    <>
      <QuickActionsRow
        actions={actions}
        radius={radius}
        tile={tile}
        discColor={tile ? theme.color.surface : 'transparent'}
        iconColor={theme.color.brand}
        discSize={32}
        rowPadding={tile ? 0 : theme.spacing.sm}
      />
      {adOffer.sheet}
    </>
  );
}
