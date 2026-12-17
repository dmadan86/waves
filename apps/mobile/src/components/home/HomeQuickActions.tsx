/**
 * The actions you start from Home — slot 1 All actions (Friends on the Groups
 * page), slot 2 Create group on Home (Join on the Groups page, else Friends),
 * settle up, add an expense — as a strip along the foot of the balance card rather than
 * a row of tiles of their own: a small disc over a one-line word in each
 * column, so the actions cost the card a band instead of the screen a block.
 *
 * Free users get Credits in Settle up's slot (Pro keeps Settle up); Settle up
 * stays in All actions for everyone.
 *
 * Draws itself with `QuickActionsRow`, the same disc-and-label strip
 * Friends' own quick actions use — brand-tinted here, lilac there.
 */

import { useRef } from 'react';
import type { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@waves/ui';

import { DashboardActions, type DashboardAction } from '@/components/dashboard/DashboardActions';
import { QuickActionsRow, type QuickAction } from '@/components/home/QuickActionsRow';
import { useStrings } from '@/i18n';
import { useHeroCreditsAction } from '@/lib/useHeroCreditsAction';
import { HERO_ACTION_ICON, HERO_ACTION_SLOT } from '@/components/dashboard/heroSizes';
import { measureAnchor } from '@/lib/measureAnchor';
import { router } from '@/lib/navigation';
import type { AnchorRect } from '@/lib/overflowMenuPlacement';

/** Compact strip: a 24dp glyph in a 28dp disc (Friends' strip uses the same). */
const GLYPH = HERO_ACTION_ICON;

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
  /** Home: Create group takes slot 2. Handed the button's window rectangle (null
   *  if it could not be measured) so the new-group menu drops from it. */
  onCreateGroup?: (anchor: AnchorRect | null) => void;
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
  const { action: credits, sheet } = useHeroCreditsAction();
  // The "New group" button, measured at press time so its menu opens beside it.
  const createRef = useRef<View>(null);
  const pressCreate = (): void => {
    if (onCreateGroup) measureAnchor(createRef, onCreateGroup);
  };
  const actions: QuickAction[] = [
    leadWithFriends
      ? {
          key: 'friends',
          label: t.friends,
          glyph: (color) => <Ionicons name="people-outline" size={GLYPH} color={color} />,
          onPress: onRemind,
        }
      : {
          key: 'all',
          label: t.allActions.open,
          glyph: (color) => <Ionicons name="grid-outline" size={GLYPH} color={color} />,
          onPress: () => router.push('/actions'),
        },
    onCreateGroup
      ? {
          key: 'create',
          label: t.newGroup,
          glyph: (color) => <Ionicons name="people-outline" size={GLYPH} color={color} />,
          onPress: pressCreate,
          ref: createRef,
        }
      : onJoin
        ? {
            key: 'join',
            label: t.homeToday.joinGroupShort,
            // Not the people glyph: Friends, next to it, wears that one.
            glyph: (color) => <Ionicons name="ticket-outline" size={GLYPH} color={color} />,
            onPress: onJoin,
          }
        : {
            key: 'friends',
            label: t.friends,
            glyph: (color) => <Ionicons name="people-outline" size={GLYPH} color={color} />,
            onPress: onRemind,
          },
    // Review lives in the bottom bar for everyone; the hero never takes it (owner's call).
    ...(credits
      ? [
          {
            key: 'credits',
            label: credits.label,
            accessibilityLabel: credits.accessibilityLabel,
            badge: credits.badge,
            badgeColor: theme.color.brand,
            glyph: () => <Ionicons name="flash" size={GLYPH} color={theme.color.warning} />,
            onPress: credits.onPress,
          },
        ]
      : canSettle
        ? [
            {
              key: 'settle',
              label: t.homeDash.settleUp,
              glyph: (color: string) => <Ionicons name="cash-outline" size={GLYPH} color={color} />,
              onPress: onSettleUp,
            },
          ]
        : []),
    // Last, at the right-hand end: the one reached for most, under the thumb.
    {
      key: 'expense',
      label: t.group.expenseButton,
      accessibilityLabel: t.homeDash.addExpense,
      glyph: (color) => <Ionicons name="add-circle-outline" size={GLYPH} color={color} />,
      onPress: onAddExpense,
      onLongPress: onAddExpenseLong,
      tourId: 'addExpense',
    },
  ];

  if (inline) {
    const items: DashboardAction[] = [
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
              onPress: pressCreate,
              ref: createRef,
            },
          ]
        : []),
      {
        key: 'more',
        label: t.allActions.open,
        icon: 'grid-outline',
        onPress: () => router.push('/actions'),
      },
      ...(credits
        ? [
            {
              key: 'credits',
              label: credits.label,
              accessibilityLabel: credits.accessibilityLabel,
              icon: 'flash' as const,
              iconColor: theme.color.warning,
              onPress: credits.onPress,
            },
          ]
        : canSettle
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
        label: t.group.expenseButton,
        accessibilityLabel: t.homeDash.addExpense,
        icon: 'add',
        primary: true,
        onPress: onAddExpense,
        onLongPress: onAddExpenseLong,
        tourId: 'addExpense',
      },
    ];
    return (
      <>
        <DashboardActions items={items} />
        {sheet}
      </>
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
        discSize={HERO_ACTION_SLOT}
        rowPadding={tile ? 0 : theme.spacing.xs}
      />
      {sheet}
    </>
  );
}
