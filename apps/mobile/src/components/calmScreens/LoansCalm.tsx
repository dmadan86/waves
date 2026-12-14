/**
 * The body of the Loans screen, calm assistant-style (behind the `calm_screens` tester flag):
 * the serif title, what is left to repay, a few chips, the loans as ringed rows, and a dark
 * card that opens the existing payoff planner.
 *
 * It replaces only the list the screen draws. The screen keeps its header, state, sheets, ⋮
 * menu and writes, so every action the old cards had stays reachable (here through a row tap
 * and the row's ⋮). Figures come from the screen's own `leftOf`, nothing is read elsewhere.
 *
 * Each row's ⋮ opens the screen's own `OverflowMenu` (anchored on the button), not a menu drawn here.
 */

import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { format, loanTermsOf, money, type PersonalLoan, type PersonalTxn } from '@waves/core';
import { iconSize, Row, Text, useTheme } from '@waves/ui';

import { PayoffPlanner } from '@/components/personal/PayoffPlanner';
import { StandardCard } from '@/components/standard';
import { fill, plural, useStrings } from '@/i18n';
import { matchesLoanFilter, repaid, type LoanFilter } from '@/lib/loansSummary';

import { CapsuleButton, CapsuleChip, SerifText, useCalmAccent } from './CalmKit';

const RING = 40;
const STROKE = 4;

/** A progress ring with the percent in the middle; the one new shape in this screen. */
function Ring({ percent, label }: { percent: number; label: string }) {
  const theme = useTheme();
  const accent = useCalmAccent();
  const r = (RING - STROKE) / 2;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ width: RING, height: RING, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={RING} height={RING} style={{ position: 'absolute' }}>
        <Circle
          cx={RING / 2}
          cy={RING / 2}
          r={r}
          stroke={theme.color.border}
          strokeWidth={STROKE}
          fill="none"
        />
        <Circle
          cx={RING / 2}
          cy={RING / 2}
          r={r}
          stroke={accent}
          strokeWidth={STROKE}
          fill="none"
          strokeDasharray={`${(c * percent) / 100} ${c}`}
          strokeLinecap="round"
          rotation={-90}
          origin={`${RING / 2}, ${RING / 2}`}
        />
      </Svg>
      <Text variant="micro" style={{ fontWeight: '600' }}>
        {label}
      </Text>
    </View>
  );
}

export function LoansCalm({
  loans,
  txns,
  leftOf,
  filter,
  onFilter,
  counts,
  heroText,
  hidden,
  mask,
  currency,
  today,
  onOpen,
  onMenu,
  menuRef,
}: {
  /** Already sorted: open loans first. */
  loans: readonly PersonalLoan[];
  txns: readonly PersonalTxn[];
  leftOf: (loan: PersonalLoan) => bigint;
  filter: LoanFilter;
  onFilter: (value: LoanFilter) => void;
  counts: Record<LoanFilter, number>;
  /** What is left to repay, formatted, or the mask when amounts are hidden. */
  heroText: string;
  hidden: boolean;
  mask: string;
  currency: string;
  today: string;
  onOpen: (loan: PersonalLoan) => void;
  onMenu: (loan: PersonalLoan) => void;
  menuRef: (loan: PersonalLoan, node: View | null) => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const k = t.calmScreens;
  const [plan, setPlan] = useState(false);
  const show = (n: bigint, cur: string): string =>
    hidden ? mask : format(money(n, cur), { locale, trimZeros: true });

  // Instalments a month on open borrowed bank loans in the main currency.
  let monthly = 0n;
  let canPlan = false;
  for (const loan of loans) {
    if (loan.direction !== 'borrowed' || loan.status !== 'active' || loan.currency !== currency)
      continue;
    const terms = loanTermsOf(loan);
    if (!terms) continue;
    canPlan = true;
    if (!terms.bullet) monthly += terms.instalment;
  }

  const shown = loans.filter((loan) => matchesLoanFilter(loan.direction, filter));
  const filters: readonly (readonly [LoanFilter, string])[] = [
    ['all', plural(locale, counts.all, k.loansCount)],
    ['owe', t.personal.youOwe],
    ['owed', t.personal.youAreOwed],
  ];

  return (
    <>
      <View style={{ gap: theme.spacing.xs }}>
        <SerifText accessibilityRole="header" size={34} numberOfLines={1} adjustsFontSizeToFit>
          {k.loansTitle}
        </SerifText>
        <Text variant="caption" tone="muted">
          {k.leftToRepay}
        </Text>
        <SerifText size={44} numberOfLines={1} adjustsFontSizeToFit>
          {heroText}
        </SerifText>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          accessibilityLabel={t.personalHome.filterLabel}
          contentContainerStyle={{ gap: theme.spacing.xs, paddingTop: theme.spacing.xs }}
        >
          {filters.map(([value, label]) => (
            <CapsuleChip
              key={value}
              label={label}
              tone={filter === value ? 'accent' : 'muted'}
              onPress={() => onFilter(value)}
            />
          ))}
          {monthly > 0n ? (
            <CapsuleChip label={fill(k.paymentsMonth, { amount: show(monthly, currency) })} />
          ) : null}
        </ScrollView>
      </View>

      <StandardCard style={{ paddingVertical: 0 }}>
        {shown.map((loan, index) => {
          const left = leftOf(loan);
          const borrowed = loan.direction === 'borrowed';
          const settled = loan.status === 'closed' || left === 0n;
          const name =
            loan.counterpart || loan.lender || (borrowed ? t.personal.borrowed : t.personal.lent);
          const done = repaid(loan.principal, left);
          const terms = loan.rateBps && loan.tenureMonths ? loan : null;
          const sub = terms
            ? `${loan.rateBps! / 100}% · ${plural(locale, loan.tenureMonths!, k.termMonths)}`
            : `${borrowed ? t.personal.borrowed : t.personal.lent} · ${show(loan.principal, loan.currency)}`;
          return (
            <View
              key={loan.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                minHeight: 52,
                gap: theme.spacing.md,
                paddingVertical: theme.spacing.sm,
                borderTopWidth: index === 0 ? 0 : 1,
                borderTopColor: theme.color.border,
              }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${name}, ${settled ? t.personal.paidOff : t.personal.outstanding} ${show(left, loan.currency)}`}
                onPress={() => onOpen(loan)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.spacing.md,
                }}
              >
                <Ring
                  percent={hidden ? 0 : done.percent}
                  label={hidden ? '' : `${done.percent}%`}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ fontWeight: '600', fontSize: 15 }}>
                    {name}
                  </Text>
                  <Text variant="caption" tone="muted" numberOfLines={1}>
                    {sub}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontWeight: '600', fontSize: 14 }}>
                    {show(left, loan.currency)}
                  </Text>
                  <Text variant="micro" tone="muted">
                    {settled ? t.personal.paidOff : t.personal.outstanding}
                  </Text>
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.personalHome.toolMore}
                hitSlop={8}
                onPress={() => onMenu(loan)}
              >
                <View ref={(node) => menuRef(loan, node)} collapsable={false}>
                  <Ionicons
                    name="ellipsis-vertical"
                    size={iconSize.md}
                    color={theme.color.textMuted}
                  />
                </View>
              </Pressable>
            </View>
          );
        })}
      </StandardCard>

      {canPlan ? (
        <StandardCard
          style={{
            gap: theme.spacing.sm,
            backgroundColor: theme.color.selectedFill,
            borderColor: theme.color.selectedFill,
          }}
        >
          <Text style={{ color: theme.color.onSelectedFill, fontWeight: '600', fontSize: 15 }}>
            {k.extraTitle}
          </Text>
          <Text variant="caption" style={{ color: theme.color.textFaint }}>
            {k.extraBody}
          </Text>
          <Row>
            <CapsuleButton
              label={plan ? k.hidePlan : k.seePlan}
              variant="light"
              onPress={() => setPlan((x) => !x)}
            />
          </Row>
        </StandardCard>
      ) : null}
      {plan ? <PayoffPlanner loans={loans} txns={txns} currency={currency} today={today} /> : null}
    </>
  );
}
