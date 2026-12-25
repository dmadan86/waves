/** Small pieces of the mic's entry flow: the round mic, the type field, the space chip and its sheet. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ReactNode } from 'react';
import { Pressable, TextInput, View, type GestureResponderEvent } from 'react-native';

import { iconSize, Text, useTheme } from '@waves/ui';

import { CategoryBadge } from '@/components/Category';
import { ChoiceRow, SheetOverlay } from '@/components/expense/SheetOverlay';
import { useHomeSummary } from '@/data/hooks';
import { displayName, isViewer } from '@/data/types';
import { useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { companyTint } from '@/lib/topSwitcher';
import { cleanTyped, MAX_TYPED_CHARS } from '@/lib/assistantComposerPure';

import type { EntrySpace } from '@/hooks/voice/useEntryWriter';

export function RoundMic({
  icon,
  label,
  size = 64,
  onPress,
  onPressIn,
  onPressOut,
  testID,
}: {
  icon: 'mic' | 'stop';
  label: string;
  size?: number;
  onPress?: (event: GestureResponderEvent) => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.color.brand,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Ionicons name={icon} size={Math.round(size * 0.42)} color={theme.color.onBrand} />
    </Pressable>
  );
}

/** One line to type an entry into; what is typed goes through the same pipeline as speech. */
export function TypeField({
  value,
  onChangeText,
  onSubmit,
  placeholder,
  trailing,
  autoFocus,
}: {
  value: string;
  onChangeText: (text: string) => void;
  onSubmit: (text: string) => void;
  placeholder: string;
  trailing?: ReactNode;
  autoFocus?: boolean;
}) {
  const theme = useTheme();
  const send = (): void => {
    const text = cleanTyped(value);
    if (text) onSubmit(text);
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
      <View
        style={{
          flex: 1,
          minHeight: 48,
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: theme.spacing.lg,
          borderRadius: theme.radius.lg,
          borderWidth: 1,
          borderColor: theme.color.border,
          backgroundColor: theme.color.surface,
        }}
      >
        <TextInput
          testID="entry-type-input"
          value={value}
          onChangeText={onChangeText}
          onSubmitEditing={send}
          placeholder={placeholder}
          placeholderTextColor={theme.color.textFaint}
          accessibilityLabel={placeholder}
          returnKeyType="send"
          maxLength={MAX_TYPED_CHARS}
          autoFocus={autoFocus}
          style={{ flex: 1, fontSize: 16, color: theme.color.text, paddingVertical: 10 }}
        />
        {cleanTyped(value) ? (
          <Pressable
            testID="entry-type-send"
            accessibilityRole="button"
            accessibilityLabel={placeholder}
            hitSlop={10}
            onPress={send}
          >
            <Ionicons name="arrow-up-circle" size={iconSize.lg} color={theme.color.brand} />
          </Pressable>
        ) : null}
      </View>
      {trailing}
    </View>
  );
}

const TYPE_KEY = {
  trip: 'typeTrip',
  event: 'typeEvent',
  friends: 'typeFriends',
  other: 'typeOther',
} as const;

function spaceKind(type: string | null | undefined): 'company' | 'home' | keyof typeof TYPE_KEY {
  if (type === 'company' || type === 'home') return type;
  return type && type in TYPE_KEY ? (type as keyof typeof TYPE_KEY) : 'other';
}

/** The same coloured tile the space switcher uses for each kind of space. */
function SpaceTile({
  icon,
  tint,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  tint: 'mint' | 'peach' | 'sky' | 'lilac';
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        width: 36,
        height: 36,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.tint[tint].bg,
      }}
    >
      <Ionicons name={icon} size={iconSize.md} color={theme.tint[tint].ink} />
    </View>
  );
}

/** Where the entries will be saved: a small chip that opens the list of spaces. */
export function SpaceChip({
  space,
  spaces,
  people,
  onChange,
}: {
  space: EntrySpace;
  spaces: readonly { id: string; name: string; type?: string | null }[];
  /** Equal-split headcount shown under the chip in a group. */
  people: number | null;
  onChange: (next: string | null) => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.voiceEntry;
  const [open, setOpen] = useState(false);
  const viewerId = useViewerId();
  const summary = useHomeSummary(viewerId);
  const name = space.kind === 'personal' ? s.personal : space.name;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
      <Pressable
        testID="entry-space-chip"
        accessibilityRole="button"
        accessibilityLabel={`${s.savingTo} ${name}`}
        onPress={() => setOpen(true)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.xs,
          paddingHorizontal: theme.spacing.md,
          minHeight: 32,
          borderRadius: theme.radius.sm,
          borderWidth: 1,
          borderColor: theme.color.border,
          backgroundColor: theme.color.surface,
        }}
      >
        <Ionicons
          name={space.kind === 'personal' ? 'person-outline' : 'people-outline'}
          size={iconSize.sm}
          color={theme.color.textMuted}
        />
        <Text variant="caption" numberOfLines={1} style={{ flexShrink: 1 }}>
          {`${s.savingTo} ${name}`}
        </Text>
        <Ionicons name="chevron-down" size={iconSize.sm} color={theme.color.textMuted} />
      </Pressable>
      {people && people > 1 ? (
        <Text variant="caption" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
          {s.splitEqually.replace('{n}', String(people))}
        </Text>
      ) : null}
      {open ? (
        <SheetOverlay title={s.saveTo} onClose={() => setOpen(false)}>
          <ChoiceRow
            leading={<SpaceTile icon="wallet-outline" tint="mint" />}
            label={s.personal}
            subtitle={t.spaces.moneyBody}
            selected={space.kind === 'personal'}
            onPress={() => {
              setOpen(false);
              onChange(null);
            }}
          />
          {spaces.map((row) => {
            const kind = spaceKind(row.type);
            // Who is in it, first names first: "Family · Asha, Ravi +2".
            const others = summary
              .membersFor(row.id)
              .filter((m) => !m.left_at && !isViewer(m, viewerId))
              .map((m) => displayName(m, viewerId).split(' ')[0]);
            const who =
              others.length > 3
                ? `${others.slice(0, 3).join(', ')} +${others.length - 3}`
                : others.join(', ');
            const typeLabel =
              kind === 'company'
                ? t.extras.typeCompany
                : kind === 'home'
                  ? t.spaces.family
                  : t.extras[TYPE_KEY[kind]];
            return (
              <ChoiceRow
                key={row.id}
                leading={
                  <SpaceTile
                    icon={kind === 'company' ? 'business' : kind === 'home' ? 'home' : 'people'}
                    tint={
                      kind === 'company' ? companyTint(row.id) : kind === 'home' ? 'peach' : 'sky'
                    }
                  />
                }
                label={row.name}
                subtitle={kind === 'company' || !who ? typeLabel : `${typeLabel} · ${who}`}
                selected={space.kind === 'group' && space.groupId === row.id}
                onPress={() => {
                  setOpen(false);
                  onChange(row.id);
                }}
              />
            );
          })}
        </SheetOverlay>
      ) : null}
    </View>
  );
}

/**
 * The entry's colour and icon: the category's tint with an icon for what was said (a cup for
 * chai, a car for an auto); income is always the positive green. A small mark on the corner
 * says whether it is ready (check) or still needs a choice (?).
 */
export function EntryBadge({
  category,
  note,
  income,
  size = 40,
  status,
}: {
  category: string | null;
  note: string;
  income: boolean;
  size?: number;
  status?: 'ready' | 'check';
}) {
  const theme = useTheme();
  const mark = Math.round(size * 0.42);
  return (
    <View style={{ width: size, height: size }}>
      <CategoryBadge
        category={income ? null : category}
        description={income ? null : note}
        size={size}
        shape="square"
        accent={income ? theme.color.positive : undefined}
        iconOverride={income ? 'trending-up' : undefined}
      />
      {status ? (
        <View
          style={{
            position: 'absolute',
            right: -4,
            bottom: -4,
            width: mark,
            height: mark,
            borderRadius: mark / 2,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 2,
            borderColor: theme.color.surface,
            backgroundColor: status === 'ready' ? theme.color.brand : theme.color.warning,
          }}
        >
          <Ionicons
            name={status === 'ready' ? 'checkmark' : 'help'}
            size={Math.round(mark * 0.62)}
            color={theme.color.onBrand}
          />
        </View>
      ) : null}
    </View>
  );
}
