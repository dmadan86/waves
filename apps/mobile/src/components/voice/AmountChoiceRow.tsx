/** "Was it A, B or C?" as buttons, for an amount that may have been misheard. */

import { View } from 'react-native';

import { Button, Text, useTheme } from '@waves/ui';

import { fill, useStrings } from '@/i18n';

export function AmountChoiceRow({
  options,
  show,
  onPick,
}: {
  options: readonly bigint[];
  show: (minor: bigint) => string;
  onPick: (minor: bigint) => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const last = options[options.length - 1];
  if (last === undefined) return null;
  const list = `${options.slice(0, -1).map(show).join(', ')} ${t.askWaves.or} ${show(last)}`;
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Text variant="caption" tone="muted">
        {fill(t.askWaves.wasIt, { options: list })}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
        {options.map((option) => (
          <Button
            key={String(option)}
            label={show(option)}
            size="sm"
            variant="secondary"
            onPress={() => onPick(option)}
          />
        ))}
      </View>
    </View>
  );
}
