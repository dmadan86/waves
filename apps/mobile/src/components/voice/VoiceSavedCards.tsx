import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { iconSize, Text, type useTheme } from '@waves/ui';

type ThemeT = ReturnType<typeof useTheme>;

/** Heard but no amount: kept as a draft; one optional question, never a stop. */
export function UnclearCard({
  theme,
  title,
  question,
  placeholder,
  invalid,
  drafts,
  onAnswer,
}: {
  theme: ThemeT;
  title: string;
  question: string;
  placeholder: string;
  invalid: string;
  drafts: string;
  onAnswer: (text: string) => Promise<boolean>;
}) {
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  const submit = (): void => {
    if (!text.trim()) return;
    void onAnswer(text).then((ok) => setBad(!ok));
  };
  return (
    <View
      style={{
        gap: theme.spacing.sm,
        padding: theme.spacing.md,
        borderRadius: theme.radius.lg,
        backgroundColor: theme.color.surface,
        borderWidth: 1,
        borderColor: theme.color.warning,
      }}
    >
      <Text style={{ fontWeight: '800' }}>{title}</Text>
      <Text tone="muted">{question}</Text>
      <TextInput
        value={text}
        onChangeText={(next) => {
          setText(next);
          setBad(false);
        }}
        keyboardType="decimal-pad"
        placeholder={placeholder}
        placeholderTextColor={theme.color.textFaint}
        accessibilityLabel={question}
        returnKeyType="done"
        onSubmitEditing={submit}
        style={{
          height: 48,
          paddingHorizontal: theme.spacing.md,
          borderRadius: theme.radius.md,
          borderWidth: 1,
          borderColor: theme.color.border,
          color: theme.color.text,
          fontSize: 16,
        }}
      />
      {bad ? (
        <Text variant="caption" tone="muted">
          {invalid}
        </Text>
      ) : null}
      <Text variant="caption" tone="muted">
        {drafts}
      </Text>
    </View>
  );
}

export function SavedLine({ line, theme }: { line: string; theme: ThemeT }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.md,
        padding: theme.spacing.lg,
        borderRadius: theme.radius.lg,
        backgroundColor: theme.color.surface,
        ...theme.shadow.soft,
      }}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.brandSoft,
        }}
      >
        <Ionicons name="checkmark" size={iconSize.md} color={theme.color.brand} />
      </View>
      <Text variant="subheading" style={{ flex: 1 }}>
        {line}
      </Text>
    </View>
  );
}
