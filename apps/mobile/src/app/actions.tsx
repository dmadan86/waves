/**
 * All actions: every Personal, Family, Groups and Company action on one page. The catalogue,
 * who sees what and the search rules live in lib/allActions.ts; this draws it.
 */

import { useMemo, useState } from 'react';
import { useLocalSearchParams, type Href } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Screen, Text, useTabBarClearance, useTheme } from '@waves/ui';

import {
  ACTION_GAP as GAP,
  ACTION_PAD as PAD,
  ActionGrid,
  ActionSearch,
  ActionTileButton,
  PlainHeader,
  SectionHeader,
  actionTileWidth,
} from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { useAllGroupMembers, useGroups } from '@/data/hooks';
import { groupLabel, isViewer } from '@/data/types';
import { useStrings } from '@/i18n';
import {
  buildActionSections,
  filterActionSections,
  visibleChips,
  type ActionChip,
  type ActionTarget,
  type ActionTile,
} from '@/lib/allActions';
import { useViewerId } from '@/lib/auth';
import { COMPANIES_ENABLED } from '@/lib/companiesEnabled';
import { router, switchTab } from '@/lib/navigation';
import { openPlanning } from '@/lib/openPlanning';

function open(target: ActionTarget): void {
  switch (target.kind) {
    case 'planning':
      return openPlanning(target.segment);
    case 'tab':
      return switchTab(target.href as Href);
    case 'scan':
      return router.push(`/capture?scan=${Date.now()}` as Href);
    case 'route':
      return router.push(target.href as Href);
  }
}

export default function AllActionsScreen() {
  const theme = useTheme();
  const clearance = useTabBarClearance();
  const [collapseRef, collapse] = useCollapsingTitle();
  const { width } = useWindowDimensions();
  const { t } = useStrings();
  const a = t.allActions;
  // Opened from Personal: the Personal bar stays, the page is just "All actions" and opens on the
  // Personal section. The other spaces are one chip away.
  const space = useLocalSearchParams<{ space?: string }>().space;
  const startChip: ActionChip = space === 'personal' || space === 'family' ? space : 'all';
  const viewerId = useViewerId();
  const groups = useGroups().data;
  const members = useAllGroupMembers();
  const sections = useMemo(() => {
    const live = (groups ?? []).filter((g) => !g.archived_at && !g.deleted_at);
    const mine = (id: string) =>
      members.some((m) => m.group_id === id && m.left_at === null && isViewer(m, viewerId));
    return buildActionSections({
      family: live.flatMap((g) =>
        (g.type === 'couple' || g.type === 'home') && mine(g.id)
          ? [
              {
                id: g.id,
                type: g.type,
                name: groupLabel(
                  g,
                  members.filter((m) => m.group_id === g.id),
                  viewerId,
                ),
              },
            ]
          : [],
      ),
      companies: live.flatMap((g) => {
        const me = members.find(
          (m) => m.group_id === g.id && m.left_at === null && isViewer(m, viewerId),
        );
        return g.type === 'company' && me
          ? [{ id: g.id, name: groupLabel(g, [], viewerId), role: me.role }]
          : [];
      }),
      companiesEnabled: COMPANIES_ENABLED,
    });
  }, [groups, members, viewerId]);

  const [query, setQuery] = useState('');
  const [chip, setChip] = useState<ActionChip>(startChip);
  const label = (key: ActionTile['key']) => a.tiles[key];
  const shown = filterActionSections(sections, chip, query, label);
  const tileWidth = actionTileWidth(width);
  const chipName: Record<ActionChip, string> = {
    all: a.chipAll,
    personal: a.chipPersonal,
    family: a.chipFamily,
    groups: a.chipGroups,
    company: a.chipCompany,
  };
  const sectionTitle = {
    quick: a.quick,
    personal: a.personal,
    family: a.family,
    groups: a.groups,
    company: a.company,
  };
  const sectionSub = { quick: a.quickSub, personal: a.personalSub, groups: a.groupsSub };

  return (
    <Screen edges={[]}>
      <PlainHeader title={a.open} collapse={collapse} />
      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: PAD,
          paddingBottom: clearance + 24,
          gap: theme.spacing.md,
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <LargeTitle collapse={collapse} title={a.open} />
        <ActionSearch value={query} onChange={setQuery} placeholder={a.search} />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 6 }}
        >
          {visibleChips(sections).map((c) => {
            const on = c === chip;
            return (
              <Pressable
                key={c}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => setChip(c)}
                style={[
                  styles.chip,
                  on
                    ? { backgroundColor: theme.color.brand, borderColor: theme.color.brand }
                    : { backgroundColor: theme.color.surface, borderColor: theme.color.border },
                ]}
              >
                <Text
                  variant="caption"
                  style={{ fontWeight: '600', color: on ? theme.color.onBrand : theme.color.text }}
                >
                  {chipName[c]}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {shown.length === 0 ? (
          <Text tone="muted" style={{ textAlign: 'center', paddingVertical: theme.spacing.lg }}>
            {a.noMatch}
          </Text>
        ) : null}
        {shown.map((s) => {
          const sub = s.sub ?? sectionSub[s.space as keyof typeof sectionSub];
          const header = (
            <SectionHeader
              title={s.space === 'family' && s.sub ? s.sub : sectionTitle[s.space]}
              trailing={
                sub && s.space !== 'family' ? (
                  <Text variant="caption" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {sub}
                  </Text>
                ) : undefined
              }
            />
          );
          return (
            <View key={s.id} style={{ gap: GAP }}>
              {header}
              <ActionGrid>
                {s.tiles.map((tile) => (
                  <ActionTileButton
                    key={tile.key}
                    width={tileWidth}
                    label={label(tile.key)}
                    icon={tile.icon}
                    color={tile.color}
                    onPress={() => open(tile.target)}
                  />
                ))}
              </ActionGrid>
            </View>
          );
        })}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chip: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
