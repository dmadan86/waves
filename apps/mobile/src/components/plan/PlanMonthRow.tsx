/** "‹ November 2026 ▾ ›": the month the Plan tabs share. The label opens Home's month picker. */

import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable } from 'react-native';

import { directionalIcon, iconSize, Row, Text, useTheme } from '@waves/ui';

import { PeriodPicker } from '@/components/personal/PeriodSwitch';
import { fill, useStrings } from '@/i18n';
import { periodLabel, shiftPeriod, type Period } from '@/lib/period';
import { rememberPlanMonth } from '@/lib/planMonth';

/** `monthsAhead`: how far forward the arrows go (0 = this month is the last). */
export function PlanMonthRow({
  period,
  today,
  monthsAhead,
  onChange,
}: {
  period: Period;
  today: string;
  monthsAhead: number;
  onChange: (next: Period) => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const [open, setOpen] = useState(false);
  const unit = t.period.unitMonth;
  const set = (p: Period): void => {
    rememberPlanMonth(p);
    onChange(p);
  };
  const last = shiftPeriod({ ...period, from: `${today.slice(0, 7)}-01` }, monthsAhead, 0);
  const next = shiftPeriod(period, 1, 0);
  const label = periodLabel(period, locale, today, t.period.today);
  const step = (
    disabled: boolean,
    name: string,
    icon: 'chevron-back' | 'chevron-forward',
    to: Period,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={() => set(to)}
      style={({ pressed }) => ({
        width: 32,
        height: 32,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.color.brandSoft,
        opacity: disabled ? 0.35 : pressed ? 0.6 : 1,
      })}
    >
      <Ionicons name={directionalIcon(icon)} size={iconSize.sm} color={theme.color.brand} />
    </Pressable>
  );
  return (
    <>
      <Row style={{ alignItems: 'center', justifyContent: 'space-between' }}>
        {step(false, fill(t.period.prev, { unit }), 'chevron-back', shiftPeriod(period, -1, 0))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={t.period.pickMonth}
          onPress={() => setOpen(true)}
          hitSlop={{ top: 8, bottom: 8 }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}
        >
          <Ionicons name="calendar-outline" size={iconSize.sm} color={theme.color.text} />
          <Text numberOfLines={1} style={{ fontWeight: '700', flexShrink: 1 }}>
            {label}
          </Text>
          <Ionicons
            name={open ? 'caret-up' : 'caret-down'}
            size={iconSize.xs}
            color={theme.color.text}
          />
        </Pressable>
        {step(next.from > last.from, fill(t.period.next, { unit }), 'chevron-forward', next)}
      </Row>
      <PeriodPicker
        open={open}
        onClose={() => setOpen(false)}
        period={period}
        today={today}
        weekStart={0}
        onChange={set}
      />
    </>
  );
}
