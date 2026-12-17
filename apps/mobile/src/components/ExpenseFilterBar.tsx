import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, TextInput, View } from 'react-native';

import { iconSize, Text, useTheme } from '@waves/ui';

/** Who paid: everything, what you paid for, or what somebody else paid. */
export type ExpenseScope = 'all' | 'mine' | 'others';

const FIELD_HEIGHT = 40;

/**
 * The Expenses tab's one search-and-filter row: a full-width search pill and a square
 * filter button (with a count badge while filters are on) that opens the Filter sheet.
 * Purely presentational: the screen owns the state and does the filtering.
 */
export function ExpenseFilterBar({
  filterCount,
  filterLabel,
  onOpenFilter,
  searchLabel,
  clearSearchLabel,
  query,
  onQuery,
  autoFocus = false,
}: {
  /** How many filters are on; 0 draws no badge. */
  filterCount: number;
  filterLabel: string;
  onOpenFilter: () => void;
  searchLabel: string;
  clearSearchLabel: string;
  query: string;
  onQuery: (next: string) => void;
  autoFocus?: boolean;
}): React.JSX.Element {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
        paddingHorizontal: theme.spacing.lg,
        paddingTop: theme.spacing.sm,
        paddingBottom: theme.spacing.sm,
      }}
    >
      <View
        style={{
          flex: 1,
          minWidth: 0,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.sm,
          minHeight: FIELD_HEIGHT,
          paddingHorizontal: theme.spacing.md,
          borderRadius: theme.radius.pill,
          backgroundColor: theme.color.surfaceMuted,
        }}
      >
        <Ionicons name="search" size={iconSize.md} color={theme.color.textMuted} />
        <TextInput
          autoFocus={autoFocus}
          value={query}
          onChangeText={onQuery}
          autoCapitalize="none"
          returnKeyType="search"
          accessibilityRole="search"
          accessibilityLabel={searchLabel}
          placeholder={searchLabel}
          placeholderTextColor={theme.color.textMuted}
          selectionColor={theme.color.brand}
          style={{ flex: 1, fontSize: 14, color: theme.color.text, paddingVertical: 0 }}
        />
        {query ? (
          <Pressable
            onPress={() => onQuery('')}
            accessibilityRole="button"
            accessibilityLabel={clearSearchLabel}
            hitSlop={8}
          >
            <Ionicons name="close-circle" size={iconSize.md} color={theme.color.textMuted} />
          </Pressable>
        ) : null}
      </View>
      <Pressable
        onPress={onOpenFilter}
        accessibilityRole="button"
        accessibilityLabel={filterLabel}
        style={({ pressed }) => ({
          width: FIELD_HEIGHT,
          height: FIELD_HEIGHT,
          borderRadius: theme.radius.md,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: filterCount > 0 ? theme.color.brandSoft : theme.color.surfaceMuted,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Ionicons
          name="options-outline"
          size={iconSize.md}
          color={filterCount > 0 ? theme.color.brand : theme.color.textMuted}
        />
        {filterCount > 0 ? (
          <View
            style={{
              position: 'absolute',
              top: -4,
              end: -4,
              minWidth: 16,
              height: 16,
              paddingHorizontal: 4,
              borderRadius: 8,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.color.brand,
            }}
          >
            <Text variant="micro" style={{ color: theme.color.onBrand, fontWeight: '700' }}>
              {String(filterCount)}
            </Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}
