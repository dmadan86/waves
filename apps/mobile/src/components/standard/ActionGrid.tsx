/**
 * The All actions look, shared: the search box and the tinted icon tile. All actions and the
 * Business More screen both draw these so the two never drift.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Row, Text, useTheme } from '@waves/ui';

import { ACTION_COLORS, TILE_TINT } from '@/lib/actionPalette';
import type { ActionColor } from '@/lib/allActions';

export const ACTION_GAP = 8;
export const ACTION_PAD = 16;
/**
 * Four tiles a row, edge to edge inside the page padding; three once the system font is
 * enlarged, so a single word ("Departments") still fits a tile without splitting.
 */
export const actionTileWidth = (screenWidth: number, fontScale = 1): number => {
  const perRow = fontScale > 1.15 ? 3 : 4;
  return (screenWidth - 2 * ACTION_PAD - (perRow - 1) * ACTION_GAP) / perRow;
};

export function ActionSearch({
  value,
  onChange,
  placeholder,
  testID,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <Row
      style={[
        styles.search,
        { backgroundColor: theme.color.surface, borderColor: theme.color.border },
      ]}
    >
      <Ionicons name="search" size={18} color={theme.color.textMuted} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={theme.color.textMuted}
        accessibilityLabel={placeholder}
        testID={testID}
        returnKeyType="search"
        style={[styles.input, { color: theme.color.text }]}
      />
    </Row>
  );
}

export function ActionGrid({ children }: { children: React.ReactNode }) {
  return <View style={styles.grid}>{children}</View>;
}

export function ActionTileButton({
  width,
  label,
  accessibilityLabel,
  icon,
  color,
  badge,
  onPress,
}: {
  width: number;
  label: string;
  accessibilityLabel?: string;
  icon: string;
  color: ActionColor;
  /** A count needing action (red) or a running total (brand). */
  badge?: { n: number; red?: boolean };
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        {
          width,
          backgroundColor: theme.color.surface,
          borderColor: theme.color.border,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <View style={[styles.disc, { backgroundColor: ACTION_COLORS[color] + TILE_TINT }]}>
        <Ionicons
          name={icon as keyof typeof Ionicons.glyphMap}
          size={20}
          color={ACTION_COLORS[color]}
        />
      </View>
      <Text
        variant="micro"
        numberOfLines={2}
        // A long single word shrinks to fit rather than breaking mid-word.
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        style={styles.label}
      >
        {label}
      </Text>
      {badge ? (
        <View
          style={[
            styles.badge,
            { backgroundColor: badge.red ? theme.color.negative : theme.color.brand },
          ]}
        >
          <Text variant="micro" style={{ color: theme.color.onBrand, fontWeight: '800' }}>
            {badge.n}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  search: {
    alignItems: 'center',
    gap: 8,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: { flex: 1, fontSize: 14, paddingVertical: 0 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: ACTION_GAP },
  tile: {
    minHeight: 80,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    // From the top, not centred: a two-line label must not lift its disc above
    // the one-line tiles beside it.
    justifyContent: 'flex-start',
    gap: 6,
    paddingHorizontal: 4,
    paddingTop: 14,
    paddingBottom: 6,
  },
  disc: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 11.5, lineHeight: 14, fontWeight: '600', textAlign: 'center' },
  badge: {
    position: 'absolute',
    top: 4,
    end: 4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
