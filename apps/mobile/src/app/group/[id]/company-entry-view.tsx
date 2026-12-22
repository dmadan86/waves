/**
 * One company entry: what it is, where it stands (waiting, approved, rejected and
 * the admin's note), its photos, and the actions the viewer may take. An admin
 * approves or rejects (a rejection needs a note); the employee or an admin
 * withdraws. The entry list the viewer can open is already what the server let
 * them read, so a guessed id finds nothing.
 */

import { usePendingLabel } from '@/lib/pendingLabel';
import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import {
  advanceRecovered,
  flagsForEntry,
  format,
  money,
  reimbursedOn,
  type CompanyEntry,
  type CurrencyCode,
} from '@waves/core';
import { Button, iconSize, Text, useTheme } from '@waves/ui';

import { capPeriodWord } from '@/components/company/capLabels';
import { useCompanySpend } from '@/data/companyCapital';
import { canOfferUndo, undoErrorKey, undoTargetOf, useCompanyLeaving } from '@/data/companyUndo';
import { CompanyEntryPhotos } from '@/components/company/CompanyEntryPhotos';
import { distanceLabels } from '@/lib/distanceUnit';
import { kindLabel } from '@/components/company/CompanyStatementView';
import { EditTextSheet } from '@/components/EditTextSheet';
import { MoveToSheet } from '@/components/MoveToSheet';
import { ListRow, ScenicBody, ScenicHeader, StandardCard } from '@/components/standard';
import {
  useCompanyEntries,
  useCompanyPhotos,
  useCompanyProjects,
  useReviewCompanyEntry,
  useVoidCompanyEntry,
} from '@/data/companyEntries';
import { displayName } from '@/data/types';
import { fill, useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { useDialog } from '@/lib/dialog';
import { useCompanyTags } from '@/data/companyTags';
import { friendlyError } from '@/lib/errors';
import { showDate } from '@/lib/expenseDay';
import { useViewerId } from '@/lib/auth';
import { router, useGoBack } from '@/lib/navigation';
import { restrictedImageUrl } from '@/lib/storage';
import { useToast } from '@/lib/toast';
import { useVoiceAdded } from '@/lib/voiceSpaceStore';
import { StatusScrollView } from '@/components/standard/StatusScrollView';

export default function CompanyEntryViewScreen() {
  const { id, entry: entryParam } = useLocalSearchParams<{ id: string; entry?: string }>();
  const groupId = id ?? '';
  const goBack = useGoBack(`/group/${groupId}`);
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const pendingLabel = usePendingLabel();
  const { confirm } = useDialog();
  const toast = useToast();
  const view = useCompanyEntries(groupId);
  const spend = useCompanySpend(groupId);
  const projects = useCompanyProjects(groupId);
  const tagLabel = useCompanyTags(groupId, view).label;
  const review = useReviewCompanyEntry(groupId);
  const voidEntry = useVoidCompanyEntry(groupId);
  const [moveOpen, setMoveOpen] = useState(false);
  const [undoOpen, setUndoOpen] = useState(false);
  const { undo } = useCompanyLeaving(groupId);
  const voiceAdded = useVoiceAdded();
  const viewerId = useViewerId();
  const photos = useCompanyPhotos(entryParam ?? '');
  const [rejecting, setRejecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const entry: CompanyEntry | null =
    view.entries.find((row) => row.id === entryParam && !row.deleted) ?? null;
  const owner = entry ? view.members.find((m) => m.id === entry.memberId) : null;
  const currency = view.currency as CurrencyCode;
  const fmt = (minor: bigint): string => format(money(minor, currency), { locale });
  const mine = !!entry && entry.memberId === view.me?.id;
  const ownKind = entry?.kind === 'expense' || entry?.kind === 'allowance';
  // A paid claim (or the payment itself, or the credits it netted in) is frozen.
  const frozen =
    !!entry &&
    (entry.status === 'reimbursed' ||
      entry.reimbursementId !== null ||
      entry.coversClaims ||
      entry.kind === 'wage_payment' ||
      advanceRecovered(view.entries, entry));
  const canWithdraw =
    !!entry && !frozen && (view.isAdmin || (mine && ownKind && entry.createdBy === view.me?.id));
  // Only plain typed amounts: days and distance entries recompute their total on the server.
  const canEdit =
    canWithdraw && !entry?.pending && entry?.calcMode === 'typed' && entry.kind === 'expense';
  const paidOn = entry ? reimbursedOn(entry, view.entries) : null;
  const flags = entry
    ? flagsForEntry(entry, view.entries, view.policies, view.receiptEntryIds, spend)
    : [];
  const status = entry?.pending
    ? pendingLabel
    : entry?.status === 'submitted'
      ? t.company.awaiting
      : entry?.status === 'rejected'
        ? t.company.rejected
        : t.company.statusApproved;

  const banner =
    entry?.status === 'submitted'
      ? { bg: theme.color.warningSoft, fg: theme.color.warning, icon: 'time' as const }
      : entry?.status === 'rejected'
        ? { bg: theme.color.negativeSoft, fg: theme.color.negative, icon: 'close-circle' as const }
        : {
            bg: theme.color.positiveSoft,
            fg: theme.color.positive,
            icon: 'checkmark-circle' as const,
          };

  const run = async (work: () => Promise<unknown>, scope: string, done?: string): Promise<void> => {
    setError(null);
    try {
      await work();
      // A decision is the end of this screen: say so and go back to the list.
      if (done) {
        toast.show(done);
        goBack();
      }
    } catch (caught) {
      setError(friendlyError(caught, t.company.couldNotSave, scope));
    }
  };

  const withdraw = async (): Promise<void> => {
    if (!entry) return;
    const ok = await confirm({
      title: t.company.removeTitle,
      body: t.company.removeBody,
      confirmLabel: t.company.removeEntry,
      tone: 'danger',
    });
    if (!ok) return;
    await run(async () => {
      await voidEntry.mutateAsync({ entryId: entry.id });
      goBack();
    }, 'company.void');
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.color.bg }}>
      <StatusScrollView
        contentContainerStyle={{ paddingBottom: clearance }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <ScenicHeader title={t.company.editEntry} />
        <ScenicBody>
          {entry ? (
            <>
              <StandardCard style={{ gap: theme.spacing.md }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
                  <View
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: theme.radius.md,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: theme.color.brandSoft,
                    }}
                  >
                    <Ionicons name="cash-outline" size={iconSize.lg} color={theme.color.brand} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text variant="subheading" numberOfLines={1}>
                      {kindLabel(t, entry, tagLabel)}
                    </Text>
                    <Text variant="caption" tone="muted" numberOfLines={2}>
                      {[
                        entry.paidByCompany
                          ? t.company.companyPayer
                          : view.isAdmin && owner
                            ? displayName(owner, null, null, t.misc.someone)
                            : null,
                        showDate(entry.occurredOn, locale),
                        projects.find((p) => p.id === entry.projectId)?.name,
                        entry.calcMode === 'days_rate' && entry.days && entry.rateMinor !== null
                          ? fill(t.company.daysAt, { days: entry.days, rate: fmt(entry.rateMinor) })
                          : null,
                        entry.calcMode === 'distance_rate' &&
                        entry.distanceKm &&
                        entry.rateMinor !== null
                          ? fill(distanceLabels(t, entry.distanceUnit).mileageAt, {
                              km: entry.distanceKm,
                              rate: fmt(entry.rateMinor),
                            })
                          : null,
                        entry.fromText || entry.toText
                          ? `${entry.fromText ?? ''} - ${entry.toText ?? ''}`
                          : null,
                      ]
                        .filter(Boolean)

                        .join(' • ')}
                    </Text>
                  </View>
                  <View
                    style={{
                      paddingHorizontal: theme.spacing.md,
                      paddingVertical: theme.spacing.sm,
                      borderRadius: theme.radius.md,
                      backgroundColor: theme.color.brandSoft,
                    }}
                  >
                    <Text variant="heading" tone="brand" tabular>
                      {fmt(entry.amount)}
                    </Text>
                  </View>
                </View>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.spacing.sm,
                    padding: theme.spacing.md,
                    borderRadius: theme.radius.md,
                    backgroundColor: banner.bg,
                  }}
                >
                  <Ionicons name={banner.icon} size={iconSize.lg} color={banner.fg} />
                  <View style={{ flex: 1 }}>
                    <Text variant="subheading" style={{ color: banner.fg }}>
                      {status}
                    </Text>
                    {entry.status === 'submitted' ? (
                      <Text variant="caption" tone="muted">
                        {t.company.notCounted}
                      </Text>
                    ) : null}
                  </View>
                </View>
                {paidOn ? (
                  <ListRow
                    title={fill(t.company.reimbursedOn, { date: showDate(paidOn, locale) })}
                    divider
                  />
                ) : null}
                {view.isAdmin && flags.length > 0 ? (
                  <ListRow
                    title={`! ${
                      flags.every((f) => f.code === 'COMPANY_CAP')
                        ? t.company.capOver
                        : t.company.policyFlagged
                    }`}
                    subtitle={flags
                      .map((f) =>
                        f.code === 'RECEIPT'
                          ? fill(t.company.policyHintReceipt, { limit: fmt(f.limitMinor) })
                          : f.code === 'COMPANY_CAP' && f.cap
                            ? fill(t.company.capHintFlag, {
                                actual: fmt(f.actualMinor),
                                period: capPeriodWord(t, f.cap.period, f.cap.days, 'usage'),
                                limit: fmt(f.limitMinor),
                              })
                            : fill(t.company.policyHintLimit, {
                                actual: fmt(f.actualMinor),
                                period: f.period === 'day' ? t.company.perDay : t.company.perMonth,
                                limit: fmt(f.limitMinor),
                              }),
                      )
                      .join('\n')}
                    subtitleLines={4}
                    divider
                  />
                ) : null}
                {entry.vendor || entry.gstin || entry.invoiceNo || entry.gstAmount !== null ? (
                  <ListRow
                    title={entry.vendor ?? t.company.gstSection}
                    subtitle={[
                      entry.gstin,
                      entry.invoiceNo,
                      entry.gstAmount !== null
                        ? `${t.company.gstBefore} ${fmt(entry.amount - entry.gstAmount)} · ${t.company.gstAmount} ${fmt(entry.gstAmount)}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    subtitleLines={3}
                    divider={!!entry.note || !!entry.reviewNote}
                  />
                ) : null}
                {entry.note ? (
                  <View style={{ gap: theme.spacing.xs }}>
                    <Text variant="caption" tone="muted">
                      {t.company.formNote}
                    </Text>
                    <View
                      style={{
                        padding: theme.spacing.md,
                        borderRadius: theme.radius.md,
                        borderWidth: 1,
                        borderColor: theme.color.border,
                        backgroundColor: theme.color.surfaceMuted,
                      }}
                    >
                      <Text>{entry.note}</Text>
                    </View>
                  </View>
                ) : null}
                {entry.reviewNote ? (
                  <ListRow
                    title={t.company.reviewNote}
                    subtitle={entry.reviewNote}
                    subtitleLines={4}
                  />
                ) : null}
              </StandardCard>

              {entry.pending ? null : (
                <StandardCard style={{ gap: theme.spacing.sm }}>
                  <Text variant="subheading">{t.company.photos}</Text>
                  <CompanyEntryPhotos
                    groupId={groupId}
                    entryId={entry.id}
                    canAdd={!frozen && (view.isAdmin || mine)}
                    canRemove={(uploader) => !frozen && (view.isAdmin || uploader === view.me?.id)}
                  />
                </StandardCard>
              )}

              {view.isAdmin &&
              entry.status === 'submitted' &&
              view.needsOtherOwner(entry) &&
              !view.canApprove(entry) ? (
                <Text variant="caption" tone="muted">
                  {t.company.needsOtherOwner}
                </Text>
              ) : null}
              {view.isAdmin &&
              entry.status === 'submitted' &&
              view.canApprove(entry) &&
              (view.isOwner || entry.memberId !== view.me?.id) ? (
                <View style={{ gap: theme.spacing.sm }}>
                  <Button
                    label={t.company.approve}
                    fullWidth
                    disabled={
                      review.isPending || !!entry.pending || flags.some((f) => f.effect === 'block')
                    }
                    onPress={() =>
                      void run(
                        () =>
                          review.mutateAsync({
                            entryId: entry.id,
                            to: 'approved',
                            expectedVersion: entry.version,
                          }),
                        'company.approve',
                        t.company.statusApproved,
                      )
                    }
                  />
                  <Button
                    label={t.company.reject}
                    variant="secondary"
                    fullWidth
                    disabled={review.isPending || !!entry.pending}
                    onPress={() => setRejecting(true)}
                  />
                </View>
              ) : null}
              {canEdit ? (
                <Button
                  label={t.common.edit}
                  variant="secondary"
                  fullWidth
                  onPress={() => router.push(`/group/${groupId}/company-entry?edit=${entry.id}`)}
                />
              ) : null}
              {canWithdraw && mine && entry.kind === 'expense' && voiceAdded.isVoice(entry.id) ? (
                <Button
                  label={t.spaces.moveTo}
                  variant="secondary"
                  fullWidth
                  onPress={() => setMoveOpen(true)}
                />
              ) : null}
              {canWithdraw ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t.company.removeEntry}
                  onPress={() => void withdraw()}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: theme.spacing.sm,
                    minHeight: 48,
                    borderRadius: theme.radius.md,
                    backgroundColor: theme.color.negativeSoft,
                  }}
                >
                  <Ionicons name="trash-outline" size={iconSize.md} color={theme.color.negative} />
                  <Text variant="subheading" tone="negative">
                    {t.company.removeEntry}
                  </Text>
                </Pressable>
              ) : null}
              {frozen && (view.isAdmin || mine) ? (
                <Text variant="caption" tone="muted" align="center">
                  {t.company.frozenNote}
                </Text>
              ) : null}
              {frozen && view.isOwner && entry.kind === 'wage_payment' ? (
                <Button
                  label={t.company.correctThis}
                  variant="secondary"
                  fullWidth
                  onPress={() =>
                    router.push(
                      `/group/${groupId}/company-entry?member=${entry.memberId}&kind=wages&note=${encodeURIComponent(
                        fill(t.company.correctionNote, { date: entry.occurredOn }),
                      )}`,
                    )
                  }
                />
              ) : null}
              {canOfferUndo(entry, { isOwner: view.isOwner, meId: view.me?.id ?? null }) ? (
                <Button
                  label={t.company.undoPayment}
                  variant="secondary"
                  fullWidth
                  onPress={() => setUndoOpen(true)}
                />
              ) : null}
              {view.isAdmin && flags.some((f) => f.effect === 'block') ? (
                <Text variant="caption" tone="negative">
                  {fill(t.company.policyBlocked, {
                    limit: fmt(flags.find((f) => f.effect === 'block')?.limitMinor ?? 0n),
                  })}
                </Text>
              ) : null}
              {error ? (
                <Text accessibilityRole="alert" variant="caption" tone="negative">
                  {error}
                </Text>
              ) : null}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: theme.spacing.xs,
                }}
              >
                <Ionicons
                  name="information-circle-outline"
                  size={iconSize.sm}
                  color={theme.color.textMuted}
                />
                <Text variant="micro" tone="muted" style={{ flexShrink: 1 }}>
                  {view.isAdmin ? t.company.privacyAdmin : t.company.privacyEmployee}
                </Text>
              </View>
            </>
          ) : view.ready ? (
            <Text variant="caption" tone="muted">
              {t.company.none}
            </Text>
          ) : null}
        </ScenicBody>
      </StatusScrollView>
      {entry ? (
        <EditTextSheet
          visible={undoOpen}
          title={t.company.undoTitle}
          hint={t.company.undoBody}
          placeholder={t.company.undoReasonLabel}
          value=""
          required
          multiline
          maxLength={500}
          autoCapitalize="sentences"
          saving={undo.isPending}
          onClose={() => setUndoOpen(false)}
          onSave={(reason) => {
            const target = undoTargetOf(entry);
            if (!target) return;
            setError(null);
            undo
              .mutateAsync({ target, reason })
              .then(() => {
                setUndoOpen(false);
                toast.show(t.company.undoDone);
                goBack();
              })
              .catch((caught: unknown) => {
                setUndoOpen(false);
                setError(t.company[undoErrorKey(caught)]);
              });
          }}
        />
      ) : null}
      {entry ? (
        <MoveToSheet
          visible={moveOpen}
          onClose={() => setMoveOpen(false)}
          onMoved={() => goBack()}
          move={{
            from: { kind: 'company', groupId, id: entry.id },
            amount: entry.amount,
            currency: entry.currency,
            date: entry.occurredOn,
            note: entry.note ?? '',
            category: entry.category,
            parties: {
              splitKind: 'equal',
              payerProfileIds: [viewerId],
              participantProfileIds: [viewerId],
              photoCount: photos.length,
            },
            receiptUrls: async () => {
              const urls = await Promise.all(
                photos.map((photo) =>
                  restrictedImageUrl('company-entry-images', entry.id, photo.storagePath),
                ),
              );
              return urls.filter((url): url is string => url !== null);
            },
          }}
        />
      ) : null}
      <EditTextSheet
        visible={rejecting}
        title={t.company.rejectTitle}
        hint={fill(t.company.rejectHint, {
          name: entry?.paidByCompany
            ? t.company.companyPayer
            : owner
              ? displayName(owner, null, null, t.misc.someone)
              : t.misc.someone,
        })}
        value=""
        multiline
        saving={review.isPending}
        onClose={() => setRejecting(false)}
        onSave={(text) => {
          const note = text.trim();
          if (!entry || !note) return;
          setRejecting(false);
          void run(
            () =>
              review.mutateAsync({
                entryId: entry.id,
                to: 'rejected',
                note,
                expectedVersion: entry.version,
              }),
            'company.reject',
            t.company.rejected,
          );
        }}
      />
    </View>
  );
}
