/**
 * Family groups (TDR A87): the three small sheets — pick a member's
 * relationship, pick who an expense was for, and add or edit a kid.
 *
 * Choices are wrapped chips rather than a scrolled list: thirteen relationships
 * fit a phone in a few lines, and nothing in a sheet that does not scroll can
 * have its tap cancelled by a scroller (see `ActivityDateFilter`).
 */

import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import {
  DEPENDENT_RELATIONSHIPS,
  FAMILY_RELATIONSHIPS,
  validateDependent,
  type MirrorDependent,
} from '@waves/core';
import { Button, Callout, Row, Sheet, Text, useTheme } from '@waves/ui';

import { fill, useStrings } from '@/i18n';
import { dependentProblemText, relationshipOptions } from '@/lib/familyPeople';

interface ChoiceOption {
  readonly key: string;
  readonly label: string;
}

/** Wrapped, selectable chips; exactly one (or none) selected. */
function ChoiceChips({
  options,
  selected,
  onPick,
  disabled,
}: {
  options: readonly ChoiceOption[];
  selected: string | null;
  onPick: (key: string) => void;
  disabled?: boolean;
}): React.JSX.Element {
  const theme = useTheme();
  return (
    <Row style={{ flexWrap: 'wrap', gap: theme.spacing.sm }}>
      {options.map((option) => {
        const active = option.key === selected;
        return (
          <Pressable
            key={option.key}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            accessibilityState={{ selected: active, disabled: Boolean(disabled) }}
            disabled={disabled}
            onPress={() => onPick(option.key)}
            style={({ pressed }) => ({
              minHeight: 40,
              justifyContent: 'center',
              paddingHorizontal: theme.spacing.md,
              borderRadius: theme.radius.pill,
              borderWidth: 1,
              borderColor: active ? theme.color.brand : theme.color.border,
              backgroundColor: active ? theme.color.brandSoft : theme.color.surface,
              opacity: pressed || disabled ? 0.7 : 1,
            })}
          >
            <Text
              variant="caption"
              style={{ color: active ? theme.color.brand : theme.color.text, fontWeight: '600' }}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </Row>
  );
}

/** "Who is Renny to the family?" — any of the thirteen, or Clear. */
export function RelationshipSheet({
  visible,
  title,
  value,
  onPick,
  onClose,
}: {
  visible: boolean;
  title: string;
  value: string | null;
  /** null clears it. */
  onPick: (value: string | null) => void;
  onClose: () => void;
}): React.JSX.Element {
  const theme = useTheme();
  const { t } = useStrings();
  const p = t.familyPeople;
  const options = relationshipOptions(FAMILY_RELATIONSHIPS, p).map((o) => ({
    key: o.value,
    label: o.label,
  }));
  return (
    <Sheet visible={visible} onClose={onClose} closeLabel={t.common.close} title={title}>
      <View style={{ gap: theme.spacing.lg }}>
        <ChoiceChips options={options} selected={value} onPick={(key) => onPick(key)} />
        {value ? (
          <Button label={p.relationshipClear} variant="ghost" onPress={() => onPick(null)} />
        ) : null}
      </View>
    </Sheet>
  );
}

/** "Who was this for?" — nobody in particular, or one of the family's kids. */
export function ForDependentSheet({
  visible,
  dependents,
  value,
  onPick,
  onClose,
}: {
  visible: boolean;
  dependents: readonly MirrorDependent[];
  value: string | null;
  onPick: (dependentId: string | null) => void;
  onClose: () => void;
}): React.JSX.Element {
  const theme = useTheme();
  const { t } = useStrings();
  const p = t.familyPeople;
  const NOBODY = '__nobody__';
  const options = [
    { key: NOBODY, label: p.forNobody },
    ...dependents.map((d) => ({ key: d.id, label: d.name })),
  ];
  return (
    <Sheet visible={visible} onClose={onClose} closeLabel={t.common.close} title={p.forTitle}>
      <View style={{ gap: theme.spacing.md }}>
        <Text variant="caption" tone="muted">
          {p.forHint}
        </Text>
        <ChoiceChips
          options={options}
          selected={value ?? NOBODY}
          onPick={(key) => onPick(key === NOBODY ? null : key)}
        />
      </View>
    </Sheet>
  );
}

/** Add a kid (no `dependent`) or edit one. Remove only when `onRemove` is given. */
export function DependentSheet({
  visible,
  dependent,
  saving,
  onSave,
  onRemove,
  onClose,
}: {
  visible: boolean;
  dependent: MirrorDependent | null;
  saving?: boolean;
  onSave: (value: { name: string; relationship: string; birthYear: number | null }) => void;
  onRemove?: () => void;
  onClose: () => void;
}): React.JSX.Element {
  const theme = useTheme();
  const { t } = useStrings();
  const p = t.familyPeople;
  const [name, setName] = useState(dependent?.name ?? '');
  const [relationship, setRelationship] = useState<string>(dependent?.relationship ?? 'son');
  const [birthYear, setBirthYear] = useState(
    dependent?.birthYear !== null && dependent?.birthYear !== undefined
      ? String(dependent.birthYear)
      : '',
  );
  const [problem, setProblem] = useState<string | null>(null);
  // Re-seed when the sheet is pointed at a different kid (or at a new one).
  const seedKey = `${visible ? 'open' : 'shut'}:${dependent?.id ?? 'new'}`;
  const [seeded, setSeeded] = useState(seedKey);
  if (seeded !== seedKey) {
    setSeeded(seedKey);
    setName(dependent?.name ?? '');
    setRelationship(dependent?.relationship ?? 'son');
    setBirthYear(
      dependent?.birthYear !== null && dependent?.birthYear !== undefined
        ? String(dependent.birthYear)
        : '',
    );
    setProblem(null);
  }

  const inputStyle = {
    minHeight: 48,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.color.border,
    color: theme.color.text,
    fontSize: theme.typography.body.fontSize,
    textAlign: 'auto' as const,
  };

  const save = (): void => {
    if (saving) return;
    const checked = validateDependent({ name, relationship, birthYear }, new Date().getFullYear());
    if (!checked.ok) {
      setProblem(dependentProblemText(checked.problem, p));
      return;
    }
    setProblem(null);
    onSave(checked.value);
  };

  const options = DEPENDENT_RELATIONSHIPS.map((key) => ({ key, label: p.relationships[key] }));

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      closeLabel={t.common.close}
      title={dependent ? fill(p.editDependentTitle, { name: dependent.name }) : p.addDependentTitle}
    >
      <View style={{ gap: theme.spacing.md }}>
        <View style={{ gap: theme.spacing.xs }}>
          <Text variant="caption" tone="muted">
            {p.nameLabel}
          </Text>
          <TextInput
            value={name}
            onChangeText={setName}
            editable={!saving}
            autoCapitalize="words"
            maxLength={60}
            accessibilityLabel={p.nameLabel}
            placeholder={p.namePlaceholder}
            placeholderTextColor={theme.color.textFaint}
            style={inputStyle}
          />
        </View>
        <View style={{ gap: theme.spacing.xs }}>
          <Text variant="caption" tone="muted">
            {p.relationship}
          </Text>
          <ChoiceChips
            options={options}
            selected={relationship}
            onPick={setRelationship}
            disabled={saving}
          />
        </View>
        <View style={{ gap: theme.spacing.xs }}>
          <Text variant="caption" tone="muted">
            {p.birthYearLabel}
          </Text>
          <TextInput
            value={birthYear}
            onChangeText={(next) => setBirthYear(next.replace(/[^0-9]/g, '').slice(0, 4))}
            editable={!saving}
            keyboardType="number-pad"
            maxLength={4}
            accessibilityLabel={p.birthYearLabel}
            placeholder={p.birthYearPlaceholder}
            placeholderTextColor={theme.color.textFaint}
            style={inputStyle}
          />
        </View>
        {problem ? <Callout tone="negative">{problem}</Callout> : null}
        <Button label={p.save} disabled={saving} onPress={save} />
        {onRemove ? (
          <Button label={p.remove} variant="ghost" disabled={saving} onPress={onRemove} />
        ) : null}
      </View>
    </Sheet>
  );
}
