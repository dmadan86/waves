/**
 * What an instalment loan looks like now: the next instalment, what is left, how far along it is,
 * the debt-free date and a short schedule. An instalment counts as paid once a payment is recorded
 * against the loan (the same entries "Record payment" writes), so "Mark paid" just records one.
 */
import { useState } from 'react';
import { View } from 'react-native';

import {
  format,
  loanPaidCount,
  loanSchedule,
  loanSummary,
  loanTermsOf,
  money,
  type CurrencyCode,
  type PersonalLoan,
} from '@waves/core';
import { Button, Text, useTheme } from '@waves/ui';

import { ListCard, ListItem } from '@/components/standard';
import { usePersonalLedger } from '@/data/personal';
import { useRecordWrites } from '@/data/personalWealth';
import { useStrings, fill } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { formatLoanPaymentDate, loanPaymentRecord } from '@/lib/loanPayment';

const SHOWN = 6;

export function BankLoanDetail({
  loan,
  space,
  today,
}: {
  loan: PersonalLoan;
  space?: string;
  today: string;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const lt = t.loanTerms;
  const { txns } = usePersonalLedger(space);
  const { upsert } = useRecordWrites(space);
  const [error, setError] = useState<string | null>(null);
  const terms = loanTermsOf(loan);
  if (!terms) return null;
  const paid = loanPaidCount(loan.id, txns);
  const rows = loanSchedule(loan.principal, terms);
  const sum = loanSummary(loan.principal, terms, paid);
  const fmt = (n: bigint) =>
    format(money(n, loan.currency as CurrencyCode), { locale, trimZeros: true });
  const date = (d: string) => formatLoanPaymentDate(d, locale);
  const pct =
    loan.principal > 0n ? Number(((loan.principal - sum.balance) * 100n) / loan.principal) : 0;
  const upcoming = rows.slice(paid, paid + SHOWN);
  const last = rows[rows.length - 1];

  const markPaid = async (amount: bigint): Promise<void> => {
    setError(null);
    try {
      await upsert.mutateAsync({
        recordKind: 'txn',
        data: loanPaymentRecord(loan, amount, today),
      });
    } catch (caught) {
      setError(friendlyError(caught, t.couldNotSave, 'loans.markPaid'));
    }
  };

  return (
    <View style={{ gap: theme.spacing.sm }}>
      <ListCard>
        <ListItem title={lt.instalment} amount={fmt(sum.instalment)} />
        {sum.next ? <ListItem divider title={lt.nextDue} amount={date(sum.next.date)} /> : null}
        <ListItem divider title={lt.balanceLeft} amount={fmt(sum.balance)} />
        <ListItem divider title={lt.instalmentsLeft} amount={String(sum.left)} />
        <ListItem divider title={lt.totalInterest} amount={fmt(sum.totalInterest)} />
        {last ? <ListItem divider title={lt.debtFree} amount={date(last.date)} /> : null}
      </ListCard>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={fill(lt.repaid, { pct })}
        style={{ gap: 4 }}
      >
        <View
          style={{
            height: 8,
            borderRadius: 4,
            overflow: 'hidden',
            backgroundColor: theme.color.surfaceMuted,
          }}
        >
          <View style={{ width: `${pct}%`, height: 8, backgroundColor: theme.color.brand }} />
        </View>
        <Text variant="micro" tone="muted">
          {fill(lt.repaid, { pct })}
        </Text>
      </View>
      {upcoming.length > 0 ? (
        <>
          <Text variant="caption" tone="muted">
            {lt.schedule}
          </Text>
          <ListCard>
            {upcoming.map((row, index) => (
              <ListItem
                key={row.n}
                divider={index > 0}
                title={date(row.date)}
                amount={fmt(row.payment)}
                trailing={
                  index === 0 ? (
                    <Button
                      label={lt.markPaid}
                      size="sm"
                      disabled={upsert.isPending}
                      onPress={() => void markPaid(row.payment)}
                    />
                  ) : undefined
                }
              />
            ))}
          </ListCard>
        </>
      ) : null}
      {error ? (
        <Text variant="caption" style={{ color: theme.color.negative }}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}
