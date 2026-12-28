/**
 * Goal creation, one screen: ready chips first (one tap fills name, icon and a date), then name,
 * amount, date and icon. A live line shows what it takes a month and a day. Everything is local.
 */

import { useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import {
  addPlanDays,
  formatMinorInput,
  parseMinorInput,
  sanitiseMinorInput,
  type Goal,
} from '@waves/core';
import { Button, ChipRow, iconSize, Row, Sheet, Text, useTheme } from '@waves/ui';

import { useWealthMoney } from '@/components/wealth/parts';
import { fill, useStrings } from '@/i18n';
import {
  chipDefaults,
  DEFAULT_GOAL_ICON,
  GOAL_CHIPS,
  GOAL_ICONS,
  daysBetween,
  monthsUntil,
  type GoalChipKey,
} from '@/lib/forecast/goalChips';

import { DateRow, TextField } from './fields';

export function GoalSheet({
  visible,
  goal,
  currency,
  today,
  onSave,
  onDelete,
  onClose,
}: {
  visible: boolean;
  /** Set to edit; null to add. */
  goal: Goal | null;
  currency: string;
  today: string;
  onSave: (goal: Goal) => void;
  onDelete?: (id: string) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const f = t.forecast;
  const fmt = useWealthMoney();
  const [name, setName] = useState(goal?.name ?? '');
  const [amountText, setAmountText] = useState(goal ? formatMinorInput(goal.target, currency) : '');
  const [savedText, setSavedText] = useState(
    goal && goal.saved > 0n ? formatMinorInput(goal.saved, currency) : '',
  );
  const [due, setDue] = useState<string | null>(goal?.dueDate ?? null);
  const [icon, setIcon] = useState<string>(goal?.icon ?? DEFAULT_GOAL_ICON);

  const target = parseMinorInput(amountText, currency);
  const saved = parseMinorInput(savedText, currency);
  const dueOk = due !== null && due > today;
  // A goal whose day has passed can still be renamed or have its savings updated.
  const dateKept = goal !== null && due === goal.dueDate;
  const canSave = name.trim().length > 0 && target > 0n && (dueOk || dateKept);

  const live = useMemo(() => {
    if (target <= 0n || !dueOk || !due) return null;
    const remaining = target > saved ? target - saved : 0n;
    const months = BigInt(monthsUntil(today, due));
    const days = BigInt(Math.max(1, daysBetween(today, due)));
    return {
      perMonth: (remaining + months - 1n) / months,
      perDay: (remaining + days - 1n) / days,
    };
  }, [target, saved, due, dueOk, today]);

  const pick = (key: GoalChipKey) => {
    const d = chipDefaults(key, today, f.chips[key]);
    setName(d.name);
    setIcon(d.icon);
    setDue(d.dueDate);
  };

  const save = () => {
    if (!canSave || !due) return;
    onSave({
      id: goal?.id ?? `goal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      name: name.trim(),
      currency: currency,
      target,
      dueDate: due,
      saved,
      startFrom: goal?.startFrom ?? null,
      priority: goal?.priority ?? null,
      icon,
    });
  };

  return (
    <Sheet visible={visible} onClose={onClose} closeLabel={t.common.close}>
      <View style={{ gap: theme.spacing.md }}>
        <Text variant="title">{goal ? f.goal.editTitle : f.goal.addTitle}</Text>
        {!goal ? (
          <View accessibilityLabel={f.goal.chips}>
            <ChipRow<GoalChipKey | ''>
              value=""
              onChange={(k) => k && pick(k)}
              variant="brand"
              onCard
              options={GOAL_CHIPS.map((c) => ({ value: c.key, label: f.chips[c.key] }))}
            />
          </View>
        ) : null}
        <TextField
          testID="goal-name"
          label={f.goal.name}
          value={name}
          onChangeText={setName}
          maxLength={40}
        />
        <TextField
          testID="goal-amount"
          label={f.goal.amount}
          value={amountText}
          onChangeText={(v) => setAmountText(sanitiseMinorInput(v, currency))}
          keyboardType="decimal-pad"
        />
        <TextField
          testID="goal-saved"
          label={t.recurringPay.goals.saved}
          value={savedText}
          onChangeText={(v) => setSavedText(sanitiseMinorInput(v, currency))}
          keyboardType="decimal-pad"
        />
        <DateRow
          testID="goal-date"
          label={f.goal.date}
          value={due}
          locale={locale}
          minimum={addPlanDays(today, 1)}
          onChange={setDue}
        />
        <Row style={{ gap: theme.spacing.sm, flexWrap: 'wrap' }} accessibilityLabel={f.goal.icon}>
          {GOAL_ICONS.map((name) => (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityState={{ selected: icon === name }}
              accessibilityLabel={`${f.goal.icon} ${name.replace('-outline', '')}`}
              onPress={() => setIcon(name)}
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: icon === name ? theme.color.brand : theme.color.surfaceMuted,
              }}
            >
              <Ionicons
                name={name as keyof typeof Ionicons.glyphMap}
                size={iconSize.md}
                color={icon === name ? theme.color.onBrand : theme.color.textMuted}
              />
            </Pressable>
          ))}
        </Row>
        {live ? (
          <Text variant="caption" tone="muted" testID="goal-live">
            {fill(f.goal.live, {
              perMonth: fmt(live.perMonth, currency),
              perDay: fmt(live.perDay, currency),
            })}
          </Text>
        ) : due !== null && !dueOk ? (
          <Text variant="caption" tone="muted">
            {f.goal.needDate}
          </Text>
        ) : null}
        <Row style={{ gap: theme.spacing.sm }}>
          {goal && onDelete ? (
            <View style={{ flex: 1 }}>
              <Button
                label={f.goal.delete}
                variant="secondary"
                fullWidth
                onPress={() => onDelete(goal.id)}
              />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <Button
              testID="goal-save"
              label={goal ? t.common.save : f.goal.save}
              fullWidth
              disabled={!canSave}
              onPress={save}
            />
          </View>
        </Row>
      </View>
    </Sheet>
  );
}
