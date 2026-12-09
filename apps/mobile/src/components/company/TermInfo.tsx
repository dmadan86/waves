import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable } from 'react-native';

import { iconSize, useTheme } from '@waves/ui';

import { fill, useStrings } from '@/i18n';
import { useDialog } from '@/lib/dialog';

/** A small info icon beside a Business term (advance, bata, pending): tap for a one-line explainer. */
export function TermInfo({ title, body }: { title: string; body: string }) {
  const theme = useTheme();
  const { t } = useStrings();
  const { notify } = useDialog();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={fill(t.common.about, { title })}
      hitSlop={10}
      onPress={() => void notify({ title, body })}
    >
      <Ionicons
        name="information-circle-outline"
        size={iconSize.md}
        color={theme.color.textMuted}
      />
    </Pressable>
  );
}
