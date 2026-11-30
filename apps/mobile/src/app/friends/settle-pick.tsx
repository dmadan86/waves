/**
 * Settle up, from Friends: pick the person, then the existing per-person settle
 * screen takes over (it asks which group when you share several). People you owe
 * come first. Nothing is computed here beyond the Friends list's own rows.
 */
import { useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScrollView, View } from 'react-native';

import {
  ChipRow,
  directionalIcon,
  EmptyState,
  IconButton,
  iconSize,
  MoneyText,
  Screen,
  Text,
  useTheme,
} from '@waves/ui';
import type { CurrencyCode } from '@waves/core';

import { ListCard, ListItem, LIST_TILE } from '@/components/standard';
import { PersonAvatar } from '@/components/PersonAvatar';
import { useBlockedUsers } from '@/data/blocked';
import { usePeopleBalances } from '@/data/hooks';
import { PeopleSkeleton } from '@/components/Skeletons';
import { useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { router } from '@/lib/navigation';
import { filterByDirection, groupByPerson, type DirectionFilter } from '@/lib/personGroups';

export default function FriendsSettlePick() {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const { isBlocked } = useBlockedUsers();
  const balances = usePeopleBalances(useViewerId());
  const rows = balances.data;
  const [filter, setFilter] = useState<DirectionFilter>('all');

  const people = useMemo(() => {
    const all = groupByPerson(rows).filter((p) => !p.is_demo);
    // Anyone you owe sorts before anyone who owes you; biggest first within each.
    const owes = (p: (typeof all)[number]): number =>
      p.entries.some((e) => BigInt(e.net) < 0n) ? 0 : 1;
    return filterByDirection(all, filter).sort(
      (a, b) => owes(a) - owes(b) || (a.topAbs < b.topAbs ? 1 : a.topAbs > b.topAbs ? -1 : 0),
    );
  }, [rows, filter]);

  return (
    <Screen>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.sm,
          paddingHorizontal: theme.spacing.lg,
          paddingVertical: theme.spacing.sm,
        }}
      >
        <IconButton label={t.common.back} onPress={() => router.back()}>
          <Ionicons
            name={directionalIcon('chevron-back')}
            size={iconSize.lg}
            color={theme.color.text}
          />
        </IconButton>
        <Text variant="title" style={{ flex: 1 }} numberOfLines={2}>
          {t.person.settlePickTitle}
        </Text>
      </View>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: theme.spacing.xl,
          gap: theme.spacing.md,
        }}
        showsVerticalScrollIndicator={false}
      >
        <ChipRow
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: t.homeToday.all },
            { value: 'owed', label: t.tabs.owesYou },
            { value: 'owe', label: t.tabs.youOweThem },
          ]}
        />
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
