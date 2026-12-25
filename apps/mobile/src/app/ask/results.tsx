/**
 * Ask Waves' "See all": every expense a list question matched, as a real list.
 *
 * The question arrives as `?req=` (lib/ask/bigList `encodeListRequest`) and is
 * checked before use; anything else shows a friendly empty state. The rows come
 * from the same data the chat answered from (`useAssistantAnswerer`'s context
 * and core's `spendRows`), so the count here is the count in the chat.
 *
 * Built for 10,000 rows: the rows are shaped and sorted once per data change,
 * each filter is one pass, the search is deferred, and the list is a FlashList
 * with the group ledger's settings (day headings and rows recycled per kind,
 * stable keys, memoised rows). The total, the search and the filter chips stay
 * fixed above the list.
 */

import { memo, useCallback, useDeferredValue, useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { FlashList, type ListRenderItemInfo } from '@shopify/flash-list';
import { Pressable, TextInput, View } from 'react-native';

import { spendRows } from '@waves/core';
import { iconSize, Row, Screen, Text, useTheme } from '@waves/ui';

import { PersonalEmpty } from '@/components/personal/PersonalEmpty';
import { PersonalGuard } from '@/components/PersonalGuard';
import { ListItem, PlainHeader } from '@/components/standard';
import { plural, useStrings } from '@/i18n';
import {
  categoryOptions,
  decodeResultsRequest,
  filterResults,
  resultItems,
  resultTotals,
  sourceOptions,
  toResultRows,
  viewerShareKeys,
  type AskResultItem,
  type AskResultRow,
} from '@/lib/ask/bigList';
import { compactMoney, groupExpensesForViewer } from '@/lib/assistantAnswers';
import { useBottomClearance } from '@/lib/clearance';
import { useRowAnchors } from '@/lib/useOverflowAnchor';
import { OverflowMenu } from '@/components/OverflowMenu';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import { router } from '@/lib/navigation';
import { useAssistantAnswerer } from '@/lib/useAssistantAnswerer';

type Money = (minor: bigint, currency: string) => string;

function openRow(row: AskResultRow): void {
  if (row.groupId) router.push(`/group/${row.groupId}/expense/${row.id}`);
  else router.push({ pathname: '/personal/entry', params: { id: row.id } });
}

const ResultRowView = memo(function ResultRowView({
  row,
  first,
  money,
  personal,
  yourShare,
}: {
  row: AskResultRow;
  first: boolean;
  money: Money;
  personal: string;
  yourShare: string;
}) {
  const onPress = useCallback(() => openRow(row), [row]);
  const where = row.groupName ?? personal;
  return (
    <ListItem
      divider={!first}
      title={row.title}
      subtitle={`${where} · ${row.categoryName}`}
      amount={money(row.minor, row.currency)}
      // The row is my share; the expense it opens shows the whole bill.
      caption={row.share ? yourShare : undefined}
      chevron
      onPress={onPress}
    />
  );
});

const DayHeading = memo(function DayHeading({ label, total }: { label: string; total: string }) {
  const theme = useTheme();
  return (
    <Row
      accessibilityRole="header"
      style={{
        alignItems: 'center',
        gap: theme.spacing.sm,
        paddingTop: theme.spacing.lg,
        paddingBottom: theme.spacing.xs,
      }}
    >
      <Text variant="caption" style={{ flex: 1, fontWeight: '700' }} numberOfLines={1}>
        {label}
      </Text>
      <Text variant="caption" tone="muted" tabular>
        {total}
      </Text>
    </Row>
  );
});

function ResultsBody({ req }: { req: string | undefined }) {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const r = t.askResults;
  // The question, and the bucket a "Go" opened it at (a source, a category).
  const decoded = useMemo(() => decodeResultsRequest(req), [req]);
  const query = decoded?.query ?? null;
  const answerer = useAssistantAnswerer();

  // The category name as the chat words it: built-in, custom tag, snapshot, key.
  const base = useMemo((): readonly AskResultRow[] => {
    if (!query) return [];
    const ctx = answerer.context();
    const { txns, budgets, groups, catalog } = ctx.data;
    const custom = new Map(catalog.map((c) => [c.key, c.label] as const));
    const labelFor = (key: string | null, snapshot: string | null): string =>
      key
        ? (ctx.categoryNames[key] ?? custom.get(key) ?? snapshot ?? key)
        : (snapshot ?? t.askChat.uncategorised);
    const rows = spendRows(query, { txns, budgets }, groupExpensesForViewer(groups), { catalog });
    return toResultRows(rows, labelFor, viewerShareKeys(groups));
  }, [query, answerer, t.askChat.uncategorised]);

  const [source, setSource] = useState(decoded?.source ?? 'all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [menu, setMenu] = useState<'source' | 'category' | null>(null);
  const anchors = useRowAnchors<'source' | 'category'>();
  const [category, setCategory] = useState<string | null>(decoded?.category ?? null);
  const [search, setSearch] = useState('');
  const needle = useDeferredValue(search);

  const sources = useMemo(() => sourceOptions(base), [base]);
  const categories = useMemo(() => categoryOptions(base), [base]);
  const shown = useMemo(
    () => filterResults(base, { source, category, needle }),
    [base, source, category, needle],
  );
  const items = useMemo(() => resultItems(shown), [shown]);
  const totals = useMemo(() => resultTotals(shown), [shown]);

  const money = useCallback<Money>(
    (minor, currency) => compactMoney(minor, currency, locale),
    [locale],
  );
  const dayLabel = useMemo(() => {
    const thisYear = new Date().getFullYear();
    const short = dateTimeFormat(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    });
    const long = dateTimeFormat(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    return (day: string): string => {
      const d = new Date(`${day}T00:00:00Z`);
      if (Number.isNaN(d.getTime())) return day;
      return (d.getUTCFullYear() === thisYear ? short : long).format(d);
    };
  }, [locale]);

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<AskResultItem>) =>
      item.kind === 'day' ? (
        <DayHeading
          label={dayLabel(item.date)}
          total={item.amounts.map((a) => money(BigInt(a.minor), a.currency)).join(' + ')}
        />
      ) : (
        <ResultRowView
          row={item.row}
          first={item.first}
          money={money}
          personal={r.personal}
          yourShare={r.yourShare}
        />
      ),
    [dayLabel, money, r.personal, r.yourShare],
  );

  const filtered = source !== 'all' || category !== null || needle.trim() !== '';
  const clear = useCallback(() => {
    setSource('all');
    setCategory(null);
    setSearch('');
  }, []);

  if (!query) {
    return (
      <Screen edges={[]}>
        <PlainHeader title={r.title} />
        <PersonalEmpty
          icon="search-outline"
          title={r.badTitle}
          body={r.badBody}
          action={r.backToChat}
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  const [lead, ...others] = totals;
  const hasFilters = sources.length > 1 || categories.length > 1;
  // Search hides behind an icon on the filter row until asked for (or while it holds words).
  const searchShown = !hasFilters || searchOpen || search !== '';
  const chipRow = {
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.lg,
  } as const;

  // Filtered to one group: the way into that group stays one tap away.
  const groupId = source !== 'all' && source !== 'personal' ? source : null;
  const openGroup = groupId ? (
    <Pressable
      accessibilityRole="link"
      hitSlop={12}
      onPress={() => router.push({ pathname: '/group/[id]', params: { id: groupId } })}
      style={{ padding: theme.spacing.xs }}
    >
      <Text variant="caption" style={{ fontWeight: '700', color: theme.color.brand }}>
        {r.openGroup}
      </Text>
    </Pressable>
  ) : undefined;

  return (
    <Screen edges={[]}>
      <PlainHeader title={r.title} trailing={openGroup} />
      {/* Fixed above the list: what the filtered set adds up to, and the filters. */}
      <View style={{ gap: theme.spacing.sm, paddingBottom: theme.spacing.sm }}>
        <Row
          accessible
          accessibilityLiveRegion="polite"
          style={{
            paddingHorizontal: theme.spacing.lg,
            alignItems: 'baseline',
            gap: theme.spacing.sm,
          }}
        >
          <Text variant="title" tabular numberOfLines={1} style={{ flexShrink: 0 }}>
            {lead ? money(BigInt(lead.minor), lead.currency) : '—'}
          </Text>
          <Text variant="caption" tone="muted" tabular numberOfLines={1} style={{ flexShrink: 1 }}>
            {[
              plural(locale, shown.length, r.expenses),
              others.length
                ? others.map((a) => money(BigInt(a.minor), a.currency)).join(' + ')
                : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </Row>
        {searchShown ? (
          <Row
            style={{
              marginHorizontal: theme.spacing.lg,
              alignItems: 'center',
              gap: theme.spacing.sm,
              height: 44,
              paddingHorizontal: theme.spacing.md,
              borderRadius: theme.radius.pill,
              backgroundColor: theme.color.surfaceMuted,
            }}
          >
            <Ionicons name="search" size={iconSize.sm} color={theme.color.textMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              autoFocus={searchOpen}
              onBlur={() => setSearchOpen(false)}
              placeholder={r.search}
              placeholderTextColor={theme.color.textMuted}
              accessibilityLabel={r.search}
              returnKeyType="search"
              autoCorrect={false}
              selectionColor={theme.color.brand}
              style={{
                flex: 1,
                fontSize: 15,
                height: 40,
                color: theme.color.text,
                paddingVertical: 0,
              }}
            />
            {search ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.entry.clear}
                onPress={() => setSearch('')}
                hitSlop={8}
              >
                <Ionicons name="close-circle" size={iconSize.sm} color={theme.color.textFaint} />
              </Pressable>
            ) : null}
          </Row>
        ) : null}
        {hasFilters ? (
          <Row style={{ ...chipRow, alignItems: 'center' }}>
            {sources.length > 1 ? (
              <View ref={anchors.ref('source')} collapsable={false}>
                <FilterPill
                  label={
                    source === 'all'
                      ? r.sources
                      : (sources.find((o) => o.key === source)?.label ?? r.personal)
                  }
                  active={source !== 'all'}
                  onPress={() => anchors.open('source', () => setMenu('source'))}
                />
              </View>
            ) : null}
            {categories.length > 1 ? (
              <View ref={anchors.ref('category')} collapsable={false} style={{ flexShrink: 1 }}>
                <FilterPill
                  label={
                    category === null
                      ? r.allCategories
                      : (categories.find((o) => o.key === category)?.label ?? '')
                  }
                  active={category !== null}
                  onPress={() => anchors.open('category', () => setMenu('category'))}
                />
              </View>
            ) : null}
            <View style={{ flex: 1 }} />
            {searchShown ? null : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={r.search}
                hitSlop={8}
                onPress={() => setSearchOpen(true)}
                style={{ padding: theme.spacing.xs }}
              >
                <Ionicons name="search" size={iconSize.md} color={theme.color.text} />
              </Pressable>
            )}
          </Row>
        ) : null}
        <OverflowMenu
          visible={menu !== null}
          anchor={anchors.anchor}
          onClose={() => setMenu(null)}
          items={
            menu === 'source'
              ? [
                  { key: 'all', label: r.all },
                  ...sources.map((o) => ({ key: o.key, label: o.label ?? r.personal })),
                ].map((o) => ({
                  icon: o.key === source ? 'checkmark-circle' : 'ellipse-outline',
                  label: o.label,
                  onPress: () => setSource(o.key),
                }))
              : [
                  { key: null as string | null, label: r.allCategories },
                  ...categories.map((o) => ({ key: o.key as string | null, label: o.label ?? '' })),
                ].map((o) => ({
                  icon: o.key === category ? 'checkmark-circle' : 'ellipse-outline',
                  label: o.label,
                  onPress: () => setCategory(o.key),
                }))
          }
        />
      </View>
      <FlashList
        // Filters and search swap rows under a scrolled list; anchoring would chase a row.
        maintainVisibleContentPosition={{ disabled: true }}
        data={items}
        extraData={`${locale}|${theme.scheme}`}
        keyExtractor={(item) => item.key}
        getItemType={(item) => item.kind}
        // The group ledger's settings: render well past the viewport so a hard
        // fling never outruns recycling.
        drawDistance={1500}
        renderItem={renderItem}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance + theme.spacing.lg,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListEmptyComponent={
          filtered ? (
            <PersonalEmpty
              icon="search-outline"
              title={r.noMatchTitle}
              body={r.noMatchBody}
              action={r.clearFilters}
              onAction={clear}
            />
          ) : (
            <PersonalEmpty icon="receipt-outline" title={r.emptyTitle} body={r.emptyBody} />
          )
        }
      />
    </Screen>
  );
}

export default function AskResultsScreen() {
  const { req } = useLocalSearchParams<{ req?: string }>();
  // A new link starts fresh: its own source and category, not the last one's.
  return (
    <PersonalGuard>
      <ResultsBody key={req ?? ''} req={req} />
    </PersonalGuard>
  );
}

/** A filter that opens its list: the current choice and a chevron; tinted once it narrows the list. */
function FilterPill({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const color = active ? theme.color.brand : theme.color.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: false }}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xs,
        minHeight: 36,
        paddingHorizontal: theme.spacing.md,
        borderRadius: theme.radius.pill,
        borderWidth: 1,
        borderColor: active ? theme.color.brand : theme.color.border,
        backgroundColor: active ? theme.color.brandSoft : theme.color.surface,
      }}
    >
      <Text numberOfLines={1} style={{ flexShrink: 1, color, fontWeight: '600' }}>
        {label}
      </Text>
      <Ionicons name="chevron-down" size={iconSize.sm} color={color} />
    </Pressable>
  );
}
