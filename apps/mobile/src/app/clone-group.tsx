import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView } from 'react-native';

import {
  Avatar,
  iconSize,
  Screen,
  Text,
  tintForKey,
  useTabBarClearance,
  useTheme,
} from '@waves/ui';

import { LIST_TILE, ListCard, ListItem, PlainHeader } from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { isDemoGroupId } from '@/demo/ids';
import { useGroups, useHomeSummary } from '@/data/hooks';
import { groupLabel, GroupType } from '@/data/types';
import { useAuth } from '@/lib/auth';
import { useFavorites } from '@/lib/favorites';
import { fill, plural, useStrings } from '@/i18n';
import { router } from '@/lib/navigation';

/**
 * Pick a group to start a new one from (the clone flow's front door).
 *
 * Everything about the chosen group — its name, icon, kind, dates, budget and
 * who is in it — is carried into the New Group screen as a starting point, where
 * it can all be changed and people dropped before anything is written. So this
 * screen only has to answer one question, "which one", and it answers it the way
 * the dashboard lists groups: a coloured avatar, the name, and who is in it.
 *
 * Favourites float to the top, because the group you duplicate every month is
 * the one you starred, and it should be the first thing under your thumb.
 */
export default function CloneGroupScreen() {
  const [collapseRef, collapse] = useCollapsingTitle();
  const theme = useTheme();
  const clearance = useTabBarClearance();
  const { t, locale } = useStrings();
  const { profile } = useAuth();
  const groups = useGroups();
  const summary = useHomeSummary(profile?.id ?? null);
  const { isFavorite, toggle } = useFavorites();

  // Favourites first, then the app's existing group order underneath. Computed
  // each render rather than memoised: starring a group re-renders this screen
  // (the favourites store notifies it), and the sort should follow at once —
  // the group list is short, so the cost is nothing.
  // A company has its own creator and the demo group is not real, so neither is a starting point.
  const ordered = (groups.data ?? [])
    .filter((g) => g.type !== GroupType.Company && !isDemoGroupId(g.id))
    .sort((a, b) => Number(isFavorite(b.id)) - Number(isFavorite(a.id)));

  return (
    <Screen edges={['bottom']}>
      <PlainHeader title={t.clone.pickTitle} collapse={collapse} />

      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance,
          gap: theme.spacing.xs,
        }}
        showsVerticalScrollIndicator={false}
      >
        <LargeTitle collapse={collapse} title={t.clone.pickTitle} />
        <Text variant="caption" tone="muted" style={{ paddingVertical: theme.spacing.md }}>
          {t.clone.pickIntro}
        </Text>

        {ordered.length === 0 ? (
          <Text tone="muted" style={{ paddingVertical: theme.spacing.xl, textAlign: 'center' }}>
            {t.clone.nothingToClone}
          </Text>
        ) : (
          <ListCard>
            {ordered.map((group, index) => {
              const members = summary.membersFor(group.id);
              const title = groupLabel(group, members, profile?.id);
              const starred = isFavorite(group.id);
              return (
                <ListItem
                  key={group.id}
                  divider={index > 0}
                  accessibilityLabel={fill(t.clone.startFrom, { name: title })}
                  onPress={() => router.replace(`/new-group?from=${group.id}`)}
                  leading={
                    <Avatar
                      name={title}
                      emoji={group.cover_emoji ?? undefined}
                      size={LIST_TILE}
                      tint={tintForKey(group.id)}
                    />
                  }
                  title={title}
                  subtitle={plural(locale, summary.memberCountFor(group.id), t.memberCount)}
                  trailing={
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: starred }}
                      accessibilityLabel={
                        starred
                          ? fill(t.clone.unstar, { name: title })
                          : fill(t.clone.star, { name: title })
                      }
                      hitSlop={10}
                      onPress={() => toggle(group.id)}
                      style={({ pressed }) => ({
                        opacity: pressed ? 0.5 : 1,
                        padding: theme.spacing.xs,
                      })}
                    >
                      <Ionicons
                        name={starred ? 'star' : 'star-outline'}
                        size={iconSize.md}
                        color={starred ? theme.color.brand : theme.color.textFaint}
                      />
                    </Pressable>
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
