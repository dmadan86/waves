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

import { useTheme } from '@waves/ui';

import { QuickActionsRow, type QuickAction } from '@/components/home/QuickActionsRow';
import { fill, plural, useStrings } from '@/i18n';
import { queryCredits } from '@/lib/adCredits';
import { useViewerId } from '@/lib/auth';
import { useCaptures } from '@/data/hooks';
import { foldedCaptureCount } from '@/lib/captureBatch';
import { homeSecondActionKey } from '@/lib/companyTab';
import { captureInboxActionState } from '@/lib/dashboardActions';
import { router } from '@/lib/navigation';
import { useViewerCompanyIds } from '@/lib/useCompanyTab';
import { homeCreditsAction } from '@/lib/isHomeCreditsLow';
import { useEntitlement } from '@/lib/useEntitlement';
import { useRewardedAdOffer } from '@/lib/useRewardedAdOffer';

export function HomeQuickActions({
  onAddExpense,
  onAddExpenseLong,
  onSettleUp,
  onReview,
  onRemind,
  onJoin,
  onCreateGroup,
  leadWithFriends = false,
  canSettle = true,
  radius,
  tile = false,
}: {
  onAddExpense: () => void;
  onAddExpenseLong: () => void;
  onSettleUp: () => void;
  /** Company users: opens Review, which has no tab of its own for them. */
  onReview: () => void;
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

  const isReview = homeSecondActionKey(useViewerCompanyIds()) === 'review';
  // Same folded count as the Review tab's badge.
  const reviewBadge = captureInboxActionState(foldedCaptureCount(useCaptures().data ?? [])).badge;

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
      isReview
        ? {
            key: 'review',
            label: t.review,
            badge: reviewBadge,
            badgeColor: theme.color.negative,
            glyph: (color) => <Ionicons name="file-tray-full-outline" size={28} color={color} />,
            onPress: onReview,
          }
        : canSettle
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
