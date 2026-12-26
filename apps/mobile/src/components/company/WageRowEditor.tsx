/**
 * The open part of one person's row on the Pay wages screen: how they are paid (Days / Hours /
 * Per piece / Fixed / Monthly), overtime, how much advance to take back, deductions, a round-off,
 * part payment and any earlier wages due. Everything past the first line is optional.
 */

import { Children } from 'react';
import { View, TextInput } from 'react-native';
import { fill, type UiStrings } from '@/i18n';
import { Chip, ChipRow, Text, useTheme } from '@waves/ui';
import { normaliseDecimalInput } from '@waves/core';

import type { WageMode, WageRow } from '@waves/core';

export function WageRowEditor({
  row,
  patch,
  t,
  dailyRateSet,
  maxRecovery,
  dueOutstanding,
  dueLabel,
  invalid,
  onSetDailyRate,
  onSavePay,
}: {
  row: WageRow;
  patch: (next: Partial<WageRow>) => void;
  /** `t.company`. */
  t: UiStrings['company'];
  dailyRateSet: boolean;
  /** Advance still to recover, already formatted; null when there is none. */
  maxRecovery: string | null;
  dueOutstanding: bigint;
  dueLabel: string;
  invalid: boolean;
  onSetDailyRate: () => void;
  /** Present when this row's pay differs from what is saved on the person. */
  onSavePay: (() => void) | null;
}) {
  const theme = useTheme();
  const field = (
    value: string,
    onChange: (text: string) => void,
    label: string,
    options: { numeric?: boolean; flex?: number; signed?: boolean; maxLength?: number } = {},
  ) => (
    <TextInput
      key={label}
      value={value}
      onChangeText={(text) =>
        onChange(
          options.numeric === false
            ? text
            : options.signed && /^[-−+]/.test(text)
              ? text[0] + normaliseDecimalInput(text.slice(1))
              : normaliseDecimalInput(text),
        )
      }
      keyboardType={options.numeric === false ? 'default' : 'decimal-pad'}
      placeholder={label}
      placeholderTextColor={theme.color.textFaint}
      accessibilityLabel={label}
      maxLength={options.maxLength}
      style={{
        flex: options.flex ?? 1,
        minWidth: 0,
        borderWidth: 1,
        borderColor: theme.color.border,
        borderRadius: theme.radius.lg,
        paddingHorizontal: theme.spacing.md,
        height: 40,
        fontSize: 16,
        color: theme.color.text,
        backgroundColor: theme.color.surface,
      }}
    />
  );
  const line = (...children: React.ReactNode[]) => keyedLine(undefined, ...children);
  // `toArray` gives each child a key, so React does not ask for one.
  const keyedLine = (key: string | undefined, ...children: React.ReactNode[]) => (
    <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
      {Children.toArray(children)}
    </View>
  );
  const modes: { value: WageMode; label: string }[] = [
    { value: 'days_rate', label: t.wagesDays },
    { value: 'hours_rate', label: t.wagesHours },
    { value: 'qty_rate', label: t.wagesPerPiece },
    { value: 'fixed_weekly', label: t.wagesFixedAmount },
    { value: 'fixed_monthly', label: t.wagesMonthly },
  ];
  return (
    <View style={{ gap: theme.spacing.sm }}>
      {/* Wrapped, not scrolled: in a card row the scroller jumped to the chosen type and cut
          the chip before it in half at the card's edge. Five short chips fit in two lines. */}
      <ChipRow onCard wrap options={modes} value={row.mode} onChange={(mode) => patch({ mode })} />
      {row.mode === 'days_rate'
        ? line(
            dailyRateSet ? null : <Chip label={t.setDailyRate} onCard onPress={onSetDailyRate} />,
            field(row.days, (days) => patch({ days }), t.wagesDays),
          )
        : row.mode === 'hours_rate'
          ? line(
              field(row.hours, (hours) => patch({ hours }), t.wagesHours),
              field(row.rate, (rate) => patch({ rate }), t.wagesRateField),
            )
          : row.mode === 'qty_rate'
            ? line(
                field(row.qty, (qty) => patch({ qty }), t.wagesQuantity),
                field(row.rate, (rate) => patch({ rate }), t.wagesRateField),
                field(row.unit, (unit) => patch({ unit }), t.wagesUnit, {
                  numeric: false,
                  flex: 1.4,
                  maxLength: 20,
                }),
              )
            : line(field(row.fixed, (fixed) => patch({ fixed }), t.wagesFixedAmount))}
      {line(
        field(row.otHours, (otHours) => patch({ otHours }), t.wagesOtHours),
        field(row.otRate, (otRate) => patch({ otRate }), t.wagesOtRate),
      )}
      {maxRecovery
        ? line(
            field(
              row.recovery,
              (recovery) => patch({ recovery }),
              fill(t.wagesRecovery, { max: maxRecovery }),
            ),
          )
        : null}
      {row.deductions.map((d, i) =>
        keyedLine(
          `deduction-${i}`,
          field(
            d.label,
            (label) =>
              patch({ deductions: row.deductions.map((x, j) => (j === i ? { ...x, label } : x)) }),
            t.wagesDeductionFor,
            { numeric: false, flex: 1.6, maxLength: 40 },
          ),
          field(
            d.amount,
            (amount) =>
              patch({
                deductions: row.deductions.map((x, j) => (j === i ? { ...x, amount } : x)),
              }),
            t.wagesDeductionAmount,
          ),
        ),
      )}
      {/* One per line: the labels are the placeholders, and side by side "Pay now (blank =
          all)" was cut off at half the card's width. */}
      {line(field(row.rounding, (rounding) => patch({ rounding }), t.wagesRound, { signed: true }))}
      {line(field(row.payNow, (payNow) => patch({ payNow }), t.wagesPayNow))}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
        {row.deductions.length < 5 ? (
          <Chip
            label={t.wagesAddDeduction}
            onCard
            repeatable
            onPress={() => patch({ deductions: [...row.deductions, { label: '', amount: '' }] })}
          />
        ) : null}
        {dueOutstanding > 0n ? (
          <Chip
            label={dueLabel}
            onCard
            repeatable
            selected={row.includeDue}
            onPress={() => patch({ includeDue: !row.includeDue })}
          />
        ) : null}
        {onSavePay ? <Chip label={t.wagesSavePay} onCard onPress={onSavePay} /> : null}
      </View>
      {invalid ? (
        <Text variant="caption" style={{ color: theme.color.negative }}>
          {t.wagesLineInvalid}
        </Text>
      ) : null}
    </View>
  );
}
