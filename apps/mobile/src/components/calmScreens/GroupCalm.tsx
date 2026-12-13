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
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { directionalIcon, iconSize, Row, Text, useTheme } from '@waves/ui';
import { formatParts, type GroupSpend } from '@waves/core';

import { BALANCE_MASK } from '@/components/home/ScenicBalanceCard';
import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { GroupPhoto } from '@/components/GroupPhoto';
import { PersonAvatar } from '@/components/PersonAvatar';
import { SyncStatusIcon } from '@/components/SyncBanner';
import { StandardCard } from '@/components/standard';
import { useBlockedUsers } from '@/data/blocked';
import { groupLabel, isBlockedMember, isGhost, type GroupRow, type MemberRow } from '@/data/types';
import { fill, plural, useStrings } from '@/i18n';
import { useBalanceHidden } from '@/lib/balanceHidden';
import { useOverflowAnchor } from '@/lib/useOverflowAnchor';
import { router, useGoBack } from '@/lib/navigation';
import { formatShortDateRange } from '@/lib/tripDateRange';

import { CapsuleButton, CalmRoundButton, CapsuleDot, SerifText } from './CalmKit';

const FACES = 4;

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
  const insets = useSafeAreaInsets();
  const { t, locale } = useStrings();
  const goBack = useGoBack();
  const [menuOpen, setMenuOpen] = useState(false);
  const { ref: menuRef, anchor: menuAt, open: openMenuAt } = useOverflowAnchor();
  const { blockedIds } = useBlockedUsers();
  const { hidden, ready } = useBalanceHidden();
  const masked = hidden || !ready;
  const name = group.name?.trim() || groupLabel(group, members, profileId);
  const dates =
    group.type === 'trip' || group.type === 'event'
      ? formatShortDateRange(group.start_date, group.end_date, locale)
      : null;
  const first = spend?.[0];
  const spent = first
    ? masked
      ? BALANCE_MASK
      : formatParts({ minor: first.total, currency: first.currency }, { locale, trimZeros: true })
          .text
    : null;
  const line = [
    dates ?? plural(locale, members.length, t.memberCount),
    spent ? fill(t.calmScreens.spentLine, { amount: spent }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const faces = members.slice(0, FACES);

  return (
    <View
      style={{
        paddingTop: insets.top + theme.spacing.xs,
        paddingHorizontal: theme.spacing.lg,
        paddingBottom: theme.spacing.sm,
        gap: theme.spacing.sm,
      }}
    >
      <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
        <CalmRoundButton label={t.common.back} onPress={goBack}>
          <Ionicons
            name={directionalIcon('arrow-back')}
            size={iconSize.md}
            color={theme.color.text}
          />
        </CalmRoundButton>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.group.settings}
          onPress={() => router.push(`/group/${groupId}/settings`)}
          hitSlop={{ top: 4, bottom: 4 }}
          style={({ pressed }) => ({
            flex: 1,
            minWidth: 0,
            flexDirection: 'row',
            alignItems: 'center',
            alignSelf: 'flex-start',
            gap: theme.spacing.sm,
            height: 36,
            paddingStart: theme.spacing.xs,
            paddingEnd: theme.spacing.md,
            borderRadius: theme.radius.pill,
            backgroundColor: theme.color.surface,
            borderWidth: 1,
            borderColor: theme.color.border,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <GroupPhoto
            photoPath={group.photo_path}
            emoji={group.cover_emoji}
            color={group.cover_color}
            size={26}
            round
          />
          <Text numberOfLines={1} style={{ flexShrink: 1, fontWeight: '600', fontSize: 14 }}>
            {name}
          </Text>
        </Pressable>
        <SyncStatusIcon onBrand={false} groupId={groupId} />
        <CalmRoundButton
          label={t.activity}
          onPress={() => router.push({ pathname: '/activity', params: { group: groupId } })}
        >
          <Ionicons name="notifications-outline" size={iconSize.md} color={theme.color.text} />
          {pendingForMe > 0 ? (
            <View
              style={{
                position: 'absolute',
                top: 6,
                end: 7,
                width: 8,
                height: 8,
                borderRadius: theme.radius.pill,
                backgroundColor: theme.color.negative,
              }}
            />
          ) : null}
        </CalmRoundButton>
        <View ref={menuRef} collapsable={false}>
          <CalmRoundButton label={t.group.more} onPress={() => openMenuAt(() => setMenuOpen(true))}>
            <Ionicons name="ellipsis-vertical" size={iconSize.md} color={theme.color.text} />
          </CalmRoundButton>
        </View>
      </Row>
      <OverflowMenu
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        items={menuItems}
        anchor={menuAt}
      />
      <Row
        style={{ alignItems: 'flex-end', justifyContent: 'space-between', gap: theme.spacing.md }}
      >
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <SerifText accessibilityRole="header" size={28} numberOfLines={1} adjustsFontSizeToFit>
            {name}
          </SerifText>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {line}
          </Text>
        </View>
        <Row style={{ paddingStart: theme.spacing.sm }}>
          {faces.map((member, index) => (
            <View
              key={member.id}
              style={{
                marginStart: index === 0 ? 0 : -8,
                borderRadius: theme.radius.pill,
                borderWidth: 2,
                borderColor: theme.color.bg,
              }}
            >
              <PersonAvatar
                member={member}
                name={name}
                ghost={isGhost(member) || isBlockedMember(member, blockedIds)}
                size={28}
              />
            </View>
          ))}
        </Row>
      </Row>
    </View>
  );
}

/** Your balance in this group, on the dark card, with the one action that settles it. */
export function GroupCalmBalance({
  groupId,
  currency,
  balance,
  verdict,
  onSettle,
}: {
  groupId: string;
  currency: string;
  balance: bigint;
  /** "You are owed", "You owe" or "All settled", worded by the screen. */
  verdict: string;
  onSettle: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const { hidden, ready } = useBalanceHidden();
  const masked = hidden || !ready;
  const amount = masked
    ? BALANCE_MASK
    : formatParts(
        { minor: balance < 0n ? -balance : balance, currency },
        { locale, trimZeros: true },
      ).text;
  const text = balance === 0n ? verdict : `${verdict} ${amount}`;
  return (
    <View style={{ paddingHorizontal: theme.spacing.lg, gap: theme.spacing.sm }}>
      <StandardCard
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.md,
          backgroundColor: theme.color.selectedFill,
          borderColor: theme.color.selectedFill,
        }}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="micro" style={{ color: theme.color.textFaint }}>
            {t.calmScreens.yourBalance}
          </Text>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{ color: theme.color.onSelectedFill, fontWeight: '600', fontSize: 18 }}
          >
            {text}
          </Text>
        </View>
        {balance !== 0n ? (
          <CapsuleButton label={t.homeDash.settleUp} variant="light" onPress={onSettle} />
        ) : null}
      </StandardCard>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.addExpense}
        onPress={() => router.push(`/group/${groupId}/add-expense`)}
        style={({ pressed }) => ({
          height: 44,
          borderRadius: theme.radius.pill,
          backgroundColor: theme.color.surface,
          borderWidth: 1,
          borderColor: theme.color.border,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: theme.spacing.sm,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Ionicons name="add" size={iconSize.lg} color={theme.color.brand} />
        <Text tone="brand" style={{ fontWeight: '600', fontSize: 14 }}>
          {t.addExpense}
        </Text>
      </Pressable>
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
