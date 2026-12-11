/**
 * Small pieces the household home and its forms share: a selectable chip and
 * the "Add family member" card (an invite to a phone number; they join with
 * their own Waves account).
 */
import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable } from 'react-native';

import { iconSize, Row, Text, useTheme } from '@waves/ui';

import { FamilyInviteForm } from '@/components/FamilyInviteForm';
import { StandardCard } from '@/components/standard';
import { useStrings } from '@/i18n';

export function Chip({
  label,
  selected,
  onPress,
  icon,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon?: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      hitSlop={{ top: 2, bottom: 2 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xs,
        minHeight: 40,
        paddingHorizontal: theme.spacing.md,
        borderRadius: theme.radius.pill,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? theme.color.brand : theme.color.border,
        backgroundColor: selected ? theme.color.brandSoft : theme.color.surface,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {icon ? (
        <Ionicons
          name={icon as keyof typeof Ionicons.glyphMap}
          size={iconSize.md}
          color={selected ? theme.color.brand : theme.color.textMuted}
        />
      ) : null}
      <Text variant="caption" style={{ fontWeight: selected ? '700' : '500' }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Collapsed to a "+ Add family member" row; opens to the invite-by-number form.
 *
 * Family members join with their own Waves account (a verified phone number),
 * so this never adds a name-only placeholder: the server refuses one in a
 * family or couple group (20270408090000_family_verified_members). The person
 * becomes a member when they accept, so there is no member id to hand back
 * here; `onAdded` is kept for callers and is not called.
 */
export function AddFamilyMember({
  groupId,
}: {
  groupId: string;
  onAdded?: (memberId: string) => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const h = t.hhome;
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={h.addMember}
        onPress={() => setOpen(true)}
        style={{ minHeight: 44, justifyContent: 'center' }}
      >
        <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
          <Ionicons name="person-add-outline" size={iconSize.md} color={theme.color.brand} />
          <Text tone="brand" style={{ fontWeight: '600' }}>
            {h.addMember}
          </Text>
        </Row>
      </Pressable>
    );
  }

  return (
    <StandardCard>
      <FamilyInviteForm groupId={groupId} onCancel={() => setOpen(false)} />
    </StandardCard>
  );
}
