/**
 * Add or edit a private date (B4): type chips, a name when one is needed, day
 * and month (no year; work anniversaries may say which year they started).
 * Private to this person; sharing with groups is a later phase.
 */

import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@/components/standard/DatePicker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { Button, Chip, iconSize, Row, Screen, Text, useTabBarClearance, useTheme } from '@waves/ui';
import { DATE_LABEL_KINDS, type DateLabelKind } from '@waves/core';

import { PlainHeader } from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { RecordMissing } from '@/components/wealth/parts';
import { usePersonalDates, useSaveDate } from '@/data/personalDates';
import { useDeletePersonalRecord } from '@/data/personal';
import { useStrings } from '@/i18n';
import { birthdayToDate, dateToBirthday } from '@/lib/birthday';
import { useDialog } from '@/lib/dialog';
import { router } from '@/lib/navigation';
import { useToast } from '@/lib/toast';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

const NEEDS_NAME: readonly DateLabelKind[] = ['family_birthday', 'other'];

function EditDateForm() {
  const theme = useTheme();
  const clearance = useTabBarClearance();
  const { t, locale } = useStrings();
  const { confirm } = useDialog();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = usePersonalDates().find((d) => d.id === id);
  const { save, isPending } = useSaveDate();
  const toast = useToast();
  const remove = useDeletePersonalRecord();
  const [collapseRef, collapse] = useCollapsingTitle();

  const [label, setLabel] = useState<DateLabelKind>(existing?.label ?? 'family_birthday');
  const [name, setName] = useState(existing?.name ?? '');
  const [when, setWhen] = useState({ day: existing?.day ?? 1, month: existing?.month ?? 1 });
  const [year, setYear] = useState(existing?.year ? String(existing.year) : '');
  const [picking, setPicking] = useState(false);
  // The saved date can arrive after the first render (the ledger is still
  // loading): fill the form once when it does, so Save never writes defaults over it.
  const filled = useRef(Boolean(existing));
  useEffect(() => {
    if (!existing || filled.current) return;
    filled.current = true;
    setLabel(existing.label);
    setName(existing.name ?? '');
    setWhen({ day: existing.day, month: existing.month });
    setYear(existing.year ? String(existing.year) : '');
  }, [existing]);

  const needsName = NEEDS_NAME.includes(label);
  const yearNum = Number(year);
  const yearOk = year === '' || (Number.isInteger(yearNum) && yearNum >= 1950 && yearNum <= 2100);
  // Editing waits for the saved date, so Save cannot write the blank form over it.
  const canSave =
    (!id || existing !== undefined) && (!needsName || name.trim() !== '') && yearOk && !isPending;

  const pick = (): void => {
    const value = birthdayToDate(when);
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode: 'date',
        onChange: (e, d) => e.type === 'set' && d && setWhen(dateToBirthday(d)),
      });
    } else setPicking((p) => !p);
  };

  const onSave = (): void => {
    if (!canSave) return;
    save(
      {
        // Editing keeps the route's id even if the record has not loaded yet.
        id: existing?.id ?? id,
        carried: existing?.carried,
        label,
        name: needsName ? name.trim() : '',
        day: when.day,
        month: when.month,
        year: label === 'work_anniversary' && year !== '' ? yearNum : null,
      },
      () => router.back(),
      () => toast.show(t.couldNotSave, 'negative'),
    );
  };

  const tile = (big: string, small: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${small} ${big}`}
      onPress={pick}
      style={{
        flex: 1,
        alignItems: 'center',
        paddingVertical: theme.spacing.md,
        backgroundColor: theme.color.surface,
        borderRadius: theme.radius.lg,
        borderWidth: theme.scheme === 'dark' ? 0 : 1,
        borderColor: theme.color.border,
      }}
    >
      <Text style={{ fontSize: 24, lineHeight: 30, fontWeight: '800' }}>{big}</Text>
      <Text variant="caption" tone="muted">
        {small}
      </Text>
    </Pressable>
  );

  return (
    <Screen edges={[]}>
      <PlainHeader title={existing ? t.dates.editExisting : t.dates.editNew} collapse={collapse} />
      {/* The keyboard lifts the form, as on Add vehicle, so the field being typed in stays in view.
       */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          ref={collapseRef}
          scrollEventThrottle={16}
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: clearance,
            gap: theme.spacing.md,
          }}
        >
          <LargeTitle
            collapse={collapse}
            title={existing ? t.dates.editExisting : t.dates.editNew}
          />
          <Row style={{ gap: theme.spacing.sm, flexWrap: 'wrap' }}>
            {DATE_LABEL_KINDS.map((kind) => (
              <Chip
                key={kind}
                label={t.dates.kinds[kind]}
                selected={label === kind}
                onPress={() => setLabel(kind)}
              />
            ))}
          </Row>

          {needsName ? (
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={t.dates.namePlaceholder}
              placeholderTextColor={theme.color.textMuted}
              accessibilityLabel={t.dates.name}
              maxLength={60}
              style={{
                height: 48,
                paddingHorizontal: theme.spacing.md,
                borderRadius: theme.radius.lg,
                backgroundColor: theme.color.surface,
                color: theme.color.text,
                fontSize: 16,
              }}
            />
          ) : null}

          <Row style={{ gap: theme.spacing.md }}>
            {tile(String(when.day), t.dates.day)}
            {tile(
              dateTimeFormat(locale, { month: 'long' }).format(birthdayToDate(when)),
              t.dates.month,
            )}
          </Row>
          {Platform.OS === 'ios' && picking ? (
            <DateTimePicker
              value={birthdayToDate(when)}
              mode="date"
              display="inline"
              onChange={(e, d) => e.type !== 'dismissed' && d && setWhen(dateToBirthday(d))}
            />
          ) : null}

          {label === 'work_anniversary' ? (
            <TextInput
              value={year}
              onChangeText={(v) => setYear(v.replace(/\D/g, '').slice(0, 4))}
              placeholder={t.dates.sinceYear}
              placeholderTextColor={theme.color.textMuted}
              accessibilityLabel={t.dates.sinceYear}
              keyboardType="number-pad"
              style={{
                height: 48,
                paddingHorizontal: theme.spacing.md,
                borderRadius: theme.radius.lg,
                backgroundColor: theme.color.surface,
                color: theme.color.text,
                fontSize: 16,
              }}
            />
          ) : null}

          <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
            <Ionicons name="lock-closed-outline" size={iconSize.sm} color={theme.color.textMuted} />
            <Text variant="caption" tone="muted" style={{ flex: 1 }}>
              {needsName ? t.dates.privacyFamily : t.dates.privacyMine}
            </Text>
          </Row>

          <Button label={t.dates.save} fullWidth disabled={!canSave} onPress={onSave} />
          {existing ? (
            <Button
              label={t.dates.remove}
              variant="ghost"
              fullWidth
              onPress={() =>
                void confirm({
                  title: t.common.delete,
                  body: t.dates.remove,
                  confirmLabel: t.common.delete,
                  tone: 'danger',
                }).then((ok) => {
                  if (ok)
                    remove.mutate(existing.id, {
                      onSuccess: () => router.back(),
                      onError: () => toast.show(t.couldNotSave, 'negative'),
                    });
                })
              }
            />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

/** An id that is not (or not yet) there gets a spinner, then a way back: never a blank "new" form. */
export default function EditDateScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t } = useStrings();
  const dates = usePersonalDates();
  if (id && !dates.some((d) => d.id === id)) return <RecordMissing title={t.dates.title} />;
  return <EditDateForm />;
}
