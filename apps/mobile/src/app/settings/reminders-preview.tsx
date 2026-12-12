/** One switch to try Family reminders on this phone before the feature flag reaches everyone. */

import { View } from 'react-native';

import { Screen, Text, Toggle, useTheme } from '@waves/ui';

import { ListCard, ListItem } from '@/components/standard';
import { PlainHeader } from '@/components/standard/PlainHeader';
import { useStrings } from '@/i18n';
import { setRemindersPreview, useRemindersPreview } from '@/lib/familyReminders/enabled';
import { router } from '@/lib/navigation';

export default function RemindersPreviewScreen() {
  const theme = useTheme();
  const { t } = useStrings();
  const r = t.reminders.labs;
  const on = useRemindersPreview();
  return (
    <Screen edges={[]}>
      <PlainHeader title={r.title} onBack={() => router.back()} />
      <View style={{ paddingHorizontal: theme.spacing.lg, gap: theme.spacing.md }}>
        <ListCard>
          <ListItem
            title={r.toggle}
            subtitle={r.hint}
            titleLines={2}
            trailing={
              <View testID="reminders-preview-toggle">
                <Toggle
                  value={on}
                  onValueChange={(next) => void setRemindersPreview(next)}
                  accessibilityLabel={r.toggle}
                />
              </View>
            }
          />
        </ListCard>
        <Text variant="caption" tone="muted">
          {t.reminders.local}
        </Text>
      </View>
    </Screen>
  );
}
