import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Redirect } from 'expo-router';
import { Screen } from '@waves/ui';
import { CompanyPeople } from '@/components/company/bar/CompanyPeople';
import { SectionShell } from '@/components/company/bar/SectionShell';
import { DepartmentSheet } from '@/components/company/DepartmentSheet';
import type { OverflowMenuItem } from '@/components/OverflowMenu';
import { ScenicHeader } from '@/components/standard';
import { useCompanyEntries } from '@/data/companyEntries';
import { useWorkdayAccess } from '@/data/companyWorkday';
import { useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import AttendanceView from './AttendanceView';
import DailyWorkView from './DailyWorkView';
import { TeamSegment, type TeamTab } from './TeamSegment';

const key = (id: string) => `waves.company.team-tab:${id}`;
const isTab = (v: unknown): v is TeamTab => v === 'people' || v === 'attendance';

/**
 * The company bar's Team tab: one shell (company header + People | Attendance segment) and the two
 * views inside it, neither of which draws a header of its own. The old people / attendance routes
 * open the same screen on their segment; Tasks has its own screen (TasksScreen).
 */
export default function TeamScreen({
  groupId,
  initialTab,
}: {
  groupId: string;
  initialTab?: TeamTab;
}) {
  const { t } = useStrings();
  const view = useCompanyEntries(groupId);
  const access = useWorkdayAccess(groupId);
  const [departments, setDepartments] = useState(false);
  const [notEmployed, setNotEmployed] = useState(false);
  const [tab, setTab] = useState<TeamTab>(initialTab ?? 'attendance');
  // Without a route tab, wait for the saved one so the segment never jumps after first paint.
  const [tabReady, setTabReady] = useState(Boolean(initialTab));
  useEffect(() => {
    if (initialTab) {
      // An explicit route is the latest choice: Team reopens there next time.
      if (access.canManage)
        void AsyncStorage.setItem(key(groupId), initialTab).catch(() => undefined);
      return;
    }
    let live = true;
    void AsyncStorage.getItem(key(groupId))
      .then((saved) => {
        if (live && isTab(saved)) setTab(saved);
      })
      .catch(() => undefined)
      .finally(() => {
        if (live) setTabReady(true);
      });
    return () => {
      live = false;
    };
  }, [groupId, initialTab, access.canManage]);
  // Nobody to mark yet: a new owner lands on People, where adding them starts.
  const noTeam = !view.members.some((m) => m.id !== view.me?.id && !m.left_at);
  const shownTab: TeamTab = tab === 'attendance' && noTeam ? 'people' : tab;
  const choose = (next: TeamTab) => {
    setTab(next);
    void AsyncStorage.setItem(key(groupId), next).catch(() => undefined);
  };
  if (!tabReady) return <Screen edges={[]}>{null}</Screen>;
  if (!access.canManage) {
    // Employees have no Team tab: their own attendance / tasks, and no People list.
    if (view.ready && initialTab === 'people') return <Redirect href={`/group/${groupId}`} />;
    return (
      <Screen edges={[]}>
        <ScenicHeader
          title={initialTab === 'attendance' ? t.company.attendanceMine : t.company.workMineTasks}
        />
        {initialTab === 'attendance' ? (
          <AttendanceView groupId={groupId} />
        ) : (
          <DailyWorkView groupId={groupId} />
        )}
      </Screen>
    );
  }
  const menuItems: OverflowMenuItem[] = [
    {
      icon: 'person-remove-outline',
      label: t.company.notEmployed,
      onPress: () => {
        choose('people');
        setNotEmployed(true);
      },
    },
    { icon: 'download-outline', label: t.company.exportAction, route: `/group/${groupId}/export` },
    ...(view.isAdmin && !view.suspended
      ? [
          {
            icon: 'cloud-upload-outline',
            label: t.companyImport.menuRow,
            route: `/group/${groupId}/company-import?entity=employee`,
          } as OverflowMenuItem,
        ]
      : []),
    ...(view.isOwner && !view.suspended
      ? [
          {
            icon: 'person-add-outline',
            label: t.people.inviteTitle,
            route: `/group/${groupId}/invite`,
          } as OverflowMenuItem,
          {
            icon: 'git-branch-outline',
            label: t.company.departments,
            onPress: () => setDepartments(true),
          } as OverflowMenuItem,
        ]
      : []),
  ];
  return (
    // The bar's Team tab wears the Overview's dashboard: the People | Attendance switch rides on
    // the photo, and the view scrolls under it with the rest of the page.
    <SectionShell
      groupId={groupId}
      view={view}
      menuItems={menuItems}
      title={t.company.barTeam}
      icon="people-circle"
      headerActions={
        view.suspended
          ? []
          : [
              {
                key: 'add',
                icon: 'add',
                label: t.company.qaAddEmployee,
                onPress: () => router.push(`/group/${groupId}/members`),
              },
            ]
      }
      card={() => <TeamSegment value={shownTab} onChange={choose} />}
    >
      {shownTab === 'people' ? (
        <CompanyPeople
          groupId={groupId}
          notEmployed={notEmployed}
          onLeaveNotEmployed={() => setNotEmployed(false)}
          bare
        />
      ) : (
        <AttendanceView groupId={groupId} embedded bare />
      )}
      {view.isOwner ? (
        <DepartmentSheet
          groupId={groupId}
          visible={departments}
          onClose={() => setDepartments(false)}
          manageOnly
        />
      ) : null}
    </SectionShell>
  );
}
