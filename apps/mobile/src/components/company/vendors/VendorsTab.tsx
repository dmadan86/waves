import { useMemo, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { filterVendorRows, vendorDashboard, type VendorFilter, type VendorRow } from '@waves/core';
import { Button, directionalIcon, iconSize, Row, Text, useTheme } from '@waves/ui';

import { ReceiptArt } from '@/components/company/dashboard/art';
import { companyInk } from '@/components/company/ink';
import { RowMenu } from '@/components/company/listParts';
import { useVendorFormat } from '@/components/company/vendors/parts';
import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { SearchField } from '@/components/SearchToggle';
import { ListCard, ListItem, RowTile, StandardCard } from '@/components/standard';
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

/** The Vendors dashboard body: title + add, total outstanding, status strip, filter row, one card of vendors. */
export function VendorsTab({ groupId }: { groupId: string }) {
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
  const open = (id: string) => router.push(`/group/${groupId}/company-vendor?vendorId=${id}`);
  const filterLabel: Record<VendorFilter, string> = {
    all: s.allVendors,
    toPay: s.filterToPay,
    settled: s.settled,
    toReview: s.pendingReview,
    overdue: s.statusOverdue,
    receipts: s.receipts,
  };
  const labels = {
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
  };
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
  return (
    <View style={{ gap: theme.spacing.md }}>
      <Row style={{ alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.md }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="title" accessibilityRole="header" numberOfLines={1}>
            {s.title}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={2}>
            {s.pageSubtitle}
          </Text>
        </View>
        {canAdd ? (
          <Button
            size="sm"
            label={s.addVendor}
            onPress={() => router.push(`/group/${groupId}/company-vendor-add`)}
          />
        ) : null}
      </Row>
      <StandardCard>
        <Row style={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text variant="caption" tone="muted">
              {s.totalOutstanding}
            </Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{ fontSize: 28, lineHeight: 34, fontWeight: '800', color: ci.blue }}
            >
              {money(dash.totalToPay)}
            </Text>
            <Text variant="caption" tone="muted">
              {fill(toPay === 1 ? s.toPayOne : s.toPayMany, { n: toPay })}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: theme.spacing.sm }}>
            <ReceiptArt size={64} />
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={s.viewPayments}
              hitSlop={8}
              onPress={() => router.push(`/group/${groupId}/company-payments`)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
            >
              <Text variant="caption" style={{ color: ci.blue, fontWeight: '700' }}>
                {s.viewPayments}
              </Text>
              <Ionicons name={directionalIcon('arrow-forward')} size={14} color={ci.blue} />
            </Pressable>
          </View>
        </Row>
      </StandardCard>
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
        <StandardCard>
          <View style={{ gap: theme.spacing.sm }}>
            <Text tone="muted">{dash.rows.length === 0 ? s.emptyList : s.noMatch}</Text>
            {dash.rows.length === 0 && canAdd ? (
              <Button
                label={s.addVendor.replace(/^\+\s*/, '')}
                fullWidth
                onPress={() => router.push(`/group/${groupId}/company-vendor-add`)}
              />
            ) : null}
          </View>
        </StandardCard>
      ) : (
        <ListCard>
          {rows.map((row, index) => (
            <VendorRowView
              key={row.vendor.id}
              row={row}
              money={money}
              labels={labels}
              divider={index > 0}
              onPress={() => open(row.vendor.id)}
            />
          ))}
        </ListCard>
      )}
    </View>
  );
}

function VendorRowView({
  row,
  money,
  labels,
  divider,
  onPress,
}: {
  row: VendorRow;
  money: (v: bigint) => string;
  labels: Record<string, string>;
  divider: boolean;
  onPress: () => void;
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
      trailing={
        <RowMenu
          label={`${s.more}: ${vendor.name}`}
          items={[{ icon: 'open-outline', label: t.companyClients.open, onPress }]}
        />
      }
      onPress={onPress}
    />
  );
}
