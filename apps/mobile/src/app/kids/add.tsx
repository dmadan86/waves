/** Add a child, or edit one (`?id=`): one form, saved together, locked while it saves. */
import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import type { PersonalChild } from '@waves/core';
import { Button, Callout, iconSize, Screen, Sheet, Text, useTheme } from '@waves/ui';

import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { PersonalGuard } from '@/components/PersonalGuard';
import { FieldLabel, SelectField } from '@/components/company/EntryForm';
import { CurrencyPickField } from '@/components/personal/CurrencyPickField';
import { PlainHeader } from '@/components/standard';
import { DateAnswer, RecordMissing, TextAnswer } from '@/components/wealth/parts';
import { useKids, useKidWrites } from '@/data/kids';
import { localIsoDate } from '@/data/personal';
import { useMyMemberId, useSpaceCurrency, useSpaceName } from '@/data/personalWealth';
import { useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useBottomClearance } from '@/lib/clearance';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import { friendlyError } from '@/lib/errors';
import { defaultYearStart } from '@/lib/kidsPlan';
import { router } from '@/lib/navigation';
import { writesReady } from '@/lib/rentalScope';
import { regionOf } from '@/lib/wealthPlan';

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

function AddBody() {
  const { t } = useStrings();
  const { space, id } = useLocalSearchParams<{ space?: string; id?: string }>();
  const existing = useKids(space).find((c) => c.id === id) ?? null;
  // Editing waits for the record: a blank form here would save a second child.
  if (id && !existing) return <RecordMissing title={t.kids.kids} />;
  return <ChildForm key={existing?.id ?? 'new'} existing={existing} space={space} />;
}

function ChildForm({ existing, space }: { existing: PersonalChild | null; space?: string }) {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const k = t.kids;
  const { profile } = useAuth();
  const defaultCurrency = useSpaceCurrency(space);
  const writes = useKidWrites(space);
  const subtitle = useSpaceName(space);
  const memberId = useMyMemberId(space);
  const loaded = writesReady(space, memberId);
  const [collapseRef, collapse] = useCollapsingTitle();

  const [name, setName] = useState(existing?.name ?? '');
  const [birthDate, setBirthDate] = useState<string | null>(existing?.birthDate ?? null);
  const [birthYear, setBirthYear] = useState(existing?.birthYear ? String(existing.birthYear) : '');
  const [school, setSchool] = useState(existing?.school ?? '');
  const [grade, setGrade] = useState(existing?.grade ?? '');
  const [startMonth, setStartMonth] = useState<number>(
    existing?.yearStartMonth ?? defaultYearStart(regionOf(profile?.country_code)),
  );
  const [currency, setCurrency] = useState<string>(existing?.currency || defaultCurrency);
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const monthName = (m: number): string =>
    dateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2027, m - 1, 1)),
    );

  const save = async (): Promise<void> => {
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(null);
    const y = Number(birthYear);
    const fields = {
      name: name.trim(),
      birthDate,
      birthYear: birthDate
        ? Number(birthDate.slice(0, 4))
        : Number.isInteger(y) && y >= 1900 && y <= 2200
          ? y
          : null,
      school: school.trim() || null,
      grade: grade.trim() || null,
      yearStartMonth: startMonth,
      currency,
    };
    try {
      if (existing) await writes.saveChild(existing, fields);
      else await writes.createChild(fields);
      router.back();
    } catch (e) {
      setError(friendlyError(e, t.couldNotSave, 'kids.add.save'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={existing ? t.personal.editDetails : k.addChild}
        subtitle={subtitle}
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
          <LargeTitle
            collapse={collapse}
            title={existing ? t.personal.editDetails : k.addChild}
            subtitle={subtitle}
          />
          <FieldLabel>{k.nameLabel}</FieldLabel>
          <TextAnswer
            value={name}
            onChange={setName}
            placeholder={k.namePlaceholder}
            label={k.nameLabel}
            bordered
            disabled={busy}
          />
          <DateAnswer
            label={k.birthDate}
            value={birthDate}
            onChange={setBirthDate}
            clearLabel={k.notSet}
            max={localIsoDate(new Date())}
            disabled={busy}
          />
          {birthDate ? null : (
            <>
              <FieldLabel>{k.birthYear}</FieldLabel>
              <TextAnswer
                value={birthYear}
                onChange={(x) => setBirthYear(x.replace(/\D/g, '').slice(0, 4))}
                placeholder={k.birthYear}
                label={k.birthYear}
                keyboardType="numeric"
                bordered
                disabled={busy}
              />
            </>
          )}
          <FieldLabel>{k.schoolLabel}</FieldLabel>
          <TextAnswer
            value={school}
            onChange={setSchool}
            placeholder={k.schoolLabel}
            label={k.schoolLabel}
            bordered
            disabled={busy}
          />
          <FieldLabel>{k.gradeLabel}</FieldLabel>
          <TextAnswer
            value={grade}
            onChange={setGrade}
            placeholder={k.gradeLabel}
            label={k.gradeLabel}
            bordered
            disabled={busy}
          />
          <FieldLabel>{k.yearStartLabel}</FieldLabel>
          <SelectField
            label={k.yearStartLabel}
            icon="calendar-outline"
            text={monthName(startMonth)}
            onPress={busy ? undefined : () => setSheet(true)}
          />
          <View pointerEvents={busy ? 'none' : 'auto'}>
            <CurrencyPickField value={currency} onPick={setCurrency} />
          </View>
        </ScrollView>
        <View
          style={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: clearance + theme.spacing.md,
            gap: theme.spacing.sm,
          }}
        >
          {error ? <Callout tone="negative">{error}</Callout> : null}
          <Button
            label={loaded ? k.saveChild : t.common.loading}
            disabled={!loaded || busy || !name.trim()}
            fullWidth
            onPress={() => void save()}
          />
        </View>
      </KeyboardAvoidingView>
      <Sheet
        visible={sheet}
        onClose={() => setSheet(false)}
        title={k.yearStartLabel}
        closeLabel={t.common.close}
      >
        <ScrollView style={{ maxHeight: 420 }}>
          {MONTHS.map((m) => (
            <Pressable
              key={m}
              accessibilityRole="button"
              accessibilityLabel={monthName(m)}
              accessibilityState={{ selected: m === startMonth }}
              onPress={() => {
                setStartMonth(m);
                setSheet(false);
              }}
              style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48 }}
            >
              <Text
                variant="body"
                style={{ flex: 1, fontWeight: m === startMonth ? '700' : '400' }}
              >
                {monthName(m)}
              </Text>
              {m === startMonth ? (
                <Ionicons name="checkmark" size={iconSize.md} color={theme.color.brand} />
              ) : null}
            </Pressable>
          ))}
        </ScrollView>
      </Sheet>
    </Screen>
  );
}

export default function AddChildScreen() {
  return (
    <PersonalGuard>
      <AddBody />
    </PersonalGuard>
  );
}
