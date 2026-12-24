/**
 * One bill the preset list does not have: a name (prefilled from a picker tile), an amount, a day
 * and who pays. Saves a monthly repeating group expense, like the preset bills.
 */

import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';

import {
  deterministicId,
  fallbackCurrency,
  Frequency,
  nextDayOfMonth,
  type CurrencyCode,
} from '@waves/core';
import { AmountField, Button, Callout, Card, Row, Screen, Text, useTheme } from '@waves/ui';

import { Chip } from '@/components/household/HouseholdParts';
import { DayStepper } from '@/components/RepeatPicker';
import { PlainHeader } from '@/components/standard';
import { useCreateGroupRecurring } from '@/data/groupRecurring';
import { useGroup } from '@/data/hooks';
import { todayIso } from '@/data/personal';
import { displayName, isViewer } from '@/data/types';
import { useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { useBottomClearance } from '@/lib/clearance';
import { friendlyError } from '@/lib/errors';
import { router } from '@/lib/navigation';

export function CustomBillForm({
  groupId,
  description,
  category,
}: {
  groupId: string;
  description: string;
  category: string;
}) {
  const theme = useTheme();
  const clearance = useBottomClearance(theme.spacing.md);
  const { t } = useStrings();
  const viewerId = useViewerId();
  const { group, members } = useGroup(groupId);
  const create = useCreateGroupRecurring(groupId);
  const people = (members.data ?? []).filter((member) => member.left_at === null);
  const meId = people.find((member) => isViewer(member, viewerId))?.id ?? people[0]?.id ?? '';
  const currency = (group.data?.default_currency ?? fallbackCurrency()) as CurrencyCode;
  const [name, setName] = useState(description);
  const [amount, setAmount] = useState(0n);
  const [day, setDay] = useState(() => Number(todayIso().slice(8, 10)) || 1);
  const [payerId, setPayerId] = useState('');
  // One id per opening, so a retry after a dropped connection does not make a second bill.
  const [seed] = useState(() => `${Date.now()}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const payer = payerId || meId;
  const ready = name.trim().length > 0 && amount > 0n && Boolean(group.data) && !busy;

  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await create.mutateAsync({
        ruleId: deterministicId(`hhbill:${groupId}:custom:${seed}`),
        template: {
          description: name.trim(),
          category,
          currency,
          amount,
          splitParams: { kind: 'equal' },
          participants: people.map((member) => member.id),
          payers: { [payer]: amount },
        },
        when: {
          frequency: Frequency.Monthly,
          anchorDate: nextDayOfMonth(todayIso(), Math.min(day, 28)),
        },
      });
      router.back();
    } catch (caught) {
      setError(friendlyError(caught, t.couldNotSave, 'household.addBills'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={['bottom']}>
      <PlainHeader title={t.recurringPicker.addOwn} onBack={() => router.back()} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.md }}
        >
          <Card style={{ gap: theme.spacing.sm }}>
            <Text variant="caption" tone="muted">
              {t.recurringPicker.billName}
            </Text>
            <TextInput
              value={name}
              onChangeText={setName}
              maxLength={80}
              autoCapitalize="words"
              accessibilityLabel={t.recurringPicker.billName}
              placeholderTextColor={theme.color.textFaint}
              style={{
                borderWidth: 1,
                borderColor: theme.color.border,
                borderRadius: theme.radius.lg,
                paddingHorizontal: theme.spacing.md,
                paddingVertical: Platform.OS === 'ios' ? theme.spacing.md : theme.spacing.sm,
                fontSize: 16,
                color: theme.color.text,
                backgroundColor: theme.color.surface,
              }}
            />
            <AmountField currency={currency} value={amount} size="compact" onChange={setAmount} />
            <DayStepper label={t.hhome.pickDay} value={day} min={1} max={28} onChange={setDay} />
            {people.length > 1 ? (
              <View style={{ gap: theme.spacing.xs }}>
                <Text variant="caption" tone="muted">
                  {t.hhome.pickWho}
                </Text>
                <Row style={{ flexWrap: 'wrap', gap: theme.spacing.sm }}>
                  {people.map((member) => (
                    <Chip
                      key={member.id}
                      label={displayName(member, viewerId, null, t.misc.someone)}
                      selected={payer === member.id}
                      onPress={() => setPayerId(member.id)}
                    />
                  ))}
                </Row>
              </View>
            ) : null}
          </Card>
        </ScrollView>
        <View style={{ paddingHorizontal: theme.spacing.lg, paddingBottom: clearance, gap: 4 }}>
          {error ? <Callout tone="negative">{error}</Callout> : null}
          <Button label={t.common.save} disabled={!ready} onPress={() => void save()} />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
