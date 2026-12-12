/** New Family reminder: one screen, saved together. Anyone can be asked to remember, including me. */

import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { REMINDER_CATEGORIES, type ReminderCategory, type ReminderRepeat } from '@waves/core';
import { Button, Callout, Chip, ChipRow, Screen, Text, useTheme } from '@waves/ui';

import { FieldLabel } from '@/components/company/EntryForm';
import { PersonalGuard } from '@/components/PersonalGuard';
import DateTimePicker from '@/components/standard/DatePicker';
import { PlainHeader } from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { DateAnswer, TextAnswer } from '@/components/wealth/parts';
import { useFamilyPeople, useReminderWrites } from '@/data/familyReminders';
import { localIsoDate } from '@/data/personal';
import { useSpaceName } from '@/data/personalWealth';
import { useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { friendlyError } from '@/lib/errors';
import { router } from '@/lib/navigation';

const REPEATS: readonly ReminderRepeat[] = ['none', 'daily', 'weekly', 'monthly'];
const pad = (n: number): string => String(n).padStart(2, '0');
/** The next full hour: a sensible first time that is never already past. */
const nextHour = (): Date => {
  const d = new Date(Date.now() + 3_600_000);
  d.setMinutes(0, 0, 0);
  return d;
};

function TimeAnswer({
  label,
  value,
  onChange,
}: {
  label: string;
  /** HH:mm */
  value: string;
  onChange: (hhmm: string) => void;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [h, m] = value.split(':').map(Number) as [number, number];
  const at = new Date(2000, 0, 1, h, m);
  return (
    <View style={{ gap: theme.spacing.xs }}>
      <Text variant="caption" tone="muted">
        {label}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        testID="reminder-time"
        onPress={() => setOpen(true)}
        style={{
          paddingVertical: 12,
          paddingHorizontal: theme.spacing.md,
          borderRadius: theme.radius.md,
          backgroundColor: theme.color.surfaceMuted,
        }}
      >
        <Text variant="body">{value}</Text>
      </Pressable>
      {open ? (
        <DateTimePicker
          value={at}
          mode="time"
          is24Hour
          onChange={(event, picked) => {
            if (Platform.OS !== 'ios') setOpen(false);
            if (event.type === 'set' && picked)
              onChange(`${pad(picked.getHours())}:${pad(picked.getMinutes())}`);
          }}
        />
      ) : null}
    </View>
  );
}

function NewBody() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t } = useStrings();
  const r = t.reminders;
  const { space } = useLocalSearchParams<{ space?: string }>();
  const groupId = space ?? '';
  const subtitle = useSpaceName(space);
  const writes = useReminderWrites(groupId);
  const [collapseRef, collapse] = useCollapsingTitle();
  const { people } = useFamilyPeople(groupId);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ReminderCategory>('medicine');
  const [first] = useState(nextHour);
  const [date, setDate] = useState<string | null>(localIsoDate(first));
  const [time, setTime] = useState(`${pad(first.getHours())}:00`);
  const [repeat, setRepeat] = useState<ReminderRepeat>('none');
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [note, setNote] = useState('');
  const [who, setWho] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = <T,>(list: T[], v: T): T[] =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
  const ready = writes.ready && title.trim() !== '' && !!date && who.length > 0 && !busy;

  const save = async (): Promise<void> => {
    if (!ready || !date) return;
    setBusy(true);
    setError(null);
    try {
      await writes.create({
        title: title.trim(),
        category,
        at: `${date}T${time}`,
        repeat,
        weekdays: repeat === 'weekly' ? weekdays : [],
        note: note.trim(),
        assignees: who,
      });
      router.back();
    } catch (e) {
      setError(friendlyError(e, t.couldNotSave, 'reminders.new.save'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={r.newTitle}
        subtitle={subtitle}
        onBack={() => router.back()}
        collapse={collapse}
      />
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
        >
          <LargeTitle collapse={collapse} title={r.newTitle} subtitle={subtitle} />
          <FieldLabel>{r.titleLabel}</FieldLabel>
          <View testID="reminder-title">
            <TextAnswer
              value={title}
              onChange={setTitle}
              placeholder={r.titlePlaceholder}
              label={r.titleLabel}
              bordered
              disabled={busy}
            />
          </View>
          <FieldLabel>{r.categoryLabel}</FieldLabel>
          <ChipRow
            wrap
            value={category}
            onChange={setCategory}
            options={REMINDER_CATEGORIES.map((c) => ({ value: c, label: r.categories[c] }))}
          />
          <DateAnswer label={r.dateLabel} value={date} onChange={setDate} disabled={busy} />
          <TimeAnswer label={r.timeLabel} value={time} onChange={setTime} />
          <FieldLabel>{r.repeatLabel}</FieldLabel>
          <ChipRow
            wrap
            value={repeat}
            onChange={setRepeat}
            options={REPEATS.map((v) => ({ value: v, label: r.repeats[v] }))}
          />
          {repeat === 'weekly' ? (
            <>
              <FieldLabel>{r.weekdaysLabel}</FieldLabel>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
                {r.weekdays.map((label, day) => (
                  <Chip
                    key={day}
                    label={label}
                    repeatable
                    selected={weekdays.includes(day)}
                    onPress={() => setWeekdays((w) => toggle(w, day))}
                  />
                ))}
              </View>
            </>
          ) : null}
          <FieldLabel>{r.noteLabel}</FieldLabel>
          <TextAnswer
            value={note}
            onChange={setNote}
            placeholder={r.notePlaceholder}
            label={r.noteLabel}
            bordered
            disabled={busy}
          />
          <FieldLabel>{r.assignLabel}</FieldLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
            {people.map((p) => (
              <Chip
                key={p.id}
                label={p.id === writes.memberId ? r.me : p.name}
                repeatable
                variant="brand"
                selected={who.includes(p.id)}
                onPress={() => setWho((w) => toggle(w, p.id))}
              />
            ))}
          </View>
          <Text variant="caption" tone="muted">
            {r.assignHint}
          </Text>
        </ScrollView>
        <View
          style={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: clearance + theme.spacing.md,
            gap: theme.spacing.sm,
          }}
        >
          {error ? <Callout tone="negative">{error}</Callout> : null}
          <Button label={r.save} disabled={!ready} fullWidth onPress={() => void save()} />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

export default function NewReminderScreen() {
  return (
    <PersonalGuard>
      <NewBody />
    </PersonalGuard>
  );
}
