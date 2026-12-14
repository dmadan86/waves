/**
 * The top of a split group's Expenses screen, calm assistant-style (behind the `calm_screens`
 * tester flag): back, the group's name chip, sync, activity and the ⋮ menu; the group's name in
 * the serif with its dates and what it has cost, and who is in it; then (under the tabs the
 * screen draws) your balance with Settle up, and Add expense.
 *
 * The screen keeps everything else: the same tabs, filters, rows, menus and Balances. This
 * replaces only the photo hero, so the money it states is the hero's own (`ledger.myBalance`).
 */

import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { iconSize, Row, Text, useTheme } from '@waves/ui';
import { formatParts, type GroupSpend } from '@waves/core';

import { BALANCE_MASK } from '@/components/home/ScenicBalanceCard';
import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { SyncStatusIcon } from '@/components/SyncBanner';
import { StandardCard } from '@/components/standard';
import { groupLabel, type GroupRow, type MemberRow } from '@/data/types';
import { fill, plural, useStrings } from '@/i18n';
import { useBalanceHidden } from '@/lib/balanceHidden';
import { useOverflowAnchor } from '@/lib/useOverflowAnchor';
import { router } from '@/lib/navigation';
import { formatShortDateRange } from '@/lib/tripDateRange';

import { CapsuleButton, CapsuleChip, CalmRoundButton, CapsuleDot, SerifText } from './CalmKit';
import { CalmSpaceHeader } from './CalmSections';

export function GroupCalmHeader({
  groupId,
  group,
  members,
  profileId,
  spend,
  pendingForMe,
  menuItems,
}: {
  groupId: string;
  group: GroupRow;
  members: readonly MemberRow[];
  profileId: string | null;
  spend: readonly GroupSpend[] | undefined;
  /** Payment claims waiting on you: the activity bell carries a dot. */
  pendingForMe: number;
  /** The screen's own ⋮ items, so the menu is the same one the photo hero opens. */
  menuItems: readonly OverflowMenuItem[];
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const [menuOpen, setMenuOpen] = useState(false);
  const { ref: menuRef, anchor: menuAt, open: openMenuAt } = useOverflowAnchor();
  const name = group.name?.trim() || groupLabel(group, members, profileId);
  return (
    <View
      style={{
        paddingHorizontal: theme.spacing.lg,
        paddingBottom: theme.spacing.sm,
        gap: theme.spacing.sm,
      }}
    >
      <View style={{ marginHorizontal: -theme.spacing.lg }}>
        <CalmSpaceHeader
          label={name}
          letter={name.trim().slice(0, 1).toLocaleUpperCase()}
          bell={{
            label: t.activity,
            dot: pendingForMe > 0,
            onPress: () => router.push({ pathname: '/activity', params: { group: groupId } }),
          }}
          trailing={
            <>
              <SyncStatusIcon onBrand={false} groupId={groupId} />
              <View ref={menuRef} collapsable={false}>
                <CalmRoundButton
                  label={t.group.more}
                  onPress={() => openMenuAt(() => setMenuOpen(true))}
                >
                  <Ionicons name="ellipsis-vertical" size={iconSize.md} color={theme.color.text} />
                </CalmRoundButton>
              </View>
            </>
          }
        />
      </View>
      <OverflowMenu
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        items={menuItems}
        anchor={menuAt}
      />
      <SerifText accessibilityRole="header" size={34} numberOfLines={2} adjustsFontSizeToFit>
        {t.calmScreens.groupTitle}
      </SerifText>
    </View>
  );
}

/** "You are owed" over the big serif amount, then grey chips: people, dates, total spent. */
export function GroupCalmBalance({
  group,
  members,
  spend,
  currency,
  balance,
  verdict,
}: {
  group: GroupRow;
  members: readonly MemberRow[];
  spend: readonly GroupSpend[] | undefined;
  currency: string;
  balance: bigint;
  /** "You are owed", "You owe" or "All settled", worded by the screen. */
  verdict: string;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const { hidden, ready } = useBalanceHidden();
  const masked = hidden || !ready;
  const money = (minor: bigint, cur: string): string =>
    masked ? BALANCE_MASK : formatParts({ minor, currency: cur }, { locale, trimZeros: true }).text;
  const dates =
    group.type === 'trip' || group.type === 'event'
      ? formatShortDateRange(group.start_date, group.end_date, locale)
      : null;
  const first = spend?.[0];
  const chips = [
    plural(locale, members.filter((m) => !m.left_at).length, t.calmScreens.groupPeople),
    dates,
    first
      ? fill(t.calmScreens.groupTotalSpent, { amount: money(first.total, first.currency) })
      : null,
  ].filter((x): x is string => Boolean(x));
  return (
    <View style={{ paddingHorizontal: theme.spacing.lg, gap: theme.spacing.sm }}>
      <View>
        <Text variant="caption" tone="muted">
          {verdict}
        </Text>
        <SerifText size={44} numberOfLines={1} adjustsFontSizeToFit>
          {masked
            ? BALANCE_MASK
            : formatParts(
                { minor: balance < 0n ? -balance : balance, currency },
                { locale, whole: true },
              ).text}
        </SerifText>
      </View>
      <Row style={{ gap: theme.spacing.xs, flexWrap: 'wrap' }}>
        {chips.map((label) => (
          <CapsuleChip key={label} label={label} />
        ))}
      </Row>
    </View>
  );
}

/**
 * The payments that square you up, from the group overview: who pays you and whom you pay, the
 * fewest the plan needs. Record opens the Balances tab, where the existing record-a-payment flow
 * (rails, confirmations) lives, so no route changes mid-flow and no write is repeated here.
 */
export function GroupCalmPlan({
  transfers,
  nameOf,
  onRecord,
}: {
  /** Your side of the settle-up plan: `owed` true when they pay you. */
  transfers: readonly {
    key: string;
    memberId: string;
    owed: boolean;
    amount: bigint;
    currency: string;
  }[];
  nameOf: (memberId: string) => string;
  onRecord: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const { hidden, ready } = useBalanceHidden();
  const masked = hidden || !ready;
  if (transfers.length === 0) return null;
  return (
    <View style={{ paddingHorizontal: theme.spacing.lg, paddingTop: theme.spacing.sm }}>
      <StandardCard style={{ gap: theme.spacing.xs }}>
        <Row style={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <Text
            accessibilityRole="header"
            style={{ fontWeight: '600', fontSize: 15, flexShrink: 1 }}
          >
            {plural(locale, transfers.length, t.calmScreens.groupPlanTitle)}
          </Text>
          <Text variant="caption" tone="muted">
            {t.calmScreens.groupFewest}
          </Text>
        </Row>
        {transfers.slice(0, 3).map((row) => {
          const name = nameOf(row.memberId);
          const amount = masked
            ? BALANCE_MASK
            : formatParts(
                { minor: row.amount, currency: row.currency },
                { locale, trimZeros: true },
              ).text;
          return (
            <Row
              key={row.key}
              style={{ alignItems: 'center', gap: theme.spacing.md, minHeight: 52 }}
            >
              <CapsuleDot letter={name.slice(0, 1).toUpperCase()} size={32} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ fontWeight: '600', fontSize: 14 }}>
                  {name}
                </Text>
                <Text variant="caption" tone="muted" numberOfLines={1}>
                  {row.owed ? t.calmScreens.groupPlanPays : t.calmScreens.groupPlanYouPay}
                </Text>
              </View>
              <Text
                style={{
                  fontWeight: '600',
                  fontSize: 14,
                  color: row.owed ? theme.color.positive : theme.color.text,
                }}
              >
                {amount}
              </Text>
              <CapsuleButton
                label={t.calmScreens.groupPlanRecord}
                variant="ghost"
                onPress={onRecord}
              />
            </Row>
          );
        })}
      </StandardCard>
    </View>
  );
}
