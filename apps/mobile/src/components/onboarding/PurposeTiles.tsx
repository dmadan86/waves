/** The "what do you use Waves for" choices, pick any: first run and Settings draw the same tiles. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { PURPOSES, type Purpose } from '@waves/core';
import { iconSize, Text, useTheme, type TintName } from '@waves/ui';

import { useStrings } from '@/i18n';

const TILES: Record<Purpose, { icon: keyof typeof Ionicons.glyphMap; tint: TintName }> = {
  trip: { icon: 'airplane-outline', tint: 'sky' },
  flat: { icon: 'home-outline', tint: 'peach' },
  family: { icon: 'people-outline', tint: 'mint' },
  work: { icon: 'receipt-outline', tint: 'coral' },
  own: { icon: 'wallet-outline', tint: 'lilac' },
};

export function PurposeTiles({
  picked,
  disabled = false,
  onToggle,
}: {
  picked: readonly Purpose[];
  disabled?: boolean;
  onToggle: (key: Purpose) => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.firstRun;
  return (
    <View style={{ gap: 8 }}>
      {PURPOSES.map((key) => {
        const on = picked.includes(key);
        const tint = theme.tint[TILES[key].tint];
        return (
          <Pressable
            key={key}
            disabled={disabled}
            onPress={() => onToggle(key)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on, disabled }}
            accessibilityLabel={s.intents[key]}
            style={{
              minHeight: 60,
              paddingHorizontal: 14,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              borderRadius: theme.radius.xxl,
              borderWidth: on ? 2 : 1,
              borderColor: on ? theme.color.brand : theme.color.border,
              backgroundColor: on ? theme.color.brandSoft : theme.color.surface,
            }}
          >
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: tint.bg,
              }}
            >
              <Ionicons name={TILES[key].icon} size={iconSize.lg} color={tint.ink} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="subheading">{s.intents[key]}</Text>
              <Text variant="caption" tone="muted">
                {s.intentSub[key]}
              </Text>
            </View>
            <View
              style={{
                width: 24,
                height: 24,
                borderRadius: 12,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: on ? 0 : 1.5,
                borderColor: theme.color.border,
                backgroundColor: on ? theme.color.brand : 'transparent',
              }}
            >
              {on ? (
                <Ionicons name="checkmark" size={iconSize.sm} color={theme.color.onBrand} />
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
