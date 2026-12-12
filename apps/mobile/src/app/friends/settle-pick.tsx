/**
 * Settle up, from Friends: pick the person, then the existing per-person settle
 * screen takes over (it asks which group when you share several). People you owe
 * come first. Nothing is computed here beyond the Friends list's own rows.
 */
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { ChipRow, EmptyState, MoneyText, Screen, useTheme } from '@waves/ui';
import type { CurrencyCode } from '@waves/core';

import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { PlainHeader } from '@/components/standard/PlainHeader';
import { ListCard, ListItem, LIST_TILE } from '@/components/standard';
import { PersonAvatar } from '@/components/PersonAvatar';
import { useBlockedUsers } from '@/data/blocked';
import { usePeopleBalances } from '@/data/hooks';
import { PeopleSkeleton } from '@/components/Skeletons';
import { useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { router } from '@/lib/navigation';
import {
  availableDirections,
  filterByDirection,
  groupByPerson,
  type DirectionFilter,
} from '@/lib/personGroups';

export default function FriendsSettlePick() {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const { isBlocked } = useBlockedUsers();
  const balances = usePeopleBalances(useViewerId());
  const rows = balances.data;
  const [filter, setFilter] = useState<DirectionFilter>('all');
  const [collapseRef, collapse] = useCollapsingTitle();

  const everyone = useMemo(() => groupByPerson(rows).filter((p) => !p.is_demo), [rows]);
  const dir = availableDirections(everyone);
  // Only offer a direction that has someone; with one direction there is nothing to filter.
  const chips = dir.owed && dir.owe;
  const people = useMemo(() => {
    const all = everyone;
    // Anyone you owe sorts before anyone who owes you; biggest first within each.
    const owes = (p: (typeof all)[number]): number =>
      p.entries.some((e) => BigInt(e.net) < 0n) ? 0 : 1;
    return filterByDirection(all, chips ? filter : 'all').sort(
      (a, b) => owes(a) - owes(b) || (a.topAbs < b.topAbs ? 1 : a.topAbs > b.topAbs ? -1 : 0),
    );
  }, [everyone, filter, chips]);

  // One person to settle with: go straight to them.
  const sole = !balances.isLoading && everyone.length === 1 ? everyone[0] : null;
  useEffect(() => {
    if (!sole) return;
    const name = isBlocked(sole.profile_id) ? t.misc.someone : sole.display_name;
    router.replace(
      `/friends/person/${encodeURIComponent(sole.person_key)}/settle?name=${encodeURIComponent(name)}` as never,
    );
  }, [sole, isBlocked, t.misc.someone]);

  return (
    <Screen edges={[]}>
      <PlainHeader title={t.person.settlePickTitle} collapse={collapse} />
      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: theme.spacing.xl,
          gap: theme.spacing.md,
        }}
        showsVerticalScrollIndicator={false}
      >
        <LargeTitle collapse={collapse} title={t.person.settlePickTitle} />
        {chips ? (
          <ChipRow
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: t.homeToday.all },
              { value: 'owed', label: t.tabs.owesYou },
              { value: 'owe', label: t.tabs.youOweThem },
            ]}
          />
        ) : null}
        {balances.isLoading ? (
          <PeopleSkeleton />
        ) : people.length === 0 ? (
          <EmptyState title={t.allSettled} />
        ) : (
          <ListCard>
            {people.map((p, i) => {
              const name = isBlocked(p.profile_id) ? t.misc.someone : p.display_name;
              return (
                <ListItem
                  key={p.person_key}
                  divider={i > 0}
                  chevron
                  title={name}
                  leading={<PersonAvatar name={name} size={LIST_TILE} ghost={p.is_ghost} />}
                  amount={
                    <View style={{ alignItems: 'flex-end' }}>
                      {p.entries.slice(0, 2).map((e) => (
                        <MoneyText
                          key={e.currency}
                          amount={BigInt(e.net)}
                          currency={e.currency as CurrencyCode}
                          locale={locale}
                          mode="balance"
                          numberOfLines={1}
                        />
                      ))}
                    </View>
                  }
                  onPress={() =>
                    router.push(
                      `/friends/person/${encodeURIComponent(p.person_key)}/settle?name=${encodeURIComponent(name)}` as never,
                    )
                  }
                />
              );
            })}
          </ListCard>
        )}
      </ScrollView>
    </Screen>
  );
}
