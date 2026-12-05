/** Big bills this year: the next twelve months of costs that do not come every month, and a way to save for them. */

import { useMemo, useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { Pressable, ScrollView, View } from 'react-native';

import { encodeRecurring } from '@waves/core';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, iconSize, Row, Screen, Text, useTheme } from '@waves/ui';

import { addBillRoute, useDueMoney } from '@/components/home/ComingUpHome';
import {
  ListCard,
  ListItem,
  PlainHeader,
  RowTile,
  SectionHeader,
  StandardCard,
} from '@/components/standard';
import { useRentalStore } from '@/data/personalWealth';
import { useComingUp } from '@/data/useComingUp';
import { fill, useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { useToast } from '@/lib/toast';
import { useBottomClearance } from '@/lib/clearance';
import { bigBills, bigBillsStatus, bigOneOffMin, FUND_CATEGORY } from '@/lib/moneyCalendar';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

/** The mockup's purple for School Fees: no theme token is purple; the alpha soft tint reads in both themes. */
const PURPLE = '#7C4DCC';

/** Prefill the add flow with an example's name (Personal's form takes `note`; a group's has no such param). */
function addRoute(groupId: string | undefined, note: string): never {
  return (
    groupId
      ? addBillRoute(groupId)
      : {
          pathname: '/personal/entry',
          params: { repeats: '1', addRecurring: '1', note },
        }
  ) as never;
}

export function BigBills({
  groupId,
  ledgerGroupId,
  currency,
}: {
  groupId?: string;
  /** The space whose records hold the saving rule; absent in a space with none (nothing to save into). */
  ledgerGroupId?: string;
  currency?: string;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const toast = useToast();
  const c = t.comingUp;
  const clearance = useBottomClearance();
  const { sources, dc, today, fund, fundRules } = useComingUp({ groupId, ledgerGroupId, currency });
  const fmt = useDueMoney(dc);
  const store = useRentalStore(ledgerGroupId);
  const [saving, setSaving] = useState(false);
  const big = useMemo(() => bigBills(sources, today, dc, bigOneOffMin(dc)), [sources, today, dc]);
  const status = bigBillsStatus(big.occurrences, fund);
  const started = fundRules.size > 0;
  const canSave = (!groupId || !!ledgerGroupId) && big.perMonth > 0n && !started;
  const peak = big.monthTotals.reduce((m, v) => (v > m ? v : m), 0n);
  const startMonth = Number(today.slice(5, 7)) - 1;
  const initial = dateTimeFormat(locale, { month: 'narrow', timeZone: 'UTC' });
  const when = dateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });

  const examples: {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    color: string;
    soft: string;
  }[] = [
    {
      label: c.exInsurance,
      icon: 'shield-checkmark-outline',
      color: theme.color.brand,
      soft: theme.color.brandSoft,
    },
    { label: c.exSchool, icon: 'school-outline', color: PURPLE, soft: `${PURPLE}22` },
    {
      label: c.exTax,
      icon: 'home-outline',
      color: theme.color.positive,
      soft: theme.color.positiveSoft,
    },
    {
      label: c.exVehicle,
      icon: 'car-outline',
      color: theme.color.warning,
      soft: theme.color.warningSoft,
    },
  ];

  const start = async (): Promise<void> => {
    setSaving(true);
    try {
      await store.upsert(
        randomUUID(),
        'recurring',
        encodeRecurring({
          txnKind: 'expense',
          amount: big.perMonth,
          currency: dc as never,
          category: FUND_CATEGORY,
          note: c.fundNote,
          cadence: 'monthly',
          interval: 1,
          secondDay: null,
          anchorDate: today,
          nextDate: today,
          endDate: null,
          autoPost: false,
          active: true,
        }),
      );
    } catch {
      toast.show(t.couldNotSave, 'negative');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen edges={[]}>
      <PlainHeader title={c.bigTitle} subtitle={c.bigScreenSub} />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance + theme.spacing.xl,
          gap: theme.spacing.md,
        }}
        showsVerticalScrollIndicator={false}
      >
        {big.total === 0n ? (
          <>
            <View
              style={{
                alignItems: 'center',
                gap: theme.spacing.sm,
                paddingVertical: theme.spacing.lg,
              }}
            >
              <View
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={{
                  width: 72,
                  height: 72,
                  borderRadius: theme.radius.lg,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: theme.color.brandSoft,
                }}
              >
                <Ionicons name="calendar-outline" size={iconSize.xl} color={theme.color.brand} />
              </View>
              <Text style={{ fontSize: 20, fontWeight: '800', textAlign: 'center' }}>
                {c.nothingBig}
              </Text>
              <Text tone="muted" style={{ textAlign: 'center' }}>
                {c.bigEmptyHelp}
              </Text>
              <Button
                label={c.addBigBill}
                icon={<Ionicons name="add" size={iconSize.lg} color={theme.color.onBrand} />}
                onPress={() => router.push(addBillRoute(groupId))}
              />
            </View>
            <SectionHeader title={c.examples} />
            <Row style={{ gap: theme.spacing.sm }}>
              {examples.map((ex) => (
                <Pressable
                  key={ex.label}
                  accessibilityRole="button"
                  accessibilityLabel={ex.label}
                  onPress={() => router.push(addRoute(groupId, ex.label))}
                  style={{
                    flex: 1,
                    alignItems: 'center',
                    gap: theme.spacing.xs,
                    paddingVertical: theme.spacing.md,
                    paddingHorizontal: theme.spacing.xs,
                    borderRadius: theme.radius.lg,
                    borderWidth: 1,
                    borderColor: theme.color.border,
                    backgroundColor: theme.color.surface,
                  }}
                >
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 20,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: ex.soft,
                    }}
                  >
                    <Ionicons name={ex.icon} size={iconSize.lg} color={ex.color} />
                  </View>
                  <Text
                    variant="caption"
                    style={{ fontWeight: '600', textAlign: 'center' }}
                    numberOfLines={2}
                  >
                    {ex.label}
                  </Text>
                </Pressable>
              ))}
            </Row>
          </>
        ) : (
          <>
            <StandardCard style={{ gap: theme.spacing.md }}>
              <Text variant="caption" tone="muted">
                {c.bigNext12}
              </Text>
              <Text style={{ fontSize: 32, lineHeight: 38, fontWeight: '800' }}>
                {fmt(big.total)}
              </Text>
              <Row
                style={{
                  alignItems: 'center',
                  gap: theme.spacing.md,
                  padding: theme.spacing.md,
                  borderRadius: theme.radius.md,
                  backgroundColor: theme.color.positiveSoft,
                }}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    variant="caption"
                    style={{ color: theme.color.positive, fontWeight: '600' }}
                  >
                    {c.setAsideEach}
                  </Text>
                  <Text style={{ fontSize: 20, fontWeight: '800', color: theme.color.positive }}>
                    {fmt(big.perMonth)}
                  </Text>
                </View>
                {started ? (
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={c.savingOn}
                    hitSlop={8}
                    onPress={() => router.push(`/personal/source/${[...fundRules][0]}`)}
                  >
                    <Text
                      variant="caption"
                      style={{ color: theme.color.positive, fontWeight: '700' }}
                    >
                      {c.savingOn}
                    </Text>
                  </Pressable>
                ) : canSave ? (
                  <Button
                    label={c.startSaving}
                    size="sm"
                    disabled={saving}
                    onPress={() => void start()}
                  />
                ) : null}
              </Row>
              <Text variant="caption" tone="muted">
                {fill(c.setAsideSoFar, { amount: fmt(fund), pct: Math.round(status.ratio * 100) })}
              </Text>
              <View
                accessible
                accessibilityRole="progressbar"
                accessibilityValue={{ min: 0, max: 100, now: Math.round(status.ratio * 100) }}
                style={{
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: theme.color.surfaceMuted,
                  overflow: 'hidden',
                }}
              >
                <View
                  style={{
                    width: `${Math.round(status.ratio * 100)}%`,
                    height: 8,
                    backgroundColor: theme.color.positive,
                  }}
                />
              </View>
            </StandardCard>

            <SectionHeader title={c.byMonth} />
            <StandardCard>
              <Row style={{ alignItems: 'flex-end', gap: 6, height: 124 }}>
                {big.monthTotals.map((v, i) => {
                  const heavy = peak > 0n && v * 10n >= peak * 7n;
                  const h = peak > 0n ? Math.max(Number((v * 100n) / peak), v > 0n ? 4 : 2) : 2;
                  const m = (startMonth + i) % 12;
                  return (
                    <View key={i} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                      <View
                        accessible
                        accessibilityLabel={`${when.format(new Date(Date.UTC(2024, m, 1)))} ${fmt(v)}`}
                        style={{
                          width: '100%',
                          height: h,
                          borderRadius: 6,
                          backgroundColor: heavy ? theme.color.brand : theme.color.brandSoft,
                        }}
                      />
                      <Text variant="micro" tone="muted">
                        {initial.format(new Date(Date.UTC(2024, m, 1)))}
                      </Text>
                    </View>
                  );
                })}
              </Row>
            </StandardCard>

            <ListCard>
              {big.items.map((item, i) => (
                <ListItem
                  key={item.sourceId}
                  divider={i > 0}
                  leading={
                    <RowTile tint={theme.color.brandSoft}>
                      <Text variant="caption" style={{ fontWeight: '700' }}>
                        {item.title.slice(0, 2).toUpperCase()}
                      </Text>
                    </RowTile>
                  }
                  title={item.title}
                  subtitle={item.dates
                    .map((d) => when.format(new Date(`${d}T00:00:00Z`)))
                    .join(', ')}
                  amount={fmt(item.total)}
                />
              ))}
            </ListCard>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
