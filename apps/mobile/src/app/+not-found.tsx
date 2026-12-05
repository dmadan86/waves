/**
 * Any link the app has no screen for (an old or mistyped link) lands here
 * instead of Expo Router's developer "Unmatched Route" page.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { Button, Screen, Text, useTheme } from '@waves/ui';

import { useStrings } from '@/i18n';
import { router } from '@/lib/navigation';

/** The mockup's picture: a soft blob, a browser window, a blue ✕ badge and three rays — drawn, not an image. */
function LostPicture() {
  const theme = useTheme();
  const brand = theme.color.brand;
  const line = theme.color.border;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: 200, height: 170, alignItems: 'center', justifyContent: 'center' }}
    >
      <View
        style={{
          position: 'absolute',
          width: 190,
          height: 150,
          borderRadius: 75,
          backgroundColor: theme.color.brandSoft,
          transform: [{ rotate: '-8deg' }],
        }}
      />
      <View
        style={{
          width: 120,
          height: 100,
          borderRadius: 10,
          backgroundColor: theme.color.surface,
          borderWidth: 2,
          borderColor: `${brand}55`,
          overflow: 'hidden',
          transform: [{ rotate: '-4deg' }],
        }}
      >
        <View
          style={{
            height: 22,
            backgroundColor: `${brand}66`,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            paddingHorizontal: 8,
          }}
        >
          {[0, 1, 2].map((i) => (
            <View
              key={i}
              style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.color.surface }}
            />
          ))}
        </View>
        <View style={{ padding: 10, gap: 6 }}>
          <View style={{ width: 80, height: 6, borderRadius: 3, backgroundColor: line }} />
          <View style={{ width: 54, height: 6, borderRadius: 3, backgroundColor: line }} />
          <View style={{ width: 56, height: 24, borderRadius: 4, backgroundColor: line }} />
        </View>
      </View>
      <View
        style={{
          position: 'absolute',
          right: 38,
          bottom: 22,
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: brand,
          borderWidth: 3,
          borderColor: theme.color.surface,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name="close" size={26} color={theme.color.onBrand} />
      </View>
      {[
        { top: 0, right: 60, deg: 0 },
        { top: 4, right: 44, deg: 35 },
        { top: 18, right: 32, deg: 65 },
      ].map((r) => (
        <View
          key={r.deg}
          style={{
            position: 'absolute',
            top: r.top,
            right: r.right,
            width: 3,
            height: 14,
            borderRadius: 2,
            backgroundColor: brand,
            transform: [{ rotate: `${r.deg}deg` }],
          }}
        />
      ))}
    </View>
  );
}

export default function NotFoundScreen() {
  const theme = useTheme();
  const { t } = useStrings();
  return (
    <Screen>
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          padding: theme.spacing.xl,
          // Sit a little above centre, as in the design.
          paddingBottom: 140,
          gap: theme.spacing.md,
        }}
      >
        <LostPicture />
        <Text
          align="center"
          style={{ fontSize: 24, fontWeight: '800', marginTop: theme.spacing.sm }}
        >
          {t.lostPage.title}
        </Text>
        <Text tone="muted" align="center" style={{ fontSize: 16 }}>
          {t.lostPage.body}
        </Text>
        <Button
          label={t.lostPage.action}
          onPress={() => router.replace('/')}
          style={{ alignSelf: 'center', minWidth: '58%', marginTop: theme.spacing.md }}
        />
      </View>
    </Screen>
  );
}
