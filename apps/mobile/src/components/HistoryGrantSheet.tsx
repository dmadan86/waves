import { View } from 'react-native';

import { type e2ee } from '@waves/core';
import { Button, Sheet, Text, useTheme } from '@waves/ui';

import { useStrings } from '@/i18n';

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

/** What a new Family member may see of past bills: one tap, no date picker. Irreversible. */
export function HistoryGrantSheet({
  visible,
  onPick,
  onClose,
}: {
  visible: boolean;
  onPick: (grant: e2ee.HistoryGrant) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.e2eeTrust;
  return (
    <Sheet visible={visible} onClose={onClose} closeLabel={t.common.close}>
      <View style={{ padding: theme.spacing.lg, gap: theme.spacing.sm }}>
        <Text variant="title">{s.grantTitle}</Text>
        <Text tone="muted">{s.grantHelp}</Text>
        <Button testID="grant-all" label={s.grantAll} onPress={() => onPick({ mode: 'all' })} />
        <Button
          testID="grant-year"
          label={s.grantYear}
          onPress={() => onPick({ mode: 'from', from: Date.now() - YEAR_MS })}
        />
        <Button
          testID="grant-none"
          label={s.grantNone}
          onPress={() => onPick({ mode: 'none', since: Date.now() })}
        />
      </View>
    </Sheet>
  );
}
