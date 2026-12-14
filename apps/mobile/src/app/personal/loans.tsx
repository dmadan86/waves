/**
 * Loans (A48): money you owe or are owed, tracked with a running balance. A loan
 * carries its principal; each repayment is a normal ledger entry linked to it
 * ("Record payment" opens the entry form pre-linked), and what is left is the
 * principal less those payments. The editor is an inline sheet.
 */

import { useEffect, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { DatePickerBlock } from '@/components/personal/DatePickerBlock';
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type EntryExitAnimationFunction,
} from 'react-native-reanimated';
import { useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, Share, TextInput, View, useWindowDimensions } from 'react-native';

import {
  addToDate,
  calcInstalment,
  canUnlink,
  LOAN_FREQUENCIES,
  LOAN_KINDS,
  type InterestType,
  type LoanFrequency,
  type LoanKind,
  cleanCounterpart,
  encodeLoan,
  format,
  loanOutstanding,
  shareBlocker,
  syncedOutstanding,
  currencySymbol,
  minorUnitScale,
  money,
  type CurrencyCode,
  type LoanDirection,
  type PersonalLoan,
  linkedPersonalTxnIds,
} from '@waves/core';
import {
  AmountField,
  Button,
  ChipRow,
  directionalIcon,
  Divider,
  IconButton,
  iconSize,
  Row,
  Screen,
  Sheet,
  Text,
  useTheme,
} from '@waves/ui';

import type { PickedContact } from '@/components/ContactPicker';
import { DetailRow } from '@/components/DetailRows';
import { LoanPersonPicker } from '@/components/LoanPersonPicker';
import { useSyncedLoanNets } from '@/data/hooks';
import { useShareLoan, useUnshareLoan } from '@/data/syncedLoans';
import { friendlyError } from '@/lib/errors';
import { useViewerId } from '@/lib/auth';
import { PersonalNoteField } from '@/components/PersonalNoteField';
import { todayIso, usePersonalLedger } from '@/data/personal';
import { useRecordWrites, useSpaceName, useSpaceCurrency } from '@/data/personalWealth';
import { CurrencySheet } from '@/components/expense/CurrencySheet';
import { amountInCurrency } from '@/lib/expenseForm';
import { fill, useStrings } from '@/i18n';
import { PersonalGuard } from '@/components/PersonalGuard';
import { EASE_OUT } from '@/lib/anim';
import { useBottomClearance } from '@/lib/clearance';
import { useReducedMotion } from '@/lib/reducedMotion';
import { router } from '@/lib/navigation';
import { useDialog } from '@/lib/dialog';
import { useToast } from '@/lib/toast';
import { SPEC_ACCENT, SPEC_INK, SPEC_MUTED } from '@/lib/specPalette';
import { settleHref } from '@/lib/groupTab';
import { BALANCE_MASK } from '@/components/home/HomeBalanceCard';
import { AddReminderSheet } from '@/components/personal/AddReminderSheet';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { ListCard, ListItem, PlainHeader, StandardCard, SummaryCard } from '@/components/standard';
import { CalmIconButton } from '@/components/calm/CalmHeader';
import { PlanningScreen } from '@/components/PlanningTabs';
import { usePersonalAmountsHidden } from '@/lib/amountsHidden';
import {
  loanTotals,
  loanTotalsByCurrency,
  matchesLoanFilter,
  repaid,
  type LoanFilter,
} from '@/lib/loansSummary';
import { formatLoanPaymentDate, loanPaymentDefaults, loanPaymentRecord } from '@/lib/loanPayment';
import { LoanAttachments } from '@/components/personal/LoanAttachments';
import { PayoffPlanner } from '@/components/personal/PayoffPlanner';
import { BankLoanDetail } from '@/components/personal/BankLoanDetail';
import { deleteAllDocs, rekeyDocs } from '@/lib/propertyDocs';
import { randomUUID } from 'expo-crypto';
import { PersonalEmpty } from '@/components/personal/PersonalEmpty';
import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { CalmScreen, SerifText } from '@/components/calmScreens/CalmKit';
import { CalmTodayHeader } from '@/components/calmScreens/CalmSections';
import { LoansCalm } from '@/components/calmScreens/LoansCalm';
import { useCalmScreens } from '@/lib/calmScreens';
import { loanHeaderAddVisible, loanNextStatus } from '@/lib/personalLayoutRules';

function LoansScreenBody() {
  const theme = useTheme();
  // The calm Loans list for assigned testers who have it switched on.
  const calm = useCalmScreens();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  // `space` is a couple/home group: its loans live in the group's own encrypted records.
  const { share, space } = useLocalSearchParams<{ share?: string; space?: string }>();
  const dc = useSpaceCurrency(space);
  const { loans, txns } = usePersonalLedger(space);
  // Everyone a loan has been with before, for the sheet's "With" suggestions.
  const names = [...new Set(loans.map((loan) => loan.counterpart.trim()).filter(Boolean))];

  const [today] = useState(() => todayIso());
  const [editing, setEditing] = useState<PersonalLoan | null>(null);
  const [creating, setCreating] = useState(false);
  const [paying, setPaying] = useState<PersonalLoan | null>(null);
  const [sharing, setSharing] = useState<PersonalLoan | null>(null);
  const [reminding, setReminding] = useState<PersonalLoan | null>(null);
  const [filter, setFilter] = useState<LoanFilter>('all');
  const { hidden } = usePersonalAmountsHidden();
  const [shareDismissed, setShareDismissed] = useState(false);
  const [menuLoan, setMenuLoan] = useState<PersonalLoan | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const loanButtonRefs = useRef(new Map<string, View>());
  const [collapseRef, collapse] = useCollapsingTitle();
  const { upsert: loanUpsert, remove: loanRemove } = useRecordWrites(space);
  const spaceName = useSpaceName(space);
  const loanUnshare = useUnshareLoan();
  const { confirm: confirmLoanAction } = useDialog();
  const toast = useToast();

  // A shared loan's outstanding amount is the balance in its 1:1 group (repaid
  // through the ordinary settle-up flow), not the personal ledger's own sum.
  const viewerId = useViewerId();
  const nets = useSyncedLoanNets(
    viewerId,
    loans.flatMap((loan) => (loan.synced ? [loan.synced] : [])),
  );
  const syncedLeft = syncedOutstanding(loans, nets.nets);
  const leftOf = (loan: PersonalLoan): bigint => {
    if (!loan.synced) return loanOutstanding(loan, txns);
    // Until the group is on this device the principal is the honest figure.
    if (!nets.groups.has(loan.synced.groupId)) return loan.principal;
    return syncedLeft.get(loan.id) ?? 0n;
  };

  // The assistant hands a fresh loan over with `?share=<id>`: open its share
  // sheet once the record has landed in the ledger.
  const wanted = share ? (loans.find((loan) => loan.id === share) ?? null) : null;
  const shareLoanTarget = sharing ?? (wanted && !wanted.synced && !shareDismissed ? wanted : null);

  const show = (n: bigint, cur: string = dc): string =>
    hidden ? BALANCE_MASK : format(money(n, cur), { locale });
  const lefts = loans.map((l) => ({
    direction: l.direction,
    left: leftOf(l),
    status: l.status,
    currency: l.currency,
  }));
  // The chips count every loan; money is only ever added within one currency.
  const counts = loanTotals(lefts).counts;
  const [totals = { currency: dc, ...loanTotals([]) }, ...otherTotals] = loanTotalsByCurrency(
    lefts,
    dc,
  );
  const heroShow = (n: bigint): string =>
    hidden
      ? BALANCE_MASK
      : format(money(n, totals.currency), { locale, whole: calm, trimZeros: !calm });
  const sorted = [...loans].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
    return a.startDate < b.startDate ? 1 : -1;
  });

  /** A loan card's one primary action (record a payment), and the rest, which live in its menu. */
  const loanActions = (loan: PersonalLoan) => {
    const borrowed = loan.direction === 'borrowed';
    const left = leftOf(loan);
    const name = loan.counterpart || (borrowed ? t.personal.borrowed : t.personal.lent);
    const done = repaid(loan.principal, left);
    const pay = (): void => {
      if (loan.synced) {
        router.push(settleHref(loan.synced.groupId));
        return;
      }
      setPaying(loan);
    };
    const more: OverflowMenuItem[] = [
      {
        icon: 'calendar-outline',
        label: t.personal.addReminderShort,
        section: 'actions',
        onPress: () => setReminding(loan),
      },
      {
        icon: 'create-outline',
        label: t.personal.editDetails,
        section: 'actions',
        onPress: () => setEditing(loan),
      },
      {
        icon: 'share-social-outline',
        label: t.personal.shareAction,
        section: 'actions',
        onPress: () =>
          void Share.share({
            message: fill(borrowed ? t.personal.loanShareOwe : t.personal.loanShareLent, {
              name,
              amount: format(money(left, loan.currency), { locale }),
              repaid: format(money(done.amount, loan.currency), { locale }),
            }),
          }),
      },
    ];
    return { pay, more };
  };

  const content = (
    <>
      {sorted.length === 0 ? (
        <PersonalEmpty
          title={t.personal.noLoans}
          body={t.personal.noLoansBody}
          action={t.personal.addLoan}
          onAction={() => setCreating(true)}
        />
      ) : calm ? (
        <LoansCalm
          loans={sorted}
          txns={txns}
          leftOf={leftOf}
          filter={filter}
          onFilter={setFilter}
          counts={counts}
          heroText={heroShow(totals.owe)}
          hidden={hidden}
          mask={BALANCE_MASK}
          currency={totals.currency}
          today={today}
          onOpen={setEditing}
          onMenu={(loan) => {
            const node = loanButtonRefs.current.get(loan.id);
            if (!node) {
              setMenuAnchor(null);
              setMenuLoan(loan);
              return;
            }
            node.measureInWindow((x, y, width, height) => {
              setMenuAnchor(width > 0 ? { x, y, width, height } : null);
              setMenuLoan(loan);
            });
          }}
          menuRef={(loan, node) => {
            if (node) loanButtonRefs.current.set(loan.id, node);
          }}
        />
      ) : (
        <>
          <SummaryCard
            title={t.personal.loansNet}
            headline={heroShow(totals.net)}
            money={{ label: t.personal.youAreOwed, value: heroShow(totals.owed) }}
            expense={{ label: t.personal.youOwe, value: heroShow(totals.owe) }}
            footnote={
              otherTotals.length > 0
                ? `${otherTotals.map((o) => show(o.net, o.currency)).join(' · ')}`
                : undefined
            }
          />

          <ScrollView
            horizontal
            accessibilityLabel={t.personalHome.filterLabel}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: theme.spacing.xs }}
          >
            {(
              [
                ['all', t.personalHome.filterAll, null],
                ['owe', t.personal.youOwe, 'arrow-down'],
                ['owed', t.personal.youAreOwed, 'arrow-up'],
              ] as const
            ).map(([value, label, icon]) => {
              const on = filter === value;
              const text = `${label}${hidden ? '' : ` (${counts[value]})`}`;
              return (
                <Pressable
                  hitSlop={{ top: 6, bottom: 6 }}
                  key={value}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={text}
                  onPress={() => setFilter(value)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    minHeight: 32,
                    paddingHorizontal: theme.spacing.md,
                    borderRadius: theme.radius.pill,
                    borderWidth: 1,
                    borderColor: on ? theme.color.brand : theme.color.border,
                    backgroundColor: on ? theme.color.brand : theme.color.surface,
                  }}
                >
                  {icon ? (
                    <Ionicons
                      name={icon}
                      size={iconSize.sm}
                      color={on ? theme.color.onBrand : theme.color.text}
                    />
                  ) : null}
                  <Text
                    variant="caption"
                    numberOfLines={1}
                    style={{
                      fontWeight: '600',
                      color: on ? theme.color.onBrand : theme.color.text,
                    }}
                  >
                    {text}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {sorted
            .filter((loan) => matchesLoanFilter(loan.direction, filter))
            .map((loan) => {
              const left = leftOf(loan);
              const borrowed = loan.direction === 'borrowed';
              const settled = loan.status === 'closed' || left === 0n;
              const name = loan.counterpart || (borrowed ? t.personal.borrowed : t.personal.lent);
              const done = repaid(loan.principal, left);
              const fmt = (n: bigint) => show(n, loan.currency);
              const { pay } = loanActions(loan);
              return (
                <StandardCard
                  key={loan.id}
                  style={{ gap: theme.spacing.sm, padding: theme.spacing.md }}
                >
                  <Row style={{ alignItems: 'center' }}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${name}, ${settled ? t.personal.paidOff : t.personal.outstanding} ${fmt(left)}`}
                      onPress={() => setEditing(loan)}
                      style={{ flex: 1, minWidth: 0 }}
                    >
                      <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
                        <View
                          style={{
                            width: 40,
                            height: 40,
                            borderRadius: theme.radius.md,
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: borrowed
                              ? theme.color.oweSoft
                              : theme.color.positiveSoft,
                          }}
                        >
                          <Ionicons
                            name="cash-outline"
                            size={iconSize.md}
                            color={borrowed ? theme.color.oweText : theme.color.positive}
                          />
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text variant="body" numberOfLines={1} style={{ fontWeight: '800' }}>
                            {name}
                          </Text>
                          <Text variant="micro" tone="muted" numberOfLines={1}>
                            {borrowed ? t.personal.borrowed : t.personal.lent} ·{' '}
                            {fmt(loan.principal)}
                          </Text>
                          {loan.synced ? (
                            <Row style={{ alignItems: 'center', gap: 4, marginTop: 2 }}>
                              <Ionicons name="people-outline" size={12} color={theme.color.brand} />
                              <Text
                                variant="micro"
                                style={{ color: theme.color.brand }}
                                numberOfLines={1}
                              >
                                {fill(t.personal.visibleTo, { name: loan.counterpart })}
                              </Text>
                            </Row>
                          ) : null}
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text variant="micro" tone="muted">
                            {settled ? t.personal.paidOff : t.personal.outstanding}
                          </Text>
                          <Text variant="body" style={{ fontWeight: '800' }}>
                            {fmt(left)}
                          </Text>
                        </View>
                        <Ionicons
                          name={directionalIcon('chevron-forward')}
                          size={iconSize.sm}
                          color={theme.color.textMuted}
                        />
                      </Row>
                    </Pressable>
                    <IconButton
                      label={t.personalHome.toolMore}
                      onPress={() => {
                        // Measure first, then open: opening first showed the
                        // menu at the previous loan's anchor for a frame.
                        const node = loanButtonRefs.current.get(loan.id);
                        if (!node) {
                          setMenuAnchor(null);
                          setMenuLoan(loan);
                          return;
                        }
                        node.measureInWindow((x, y, width, height) => {
                          setMenuAnchor(width > 0 ? { x, y, width, height } : null);
                          setMenuLoan(loan);
                        });
                      }}
                    >
                      <View
                        ref={(node) => {
                          if (node) loanButtonRefs.current.set(loan.id, node);
                        }}
                      >
                        <Ionicons
                          name="ellipsis-vertical"
                          size={iconSize.md}
                          color={theme.color.textMuted}
                        />
                      </View>
                    </IconButton>
                  </Row>
                  <Divider />
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Text variant="caption" numberOfLines={1} style={{ flex: 1 }}>
                      {fill(t.personal.repaidOf, {
                        paid: fmt(done.amount),
                        total: fmt(loan.principal),
                      })}
                    </Text>
                    <Text variant="caption" tone="muted">
                      {hidden ? '' : `${done.percent}%`}
                    </Text>
                  </Row>
                  {done.amount > 0n && !space ? (
                    <Pressable
                      accessibilityRole="link"
                      accessibilityLabel={t.personal.seePayments}
                      hitSlop={8}
                      onPress={() =>
                        router.push({
                          pathname: '/personal/transactions',
                          params: { loan: loan.id, returnTo: '/personal/loans' },
                        })
                      }
                    >
                      <Text
                        variant="caption"
                        style={{ color: theme.color.brand, fontWeight: '600' }}
                      >
                        {t.personal.seePayments}
                      </Text>
                    </Pressable>
                  ) : null}
                  <View
                    accessible
                    accessibilityRole="progressbar"
                    accessibilityValue={
                      hidden ? undefined : { min: 0, max: 100, now: done.percent }
                    }
                    style={{
                      height: 8,
                      borderRadius: 4,
                      overflow: 'hidden',
                      backgroundColor: theme.color.brandSoft,
                    }}
                  >
                    <View
                      style={{
                        width: `${hidden ? 0 : done.percent}%`,
                        height: 8,
                        backgroundColor: theme.color.brand,
                      }}
                    />
                  </View>
                  <Divider />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t.personal.recordPayment}
                    onPress={pay}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: theme.spacing.sm,
                      minHeight: 44,
                      borderRadius: theme.radius.md,
                      backgroundColor: theme.color.brandSoft,
                    }}
                  >
                    <Ionicons name="card-outline" size={iconSize.md} color={theme.color.brand} />
                    <Text variant="body" style={{ fontWeight: '700', color: theme.color.brand }}>
                      {t.personal.recordPayment}
                    </Text>
                  </Pressable>
                  {/* The 1:1 link: shared loans repay through the group; others can be offered to the person. */}
                  {!space && !settled && !loan.synced && shareBlocker(loan) === null ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setSharing(loan)}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: theme.spacing.md,
                        minHeight: 44,
                        borderTopWidth: 1,
                        borderTopColor: theme.color.border,
                        paddingTop: theme.spacing.sm,
                      }}
                    >
                      <Ionicons
                        name="people-outline"
                        size={iconSize.lg}
                        color={theme.color.brand}
                      />
                      <Text
                        variant="body"
                        numberOfLines={1}
                        style={{ flex: 1, fontWeight: '700', color: theme.color.brand }}
                      >
                        {fill(t.personal.shareWith, {
                          name: cleanCounterpart(loan.counterpart),
                        })}
                      </Text>
                      <Ionicons
                        name={directionalIcon('chevron-forward')}
                        size={iconSize.md}
                        color={theme.color.brand}
                      />
                    </Pressable>
                  ) : null}
                </StandardCard>
              );
            })}
          <PayoffPlanner loans={loans} txns={txns} currency={dc} today={today} />
        </>
      )}
    </>
  );
  const calmLoanItems = (loan: PersonalLoan): OverflowMenuItem[] => [
    {
      icon: 'card-outline',
      label: t.personal.recordPayment,
      section: 'actions',
      onPress: loanActions(loan).pay,
    },
    ...(leftOf(loan) < loan.principal && !space
      ? [
          {
            icon: 'list-outline' as const,
            label: t.personal.seePayments,
            section: 'actions',
            onPress: () =>
              router.push({
                pathname: '/personal/transactions',
                params: { loan: loan.id, returnTo: '/personal/loans' },
              }),
          },
        ]
      : []),
    ...(!space && loan.status !== 'closed' && !loan.synced && shareBlocker(loan) === null
      ? [
          {
            icon: 'people-outline' as const,
            label: fill(t.personal.shareWith, { name: cleanCounterpart(loan.counterpart) }),
            section: 'actions',
            onPress: () => setSharing(loan),
          },
        ]
      : []),
  ];
  const overlays = (
    <>
      <OverflowMenu
        visible={!!menuLoan}
        onClose={() => setMenuLoan(null)}
        anchor={menuAnchor}
        items={
          menuLoan
            ? [
                // The calm rows have no inline buttons: what the old card showed lives here.
                ...(calm ? calmLoanItems(menuLoan) : []),
                ...loanActions(menuLoan).more,
                ...loanMenuItems(
                  menuLoan,
                  leftOf(menuLoan),
                  txns,
                  t,
                  confirmLoanAction,
                  loanUpsert,
                  loanRemove,
                  loanUnshare,
                  () => setMenuLoan(null),
                  locale,
                  toast,
                ),
              ]
            : []
        }
      />
      {reminding ? (
        <AddReminderSheet
          visible
          currency={reminding.currency}
          today={today}
          initialTitle={fill(
            reminding.direction === 'borrowed'
              ? t.personal.loanReminderOwe
              : t.personal.loanReminderLent,
            { name: cleanCounterpart(reminding.counterpart) },
          )}
          // A lent loan is money coming in, so only a borrowed one carries an expense amount.
          initialAmount={
            reminding.direction === 'borrowed'
              ? String(Number(leftOf(reminding)) / Number(minorUnitScale(reminding.currency)))
              : ''
          }
          onClose={() => setReminding(null)}
        />
      ) : null}

      {creating ? (
        <LoanEditor
          space={space}
          loans={loans}
          currency={dc}
          today={today}
          names={names}
          onClose={() => setCreating(false)}
        />
      ) : null}
      {editing ? (
        <LoanEditor
          space={space}
          loans={loans}
          loan={editing}
          left={leftOf(editing)}
          currency={dc}
          today={today}
          names={names}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {paying ? (
        <PaymentSheet space={space} loan={paying} today={today} onClose={() => setPaying(null)} />
      ) : null}
      {shareLoanTarget && !space ? (
        <ShareLoanSheet
          loans={loans}
          loan={shareLoanTarget}
          onClose={() => {
            setSharing(null);
            setShareDismissed(true);
          }}
        />
      ) : null}
    </>
  );

  // A household's loans keep their plain back header; Personal's are the Plan tab.
  if (space)
    return (
      <Screen edges={[]}>
        <PlainHeader
          title={t.personal.loans}
          subtitle={spaceName}
          collapse={collapse}
          trailing={
            loanHeaderAddVisible(sorted.length) ? (
              <CalmIconButton
                icon="add"
                label={t.personal.addLoan}
                onPress={() => setCreating(true)}
              />
            ) : undefined
          }
        />
        <ScrollView
          ref={collapseRef}
          scrollEventThrottle={16}
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: clearance,
            gap: theme.spacing.md,
          }}
          showsVerticalScrollIndicator={false}
        >
          <LargeTitle collapse={collapse} title={t.personal.loans} subtitle={spaceName} />
          {content}
        </ScrollView>
        {overlays}
      </Screen>
    );

  // Calm: the same quiet frame as Today (pill, bell, glow), not the scenic Plan tabs.
  if (calm)
    return (
      <CalmScreen>
        <CalmTodayHeader
          trailing={
            loanHeaderAddVisible(sorted.length) ? (
              <CalmIconButton
                icon="add"
                label={t.personal.addLoan}
                onPress={() => setCreating(true)}
              />
            ) : undefined
          }
        />
        {sorted.length === 0 ? (
          <ScrollView
            contentContainerStyle={{
              paddingHorizontal: theme.spacing.lg,
              paddingBottom: clearance,
              gap: theme.spacing.md,
            }}
          >
            <SerifText accessibilityRole="header" size={34}>
              {t.calmScreens.loansTitle}
            </SerifText>
            {content}
          </ScrollView>
        ) : (
          content
        )}
        {overlays}
      </CalmScreen>
    );

  return (
    <PlanningScreen
      value="loans"
      addLabel={t.personal.addLoan}
      onAdd={loanHeaderAddVisible(sorted.length) ? () => setCreating(true) : undefined}
      overlays={overlays}
    >
      {content}
    </PlanningScreen>
  );
}

/** The names dropdown grows from just under its field: 3% scale and a fade, from the top edge. */
const dropdownIn: EntryExitAnimationFunction = () => {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ scale: 0.97 }] },
    animations: {
      opacity: withTiming(1, { duration: 160, easing: EASE_OUT }),
      transform: [{ scale: withTiming(1, { duration: 160, easing: EASE_OUT }) }],
    },
  };
};

/** One chevron that turns over when the dropdown opens, rather than swapping glyphs. */
function DropChevron({ open, color }: { open: boolean; color: string }) {
  const reduce = useReducedMotion();
  const turn = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    turn.set(
      reduce ? (open ? 1 : 0) : withTiming(open ? 1 : 0, { duration: 180, easing: EASE_OUT }),
    );
  }, [open, reduce, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * 180}deg` }] }));
  return (
    <Animated.View style={style}>
      <Ionicons name="chevron-down" size={20} color={color} />
    </Animated.View>
  );
}

function loanMenuItems(
  loan: PersonalLoan,
  left: bigint,
  txns: readonly import('@waves/core').PersonalTxn[],
  t: ReturnType<typeof useStrings>['t'],
  confirm: ReturnType<typeof useDialog>['confirm'],
  upsert: ReturnType<typeof useRecordWrites>['upsert'],
  remove: ReturnType<typeof useRecordWrites>['remove'],
  unshare: ReturnType<typeof useUnshareLoan>,
  close: () => void,
  _locale: string,
  toast: ReturnType<typeof useToast>,
): OverflowMenuItem[] {
  const unlinkable = loan.synced ? canUnlink(loan, new Map([[loan.id, left]])) : false;
  const flip = (): void => {
    void upsert
      .mutateAsync({
        recordId: loan.id,
        recordKind: 'loan',
        data: encodeLoan({ ...loan, status: loanNextStatus(loan.status) }),
      })
      .then(close);
  };
  const items: OverflowMenuItem[] = [
    {
      icon: loan.status === 'closed' ? 'refresh-outline' : 'checkmark-done-outline',
      label: loan.status === 'closed' ? t.personal.reopenLoan : t.personal.markLoanClosed,
      section: 'state',
      onPress: flip,
    },
  ];
  if (loan.synced)
    items.push({
      icon: 'people-outline',
      label: t.personal.stopSharing,
      section: 'share',
      disabled: !unlinkable,
      hint: unlinkable ? undefined : t.personal.cannotStopSharing,
      onPress: () => {
        if (unlinkable)
          void unshare
            .mutateAsync(loan)
            .then(close, (caught) =>
              toast.show(friendlyError(caught, t.couldNotSave, 'loans.unshare'), 'negative'),
            );
      },
    });
  items.push({
    icon: 'trash-outline',
    label: t.common.delete,
    tone: 'danger',
    section: 'danger',
    onPress: () => {
      void confirm({
        title: t.common.delete,
        body: loan.synced
          ? `${t.personal.deleteLoanConfirm} ${unlinkable ? t.personal.deleteSharedBody : fill(t.personal.deleteSharedKept, { name: loan.counterpart })}`
          : t.personal.deleteLoanConfirm,
        confirmLabel: t.common.delete,
        tone: 'danger',
      }).then(async (ok) => {
        if (!ok) return;
        // Payments first, the loan last: a failure midway leaves the loan on screen to delete again.
        try {
          if (loan.synced && unlinkable) await unshare.mutateAsync(loan);
          for (const id of linkedPersonalTxnIds(txns, { loanId: loan.id }))
            await remove.mutateAsync(id);
          await remove.mutateAsync(loan.id);
        } catch (caught) {
          toast.show(friendlyError(caught, t.comments.couldNotDelete, 'loans.delete'), 'negative');
        }
        close();
      });
    },
  });
  return items;
}

const ordinal = (n: number, locale: string): string => {
  if (!locale.startsWith('en')) return String(n);
  const rule = new Intl.PluralRules('en', { type: 'ordinal' }).select(n);
  return `${n}${({ one: 'st', two: 'nd', few: 'rd' } as Record<string, string>)[rule] ?? 'th'}`;
};

/** A field box that opens a short list under it. */
function Dropdown<T extends string>({
  icon,
  label,
  value,
  options,
  onPick,
  box,
  ink,
  accessibilityLabel,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onPick: (value: T) => void;
  box: object;
  ink: string;
  accessibilityLabel: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        style={box}
      >
        {icon ? <Ionicons name={icon} size={20} color={ink} /> : null}
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, color: ink }}>
          {label}
        </Text>
        <DropChevron open={open} color={ink} />
      </Pressable>
      {open ? (
        <ListCard>
          {options.map((o, index) => (
            <ListItem
              key={o.value}
              divider={index > 0}
              title={o.label}
              tint={o.value === value}
              onPress={() => {
                onPick(o.value);
                setOpen(false);
              }}
            />
          ))}
        </ListCard>
      ) : null}
    </View>
  );
}

function LoanEditor({
  space,
  loans,
  loan,
  left,
  currency,
  today,
  names,
  onClose,
}: {
  space?: string;
  loans: readonly PersonalLoan[];
  loan?: PersonalLoan;
  /** What is still outstanding (shared loans: the group balance). */
  left?: bigint;
  currency: string;
  today: string;
  /** People earlier loans were with, offered under the "With" field. */
  names: readonly string[];
  onClose: () => void;
}) {
  const theme = useTheme();
  const { height: windowHeight, fontScale } = useWindowDimensions();
  const { t, locale } = useStrings();
  const lt = t.loanTerms;
  const { dark, ink, muted, accent, lavender } = useLoanInks();
  const [namesOpen, setNamesOpen] = useState(false);
  const [pickedCurrency, setPickedCurrency] = useState(currency);
  const [pickingCurrency, setPickingCurrency] = useState(false);
  const reduce = useReducedMotion();
  const { upsert } = useRecordWrites(space);
  const { txns } = usePersonalLedger(space);
  const payments = loan ? txns.filter((x) => x.loanId === loan.id).slice(0, 5) : [];
  const shareLoan = useShareLoan(loans);
  const [alsoShare, setAlsoShare] = useState(false);
  const [contact, setContact] = useState<PickedContact | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A shared loan's amount, side and person are the debt in the group: editing
  // them here would quietly disagree with what the other person sees.
  const locked = Boolean(loan?.synced);
  const [direction, setDirection] = useState<LoanDirection>(loan?.direction ?? 'borrowed');
  const [counterpart, setCounterpart] = useState(loan?.counterpart ?? '');
  const [principal, setPrincipal] = useState<bigint>(loan?.principal ?? 0n);
  const [emiOverride, setEmiOverride] = useState<bigint | null>(() => {
    const amount = loanPaymentDefaults({ carried: loan?.carried }).amount;
    try {
      return amount ? BigInt(amount) : null;
    } catch {
      return null;
    }
  });
  const [note, setNote] = useState(loan?.note ?? '');
  const [startDate, setStartDate] = useState(loan?.startDate ?? today);
  const [showDate, setShowDate] = useState(false);
  // EMI loans (a bank's) carry terms; one-time loans (a friend's) are the plain ledger.
  const [emiMode, setEmiMode] = useState(loan ? loan.kind === 'bank' : true);
  const [rateText, setRateText] = useState(loan?.rateBps ? String(loan.rateBps / 100) : '');
  const [tenureYears, setTenureYears] = useState(
    Boolean(loan?.tenureMonths && loan.tenureMonths % 12 === 0),
  );
  const [tenureText, setTenureText] = useState(
    loan?.tenureMonths ? String(tenureYears ? loan.tenureMonths / 12 : loan.tenureMonths) : '',
  );
  const [frequency, setFrequency] = useState<LoanFrequency>(loan?.frequency ?? 'monthly');
  const [loanType, setLoanType] = useState<LoanKind | undefined>(loan?.loanType);
  const [interestType, setInterestType] = useState<InterestType>(loan?.interestType ?? 'reducing');
  const [autoDebit, setAutoDebit] = useState(loan?.autoDebit ?? '');
  const [remind, setRemind] = useState(loan ? loan.remindDays !== undefined : true);
  const [remindEarly, setRemindEarly] = useState(loan?.remindDays === 2);
  const [dueDate, setDueDate] = useState(loan?.dueDate ?? '');
  const [showDue, setShowDue] = useState(false);
  const [more, setMore] = useState(false);
  const [bullet, setBullet] = useState(loan?.repayment === 'atEnd');
  const [coName, setCoName] = useState(loan?.coBorrower?.name ?? '');
  const [coShare, setCoShare] = useState(loan?.coBorrower ? String(loan.coBorrower.sharePct) : '');
  // Papers are kept on this phone under the loan's id; a loan not saved yet uses a draft key.
  const [draftKey] = useState(() => `loan-draft-${randomUUID()}`);
  const docKey = loan?.id ?? draftKey;
  const saved = useRef(false);
  useEffect(
    () => () => {
      if (!loan && !saved.current) void deleteAllDocs(draftKey);
    },
    [loan, draftKey],
  );

  const rateBps = Math.max(0, Math.round((parseFloat(rateText.replace(',', '.')) || 0) * 100));
  const tenureMonths = Math.round((parseFloat(tenureText) || 0) * (tenureYears ? 12 : 1));
  const isBullet = bullet && loanType === 'gold';
  const calc =
    emiMode && principal > 0n && tenureMonths > 0
      ? isBullet
        ? principal + (principal * BigInt(rateBps) * BigInt(tenureMonths) + 60000n) / 120000n
        : calcInstalment(principal, rateBps, tenureMonths, frequency, interestType)
      : 0n;
  const emi = emiOverride ?? calc;
  const endDate = tenureMonths > 0 ? addToDate(startDate, 'monthly', tenureMonths) : '';
  const dayLabel = ordinal(Number(startDate.slice(8, 10)) || 1, locale);

  const busy = upsert.isPending || shareLoan.isPending;
  const canSave =
    principal > 0n && counterpart.trim().length > 0 && (!emiMode || tenureMonths > 0) && !busy;

  const onSave = async (): Promise<void> => {
    if (!canSave) return;
    setError(null);
    const carried = { ...loan?.carried };
    // A one-time loan keeps whatever payment amount it already had.
    if (emiMode) {
      if (emi > 0n) carried.emiAmount = emi.toString();
      else delete carried.emiAmount;
    }
    const next = {
      carried: Object.keys(carried).length ? carried : undefined,
      direction,
      counterpart: locked ? (loan?.counterpart ?? '') : cleanCounterpart(counterpart),
      principal,
      currency: loan?.currency ?? pickedCurrency,
      note: note.trim() || null,
      startDate,
      status: loan?.status ?? 'active',
      synced: loan?.synced ?? null,
      ...(loanType ? { loanType } : {}),
      ...(loan?.events ? { events: loan.events } : {}),
      ...(emiMode && isBullet ? { repayment: 'atEnd' as const } : {}),
      ...(emiMode && coName.trim() && parseFloat(coShare) > 0
        ? {
            coBorrower: {
              name: coName.trim(),
              ...(loan?.coBorrower?.memberId ? { memberId: loan.coBorrower.memberId } : {}),
              sharePct: Math.min(100, parseFloat(coShare)),
            },
          }
        : {}),
      ...(rateBps > 0 ? { rateBps } : {}),
      ...(emiMode
        ? {
            kind: 'bank' as const,
            tenureMonths,
            frequency,
            ...(interestType === 'flat' ? { interestType } : {}),
            ...(autoDebit.trim() ? { autoDebit: autoDebit.trim() } : {}),
            ...(remind ? { remindDays: remindEarly ? 2 : 0 } : {}),
          }
        : dueDate
          ? { dueDate }
          : {}),
    };
    let wrote = false;
    try {
      const recordId = await upsert.mutateAsync({
        recordId: loan?.id,
        recordKind: 'loan',
        data: encodeLoan(next),
      });
      wrote = true;
      saved.current = true;
      if (!loan) await rekeyDocs(draftKey, recordId).catch(() => {});
      if (!loan && alsoShare) {
        await shareLoan.mutateAsync({
          loan: { ...next, id: recordId },
          person: { name: next.counterpart, email: contact?.email, phone: contact?.phone },
        });
      }
      onClose();
    } catch (caught) {
      setError(
        friendlyError(caught, wrote ? t.personal.shareFailed : t.couldNotSave, 'loans.save'),
      );
    }
  };

  const loanCurrency = loan?.currency ?? pickedCurrency;
  const others = names.filter((name) => name !== counterpart.trim());
  const fieldBox = {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: lavender,
  };
  const sym = (
    <>
      <Text style={{ fontSize: 22, fontWeight: '600', color: ink }}>
        {currencySymbol(loanCurrency, locale)}
      </Text>
      <View
        style={{ width: 1, height: 26, backgroundColor: dark ? theme.color.border : '#E0DCF3' }}
      />
    </>
  );
  // Two fields side by side leave each under 150dp: at a large font the labels and values
  // ("Instalment", "14th of every month") are cut, so the pairs stack one under the other.
  const stacked = fontScale > 1.15;
  const pair = {
    flexDirection: stacked ? ('column' as const) : ('row' as const),
    gap: theme.spacing.md,
  };
  const col = stacked ? { minWidth: 0, gap: 6 } : { flex: 1, minWidth: 0, gap: 6 };

  return (
    <>
      <Sheet visible onClose={onClose} padded={false} style={{ maxHeight: '92%', flexShrink: 1 }}>
        <View
          style={{
            paddingHorizontal: theme.spacing.xl,
            paddingTop: theme.spacing.md,
            paddingBottom: theme.spacing.sm,
          }}
        >
          <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
            <View
              style={{
                width: 48,
                height: 48,
                borderRadius: 16,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: lavender,
              }}
            >
              <Ionicons name="cash-outline" size={26} color={accent} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={{ fontSize: 24, fontWeight: '800', color: ink }} numberOfLines={1}>
                {loan ? t.personal.editLoan : lt.title}
              </Text>
              {!loan ? <Text style={{ fontSize: 14, color: muted }}>{lt.subtitle}</Text> : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.common.close}
              onPress={onClose}
              hitSlop={6}
            >
              <Ionicons name="close" size={24} color={ink} />
            </Pressable>
          </Row>
        </View>
        <ScrollView
          style={{ flexGrow: 0, flexShrink: 1, maxHeight: Math.round(windowHeight * 0.92) - 200 }}
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.xl,
            paddingBottom: theme.spacing.lg,
            gap: theme.spacing.md,
          }}
          keyboardShouldPersistTaps="handled"
        >
          {loan && emiMode ? <BankLoanDetail loan={loan} space={space} today={today} /> : null}
          <Row
            accessibilityRole="tablist"
            style={{ padding: 4, borderRadius: 26, backgroundColor: lavender, gap: 4 }}
          >
            {(
              [
                {
                  value: 'borrowed',
                  label: t.personal.borrowed,
                  icon: 'arrow-down-circle-outline',
                },
                { value: 'lent', label: t.personal.lent, icon: 'arrow-up-circle-outline' },
              ] as const
            ).map((tab) => {
              const on = tab.value === direction;
              return (
                <Pressable
                  hitSlop={{ top: 1, bottom: 1 }}
                  key={tab.value}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  disabled={locked}
                  onPress={() => setDirection(tab.value)}
                  style={{
                    opacity: locked && !on ? 0.4 : 1,
                    flex: 1,
                    minHeight: 42,
                    borderRadius: 21,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    backgroundColor: on ? accent : 'transparent',
                  }}
                >
                  <Ionicons name={tab.icon} size={20} color={on ? '#FFFFFF' : ink} />
                  <Text
                    style={{
                      fontSize: 15,
                      fontWeight: on ? '700' : '500',
                      color: on ? '#FFFFFF' : ink,
                    }}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </Row>

          <View style={pair}>
            <View style={col}>
              <FieldLabel>{t.personal.loanAmount}</FieldLabel>
              <View style={fieldBox} pointerEvents={locked ? 'none' : 'auto'}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={loanCurrency}
                  disabled={!!loan}
                  hitSlop={6}
                  onPress={() => setPickingCurrency(true)}
                >
                  <Text style={{ fontSize: 22, fontWeight: '600', color: ink }}>
                    {currencySymbol(loanCurrency, locale)}
                  </Text>
                </Pressable>
                <View
                  style={{
                    width: 1,
                    height: 26,
                    backgroundColor: dark ? theme.color.border : '#E0DCF3',
                  }}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <AmountField
                    currency={loanCurrency}
                    value={principal}
                    onChange={setPrincipal}
                    size="compact"
                    showSymbol={false}
                    align="start"
                  />
                </View>
              </View>
            </View>
            <View style={col}>
              <FieldLabel>{`${lt.rate} ${lt.optional}`}</FieldLabel>
              <View style={fieldBox}>
                <TextInput
                  value={rateText}
                  onChangeText={setRateText}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={theme.color.textFaint}
                  accessibilityLabel={lt.rate}
                  style={{ flex: 1, fontSize: 16, color: ink, paddingVertical: 12 }}
                />
                <Text style={{ fontSize: 16, color: muted }}>%</Text>
              </View>
            </View>
          </View>

          <View style={pair}>
            <View style={col}>
              <FieldLabel>{lt.repaymentType}</FieldLabel>
              <Row style={{ gap: 6 }}>
                {(
                  [
                    { value: true, label: lt.instalment },
                    { value: false, label: lt.oneTime },
                  ] as const
                ).map((o) => (
                  <Pressable
                    key={o.label}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: emiMode === o.value }}
                    onPress={() => setEmiMode(o.value)}
                    style={{ ...fieldBox, flex: 1, gap: 6, paddingHorizontal: 8 }}
                  >
                    <Ionicons
                      name={emiMode === o.value ? 'radio-button-on' : 'radio-button-off'}
                      size={20}
                      color={emiMode === o.value ? accent : muted}
                    />
                    <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, color: ink }}>
                      {o.label}
                    </Text>
                  </Pressable>
                ))}
              </Row>
            </View>
            {emiMode ? (
              <View style={col}>
                <FieldLabel>{lt.instalment}</FieldLabel>
                <View style={fieldBox} pointerEvents={locked ? 'none' : 'auto'}>
                  {sym}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AmountField
                      currency={loanCurrency}
                      value={emi}
                      onChange={(v) => setEmiOverride(v > 0n ? v : null)}
                      size="compact"
                      showSymbol={false}
                      align="start"
                    />
                  </View>
                </View>
              </View>
            ) : null}
          </View>
          {emiMode && emiOverride !== null && calc > 0n && emiOverride !== calc ? (
            <Text variant="caption" tone="muted">
              {fill(lt.differs, {
                amount: format(money(calc, loanCurrency as CurrencyCode), { locale }),
              })}
            </Text>
          ) : null}

          {/* The same `DetailRow` the expense and personal-entry forms state
            their date in, so a screen reader hears what the date is for. */}
          <View style={pair}>
            <View style={col}>
              <View style={{ borderRadius: 16, backgroundColor: lavender, paddingHorizontal: 12 }}>
                <DetailRow
                  icon="calendar-outline"
                  label={t.personal.startsOn}
                  value={formatLoanPaymentDate(startDate, locale)}
                  stacked
                  onPress={() => setShowDate(true)}
                />
              </View>
            </View>
            {emiMode ? (
              <View style={col}>
                <FieldLabel>{lt.repeats}</FieldLabel>
                <Dropdown
                  icon="calendar-outline"
                  label={fill(lt.repeatsOn[frequency], { day: dayLabel })}
                  value={frequency}
                  options={LOAN_FREQUENCIES.map((f) => ({
                    value: f,
                    label: fill(lt.repeatsOn[f], { day: dayLabel }),
                  }))}
                  onPick={setFrequency}
                  box={fieldBox}
                  ink={ink}
                  accessibilityLabel={lt.repeats}
                />
              </View>
            ) : (
              <View style={col}>
                <FieldLabel>{lt.dueDate}</FieldLabel>
                <View
                  style={{ borderRadius: 16, backgroundColor: lavender, paddingHorizontal: 12 }}
                >
                  <DetailRow
                    icon="calendar-outline"
                    label={dueDate ? formatLoanPaymentDate(dueDate, locale) : '—'}
                    value=""
                    onPress={() => setShowDue(true)}
                  />
                </View>
              </View>
            )}
          </View>
          <DatePickerBlock
            open={showDate}
            value={startDate}
            onChange={setStartDate}
            onClose={() => setShowDate(false)}
          />
          <DatePickerBlock
            open={showDue}
            value={dueDate || startDate}
            onChange={setDueDate}
            onClose={() => setShowDue(false)}
          />

          {emiMode ? (
            <View style={pair}>
              <View style={col}>
                <FieldLabel>{lt.tenure}</FieldLabel>
                <Row style={{ gap: 6, alignItems: 'flex-start' }}>
                  <View style={{ ...fieldBox, flex: 1, paddingHorizontal: 12 }}>
                    <TextInput
                      value={tenureText}
                      onChangeText={setTenureText}
                      keyboardType="number-pad"
                      accessibilityLabel={lt.tenure}
                      style={{ flex: 1, fontSize: 16, color: ink, paddingVertical: 12 }}
                    />
                  </View>
                  <Dropdown
                    label={tenureYears ? lt.years : lt.months}
                    value={tenureYears ? 'years' : 'months'}
                    options={[
                      { value: 'months', label: lt.months },
                      { value: 'years', label: lt.years },
                    ]}
                    onPick={(v) => setTenureYears(v === 'years')}
                    box={{ ...fieldBox, paddingHorizontal: 10, gap: 6 }}
                    ink={ink}
                    accessibilityLabel={lt.tenure}
                  />
                </Row>
              </View>
              <View style={col}>
                <FieldLabel>{lt.endDate}</FieldLabel>
                <View
                  accessible
                  accessibilityLabel={`${lt.endDate}. ${lt.endInfo}`}
                  style={{ ...fieldBox, backgroundColor: theme.color.brandSoft, gap: 8 }}
                >
                  <Ionicons name="calendar-outline" size={20} color={accent} />
                  <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, color: accent }}>
                    {endDate ? formatLoanPaymentDate(endDate, locale) : '—'}
                  </Text>
                  <Ionicons name="information-circle-outline" size={20} color={accent} />
                </View>
              </View>
            </View>
          ) : null}

          <FieldLabel>{emiMode ? lt.paymentTo : t.personal.counterpart}</FieldLabel>
          <View style={{ gap: 6 }}>
            <View style={fieldBox}>
              <Ionicons name="person-outline" size={20} color={muted} />
              <TextInput
                value={counterpart}
                editable={!locked}
                onChangeText={setCounterpart}
                placeholder={t.personal.counterpartPlaceholder}
                placeholderTextColor={theme.color.textFaint}
                accessibilityLabel={t.personal.counterpart}
                style={{ flex: 1, fontSize: 16, color: ink, paddingVertical: 12 }}
              />
              {/* Only a dropdown when there is somebody to offer: a chevron over
                an empty list would be a control that does nothing. */}
              {!locked ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t.personal.pickContact}
                  onPress={() => setPickerOpen(true)}
                  hitSlop={10}
                >
                  <Ionicons name="person-add-outline" size={20} color={ink} />
                </Pressable>
              ) : null}
              {others.length > 0 && !locked ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t.personal.pickName}
                  accessibilityState={{ expanded: namesOpen }}
                  onPress={() => setNamesOpen((open) => !open)}
                  hitSlop={10}
                >
                  <DropChevron open={namesOpen} color={ink} />
                </Pressable>
              ) : null}
            </View>
            {namesOpen && others.length > 0 ? (
              <Animated.View
                entering={reduce ? FadeIn.duration(160) : dropdownIn}
                exiting={FadeOut.duration(120)}
                style={{ transformOrigin: 'top' }}
              >
                <ListCard>
                  {others.map((name, index) => (
                    <ListItem
                      key={name}
                      divider={index > 0}
                      title={name}
                      onPress={() => {
                        setCounterpart(name);
                        setNamesOpen(false);
                      }}
                    />
                  ))}
                </ListCard>
              </Animated.View>
            ) : null}
          </View>

          <FieldLabel>{lt.purpose}</FieldLabel>
          {/* The shared note field, so the mic comes with it. The person the
            loan is with is handed to the recogniser: "lent to Ravi for the
            deposit" is exactly the sentence a general model turns into a name
            that was never said. */}
          <PersonalNoteField
            value={note}
            onChange={setNote}
            placeholder={lt.purposePlaceholder}
            accessibilityLabel={lt.purpose}
            hints={counterpart.trim() ? [counterpart.trim()] : undefined}
          />
          <ChipRow
            wrap
            variant="brand"
            value={(loanType ?? '') as string}
            onChange={(v) => {
              const kind = v as Exclude<LoanKind, 'other'>;
              if (loanType === kind) return setLoanType(undefined);
              setLoanType(kind);
              if (
                !note.trim() ||
                (loanType && note === lt.kinds[loanType as Exclude<LoanKind, 'other'>])
              )
                setNote(lt.kinds[kind]);
            }}
            options={LOAN_KINDS.filter((k) => k !== 'other').map((k) => ({
              value: k as string,
              label: lt.kinds[k as Exclude<LoanKind, 'other'>],
            }))}
          />

          {emiMode ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: more }}
                onPress={() => setMore((m) => !m)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}
              >
                <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: ink }}>
                  {lt.moreDetails}
                </Text>
                <DropChevron open={more} color={ink} />
              </Pressable>
              {more ? (
                <View style={{ gap: theme.spacing.md }}>
                  <FieldLabel>{lt.interestType}</FieldLabel>
                  <ChipRow
                    variant="brand"
                    value={interestType}
                    onChange={setInterestType}
                    options={[
                      { value: 'reducing' as const, label: lt.reducing },
                      { value: 'flat' as const, label: lt.flat },
                    ]}
                  />
                  {loanType === 'gold' ? (
                    <>
                      <FieldLabel>{lt.repayment}</FieldLabel>
                      <ChipRow
                        variant="brand"
                        value={bullet ? 'end' : 'emi'}
                        onChange={(v) => setBullet(v === 'end')}
                        options={[
                          { value: 'emi', label: lt.repayEmi },
                          { value: 'end', label: lt.repayEnd },
                        ]}
                      />
                    </>
                  ) : null}
                  <FieldLabel>{lt.coBorrower}</FieldLabel>
                  <Row style={{ gap: 6 }}>
                    <View style={{ ...fieldBox, flex: 2 }}>
                      <TextInput
                        value={coName}
                        onChangeText={setCoName}
                        accessibilityLabel={lt.coBorrower}
                        style={{ flex: 1, fontSize: 16, color: ink, paddingVertical: 12 }}
                      />
                    </View>
                    <View style={{ ...fieldBox, flex: 1 }}>
                      <TextInput
                        value={coShare}
                        onChangeText={setCoShare}
                        keyboardType="decimal-pad"
                        placeholder="%"
                        placeholderTextColor={theme.color.textFaint}
                        accessibilityLabel={lt.coShare}
                        style={{ flex: 1, fontSize: 16, color: ink, paddingVertical: 12 }}
                      />
                    </View>
                  </Row>
                  <FieldLabel>{lt.autoDebit}</FieldLabel>
                  <View style={fieldBox}>
                    <TextInput
                      value={autoDebit}
                      onChangeText={setAutoDebit}
                      accessibilityLabel={lt.autoDebit}
                      placeholderTextColor={theme.color.textFaint}
                      style={{ flex: 1, fontSize: 16, color: ink, paddingVertical: 12 }}
                    />
                  </View>
                  <FieldLabel>{lt.remindWhen}</FieldLabel>
                  <ChipRow
                    variant="brand"
                    value={remindEarly ? 'early' : 'day'}
                    onChange={(v) => setRemindEarly(v === 'early')}
                    options={[
                      { value: 'day', label: lt.onTheDay },
                      { value: 'early', label: lt.twoDays },
                    ]}
                  />
                </View>
              ) : null}
            </>
          ) : null}

          <LoanAttachments ownerId={docKey} tint={lavender} />

          {loan?.synced ? (
            <Row style={{ alignItems: 'center', gap: 6 }}>
              <Ionicons name="people-outline" size={16} color={accent} />
              <Text style={{ flex: 1, fontSize: 14, fontWeight: '600', color: accent }}>
                {fill(t.personal.visibleTo, { name: loan.counterpart })}
              </Text>
            </Row>
          ) : !space && !loan && counterpart.trim().length > 0 ? (
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: alsoShare }}
              onPress={() => setAlsoShare((on) => !on)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}
            >
              <Ionicons
                name={alsoShare ? 'checkbox' : 'square-outline'}
                size={22}
                color={alsoShare ? accent : muted}
              />
              <Text style={{ flex: 1, fontSize: 15, color: ink }}>
                {fill(t.personal.shareToggle, { name: cleanCounterpart(counterpart) })}
              </Text>
            </Pressable>
          ) : null}

          {emiMode ? (
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: remind }}
              onPress={() => setRemind((on) => !on)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}
            >
              <Ionicons
                name={remind ? 'checkbox' : 'square-outline'}
                size={22}
                color={remind ? accent : muted}
              />
              <Text style={{ flex: 1, fontSize: 15, color: ink }}>{lt.remindOn}</Text>
            </Pressable>
          ) : null}
          {payments.length > 0 ? (
            <View style={{ gap: theme.spacing.xs }}>
              <Text variant="caption" tone="muted">
                {t.personal.payments}
              </Text>
              <ListCard>
                {payments.map((p, index) => (
                  <ListItem
                    key={p.id}
                    divider={index > 0}
                    accessibilityLabel={`${formatLoanPaymentDate(p.date, locale)} ${format(money(p.amount, p.currency), { locale })}`}
                    onPress={() => {
                      // Leave first: a sheet left over the pushed screen has to be dismissed twice.
                      onClose();
                      router.push({ pathname: '/personal/entry', params: { id: p.id, space } });
                    }}
                    title={formatLoanPaymentDate(p.date, locale)}
                    amount={format(money(p.amount, p.currency), { locale, trimZeros: true })}
                  />
                ))}
              </ListCard>
            </View>
          ) : null}

          <LoanPersonPicker
            visible={pickerOpen}
            onClose={() => setPickerOpen(false)}
            onPick={(picked) => {
              setCounterpart(picked.name);
              setContact(picked);
            }}
          />
        </ScrollView>
        <View
          style={{
            paddingHorizontal: theme.spacing.xl,
            paddingTop: theme.spacing.sm,
            paddingBottom: theme.spacing.md,
            borderTopWidth: 1,
            borderTopColor: theme.color.border,
            gap: theme.spacing.sm,
          }}
        >
          {error ? (
            <Text variant="caption" style={{ color: theme.color.negative }}>
              {error}
            </Text>
          ) : null}
          <Button
            label={lt.save}
            icon={<Ionicons name="checkmark" size={20} color="#FFFFFF" />}
            fullWidth
            variant="brand"
            disabled={!canSave}
            onPress={() => void onSave()}
          />
        </View>
      </Sheet>
      {pickingCurrency ? (
        <CurrencySheet
          value={loanCurrency}
          onPick={(code) => {
            setPrincipal(
              amountInCurrency(principal, loanCurrency as CurrencyCode, code as CurrencyCode),
            );
            if (emiOverride !== null)
              setEmiOverride(
                amountInCurrency(emiOverride, loanCurrency as CurrencyCode, code as CurrencyCode),
              );
            setPickedCurrency(code);
            setPickingCurrency(false);
          }}
          onClose={() => setPickingCurrency(false)}
        />
      ) : null}
    </>
  );
}

/** A loan repayment: one amount, written as a linked entry into the space (or Personal). */
function PaymentSheet({
  space,
  loan,
  today,
  onClose,
}: {
  space?: string;
  loan: PersonalLoan;
  today: string;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const { upsert } = useRecordWrites(space);
  const [amount, setAmount] = useState<bigint>(() => {
    try {
      return BigInt(loanPaymentDefaults(loan).amount ?? 0);
    } catch {
      return 0n;
    }
  });
  const [error, setError] = useState<string | null>(null);
  const save = async (): Promise<void> => {
    setError(null);
    try {
      await upsert.mutateAsync({
        recordKind: 'txn',
        data: loanPaymentRecord(loan, amount, today),
      });
      onClose();
    } catch (caught) {
      setError(friendlyError(caught, t.couldNotSave, 'loans.payment'));
    }
  };
  return (
    <Sheet visible onClose={onClose}>
      <View style={{ gap: theme.spacing.md }}>
        <Text variant="heading">{t.personal.recordPayment}</Text>
        <AmountField currency={loan.currency as CurrencyCode} value={amount} onChange={setAmount} />
        {error ? (
          <Text variant="caption" tone="negative">
            {error}
          </Text>
        ) : null}
        <Button
          label={t.personal.save}
          fullWidth
          variant="brand"
          disabled={amount <= 0n || upsert.isPending}
          onPress={() => void save()}
        />
      </View>
    </Sheet>
  );
}

/**
 * Share an existing private loan with the person it is with: one tap, or pick
 * them from contacts first so a Waves account (matched on email or number) sees
 * it straight away.
 */
function ShareLoanSheet({
  loans,
  loan,
  onClose,
}: {
  loans: readonly PersonalLoan[];
  loan: PersonalLoan;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const { ink, muted } = useLoanInks();
  const shareLoan = useShareLoan(loans);
  const [contact, setContact] = useState<PickedContact | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = cleanCounterpart(contact?.name ?? loan.counterpart);

  const onShare = async (): Promise<void> => {
    setError(null);
    try {
      await shareLoan.mutateAsync({
        loan,
        person: { name, email: contact?.email, phone: contact?.phone },
      });
      onClose();
    } catch (caught) {
      setError(friendlyError(caught, t.personal.shareFailed, 'loans.share'));
    }
  };

  return (
    <Sheet visible onClose={onClose}>
      <View style={{ gap: theme.spacing.md }}>
        <Text style={{ fontSize: 20, fontWeight: '800', color: ink }}>{t.personal.shareTitle}</Text>
        <Text style={{ fontSize: 14, lineHeight: 20, color: muted }}>
          {fill(t.personal.shareBody, { name })}
        </Text>
        <Row style={{ alignItems: 'center', gap: 10 }}>
          <Ionicons name="person-outline" size={20} color={ink} />
          <View style={{ flex: 1 }}>
            <Text variant="micro" tone="muted">
              {t.personal.shareWho}
            </Text>
            <Text style={{ fontSize: 16, fontWeight: '600', color: ink }} numberOfLines={1}>
              {name}
            </Text>
          </View>
          <Button
            label={t.personal.pickContact}
            size="sm"
            variant="secondary"
            onPress={() => setPickerOpen(true)}
          />
        </Row>
        {error ? (
          <Text variant="caption" style={{ color: theme.color.negative }}>
            {error}
          </Text>
        ) : null}
        <Button
          label={t.personal.shareAction}
          fullWidth
          onPress={() => void onShare()}
          disabled={shareLoan.isPending}
        />
      </View>
      <LoanPersonPicker
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onPick={setContact}
      />
    </Sheet>
  );
}

/** The mockup's inks in the light theme; the theme's own in the dark. */
function useLoanInks() {
  const theme = useTheme();
  const dark = theme.scheme === 'dark';
  return {
    dark,
    ink: dark ? theme.color.text : SPEC_INK,
    muted: dark ? theme.color.textMuted : SPEC_MUTED,
    accent: dark ? theme.color.brand : SPEC_ACCENT,
    lavender: dark ? theme.color.surfaceMuted : '#F3F0FE',
  };
}

function FieldLabel({ children }: { children: string }) {
  const { ink } = useLoanInks();
  return (
    <Text style={{ fontSize: 15, fontWeight: '600', color: ink, marginTop: 4 }}>{children}</Text>
  );
}

/**
 * Behind the section shield: one unlock covers the Me tab and every room
 * under `personal/`, so arriving here from the ledger never asks again.
 */
export default function LoansScreen() {
  return (
    <PersonalGuard>
      <LoansScreenBody />
    </PersonalGuard>
  );
}
