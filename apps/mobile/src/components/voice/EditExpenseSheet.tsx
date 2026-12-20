/**
 * The bottom sheet one tapped expense opens: its fields (the caller's editors,
 * the same ones the review has always used) and the two ways out, Done and
 * Remove expense. The review updates as the fields change.
 */

import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Button, Sheet, useTheme } from '@waves/ui';

import { useStrings } from '@/i18n';

export function EditExpenseSheet({
  visible,
  onDone,
  onRemove,
  children,
}: {
  visible: boolean;
  onDone: () => void;
  onRemove?: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  return (
    <Sheet
      visible={visible}
      onClose={onDone}
      closeLabel={t.common.close}
      title={t.askWaves.editExpense}
      style={{
        backgroundColor: theme.color.bg,
        paddingHorizontal: theme.spacing.xl,
        maxHeight: '85%',
      }}
    >
      <View style={{ gap: theme.spacing.md }}>
        {children}
        <Button label={t.voiceScreen.done} fullWidth onPress={onDone} />
        {onRemove ? (
          <Button label={t.askWaves.removeExpense} variant="ghost" fullWidth onPress={onRemove} />
        ) : null}
      </View>
    </Sheet>
  );
}
