import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TextInput, View } from 'react-native';
import { Button, Sheet, Text, useTheme } from '@waves/ui';
import { format, leavingSettlement, money, type CurrencyCode } from '@waves/core';

import { EditTextSheet } from '@/components/EditTextSheet';
import { useCompanyEntries, useEmployeeIdTaken } from '@/data/companyEntries';
import {
  LEAVING_REASONS,
  undoErrorKey,
  useCompanyLeaving,
  type LeavingReason,
} from '@/data/companyUndo';
import { router } from '@/lib/navigation';

import { useGroup, useSetCompanyEmployment } from '@/data/hooks';
import { employeeIdHolder, employmentErrorKey, isEmploymentDate } from '@/data/companyEmployment';
import { displayName, type MemberRow } from '@/data/types';
import { useStrings } from '@/i18n';
import { useDialog } from '@/lib/dialog';
import { todayIso } from '@/data/personal';
import { FieldLabel } from '@/components/company/EntryForm';
import { DateField } from '@/components/goals/DateField';
import { showDate } from '@/lib/expenseDay';

export function CompanyEmploymentControl({
  groupId,
  member,
  autoOpen = false,
  onClose,
}: {
  groupId: string;
  member: MemberRow;
  autoOpen?: boolean;
  onClose?: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const { confirm, notify, choose } = useDialog();
  const view = useCompanyEntries(groupId);
  const { writeOff } = useCompanyLeaving(groupId);
  const [writingOff, setWritingOff] = useState(false);
  const settlement = leavingSettlement(view.entries, member.id);
  const fmt = (minor: bigint): string =>
    format(money(minor, view.currency as CurrencyCode), { locale });
  const reasonLabel = useMemo<Record<LeavingReason, string>>(
    () => ({
      resigned: t.company.leaveReasonResigned,
      job_over: t.company.leaveReasonJobOver,
      removed: t.company.leaveReasonRemoved,
      absconded: t.company.leaveReasonAbsconded,
      deceased: t.company.leaveReasonDeceased,
      other: t.company.leaveReasonOther,
    }),
    [t.company],
  );
  const mutation = useSetCompanyEmployment(groupId);
  const { members } = useGroup(groupId);
  const people = members.data ?? [];
  const isTaken = useEmployeeIdTaken(groupId, people);
  const currentlyEmployed = !member.left_at;
  const [open, setOpen] = useState(autoOpen && currentlyEmployed);
  const [endedOn, setEndedOn] = useState(todayIso());
  const [note, setNote] = useState('');
  const [idConflict, setIdConflict] = useState(false);
  const [newEmployeeId, setNewEmployeeId] = useState('');
  const [newIdError, setNewIdError] = useState<string | null>(null);
  const [checkingId, setCheckingId] = useState(false);
  const autoStarted = useRef(false);

  const submit = useCallback(async () => {
    if (mutation.isPending) return;
    if (currentlyEmployed) {
      const date = endedOn.trim();
      if (date && !isEmploymentDate(date)) {
        await notify({ title: t.company.employmentFailed, body: t.company.employmentInvalidDate });
        return;
      }
      const reason = await choose({
        title: t.company.leaveReasonTitle,
        options: LEAVING_REASONS.map((id) => ({ id, label: reasonLabel[id] })),
      });
      // The sheet's button and the reason are already two deliberate steps; a
      // third dialog repeating the sheet's own sentence added nothing.
      if (!reason) return;
      setOpen(false);
      try {
        await mutation.mutateAsync({
          memberId: member.id,
          employed: false,
          endedOn: date || null,
          note,
          reason,
        });
        onClose?.();
      } catch (error) {
        await notify({
          title: t.company.employmentFailed,
          body: t.company[employmentErrorKey(error)],
        });
      }
      return;
    }
    if (member.employee_id && (await isTaken(member.employee_id, member.id))) {
      setIdConflict(true);
      setOpen(true);
      return;
    }
    if (!(await confirm({ title: t.company.markEmployed, confirmLabel: t.company.markEmployed })))
      return;
    try {
      await mutation.mutateAsync({ memberId: member.id, employed: true });
      onClose?.();
    } catch (error) {
      if (employmentErrorKey(error) === 'employmentIdTaken') {
        setIdConflict(true);
        setOpen(true);
        return;
      }
      await notify({
        title: t.company.employmentFailed,
        body: t.company[employmentErrorKey(error)],
      });
    }
  }, [
    mutation,
    currentlyEmployed,
    endedOn,
    member.id,
    member.employee_id,
    note,
    confirm,
    notify,
    choose,
    reasonLabel,
    onClose,
    t.company,
    isTaken,
  ]);

  const restore = async (idChoice?: 'clear' | 'new') => {
    if (mutation.isPending || checkingId) return;
    let input: { clearEmployeeId?: boolean; newEmployeeId?: string } = {};
    if (idChoice === 'clear') input.clearEmployeeId = true;
    if (idChoice === 'new') {
      const id = newEmployeeId.trim();
      if (!id) return;
      setCheckingId(true);
      const taken = await isTaken(id, member.id);
      setCheckingId(false);
      if (taken) {
        setNewIdError(t.company.employeeIdTaken);
        return;
      }
      input.newEmployeeId = id;
    }
    try {
      await mutation.mutateAsync({ memberId: member.id, employed: true, ...input });
      setOpen(false);
      setIdConflict(false);
      onClose?.();
    } catch (error) {
      if (employmentErrorKey(error) === 'employmentIdTaken') {
        setIdConflict(true);
        setNewIdError(t.company.employeeIdTaken);
        return;
      }
      await notify({
        title: t.company.employmentFailed,
        body: t.company[employmentErrorKey(error)],
      });
    }
  };

  useEffect(() => {
    if (!autoOpen || autoStarted.current || currentlyEmployed) return;
    const timer = setTimeout(() => {
      if (autoStarted.current) return;
      autoStarted.current = true;
      void submit();
    }, 0);
    return () => clearTimeout(timer);
  }, [autoOpen, currentlyEmployed, submit]);

  return (
    <>
      {autoOpen ? null : (
        <Button
          fullWidth
          label={currentlyEmployed ? t.company.markNotEmployed : t.company.markEmployed}
          onPress={() => (currentlyEmployed ? setOpen(true) : void submit())}
          disabled={mutation.isPending}
        />
      )}
      <Sheet
        visible={open}
        onClose={() => {
          setOpen(false);
          onClose?.();
        }}
        closeLabel={t.common.close}
      >
        <View style={{ gap: theme.spacing.md }}>
          {!currentlyEmployed ? (
            idConflict ? (
              <>
                <Text variant="heading">{t.company.markEmployed}</Text>
                <Text variant="body">
                  {t.company.employeeIdInUseBy.replace('{id}', member.employee_id ?? '').replace(
                    '{name}',
                    (() => {
                      const holder = employeeIdHolder(people, member.employee_id ?? '', member.id);
                      return holder
                        ? displayName(holder, null, null, t.misc.someone)
                        : t.misc.someone;
                    })(),
                  )}
                </Text>
                <Button
                  fullWidth
                  label={t.company.restoreWithoutId}
                  onPress={() => void restore('clear')}
                  disabled={mutation.isPending || checkingId}
                />
                <TextInput
                  value={newEmployeeId}
                  onChangeText={(value) => {
                    setNewEmployeeId(value);
                    setNewIdError(null);
                  }}
                  placeholder={t.company.newEmployeeId}
                  accessibilityLabel={t.company.newEmployeeId}
                  style={{
                    color: theme.color.text,
                    borderColor: theme.color.border,
                    borderWidth: 1,
                    borderRadius: theme.radius.md,
                    padding: 12,
                  }}
                />
                {newIdError ? <Text variant="body">{newIdError}</Text> : null}
                <Button
                  fullWidth
                  label={t.company.pickNewId}
                  onPress={() => void restore('new')}
                  disabled={mutation.isPending || checkingId || !newEmployeeId.trim()}
                />
              </>
            ) : (
              <>
                <Text variant="heading">{t.company.markEmployed}</Text>
                <Button
                  fullWidth
                  label={t.company.markEmployed}
                  onPress={() => void submit()}
                  disabled={mutation.isPending}
                />
              </>
            )
          ) : (
            <>
              <Text variant="heading">{t.company.markNotEmployed}</Text>
              <Text variant="body">{t.company.employmentHint}</Text>
              {settlement.companyOwes > 0n ? (
                <Text variant="subheading">
                  {t.company.leaveCompanyOwes.replace('{amount}', fmt(settlement.companyOwes))}
                </Text>
              ) : settlement.theyOwe > 0n ? (
                <Text variant="subheading" tone="negative">
                  {t.company.leaveTheyOwe.replace('{amount}', fmt(settlement.theyOwe))}
                </Text>
              ) : (
                <Text variant="body" tone="muted">
                  {t.company.leaveAllSettled}
                </Text>
              )}
              {settlement.companyOwes > 0n ? (
                <Button
                  fullWidth
                  variant="secondary"
                  label={t.company.leaveSettleNow}
                  onPress={() => {
                    setOpen(false);
                    router.push(`/group/${groupId}/company-statement?member=${member.id}`);
                  }}
                />
              ) : null}
              {view.isOwner && settlement.writeOffMax > 0n ? (
                <Button
                  fullWidth
                  variant="secondary"
                  label={t.company.leaveWriteOffConfirm.replace(
                    '{amount}',
                    fmt(settlement.writeOffMax),
                  )}
                  onPress={() => setWritingOff(true)}
                />
              ) : null}
              {/* A picked date, labelled: a typed YYYY-MM-DD box lost its
                  placeholder (its only label) as soon as it was prefilled. */}
              <View style={{ gap: theme.spacing.xs }}>
                <FieldLabel>{t.company.employmentDate}</FieldLabel>
                <DateField
                  label={t.company.employmentDate}
                  value={isEmploymentDate(endedOn) ? endedOn : null}
                  text={
                    isEmploymentDate(endedOn) ? showDate(endedOn, locale) : t.calendar.selectDate
                  }
                  onChange={setEndedOn}
                />
              </View>
              <TextInput
                value={note}
                onChangeText={(value) => setNote(value.slice(0, 200))}
                maxLength={200}
                placeholder={t.company.employmentNote}
                accessibilityLabel={t.company.employmentNote}
                style={{
                  color: theme.color.text,
                  borderColor: theme.color.border,
                  borderWidth: 1,
                  borderRadius: theme.radius.md,
                  padding: 12,
                }}
              />
              <Button
                fullWidth
                label={t.company.markNotEmployed}
                onPress={() => void submit()}
                disabled={mutation.isPending}
              />
            </>
          )}
        </View>
      </Sheet>
      <EditTextSheet
        visible={writingOff}
        title={t.company.leaveWriteOffTitle}
        hint={t.company.leaveWriteOffBody}
        placeholder={t.company.undoReasonLabel}
        value=""
        required
        multiline
        maxLength={200}
        autoCapitalize="sentences"
        saving={writeOff.isPending}
        onClose={() => setWritingOff(false)}
        onSave={(reason) => {
          void writeOff
            .mutateAsync({ memberId: member.id, amountMinor: settlement.writeOffMax, reason })
            .then(() => setWritingOff(false))
            .catch((error: unknown) =>
              notify({ title: t.company.leaveWriteOff, body: t.company[undoErrorKey(error)] }),
            );
        }}
      />
    </>
  );
}
