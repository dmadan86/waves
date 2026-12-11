/**
 * The pieces of the new fee or cost form: the name field with its tag tile, the quick-name chips
 * and the category tiles. Every colour is a theme token, so dark mode follows; every row is laid
 * out start-to-end, so RTL mirrors it; every control is at least 44pt tall.
 */

import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, TextInput, View } from 'react-native';

import { CHILD_ITEM_PRESETS, type ChildItemCategory, type ChildItemPreset } from '@waves/core';
import { iconSize, Text, useTheme } from '@waves/ui';

import { ITEM_CATEGORY_TILES, itemCategoryLook } from '@/lib/kidsItemForm';
import { CHILD_PRESET_ICON } from '@/lib/kidsText';

const TOUCH = 44;

/** A large rounded input with a tag tile at its start; the border turns brand while focused. */
export function ItemNameField({
  value,
  onChange,
  placeholder,
  label,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  label: string;
  disabled: boolean;
}) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.md,
        minHeight: 60,
        paddingHorizontal: theme.spacing.md,
        borderRadius: theme.radius.xxl,
        borderWidth: focused ? 2 : 1,
        borderColor: focused ? theme.color.brand : theme.color.border,
        backgroundColor: theme.color.surface,
      }}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: theme.radius.pill,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.brandSoft,
        }}
      >
        <Ionicons name="pricetag-outline" size={iconSize.md} color={theme.color.brand} />
      </View>
      <TextInput
        value={value}
        onChangeText={onChange}
        editable={!disabled}
        placeholder={placeholder}
        placeholderTextColor={theme.color.textFaint}
        accessibilityLabel={label}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        returnKeyType="done"
        style={{
          flex: 1,
          minHeight: TOUCH,
          fontSize: theme.typography.subheading.fontSize,
          color: theme.color.text,
          paddingVertical: theme.spacing.sm,
        }}
      />
    </View>
  );
}

/** The quick names as icon chips that wrap; the one the name matches wears the soft brand fill. */
export function QuickNameChips({
  selected,
  label,
  onPick,
  disabled,
}: {
  selected: ChildItemPreset | null;
  label: (p: ChildItemPreset) => string;
  onPick: (p: ChildItemPreset) => void;
  disabled: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
      {CHILD_ITEM_PRESETS.map((p) => {
        const on = p === selected;
        return (
          <Pressable
            key={p}
            accessibilityRole="button"
            accessibilityLabel={label(p)}
            accessibilityState={{ selected: on, disabled }}
            disabled={disabled}
            onPress={() => onPick(p)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.spacing.sm,
              minHeight: TOUCH,
              paddingHorizontal: theme.spacing.lg,
              borderRadius: theme.radius.pill,
              borderWidth: 1,
              borderColor: on ? theme.color.brandSoft : theme.color.border,
              backgroundColor: on ? theme.color.brandSoft : theme.color.surface,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Ionicons name={CHILD_PRESET_ICON[p]} size={iconSize.lg} color={theme.color.brand} />
            <Text
              variant="body"
              style={{ color: theme.color.text, fontWeight: on ? '600' : '400' }}
            >
              {label(p)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Eight tiles, four to a row: a tinted glyph square over the label. One can be chosen. */
export function CategoryGrid({
  value,
  label,
  onPick,
  disabled,
}: {
  value: ChildItemCategory | null;
  label: (c: ChildItemCategory) => string;
  onPick: (c: ChildItemCategory) => void;
  disabled: boolean;
}) {
  const theme = useTheme();
  const rows = [ITEM_CATEGORY_TILES.slice(0, 4), ITEM_CATEGORY_TILES.slice(4, 8)];
  return (
    <View style={{ gap: theme.spacing.sm }}>
      {rows.map((row) => (
        <View key={row.join()} style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
          {row.map((c) => {
            const on = c === value;
            const look = itemCategoryLook(c);
            const tint = theme.tint[look.tint];
            return (
              <Pressable
                key={c}
                accessibilityRole="button"
                accessibilityLabel={label(c)}
                accessibilityState={{ selected: on, disabled }}
                disabled={disabled}
                onPress={() => onPick(c)}
                style={({ pressed }) => ({
                  flex: 1,
                  alignItems: 'center',
                  gap: theme.spacing.sm,
                  paddingVertical: theme.spacing.md,
                  paddingHorizontal: theme.spacing.xs,
                  borderRadius: theme.radius.xxl,
                  borderWidth: on ? 2 : 1,
                  borderColor: on ? theme.color.brand : theme.color.border,
                  backgroundColor: on ? theme.color.brandSoft : theme.color.surface,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <View
                  style={{
                    width: TOUCH,
                    height: TOUCH,
                    borderRadius: theme.radius.lg,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: tint.bg,
                  }}
                >
                  <Ionicons name={look.icon} size={iconSize.xxl} color={tint.ink} />
                </View>
                <Text
                  variant="caption"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={{ color: theme.color.text, fontWeight: '600' }}
                >
                  {label(c)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
