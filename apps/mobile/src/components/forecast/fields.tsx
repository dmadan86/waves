/** Inputs the Forecast sheets share: a boxed text field and a date row. */

import { useState } from 'react';
import { Platform, Pressable, TextInput, View, type TextInputProps } from 'react-native';

import { Text, useTheme } from '@waves/ui';

import DateTimePicker from '@/components/standard/DatePicker';
import { dateFrom, isoDate } from '@/lib/expenseDay';
import { nextDateLabel } from '@/lib/recurringList';

export function useFieldStyle() {
  const theme = useTheme();
  return {
    borderWidth: 1,
    borderColor: theme.color.border,
    borderRadius: theme.radius.lg,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: Platform.OS === 'ios' ? theme.spacing.md : theme.spacing.sm,
    fontSize: 16,
    color: theme.color.text,
    backgroundColor: theme.color.surface,
  } as const;
}

export function TextField(props: TextInputProps & { label: string }) {
  const theme = useTheme();
  const style = useFieldStyle();
  const { label, ...rest } = props;
  return (
    <TextInput
      placeholderTextColor={theme.color.textFaint}
      accessibilityLabel={label}
      placeholder={label}
      style={style}
      {...rest}
    />
  );
}

export function DateRow({
  label,
  value,
  locale,
  onChange,
  minimum,
  testID,
}: {
  label: string;
  value: string | null;
  locale: string;
  onChange: (iso: string) => void;
  minimum?: string;
  testID?: string;
}) {
  const style = useFieldStyle();
  const [open, setOpen] = useState(false);
  const shown = value ?? isoDate(new Date());
  return (
    <View style={{ gap: 8 }}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ? nextDateLabel(value, locale) : ''}`}
        onPress={() => setOpen((o) => !o)}
        style={[style, { flexDirection: 'row', justifyContent: 'space-between' }]}
      >
        <Text tone="muted">{label}</Text>
        <Text style={{ fontWeight: '600' }}>{value ? nextDateLabel(value, locale) : '–'}</Text>
      </Pressable>
      {open ? (
        <DateTimePicker
          value={dateFrom(shown)}
          mode="date"
          minimumDate={minimum ? dateFrom(minimum) : undefined}
          onChange={(event, picked) => {
            if (Platform.OS !== 'ios') setOpen(false);
            if (event.type === 'set' && picked) onChange(isoDate(picked));
          }}
        />
      ) : null}
    </View>
  );
}
