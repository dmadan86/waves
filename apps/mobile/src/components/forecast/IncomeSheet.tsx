/**
 * Income setup, one screen: pick how you get paid, then the one or two fields that shape needs.
 * A detected stream arrives pre-filled for confirmation. The sheet only builds the stream; the
 * caller stores it on this phone.
 */

import { useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { Pressable, View } from 'react-native';

import {
  addPlanDays,
  formatMinorInput,
  parseMinorInput,
  sanitiseMinorInput,
  type IncomeShape,
  type IncomeStream,
} from '@waves/core';
import { Button, ChipRow, Row, Sheet, Text, useTheme } from '@waves/ui';

import { useStrings } from '@/i18n';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import {
  DEFAULT_WORK_DAYS,
  firstOfNextMonth,
  formFromStream,
  formValid,
  streamFromForm,
  type IncomeForm,
} from '@/lib/forecast/incomeForm';

import { DateRow, TextField } from './fields';

const SHAPES: readonly IncomeShape[] = ['fixed', 'periodic', 'rental', 'daily', 'irregular'];
const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

export function IncomeSheet({
  visible,
  stream,
  currency,
  today,
  onSave,
  onRemove,
  onClose,
}: {
  visible: boolean;
  /** Set to edit or confirm a detected one; null to add. */
  stream: IncomeStream | null;
  currency: string;
  today: string;
  onSave: (stream: IncomeStream) => void;
  onRemove?: (id: string) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const f = t.forecast.income;
  const [freshId] = useState(() => randomUUID());
  const start: IncomeForm = stream
    ? formFromStream(stream)
    : {
        id: freshId,
        shape: 'fixed',
        name: '',
        amount: 0n,
        nextDate: firstOfNextMonth(today),
        everyMonths: 3,
        workDays: DEFAULT_WORK_DAYS,
        endDate: null,
      };
  const [shape, setShape] = useState<IncomeShape>(start.shape);
  const [name, setName] = useState(start.name);
  const [amountText, setAmountText] = useState(
    start.amount > 0n ? formatMinorInput(start.amount, currency) : '',
  );
  const [next, setNext] = useState<string | null>(start.nextDate);
  const [every, setEvery] = useState(String(start.everyMonths));
  const [days, setDays] = useState<readonly number[]>(start.workDays);
  const [end, setEnd] = useState<string | null>(start.endDate);

  const form: IncomeForm = {
    ...start,
    shape,
    name: name.trim() || f.shapes[shape],
    amount: parseMinorInput(amountText, currency),
    nextDate: next,
    everyMonths: Number(every) || 0,
    workDays: days,
    endDate: end,
  };
  const ok = formValid(form);
  const amountLabel =
    shape === 'daily' ? f.amountDaily : shape === 'irregular' ? f.amountIrregular : f.amount;
  const dated = shape === 'fixed' || shape === 'periodic' || shape === 'rental';

  return (
    <Sheet visible={visible} onClose={onClose} closeLabel={t.common.close}>
      <View style={{ gap: theme.spacing.md }}>
        <Text variant="title">{f.title}</Text>
        <View accessibilityLabel={f.shape}>
          <ChipRow<IncomeShape>
            value={shape}
            onChange={setShape}
            variant="brand"
            onCard
            wrap
            options={SHAPES.map((s) => ({ value: s, label: f.shapes[s] }))}
          />
        </View>
        <TextField label={f.name} value={name} onChangeText={setName} maxLength={40} />
        <TextField
          testID="income-amount"
          label={amountLabel}
          value={amountText}
          onChangeText={(v) => setAmountText(sanitiseMinorInput(v, currency))}
          keyboardType="decimal-pad"
        />
        {dated ? (
          <DateRow
            testID="income-date"
            label={f.nextDate}
            value={next}
            locale={locale}
            minimum={addPlanDays(today, -45)}
            onChange={setNext}
          />
        ) : null}
        {shape === 'periodic' ? (
          <TextField
            label={f.everyMonths}
            value={every}
            onChangeText={(v) => setEvery(v.replace(/\D/g, '').slice(0, 2))}
            keyboardType="number-pad"
          />
        ) : null}
        {shape === 'rental' ? (
          <DateRow label={f.endDate} value={end} locale={locale} onChange={setEnd} />
        ) : null}
        {shape === 'daily' ? (
          <Row style={{ gap: 6 }} accessibilityLabel={f.workDays}>
            {WEEKDAYS.map((d) => {
              const on = days.includes(d);
              return (
                <Pressable
                  key={d}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => setDays(on ? days.filter((x) => x !== d) : [...days, d])}
                  style={{
                    flex: 1,
                    height: 44,
                    borderRadius: theme.radius.lg,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: on ? theme.color.brand : theme.color.surfaceMuted,
                  }}
                >
                  <Text style={{ color: on ? theme.color.onBrand : theme.color.text }}>
                    {weekdayInitial(d, locale)}
                  </Text>
                </Pressable>
              );
            })}
          </Row>
        ) : null}
        <Row style={{ gap: theme.spacing.sm }}>
          {stream && onRemove && stream.source === 'declared' ? (
            <View style={{ flex: 1 }}>
              <Button
                label={f.remove}
                variant="secondary"
                fullWidth
                onPress={() => onRemove(stream.id)}
              />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <Button
              testID="income-save"
              label={f.save}
              fullWidth
              disabled={!ok}
              onPress={() => onSave(streamFromForm(form, currency))}
            />
          </View>
        </Row>
      </View>
    </Sheet>
  );
}

/** Monday-first weekday letter in the phone's language (2024-01-01 was a Monday). */
function weekdayInitial(d: number, locale: string): string {
  return dateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2024, 0, 1 + d)),
  );
}

export function CashSheet({
  visible,
  cash,
  currency,
  onSave,
  onClose,
}: {
  visible: boolean;
  cash: bigint | null;
  currency: string;
  onSave: (cash: bigint | null) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const f = t.forecast.income;
  const [text, setText] = useState(cash !== null ? formatMinorInput(cash, currency) : '');
  const value = parseMinorInput(text, currency);
  return (
    <Sheet visible={visible} onClose={onClose} closeLabel={t.common.close}>
      <View style={{ gap: theme.spacing.md }}>
        <Text variant="title">{f.cashTitle}</Text>
        <Text tone="muted">{f.cashBody}</Text>
        <TextField
          testID="cash-amount"
          label={f.cashTitle}
          value={text}
          onChangeText={(v) => setText(sanitiseMinorInput(v, currency))}
          keyboardType="decimal-pad"
        />
        <Row style={{ gap: theme.spacing.sm }}>
          {cash !== null ? (
            <View style={{ flex: 1 }}>
              <Button
                label={f.cashClear}
                variant="secondary"
                fullWidth
                onPress={() => onSave(null)}
              />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <Button
              testID="cash-save"
              label={f.cashSave}
              fullWidth
              disabled={text.trim() === ''}
              onPress={() => onSave(value)}
            />
          </View>
        </Row>
      </View>
    </Sheet>
  );
}
