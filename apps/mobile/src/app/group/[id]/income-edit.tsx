/**
 * Add or edit one income plan: whose it is, what it is, how much a month and
 * on which day. One screen, no steps. A plan only — it never moves a balance.
 */

import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { KeyboardAvoidingView, Pressable, ScrollView, TextInput, View } from 'react-native';

import { INCOME_KINDS, type CurrencyCode, type IncomeKind, fallbackCurrency } from '@waves/core';
import { AmountField, Button, Callout, Card, Row, Screen, Text, useTheme } from '@waves/ui';

import { AddFamilyMember, Chip } from '@/components/household/HouseholdParts';
import { PersonAvatar } from '@/components/PersonAvatar';
import { withScenicGroup } from '@/components/ScenicScope';
import { PlainHeader } from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { useDeleteIncome, useGroupIncome, useSetIncome } from '@/data/groupIncome';
import { useGroup } from '@/data/hooks';
import { displayName, isGhost, isViewer } from '@/data/types';
import { fill, useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { friendlyError } from '@/lib/errors';
import { useBottomClearance } from '@/lib/clearance';
import { router } from '@/lib/navigation';
import { ordinalDay } from '@/lib/ordinalDay';
import { useDialog } from '@/lib/dialog';

const KIND_LABEL = {
  salary: 'kindSalary',
  pension: 'kindPension',
  business: 'kindBusiness',
  rent: 'kindRent',
  other: 'kindOther',
} as const;

/** Paydays stop at 28 so every month has one. */
const PAYDAYS = Array.from({ length: 28 }, (_, index) => index + 1);

function IncomeEditForm() {
  const { id, plan: planId } = useLocalSearchParams<{ id: string; plan?: string }>();
  const groupId = id ?? '';
  const theme = useTheme();
  const clearance = useBottomClearance(theme.spacing.md);
  const { t, locale } = useStrings();
  const { confirm } = useDialog();
  const [collapseRef, collapse] = useCollapsingTitle();
  const h = t.hhome;
  const viewerId = useViewerId();
  const { group, members } = useGroup(groupId);
  const { plans } = useGroupIncome(groupId);
  const setIncome = useSetIncome(groupId);
  const remove = useDeleteIncome(groupId);
  const editing = plans.find((plan) => plan.id === planId) ?? null;
  const people = (members.data ?? []).filter((member) => member.left_at === null);
  const me = people.find((member) => isViewer(member, viewerId));
  const currency = (editing?.currency ??
    group.data?.default_currency ??
    fallbackCurrency()) as CurrencyCode;

  const [memberId, setMemberId] = useState<string | null>(editing?.memberId ?? me?.id ?? null);
  const [kind, setKind] = useState<IncomeKind>(editing?.kind ?? 'salary');
  const [label, setLabel] = useState(editing?.label ?? '');
  const [amount, setAmount] = useState<bigint>(editing?.amount ?? 0n);
  const [day, setDay] = useState(editing?.dayOfMonth ?? 1);
  const [error, setError] = useState<string | null>(null);
  const [pickingDay, setPickingDay] = useState(false);
  const paydayText = fill(h.paydayEvery, { day: ordinalDay(day, locale) });

  const finalLabel = label.trim() || h[KIND_LABEL[kind]];
  const valid = memberId !== null && amount > 0n && (!planId || editing !== null);

  const save = async (): Promise<void> => {
    if (!memberId || !valid) return;
    setError(null);
    try {
      await setIncome.mutateAsync({
        planId: editing?.id,
        memberId,
        label: finalLabel,
        kind,
        amount,
        currency,
        dayOfMonth: day,
      });
      router.back();
    } catch (caught) {
      setError(friendlyError(caught, t.couldNotSave, 'household.income.save'));
    }
  };

  const drop = async (): Promise<void> => {
    if (!editing) return;
    const ok = await confirm({
      title: h.removeIncome,
      confirmLabel: t.common.remove,
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await remove.mutateAsync(editing.id);
      router.back();
    } catch (caught) {
      setError(friendlyError(caught, t.couldNotSave, 'household.income.remove'));
    }
  };

  return (
    <Screen edges={['bottom']}>
      <PlainHeader title={editing ? h.incomeEditTitle : h.incomeNewTitle} collapse={collapse} />
      {/* The keyboard lifts the form and the pinned Save bar, as on Add vehicle, so the field being
          typed in stays in view. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          ref={collapseRef}
          scrollEventThrottle={16}
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: theme.spacing.lg,
            gap: theme.spacing.md,
          }}
          showsVerticalScrollIndicator={false}
        >
          <LargeTitle collapse={collapse} title={editing ? h.incomeEditTitle : h.incomeNewTitle} />
          <View style={{ gap: theme.spacing.xs }}>
            <Text variant="body" tone="muted">
              {h.amountQ}
            </Text>
            <AmountField
              currency={currency}
              value={amount}
              onChange={setAmount}
              label={h.amountQ}
              framed
              align="start"
              autoFocus={!editing}
            />
          </View>

          <Text variant="subheading" accessibilityRole="header">
            {h.whoQ}
          </Text>
          <Row style={{ flexWrap: 'wrap', gap: theme.spacing.sm }}>
            {people.map((member) => {
              const name = displayName(member, viewerId, null, t.misc.someone);
              const selected = memberId === member.id;
              return (
                <Chip
                  key={member.id}
                  label={name}
                  selected={selected}
                  onPress={() => setMemberId(member.id)}
                />
              );
            })}
          </Row>
          <AddFamilyMember groupId={groupId} onAdded={setMemberId} />

          <Text variant="subheading" accessibilityRole="header">
            {h.labelQ}
          </Text>
          <Row style={{ flexWrap: 'wrap', gap: theme.spacing.sm }}>
            {INCOME_KINDS.map((option) => (
              <Chip
                key={option}
                label={h[KIND_LABEL[option]]}
                selected={kind === option}
                onPress={() => setKind(option)}
              />
            ))}
          </Row>

          <Text variant="subheading" accessibilityRole="header">
            {h.incomeNameQ}
          </Text>
          <Card>
            <TextInput
              value={label}
              onChangeText={setLabel}
              placeholder={h[KIND_LABEL[kind]]}
              placeholderTextColor={theme.color.textFaint}
              accessibilityLabel={h.incomeNameQ}
              maxLength={40}
              style={{ fontSize: 16, color: theme.color.text, minHeight: 44 }}
            />
          </Card>

          <Text variant="subheading" accessibilityRole="header">
            {h.dayQ}
          </Text>
          <Card padded={false}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${h.dayQ}, ${paydayText}`}
              accessibilityState={{ expanded: pickingDay }}
              onPress={() => setPickingDay((open) => !open)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.spacing.md,
                padding: theme.spacing.md,
                minHeight: 52,
              }}
            >
              <Ionicons name="calendar-outline" size={22} color={theme.color.textMuted} />
              <Text variant="body" style={{ flex: 1 }}>
                {paydayText}
              </Text>
              <Ionicons
                name={pickingDay ? 'chevron-up' : 'chevron-forward'}
                size={18}
                color={theme.color.textMuted}
              />
            </Pressable>
            {pickingDay ? (
              <View
                // The grid opens below the fold, under the pinned Save: bring it into view.
                onLayout={() => collapseRef.current?.scrollToEnd({ animated: true })}
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  paddingHorizontal: theme.spacing.sm,
                  paddingBottom: theme.spacing.sm,
                }}
              >
                {PAYDAYS.map((option) => {
                  const selected = option === day;
                  return (
                    <Pressable
                      key={option}
                      accessibilityRole="button"
                      accessibilityLabel={fill(h.paydayEvery, { day: ordinalDay(option, locale) })}
                      accessibilityState={{ selected }}
                      onPress={() => {
                        setDay(option);
                        setPickingDay(false);
                      }}
                      style={{ width: `${100 / 7}%`, aspectRatio: 1, padding: 2 }}
                    >
                      <View
                        style={{
                          flex: 1,
                          borderRadius: 999,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: selected ? theme.color.brand : 'transparent',
                        }}
                      >
                        <Text
                          variant="body"
                          style={{ color: selected ? theme.color.onBrand : theme.color.text }}
                        >
                          {option}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </Card>

          <Text variant="caption" tone="muted">
            {h.incomeNote}
          </Text>
          {memberId && people.find((m) => m.id === memberId && isGhost(m)) ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
              <PersonAvatar
                name={displayName(
                  people.find((m) => m.id === memberId)!,
                  viewerId,
                  null,
                  '',
                )}
                ghost
                size={24}
              />
              <Text variant="caption" tone="muted" style={{ flex: 1 }}>
                {h.memberHint}
              </Text>
            </View>
          ) : null}
        </ScrollView>

        <View
          style={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: clearance,
            gap: theme.spacing.xs,
          }}
        >
          {error ? <Callout tone="negative">{error}</Callout> : null}
          <Button
            label={h.saveIncome}
            fullWidth
            disabled={!valid || setIncome.isPending}
            onPress={save}
          />
          {editing ? <Button label={h.removeIncome} variant="ghost" onPress={drop} /> : null}
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

/** Remount the form once the plan being edited has hydrated, so its fields seed from it and never save as a new plan. */
function IncomeEditScreen() {
  const { id, plan: planId } = useLocalSearchParams<{ id: string; plan?: string }>();
  const { plans } = useGroupIncome(id ?? '');
  const editing = plans.find((plan) => plan.id === planId);
  return <IncomeEditForm key={editing?.id ?? 'new'} />;
}

export default withScenicGroup(IncomeEditScreen);
