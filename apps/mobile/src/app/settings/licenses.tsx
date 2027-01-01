import { ScrollView } from 'react-native';

import { Screen, Text, useTabBarClearance, useTheme } from '@waves/ui';

import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { PlainHeader } from '@/components/standard/PlainHeader';
import { ListCard, ListItem } from '@/components/standard';
import { useStrings } from '@/i18n';

/**
 * The open-source software Waves stands on.
 *
 * A flat, honest list: every direct runtime
 * dependency in `apps/mobile/package.json` (the workspace `@waves/*` packages
 * excepted, since they are the app itself). Each license identifier is the SPDX
 * string from that package's own `package.json` `license` field, read from the
 * installed tree — so the screen can be checked against the manifest the same
 * way the privacy copy can be checked against the code. Names are proper nouns
 * and stay in English across locales; only the surrounding words translate.
 *
 * Full per-package license text is not bundled (the app cannot read node_modules
 * at runtime), so this is an attribution notice, not a copy of every LICENSE file.
 * Regenerate it from `apps/mobile/package.json` when a dependency is added.
 */
const LICENSES: readonly { name: string; license: string }[] = [
  // Offline voice (`modules/waves-listen`): the engine with its packs, and the speech detector.
  { name: 'TinyASR', license: 'Apache-2.0' },
  { name: 'Silero VAD', license: 'MIT' },
  { name: '@expo/ui', license: 'MIT' },
  { name: '@expo/vector-icons', license: 'MIT' },
  { name: '@formatjs/intl-displaynames', license: 'MIT' },
  { name: '@formatjs/intl-getcanonicallocales', license: 'MIT' },
  { name: '@formatjs/intl-locale', license: 'MIT' },
  { name: '@formatjs/intl-pluralrules', license: 'MIT' },
  { name: '@formatjs/intl-relativetimeformat', license: 'MIT' },
  { name: '@microsoft/react-native-clarity', license: 'MIT' },
  { name: '@noble/ciphers', license: 'MIT' },
  { name: '@react-native-async-storage/async-storage', license: 'MIT' },
  { name: '@react-native-community/datetimepicker', license: 'MIT' },
  { name: '@react-native-firebase/app', license: 'Apache-2.0' },
  { name: '@react-native-firebase/app-check', license: 'Apache-2.0' },
  { name: '@react-native-firebase/auth', license: 'Apache-2.0' },
  { name: '@react-native-google-signin/google-signin', license: 'MIT' },
  { name: '@sentry/react-native', license: 'MIT' },
  { name: '@shopify/flash-list', license: 'MIT' },
  { name: '@siteed/audio-studio', license: 'MIT' },
  { name: '@supabase/supabase-js', license: 'MIT' },
  { name: '@tanstack/react-query', license: 'MIT' },
  { name: 'base64-arraybuffer', license: 'MIT' },
  { name: 'expo', license: 'MIT' },
  { name: 'expo-apple-authentication', license: 'MIT' },
  { name: 'expo-auth-session', license: 'MIT' },
  { name: 'expo-background-task', license: 'MIT' },
  { name: 'expo-blur', license: 'MIT' },
  { name: 'expo-build-properties', license: 'MIT' },
  { name: 'expo-camera', license: 'MIT' },
  { name: 'expo-clipboard', license: 'MIT' },
  { name: 'expo-constants', license: 'MIT' },
  { name: 'expo-contacts', license: 'MIT' },
  { name: 'expo-crypto', license: 'MIT' },
  { name: 'expo-dev-client', license: 'MIT' },
  { name: 'expo-device', license: 'MIT' },
  { name: 'expo-document-picker', license: 'MIT' },
  { name: 'expo-file-system', license: 'MIT' },
  { name: 'expo-font', license: 'MIT' },
  { name: 'expo-glass-effect', license: 'MIT' },
  { name: 'expo-haptics', license: 'MIT' },
  { name: 'expo-image', license: 'MIT' },
  { name: 'expo-image-manipulator', license: 'MIT' },
  { name: 'expo-image-picker', license: 'MIT' },
  { name: 'expo-linear-gradient', license: 'MIT' },
  { name: 'expo-linking', license: 'MIT' },
  { name: 'expo-local-authentication', license: 'MIT' },
  { name: 'expo-localization', license: 'MIT' },
  { name: 'expo-location', license: 'MIT' },
  { name: 'expo-network', license: 'MIT' },
  { name: 'expo-notifications', license: 'MIT' },
  { name: 'expo-print', license: 'MIT' },
  { name: 'expo-quick-actions', license: 'MIT' },
  { name: 'expo-router', license: 'MIT' },
  { name: 'expo-screen-capture', license: 'MIT' },
  { name: 'expo-screen-orientation', license: 'MIT' },
  { name: 'expo-secure-store', license: 'MIT' },
  { name: 'expo-sharing', license: 'MIT' },
  { name: 'expo-speech-recognition', license: 'MIT' },
  { name: 'expo-splash-screen', license: 'MIT' },
  { name: 'expo-sqlite', license: 'MIT' },
  { name: 'expo-status-bar', license: 'MIT' },
  { name: 'expo-symbols', license: 'MIT' },
  { name: 'expo-system-ui', license: 'MIT' },
  { name: 'expo-task-manager', license: 'MIT' },
  { name: 'expo-updates', license: 'MIT' },
  { name: 'expo-web-browser', license: 'MIT' },
  { name: 'pdfjs-dist', license: 'Apache-2.0' },
  { name: 'react', license: 'MIT' },
  { name: 'react-dom', license: 'MIT' },
  { name: 'react-native', license: 'MIT' },
  { name: 'react-native-document-scanner-plugin', license: 'MIT' },
  { name: 'react-native-draggable-flatlist', license: 'MIT' },
  { name: 'react-native-gesture-handler', license: 'MIT' },
  { name: 'react-native-get-sms-android', license: 'MIT' },
  { name: 'react-native-google-mobile-ads', license: 'Apache-2.0' },
  { name: 'react-native-maps', license: 'MIT' },
  { name: 'react-native-pager-view', license: 'MIT' },
  { name: 'react-native-purchases', license: 'MIT' },
  { name: 'react-native-qrcode-styled', license: 'MIT' },
  { name: 'react-native-qrcode-svg', license: 'MIT' },
  { name: 'react-native-reanimated', license: 'MIT' },
  { name: 'react-native-safe-area-context', license: 'MIT' },
  { name: 'react-native-screens', license: 'MIT' },
  { name: 'react-native-svg', license: 'MIT' },
  { name: 'react-native-url-polyfill', license: 'MIT' },
  { name: 'react-native-view-shot', license: 'MIT' },
  { name: 'react-native-web', license: 'MIT' },
  { name: 'react-native-webview', license: 'MIT' },
  { name: 'react-native-worklets', license: 'MIT' },
  { name: 'xlsx', license: 'Apache-2.0' },
];

/**
 * Artwork, which is not software and not bundled.
 *
 * The feedback cards draw illustrations fetched from a public bucket rather
 * than shipped inside the app (see `lib/art.ts`). They are still ours to
 * credit: Storyset's free licence requires attribution wherever the art
 * appears. The screen that shows them says so too; this is the permanent
 * record, in the place somebody goes looking for one.
 */
const ARTWORK: readonly { name: string; license: string }[] = [
  { name: 'Storyset (Freepik)', license: 'Free with attribution' },
];

export default function LicensesScreen() {
  const theme = useTheme();
  const clearance = useTabBarClearance();
  const [collapseRef, collapse] = useCollapsingTitle();
  const { t } = useStrings();

  return (
    <Screen edges={[]}>
      <PlainHeader title={t.privacy.licensesTitle} collapse={collapse} />

      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.xl,
          paddingBottom: clearance,
          paddingTop: theme.spacing.lg,
          gap: theme.spacing.xl,
        }}
        showsVerticalScrollIndicator={false}
      >
        <LargeTitle collapse={collapse} title={t.privacy.licensesTitle} />
        <Text variant="body" tone="muted">
          {t.privacy.licensesIntro}
        </Text>

        <ListCard>
          {LICENSES.map((lib, index) => (
            <ListItem
              key={lib.name}
              divider={index > 0}
              title={lib.name}
              amount={lib.license}
              amountTone="muted"
            />
          ))}
        </ListCard>

        <Text variant="subheading">{t.privacy.artworkTitle}</Text>

        <ListCard>
          {ARTWORK.map((item, index) => (
            <ListItem
              key={item.name}
              divider={index > 0}
              title={item.name}
              amount={item.license}
              amountTone="muted"
            />
          ))}
        </ListCard>

        <Text variant="micro" tone="muted">
          {t.privacy.licenseNote}
        </Text>
      </ScrollView>
    </Screen>
  );
}
