/**
 * A spoken or typed Personal expense, confirmed in the chat. Nothing is saved
 * until the person taps Save; when the amount may have been mis-heard the card
 * asks "Was it A, B or C?" first and Save stays off until one is picked. The
 * entry is written the way the voice screen writes a "just me" expense.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { TextInput, View } from 'react-native';

import {
  encodeTxn,
  format as formatMoney,
  guessCategory,
  minorUnitScale,
  money,
  parseMinorInput,
  type CurrencyCode,
} from '@waves/core';
import { Button, iconSize, Text, useTheme } from '@waves/ui';

import {
  usePersonalLedger,
  useDeletePersonalRecord,
  useUpsertPersonalRecord,
} from '@/data/personal';
import { fill, useStrings } from '@/i18n';
import { alternativesFor } from '@/lib/ask/heardAlternatives';
import { randomUUID } from 'expo-crypto';
import { useDefaultCurrency } from '@/lib/currency';
import { todayIso } from '@/lib/expenseForm';
import { parseVoiceExpenses, toVoiceMinorUnits } from '@/lib/voiceExpense';
import { amountCandidates, medianMinor } from '@/lib/voice/amountCandidates';

type Step = 'review' | 'saving' | 'saved' | 'discarded' | 'undone';

/** Sentences saved from a card in this app run, so a restored card can say Saved, not Not saved. */
const savedHeard = new Set<string>();

export function AskExpenseCard({ heard, closed }: { heard: string; closed?: boolean }) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const s = t.askWaves;
  const dc = useDefaultCurrency();
  const ledger = usePersonalLedger();
  const upsert = useUpsertPersonalRecord();
  const remove = useDeletePersonalRecord();
  const [id] = useState(() => randomUUID());
  const [step, setStep] = useState<Step>('review');
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState(false);
  const [typed, setTyped] = useState('');

  const read = useMemo(() => {
    const item = parseVoiceExpenses(heard, []).items[0];
    if (!item) return null;
    const currency = (item.currency || dc) as CurrencyCode;
    const minorOf = (major: number): bigint => toVoiceMinorUnits(major, item.currency || currency);
    const amount = item.currency ? item.amountMinor : minorOf(item.amountMajor);
    const note = item.note.trim();
    const category = guessCategory(note);
    const alternativeAmounts = alternativesFor(heard)
      .map((alt) => parseVoiceExpenses(alt, []).items[0])
      .filter((alt): alt is NonNullable<typeof alt> => !!alt)
      .map((alt) =>
        alt.currency ? alt.amountMinor : toVoiceMinorUnits(alt.amountMajor, currency),
      );
    const usual = medianMinor(
      ledger.txns
        .filter(
          (x) =>
            x.kind === 'expense' &&
            x.currency === currency &&
            (category ? x.category === category : true),
        )
        .slice(0, 30)
        .map((x) => x.amount),
    );
    const options = amountCandidates({
      heard,
      amountMinor: amount,
      scale: minorUnitScale(currency),
      alternativeAmounts,
      typicalMinor: usual,
    });
    return { currency, amount, note, category, options };
  }, [heard, dc, ledger.txns]);

  const [picked, setPicked] = useState<bigint | null | undefined>(undefined);
  if (!read) return null;
  // A card from an earlier visit is history, never a live form to save from again.
  if (closed && step === 'review') {
    return <Text tone="muted">{savedHeard.has(heard) ? s.savedShort : s.discarded}</Text>;
  }
  if (step === 'discarded' || step === 'undone') {
    return (
      <Text tone="muted" accessibilityLiveRegion="polite">
        {step === 'undone' ? s.undone : s.discarded}
      </Text>
    );
  }
  const amount = picked !== undefined ? picked : read.options ? null : read.amount;
  const show = (minor: bigint): string =>
    formatMoney(money(minor, read.currency), { locale, trimZeros: true });
  const label = read.note || t.voice.anExpense;

  const save = async (): Promise<void> => {
    if (amount === null || step !== 'review') return;
    setStep('saving');
    setError(false);
    try {
      await upsert.mutateAsync({
        recordId: id,
        recordKind: 'txn',
        data: encodeTxn({
          kind: 'expense',
          amount,
          currency: read.currency,
          category: read.category,
          note: label,
          date: todayIso(),
          loanId: null,
          recurringId: null,
        }),
      });
      savedHeard.add(heard);
      setStep('saved');
    } catch {
      setError(true);
      setStep('review');
    }
  };

  if (step === 'saved' && amount !== null) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
        <Ionicons name="checkmark-circle" size={iconSize.lg} color={theme.color.brand} />
        <Text style={{ flex: 1 }}>
          {fill(s.savedLine, { amount: show(amount), date: s.today })}
        </Text>
        <Button
          label={s.undo}
          size="sm"
          variant="secondary"
          onPress={() => remove.mutate(id, { onSuccess: () => setStep('undone') })}
        />
      </View>
    );
  }

  return (
    <View style={{ gap: theme.spacing.sm }}>
      <View
        style={{ flexDirection: 'row', justifyContent: 'space-between', gap: theme.spacing.md }}
      >
        <Text style={{ fontWeight: '700', flexShrink: 1 }}>{label}</Text>
        <Text style={{ fontWeight: '700' }}>
          {amount !== null ? show(amount) : `${show(read.amount)}?`}
        </Text>
      </View>
      <Text variant="caption" tone="muted">
        {s.today}
      </Text>
      {read.options && amount === null ? (
        <View style={{ gap: theme.spacing.sm }}>
          <Text variant="caption" tone="muted">
            {fill(s.wasIt, {
              options: `${read.options.slice(0, -1).map(show).join(', ')} ${s.or} ${show(read.options[read.options.length - 1]!)}`,
            })}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
            {read.options.map((option) => (
              <Button
                key={String(option)}
                label={show(option)}
                size="sm"
                variant="secondary"
                onPress={() => setPicked(option)}
              />
            ))}
          </View>
        </View>
      ) : null}
      {editing ? (
        <TextInput
          value={typed}
          onChangeText={setTyped}
          autoFocus
          keyboardType="decimal-pad"
          placeholder={s.amountPlaceholder}
          placeholderTextColor={theme.color.textFaint}
          returnKeyType="done"
          onSubmitEditing={() => {
            try {
              const minor = parseMinorInput(typed, read.currency);
              if (minor > 0n) {
                setPicked(minor);
                setEditing(false);
              }
            } catch {
              // Not a number: the field stays open.
            }
          }}
          style={{
            height: 44,
            paddingHorizontal: theme.spacing.md,
            borderRadius: theme.radius.md,
            borderWidth: 1,
            borderColor: theme.color.border,
            color: theme.color.text,
          }}
        />
      ) : null}
      {error ? (
        <Text variant="caption" tone="negative">
          {s.couldNotSave}
        </Text>
      ) : null}
      <Button
        label={
          step === 'saving'
            ? s.saving
            : amount === null
              ? s.pickAmount
              : fill(s.save, { amount: show(amount) })
        }
        fullWidth
        disabled={amount === null || step === 'saving'}
        onPress={() => void save()}
      />
      <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
        <Button
          label={s.edit}
          size="sm"
          variant="ghost"
          onPress={() => setEditing((open) => !open)}
        />
        <Button label={s.discard} size="sm" variant="ghost" onPress={() => setStep('discarded')} />
      </View>
    </View>
  );
}
