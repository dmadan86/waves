import { useCompanySuspended } from '@/data/companyEntries';
import { useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { docNumberLabel, format, isOverdueBill, money, type CurrencyCode } from '@waves/core';
import { iconSize, Row, Screen, Text, useTheme } from '@waves/ui';

import { OverflowMenu } from '@/components/OverflowMenu';
import { type MenuAnchor } from '@/components/SortMenu';
import {
  EmptyCard,
  LIST_TILE,
  ListCard,
  ListItem,
  PlainHeader,
  SegmentedPills,
} from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { useCompanyDocs } from '@/data/companyDocuments';
import { todayIso } from '@/data/personal';
import {
  filterDocs,
  searchDocs,
  statusLabel,
  summarise,
  type BillsFilter,
} from '@/data/companyBillsView';
import { fill, useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { showDate } from '@/lib/expenseDay';
import { measureAnchor } from '@/lib/measureAnchor';
import { router } from '@/lib/navigation';
import { BillsStatCard } from '@/components/company/BillsStatCard';
import { companyInk } from '@/components/company/ink';

export default function CompanyBillsScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const view = useCompanyDocs(id);
  const { t, locale } = useStrings();
  const c = t.companyDocs;
  const theme = useTheme();
  const ci = companyInk(theme);
  const clearance = useBottomClearance();
  const [filter, setFilter] = useState<BillsFilter>('all');
  const [menuAnchor, setMenuAnchor] = useState<MenuAnchor | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const plusRef = useRef<View>(null);
  const [collapseRef, collapse] = useCollapsingTitle();
  const create = (type: 'estimate' | 'bill') =>
    router.push(`/group/${id}/company-bill-form?type=${type}`);
  const fmt = (v: bigint) => format(money(v, view.currency as CurrencyCode), { locale });
  const live = view.docs.filter((d) => !d.deleted);
  const today = todayIso();
  const docs = searchDocs(filterDocs(live, filter, today), query, fmt);
  const sum = summarise(filterDocs(live, filter, today));
  const stats = [
    { label: c.total, ...sum.total, icon: 'document-text', color: ci.blue, bg: ci.blueSoft },
    { label: c.unpaid, ...sum.unpaid, icon: 'time', color: ci.amber, bg: ci.amberSoft },
    { label: c.paid, ...sum.paid, icon: 'checkmark', color: ci.green, bg: ci.greenSoft },
  ] as const;
  const pill = (status: string) =>
    (
      ({
        unpaid: [ci.amberSoft, ci.amber],
        sent: [ci.blueSoft, ci.blue],
        paid: [ci.greenSoft, ci.green],
        accepted: [ci.violetSoft, ci.violet],
      }) as Record<string, [string, string]>
    )[status] ?? [theme.color.surfaceMuted, theme.color.textMuted];
  const iconBtn = {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  } as const;
  const suspended = useCompanySuspended(id);
  if (!view.canUse) return null;
  return (
    <Screen edges={[]}>
      <PlainHeader
        title={c.title}
        collapse={collapse}
        trailing={
          <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={c.searchLabel}
              onPress={() => {
                setSearching((v) => !v);
                setQuery('');
              }}
              style={iconBtn}
            >
              <Ionicons
                name={searching ? 'close' : 'search'}
                size={iconSize.xl}
                color={theme.color.text}
              />
            </Pressable>
            {suspended ? null : (
              <Pressable
                ref={plusRef}
                accessibilityRole="button"
                accessibilityLabel={c.addLabel}
                onPress={() =>
                  measureAnchor(plusRef, (a) => {
                    setMenuAnchor(a);
                    setMenuOpen(true);
                  })
                }
                style={{ ...iconBtn, borderRadius: 20, backgroundColor: theme.color.brand }}
              >
                <Ionicons name="add" size={iconSize.xxl} color={theme.color.onBrand} />
              </Pressable>
            )}
          </Row>
        }
      />
      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        contentContainerStyle={{
          padding: theme.spacing.lg,
          paddingBottom: clearance,
          gap: theme.spacing.md,
        }}
      >
        <LargeTitle collapse={collapse} title={c.title} />
        {searching ? (
          <TextInput
            autoFocus
            value={query}
            onChangeText={setQuery}
            placeholder={c.searchPlaceholder}
            accessibilityLabel={c.searchPlaceholder}
            placeholderTextColor={theme.color.textMuted}
            style={{
              height: 44,
              paddingHorizontal: theme.spacing.md,
              borderRadius: theme.radius.md,
              backgroundColor: theme.color.surface,
              color: theme.color.text,
            }}
          />
        ) : null}
        {/* No horizontal scroller around it: the pills size themselves to the
            row's width, and an unbounded scroller collapsed them so each label
            broke mid-word ("Estim / ates"). */}
        <SegmentedPills
          options={[
            { value: 'all', label: c.all, icon: 'layers-outline' },
            { value: 'estimate', label: c.estimates, icon: 'document-text-outline' },
            { value: 'bill', label: c.bills, icon: 'receipt-outline' },
            { value: 'unpaid', label: c.unpaid, icon: 'time-outline' },
            { value: 'overdue', label: c.overdue, icon: 'alert-circle-outline' },
          ]}
          value={filter}
          onChange={setFilter}
          filled
        />
        <Row style={{ gap: theme.spacing.sm }}>
          {stats.map((s) => (
            <BillsStatCard
              key={s.label}
              label={s.label}
              amount={fmt(s.amount)}
              count={fill(c.billsCount, { n: String(s.count) })}
              icon={s.icon}
              color={s.color}
              bg={s.bg}
            />
          ))}
        </Row>
        {docs.length ? (
          <ListCard>
            {docs.map((d, i) => {
              const bill = d.docType === 'bill';
              const [pillBg, pillInk] = pill(d.status);
              const late = isOverdueBill(d, today);
              const label = late
                ? `${c.overdue} · ${statusLabel(d, c, c.amountLeft, fmt)}`
                : statusLabel(d, c, c.amountLeft, fmt);
              return (
                <ListItem
                  key={d.id}
                  divider={i > 0}
                  chevron
                  leading={
                    <View
                      style={{
                        width: LIST_TILE,
                        height: LIST_TILE,
                        borderRadius: theme.radius.md,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: bill ? ci.violetSoft : ci.blueSoft,
                      }}
                    >
                      <Ionicons
                        name={bill ? 'receipt-outline' : 'document-text-outline'}
                        size={iconSize.lg}
                        color={bill ? ci.violet : ci.blue}
                      />
                    </View>
                  }
                  title={`${docNumberLabel(d.docType, d.number)} · ${d.customerName}`}
                  titleLines={2}
                  subtitle={
                    <View style={{ gap: theme.spacing.xs, alignItems: 'flex-start' }}>
                      <Text variant="caption" tone="muted" numberOfLines={1}>
                        {`${showDate(d.docDate, locale)}${d.dueOn ? ` · ${fill(c.dueOn, { date: showDate(d.dueOn, locale) })}` : ''}${d.number === null ? ` · ${c.syncing}` : ''}`}
                      </Text>
                      <View
                        style={{
                          backgroundColor: late ? theme.color.negativeSoft : pillBg,
                          borderRadius: theme.radius.sm,
                          paddingHorizontal: theme.spacing.sm,
                          paddingVertical: 2,
                        }}
                      >
                        <Text
                          variant="micro"
                          style={{
                            color: late ? theme.color.negative : pillInk,
                            fontWeight: '600',
                          }}
                        >
                          {label}
                        </Text>
                      </View>
                    </View>
                  }
                  amount={fmt(d.totalMinor)}
                  accessibilityLabel={`${docNumberLabel(d.docType, d.number)}, ${d.customerName}, ${showDate(d.docDate, locale)}, ${label}, ${fmt(d.totalMinor)}`}
                  onPress={() => router.push(`/group/${id}/company-bill?docId=${d.id}`)}
                />
              );
            })}
          </ListCard>
        ) : view.ready && live.length ? (
          <Text tone="muted">{c.noMatch}</Text>
        ) : view.ready ? (
          <EmptyCard
            icon="receipt-outline"
            title={c.noDocsTitle}
            helper={c.noDocsBody}
            action={suspended ? undefined : { label: c.createBill, onPress: () => create('bill') }}
          />
        ) : null}
      </ScrollView>
      <OverflowMenu
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        anchor={menuAnchor}
        items={[
          { icon: 'receipt-outline', label: c.newBill, onPress: () => create('bill') },
          {
            icon: 'document-text-outline',
            label: c.newEstimate,
            onPress: () => create('estimate'),
          },
        ]}
      />
    </Screen>
  );
}
