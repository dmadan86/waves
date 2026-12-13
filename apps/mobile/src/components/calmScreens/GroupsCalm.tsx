/**
 * The Groups list, calm (behind the `calm_screens` flag): the pill header, the serif "Groups"
 * title and the same groups in one white card, as in the mockups. No photo header, no balance
 * hero; the rows are the same `GroupSpaceRow`s with the same amounts. The screen hands in its
 * rows and search state, so nothing is read twice.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { RefreshControl, ScrollView, View } from 'react-native';

import { iconSize, Row, Screen, useTabBarClearance, useTheme } from '@waves/ui';

import { SearchField } from '@/components/SearchToggle';
import { StandardCard } from '@/components/standard';
import { useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { usePullRefresh } from '@/lib/pullRefresh';

import { CalmGlow, CalmLabel, CalmRoundButton, SerifText } from './CalmKit';
import { CalmSpaceHeader } from './CalmSections';

export type GroupsCalmRow<T> = { kind: 'header'; label: string } | { kind: 'group'; item: T };

export function GroupsCalm<T extends { id: string }>({
  rows,
  renderGroup,
  searchOpen,
  query,
  onQuery,
  onSearch,
  onCancelSearch,
  empty,
  footer,
  extra,
}: {
  rows: readonly GroupsCalmRow<T>[];
  renderGroup: (item: T, first: boolean) => React.ReactNode;
  searchOpen: boolean;
  query: string;
  onQuery: (value: string) => void;
  onSearch: () => void;
  onCancelSearch: () => void;
  empty: React.ReactNode;
  footer: React.ReactNode;
  /** The archive suggestion and anything else that rides above the list. */
  extra?: React.ReactNode;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const clearance = useTabBarClearance();
  const pull = usePullRefresh();

  // Consecutive groups share one card; a header starts the next one.
  const blocks: { label: string | null; items: T[] }[] = [];
  for (const row of rows) {
    if (row.kind === 'header') blocks.push({ label: row.label, items: [] });
    else {
      if (blocks.length === 0) blocks.push({ label: null, items: [] });
      blocks[blocks.length - 1]!.items.push(row.item);
    }
  }

  return (
    <Screen edges={[]}>
      <CalmGlow />
      <CalmSpaceHeader
        label={t.groupsTitle}
        letter={t.groupsTitle.trim().slice(0, 1).toLocaleUpperCase()}
        bell={{
          label: t.activity,
          dot: false,
          onPress: () => router.push('/activity'),
        }}
        trailing={
          <Row style={{ gap: theme.spacing.sm }}>
            <CalmRoundButton label={t.searchGroups} onPress={onSearch}>
              <Ionicons name="search" size={iconSize.md} color={theme.color.text} />
            </CalmRoundButton>
            <CalmRoundButton label={t.newGroup} onPress={() => router.push('/new-group')}>
              <Ionicons name="add" size={iconSize.md} color={theme.color.text} />
            </CalmRoundButton>
          </Row>
        }
      />
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} />}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingTop: theme.spacing.sm,
          paddingBottom: clearance,
          gap: theme.spacing.md,
        }}
      >
        <SerifText accessibilityRole="header" size={40} numberOfLines={1} adjustsFontSizeToFit>
          {t.groupsTitle}
        </SerifText>
        {searchOpen || query ? (
          <SearchField
            value={query}
            onChange={onQuery}
            onCancel={onCancelSearch}
            placeholder={t.searchGroups}
          />
        ) : null}
        {extra}
        {blocks.length === 0 ? empty : null}
        {blocks.map((block, index) => (
          <View key={`${block.label ?? 'all'}-${index}`} style={{ gap: theme.spacing.sm }}>
            {block.label ? <CalmLabel title={block.label} /> : null}
            <StandardCard style={{ padding: 0, overflow: 'hidden' }}>
              {block.items.map((item, i) => (
                <View key={item.id}>{renderGroup(item, i === 0)}</View>
              ))}
            </StandardCard>
          </View>
        ))}
        {footer}
      </ScrollView>
    </Screen>
  );
}
