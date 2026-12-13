/**
 * The Family home, calm assistant-style (behind the `calm_screens` tester flag). Family looks and
 * works exactly like Personal (owner rule): the same figure, week bars, month-end card, Coming up,
 * tiles, today's entries, voice bar and Ask button, drawn by the same `CalmSections` pieces, with
 * the family's own shared expenses, bills and income in place of the owner's ledger.
 *
 * It is a variant of `HouseholdScreen`'s overview, not a rewrite: that screen computes the data
 * and keeps its writes (mark a bill paid, recategorise, settle up); this only draws it. The old
 * overview stays as it is. Nothing here reads a server.
 */

import {} from 'react';
import { RefreshControl, ScrollView } from 'react-native';

import { Screen, useTabBarClearance, useTheme } from '@waves/ui';
import type { PersonalTxn } from '@waves/core';

import type { PeriodScope } from '@/components/personal/PersonalToday';
import { useHouseholdHeader } from '@/components/household/HouseholdTabHeader';
import { FamilyRemindersCalm } from './FamilyRemindersCalm';
import { MINUS } from '@/components/personal/TxnRow';
import type { MemberRow } from '@/data/types';
import { useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { usePullRefresh } from '@/lib/pullRefresh';

import { CalmGlow, SerifText } from './CalmKit';
import {
  ActivityCard,
  CalmSpaceHeader,
  CalmVoiceBar,
  CalmTiles,
  ComingUpStrip,
  MembersRow,
  type CalmTileData,
} from './CalmSections';

export function FamilyCalm({
  groupId,
  today,
  currency,
  scope,
  members,
  viewerId,
  nameOf,
  tiles,
  fmt,
  onBell,
  overlays,
}: {
  groupId: string;
  today: string;
  currency: string;
  /** The same bundle the old overview feeds `PersonalToday`: entries, budgets, bills, income, needs. */
  scope: PeriodScope;
  members: readonly MemberRow[];
  viewerId: string | null;
  nameOf: (member: MemberRow) => string;
  /** The family's own stats (spent, income, bills due, who owes whom), as tiles. */
  tiles: readonly CalmTileData[];
  fmt: (minor: bigint, currency?: string) => string;
  onBell: () => void;
  /** The recategorise sheet and anything else the overview carries, kept in the same place. */
  overlays?: React.ReactNode;
}) {
  const theme = useTheme();
  const clearance = useTabBarClearance();
  const { t } = useStrings();
  const k = t.calmScreens;
  const pull = usePullRefresh();
  const header = useHouseholdHeader(groupId, onBell);

  const month = today.slice(0, 7);
  // The mockup's grid: spent, then what is due, the biggest category and who owes whom. Income stays on Overview.
  const topCategory = (() => {
    const by = new Map<string, bigint>();
    for (const x of scope.txns) {
      if (
        x.kind !== 'expense' ||
        x.currency !== currency ||
        x.date.slice(0, 7) !== month ||
        !x.category
      )
        continue;
      by.set(x.category, (by.get(x.category) ?? 0n) + x.amount);
    }
    return [...by.entries()].sort((a, b) => (a[1] < b[1] ? 1 : -1))[0];
  })();
  const gridTiles: CalmTileData[] = [
    ...tiles.filter((x) => x.key !== 'income'),
    ...(topCategory
      ? [
          {
            key: 'top',
            tint: 'mint' as const,
            label: t.categories[topCategory[0] as keyof typeof t.categories] ?? topCategory[0],
            value: fmt(topCategory[1], currency),
            sub: k.familyTopCategory,
            onPress: () => scope.go.transactions(),
          },
        ]
      : []),
    // Keeps the grid a full 2x2 when a family has little data yet.
    {
      key: 'entries',
      tint: 'lilac' as const,
      label: k.familyEntries,
      value: String(
        scope.txns.filter((x) => x.date.slice(0, 7) === month && x.currency === currency).length,
      ),
      onPress: () => scope.go.transactions(),
    },
  ].slice(0, 4);
  const comingUp = scope.upcoming
    .filter((b) => b.currency === currency && b.inDays >= 0)
    .slice(0, 6)
    .map((b) => ({ key: b.key, date: b.date, title: b.title, amount: fmt(b.amount, b.currency) }));
  const todays = scope.txns
    .filter((x: PersonalTxn) => x.date === today && x.currency === currency)
    .slice(0, 4)
    .map((x: PersonalTxn) => {
      const category = x.category
        ? (t.categories[x.category as keyof typeof t.categories] ?? null)
        : null;
      return {
        id: x.id,
        category: x.category,
        title: x.note?.trim() || category || t.personal.expense,
        subtitle: category ?? '',
        amount: `${x.kind === 'income' ? '+' : MINUS}${fmt(x.amount, x.currency)}`,
        onPress: () => scope.go.entry(x.id),
      };
    });

  return (
    <Screen edges={[]}>
      <CalmGlow />
      <CalmSpaceHeader
        label={header.name}
        letter={header.name.trim().slice(0, 1).toLocaleUpperCase()}
        bell={header.bell}
      />
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} />}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingTop: theme.spacing.sm,
          paddingBottom: clearance,
          gap: theme.spacing.md,
        }}
      >
        <SerifText accessibilityRole="header" size={40} numberOfLines={1} adjustsFontSizeToFit>
          {k.familyTitle}
        </SerifText>
        <MembersRow
          members={members}
          viewerId={viewerId}
          nameOf={nameOf}
          onPress={() => router.push(`/group/${groupId}/members` as never)}
        />

        {scope.needs}

        <CalmTiles tiles={gridTiles} />

        <ComingUpStrip items={comingUp} onSeeAll={scope.go.calendar} onItem={scope.go.calendar} />

        <FamilyRemindersCalm groupId={groupId} />

        <ActivityCard rows={todays} onAll={scope.go.transactions} />

        <CalmVoiceBar group={groupId} />
      </ScrollView>
      {overlays}
    </Screen>
  );
}
