/**
 * The recurring payment picker, shared by Personal and Family: a tile, the empty-state card with
 * the popular tiles, and the "Add a recurring payment" sheet (search, add your own, every section).
 * Tiles are a brand colour with a letter or glyph, never a logo.
 */

import { useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { getLocales } from 'expo-localization';
import { Pressable, ScrollView, View } from 'react-native';

import { Button, iconSize, Sheet, Text, useTheme } from '@waves/ui';

import { ListCard, ListItem, StandardCard } from '@/components/standard';
import { ActionSearch } from '@/components/standard/ActionGrid';
import { useStrings } from '@/i18n';
import {
  RECURRING_SECTIONS,
  popularFor,
  searchCatalog,
  type RecurringItem,
} from '@/lib/recurringCatalog';

const TILE = 64;

/** The device region, as the Home hero and the ad gates read it. */
export function useRecurringRegion(): string | null {
  return useMemo(() => {
    try {
      return getLocales()[0]?.regionCode ?? null;
    } catch {
      return null;
    }
  }, []);
}

function Tile({ item, onPress }: { item: RecurringItem; onPress: (item: RecurringItem) => void }) {
  const theme = useTheme();
  const fg = item.fg ?? '#FFFFFF';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.name}
      testID={`recurring-tile-${item.id}`}
      onPress={() => onPress(item)}
      style={({ pressed }) => ({
        width: '25%',
        alignItems: 'center',
        gap: theme.spacing.xs,
        paddingVertical: theme.spacing.xs,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <View
        style={{
          width: TILE,
          height: TILE,
          borderRadius: theme.radius.lg,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: item.color,
          borderWidth: item.fg ? 1 : 0,
          borderColor: theme.color.border,
        }}
      >
        {item.icon ? (
          <Ionicons name={item.icon as keyof typeof Ionicons.glyphMap} size={28} color={fg} />
        ) : (
          <Text
            style={{ color: fg, fontSize: item.mark.length > 2 ? 18 : 24, fontWeight: '800' }}
            numberOfLines={1}
          >
            {item.mark}
          </Text>
        )}
      </View>
      <Text variant="caption" numberOfLines={2} style={{ textAlign: 'center' }}>
        {item.name}
      </Text>
    </Pressable>
  );
}

function Grid({
  items,
  onPick,
}: {
  items: readonly RecurringItem[];
  onPick: (item: RecurringItem) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      {items.map((item) => (
        <Tile key={item.id} item={item} onPress={onPick} />
      ))}
    </View>
  );
}

/** The empty state: twelve popular tiles and a way into the full list. */
export function RecurringPickerCard({
  onPick,
  onSeeAll,
}: {
  onPick: (item: RecurringItem) => void;
  onSeeAll: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const region = useRecurringRegion();
  return (
    <StandardCard style={{ gap: theme.spacing.md, padding: theme.spacing.lg }}>
      <View style={{ gap: theme.spacing.xs }}>
        <Text style={{ fontWeight: '700' }} accessibilityRole="header">
          {t.recurringPicker.title}
        </Text>
        <Text variant="caption" tone="muted">
          {t.recurringPicker.sub}
        </Text>
      </View>
      <Grid items={popularFor(region)} onPick={onPick} />
      <Button
        fullWidth
        variant="secondary"
        label={t.recurringPicker.seeAll}
        testID="recurring-see-all"
        onPress={onSeeAll}
      />
    </StandardCard>
  );
}

/** The full sheet. The caller closes it and navigates in `onPick` / `onOwn`. */
export function RecurringPickerSheet({
  visible,
  onClose,
  onPick,
  onOwn,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (item: RecurringItem) => void;
  onOwn: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const region = useRecurringRegion();
  const [query, setQuery] = useState('');
  const found = useMemo(() => searchCatalog(region, query), [region, query]);
  const searching = query.trim().length > 0;
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      closeLabel={t.common.close}
      title={t.recurringPicker.sheetTitle}
      style={{ maxHeight: '90%' }}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: theme.spacing.md, paddingBottom: theme.spacing.lg }}
      >
        <ActionSearch
          value={query}
          onChange={setQuery}
          placeholder={t.recurringPicker.search}
          testID="recurring-search"
        />
        <ListCard>
          <ListItem
            testID="recurring-add-own"
            title={t.recurringPicker.addOwn}
            subtitle={t.recurringPicker.addOwnSub}
            leading={
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: theme.radius.md,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: theme.color.brandSoft,
                }}
              >
                <Ionicons name="add" size={iconSize.lg} color={theme.color.brand} />
              </View>
            }
            chevron
            onPress={onOwn}
          />
        </ListCard>
        {searching ? (
          found.length > 0 ? (
            <Grid items={found} onPick={onPick} />
          ) : (
            <Text tone="muted" style={{ textAlign: 'center' }}>
              {t.recurringPicker.noMatch}
            </Text>
          )
        ) : (
          RECURRING_SECTIONS.map((section) => {
            const items = found.filter((item) => item.section === section);
            return items.length > 0 ? (
              <View key={section} style={{ gap: theme.spacing.xs }}>
                <Text style={{ fontWeight: '700' }} accessibilityRole="header">
                  {t.recurringPicker.sections[section]}
                </Text>
                <Grid items={items} onPick={onPick} />
              </View>
            ) : null;
          })
        )}
      </ScrollView>
    </Sheet>
  );
}
