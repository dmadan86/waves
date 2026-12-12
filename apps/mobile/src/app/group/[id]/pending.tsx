import Ionicons from '@expo/vector-icons/Ionicons';
import { PaymentWithdrawnError } from '@/lib/paymentWithdrawn';
import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { FlashList } from '@shopify/flash-list';

import { format, money, type CurrencyCode } from '@waves/core';

import {
  Button,
  Card,
  EmptyState,
  iconSize,
  MoneyText,
  Row,
  Screen,
  Text,
  useTheme,
} from '@waves/ui';

import {
  memberLookup,
  useConfirmSettlement,
  useDisputeSettlement,
  useGroup,
  useGroupLedger,
} from '@/data/hooks';
import { PlainHeader } from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { withScenicGroup } from '@/components/ScenicScope';
import { SettlementProof } from '@/components/SettlementProof';
import { useBlockedUsers } from '@/data/blocked';
import { isGhost, type SettlementRow } from '@/data/types';
import { fill, plural, useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useBottomClearance } from '@/lib/clearance';
import { formatPaidDay, paidDay } from '@/lib/paymentProof';
import { router } from '@/lib/navigation';
import { useToast } from '@/lib/toast';
import { awaitingMyConfirm } from '@/lib/families';
import { useDialog } from '@/lib/dialog';
import { memberNameById } from '@/lib/memberName';
import { PersonAvatar } from '@/components/PersonAvatar';
import { listGap } from '@/components/standard/listGap';

/**
 * Whole days left before a pending settlement auto-confirms — the 7-day window
 * the server's `waves_auto_confirm_settlements` job enforces, counted from the
 * moment the payer recorded it. Never below one; a claim past the window is
 * auto-confirmed by the cron and has already left this list. (Mirrors the same
 * helper on the group screen's hero.)
 */
const AUTO_CONFIRM_DAYS = 7;
function daysToConfirm(initiatedIso: string, now: number = Date.now()): number {
  const parsed = Date.parse(initiatedIso);
  if (!Number.isFinite(parsed)) return AUTO_CONFIRM_DAYS;
  const left = AUTO_CONFIRM_DAYS * 86_400_000 - (now - parsed);
  return Math.max(1, Math.ceil(left / 86_400_000));
}

/**
 * The full list of "somebody says they paid you" claims, when there are enough
 * of them that swiping the hero deck one card at a time is the wrong tool. Each
 * row is a claim with its amount and the days left before it auto-confirms, and
 * the two answers — confirm receipt, or say it never reached you. Neither moves
 * a balance (a pending settlement is not counted as settled); both retire the
 * claim, so a row leaves this list the moment it is acted on and the header
 * count follows it down to the all-clear.
 */
function PendingConfirmationsScreen() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const { confirm } = useDialog();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = id ?? '';
  const { profile } = useAuth();
  const [collapseRef, collapse] = useCollapsingTitle();

  const { everyone, settlements } = useGroup(groupId);
  const ledger = useGroupLedger(groupId, profile?.id ?? null);
  const toast = useToast();
  const confirmSettlement = useConfirmSettlement(groupId);
  const disputeSettlement = useDisputeSettlement(groupId);
  const { blockedIds } = useBlockedUsers();

  const lookup = memberLookup(everyone.data);
  const nameOf = (memberId: string | null): string => {
    return memberNameById(lookup, memberId, {
      viewerId: profile?.id,
      blocked: blockedIds,
      someone: t.misc.someone,
      leftLabel: t.misc.memberLeft,
    });
  };

  const pending: SettlementRow[] = awaitingMyConfirm(settlements.data ?? [], ledger);

  const total = pending.reduce((sum, settlement) => sum + BigInt(settlement.amount), 0n);
  const busy = confirmSettlement.isPending || disputeSettlement.isPending;

  // The payer took the payment back while this screen was open: say so, not nothing.
  const onWithdrawn = (error: unknown): void => {
    if (error instanceof PaymentWithdrawnError)
      toast.show(fill(t.group.paymentWithdrawnToast, { name: error.payerName }), 'info');
    else toast.show(t.couldNotSave, 'negative');
  };

  const reject = async (settlement: SettlementRow): Promise<void> => {
    const ok = await confirm({
      title: t.group.rejectTitle,
      body: fill(t.group.rejectBody, { name: nameOf(settlement.from_member_id) }),
      confirmLabel: t.group.rejectConfirm,
      cancelLabel: t.group.keep,
      tone: 'danger',
    });
    if (ok) disputeSettlement.mutate(settlement.id, { onError: onWithdrawn });
  };

  // Accepting money owed to you is not destructive, so this one keeps the
  // ordinary weight: a filled brand button, no warning mark.
  const confirmAll = async (): Promise<void> => {
    const ok = await confirm({
      title: t.group.confirmAll,
      body: fill(t.group.confirmAllBody, { count: pending.length }),
      confirmLabel: t.group.confirmAll,
    });
    if (ok) pending.forEach((settlement) => confirmSettlement.mutate(settlement.id));
  };

  // One currency: count and total. Mixed currencies: the count alone, never a summed total.
  const subtitle =
    pending.length === 0
      ? undefined
      : pending.every((s) => s.currency === pending[0]!.currency)
        ? `${plural(locale, pending.length, t.group.claimsCount)} · ${format(money(total, pending[0]!.currency as CurrencyCode), { locale })}`
        : plural(locale, pending.length, t.group.claimsCount);

  return (
    <Screen edges={[]}>
      <PlainHeader title={t.group.pendingTitle} subtitle={subtitle} collapse={collapse} />
      <View style={{ flex: 1, paddingHorizontal: theme.spacing.xl }}>
        <FlashList
          ref={collapseRef}
          scrollEventThrottle={16}
          data={pending}
          extraData={`${locale}|${pending.length}|${theme.scheme}`}
          keyExtractor={(settlement) => settlement.id}
          drawDistance={1500}
          contentContainerStyle={{ paddingTop: theme.spacing.lg, paddingBottom: clearance }}
          ItemSeparatorComponent={listGap(theme.spacing.md)}
          showsVerticalScrollIndicator={false}
          renderItem={({ item: settlement }) => {
            const member = lookup.get(settlement.from_member_id);
            return (
              <Card style={{ gap: theme.spacing.md }}>
                <Row style={{ gap: theme.spacing.md, alignItems: 'center' }}>
                  <PersonAvatar
                    name={nameOf(settlement.from_member_id)}
                    member={member}
                    ghost={member ? isGhost(member) : false}
                    size={44}
                  />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="subheading" numberOfLines={1}>
                      {nameOf(settlement.from_member_id)}
                    </Text>
                    <Row style={{ gap: theme.spacing.xs, alignItems: 'baseline' }}>
                      <MoneyText
                        amount={BigInt(settlement.amount)}
                        currency={settlement.currency}
                        locale={locale}
                        variant="caption"
                      />
                      <Text variant="micro" tone="muted">
                        ·{' '}
                        {fill(t.proof.paidOn, { date: formatPaidDay(paidDay(settlement), locale) })}{' '}
                        ·{' '}
                        {plural(
                          locale,
                          daysToConfirm(settlement.initiated_at),
                          t.group.daysToConfirm,
                        )}
                      </Text>
                    </Row>
                  </View>
                </Row>
                {/* The payer's evidence, if they attached any — the payee looks
                    at it here before deciding, so a confirm is never blind. */}
                <SettlementProof groupId={groupId} settlementId={settlement.id} canManage={false} />
                <Row style={{ gap: theme.spacing.md }}>
                  <View style={{ flex: 1 }}>
                    <Button
                      label={t.group.confirmReceived}
                      fullWidth
                      disabled={busy}
                      onPress={() =>
                        confirmSettlement.mutate(settlement.id, {
                          onSuccess: () => toast.show(t.group.paymentConfirmedToast),
                          onError: onWithdrawn,
                        })
                      }
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button
                      label={t.group.rejectSettlement}
                      variant="secondary"
                      fullWidth
                      disabled={busy}
                      onPress={() => void reject(settlement)}
                    />
                  </View>
                </Row>
              </Card>
            );
          }}
          ListHeaderComponent={
            <>
              <LargeTitle collapse={collapse} title={t.group.pendingTitle} subtitle={subtitle} />
              {pending.length > 1 ? (
                <View style={{ marginBottom: theme.spacing.md }}>
                  <Button
                    label={t.group.confirmAll}
                    variant="secondary"
                    fullWidth
                    disabled={busy}
                    onPress={() => void confirmAll()}
                  />
                </View>
              ) : null}
            </>
          }
          ListEmptyComponent={
            <View style={{ paddingTop: theme.spacing.xxxl }}>
              <EmptyState
                title={t.allSettled}
                body={t.group.nobodyOwes}
                icon={
                  <Ionicons
                    name="checkmark-circle"
                    size={iconSize.xxl}
                    color={theme.color.positive}
                  />
                }
              />
              <View style={{ paddingTop: theme.spacing.xl, alignItems: 'center' }}>
                <Button label={t.common.done} variant="secondary" onPress={() => router.back()} />
              </View>
            </View>
          }
        />
      </View>
    </Screen>
  );
}

export default withScenicGroup(PendingConfirmationsScreen);
