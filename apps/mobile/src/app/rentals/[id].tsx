/** One rental property: the tenant, rent due and received, expenses, and the actions. */

import { useEffect, useMemo, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
// The OS share sheet, opened only when the owner taps "Share receipt".
import { ScrollView, Share, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import Animated, {
  FadeInDown,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { leaseEndsIn, linkedPersonalTxnIds, settleDeposit, type PersonalTxn } from '@waves/core';
import {
  AmountField,
  Button,
  IconButton,
  iconSize,
  Row,
  Screen,
  Sheet,
  Text,
  useTheme,
} from '@waves/ui';

import { useFormerCouples } from '@/e2ee/runtime';
import { isFormer } from '@/e2ee/space';
import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { useOverflowAnchor } from '@/lib/useOverflowAnchor';
import { PersonalGuard } from '@/components/PersonalGuard';
import { BALANCE_MASK } from '@/components/home/HomeBalanceCard';
import {
  ListCard,
  ListItem,
  MonthSwitcher,
  PlainHeader,
  RowTile,
  SectionHeader,
  StandardCard,
} from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { DayStepper } from '@/components/RepeatPicker';
import { PastTenantSheet } from '@/components/wealth/PastTenantSheet';
import { TenantHistory } from '@/components/wealth/TenantHistory';
import { PropertyArt } from '@/components/wealth/PropertyArt';
import { DetailsCard, DocumentsCard } from '@/components/wealth/RentalExtras';
import { RaiseCard, useRaisePrompts } from '@/components/wealth/RaiseCard';
import {
  AmountSheet,
  DateAnswer,
  RecordMissing,
  RenameSheet,
  StatusPill,
  useWealthMoney,
} from '@/components/wealth/parts';
import { todayIso, usePersonalLedger } from '@/data/personal';
import {
  usePersonalWealth,
  useRentalStore,
  useSpaceName,
  useWealthWrites,
  useSpaceCurrency,
} from '@/data/personalWealth';
import { useBlockedUsers } from '@/data/blocked';
import { memberLookup, useGroup } from '@/data/hooks';
import { memberNameById } from '@/lib/memberName';
import { monthShort } from '@/lib/monthNav';
import { shareCsv } from '@/lib/shareCsv';
import { fullPaymentOf, outstandingRent, spaceParams } from '@/lib/rentalScope';
import { fill, useStrings } from '@/i18n';
import { DetailEnter, EASE_OUT, popEntering, PressableScale, settleEntering } from '@/lib/anim';
import { hapticSuccess } from '@/lib/assistantHaptics';
import { useReducedMotion } from '@/lib/reducedMotion';
import { shouldShowPreviousBalance } from '@/lib/rentalExtrasBehavior';
import { useAuth, useViewerId } from '@/lib/auth';
import { useBottomClearance } from '@/lib/clearance';
import { useDialog } from '@/lib/dialog';
import { friendlyError } from '@/lib/errors';
import { reportHandled } from '@/lib/observability';
import { useAttempt } from '@/lib/useAttempt';
import { useToast } from '@/lib/toast';
import { router } from '@/lib/navigation';
import { deleteAllDocs } from '@/lib/propertyDocs';
import { useEntitlement } from '@/lib/useEntitlement';
import {
  checkLeaveDate,
  depositTerm,
  heroCaptionKey,
  paymentsOfTenancy,
  propertyView,
  regionOf,
  rentPeriod,
  rentStrip,
  stripMark,
  tenancySpan,
  tenantHistory,
  yearCsv,
} from '@/lib/wealthPlan';
import { PROPERTY_ICON, type IconName } from '@/lib/wizardIcons';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

const dueDayOf = (r: { anchorDate: string }): number => Number(r.anchorDate.slice(8, 10));

type Open = 'rent' | 'expense' | 'change' | 'left' | 'deposit' | 'dueDay' | 'lease' | 'past' | null;

function TintButton({
  label,
  icon,
  bg,
  fg,
  disabled,
  onPress,
}: {
  label: string;
  icon: IconName;
  bg: string;
  fg: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        flex: 1,
        minHeight: 44,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.spacing.sm,
        borderRadius: theme.radius.lg,
        backgroundColor: bg,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Ionicons name={icon} size={iconSize.md} color={fg} />
      <Text variant="body" style={{ fontWeight: '700', color: fg }}>
        {label}
      </Text>
    </PressableScale>
  );
}

/** The hero figure: when it changes, the old one dissolves under the new one in place. */
function SwapText({ value }: { value: string }) {
  const reduce = useReducedMotion();
  const [prev, setPrev] = useState(value);
  const mix = useSharedValue(1);
  const shown = useRef(value);
  useEffect(() => {
    if (shown.current === value) return;
    const masked = value === BALANCE_MASK || shown.current === BALANCE_MASK;
    setPrev(shown.current);
    shown.current = value;
    // Hiding or revealing amounts is a hard cut: never show the old figure while masking.
    if (masked) {
      mix.set(1);
      return;
    }
    mix.set(reduce ? 1 : 0);
    if (!reduce) mix.set(withTiming(1, { duration: 180 }));
  }, [value, reduce, mix]);
  const next = useAnimatedStyle(() => ({ opacity: mix.get() }));
  const old = useAnimatedStyle(() => ({ opacity: 1 - mix.get(), position: 'absolute' }));
  const showPrevious = shouldShowPreviousBalance(value, prev, BALANCE_MASK);
  const style = { fontWeight: '800' } as const;
  return (
    <View>
      {showPrevious ? (
        <Animated.View
          style={old}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Text variant="display" style={style}>
            {prev}
          </Text>
        </Animated.View>
      ) : null}
      <Animated.View style={next}>
        <Text variant="display" style={style}>
          {value}
        </Text>
      </Animated.View>
    </View>
  );
}

/** A strip cell's badge: the check pops only when the month turns paid while you watch. */
function StripBadge({ mark }: { mark: string }) {
  const theme = useTheme();
  const reduce = useReducedMotion();
  const [markAtMount] = useState(mark);
  const pop = !reduce && markAtMount !== 'check';
  return (
    <View
      style={{
        width: 18,
        height: 14,
        borderRadius: 5,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor:
          mark === 'check' ? `${theme.color.incomeText}22` : theme.color.surfaceMuted,
      }}
    >
      {mark === 'check' ? (
        <Animated.View entering={pop ? popEntering(120) : undefined}>
          <Ionicons name="checkmark" size={iconSize.xs} color={theme.color.incomeText} />
        </Animated.View>
      ) : null}
    </View>
  );
}

function DetailBody() {
  const [collapseRef, collapse] = useCollapsingTitle();
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const { confirm } = useDialog();
  const toast = useToast();
  const reduce = useReducedMotion();
  const glide = reduce ? undefined : LinearTransition.springify().damping(24).stiffness(220);
  const [renaming, setRenaming] = useState(false);
  const w = t.wealth;
  const fmt = useWealthMoney();
  const { profile } = useAuth();
  const region = regionOf(profile?.country_code);
  const {
    id,
    space,
    year: yearParam,
  } = useLocalSearchParams<{
    id: string;
    space?: string;
    year?: string;
  }>();
  const dc = useSpaceCurrency(space);
  const spaceName = useSpaceName(space);
  // A former couple is a read-only copy: nothing here may write.
  const readOnly = isFormer(space ?? '');
  const ledger = usePersonalLedger(space);
  const { properties, tenancies } = usePersonalWealth(space);
  const writes = useWealthWrites(space);
  const attempt = useAttempt('rentals.write');
  const [dueDraft, setDueDraft] = useState(1);
  const [leaseDraft, setLeaseDraft] = useState<string | null>(null);
  const store = useRentalStore(space);
  const del = { mutateAsync: store.del };
  const { everyone } = useGroup(space ?? '');
  const viewerId = useViewerId();
  const { blockedIds } = useBlockedUsers();
  const members = useMemo(() => memberLookup(everyone.data), [everyone.data]);
  const formerMembers = useFormerCouples().find((f) => f.groupId === space)?.members;
  const { isPro } = useEntitlement();
  const [open, setOpen] = useState<Open>(null);
  const [menu, setMenu] = useState(false);
  const menuAnchor = useOverflowAnchor();
  const [asked, setAsked] = useState(true);
  const [returned, setReturned] = useState<bigint | null>(null);
  const [today] = useState(() => todayIso());
  const [leaveOn, setLeaveOn] = useState<string | null>(null);
  const [year, setYear] = useState(() => Number(yearParam) || Number(todayIso().slice(0, 4)));
  const raise = useRaisePrompts(today, space).find((p) => p.propertyId === id) ?? null;

  const prop = properties.find((p) => p.id === id);
  // No orphan sweep: records hydrate store by store and skip rows that cannot be read, so an
  // incomplete list is indistinguishable from "deleted". Folders go only on an explicit delete.
  if (!prop) return <RecordMissing title={w.rentals} />;
  const cur = prop.currency || dc;
  const v = propertyView(prop, tenancies, ledger.recurrings, ledger.txns, today);
  const tn = v.tenancy;
  const unit = tn?.unit ?? prop.name;
  const nounKey = depositTerm(region);
  const noun = w.depositNouns[nounKey];
  const day = (iso: string): string =>
    dateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(new Date(`${iso}T12:00:00`));
  const month = (m: string): string =>
    dateTimeFormat(locale, { month: 'narrow' }).format(new Date(`${m}-01T12:00:00`));

  const unpaid = v.balance.lines.find((l) => l.status !== 'paid' && l.date <= today);
  const outstanding = outstandingRent(unpaid);
  // The recording form still offers the regular instalment when nothing is overdue.
  const remaining = unpaid ? outstanding : (v.rule?.amount ?? 0n);
  const part = v.balance.lines.find((l) => l.status === 'part');
  const lease = tn ? leaseEndsIn(tn.endDate, today, 60) : null;
  const strip = rentStrip(v.balance, today);
  const statusText: Record<string, string> = {
    paid: w.statusPaid,
    part: w.statusPart,
    due: w.statusDue,
    overdue: w.statusOverdue,
    vacant: w.statusVacant,
  };
  const weeklyRent = tn?.rentFrequency === 'weekly' || tn?.rentFrequency === 'fortnightly';
  const facts: [IconName, string, string, (() => void)?][] = tn
    ? [
        ['person-outline', w.tenantRow, tn.tenantName],
        ...(v.rule && !weeklyRent
          ? ([
              [
                'today-outline',
                w.rentDueDay,
                String(dueDayOf(v.rule)),
                readOnly
                  ? undefined
                  : () => {
                      setDueDraft(dueDayOf(v.rule!));
                      setOpen('dueDay');
                    },
              ],
            ] as [IconName, string, string, (() => void)?][])
          : []),
        [
          'calendar-outline',
          w.leaseRow,
          tn.endDate ? day(tn.endDate) : w.openEnded,
          readOnly
            ? undefined
            : () => {
                setLeaseDraft(tn.endDate);
                setOpen('lease');
              },
        ],
        [
          'cash-outline',
          w.refundableDepositHeld,
          fmt(tn.depositHeld, cur),
          readOnly ? undefined : () => setOpen('deposit'),
        ],
      ]
    : [];

  const payments: PersonalTxn[] = tn ? paymentsOfTenancy(ledger.txns, v.rules) : [];
  const lastPayment = [...payments].sort((a, b) => (a.date < b.date ? 1 : -1))[0] ?? null;

  const history = tenantHistory(prop.id, tenancies, ledger.recurrings, ledger.txns);
  const spans = history.map((r) => ({ start: r.start, end: r.end }));
  const yearRent = rentPeriod(
    prop.id,
    tenancies,
    ledger.recurrings,
    ledger.txns,
    `${year}-01-01`,
    `${year}-12-31`,
  );
  const startOfCurrent = tn ? tenancySpan(tn, v.rules, ledger.txns).start : '';
  const leave = leaveOn ?? today;
  const leaveProblem = tn ? checkLeaveDate(leave, startOfCurrent, today) : null;
  const exportYear = (): void => {
    const csv = yearCsv(prop, year, yearRent, {
      month: w.csvMonth,
      tenant: w.csvTenant,
      expected: w.yearExpected,
      received: w.yearReceived,
      pending: w.yearPending,
      expenses: w.yearExpenses,
      net: w.yearNet,
    });
    void shareCsv(`${prop.name}-${year}.csv`, csv, w.exportYear).catch((caught) =>
      toast.show(friendlyError(caught, t.couldNotSave, 'rentals.exportYear'), 'negative'),
    );
  };

  const record = (amount: bigint, date: string): void => {
    // A full payment of an untouched due date keeps one fixed id (see recordRent).
    const full = fullPaymentOf(unpaid, amount);
    if (!v.rule) return;
    void writes
      .recordRent(v.rule, prop.id, amount, date, unit, full)
      .then(hapticSuccess, (caught) =>
        toast.show(friendlyError(caught, t.couldNotSave, 'rentals.recordRent'), 'negative'),
      );
  };
  const lastBy = lastPayment
    ? store.records.find((r) => r.id === lastPayment.id)?.created_by
    : null;
  // A former copy has no member list: it names people from the list kept when it was retired.
  const keptName = lastBy && !members.has(lastBy) ? formerMembers?.[lastBy] : undefined;
  const recordedBy = keptName
    ? keptName[1]
      ? `${keptName[0]} ${t.misc.memberLeft}`
      : keptName[0]
    : lastBy
      ? memberNameById(members, lastBy, {
          viewerId,
          blocked: blockedIds,
          someone: t.misc.someone,
          leftLabel: t.misc.memberLeft,
        })
      : null;
  const share = async (): Promise<void> => {
    if (!isPro) {
      router.push('/paywall');
      return;
    }
    if (!lastPayment || !tn) return;
    try {
      await Share.share({
        title: w.receiptTitle,
        message: [
          w.receiptTitle,
          fill(w.receiptLine, {
            amount: fmt(lastPayment.amount, cur),
            name: tn.tenantName,
            date: day(lastPayment.date),
            unit,
          }),
          '',
          w.receiptFooter,
        ].join('\n'),
      });
    } catch {
      // A dismissed sheet is not an error.
    }
  };

  // Children first, the property last: a failure midway leaves it on screen to delete again.
  const deleteProperty = async (): Promise<void> => {
    try {
      // Every tenancy of the property, past ones too, with their rent rules (rules first,
      // so a retry still finds them through the tenancy).
      const owned = tenancies.filter((x) => x.propertyId === prop.id);
      for (const x of owned) {
        for (const r of ledger.recurrings.filter((rule) => rule.tenancyId === x.id))
          await del.mutateAsync(r.id);
        await writes.deleteTenancy(x);
      }
      for (const txnId of linkedPersonalTxnIds(ledger.txns, { propertyId: prop.id }))
        await del.mutateAsync(txnId);
      await del.mutateAsync(prop.id);
    } catch (caught) {
      toast.show(friendlyError(caught, t.comments.couldNotDelete, 'rentals.delete'), 'negative');
      return;
    }
    // The record is gone, so a failed paper clean-up is reported, not shown.
    await deleteAllDocs(prop.id).catch((caught) => reportHandled(caught, 'rentals.delete.docs'));
    router.back();
  };
  const editItem: OverflowMenuItem = {
    icon: 'create-outline',
    label: t.personal.editDetails,
    onPress: () => setRenaming(true),
  };
  const pastItem: OverflowMenuItem = {
    icon: 'person-add-outline',
    label: w.addPastTenant,
    onPress: () => setOpen('past'),
  };
  const exportItem: OverflowMenuItem = {
    icon: 'download-outline',
    label: w.exportYear,
    onPress: exportYear,
  };
  const items: OverflowMenuItem[] = tn
    ? [
        editItem,
        pastItem,
        exportItem,
        {
          icon: 'document-text-outline',
          label: w.shareReceipt,
          disabled: !lastPayment,
          hint: isPro ? undefined : w.proOnly,
          onPress: () => void share(),
        },
        { icon: 'swap-vertical-outline', label: w.raiseRent, onPress: () => setOpen('change') },
        {
          icon: 'exit-outline',
          label: w.tenantLeft,
          onPress: () => {
            setLeaveOn(null);
            setOpen('left');
          },
        },
        {
          icon: 'trash-outline',
          label: t.common.delete,
          tone: 'danger',
          onPress: () => {
            void (async () => {
              if (
                !(await confirm({
                  title: t.common.delete,
                  body: t.personal.deleteRental,
                  confirmLabel: t.common.delete,
                  tone: 'danger',
                }))
              )
                return;
              await deleteProperty();
            })();
          },
        },
      ]
    : [
        editItem,
        pastItem,
        exportItem,
        {
          icon: 'trash-outline',
          label: t.common.delete,
          tone: 'danger',
          onPress: () =>
            void (async () => {
              if (
                !(await confirm({
                  title: t.common.delete,
                  body: t.personal.deleteRental,
                  confirmLabel: t.common.delete,
                  tone: 'danger',
                }))
              )
                return;
              await deleteProperty();
            })(),
        },
      ];

  const settle = tn ? settleDeposit(tn.depositHeld, returned ?? tn.depositHeld) : null;
  const suggested =
    v.rule && tn?.escalationPct
      ? v.rule.amount + (v.rule.amount * BigInt(Math.round(tn.escalationPct * 100))) / 10_000n
      : (v.rule?.amount ?? 0n);

  const headerSubtitle = spaceName
    ? `${w.propertyTypes[prop.type]} · ${spaceName}`
    : w.propertyTypes[prop.type];
  const headerIcon = (
    <Ionicons name={PROPERTY_ICON[prop.type]} size={iconSize.sm} color={theme.color.brand} />
  );

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={prop.name}
        subtitle={headerSubtitle}
        subtitleIcon={headerIcon}
        collapse={collapse}
        trailing={
          // The page's two everyday actions sit as icons in the top bar, beside ⋮.
          <Row style={{ alignItems: 'center' }}>
            {readOnly ? null : (
              <IconButton label={w.addExpense} onPress={() => setOpen('expense')}>
                <Ionicons name="add-circle-outline" size={iconSize.md} color={theme.color.brand} />
              </IconButton>
            )}
            {tn && lastPayment ? (
              <IconButton label={w.receiptsBtn} onPress={() => void share()}>
                <Ionicons name="receipt-outline" size={iconSize.md} color={theme.color.text} />
              </IconButton>
            ) : null}
            {readOnly ? null : (
              <IconButton
                label={t.personalHome.toolMore}
                buttonRef={menuAnchor.ref}
                onPress={() => menuAnchor.open(() => setMenu(true))}
              >
                <Ionicons name="ellipsis-vertical" size={iconSize.md} color={theme.color.text} />
              </IconButton>
            )}
          </Row>
        }
      />
      <DetailEnter>
        <ScrollView
          ref={collapseRef}
          scrollEventThrottle={16}
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: clearance + theme.spacing.lg,
            gap: theme.spacing.md,
          }}
        >
          <LargeTitle
            collapse={collapse}
            title={prop.name}
            subtitle={headerSubtitle}
            subtitleIcon={headerIcon}
          />
          {readOnly ? (
            <Text variant="caption" tone="muted">
              {w.readOnlyCopy}
            </Text>
          ) : null}
          <Animated.View layout={glide}>
            <StandardCard
              style={{ backgroundColor: theme.color.brandSoft, borderColor: theme.color.brandSoft }}
            >
              <Row style={{ alignItems: 'center' }}>
                <View style={{ flex: 1, gap: theme.spacing.xs }}>
                  {tn ? (
                    <>
                      <Text variant="body" tone="muted">
                        {w.rentDueCap}
                      </Text>
                      <SwapText value={fmt(outstanding, cur)} />
                      <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
                        <Ionicons
                          name="calendar-outline"
                          size={iconSize.sm}
                          color={theme.color.textMuted}
                        />
                        <Text variant="caption" tone="muted">
                          {w[heroCaptionKey(v.status)]}
                        </Text>
                      </Row>
                      {space && recordedBy ? (
                        <Text variant="caption" tone="muted">
                          {fill(w.recordedBy, { name: recordedBy })}
                        </Text>
                      ) : null}
                      {part ? (
                        <Text variant="caption">
                          {fill(w.partLine, {
                            paid: fmt(part.paid, cur),
                            due: fmt(part.amount, cur),
                            left: fmt(part.amount - part.paid, cur),
                          })}
                        </Text>
                      ) : null}
                      {v.next ? (
                        <Text variant="caption" tone="muted">
                          {fill(w.raiseFuture, {
                            amount: fmt(v.next.amount, cur),
                            date: day(v.next.anchorDate),
                          })}
                        </Text>
                      ) : null}
                      {readOnly ? null : (
                        <View style={{ marginTop: theme.spacing.sm }}>
                          <Button
                            label={w.recordRent}
                            icon={
                              <Ionicons
                                name="wallet-outline"
                                size={iconSize.md}
                                color={theme.color.onButtonPrimary}
                              />
                            }
                            onPress={() => setOpen('rent')}
                          />
                        </View>
                      )}
                    </>
                  ) : (
                    <>
                      <Text variant="caption" tone="muted">
                        {w.vacantNote}
                      </Text>
                      {readOnly ? null : (
                        <View style={{ marginTop: theme.spacing.sm }}>
                          <Button
                            label={w.addTenant}
                            onPress={() =>
                              router.push({
                                pathname: '/rentals/tenant',
                                params: { id: prop.id, ...spaceParams(space) },
                              })
                            }
                          />
                        </View>
                      )}
                    </>
                  )}
                </View>
                <Animated.View entering={reduce ? undefined : settleEntering(80)}>
                  <PropertyArt type={prop.type} />
                </Animated.View>
              </Row>
            </StandardCard>
          </Animated.View>

          {raise && !readOnly ? (
            <Animated.View layout={glide}>
              <RaiseCard prompt={raise} groupId={space} />
            </Animated.View>
          ) : null}

          {tn && unpaid && asked && !readOnly ? (
            <Animated.View exiting={FadeOut.duration(160)}>
              <StandardCard style={{ gap: theme.spacing.md }}>
                <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: theme.radius.md,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: `${theme.color.incomeText}22`,
                    }}
                  >
                    <Ionicons
                      name="wallet-outline"
                      size={iconSize.md}
                      color={theme.color.incomeText}
                    />
                  </View>
                  <Text variant="body" style={{ fontWeight: '600', flex: 1 }}>
                    {fill(w.confirmQ, { name: tn.tenantName, amount: fmt(remaining, cur), unit })}
                  </Text>
                </Row>
                <Row style={{ gap: theme.spacing.sm }}>
                  <View style={{ flex: 1 }}>
                    <Button
                      label={w.yesReceived}
                      icon={
                        <Ionicons
                          name="checkmark"
                          size={iconSize.md}
                          color={theme.color.onButtonPrimary}
                        />
                      }
                      onPress={() => record(remaining, today)}
                    />
                  </View>
                  <TintButton
                    label={w.notYet}
                    icon="time-outline"
                    bg={theme.color.brandSoft}
                    fg={theme.color.brand}
                    onPress={() => setAsked(false)}
                  />
                </Row>
              </StandardCard>
            </Animated.View>
          ) : null}

          {tn ? (
            <Animated.View layout={glide}>
              <View style={{ gap: theme.spacing.sm }}>
                <ListCard>
                  {facts.map(([icon, label, value, onPress], i) => (
                    <ListItem
                      key={label}
                      divider={i > 0}
                      accessibilityLabel={`${label} ${value}`}
                      onPress={onPress}
                      leading={
                        <RowTile tint={theme.color.surfaceMuted}>
                          <Ionicons name={icon} size={iconSize.md} color={theme.color.textMuted} />
                        </RowTile>
                      }
                      title={label}
                      amount={value}
                      chevron={!!onPress}
                    />
                  ))}
                </ListCard>
                {lease !== null ? (
                  <StatusPill label={fill(w.leaseEndsIn, { n: lease })} tone="warning" />
                ) : null}
              </View>
            </Animated.View>
          ) : null}

          <Animated.View layout={glide}>
            <TenantHistory
              rows={history}
              currency={cur}
              onAddPast={readOnly ? undefined : () => setOpen('past')}
            />
          </Animated.View>

          <Animated.View layout={glide}>
            <DocumentsCard
              propertyId={prop.id}
              region={region}
              groupId={space}
              readOnly={readOnly}
            />
          </Animated.View>
          <Animated.View layout={glide}>
            <DetailsCard prop={prop} tenancy={tn} groupId={space} readOnly={readOnly} />
          </Animated.View>

          {tn ? (
            <Animated.View layout={glide} style={{ gap: theme.spacing.sm }}>
              <SectionHeader title={w.last12} />
              <StandardCard>
                <Row style={{ alignItems: 'stretch' }}>
                  {strip.map((m, i) => {
                    const mark = stripMark(m.state);
                    const current = i === strip.length - 1;
                    const color =
                      mark === 'alert'
                        ? theme.color.negativeText
                        : mark === 'warn'
                          ? theme.color.warning
                          : mark === 'check'
                            ? theme.color.incomeText
                            : theme.color.textMuted;
                    return (
                      <Animated.View
                        key={m.month}
                        entering={
                          reduce
                            ? undefined
                            : FadeInDown.duration(220)
                                .easing(EASE_OUT)
                                .delay(160 + i * 30)
                        }
                        accessible
                        accessibilityLabel={`${month(m.month)} ${statusText[m.state] ?? ''}`}
                        style={{
                          flex: 1,
                          alignItems: 'center',
                          gap: theme.spacing.xs,
                          paddingVertical: theme.spacing.xs,
                          borderRadius: theme.radius.md,
                          backgroundColor: current ? theme.color.negativeSoft : undefined,
                        }}
                      >
                        <Text variant="micro" tone="muted">
                          {month(m.month)}
                        </Text>
                        <StripBadge mark={mark} />
                        {mark === 'dash' && !current ? (
                          <Text variant="micro" style={{ color }}>
                            -
                          </Text>
                        ) : mark === 'alert' || mark === 'warn' || mark === 'check' || current ? (
                          <>
                            {mark === 'alert' || mark === 'warn' ? (
                              <Text variant="micro" style={{ color }}>
                                •
                              </Text>
                            ) : null}
                            {current ? (
                              <Text
                                variant="micro"
                                numberOfLines={1}
                                adjustsFontSizeToFit
                                minimumFontScale={0.7}
                                // Wider than its 1/12 cell, into the card's padding, so the word fits.
                                style={{
                                  color,
                                  width: 44,
                                  marginHorizontal: -8,
                                  textAlign: 'center',
                                }}
                              >
                                {statusText[m.state] ?? ''}
                              </Text>
                            ) : null}
                          </>
                        ) : null}
                      </Animated.View>
                    );
                  })}
                </Row>
              </StandardCard>
            </Animated.View>
          ) : null}
          <Animated.View layout={glide} style={{ gap: theme.spacing.sm }}>
            <SectionHeader title={w.rentByMonth} />
            <MonthSwitcher
              label={String(year)}
              prevLabel={w.prevPeriod}
              nextLabel={w.nextPeriod}
              onPrev={() => setYear(year - 1)}
              onNext={() => setYear(year + 1)}
            />
            <ListCard>
              <ListItem
                title={`${w.yearReceived} / ${w.yearExpected}`}
                amount={`${fmt(yearRent.received, cur)} / ${fmt(yearRent.expected, cur)}`}
                subtitle={`${w.yearPending} ${fmt(yearRent.pending, cur)} · ${w.yearExpenses} ${fmt(yearRent.expenses, cur)}`}
                caption={`${w.yearNet} ${fmt(yearRent.net, cur)}`}
              />
              {yearRent.months.map((r) => (
                <ListItem
                  key={`${r.month}-${r.tenancyId}`}
                  divider
                  title={monthShort(r.month, locale)}
                  subtitle={r.tenant}
                  amount={fmt(r.received, cur)}
                  caption={fmt(r.expected, cur)}
                />
              ))}
            </ListCard>
          </Animated.View>
        </ScrollView>
      </DetailEnter>

      <AmountSheet
        visible={open === 'rent'}
        title={`${w.recordRent} · ${w.partPayment}`}
        currency={cur}
        initial={remaining}
        withDate
        saveLabel={w.save}
        onClose={() => setOpen(null)}
        onSave={(amount, date) => {
          record(amount, date);
          setOpen(null);
        }}
      />
      <AmountSheet
        visible={open === 'expense'}
        title={w.expenseTitle}
        currency={cur}
        withDate
        notePlaceholder={w.expenseNote}
        saveLabel={w.save}
        onClose={() => setOpen(null)}
        onSave={(amount, date, note) => {
          attempt(writes.addExpense(prop, amount, date, note, null));
          setOpen(null);
        }}
      />
      <AmountSheet
        visible={open === 'change'}
        title={w.newRentQ}
        currency={cur}
        initial={suggested}
        saveLabel={w.save}
        onClose={() => setOpen(null)}
        onSave={(amount) => {
          if (v.rule) attempt(writes.changeRent(v.rule, amount, today));
          setOpen(null);
        }}
      />
      {tn && open === 'deposit' ? (
        <AmountSheet
          visible
          title={fill(w.depositQ, { term: noun })}
          currency={cur}
          initial={tn.depositHeld}
          saveLabel={w.save}
          onClose={() => setOpen(null)}
          onSave={(amount) => {
            attempt(writes.saveTenancy({ ...tn, depositHeld: amount }));
            setOpen(null);
          }}
        />
      ) : null}
      {tn && open === 'dueDay' && v.rule ? (
        <Sheet
          visible
          onClose={() => setOpen(null)}
          title={w.rentDueDay}
          closeLabel={t.common.close}
        >
          <View style={{ gap: theme.spacing.lg }}>
            <DayStepper
              label={w.rentDueDay}
              value={dueDraft}
              min={1}
              max={31}
              onChange={setDueDraft}
            />
            <Button
              fullWidth
              label={w.save}
              onPress={() => {
                attempt(writes.setRentDueDay(v.rule!, dueDraft));
                setOpen(null);
              }}
            />
          </View>
        </Sheet>
      ) : null}
      {tn && open === 'lease' ? (
        <Sheet visible onClose={() => setOpen(null)} title={w.leaseEnd} closeLabel={t.common.close}>
          <View style={{ gap: theme.spacing.lg }}>
            <DateAnswer
              label={w.leaseEnd}
              value={leaseDraft}
              onChange={setLeaseDraft}
              clearLabel={w.noEndDate}
              min={startOfCurrent || undefined}
            />
            <Button
              fullWidth
              label={w.save}
              onPress={() => {
                attempt(writes.saveTenancy({ ...tn, endDate: leaseDraft }));
                setOpen(null);
              }}
            />
          </View>
        </Sheet>
      ) : null}
      {tn && settle ? (
        <Sheet
          visible={open === 'left'}
          onClose={() => setOpen(null)}
          title={fill(w.settleQ, { term: noun })}
          closeLabel={t.common.close}
        >
          <View style={{ gap: theme.spacing.lg }}>
            <Text variant="caption" tone="muted">
              {fill(w.depositLine, { amount: fmt(tn.depositHeld, cur), term: noun })}
            </Text>
            <DateAnswer
              label={w.leftOn}
              value={leave}
              onChange={(d) => setLeaveOn(d)}
              min={startOfCurrent || undefined}
              max={today}
            />
            {leaveProblem ? (
              <Text variant="caption" style={{ color: theme.color.negativeText }}>
                {leaveProblem === 'future' ? w.errFuture : w.errBeforeStart}
              </Text>
            ) : null}
            <Text variant="caption">{w.returned}</Text>
            <AmountField currency={cur} value={settle.returned} onChange={setReturned} />
            <Row style={{ justifyContent: 'space-between' }}>
              <Text variant="body">{w.kept}</Text>
              <Text variant="body" style={{ fontWeight: '700' }}>
                {fmt(settle.kept, cur)}
              </Text>
            </Row>
            <Button
              fullWidth
              label={w.save}
              disabled={leaveProblem !== null}
              onPress={() => {
                attempt(writes.tenantLeft(tn, prop, v.rules, settle.returned, settle.kept, leave));
                setLeaveOn(null);
                setOpen(null);
              }}
            />
          </View>
        </Sheet>
      ) : null}
      <PastTenantSheet
        visible={open === 'past'}
        currency={cur}
        today={today}
        others={spans}
        depositNoun={noun}
        onClose={() => setOpen(null)}
        onSave={(form) => {
          attempt(writes.addPastTenant(prop, form));
          setOpen(null);
        }}
      />
      <RenameSheet
        visible={renaming}
        title={t.personal.editDetails}
        placeholder={w.propNamePlaceholder}
        initial={prop.name}
        onClose={() => setRenaming(false)}
        onSave={(name) => {
          attempt(writes.saveProperty({ ...prop, name }));
          setRenaming(false);
        }}
      />
      <OverflowMenu
        visible={menu}
        onClose={() => setMenu(false)}
        items={items}
        anchor={menuAnchor.anchor}
      />
    </Screen>
  );
}

export default function RentalDetailScreen() {
  return (
    <PersonalGuard>
      <DetailBody />
    </PersonalGuard>
  );
}
