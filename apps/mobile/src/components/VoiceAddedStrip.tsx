/**
 * "N added by voice": the slim strip over a space's list while entries spoken
 * into it are still unseen. With one entry and the list's live ids, tapping opens
 * that expense so it can be checked, changed or deleted; otherwise tapping, or
 * leaving the list, only marks them seen (which also clears the dot on the
 * space's Home card).
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { Pressable } from 'react-native';

import { Text, iconSize, useTheme } from '@waves/ui';

import { plural, useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { markVoiceSeen, useVoiceAdded, useVoiceNewCount } from '@/lib/voiceSpaceStore';

export function VoiceAddedStrip({
  groupId,
  live,
}: {
  groupId: string;
  /** The ids on the list now, so a deleted or moved entry is not counted. */
  live?: ReadonlySet<string>;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const { newIds } = useVoiceAdded();
  const newCount = useVoiceNewCount();
  useFocusEffect(() => () => markVoiceSeen(groupId));
  const ids = live ? newIds(groupId, live) : null;
  const count = ids ? ids.length : newCount(groupId);
  if (count === 0) return null;
  // One expense on a group's list: open it, where it can be edited or deleted.
  const only = ids?.length === 1 ? ids[0] : null;
  const onPress = () => {
    markVoiceSeen(groupId);
    if (only) router.push(`/group/${groupId}/expense/${only}`);
  };
  return (
    <Pressable
      hitSlop={{ top: 2, bottom: 2 }}
      accessibilityRole="button"
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
        backgroundColor: theme.color.brandSoft,
        borderRadius: theme.radius.md,
        paddingHorizontal: theme.spacing.md,
        minHeight: 40,
      }}
    >
      <Ionicons name="mic-outline" size={iconSize.md} color={theme.color.brand} />
      <Text variant="caption" style={{ flex: 1 }}>
        {plural(locale, count, t.spaces.addedByVoice)}
      </Text>
      {only ? (
        <Ionicons name="chevron-forward" size={iconSize.sm} color={theme.color.textMuted} />
      ) : null}
    </Pressable>
  );
}
