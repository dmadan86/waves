/**
 * Home's period control: Day | Week | Month | Year, and under it "‹ <label ▾> ›". The arrows step
 * one period (never into the future); the label opens a picker sheet: a calendar for a day, a
 * calendar that picks a whole week, a 12-month grid with year arrows, or a year list.
 */

import { useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { Button, directionalIcon, iconSize, Row, Sheet, Text, useTheme } from '@waves/ui';

import { RangeCalendar } from '@/components/RangeCalendar';
import { SegmentedPills } from '@/components/standard';
import { fill, useStrings } from '@/i18n';
import { dayAt } from '@/lib/calendarGrid';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import {
  containsDay,
  isSelectable,
  periodLabel,
  periodOf,
  PERIOD_KINDS,
  shiftPeriod,
  type Period,
  type PeriodKind,
} from '@/lib/period';

const isoOf = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dateOf = (iso: string): Date =>
  dayAt(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));

export function PeriodSwitch({
  period,
  today,
  weekStart,
  onChange,
}: {
  period: Period;
  today: string;
  weekStart: number;
  onChange: (next: Period) => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const p = t.period;
  const [open, setOpen] = useState(false);

  const kindName = { day: p.day, week: p.week, month: p.month, year: p.year } as const;
  const unit = { day: p.unitDay, week: p.unitWeek, month: p.unitMonth, year: p.unitYear }[
    period.kind
  ];
  const prev = shiftPeriod(period, -1, weekStart);
  const next = shiftPeriod(period, 1, weekStart);
  const canNext = isSelectable(next, today);

  const setKind = (kind: PeriodKind): void => {
    // Keep what the person is looking at: today if it is inside, else the same period's start.
    const anchor = containsDay(period, today) ? today : period.from;
    onChange(periodOf(kind, anchor, weekStart));
  };

  const step = (
    disabled: boolean,
    label: string,
    icon: 'chevron-back' | 'chevron-forward',
    to: Period,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={() => onChange(to)}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.color.surface,
        opacity: disabled ? 0.35 : pressed ? 0.6 : 1,
      })}
    >
      <Ionicons name={directionalIcon(icon)} size={iconSize.sm} color={theme.color.brand} />
    </Pressable>
  );

  return (
    <View style={{ gap: theme.spacing.sm }}>
      <View accessibilityLabel={p.label}>
        <SegmentedPills
          filled
          value={period.kind}
          onChange={setKind}
          options={PERIOD_KINDS.map((k) => ({ value: k, label: kindName[k] }))}
        />
      </View>
      <Row style={{ alignItems: 'center', justifyContent: 'space-between' }}>
        {step(false, fill(p.prev, { unit }), 'chevron-back', prev)}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={periodLabel(period, locale, today, p.today)}
          accessibilityHint={
            { day: p.pickDay, week: p.pickWeek, month: p.pickMonth, year: p.pickYear }[period.kind]
          }
          onPress={() => setOpen(true)}
          hitSlop={{ top: 8, bottom: 8 }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}
        >
          <Text numberOfLines={1} style={{ fontWeight: '700', flexShrink: 1 }}>
            {periodLabel(period, locale, today, p.today)}
          </Text>
          <Ionicons
            name={open ? 'caret-up' : 'caret-down'}
            size={iconSize.xs}
            color={theme.color.text}
          />
        </Pressable>
        {step(!canNext, fill(p.next, { unit }), 'chevron-forward', next)}
      </Row>
      <PeriodPicker
        open={open}
        onClose={() => setOpen(false)}
        period={period}
        today={today}
        weekStart={weekStart}
        onChange={onChange}
      />
    </View>
  );
}

export function PeriodPicker({
  open,
  onClose,
  period,
  today,
  weekStart,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  period: Period;
  today: string;
  weekStart: number;
  onChange: (next: Period) => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const p = t.period;
  const title = { day: p.pickDay, week: p.pickWeek, month: p.pickMonth, year: p.pickYear }[
    period.kind
  ];
  const reset = { day: p.today, week: p.thisWeek, month: p.thisMonth, year: p.thisYear }[
    period.kind
  ];
  const current = periodOf(period.kind, today, weekStart);
  return (
    <Sheet visible={open} onClose={onClose} closeLabel={t.common.close} title={title}>
      <View style={{ gap: theme.spacing.md }}>
        {period.kind === 'day' || period.kind === 'week' ? (
          // Start and end both set, so every tap starts a fresh pick instead of closing a range.
          <RangeCalendar
            locale={locale}
            latest={dateOf(today)}
            start={dateOf(period.from)}
            end={dateOf(period.to)}
            onSelect={(start) => start && onChange(periodOf(period.kind, isoOf(start), weekStart))}
          />
        ) : period.kind === 'month' ? (
          <MonthGrid period={period} today={today} weekStart={weekStart} onChange={onChange} />
        ) : (
          <YearList period={period} today={today} weekStart={weekStart} onChange={onChange} />
        )}
        <Row style={{ gap: theme.spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Button
              label={reset}
              variant="secondary"
              fullWidth
              disabled={period.from === current.from}
              onPress={() => onChange(current)}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button label={p.done} fullWidth onPress={onClose} />
          </View>
        </Row>
      </View>
    </Sheet>
  );
}

function Cell({
  label,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        // Three to a row, whatever the width.
        flexBasis: '31%',
        flexGrow: 1,
        height: 44,
        borderRadius: theme.radius.md,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: selected ? theme.color.brand : theme.color.brandSoft,
        opacity: disabled ? 0.35 : 1,
      }}
    >
      <Text
        style={{
          fontWeight: '700',
          color: selected ? theme.color.onBrand : theme.color.text,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function MonthGrid({
  period,
  today,
  weekStart,
  onChange,
}: {
  period: Period;
  today: string;
  weekStart: number;
  onChange: (next: Period) => void;
}) {
  const theme = useTheme();
  const { locale } = useStrings();
  const selectedYear = Number(period.from.slice(0, 4));
  const [year, setYear] = useState(selectedYear);
  // A new selection in another year (This month, a step) brings the grid with it; paging stays free.
  const [seenYear, setSeenYear] = useState(selectedYear);
  if (seenYear !== selectedYear) {
    setSeenYear(selectedYear);
    setYear(selectedYear);
  }
  const thisYear = Number(today.slice(0, 4));
  const names = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) =>
        dateTimeFormat(locale, { month: 'short', timeZone: 'UTC' }).format(
          new Date(Date.UTC(2026, i, 1)),
        ),
      ),
    [locale],
  );
  const arrow = (to: number, icon: 'chevron-back' | 'chevron-forward', label: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: to > thisYear }}
      disabled={to > thisYear}
      hitSlop={10}
      onPress={() => setYear(to)}
      style={{ opacity: to > thisYear ? 0.35 : 1, padding: 6 }}
    >
      <Ionicons name={directionalIcon(icon)} size={iconSize.md} color={theme.color.text} />
    </Pressable>
  );
  const yearName = (y: number): string =>
    dateTimeFormat(locale, { year: 'numeric', timeZone: 'UTC' }).format(
      new Date(Date.UTC(y, 0, 1)),
    );
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Row style={{ alignItems: 'center', justifyContent: 'space-between' }}>
        {arrow(year - 1, 'chevron-back', yearName(year - 1))}
        <Text variant="subheading" style={{ fontWeight: '700' }}>
          {yearName(year)}
        </Text>
        {arrow(year + 1, 'chevron-forward', yearName(year + 1))}
      </Row>
      <Row style={{ flexWrap: 'wrap', gap: theme.spacing.sm }}>
        {names.map((name, i) => {
          const month = `${year}-${String(i + 1).padStart(2, '0')}`;
          const target = periodOf('month', `${month}-01`, weekStart);
          return (
            <Cell
              key={month}
              label={name}
              selected={period.from === target.from}
              disabled={!isSelectable(target, today)}
              onPress={() => onChange(target)}
            />
          );
        })}
      </Row>
    </View>
  );
}

function YearList({
  period,
  today,
  weekStart,
  onChange,
}: {
  period: Period;
  today: string;
  weekStart: number;
  onChange: (next: Period) => void;
}) {
  const theme = useTheme();
  const { locale } = useStrings();
  const thisYear = Number(today.slice(0, 4));
  // Ten years back from now; the ledger is personal and local, so there is nothing older to show.
  const years = Array.from({ length: 10 }, (_, i) => thisYear - 9 + i);
  return (
    <Row style={{ flexWrap: 'wrap', gap: theme.spacing.sm }}>
      {years.map((y) => {
        const target = periodOf('year', `${y}-01-01`, weekStart);
        return (
          <Cell
            key={y}
            label={dateTimeFormat(locale, { year: 'numeric', timeZone: 'UTC' }).format(
              new Date(Date.UTC(y, 0, 1)),
            )}
            selected={period.from === target.from}
            disabled={!isSelectable(target, today)}
            onPress={() => onChange(target)}
          />
        );
      })}
    </Row>
  );
}
