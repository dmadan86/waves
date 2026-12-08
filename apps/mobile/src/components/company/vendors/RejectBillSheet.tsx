import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { Button, Row, Sheet, Text, useTheme } from '@waves/ui';

import { useStrings } from '@/i18n';

/**
 * Rejecting a vendor's bill: two quick reasons that fill the note, or type your own. The note is
 * optional and is what the vendor reads under "Rejected".
 */
export function RejectBillSheet({
  visible,
  pending = false,
  onClose,
  onReject,
}: {
  visible: boolean;
  pending?: boolean;
  onClose: () => void;
  onReject: (note: string) => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.companyVendors;
  const [note, setNote] = useState('');
  const presets = [s.rejectWrongAmount, s.rejectNotOurs];
  const close = () => {
    setNote('');
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={close} closeLabel={t.common.close}>
      <View style={{ gap: theme.spacing.lg }}>
        <Text variant="title">{s.rejectWhy}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
          {presets.map((label) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              onPress={() => setNote(label)}
              style={{
                paddingHorizontal: theme.spacing.md,
                paddingVertical: theme.spacing.sm,
                borderRadius: theme.radius.lg,
                backgroundColor: note === label ? theme.color.brandSoft : theme.color.surfaceMuted,
              }}
            >
              <Text variant="caption" style={{ fontWeight: '600' }}>
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
        <TextInput
          value={note}
          onChangeText={setNote}
          multiline
          maxLength={500}
          editable={!pending}
          accessibilityLabel={s.rejectWhy}
          placeholder={s.rejectNote}
          placeholderTextColor={theme.color.textFaint}
          style={{
            minHeight: 88,
            textAlignVertical: 'top',
            borderWidth: 1,
            borderColor: theme.color.border,
            borderRadius: theme.radius.lg,
            paddingHorizontal: theme.spacing.md,
            paddingVertical: theme.spacing.sm,
            fontSize: 16,
            color: theme.color.text,
            backgroundColor: theme.color.surface,
          }}
        />
        <Row style={{ gap: theme.spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Button label={t.common.cancel} variant="secondary" fullWidth onPress={close} />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              label={s.reject}
              fullWidth
              // A rejection needs a reason (the server refuses one without): the vendor answers it.
              disabled={pending || note.trim() === ''}
              onPress={() => {
                const text = note.trim();
                if (!text) return;
                setNote('');
                onReject(text);
              }}
            />
          </View>
        </Row>
      </View>
    </Sheet>
  );
}
