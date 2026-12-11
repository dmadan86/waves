import { memo, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { filterVendorRows, vendorDashboard, type VendorFilter, type VendorRow } from '@waves/core';
import { iconSize, Row, Text, useTheme } from '@waves/ui';

import { companyInk } from '@/components/company/ink';
import { RowMenu } from '@/components/company/listParts';
import { useVendorFormat } from '@/components/company/vendors/parts';
import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { SearchField } from '@/components/SearchToggle';
import { EmptyCard, ListCard, ListItem, RowTile, SummaryCard } from '@/components/standard';
import { type MenuAnchor } from '@/components/SortMenu';
import { useCompanySuspended } from '@/data/companyEntries';
import { useCompanyVendors } from '@/data/companyVendors';
import { todayIso } from '@/data/personal';
import { fill, useStrings } from '@/i18n';
import { measureAnchor } from '@/lib/measureAnchor';
import { router } from '@/lib/navigation';
import {
  filterByCategory,
  vendorCategoryIcon,
  vendorCategoryList,
  vendorKindCounts,
  vendorsToPayCount,
  vendorStanding,
} from '@/lib/vendorList';
import { categoryLabel } from '@/lib/vendorCategories';

const FILTERS: readonly VendorFilter[] = ['all', 'toPay', 'settled', 'toReview', 'overdue'];

/** The Vendors dashboard body: total outstanding, status strip, filter row, one card of vendors. */
/**
 * `frame`: the bar's Vendors tab hands the outstanding card to the dashboard shell (it rides on
 * the photo) and the rest under it. Without it the card heads the column.
 */
export function VendorsTab({
  groupId,
  frame,
}: {
  groupId: string;
  frame?: (card: ReactNode, rest: ReactNode) => ReactNode;
}) {
  const theme = useTheme();
  const ci = companyInk(theme);
  const { t } = useStrings();
  const s = t.companyVendors;
  const c = t.companyClients; // the shared Active / Inactive words
  const raw = useCompanyVendors(groupId);
  const suspended = useCompanySuspended(groupId);
  const canAdd = raw.canManage && !suspended;
  const money = useVendorFormat(raw.currency).money;
  const [filter, setFilter] = useState<VendorFilter>('all');
  const [category, setCategory] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [menu, setMenu] = useState<'status' | 'category' | null>(null);
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const statusRef = useRef<View>(null);
  const dash = useMemo(
    () => vendorDashboard(raw.vendors, raw.lines, todayIso(), 'all'),
    [raw.vendors, raw.lines],
  );
  const kinds = vendorKindCounts(dash.rows);
  const toPay = vendorsToPayCount(dash.rows);
  const rows = filterByCategory(filterVendorRows(dash.rows, filter, query), category);
  const open = useCallback(
    (id: string) => router.push(`/group/${groupId}/company-vendor?vendorId=${id}`),
    [groupId],
  );
  const filterLabel: Record<VendorFilter, string> = {
    all: s.allVendors,
    toPay: s.filterToPay,
    settled: s.settled,
    toReview: s.pendingReview,
    overdue: s.statusOverdue,
    receipts: s.receipts,
  };
  const labels = useMemo(
    () => ({
      materials: s.catMaterials,
      cement: s.catCement,
      electrical: s.catElectrical,
      plumbing: s.catPlumbing,
      painting: s.catPainting,
      hardware: s.catHardware,
      labour: s.catLabour,
      supplier: s.catSupplier,
      contractor: s.catContractor,
      landlord: s.catLandlord,
      utilities: s.catUtilities,
      transport: s.catTransport,
    }),
    [s],
  );
  const check = (on: boolean): keyof typeof Ionicons.glyphMap =>
    on ? 'checkmark' : 'ellipse-outline';
  const statusItems: OverflowMenuItem[] = FILTERS.map((f) => ({
    icon: check(f === filter),
    label: filterLabel[f],
    onPress: () => setFilter(f),
  }));
  const categoryItems: OverflowMenuItem[] = [null, ...vendorCategoryList(dash.rows)].map(
    (name) => ({
      icon: check(name === category),
      label: name ? categoryLabel(name, labels) : s.allCategories,
      onPress: () => setCategory(name),
    }),
  );
  const strip = [
    [ci.green, kinds.active, c.statActive],
    [ci.amber, kinds.pending, s.pending],
    [ci.muted, kinds.inactive, c.statInactive],
  ] as const;
  const iconBtn = {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  } as const;
  const card = (
    <SummaryCard
      title={s.totalOutstanding}
      headline={money(dash.totalToPay)}
      subtitle={fill(toPay === 1 ? s.toPayOne : s.toPayMany, { n: toPay })}
      onHeadlinePress={() => router.push(`/group/${groupId}/company-payments`)}
      headlineActionLabel={s.viewPayments}
    />
  );
  const rest = (
    <>
      <Row style={{ alignItems: 'center', justifyContent: 'space-around' }}>
        {strip.map(([dot, n, label], i) => (
          <Row
            key={label}
            style={{
              alignItems: 'center',
              gap: 6,
              paddingHorizontal: theme.spacing.sm,
              borderStartWidth: i ? 1 : 0,
              borderStartColor: theme.color.border,
            }}
          >
            <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: dot }} />
            <Text variant="caption">
              <Text variant="caption" style={{ fontWeight: '700' }}>
                {n}
              </Text>{' '}
              {label}
            </Text>
          </Row>
        ))}
      </Row>
      {searching || query ? (
        <SearchField
          value={query}
          placeholder={s.search}
          onChange={setQuery}
          onCancel={() => {
            setQuery('');
            setSearching(false);
          }}
        />
      ) : (
        <Row style={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <View ref={statusRef} collapsable={false} style={{ flexShrink: 1 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${c.filterTitle}: ${filterLabel[filter]}`}
              hitSlop={8}
              onPress={() =>
                measureAnchor(statusRef, (a) => {
                  setAnchor(a);
                  setMenu('status');
                })
              }
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
            >
              <Text variant="heading" numberOfLines={1} style={{ flexShrink: 1, fontSize: 17 }}>
                {`${filterLabel[filter]} (${rows.length})`}
              </Text>
              <Ionicons name="chevron-down" size={iconSize.sm} color={theme.color.text} />
            </Pressable>
          </View>
          <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={s.search}
              hitSlop={8}
              onPress={() => setSearching(true)}
              style={iconBtn}
            >
              <Ionicons name="search" size={iconSize.md} color={theme.color.brand} />
            </Pressable>
            <RowMenu
              icon="options-outline"
              label={`${s.categoryFilter}: ${category ?? s.allCategories}`}
              items={categoryItems}
            />
          </Row>
        </Row>
      )}
      <OverflowMenu
        visible={menu === 'status'}
        onClose={() => setMenu(null)}
        items={statusItems}
        anchor={anchor}
      />
      {rows.length === 0 ? (
        dash.rows.length === 0 ? (
          <EmptyCard
            icon="people-outline"
            title={s.emptyList}
            action={
              canAdd
                ? {
                    label: s.addVendor.replace(/^\+\s*/, ''),
                    onPress: () => router.push(`/group/${groupId}/company-vendor-add`),
                  }
                : undefined
            }
          />
        ) : (
          <EmptyCard
            icon="search-outline"
            title={s.noMatch}
            action={{
              label: c.fClear,
              onPress: () => {
                setFilter('all');
                setCategory(null);
                setQuery('');
              },
            }}
          />
        )
      ) : (
        <ListCard>
          {rows.map((row, index) => (
            <VendorRowView
              key={row.vendor.id}
              row={row}
              money={money}
              labels={labels}
              divider={index > 0}
              onOpen={open}
            />
          ))}
        </ListCard>
      )}
    </>
  );
  if (frame) return frame(card, <View style={{ gap: theme.spacing.md }}>{rest}</View>);
  return (
    <View style={{ gap: theme.spacing.md }}>
      {card}
      {rest}
    </View>
  );
}

const VendorRowView = memo(function VendorRowView({
  row,
  money,
  labels,
  divider,
  onOpen,
}: {
  row: VendorRow;
  money: (v: bigint) => string;
  labels: Record<string, string>;
  divider: boolean;
  onOpen: (id: string) => void;
}) {
  const theme = useTheme();
  const ci = companyInk(theme);
  const { t } = useStrings();
  const s = t.companyVendors;
  const { vendor, balance } = row;
  const standing = vendorStanding(balance);
  const category = vendor.categories.map((c) => categoryLabel(c, labels)).join(', ');
  return (
    <ListItem
      divider={divider}
      title={vendor.name}
      leading={
        <RowTile tint={ci.blueSoft}>
          <Ionicons
            name={vendorCategoryIcon(vendor.categories[0], labels)}
            size={20}
            color={ci.blue}
          />
        </RowTile>
      }
      subtitle={
        category ? (
          <Row style={{ alignItems: 'center', gap: 4 }}>
            <Ionicons name="pricetag-outline" size={12} color={theme.color.textMuted} />
            <Text variant="caption" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
              {category}
            </Text>
          </Row>
        ) : undefined
      }
      amount={
        standing === 'settled' ? (
          <Row
            style={{
              alignItems: 'center',
              gap: 4,
              backgroundColor: ci.greenSoft,
              borderRadius: theme.radius.pill,
              paddingHorizontal: theme.spacing.sm,
              paddingVertical: 2,
            }}
          >
            <Ionicons name="checkmark-circle-outline" size={14} color={ci.green} />
            <Text variant="caption" style={{ color: ci.green, fontWeight: '700' }}>
              {s.settled}
            </Text>
          </Row>
        ) : (
          money(balance < 0n ? -balance : balance)
        )
      }
      caption={
        standing === 'toPay' ? s.filterToPay : standing === 'advance' ? s.advance : undefined
      }
      onPress={() => onOpen(vendor.id)}
    />
  );
});
