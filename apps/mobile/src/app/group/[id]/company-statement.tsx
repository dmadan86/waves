/** One employee, opened from People or the company summary: identity, tabs, and the admin menu. */

import { useRef, useState } from 'react';
import {
  EMPLOYEE_ID_MAX,
  normaliseEmployeeId,
  format,
  money,
  type CurrencyCode,
  formatMinorInput,
  parseMinorInput,
} from '@waves/core';

import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { Linking, Pressable, View, type ScrollView as ScrollViewType } from 'react-native';

import { Screen, Text, iconSize, useTheme } from '@waves/ui';

import { PersonAvatar } from '@/components/PersonAvatar';
import { EditTextSheet } from '@/components/EditTextSheet';
import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { type MenuAnchor } from '@/components/SortMenu';
import { MyDatesSheet } from '@/components/company/CompanyCalendarSheets';
import { CompanyEmploymentControl } from '@/components/company/CompanyEmploymentControl';
import { DepartmentSheet } from '@/components/company/DepartmentSheet';
import {
  EmploymentTypeSheet,
  useEmploymentTypeLabel,
} from '@/components/company/EmploymentTypeSheet';
import { AttendanceMonth } from '@/components/company/AttendanceMonth';
import { CompanyStatementView } from '@/components/company/CompanyStatementView';
import { CompanyTeamCard } from '@/components/company/CompanyTeamCard';
import { LeaveBalanceCard } from '@/components/company/LeaveBalances';
import { UpcomingTimeOff } from '@/components/company/UpcomingTimeOff';
import { EmployeeIdentity } from '@/components/company/employee/EmployeeIdentity';
import {
  birthdayText,
  DetailRow,
  OverviewTab,
  RateTile,
  type EmployeeTab,
} from '@/components/company/employee/EmployeeTabs';
import DailyWorkView from '@/components/company/work/DailyWorkView';
import { ScenicBody, ScenicHeader, SegmentedPills, StandardCard } from '@/components/standard';
import { canSetEmployment, isNotEmployed } from '@/data/companyEmployment';
import { canSetEmploymentType } from '@/data/companyPeople';
import { useCalendar } from '@/data/companyCalendar';
import { departmentName, useDepartments } from '@/data/companyDepartments';
import {
  useCompanyEntries,
  useEmployeeIdTaken,
  useSetEmployeeId,
  useSetCompanyRate,
  useSetMileageRate,
  useCompanyProjectMembers,
  useCompanyProjects,
} from '@/data/companyEntries';
import { useActiveToday } from '@/data/companyOverview';
import { useAttendance, useWorkdayAccess, useWorkTasks } from '@/data/companyWorkday';
import { employeeDue, hasHistory } from '@/data/employeeDetail';
import { useRemoveMember } from '@/data/hooks';
import { todayIso } from '@/data/personal';
import { displayName, isGhost } from '@/data/types';
import { fill, useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { useDialog } from '@/lib/dialog';
import { friendlyError } from '@/lib/errors';
import { distanceLabels } from '@/lib/distanceUnit';
import { showDate } from '@/lib/expenseDay';
import { measureAnchor } from '@/lib/measureAnchor';
import { router, useGoBack } from '@/lib/navigation';
import type { CompanyPeriod } from '@/lib/companyPeriod';
import { StatusScrollView } from '@/components/standard/StatusScrollView';

export default function CompanyStatementScreen() {
  const { id, member: memberParam } = useLocalSearchParams<{ id: string; member?: string }>();
  const groupId = id ?? '';
  const goBack = useGoBack(`/group/${groupId}`);
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const { confirm, notify } = useDialog();
  const view = useCompanyEntries(groupId);
  const workdayAccess = useWorkdayAccess(groupId);
  const departments = useDepartments(groupId);
  const calendar = useCalendar(groupId);
  const marks = useAttendance(groupId);
  const tasks = useWorkTasks(groupId);
  const active = useActiveToday(groupId);
  const removeMember = useRemoveMember(groupId);
  const [departmentOpen, setDepartmentOpen] = useState(false);
  const [typeOpen, setTypeOpen] = useState(false);
  const [datesOpen, setDatesOpen] = useState(false);
  const [rateOpen, setRateOpen] = useState(false);
  const [rateError, setRateError] = useState<string | null>(null);
  const setRate = useSetCompanyRate(groupId);
  const [kmOpen, setKmOpen] = useState(false);
  const [kmError, setKmError] = useState<string | null>(null);
  const setKm = useSetMileageRate(groupId);
  const [employmentOpen, setEmploymentOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const dotsRef = useRef<View>(null);
  const scrollRef = useRef<ScrollViewType>(null);
  const permsRef = useRef<View>(null);
  const editRef = useRef<View>(null);
  const [editMenu, setEditMenu] = useState<MenuAnchor | null | false>(false);
  const [tab, setTab] = useState<EmployeeTab>('overview');
  const [attMonth, setAttMonth] = useState(todayIso().slice(0, 7));
  const [period, setPeriod] = useState<CompanyPeriod>('all');
  const typeLabel = useEmploymentTypeLabel();
  const setEmployeeId = useSetEmployeeId(groupId);
  const isTaken = useEmployeeIdTaken(groupId, view.members);
  const [editingId, setEditingId] = useState(false);
  const [idError, setIdError] = useState<string | null>(null);
  const [checkingId, setCheckingId] = useState(false);
  // The member list only holds who this viewer may read, so a guessed id finds nothing.
  const member = view.members.find((m) => m.id === memberParam) ?? null;
  const detail = !!member && view.isAdmin && member.id !== view.me?.id;
  const projects = useCompanyProjects(groupId);
  const siteIds = useCompanyProjectMembers(groupId).get(member?.id ?? '') ?? [];
  const site = projects.find((p) => !p.archived_at && siteIds.includes(p.id));
  const phone = member?.invite_phone?.trim() || null;

  const employee = member?.role === 'member';
  const canEdit = detail && !!member && view.manageableIds.has(member.id) && !view.suspended;
  const canType =
    detail && !!member && employee && canSetEmploymentType(view.me, member, view.suspended);
  const canEmployment = detail && !!member && canSetEmployment(view.me, member, view.suspended);
  const canDelete = canEmployment && employee && !member?.left_at;
  const showAttendance =
    !!member &&
    employee &&
    workdayAccess.enabled &&
    (workdayAccess.people.some((person) => person.id === member.id) ||
      workdayAccess.me?.id === member.id);
  const dates = member ? calendar.dates.get(member.id) : undefined;
  const canDates = canEdit && !!member?.profile_id;
  const own = !!member && member.id === view.me?.id;
  const birthday = birthdayText(dates, locale, own);
  const joined = dates?.joinedOn ? showDate(dates.joinedOn, locale) : null;
  const datesSummary = [birthday, joined && `${t.company.joiningDate}: ${joined}`]
    .filter(Boolean)
    .join(' · ');
  const notSet = t.company.rateNotSet;
  const typeText = (member && typeLabel(member.employment_type)) ?? t.company.empTypeNone;
  const deptText =
    (member && departmentName(departments, member.department_id)) ?? t.company.departmentNone;
  const rate = (minor: string | null | undefined, fallback: bigint | null): string => {
    const value = minor ? BigInt(minor) : fallback;
    return value === null
      ? notSet
      : format(money(value, view.currency as CurrencyCode), { locale });
  };
  const manager = member?.manager_id
    ? view.members.find((m) => m.id === member.manager_id)
    : undefined;

  // Tapping Reports to jumps an owner to the Permissions card: the Make manager toggle, and the chips once a manager exists.
  const canPickManager =
    !!member && view.isOwner && member.role === 'member' && member.id !== view.me?.id;
  const scrollToPerms = (): void => {
    const root = scrollRef.current;
    if (root)
      permsRef.current?.measureLayout(root as never, (_x, y) =>
        root.scrollTo({ y: Math.max(0, y - 16), animated: true }),
      );
  };

  const openIdEditor = (): void => {
    setIdError(null);
    setEditingId(true);
  };
  const confirmDelete = async (): Promise<void> => {
    if (!member || removeMember.isPending) return;
    const name = displayName(member, null, null, t.misc.someone);
    if (
      !(await confirm({
        title: fill(t.company.deleteEmployeeTitle, { name }),
        body: t.company.deleteEmployeeBody,
        confirmLabel: t.company.deleteEmployee,
        tone: 'danger',
      }))
    )
      return;
    try {
      await removeMember.mutateAsync(member.id);
      goBack();
    } catch (caught) {
      await notify({
        title: t.company.employmentFailed,
        body: friendlyError(caught, t.misc.tryAgainMoment, 'company.removeEmployee'),
      });
    }
  };
  const history = member ? hasHistory(member.id, view.entries, marks, tasks) : true;
  const menuItems: OverflowMenuItem[] = member
    ? [
        // The floating + that used to sit on this screen lives here now.
        ...(!detail && (view.manageableIds.has(member.id) || view.me?.id === member.id)
          ? [
              {
                icon: 'add-circle-outline' as const,
                label: t.company.addEntry,
                onPress: () => router.push(`/group/${groupId}/company-entry?member=${member.id}`),
              },
            ]
          : []),
        ...(canEdit
          ? [
              {
                icon: 'create-outline' as const,
                label: t.company.editEmployee,
                onPress: () => setTab('details'),
              },
            ]
          : []),
        ...(canType
          ? [
              {
                icon: 'briefcase-outline' as const,
                label: t.company.changeEmploymentType,
                onPress: () => setTypeOpen(true),
              },
            ]
          : []),
        ...(canEmployment
          ? [
              isNotEmployed(member)
                ? {
                    icon: 'checkmark-circle-outline' as const,
                    label: t.company.markEmployed,
                    onPress: () => setEmploymentOpen(true),
                  }
                : {
                    icon: 'person-remove-outline' as const,
                    label: t.company.markNotEmployed,
                    tone: 'danger' as const,
                    onPress: () => setEmploymentOpen(true),
                  },
            ]
          : []),
        ...(canDelete
          ? [
              {
                icon: 'trash-outline' as const,
                label: t.company.deleteEmployee,
                tone: 'danger' as const,
                disabled: history,
                ...(history ? { hint: t.company.deleteHasHistory } : null),
                onPress: () => void confirmDelete(),
              },
            ]
          : []),
      ]
    : [];
  const tabs = [
    { value: 'overview' as const, label: t.company.tabOverview, icon: 'grid-outline' as const },
    ...(showAttendance
      ? [
          {
            value: 'attendance' as const,
            label: t.company.attendanceTitle,
            icon: 'calendar-outline' as const,
          },
        ]
      : []),
    { value: 'expenses' as const, label: t.company.expenses, icon: 'receipt-outline' as const },
    { value: 'details' as const, label: t.company.tabDetails, icon: 'person-outline' as const },
  ];
  // The Edit pill lists every field the viewer may change, each opening its own editor.
  const editItems: OverflowMenuItem[] = member
    ? [
        { icon: 'id-card-outline', label: t.company.employeeId, onPress: openIdEditor },
        ...(canType
          ? [
              {
                icon: 'briefcase-outline' as const,
                label: t.company.employmentType,
                onPress: () => setTypeOpen(true),
              },
            ]
          : []),
        ...(employee
          ? [
              {
                icon: 'people-outline' as const,
                label: t.company.department,
                onPress: () => setDepartmentOpen(true),
              },
              {
                icon: 'wallet-outline' as const,
                label: t.company.rateTitle,
                onPress: () => {
                  setRateError(null);
                  setRateOpen(true);
                },
              },
              {
                icon: 'car-outline' as const,
                label: t.company.detailMileage,
                onPress: () => {
                  setKmError(null);
                  setKmOpen(true);
                },
              },
            ]
          : []),
        ...(canDates
          ? [
              {
                icon: 'calendar-outline' as const,
                label: `${t.company.joiningDate} · ${t.calendar.birthday}`,
                onPress: () => setDatesOpen(true),
              },
            ]
          : []),
      ]
    : [];
  const { due, total: dueTotal } =
    member && detail ? employeeDue(view.entries, member.id) : { due: [], total: 0n };

  const menuButton =
    menuItems.length > 0 ? (
      <Pressable
        hitSlop={2}
        ref={dotsRef}
        accessibilityRole="button"
        accessibilityLabel={t.company.employeeOptions}
        onPress={() =>
          measureAnchor(dotsRef, (a) => {
            setAnchor(a);
            setMenuOpen(true);
          })
        }
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.scheme === 'dark' ? 'rgba(20,20,34,0.82)' : theme.color.surface,
        }}
      >
        <Ionicons name="ellipsis-vertical" size={iconSize.lg} color={theme.color.text} />
      </Pressable>
    ) : undefined;

  return (
    <Screen edges={[]}>
      <StatusScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: clearance + 80 }}
        showsVerticalScrollIndicator={false}
      >
        <ScenicHeader
          title={member ? '' : t.company.myStatement}
          circleBack={!!member}
          action={menuButton}
        >
          {member ? (
            <EmployeeIdentity
              member={member}
              activeToday={!!active?.activeIds.has(member.id)}
              departmentLabel={employee ? deptText : null}
              siteLabel={site?.name ?? null}
              onEditId={canEdit ? openIdEditor : undefined}
              onPickDepartment={canEdit && employee ? () => setDepartmentOpen(true) : undefined}
            />
          ) : null}
        </ScenicHeader>
        <ScenicBody>
          {member && detail ? (
            <>
              <>
                <SegmentedPills options={tabs} value={tab} onChange={setTab} />
              </>
              {tab === 'overview' ? (
                <OverviewTab
                  groupId={groupId}
                  memberId={member.id}
                  currency={view.currency}
                  dueCount={due.length}
                  dueTotal={dueTotal}
                  month={attMonth}
                  onMonth={setAttMonth}
                  showAttendance={showAttendance}
                  onTab={setTab}
                  onAddExpense={
                    canEdit
                      ? () => router.push(`/group/${groupId}/company-entry?member=${member.id}`)
                      : undefined
                  }
                  onGiveAdvance={
                    canEdit && view.isAdmin && member.id !== view.me?.id
                      ? () =>
                          router.push(
                            `/group/${groupId}/company-entry?member=${member.id}&kind=advance`,
                          )
                      : undefined
                  }
                  datesSummary={canDates || datesSummary ? datesSummary : null}
                  onDates={canDates ? () => setDatesOpen(true) : undefined}
                  typeText={typeText}
                  departmentText={deptText}
                  joinedText={joined ?? notSet}
                  onType={canType ? () => setTypeOpen(true) : undefined}
                  onDepartment={canEdit && employee ? () => setDepartmentOpen(true) : undefined}
                />
              ) : null}
              {tab === 'attendance' && showAttendance ? (
                <>
                  <AttendanceMonth
                    groupId={groupId}
                    memberId={member.id}
                    month={attMonth}
                    onMonth={setAttMonth}
                  />
                  <DailyWorkView groupId={groupId} memberId={member.id} />
                </>
              ) : null}
              {tab === 'expenses' ? (
                <CompanyStatementView
                  view={view}
                  member={member}
                  period={period}
                  onPeriod={setPeriod}
                  groupId={groupId}
                  detail
                />
              ) : null}
              {tab === 'details' ? (
                <>
                  <StandardCard
                    style={{
                      paddingVertical: theme.spacing.xs,
                      paddingHorizontal: theme.spacing.md,
                    }}
                  >
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: theme.spacing.sm,
                        paddingVertical: theme.spacing.xs,
                      }}
                    >
                      <Ionicons
                        name="person-circle-outline"
                        size={iconSize.lg}
                        color={theme.color.brand}
                      />
                      <Text
                        variant="heading"
                        accessibilityRole="header"
                        style={{ flex: 1, fontSize: 18 }}
                      >
                        {t.company.employeeDetails}
                      </Text>
                      {canEdit ? (
                        <Pressable
                          ref={editRef}
                          accessibilityRole="button"
                          accessibilityLabel={t.common.edit}
                          hitSlop={6}
                          onPress={() => measureAnchor(editRef, (a) => setEditMenu(a))}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 4,
                            paddingHorizontal: theme.spacing.md,
                            minHeight: 32,
                            borderRadius: theme.radius.pill,
                            backgroundColor: theme.color.brandSoft,
                          }}
                        >
                          <Ionicons name="pencil" size={iconSize.sm} color={theme.color.brand} />
                          <Text
                            variant="caption"
                            style={{ color: theme.color.brand, fontWeight: '700' }}
                          >
                            {t.common.edit}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                    <DetailRow
                      icon="id-card-outline"
                      label={t.company.employeeId}
                      value={member.employee_id || notSet}
                      muted={!member.employee_id}
                      onPress={canEdit ? openIdEditor : undefined}
                    />
                    {employee ? (
                      <>
                        <DetailRow
                          icon="briefcase-outline"
                          label={t.company.employmentType}
                          value={typeText}
                          onPress={canType ? () => setTypeOpen(true) : undefined}
                        />
                        <DetailRow
                          icon="people-outline"
                          label={t.company.department}
                          value={deptText}
                          onPress={canEdit ? () => setDepartmentOpen(true) : undefined}
                        />
                        <DetailRow
                          icon="git-network-outline"
                          label={t.company.reportsTo}
                          value={
                            manager
                              ? displayName(manager, null, null, t.misc.someone)
                              : t.company.owners
                          }
                          valueNode={
                            manager ? (
                              <View
                                style={{
                                  flex: 1,
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  gap: theme.spacing.sm,
                                }}
                              >
                                <PersonAvatar
                                  member={manager}
                                  name={displayName(manager, null, null, t.misc.someone)}
                                  ghost={isGhost(manager)}
                                  size={28}
                                />
                                <Text
                                  variant="body"
                                  style={{ flex: 1, fontWeight: '600' }}
                                  numberOfLines={1}
                                >
                                  {displayName(manager, null, null, t.misc.someone)}
                                </Text>
                              </View>
                            ) : undefined
                          }
                          onPress={canPickManager ? scrollToPerms : undefined}
                        />
                      </>
                    ) : null}
                    {phone ? (
                      <DetailRow
                        icon="call-outline"
                        label={t.company.detailPhone}
                        value={phone}
                        onPress={() => void Linking.openURL(`tel:${phone}`)}
                      />
                    ) : null}
                    {member.invite_email ? (
                      <DetailRow
                        icon="mail-outline"
                        label={t.company.detailEmail}
                        value={member.invite_email}
                      />
                    ) : null}
                    <DetailRow
                      icon="calendar-outline"
                      label={t.company.joiningDate}
                      value={joined ?? notSet}
                      muted={!joined}
                      onPress={canDates ? () => setDatesOpen(true) : undefined}
                    />
                    <DetailRow
                      icon="gift-outline"
                      label={t.calendar.birthday}
                      value={birthday ?? notSet}
                      muted={!birthday}
                      onPress={canDates ? () => setDatesOpen(true) : undefined}
                      divider={false}
                    />
                  </StandardCard>
                  {employee ? (
                    <StandardCard style={{ flexDirection: 'row', gap: theme.spacing.md }}>
                      <RateTile
                        icon="wallet-outline"
                        label={t.company.rateTitle}
                        value={rate(member.daily_rate_minor, view.defaultRateMinor)}
                        muted={rate(member.daily_rate_minor, view.defaultRateMinor) === notSet}
                        onPress={
                          canEdit
                            ? () => {
                                setRateError(null);
                                setRateOpen(true);
                              }
                            : undefined
                        }
                      />
                      <View style={{ width: 1, backgroundColor: theme.color.border }} />
                      <RateTile
                        icon="car-outline"
                        label={t.company.detailMileage}
                        value={rate(member.mileage_rate_minor, view.defaultMileageRateMinor)}
                        muted={
                          rate(member.mileage_rate_minor, view.defaultMileageRateMinor) === notSet
                        }
                        onPress={
                          canEdit
                            ? () => {
                                setKmError(null);
                                setKmOpen(true);
                              }
                            : undefined
                        }
                      />
                    </StandardCard>
                  ) : null}
                  <LeaveBalanceCard groupId={groupId} memberId={member.id} />
                  <UpcomingTimeOff groupId={groupId} memberId={member.id} />
                  <View ref={permsRef} collapsable={false}>
                    <CompanyTeamCard groupId={groupId} view={view} member={member} />
                  </View>
                </>
              ) : null}
            </>
          ) : null}
          {member && !detail ? (
            <>
              {showAttendance ? <AttendanceMonth groupId={groupId} memberId={member.id} /> : null}
              <LeaveBalanceCard groupId={groupId} memberId={member.id} />
              <UpcomingTimeOff groupId={groupId} memberId={member.id} />
              <CompanyTeamCard groupId={groupId} view={view} member={member} />
              <CompanyStatementView
                view={view}
                member={member}
                period="all"
                groupId={groupId}
                detail={false}
              />
            </>
          ) : !member && view.ready ? (
            <Text variant="caption" tone="muted">
              {t.company.none}
            </Text>
          ) : null}
        </ScenicBody>
      </StatusScrollView>
      <OverflowMenu
        visible={editMenu !== false}
        onClose={() => setEditMenu(false)}
        items={editItems}
        anchor={editMenu || null}
      />
      <OverflowMenu
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        items={menuItems}
        anchor={anchor}
      />
      {member && employmentOpen ? (
        <CompanyEmploymentControl
          key={member.id}
          groupId={groupId}
          member={member}
          autoOpen
          onClose={() => setEmploymentOpen(false)}
        />
      ) : null}
      {member && datesOpen ? (
        <MyDatesSheet
          groupId={groupId}
          visible
          onClose={() => setDatesOpen(false)}
          memberId={member.id}
        />
      ) : null}
      {member ? (
        <EmploymentTypeSheet
          groupId={groupId}
          memberId={member.id}
          current={member.employment_type}
          visible={typeOpen}
          onClose={() => setTypeOpen(false)}
        />
      ) : null}
      {member ? (
        <DepartmentSheet
          groupId={groupId}
          visible={departmentOpen}
          onClose={() => setDepartmentOpen(false)}
          memberId={member.id}
          departmentId={member.department_id}
        />
      ) : null}
      <EditTextSheet
        visible={rateOpen}
        title={t.company.rateTitle}
        hint={view.currency}
        value={
          member?.daily_rate_minor
            ? formatMinorInput(BigInt(member.daily_rate_minor), view.currency as CurrencyCode)
            : ''
        }
        autoCapitalize="none"
        keyboardType="decimal-pad"
        saving={setRate.isPending}
        error={rateError}
        onClose={() => setRateOpen(false)}
        onSave={(text) => {
          if (!member) return;
          const minor = parseMinorInput(text, view.currency as CurrencyCode);
          if (minor <= 0n) {
            setRateError(t.company.rateInvalid);
            return;
          }
          setRateError(null);
          setRate.mutate(
            { memberId: member.id, dailyRateMinor: minor.toString() },
            {
              onSuccess: () => setRateOpen(false),
              onError: (caught) =>
                setRateError(friendlyError(caught, t.company.couldNotSave, 'company.rate')),
            },
          );
        }}
      />
      <EditTextSheet
        visible={kmOpen}
        title={distanceLabels(t, view.distanceUnit).rateRow}
        hint={view.currency}
        value={
          member?.mileage_rate_minor
            ? formatMinorInput(BigInt(member.mileage_rate_minor), view.currency as CurrencyCode)
            : ''
        }
        autoCapitalize="none"
        keyboardType="decimal-pad"
        saving={setKm.isPending}
        error={kmError}
        onClose={() => setKmOpen(false)}
        onSave={(text) => {
          if (!member) return;
          // Empty clears the rate so the company default applies again.
          const minor =
            text.trim() === '' ? null : parseMinorInput(text, view.currency as CurrencyCode);
          if (minor !== null && minor < 0n) {
            setKmError(t.company.rateInvalid);
            return;
          }
          setKmError(null);
          setKm.mutate(
            { memberId: member.id, rateMinor: minor === null ? null : minor.toString() },
            {
              onSuccess: () => setKmOpen(false),
              onError: (caught) =>
                setKmError(friendlyError(caught, t.company.couldNotSave, 'company.mileage')),
            },
          );
        }}
      />
      <EditTextSheet
        visible={editingId}
        title={t.company.employeeId}
        value={member?.employee_id ?? ''}
        maxLength={EMPLOYEE_ID_MAX}
        autoCapitalize="none"
        saving={checkingId || setEmployeeId.isPending}
        error={idError}
        onClose={() => setEditingId(false)}
        onSave={(raw) => {
          if (!member || !view.manageableIds.has(member.id) || checkingId) return;
          const employeeId = normaliseEmployeeId(raw);
          setIdError(null);
          setCheckingId(true);
          void (async () => {
            try {
              if (employeeId && (await isTaken(employeeId, member.id))) {
                setIdError(t.company.employeeIdTaken);
                return;
              }
              await setEmployeeId.mutateAsync({ memberId: member.id, employeeId });
              setEditingId(false);
            } catch (caught) {
              setIdError(friendlyError(caught, t.misc.tryAgainMoment, 'company.employeeId'));
            } finally {
              setCheckingId(false);
            }
          })();
        }}
      />
    </Screen>
  );
}
