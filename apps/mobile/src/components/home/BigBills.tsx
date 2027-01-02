/** Big bills this year: the next twelve months of costs that do not come every month, and a way to save for them. */

import { useMemo, useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { Pressable, ScrollView, View } from 'react-native';

import { currencySymbol, encodeRecurring, type CurrencyCode } from '@waves/core';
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
/** Mockup green and orange: the calm theme's positive/warning tokens read blue/lavender, not these. */
const GREEN = '#16A34A';
const ORANGE = '#EA7A1A';

/**
 * Prefill the add flow with an example. Personal's form takes the name as `note`;
 * a group's form is a list of bill presets, so the example ticks its matching one.
 */
function addRoute(groupId: string | undefined, note: string, preset?: string): never {
  return (
    groupId
      ? preset
        ? { pathname: '/group/[id]/add-bills', params: { id: groupId, preset } }
        : addBillRoute(groupId)
      : {
          pathname: '/personal/entry',
          params: { repeats: '1', addRecurring: '1', bigBill: '1', note },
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
    /** The group bill preset it maps to, where one exists. */
    preset?: string;
  }[] = [
    {
      label: c.exInsurance,
      preset: 'insurance',
      icon: 'shield-checkmark-outline',
      color: theme.color.brand,
      soft: theme.color.brandSoft,
    },
    {
      label: c.exSchool,
      preset: 'childcare_school',
      icon: 'school-outline',
      color: PURPLE,
      soft: `${PURPLE}22`,
    },
    {
      label: c.exTax,
      icon: 'home-outline',
      color: GREEN,
      soft: `${GREEN}1F`,
    },
    {
      label: c.exVehicle,
      icon: 'car-outline',
      color: ORANGE,
      soft: `${ORANGE}1F`,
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
      <PlainHeader title={c.bigHeader} subtitle={c.bigScreenSub} />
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
                gap: theme.spacing.md,
                paddingTop: theme.spacing.xxl * 2,
                paddingBottom: theme.spacing.xl,
              }}
            >
              <View
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={{
                  width: 108,
                  height: 108,
                  borderRadius: 32,
                  marginBottom: theme.spacing.sm,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: theme.color.brandSoft,
                }}
              >
                <Ionicons name="calendar-clear-outline" size={64} color={theme.color.brand} />
                <Text
                  style={{
                    position: 'absolute',
                    top: 44,
                    fontSize: 24,
                    fontWeight: '800',
                    color: theme.color.brand,
                  }}
                >
                  {currencySymbol(dc as CurrencyCode)}
                </Text>
                {[-50, -20, 10].map((deg, i) => (
                  <View
                    key={deg}
                    style={{
                      position: 'absolute',
                      width: 3,
                      height: 12,
                      borderRadius: 2,
                      backgroundColor: theme.color.brand,
                      top: [-8, -4, 8][i],
                      right: [22, 8, -2][i],
                      transform: [{ rotate: `${deg + 70}deg` }],
                    }}
                  />
                ))}
              </View>
              <Text style={{ fontSize: 24, fontWeight: '800', textAlign: 'center' }}>
                {c.nothingBig}
              </Text>
              <Text
                tone="muted"
                style={{
                  textAlign: 'center',
                  fontSize: 16,
                  lineHeight: 23,
                  paddingHorizontal: theme.spacing.md,
                }}
              >
                {c.bigEmptyHelp}
              </Text>
              <Button
                style={{ marginTop: theme.spacing.md, minWidth: '58%', alignSelf: 'center' }}
                label={c.addBigBill}
                icon={
                  <Ionicons name="add" size={iconSize.lg} color={theme.color.onButtonPrimary} />
                }
                onPress={() => router.push(addRoute(groupId, ''))}
              />
            </View>
            <Text
              tone="muted"
              style={{ fontSize: 17, fontWeight: '700', marginTop: theme.spacing.md }}
            >
              {c.examples}
            </Text>
            <Row style={{ gap: theme.spacing.sm }}>
              {examples.map((ex) => (
                <Pressable
                  key={ex.label}
                  accessibilityRole="button"
                  accessibilityLabel={ex.label}
                  onPress={() => router.push(addRoute(groupId, ex.label, ex.preset))}
                  style={{
                    flex: 1,
                    alignItems: 'center',
                    gap: theme.spacing.xs,
                    paddingVertical: theme.spacing.md,
                    paddingHorizontal: 2,
                    borderRadius: theme.radius.lg,
                    backgroundColor: theme.color.surface,
                    shadowColor: '#0B1B3F',
                    shadowOpacity: 0.06,
                    shadowRadius: 10,
                    shadowOffset: { width: 0, height: 3 },
                    elevation: 2,
                  }}
                >
                  <View
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: ex.soft,
                    }}
                  >
                    <Ionicons name={ex.icon} size={iconSize.lg} color={ex.color} />
                  </View>
                  <Text
                    variant="caption"
                    style={{ fontWeight: '500', textAlign: 'center' }}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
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
