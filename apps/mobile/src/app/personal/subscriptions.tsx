/**
 * Subscriptions: the repeat payments `detectRecurring` finds in the ledger, with what each one
 * costs, when it is next due and the monthly total. "Not a subscription" hides one for good
 * (on this phone). Family and Couple spaces open the same screen.
 */

import { useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScrollView, View } from 'react-native';

import { format, frequencyOf, money, type CurrencyCode } from '@waves/core';
import { IconButton, iconSize, Screen, Text, useTheme } from '@waves/ui';

import { CategoryBadge } from '@/components/Category';
import { OverflowMenu } from '@/components/OverflowMenu';
import { PersonalEmpty } from '@/components/personal/PersonalEmpty';
import { PersonalGuard } from '@/components/PersonalGuard';
import { LIST_TILE, ListCard, ListItem } from '@/components/standard';
import { PlainHeader } from '@/components/standard/PlainHeader';
import { SummaryCard } from '@/components/standard/SummaryCard';
import { todayIso, usePersonalLedger } from '@/data/personal';
import { fill, useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { useBottomClearance } from '@/lib/clearance';
import { showDate } from '@/lib/expenseDay';
import { frequencyLabel } from '@/lib/frequencyLabel';
import { router } from '@/lib/navigation';
import { dismissSubscription, useDismissedSubscriptions } from '@/lib/subscriptionDismissed';
import { monthlyTotals, subscriptionRows } from '@/lib/subscriptions';
import { useRowAnchors } from '@/lib/useOverflowAnchor';

function SubscriptionsBody() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const s = t.personalTools.subs;
  const { txns } = usePersonalLedger();
  const ownerId = useViewerId();
  const dismissed = useDismissedSubscriptions(ownerId);
  const [today] = useState(() => todayIso());
  const rows = useMemo(
    () => subscriptionRows(txns, { today, dismissed }),
    [txns, today, dismissed],
  );
  const totals = monthlyTotals(rows);
  const menu = useRowAnchors<string>();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const fmt = (amount: bigint, currency: string): string =>
    format(money(amount, currency as CurrencyCode), { locale, trimZeros: true });

  return (
    <Screen edges={[]}>
      <PlainHeader title={s.title} onBack={() => router.back()} />
      {rows.length === 0 ? (
        <PersonalEmpty icon="repeat" title={s.emptyTitle} body={s.emptyBody} />
      ) : (
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: clearance,
            gap: theme.spacing.md,
          }}
          showsVerticalScrollIndicator={false}
        >
          <SummaryCard
            title={s.title}
            subtitle={fill(s.found, { n: String(rows.length) })}
            headline={totals
              .map((x) => fill(s.perMonth, { amount: fmt(x.total, x.currency) }))
              .join(' · ')}
          />
          <ListCard>
            {rows.map((row, index) => (
              <ListItem
                key={row.key}
                divider={index > 0}
                leading={
                  <CategoryBadge
                    category="subscriptions"
                    description={row.name}
                    meta={null}
                    size={LIST_TILE}
                  />
                }
                title={row.name}
                subtitle={`${frequencyLabel(t, frequencyOf(row), row.interval)} · ${fill(s.next, {
                  date: showDate(row.nextDate, locale),
                })}`}
                amount={
                  row.amountVaries
                    ? fill(s.around, { amount: fmt(row.amount, row.currency) })
                    : fmt(row.amount, row.currency)
                }
                trailing={
                  <View ref={menu.ref(row.key)} collapsable={false}>
                    <IconButton
                      label={`${s.notOne}: ${row.name}`}
                      onPress={() => menu.open(row.key, () => setOpenKey(row.key))}
                    >
                      <Ionicons
                        name="ellipsis-vertical"
                        size={iconSize.md}
                        color={theme.color.textMuted}
                      />
                    </IconButton>
                  </View>
                }
              />
            ))}
          </ListCard>
          <Text variant="caption" tone="muted" style={{ textAlign: 'center' }}>
            {s.hint}
          </Text>
        </ScrollView>
      )}
      <OverflowMenu
        visible={openKey !== null}
        onClose={() => setOpenKey(null)}
        anchor={menu.anchor}
        items={[
          {
            icon: 'eye-off-outline',
            label: s.notOne,
            onPress: () => {
              if (openKey && ownerId) dismissSubscription(ownerId, openKey);
            },
          },
        ]}
      />
    </Screen>
  );
}

export default function SubscriptionsScreen() {
  return (
    <PersonalGuard>
      <SubscriptionsBody />
    </PersonalGuard>
  );
}
