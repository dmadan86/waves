/**
 * The household's header: Personal's own tab header bar (pill, bell, mic, ⋮) for a group. The pill
 * is the group's name, the bell opens its bills, the mic speaks into it, and the ⋮ holds its people
 * and settings. Every household tab root (Home, Transactions, Planning, Reports, Members) wears it.
 */
import { useState, type ReactNode } from 'react';
import { isPoolGroup, billUpcoming } from '@waves/core';

import { SpacePill } from '@/components/SpaceSwitcher';
import { TabHeaderBar } from '@/components/personal/PersonalTabHeader';
import type { OverflowMenuItem } from '@/components/OverflowMenu';
import { useGroupRecurring } from '@/data/groupRecurring';
import { useGroup } from '@/data/hooks';
import { todayIso } from '@/data/personal';
import { groupLabel } from '@/data/types';
import { useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { householdUpcomingRoute } from '@/lib/householdTab';
import { router } from '@/lib/navigation';

export function HouseholdTabHeader({
  groupId,
  title,
  actions,
  onBack,
  onBell,
}: {
  groupId: string;
  title?: string;
  actions?: ReactNode;
  onBack?: () => void;
  /** Home opens Upcoming in place; every other tab goes to it. */
  onBell?: () => void;
}) {
  const { t } = useStrings();
  const viewerId = useViewerId();
  const { group, everyone } = useGroup(groupId);
  const { rules } = useGroupRecurring(groupId);
  const [today] = useState(todayIso);
  const name = group.data?.name?.trim() || groupLabel(group.data, everyone.data ?? [], viewerId);
  const due = billUpcoming(rules, today, 3).some((row) => row.inDays <= 0);
  const at = (path: string) => ({ route: `/group/${groupId}/${path}` as never });
  const items: OverflowMenuItem[] = [
    // Personal's first row too: the private dates and reminders.
    {
      icon: 'alarm-outline',
      label: t.personalMenu.reminders,
      section: '0',
      route: '/dates' as never,
    },
    { icon: 'people-outline', label: t.members, section: 'a', ...at('members') },
    { icon: 'qr-code-outline', label: t.people.inviteTitle, section: 'a', ...at('invite') },
    // Share it: nobody owes anybody, so a pot has no Settle up.
    ...(isPoolGroup(group.data)
      ? []
      : [{ icon: 'cash-outline' as const, label: t.settleUp, section: 'a', ...at('settle') }]),
    { icon: 'cloud-upload-outline', label: t.groupImport.menu, section: 'b', ...at('import') },
    { icon: 'download-outline', label: t.groupExport.menu, section: 'b', ...at('export') },
    { icon: 'settings-outline', label: t.group.settings, section: 'c', ...at('settings') },
    {
      icon: 'lock-closed-outline',
      label: t.personal.dash.settings,
      section: 'c',
      route: '/settings/lock' as never,
    },
  ];
  return (
    <TabHeaderBar
      pill={<SpacePill plain current="personal" label={name} />}
      onBack={onBack}
      bell={{
        label: t.personalHome.reminders,
        dot: due,
        onPress: onBell ?? (() => router.push(householdUpcomingRoute(groupId) as never)),
      }}
      mic={{
        label: t.personalHome.moreVoice,
        onPress: () => router.push({ pathname: '/voice', params: { group: groupId } }),
      }}
      items={items}
      title={title}
      actions={actions}
    />
  );
}
