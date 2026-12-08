import { useTheme } from '@waves/ui';

import { PersonAvatar, type PersonAvatarProps } from '@/components/PersonAvatar';
import { LIST_TILE, ListItem } from '@/components/standard';
import { balanceTone, type Balance, type PersonRole } from '@/data/companyPeople';
import type { AttendanceStatus } from '@/data/companyWorkday';
import { useStrings } from '@/i18n';

export type PersonStatus = 'active' | 'leave' | 'inactive';

/** One person in the People list: a row of the shared card, the standard ListItem. */
export function PersonCard({
  member,
  name,
  ghost,
  role,
  employeeId,
  mark,
  showMark,
  tasks,
  balance,
  balanceText,
  note,
  status,
  muted,
  divider,
  onPress,
}: {
  member: PersonAvatarProps['member'];
  name: string;
  ghost?: boolean;
  role: PersonRole;
  employeeId?: string | null;
  mark: AttendanceStatus | null;
  /** False for owners and people no longer employed: there is no mark to show. */
  showMark: boolean;
  tasks: string;
  balance: Balance | null;
  balanceText: string;
  /** A muted line-end note (the date someone left). */
  note?: string;
  status: PersonStatus;
  muted?: boolean;
  /** A hairline above the row, for every row but the first. */
  divider?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const c = theme.color;
  const markSpec = {
    present: { label: t.company.attendancePresent, fg: c.positive },
    half: { label: t.company.attHalfDay, fg: c.warning },
    absent: { label: t.company.attendanceAbsent, fg: c.negative },
    none: { label: t.company.attNotMarked, fg: c.warning },
  }[mark ?? 'none'];
  const roleLabel = {
    employee: t.company.roleEmployee,
    manager: t.company.manager,
    owner: t.company.pillOwner,
  }[role];
  const statusLabel = {
    active: null,
    leave: t.company.overviewOnLeave,
    inactive: t.company.notEmployed,
  }[status];
  // Words, not just colour: the status, the ID and the task count all stay on one line.
  const subtitle = [roleLabel, statusLabel, employeeId ?? note, tasks].filter(Boolean).join(' · ');
  return (
    <ListItem
      leading={<PersonAvatar member={member} name={name} ghost={ghost} size={LIST_TILE} />}
      title={name}
      titleColor={muted ? c.textMuted : undefined}
      subtitle={subtitle}
      amount={balance ? balanceText : undefined}
      amountColor={balance ? c[balanceTone(balance)] : undefined}
      caption={showMark ? markSpec.label : undefined}
      captionColor={showMark ? markSpec.fg : undefined}
      divider={divider}
      onPress={onPress}
    />
  );
}
