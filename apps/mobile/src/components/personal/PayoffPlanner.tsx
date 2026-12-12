/**
 * Pay several bank loans off together: Snowball (smallest balance first) or Avalanche (highest
 * rate first), with an optional extra per month. Shows the debt-free date and the interest each
 * order costs. Worked out on the phone from the loans' balances; nothing is stored.
 */
import { useState } from 'react';
import { View } from 'react-native';

import {
  addToDate,
  format,
  loanPaidCount,
  loanScheduleWithEvents,
  loanTermsOf,
  money,
  payoffPlan,
  type CurrencyCode,
  type PayoffLoan,
  type PersonalLoan,
  type PersonalTxn,
} from '@waves/core';
import { AmountField, ChipRow, Text, useTheme } from '@waves/ui';

import { ListCard, ListItem } from '@/components/standard';
import { useStrings, fill } from '@/i18n';
import { formatLoanPaymentDate } from '@/lib/loanPayment';

type Strategy = 'snowball' | 'avalanche';

export function PayoffPlanner({
  loans,
  txns,
  currency,
  today,
}: {
  loans: readonly PersonalLoan[];
  txns: readonly PersonalTxn[];
  currency: string;
  today: string;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const lt = t.loanTerms;
  const [strategy, setStrategy] = useState<Strategy>('avalanche');
  const [extra, setExtra] = useState(0n);
  const mine: PayoffLoan[] = [];
  for (const loan of loans) {
    const terms = loanTermsOf(loan);
    if (!terms || loan.direction !== 'borrowed' || loan.status !== 'active') continue;
    if (loan.currency !== currency || terms.bullet) continue;
    const rows = loanScheduleWithEvents(loan.principal, terms, loan.events ?? []);
    const paid = loanPaidCount(loan.id, txns);
    const balance = paid === 0 ? loan.principal : (rows[paid - 1]?.balance ?? 0n);
    if (balance <= 0n) continue;
    mine.push({
      id: loan.id,
      balance,
      rateBps: terms.rateBps,
      instalment: rows[paid]?.payment ?? terms.instalment,
    });
  }
  if (mine.length < 2) return null;
  const plans = {
    snowball: payoffPlan(mine, extra, 'snowball'),
    avalanche: payoffPlan(mine, extra, 'avalanche'),
  };
  const plan = plans[strategy];
  const other = plans[strategy === 'snowball' ? 'avalanche' : 'snowball'];
  const fmt = (n: bigint) =>
    format(money(n, currency as CurrencyCode), { locale, trimZeros: true });
  const nameOf = (id: string) => loans.find((l) => l.id === id)?.counterpart ?? '';
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Text variant="caption" tone="muted">
        {lt.planner}
      </Text>
      <ChipRow
        variant="brand"
        value={strategy}
        onChange={setStrategy}
        options={[
          { value: 'avalanche' as const, label: lt.avalanche },
          { value: 'snowball' as const, label: lt.snowball },
        ]}
      />
      <Text variant="caption" tone="muted">
        {lt.extraMonthly}
      </Text>
      <AmountField currency={currency as CurrencyCode} value={extra} onChange={setExtra} />
      <ListCard>
        <ListItem
          title={lt.debtFree}
          subtitle={fill(lt.monthsCount, { n: plan.months })}
          amount={formatLoanPaymentDate(addToDate(today, 'monthly', plan.months), locale)}
        />
        <ListItem
          divider
          title={lt.totalInterest}
          amount={fmt(plan.totalInterest)}
          caption={
            other.totalInterest > plan.totalInterest
              ? `${lt.saves} -${fmt(other.totalInterest - plan.totalInterest)}`
              : undefined
          }
        />
        {plan.order.map((id, index) => (
          <ListItem key={id} divider title={`${index + 1}. ${nameOf(id)}`} />
        ))}
      </ListCard>
    </View>
  );
}
