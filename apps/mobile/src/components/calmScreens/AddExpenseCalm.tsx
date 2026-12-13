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

import { iconSize, Row, Text, useTheme } from '@waves/ui';

import { useStrings } from '@/i18n';
import { router, useGoBack } from '@/lib/navigation';

import { CalmRoundButton, CapsuleChip } from './CalmKit';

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
        style={{ flex: 1, fontWeight: '700', fontSize: 20 }}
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
