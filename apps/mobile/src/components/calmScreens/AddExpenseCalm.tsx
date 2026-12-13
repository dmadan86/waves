/**
 * Add expense, calm assistant-style (behind the `calm_screens` tester flag): only the frame
 * around the existing form. A close button, the title and the group chip on top; "More options"
 * folding the second card of rows in place; a pinned bar with the mic and one wide Save.
 *
 * The form itself (amount, note, category, paid by, split, date, receipt, every write and
 * validation) is the screen's own, untouched, so the calm screen keeps every field and
 * nothing jumps between steps: it is still one screen.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { resolveCategory, type CategoryMeta } from '@waves/core';
import { Card, iconSize, Row, Text, useTheme } from '@waves/ui';

import { builtinCategoryLabel, useLabelledCategoryCatalog } from '@/components/Category';
import { PersonAvatar } from '@/components/PersonAvatar';
import type { MemberRow } from '@/data/types';
import { useStrings } from '@/i18n';
import { router, useGoBack } from '@/lib/navigation';

import { CalmRoundButton, CapsuleChip, useCalmAccent } from './CalmKit';

/** Close, "Add expense" and the group it goes to. One safe-area inset, 36dp controls. */
export function AddExpenseCalmHeader({ title, groupName }: { title: string; groupName: string }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { t } = useStrings();
  const goBack = useGoBack();
  return (
    <Row
      style={{
        alignItems: 'center',
        gap: theme.spacing.sm,
        paddingTop: insets.top + theme.spacing.xs,
        paddingBottom: theme.spacing.sm,
      }}
    >
      <CalmRoundButton label={t.common.back} onPress={goBack}>
        <Ionicons name="close" size={iconSize.md} color={theme.color.text} />
      </CalmRoundButton>
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        style={{ flex: 1, fontWeight: '600', fontSize: 17, textAlign: 'center' }}
      >
        {title}
      </Text>
      <View style={{ flexShrink: 1, maxWidth: '45%' }}>
        <CapsuleChip label={groupName} />
      </View>
    </Row>
  );
}

/** The "More options" line that unfolds the rest of the rows in place. */
export function AddExpenseMoreToggle({ open, onPress }: { open: boolean; onPress: () => void }) {
  const theme = useTheme();
  const { t } = useStrings();
  const label = open ? t.calmScreens.fewerOptions : t.calmScreens.moreOptions;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={{ top: 6, bottom: 6 }}
      style={{ minHeight: 36, justifyContent: 'center' }}
    >
      <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
        <Text tone="brand" style={{ fontWeight: '600', fontSize: 14, flexShrink: 1 }}>
          {label}
        </Text>
        <Ionicons
          name={open ? 'chevron-up' : 'chevron-down'}
          size={iconSize.base}
          color={theme.color.brand}
        />
      </Row>
    </Pressable>
  );
}

/** The mic ("say it instead": the existing voice route for this group) at the start of the bar. */
export function AddExpenseMicButton({ groupId }: { groupId: string }) {
  const theme = useTheme();
  const { t } = useStrings();
  return (
    <CalmRoundButton
      label={t.calmScreens.sayItInstead}
      onPress={() => router.push({ pathname: '/voice', params: { group: groupId } })}
    >
      <Ionicons name="mic-outline" size={iconSize.md} color={theme.color.text} />
    </CalmRoundButton>
  );
}

/** A person as a tappable chip: their face, a check badge when chosen, name, and a line under it. */
export function PersonChip({
  member,
  name,
  ghost,
  selected,
  sub,
  onPress,
  role,
  label,
}: {
  member: MemberRow;
  name: string;
  ghost?: boolean;
  selected: boolean;
  /** The share, or nothing. */
  sub?: React.ReactNode;
  onPress: () => void;
  role: 'radio' | 'checkbox';
  label: string;
}) {
  const theme = useTheme();
  const accent = useCalmAccent();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={role === 'radio' ? { selected } : { checked: selected }}
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      style={{ width: 64, alignItems: 'center', gap: 2, opacity: selected ? 1 : 0.6 }}
    >
      <View>
        <PersonAvatar member={member} name={name} ghost={ghost} size={40} />
        {selected ? (
          <View
            style={{
              position: 'absolute',
              end: -2,
              bottom: -2,
              width: 16,
              height: 16,
              borderRadius: theme.radius.pill,
              backgroundColor: accent,
              borderWidth: 2,
              borderColor: theme.color.surface,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="checkmark" size={9} color={theme.color.fixedWhite} />
          </View>
        ) : null}
      </View>
      <Text variant="micro" numberOfLines={1} style={{ fontWeight: selected ? '700' : '500' }}>
        {name}
      </Text>
      {sub}
    </Pressable>
  );
}

/** "Date  Sat 6 Dec" or "Receipt  Add photo": a labelled 52dp button for the row under the split. */
export function AddExpenseActionButton({
  icon,
  label,
  value,
  onPress,
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minWidth: 0,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
        minHeight: 52,
        paddingHorizontal: theme.spacing.md,
        borderRadius: theme.radius.lg,
        backgroundColor: theme.color.surface,
        borderWidth: 1,
        borderColor: theme.color.border,
        opacity: disabled ? 0.5 : pressed ? 0.7 : 1,
      })}
    >
      <Ionicons name={icon} size={iconSize.md} color={theme.color.textMuted} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="micro" tone="muted">
          {label}
        </Text>
        <Text numberOfLines={1} style={{ fontWeight: '600', fontSize: 14 }}>
          {value}
        </Text>
      </View>
    </Pressable>
  );
}

/** The kind of expense as a chip beside "what was it for"; tap to pick another. */
export function CategoryChipCalm({
  value,
  meta,
  onPress,
}: {
  value: string | null;
  meta: CategoryMeta | null;
  onPress: () => void;
}) {
  const { t } = useStrings();
  const { visible } = useLabelledCategoryCatalog();
  const entry = visible.find((it) => it.key === value);
  const label = entry?.label ?? builtinCategoryLabel(t, resolveCategory(value, meta));
  return (
    <View style={{ flexShrink: 0, maxWidth: '40%' }}>
      <CapsuleChip label={label} tone="accent" onPress={onPress} />
    </View>
  );
}

/** The amount sits bare on the page in the calm look, and in the old card otherwise. */
export function AmountFrame({
  calm,
  style,
  children,
}: {
  calm: boolean;
  style: React.ComponentProps<typeof Card>['style'];
  children: React.ReactNode;
}) {
  if (calm) return <View>{children}</View>;
  return (
    <Card padded={false} style={style}>
      {children}
    </Card>
  );
}
