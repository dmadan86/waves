/** The property's tenants: the current one first, then past ones, with their rent and deposit. */
import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScrollView, View } from 'react-native';

import type { CurrencyCode } from '@waves/core';
import { iconSize, Sheet, Text, useTheme } from '@waves/ui';

import { ListCard, ListItem, RowTile, SectionHeader } from '@/components/standard';
import { useWealthMoney } from '@/components/wealth/parts';
import { fill, useStrings } from '@/i18n';
import { monthShortYear } from '@/lib/monthNav';
import type { TenantRow } from '@/lib/wealthPlan';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

export function TenantHistory({
  rows,
  currency,
  onAddPast,
}: {
  rows: readonly TenantRow[];
  currency: CurrencyCode;
  /** Undefined hides the add action (a read-only copy). */
  onAddPast?: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const w = t.wealth;
  const fmt = useWealthMoney();
  const [shown, setShown] = useState<TenantRow | null>(null);
  const span = (r: TenantRow): string =>
    `${r.start ? monthShortYear(r.start.slice(0, 7), locale) : '-'} – ${
      r.end ? monthShortYear(r.end.slice(0, 7), locale) : w.nowWord
    }`;
  const deposit = (r: TenantRow): string => {
    switch (r.deposit) {
      case 'held':
        return w.depositHeldNow;
      case 'none':
        return w.depositNone;
      case 'returned':
        return w.depositReturnedAll;
      case 'kept':
        return w.depositKeptAll;
      default:
        return fill(w.depositKeptPart, {
          amount: fmt(r.tenancy.depositKept ?? 0n, currency),
        });
    }
  };
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <SectionHeader
        title={w.tenantsTitle}
        action={onAddPast ? { label: w.addPastTenant, onPress: onAddPast } : undefined}
      />
      {rows.length > 0 ? (
        <ListCard>
          {rows.map((r, i) => (
            <ListItem
              key={r.tenancy.id}
              divider={i > 0}
              accessibilityLabel={`${r.tenancy.tenantName} ${span(r)}`}
              onPress={() => setShown(r)}
              leading={
                <RowTile tint={theme.color.surfaceMuted}>
                  <Ionicons
                    name="person-outline"
                    size={iconSize.md}
                    color={theme.color.textMuted}
                  />
                </RowTile>
              }
              title={r.tenancy.tenantName}
              subtitle={`${span(r)} · ${deposit(r)}`}
              amount={fmt(r.received, currency)}
              caption={r.end === null ? w.currentTenant : undefined}
              chevron
            />
          ))}
        </ListCard>
      ) : null}
      <Sheet
        style={{ maxHeight: '88%' }}
        visible={shown !== null}
        onClose={() => setShown(null)}
        title={shown ? `${w.paymentsOf} · ${shown.tenancy.tenantName}` : ''}
        closeLabel={t.common.close}
      >
        <ScrollView style={{ flexShrink: 1 }} showsVerticalScrollIndicator={false}>
          {shown && shown.payments.length === 0 ? (
            <Text variant="caption" tone="muted">
              {w.noPayments}
            </Text>
          ) : null}
          {shown && shown.payments.length > 0 ? (
            <ListCard>
              {shown.payments.map((p, i) => (
                <ListItem
                  key={p.id}
                  divider={i > 0}
                  title={dateTimeFormat(locale, {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  }).format(new Date(`${p.date}T12:00:00`))}
                  amount={fmt(p.amount, currency)}
                />
              ))}
            </ListCard>
          ) : null}
        </ScrollView>
      </Sheet>
    </View>
  );
}
