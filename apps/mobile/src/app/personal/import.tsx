/**
 * Bring history into Personal: the one place the import entries open. Three
 * ways in, each its own screen: a bank statement (PDF, CSV, OFX or a photo),
 * another app's export or a spreadsheet (CSV, Excel), and Money Manager's
 * Excel export as a shortcut.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { ScrollView, View } from 'react-native';

import { iconSize, Screen, Text, useTheme } from '@waves/ui';

import { PersonalGuard } from '@/components/PersonalGuard';
import { ListRow, PlainHeader, RowTile, StandardCard } from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { router } from '@/lib/navigation';

type Way = {
  readonly key: string;
  readonly icon: keyof typeof Ionicons.glyphMap;
  readonly title: string;
  readonly hint: string;
  readonly route:
    '/captures/statement' | '/personal/import-spreadsheet' | '/personal/import-money-manager';
};

export default function ImportChooserScreen() {
  return (
    <PersonalGuard>
      <ImportChooser />
    </PersonalGuard>
  );
}

function ImportChooser() {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.ledgerImport.chooser;
  const clearance = useBottomClearance() + theme.spacing.xl;
  const [collapseRef, collapse] = useCollapsingTitle();

  const ways: readonly Way[] = [
    {
      key: 'bank',
      icon: 'document-text-outline',
      title: s.bank,
      hint: s.bankHint,
      route: '/captures/statement',
    },
    {
      key: 'sheet',
      icon: 'grid-outline',
      title: s.sheet,
      hint: s.sheetHint,
      route: '/personal/import-spreadsheet',
    },
    {
      key: 'mm',
      icon: 'wallet-outline',
      title: s.mm,
      hint: s.mmHint,
      route: '/personal/import-money-manager',
    },
  ];

  return (
    <Screen edges={[]}>
      <PlainHeader title={s.title} collapse={collapse} />
      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance,
          gap: theme.spacing.lg,
        }}
        showsVerticalScrollIndicator={false}
      >
        <LargeTitle collapse={collapse} title={s.title} />
        <Text variant="body" style={{ color: theme.color.textMuted }}>
          {s.intro}
        </Text>
        <StandardCard style={{ paddingVertical: theme.spacing.sm }}>
          {ways.map((way, index) => (
            <View key={way.key}>
              <ListRow
                leading={
                  <RowTile tint={theme.color.brandSoft}>
                    <Ionicons name={way.icon} size={iconSize.lg} color={theme.color.brand} />
                  </RowTile>
                }
                title={way.title}
                subtitle={way.hint}
                subtitleLines={3}
                onPress={() => router.push(way.route)}
                divider={index < ways.length - 1}
              />
            </View>
          ))}
        </StandardCard>
      </ScrollView>
    </Screen>
  );
}
