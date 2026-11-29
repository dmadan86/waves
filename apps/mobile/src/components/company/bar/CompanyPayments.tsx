/** Payments: record wages / money given, wage runs and recent payments. Records only; Waves never moves money. */

import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { Text, iconSize, useTheme } from '@waves/ui';

import { ReceiptArt } from '@/components/company/dashboard/art';
import { SectionShell } from '@/components/company/bar/SectionShell';
import { RecentActivity, useMoney } from '@/components/company/dashboard/parts';
import {
  ListRow,
  RowTile,
  SectionHeader,
  SegmentedPills,
  StandardCard,
  SummaryCard,
} from '@/components/standard';
import { useCompanyDocs } from '@/data/companyDocuments';
import { useCompanyEntries } from '@/data/companyEntries';
import { useCompanyVendors } from '@/data/companyVendors';
import { todayIso } from '@/data/personal';
import { displayName } from '@/data/types';
import { fill, useStrings } from '@/i18n';
import { showDate } from '@/lib/expenseDay';
import { router } from '@/lib/navigation';
import { paymentQuickActions, paymentRowKind, paymentsHero, signedAmount } from '@/lib/paymentRows';

const QUICK = {
  payWages: { icon: 'cash-outline', label: 'payWages', path: 'company-wages' },
  addExpense: { icon: 'receipt-outline', label: 'addExpenseAction', path: 'company-entry' },
  recordBill: {
    icon: 'document-text-outline',
    label: 'recordBill',
    path: 'company-bill-form?type=bill',
  },
  giveMoney: {
    icon: 'arrow-up-circle-outline',
    label: 'gaveMoney',
    path: 'company-entry?kind=advance',
  },
} as const;

/** A round tinted quick action with its label under it. */
function Quick({
  icon,
  label,
  path,
  groupId,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  path: string;
  groupId: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => router.push(`/group/${groupId}/${path}`)}
      style={({ pressed }) => ({
        flex: 1,
        alignItems: 'center',
        gap: 6,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: 24,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.brandSoft,
        }}
      >
        <Ionicons name={icon} size={iconSize.lg} color={theme.color.brand} />
      </View>
      <Text variant="micro" align="center" numberOfLines={2} style={{ fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function CompanyPayments({ groupId }: { groupId: string }) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const view = useCompanyEntries(groupId);
  const { canUse: canDocs } = useCompanyDocs(groupId);
  const fmt = useMoney(view.currency);
  const [tab, setTab] = useState<'tx' | 'exp'>('tx');
  const [showAllPayments, setShowAllPayments] = useState(false);
  const me = view.me;
  const teamIds = new Set(view.members.filter((m) => m.id !== me?.id).map((m) => m.id));
  const mine = view.entries.filter((e) => !e.deleted && (view.isOwner || teamIds.has(e.memberId)));
  const payments = mine.filter(
    (e) =>
      e.kind === 'wage_payment' ||
      e.kind === 'wages' ||
      e.kind === 'advance' ||
      e.kind === 'reimbursement',
  );
  const expenses = mine.filter((e) => e.kind === 'expense');
  const vendors = useCompanyVendors(groupId);
  let toVendors = 0n;
  if (view.isOwner) for (const v of vendors.balances.values()) if (v > 0n) toVendors += v;
  // Same inputs as the Overview's "Payments due" tile, so the two never disagree.
  // Departed people included, like the Overview: what they are owed or owe is still open.
  const ids = view.members.filter((m) => view.isOwner || teamIds.has(m.id)).map((m) => m.id);
  const { paid: totalPaid, pending: totalPending } = paymentsHero(
    view.entries,
    ids,
    todayIso(),
    toVendors,
  );
  const sorted = [...payments].sort((a, b) => b.occurredOn.localeCompare(a.occurredOn));
  const rows = showAllPayments ? sorted : sorted.slice(0, 5);
  return (
    <SectionShell groupId={groupId} view={view} tab>
      <>
        <SummaryCard
          title={t.company.tabPayments}
          subtitle={t.company.paymentsSubtitle}
          headlineLabel={t.company.totalPending}
          headline={fmt(totalPending)}
          onHeadlinePress={() => router.push(`/group/${groupId}/company-pending`)}
          headlineActionLabel={t.company.viewPending}
          footnote={`${t.companyVendors.paidThisMonth} ${fmt(totalPaid)}`}
        />
        <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
          {paymentQuickActions({ canDocs }).map((a) => (
            <Quick key={a} {...QUICK[a]} label={t.company[QUICK[a].label]} groupId={groupId} />
          ))}
        </View>
        <SegmentedPills
          options={[
            { value: 'tx' as const, label: t.companyVendors.transactions },
            { value: 'exp' as const, label: t.company.expenses },
          ]}
          value={tab}
          onChange={setTab}
        />
        <SectionHeader
          title={t.company.recentTransactions}
          action={
            tab === 'tx' && !showAllPayments && sorted.length > 5
              ? { label: t.company.viewAll, onPress: () => setShowAllPayments(true) }
              : undefined
          }
        />
        {tab === 'exp' ? (
          <RecentActivity
            groupId={groupId}
            view={view}
            entries={expenses}
            limit={expenses.length}
          />
        ) : (
          <StandardCard style={{ paddingVertical: 0 }}>
            {rows.length === 0 ? (
              <View style={{ alignItems: 'center', gap: 2, paddingVertical: 12 }}>
                <ReceiptArt />
                <Text variant="body" style={{ fontWeight: '700' }}>
                  {t.company.paymentsNone}
                </Text>
                <Text variant="caption" tone="muted" align="center">
                  {t.company.paymentsNoneBody}
                </Text>
              </View>
            ) : (
              rows.map((e, i) => {
                const owner = view.members.find((m) => m.id === e.memberId);
                const name = owner
                  ? displayName(owner, null, null, t.misc.someone)
                  : t.misc.someone;
                const advance = e.kind === 'advance';
                const k = paymentRowKind(e);
                const title = fill(t.company[k.title], { name });
                const sub = `${showDate(e.occurredOn, locale)} · ${t.company[k.sub]}`;
                const incoming = k.incoming;
                const amount = signedAmount(incoming, fmt(e.amount));
                return (
                  <ListRow
                    key={e.id}
                    divider={i < rows.length - 1}
                    title={title}
                    subtitle={sub}
                    accessibilityLabel={`${title}, ${sub}, ${amount}`}
                    leading={
                      <RowTile tint={theme.color.brandSoft}>
                        <Ionicons
                          name={advance ? 'arrow-up-circle-outline' : 'cash-outline'}
                          size={iconSize.md}
                          color={theme.color.brand}
                        />
                      </RowTile>
                    }
                    trailing={
                      <View
                        style={{
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: theme.radius.sm,
                          backgroundColor: incoming
                            ? theme.color.positiveSoft
                            : theme.color.negativeSoft,
                        }}
                      >
                        <Text
                          tabular
                          style={{
                            fontWeight: '700',
                            color: incoming ? theme.color.positive : theme.color.negative,
                          }}
                        >
                          {amount}
                        </Text>
                      </View>
                    }
                    onPress={() =>
                      router.push(`/group/${groupId}/company-entry-view?entry=${e.id}`)
                    }
                  />
                );
              })
            )}
          </StandardCard>
        )}
      </>
    </SectionShell>
  );
}
