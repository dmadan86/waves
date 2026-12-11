/**
 * Settle up from the dashboard and Friends. Settling happens inside a group —
 * that is where the debts are — so it first asks which one: the groups where
 * you owe or are owed, each opening that group's settle screen. A person square
 * everywhere is told so rather than shown an empty list.
 *
 * The body of the `/settle-up` screen, under its header.
 */

import { coverTone } from '@/lib/groupCoverColor';
import { useMemo, useState, type ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlatList, Pressable, View } from 'react-native';

import { iconSize, Text, useTheme } from '@waves/ui';

import { GROUP_TYPE_ICON } from '@/components/DestinationPicker';
import { LIST_TILE, ListItem } from '@/components/standard/ListItem';
import { GroupPhoto } from '@/components/GroupPhoto';
import { SplitMoney } from '@/components/SplitMoney';
import { relativeTime } from '@/data/activity';
import { GroupType } from '@/data/types';
import { plural, useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useBottomClearance } from '@/lib/clearance';
import { useReferralsLive } from '@/lib/useReferralsLive';
import { router } from '@/lib/navigation';
import { settleHref } from '@/lib/groupTab';

export interface SettleCandidate {
  id: string;
  title: string;
  coverEmoji: string | null;
  coverColor?: string | null;
  photoPath: string | null;
  balance: bigint;
  currency: string;
  memberCount: number;
  /** Latest ledger activity in ms; 0 when unknown. */
  lastActivityAt: number;
  type: GroupType;
  /** The signed-in person administers the group ("Your groups"). */
  isAdmin: boolean;
}

/** The disc a group's picture sits in. */
const DISC = LIST_TILE;

const absBig = (n: bigint): bigint => (n < 0n ? -n : n);

export function SettleGroupList({
  groups,
  narrowed = false,
  header,
}: {
  /** Scrolls away with the list: the screen's header, summary and tabs. */
  header?: ReactNode;
  groups: readonly SettleCandidate[];
  /** A search or chip hid every group — say so instead of "square everywhere". */
  narrowed?: boolean;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const clearance = useBottomClearance();
  const d = t.homeDash;
  const referralsLive = useReferralsLive();
  const { isGuest } = useAuth();

  // Biggest balance first — the order people want — with ties keeping the
  // given order (stable sort).
  const visible = useMemo(
    () =>
      [...groups].sort((a, b) => {
        const x = absBig(a.balance);
        const y = absBig(b.balance);
        return x === y ? 0 : y > x ? 1 : -1;
      }),
    [groups],
  );

  const [now] = useState(() => Date.now());
  // "3 mo. ago": one short line under the group name.
  const short = useMemo(
    () =>
      typeof Intl.RelativeTimeFormat === 'function'
        ? new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' })
        : undefined,
    [locale],
  );

  const tintFor = (type: GroupType) => {
    switch (type) {
      case GroupType.Trip:
        return theme.tint.lilac;
      case GroupType.Home:
      case GroupType.Couple:
        return theme.tint.sky;
      case GroupType.Friends:
        return theme.tint.mint;
      case GroupType.Event:
        return theme.tint.pink;
      default:
        return theme.tint.peach;
    }
  };

  const renderRow = ({ item, index }: { item: SettleCandidate; index: number }) => {
    const owed = item.balance > 0n;
    const members = plural(locale, item.memberCount, t.memberCount);
    const meta =
      item.lastActivityAt > 0
        ? d.settleMeta
            .replace('{members}', members)
            .replace(
              '{when}',
              relativeTime(locale, new Date(item.lastActivityAt).toISOString(), now, short),
            )
        : members;
    const status = owed ? t.youAreOwed : t.youOwe;
    const tint = tintFor(item.type);
    return (
      <View style={{ marginHorizontal: theme.spacing.lg }}>
        <ListItem
          position={
            visible.length === 1
              ? 'only'
              : index === 0
                ? 'first'
                : index === visible.length - 1
                  ? 'last'
                  : 'middle'
          }
          divider={false}
          accessibilityLabel={`${item.title}, ${meta}, ${status}`}
          onPress={() => router.push(settleHref(item.id))}
          leading={
            <View
              style={{
                width: DISC,
                height: DISC,
                borderRadius: DISC / 2,
                overflow: 'hidden',
                backgroundColor: coverTone(item.coverColor, theme)?.bg ?? tint.bg,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {item.photoPath || item.coverEmoji ? (
                <GroupPhoto
                  photoPath={item.photoPath}
                  emoji={item.coverEmoji}
                  color={item.coverColor}
                  bare
                  size={DISC}
                  background="transparent"
                />
              ) : (
                <Ionicons
                  name={GROUP_TYPE_ICON[item.type] ?? 'people-outline'}
                  size={iconSize.lg}
                  color={tint.ink}
                />
              )}
            </View>
          }
          title={item.title}
          subtitle={meta}
          amount={
            <SplitMoney
              amount={item.balance}
              currency={item.currency}
              locale={locale}
              color={owed ? theme.color.positive : theme.color.negative}
              fontSize={16}
            />
          }
          caption={status}
          captionColor={owed ? undefined : theme.color.negative}
        />
      </View>
    );
  };

  const empty = narrowed ? (
    <Text variant="body" tone="muted" align="center" style={{ paddingVertical: theme.spacing.xl }}>
      {t.noGroupsMatch}
    </Text>
  ) : (
    <View style={{ alignItems: 'center', paddingVertical: theme.spacing.lg, gap: 2 }}>
      <View
        style={{
          width: 88,
          height: 88,
          borderRadius: 44,
          backgroundColor: theme.color.brandSoft,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: theme.spacing.sm,
        }}
      >
        <Ionicons name="receipt-outline" size={44} color={theme.color.brand} />
        <View
          style={{
            position: 'absolute',
            right: 4,
            bottom: 4,
            width: 28,
            height: 28,
            borderRadius: 14,
            backgroundColor: theme.color.positive,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="checkmark" size={iconSize.md} color={theme.color.onBrand} />
        </View>
      </View>
      <Text variant="title" align="center">
        {d.settleAllDone}
      </Text>
      <Text variant="body" tone="muted" align="center">
        {d.settleAllDoneBody}
      </Text>
    </View>
  );

  // Where to go when there is nothing to settle (or in addition to what is).
  // Invite is the referral screen, which exists only where plans are live.
  const actions = [
    { icon: 'person-add-outline' as const, label: d.settleCreate, go: () => '/new-group' },
    { icon: 'scan-outline' as const, label: d.settleScan, go: () => `/capture?scan=${Date.now()}` },
    ...(referralsLive && !isGuest
      ? [
          {
            icon: 'paper-plane-outline' as const,
            label: d.settleInvite,
            go: () => '/settings/invite',
          },
        ]
      : []),
  ];
  const footer = (
    <View
      style={{
        flexDirection: 'row',
        marginTop: theme.spacing.sm,
        marginHorizontal: theme.spacing.lg,
        borderRadius: theme.radius.lg,
        backgroundColor: theme.color.surface,
        ...theme.shadow.soft,
      }}
    >
      {actions.map((a) => (
        <Pressable
          key={a.label}
          accessibilityRole="button"
          accessibilityLabel={a.label}
          onPress={() => router.push(a.go() as never)}
          style={({ pressed }) => ({
            flex: 1,
            alignItems: 'center',
            gap: theme.spacing.xs,
            paddingVertical: theme.spacing.md,
            paddingHorizontal: theme.spacing.xs,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Ionicons name={a.icon} size={iconSize.lg} color={theme.color.brand} />
          <Text variant="caption" align="center" style={{ fontWeight: '600' }} numberOfLines={2}>
            {a.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  return (
    <FlatList
      data={visible}
      keyExtractor={(item) => item.id}
      renderItem={renderRow}
      ListHeaderComponent={header as never}
      ListEmptyComponent={empty}
      ListFooterComponent={footer}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      style={{ flex: 1 }}
      contentContainerStyle={{
        paddingBottom: clearance,
      }}
    />
  );
}
