/**
 * One goal: what to put aside, whether it fits, and the ways to close a gap. The wording is
 * "Short by X" with levers (trim, move the date, aim lower), never borrowing. Tap a lever to
 * see its maths.
 */

import { useState } from 'react';
import { View } from 'react-native';

import type { CurrencyCode, Lever } from '@waves/core';
import { Button, Row, Sheet, Text, useTheme } from '@waves/ui';

import { ListCard, ListItem } from '@/components/standard';
import { useWealthMoney } from '@/components/wealth/parts';
import { fill, useStrings } from '@/i18n';
import { showDate } from '@/lib/expenseDay';
import type { GoalRow } from '@/lib/forecast/viewModel';

export function GoalDetailSheet({
  goal,
  currency,
  onEdit,
  onClose,
}: {
  goal: GoalRow | null;
  currency: CurrencyCode;
  /** Declared goals only; a kid's plan is edited in Kids. */
  onEdit: (id: string) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const f = t.forecast;
  const fmt = useWealthMoney();
  const [open, setOpen] = useState<number | null>(null);

  const leverText = (lever: Lever): string => {
    switch (lever.kind) {
      case 'trim': {
        const first = lever.items[0];
        const named = lever.items.length === 1 && first?.category;
        return named
          ? fill(f.lever.trim, {
              amount: fmt(lever.savesPerMonth, currency),
              category: t.categories[first.category as keyof typeof t.categories] ?? first.category,
            })
          : fill(f.lever.trimOther, { amount: fmt(lever.savesPerMonth, currency) });
      }
      case 'moveDate':
        return fill(f.lever.moveDate, { date: showDate(lever.newDate, locale) });
      case 'lowerTarget':
        return fill(f.lever.lowerTarget, { amount: fmt(lever.newTarget, currency) });
    }
  };

  const status =
    goal?.status === 'done'
      ? f.goals.done
      : goal?.status === 'short'
        ? f.goals.short
        : goal?.status === 'tight'
          ? f.goals.tight
          : f.goals.onTrack;

  return (
    <Sheet
      visible={goal !== null}
      onClose={() => {
        setOpen(null);
        onClose();
      }}
      closeLabel={t.common.close}
    >
      {goal ? (
        <View style={{ gap: theme.spacing.md }} testID="goal-detail">
          <View style={{ gap: 2 }}>
            <Text variant="title">{goal.name}</Text>
            <Text tone="muted">
              {fill(f.goals.byDate, {
                amount: fmt(goal.target, currency),
                date: showDate(goal.dueDate, locale),
              })}
            </Text>
          </View>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={{ fontWeight: '600' }}>
              {fill(f.goals.perMonth, { amount: fmt(goal.perMonth, currency) })}
            </Text>
            <Text tone="muted">{fill(f.goals.perDay, { amount: fmt(goal.perDay, currency) })}</Text>
          </Row>
          <Text
            style={{
              fontWeight: '600',
              color:
                goal.status === 'onTrack' || goal.status === 'done'
                  ? theme.color.positive
                  : theme.color.warning,
            }}
          >
            {status}
            {goal.shortBy > 0n
              ? ` · ${fill(f.goals.shortBy, { amount: fmt(goal.shortBy, currency) })}`
              : ''}
          </Text>
          {goal.levers.length > 0 ? (
            <View style={{ gap: theme.spacing.sm }}>
              <Text variant="caption" tone="muted">
                {f.goals.ways}
              </Text>
              <ListCard>
                {goal.levers.map((lever, i) => (
                  <View key={`${lever.kind}-${i}`}>
                    <ListItem
                      divider={i > 0}
                      title={leverText(lever)}
                      titleLines={3}
                      chevron
                      onPress={() => setOpen(open === i ? null : i)}
                      accessibilityHint={f.goals.mathsTitle}
                    />
                    {open === i ? (
                      <View
                        style={{
                          paddingHorizontal: theme.spacing.md,
                          paddingBottom: theme.spacing.md,
                          gap: 4,
                        }}
                      >
                        {lever.explain.map((line, n) => (
                          <Text key={n} variant="caption" tone="muted">
                            {line}
                          </Text>
                        ))}
                        {lever.kind === 'trim' && lever.remainderPerMonth > 0n ? (
                          <Text variant="caption" tone="muted">
                            {fill(f.lever.stillOpen, {
                              amount: fmt(lever.remainderPerMonth, currency),
                            })}
                          </Text>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                ))}
              </ListCard>
            </View>
          ) : null}
          {!goal.fromKid ? (
            <Button
              label={t.common.edit}
              variant="secondary"
              fullWidth
              onPress={() => onEdit(goal.id)}
            />
          ) : (
            <Text variant="caption" tone="muted">
              {f.goals.fromKid}
            </Text>
          )}
        </View>
      ) : null}
    </Sheet>
  );
}
