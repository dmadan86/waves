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
import { planningHref } from '@/lib/openPlanning';
import { hasGroupRentals } from '@/lib/rentalScope';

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
  const { name, items, bell, mic } = useHouseholdHeader(groupId, onBell);
  return (
    <TabHeaderBar
      pill={<SpacePill plain current={groupId} label={name} />}
      onBack={onBack}
      bell={bell}
      mic={mic}
      items={items}
      title={title}
      actions={actions}
    />
  );
}

/**
 * What a household's header carries, whichever way it is drawn (this bar on its tabs, the
 * dashboard row on its Home): its name, the ⋮ menu, the bell (dotted while a bill is due)
 * and the mic.
 */
export function useHouseholdHeader(
  groupId: string,
  onBell?: () => void,
): {
  name: string;
  items: OverflowMenuItem[];
  bell: { label: string; dot: boolean; onPress: () => void };
  mic: { label: string; onPress: () => void };
} {
  const { t } = useStrings();
  const viewerId = useViewerId();
  const { group, everyone } = useGroup(groupId);
  const { rules } = useGroupRecurring(groupId);
  const [today] = useState(todayIso);
  const name = group.data?.name?.trim() || groupLabel(group.data, everyone.data ?? [], viewerId);
  const due = billUpcoming(rules, today, 3).some((row) => row.inDays <= 0);
  const at = (path: string) => ({ route: `/group/${groupId}/${path}` as never });
  // Couple/home spaces only, like Personal's own rows (rentals and loans live in their records).
  const own = hasGroupRentals(group.data?.type);
  const items: OverflowMenuItem[] = [
    // Personal's own ⋮ rows, pointed at this household.
    ...(own
      ? [
          {
            icon: 'car-outline' as const,
            label: t.vehicles.vehicles,
            section: 'own',
            route: `/vehicles?space=${groupId}` as never,
          },
          {
            icon: 'school-outline' as const,
            label: t.kids.kids,
            section: 'own',
            route: `/kids?space=${groupId}` as never,
          },
          {
            icon: 'home-outline' as const,
            label: t.personalHome.accRentals,
            section: 'own',
            route: `/rentals?space=${groupId}` as never,
          },
          {
            icon: 'trending-up-outline' as const,
            label: t.personalHome.accInvestments,
            section: 'own',
            route: `/investments?space=${groupId}` as never,
          },
        ]
      : []),
    {
      icon: 'speedometer-outline',
      label: t.comingUp.tileBudgets,
      section: 'plan',
      ...at('budget'),
    },
    ...(own
      ? [
          {
            icon: 'cash-outline' as const,
            label: t.allActions.tiles.loans,
            section: 'plan',
            route: planningHref('loans', { space: groupId }) as never,
          },
        ]
      : []),
    { icon: 'calendar-outline', label: t.comingUp.seeCalendar, section: 'plan', ...at('calendar') },
    { icon: 'receipt-outline', label: t.comingUp.bigTitle, section: 'plan', ...at('bigbills') },
    // Personal's first row too: the private dates and reminders.
    {
      icon: 'alarm-outline',
      label: t.dates.title,
      section: '0',
      route: '/dates' as never,
    },
    { icon: 'people-outline', label: t.members, section: 'a', ...at('members') },
    { icon: 'qr-code-outline', label: t.people.inviteTitle, section: 'a', ...at('invite') },
    // Share it: nobody owes anybody, so a pot has no Settle up.
    ...(isPoolGroup(group.data)
      ? []
      : [{ icon: 'cash-outline' as const, label: t.settleUp, section: 'a', ...at('settle') }]),
    {
      icon: 'document-text-outline',
      label: t.statementImport.title,
      section: 'b',
      route: `/captures/statement?space=${groupId}` as never,
    },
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
  return {
    name,
    items,
    bell: {
      label: t.personalHome.reminders,
      dot: due,
      onPress: onBell ?? (() => router.push(householdUpcomingRoute(groupId) as never)),
    },
    mic: {
      label: t.personalHome.moreVoice,
      onPress: () => router.push({ pathname: '/voice', params: { group: groupId } }),
    },
  };
}
