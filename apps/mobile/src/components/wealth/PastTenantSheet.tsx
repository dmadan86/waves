/** Add a tenant who already left: name, rent, dates and deposit in one sheet. */
import { useState } from 'react';
import { View } from 'react-native';

import { settleDeposit, type CurrencyCode, type RentFrequency } from '@waves/core';
import { AmountField, Button, Row, Sheet, Text, Toggle, useTheme } from '@waves/ui';

import { DateAnswer, Pick, TextAnswer, useWealthMoney } from '@/components/wealth/parts';
import { fill, useStrings } from '@/i18n';
import {
  checkTenancyDates,
  type PastTenancyInput,
  type TenancyDateError,
  type TenancySpan,
} from '@/lib/wealthPlan';

const FREQS: readonly RentFrequency[] = ['weekly', 'fortnightly', 'monthly', 'quarterly', 'yearly'];

export type PastTenantForm = Omit<PastTenancyInput, 'propertyId' | 'propertyName' | 'currency'>;

export function PastTenantSheet({
  visible,
  currency,
  today,
  others,
  depositNoun,
  onClose,
  onSave,
}: {
  visible: boolean;
  currency: CurrencyCode;
  today: string;
  /** The other tenancies of this property, for the overlap check. */
  others: readonly TenancySpan[];
  depositNoun: string;
  onClose: () => void;
  onSave: (form: PastTenantForm) => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const w = t.wealth;
  const fmt = useWealthMoney();
  const [name, setName] = useState('');
  const [rent, setRent] = useState(0n);
  const [frequency, setFrequency] = useState<RentFrequency>('monthly');
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(today);
  const [deposit, setDeposit] = useState(0n);
  const [returned, setReturned] = useState<bigint | null>(null);
  const [mark, setMark] = useState(false);

  const problem: TenancyDateError | null =
    from && to ? checkTenancyDates({ from, to, today, others }) : null;
  const errorText: Record<TenancyDateError, string> = {
    missing: w.errMissing,
    order: w.errOrder,
    future: w.errFuture,
    overlap: w.errOverlap,
    beforeStart: w.errBeforeStart,
  };
  const split = settleDeposit(deposit, returned ?? deposit);
  const ready = name.trim() !== '' && rent > 0n && from !== null && to !== null && problem === null;

  return (
    <Sheet visible={visible} onClose={onClose} title={w.addPastTenant} closeLabel={t.common.close}>
      <View style={{ gap: theme.spacing.lg }}>
        <TextAnswer
          value={name}
          onChange={setName}
          placeholder={w.tenantNameQ}
          label={w.tenantNameQ}
        />
        <AmountField currency={currency} value={rent} onChange={setRent} />
        <Pick<RentFrequency>
          value={frequency}
          options={FREQS.map((f) => ({ value: f, label: w.frequencies[f] }))}
          onPick={setFrequency}
        />
        <Row style={{ gap: theme.spacing.md }}>
          <View style={{ flex: 1 }}>
            <DateAnswer
              label={w.fromDate}
              value={from}
              onChange={setFrom}
              clearLabel="-"
              max={today}
            />
          </View>
          <View style={{ flex: 1 }}>
            <DateAnswer label={w.toDate} value={to} onChange={setTo} max={today} />
          </View>
        </Row>
        {problem ? (
          <Text variant="caption" style={{ color: theme.color.negativeText }}>
            {errorText[problem]}
          </Text>
        ) : null}
        <Text variant="caption" tone="muted">
          {fill(w.depositQ, { term: depositNoun })}
        </Text>
        <AmountField
          currency={currency}
          value={deposit}
          onChange={(v) => {
            setDeposit(v);
            setReturned(null);
          }}
        />
        {deposit > 0n ? (
          <>
            <Text variant="caption">{w.returned}</Text>
            <AmountField currency={currency} value={split.returned} onChange={setReturned} />
            <Row style={{ justifyContent: 'space-between' }}>
              <Text variant="body">{w.kept}</Text>
              <Text variant="body" style={{ fontWeight: '700' }}>
                {fmt(split.kept, currency)}
              </Text>
            </Row>
          </>
        ) : null}
        <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
          <View style={{ flex: 1, gap: theme.spacing.xs }}>
            <Text variant="body" style={{ fontWeight: '600' }}>
              {w.markAllReceived}
            </Text>
            <Text variant="caption" tone="muted">
              {w.markAllReceivedHint}
            </Text>
          </View>
          <Toggle value={mark} onValueChange={setMark} accessibilityLabel={w.markAllReceived} />
        </Row>
        <Button
          fullWidth
          label={w.save}
          disabled={!ready}
          onPress={() => {
            if (!ready || !from || !to) return;
            onSave({
              name: name.trim(),
              rent,
              frequency,
              from,
              to,
              deposit,
              depositReturned: split.returned,
              markReceived: mark,
            });
            setName('');
            setRent(0n);
            setFrom(null);
            setDeposit(0n);
            setReturned(null);
            setMark(false);
          }}
        />
      </View>
    </Sheet>
  );
}
