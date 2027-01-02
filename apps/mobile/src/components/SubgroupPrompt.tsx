import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';
import { directionalIcon, iconSize, Text, useTheme } from '@waves/ui';

import { isViewer, type GroupRow, type MemberRow } from '@/data/types';
import { useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { useDismissed } from '@/lib/dismissed';
import { hasFamilies } from '@/lib/families';
import { useFlagEnabled } from '@/lib/flags';
import { groupSettingsRows } from '@/lib/groupSettingsRows';
import { router } from '@/lib/navigation';

/** Two couples: the smallest group where paying together changes who owes whom. */
export const SUBGROUP_PROMPT_FROM = 4;

/** Whether to suggest subgroups: an admin can make them, the group is big enough, and has none. */
export function suggestsSubgroups(
  group: GroupRow,
  members: readonly MemberRow[],
  viewerId: string | null,
): boolean {
  const here = members.filter((member) => !member.left_at);
  return (
    group.isDemo !== true &&
    groupSettingsRows(group).families &&
    !hasFamilies(group.units) &&
    here.length >= SUBGROUP_PROMPT_FROM &&
    here.some((member) => isViewer(member, viewerId) && member.role === 'admin')
  );
}

/** "Anyone here paying together?": one closable card that opens the Subgroups screen. */
export function SubgroupPrompt({
  group,
  members,
}: {
  group: GroupRow;
  members: readonly MemberRow[];
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const viewerId = useViewerId();
  const enabled = useFlagEnabled('group_units');
  const { dismissed, dismiss } = useDismissed(`group.subgroups.${group.id}`, viewerId);
  if (!enabled || dismissed !== false || !suggestsSubgroups(group, members, viewerId)) return null;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: theme.spacing.xl,
        borderRadius: theme.radius.lg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.color.border,
        backgroundColor: theme.color.brandSoft,
      }}
    >
      <Pressable
        testID="subgroup-prompt"
        accessibilityRole="button"
        accessibilityLabel={`${t.families.promptTitle} ${t.families.promptBody} ${t.families.create}`}
        onPress={() => router.push(`/group/${group.id}/families`)}
        style={({ pressed }) => ({
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.md,
          padding: theme.spacing.md,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Ionicons name="people" size={iconSize.xl} color={theme.color.brand} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text variant="subheading">{t.families.promptTitle}</Text>
          <Text variant="caption" tone="muted">
            {t.families.promptBody}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 4 }}>
            <Text variant="caption" style={{ color: theme.color.brand, fontWeight: '700' }}>
              {t.families.create}
            </Text>
            <Ionicons
              name={directionalIcon('chevron-forward')}
              size={iconSize.sm}
              color={theme.color.brand}
            />
          </View>
        </View>
      </Pressable>
      <Pressable
        testID="subgroup-prompt-close"
        accessibilityRole="button"
        accessibilityLabel={t.common.close}
        onPress={dismiss}
        style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        <Ionicons name="close" size={iconSize.md} color={theme.color.textMuted} />
      </Pressable>
    </View>
  );
}
