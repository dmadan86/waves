/**
 * The full picker: a big title, a search, one grid per section and "Add your own" always in
 * reach. Payments, loans and investments are all this screen with their own catalog.
 */

import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';

import { Button, Screen, Text, useTheme } from '@waves/ui';

import { ActionSearch, PlainHeader, SectionHeader } from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { deviceCountry, fill, useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useBottomClearance } from '@/lib/clearance';
import { pickFrom, type Choice, type Labels } from '@/lib/recurringPayments/marks';

import { ServiceGrid } from './ServiceGrid';

const NONE: ReadonlySet<string> = new Set();

export interface PickerSection {
  readonly key: string;
  readonly title: string;
  readonly choices: readonly Choice[];
  /** Kinds and companies answer a tap differently, so each section brings its own. */
  readonly onPick: (choice: Choice) => void;
}

export function PickerList({
  title,
  subtitle,
  search,
  sections,
  labels,
  added = NONE,
  onAddOwn,
}: {
  title: string;
  /** The space's name, in a Family or Couple space. */
  subtitle?: string;
  search: string;
  sections: readonly PickerSection[];
  labels: Labels;
  added?: ReadonlySet<string>;
  onAddOwn: () => void;
}) {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const [collapseRef, collapse] = useCollapsingTitle();
  const { t } = useStrings();
  const { profile } = useAuth();
  const country = profile?.country_code ?? deviceCountry();
  const r = t.recurringPay;
  const [query, setQuery] = useState('');
  const shown = sections
    .map((s) => ({ ...s, choices: pickFrom(s.choices, country, query, labels) }))
    .filter((s) => s.choices.length > 0);

  return (
    <Screen edges={[]}>
      <PlainHeader title={title} subtitle={subtitle} collapse={collapse} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          ref={collapseRef}
          scrollEventThrottle={16}
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: theme.spacing.xl,
            gap: theme.spacing.xl,
          }}
        >
          <LargeTitle collapse={collapse} title={title} subtitle={subtitle} />
          <ActionSearch value={query} onChange={setQuery} placeholder={search} />
          {shown.length === 0 ? (
            <Text tone="muted" align="center">
              {fill(r.noMatch, { query: query.trim() })}
            </Text>
          ) : null}
          {shown.map((section) => (
            <View key={section.key} style={{ gap: theme.spacing.md }}>
              <SectionHeader title={section.title} />
              <ServiceGrid
                services={section.choices}
                labels={labels}
                added={added}
                onPick={section.onPick}
              />
            </View>
          ))}
        </ScrollView>
        <View
          style={{
            paddingHorizontal: theme.spacing.lg,
            paddingTop: theme.spacing.sm,
            paddingBottom: clearance,
            borderTopWidth: 1,
            borderTopColor: theme.color.border,
          }}
        >
          <Button label={r.addOwn} variant="secondary" fullWidth onPress={onAddOwn} />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
