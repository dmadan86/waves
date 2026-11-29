/**
 * The one-time "send a summary to AI?" bottom sheet for Personal -> Ask about
 * my spending. The words are the privacy policy's: only a summary leaves the
 * phone. "Allow" and "Not now" are decided by the caller; dismissing is "Not now".
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { Button, iconSize, Sheet, Text, useTheme } from '@waves/ui';

import { useStrings } from '@/i18n';

/** The friendly robot, built from theme-tinted views; shared with the Ask screen's intro. */
export function AiRobot(): React.JSX.Element {
  const theme = useTheme();
  const c = theme.color;
  const card = {
    backgroundColor: c.surface,
    borderColor: c.border,
    borderWidth: 1,
    borderRadius: theme.radius.sm,
  } as const;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ alignItems: 'center' }}>
        <View style={{ width: 4, height: 10, backgroundColor: c.brand }} />
        <View
          style={{
            width: 10,
            height: 10,
            borderRadius: 5,
            backgroundColor: c.brand,
            marginTop: -14,
          }}
        />
        <View
          style={{
            ...card,
            width: 68,
            height: 56,
            marginTop: 4,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 24,
          }}
        >
          <View
            style={{
              width: 50,
              height: 30,
              borderRadius: 15,
              backgroundColor: c.brandPressed,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
            }}
          >
            <View style={{ width: 8, height: 12, borderRadius: 4, backgroundColor: c.brandSoft }} />
            <View style={{ width: 8, height: 12, borderRadius: 4, backgroundColor: c.brandSoft }} />
          </View>
        </View>
      </View>
    </View>
  );
}

/** Robot, a chart card and a donut card on a soft blob; theme tints only, no raster. */
function ConsentArt(): React.JSX.Element {
  const theme = useTheme();
  const c = theme.color;
  const card = {
    backgroundColor: c.surface,
    borderColor: c.border,
    borderWidth: 1,
    borderRadius: theme.radius.sm,
  } as const;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        height: 116,
        borderRadius: theme.radius.xl,
        backgroundColor: c.brandSoft,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.spacing.lg,
      }}
    >
      <AiRobot />
      <View style={{ gap: theme.spacing.xs }}>
        <View
          style={{
            ...card,
            width: 64,
            height: 40,
            padding: theme.spacing.xs,
            flexDirection: 'row',
            alignItems: 'flex-end',
            gap: 4,
          }}
        >
          {[0.4, 0.65, 0.9].map((h) => (
            <View
              key={h}
              style={{ flex: 1, height: `${h * 100}%`, borderRadius: 2, backgroundColor: c.brand }}
            />
          ))}
        </View>
        <View
          style={{ ...card, width: 64, height: 40, alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name="pie-chart" size={iconSize.lg} color={c.brand} />
        </View>
      </View>
    </View>
  );
}

export function AiConsentSheet({
  visible,
  onAllow,
  onNotNow,
}: {
  visible: boolean;
  onAllow: () => void;
  onNotNow: () => void;
}): React.JSX.Element {
  const theme = useTheme();
  const { t } = useStrings();
  const p = t.spacePrivacy;
  return (
    <Sheet visible={visible} onClose={onNotNow} closeLabel={t.common.close} padded={false}>
      <View style={{ paddingHorizontal: theme.spacing.lg, gap: theme.spacing.md }}>
        <ConsentArt />
        <Text variant="title" accessibilityRole="header">
          {p.aiConsentTitle}
        </Text>
        <Text tone="muted">{p.aiConsentBody}</Text>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.spacing.sm,
            backgroundColor: theme.color.brandSoft,
            borderRadius: theme.radius.sm,
            paddingVertical: theme.spacing.sm,
            paddingHorizontal: theme.spacing.md,
          }}
        >
          <Ionicons name="lock-closed" size={iconSize.md} color={theme.color.brand} />
          <Text variant="caption" style={{ flex: 1, color: theme.color.brand }}>
            {p.aiConsentStrip}
          </Text>
        </View>
        <View style={{ gap: theme.spacing.sm }}>
          <Button label={p.aiConsentAllow} variant="brand" fullWidth onPress={onAllow} />
          <Button label={p.aiConsentNotNow} variant="secondary" fullWidth onPress={onNotNow} />
        </View>
      </View>
    </Sheet>
  );
}
