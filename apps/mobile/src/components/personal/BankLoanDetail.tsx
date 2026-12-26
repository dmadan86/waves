/**
 * What an instalment loan looks like now: the next instalment, what is left, how far along it is,
 * the debt-free date and a short schedule. An instalment counts as paid once a payment is recorded
 * against the loan (the same entries "Record payment" writes), so "Mark paid" just records one.
 */
import { useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { TextInput, View } from 'react-native';

import {
  format,
  loanPaidCount,
  encodeLoan,
  loanScheduleWithEvents,
  loanTermsOf,
  type LoanEvent,
  money,
  type CurrencyCode,
  type PersonalLoan,
} from '@waves/core';
import { AmountField, Button, ChipRow, Row, Sheet, Text, useTheme } from '@waves/ui';

import { DetailRow } from '@/components/DetailRows';
import { DatePickerBlock } from '@/components/personal/DatePickerBlock';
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
  const [adding, setAdding] = useState<'prepay' | 'rate' | null>(null);
  const terms = loanTermsOf(loan);
  if (!terms) return null;
  const paid = loanPaidCount(loan.id, txns);
  const rows = loanScheduleWithEvents(loan.principal, terms, loan.events ?? []);
  const sum = {
    instalment: rows[paid]?.payment ?? terms.instalment,
    next: rows[paid] ?? null,
    balance: paid === 0 ? loan.principal : (rows[paid - 1]?.balance ?? 0n),
    left: Math.max(0, rows.length - paid),
    totalInterest: rows.reduce((a, r) => a + r.interest, 0n),
  };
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
      <Text variant="caption" tone="muted">
        {lt.timeline}
      </Text>
      {(loan.events ?? []).length > 0 ? (
        <ListCard>
          {(loan.events ?? []).map((e, index) => (
            <ListItem
              key={e.id}
              divider={index > 0}
              title={e.type === 'prepay' ? lt.prepaid : lt.rateChange}
              subtitle={date(e.date)}
              amount={e.type === 'prepay' ? fmt(e.amount) : `${e.rateBps / 100}%`}
            />
          ))}
        </ListCard>
      ) : null}
      <Row style={{ gap: theme.spacing.sm }}>
        <Button
          label={lt.prepay}
          size="sm"
          variant="secondary"
          onPress={() => setAdding('prepay')}
        />
        <Button
          label={lt.rateChange}
          size="sm"
          variant="secondary"
          onPress={() => setAdding('rate')}
        />
      </Row>
      {adding ? (
        <EventSheet
          loan={loan}
          space={space}
          today={today}
          type={adding}
          onClose={() => setAdding(null)}
        />
      ) : null}
      {error ? (
        <Text variant="caption" style={{ color: theme.color.negative }}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/** One prepayment or rate change, saved on the loan's own record. The schedule is recomputed from it. */
function EventSheet({
  loan,
  space,
  today,
  type,
  onClose,
}: {
  loan: PersonalLoan;
  space?: string;
  today: string;
  type: 'prepay' | 'rate';
  onClose: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const lt = t.loanTerms;
  const { upsert } = useRecordWrites(space);
  const [when, setWhen] = useState(today);
  const [showDate, setShowDate] = useState(false);
  const [amount, setAmount] = useState(0n);
  const [rateText, setRateText] = useState('');
  const [mode, setMode] = useState<'tenure' | 'emi' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rateBps = Math.round((parseFloat(rateText.replace(',', '.')) || 0) * 100);
  const valid = mode !== null && (type === 'prepay' ? amount > 0n : rateText.trim() !== '');
  const save = async (): Promise<void> => {
    if (!valid || mode === null) return;
    const base = { id: randomUUID(), date: when };
    const event: LoanEvent =
      type === 'prepay'
        ? { ...base, type, amount, mode }
        : { ...base, type, rateBps, mode: mode === 'emi' ? 'emi' : 'tenure' };
    try {
      await upsert.mutateAsync({
        recordId: loan.id,
        recordKind: 'loan',
        data: encodeLoan({ ...loan, events: [...(loan.events ?? []), event] }),
      });
      onClose();
    } catch (caught) {
      setError(friendlyError(caught, t.couldNotSave, 'loans.event'));
    }
  };
  return (
    <Sheet closeLabel={t.common.close} visible onClose={onClose}>
      <View style={{ gap: theme.spacing.md }}>
        <Text variant="heading">{type === 'prepay' ? lt.prepay : lt.rateChange}</Text>
        <DetailRow
          icon="calendar-outline"
          label={lt.date}
          value={formatLoanPaymentDate(when, locale)}
          onPress={() => setShowDate(true)}
        />
        <DatePickerBlock
          open={showDate}
          value={when}
          onChange={setWhen}
          onClose={() => setShowDate(false)}
        />
        {type === 'prepay' ? (
          <AmountField
            currency={loan.currency as CurrencyCode}
            value={amount}
            onChange={setAmount}
          />
        ) : (
          <TextInput
            value={rateText}
            onChangeText={setRateText}
            keyboardType="decimal-pad"
            placeholder={lt.newRate}
            placeholderTextColor={theme.color.textFaint}
            accessibilityLabel={lt.newRate}
            style={{ fontSize: 18, color: theme.color.text, paddingVertical: 12 }}
          />
        )}
        {/* Asked, never assumed: the two choices end up in different places. */}
        <Text variant="caption" tone="muted">
          {lt.whatChanges}
        </Text>
        <ChipRow
          variant="brand"
          value={mode ?? ('' as 'tenure')}
          onChange={setMode}
          options={[
            { value: 'tenure' as const, label: lt.modeTenure },
            { value: 'emi' as const, label: lt.modeEmi },
          ]}
        />
        {error ? (
          <Text variant="caption" style={{ color: theme.color.negative }}>
            {error}
          </Text>
        ) : null}
        <Button
          label={lt.save}
          fullWidth
          variant="brand"
          disabled={!valid || upsert.isPending}
          onPress={() => void save()}
        />
      </View>
    </Sheet>
  );
}
