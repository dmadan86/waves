/**
 * The question on a row: "Which amount did you mean?" with the amounts the
 * evidence supports (the recogniser's readings, a mis-heard digit run, an
 * outlier), and a way to type another. Inline on the row; never a chat.
 */

import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { Button, Text, useTheme } from '@waves/ui';

import { useStrings } from '@/i18n';

/**
 * "Which amount did you mean?" when two bare amounts were read as one number: the joined amount
 * is already chosen, the other reading splits it in two. Never holds the row back.
 */
export function AmountReadingHint({
  joined,
  split,
  onKeep,
  onSplit,
}: {
  joined: string;
  split: string;
  onKeep: () => void;
  onSplit: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Text variant="caption" style={{ color: theme.color.textMuted }}>
        {t.askWaves.whichAmount}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
        <Button label={joined} size="sm" variant="primary" onPress={onKeep} />
        <Button label={split} size="sm" variant="secondary" onPress={onSplit} />
      </View>
    </View>
  );
}

export function ExpenseClarification({
  options,
  show,
  onPick,
  onType,
  placeholder,
}: {
  options: readonly bigint[];
  show: (minor: bigint) => string;
  onPick: (minor: bigint) => void;
  /** A typed amount; returns whether it was a number. */
  onType: (text: string) => boolean;
  placeholder: string;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.askWaves;
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  return (
    <View accessibilityRole="alert" style={{ gap: theme.spacing.sm }}>
      <Text variant="caption" style={{ fontWeight: '700', color: theme.color.warning }}>
        {s.whichAmount}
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
        <Button
          label={s.differentAmount}
          size="sm"
          variant="ghost"
          onPress={() => setTyping((open) => !open)}
        />
      </View>
      {typing ? (
        <TextInput
          value={text}
          onChangeText={(next) => {
            setText(next);
            setBad(false);
          }}
          autoFocus
          keyboardType="decimal-pad"
          placeholder={placeholder}
          placeholderTextColor={theme.color.textFaint}
          accessibilityLabel={s.differentAmount}
          returnKeyType="done"
          onSubmitEditing={() => setBad(!onType(text))}
          style={{
            minHeight: 44,
            paddingHorizontal: theme.spacing.md,
            borderRadius: theme.radius.md,
            borderWidth: 1,
            borderColor: bad ? theme.color.negative : theme.color.border,
            color: theme.color.text,
            fontSize: 16,
          }}
        />
      ) : null}
    </View>
  );
}
