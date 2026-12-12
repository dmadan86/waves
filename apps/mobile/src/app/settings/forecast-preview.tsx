/** One switch to try Forecast on this phone before the feature flag reaches everyone. */

import { View } from 'react-native';

import { Screen, Text, Toggle, useTheme } from '@waves/ui';

import { ListCard, ListItem } from '@/components/standard';
import { PlainHeader } from '@/components/standard/PlainHeader';
import { useStrings } from '@/i18n';
import { setForecastPreview, useForecastPreview } from '@/lib/forecast/enabled';
import { router } from '@/lib/navigation';

export default function ForecastPreviewScreen() {
  const theme = useTheme();
  const { t } = useStrings();
  const f = t.forecast.labs;
  const on = useForecastPreview();
  return (
    <Screen edges={[]}>
      <PlainHeader title={f.title} onBack={() => router.back()} />
      <View style={{ paddingHorizontal: theme.spacing.lg, gap: theme.spacing.md }}>
        <ListCard>
          <ListItem
            title={f.toggle}
            subtitle={f.hint}
            titleLines={2}
            trailing={
              <View testID="forecast-preview-toggle">
                <Toggle
                  value={on}
                  onValueChange={(next) => void setForecastPreview(next)}
                  accessibilityLabel={f.toggle}
                />
              </View>
            }
          />
        </ListCard>
        <Text variant="caption" tone="muted">
          {t.forecast.local}
        </Text>
      </View>
    </Screen>
  );
}
