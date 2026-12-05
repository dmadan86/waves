/**
 * Any link the app has no screen for (an old or mistyped link) lands here
 * instead of Expo Router's developer "Unmatched Route" page.
 */

import { ScrollView } from 'react-native';

import { Button, Screen, Text, useTheme } from '@waves/ui';

import { LostPicture } from '@/components/LostPicture';
import { useStrings } from '@/i18n';
import { router } from '@/lib/navigation';

export default function NotFoundScreen() {
  const theme = useTheme();
  const { t } = useStrings();
  return (
    <Screen>
      {/* Scrolls on a short screen or with large text, so the button stays reachable. */}
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          alignItems: 'center',
          justifyContent: 'center',
          padding: theme.spacing.xl,
          // Sit a little above centre, as in the design.
          paddingBottom: 120,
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
      </ScrollView>
    </Screen>
  );
}
