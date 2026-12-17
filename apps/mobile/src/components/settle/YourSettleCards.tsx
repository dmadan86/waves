/**
 * The simplified Balances tab's own pieces: one card per person you settle with,
 * the folded "payments between others" line, and the calm all-square card.
 *
 * Presentation only. Every action is the settle flow's (`useSettleFlow`): Pay is
 * the same hand-off, Record cash and Mark received the same confirm sheet,
 * Confirm / Not received the same claim transitions the hero deck uses, and
 * Remind the same channel sheet (`useRemind`). Nothing here does money maths.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { type CurrencyCode } from '@waves/core';
import { Button, directionalIcon, iconSize, MoneyText, Row, Text, useTheme } from '@waves/ui';

import { PersonAvatar } from '@/components/PersonAvatar';
import { ListCard, StandardCard } from '@/components/standard';
import { OtherRow } from '@/components/settle/SettleRows';
import type { SettleFlow, SettleItem } from '@/components/settle/SettleBody';
import { isGhost, type MemberRow } from '@/data/types';
import { fill, plural, useStrings } from '@/i18n';
import type { PersonAmount } from '@/lib/debtsByPerson';
import { owingCardSubtitle } from '@/lib/balancesSimple';
import { hasLeft } from '@/lib/memberName';
import { OwedStatus, owedRowModel } from '@/lib/settleRow';
import type { PlanTransfer } from '@/lib/settlePlan';
import { useRemind } from '@/lib/useRemind';

type FlowRef = { readonly current: SettleFlow };
type PersonItem = Extract<SettleItem, { kind: 'settle-owed' | 'settle-owing' }>;

/**
 * The card both sides share: who and how much on top, two buttons under it.
 * Tinted by direction (the owe tint for what you pay, the brand tint for what
 * comes back), and the title always says which way the money goes, so the
 * colour is never the only signal.
 */
function PersonSettleCard({
  owe,
  member,
  ghost,
  name,
  title,
  subtitle,
  amounts,
  accessibilityLabel,
  actions,
}: {
  owe: boolean;
  member?: MemberRow;
  ghost: boolean;
  name: string;
  title: string;
  subtitle: string | null;
  amounts: readonly PersonAmount[];
  accessibilityLabel: string;
  actions: ReactNode;
}) {
  const theme = useTheme();
  const { locale } = useStrings();
  return (
    <View style={{ paddingBottom: theme.spacing.sm }}>
      <View
        style={{
          backgroundColor: owe ? theme.color.oweSoft : theme.color.brandSoft,
          borderRadius: theme.radius.lg,
          padding: theme.spacing.md,
          gap: theme.spacing.md,
        }}
      >
        <Row
          accessible
          accessibilityLabel={accessibilityLabel}
          style={{ alignItems: 'center', gap: theme.spacing.sm }}
        >
          <PersonAvatar name={name} member={member} ghost={ghost} size={36} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text variant="subheading" numberOfLines={2}>
              {title}
            </Text>
            {subtitle ? (
              <Text variant="caption" tone="muted" numberOfLines={2}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            {amounts.map((amount) => (
              <MoneyText
                exact
                key={amount.currency}
                amount={amount.minor}
                currency={amount.currency as CurrencyCode}
                locale={locale}
                mode="plain"
                tone={owe ? 'owe' : 'brand'}
              />
            ))}
          </View>
        </Row>
        <Row style={{ gap: theme.spacing.sm }}>{actions}</Row>
      </View>
    </View>
  );
}

/** With one currency the button acts on it; with several, the person picks which. */
function pickAndRun(
  flowRef: FlowRef,
  amounts: readonly PersonAmount[],
  name: string,
  run: (transfer: PlanTransfer) => unknown,
): void {
  void flowRef.current
    .pickAmount(amounts, name)
    .then((transfer) => (transfer ? run(transfer) : undefined));
}

/** "You pay Ravi ₹500": Pay hands off to their payment app, Record cash marks it paid. */
export function OwingCard({ item, flowRef }: { item: PersonItem; flowRef: FlowRef }) {
  const { t } = useStrings();
  const { debts, name, amountText, disabled } = item;
  const status =
    !item.member || isGhost(item.member)
      ? t.notJoinedYet
      : item.pending
        ? t.misc.settleStatusPending
        : null;
  const subtitle = owingCardSubtitle({
    status,
    onlyDebt: item.onlyDebt,
    settlesEverything: t.balancesSimple.settlesEverything,
  });
  const title = fill(t.balancesSimple.youPay, { name });
  // Several currencies: the amounts are on the card, and the button asks which.
  const payLabel =
    debts.amounts.length === 1
      ? fill(t.balancesSimple.payAmount, { amount: amountText })
      : t.misc.settlePay;
  return (
    <PersonSettleCard
      owe
      member={item.member}
      ghost={item.ghost}
      name={name}
      title={title}
      subtitle={subtitle}
      amounts={debts.amounts}
      accessibilityLabel={[title, amountText, subtitle].filter(Boolean).join('. ')}
      actions={
        <>
          <Button
            label={payLabel}
            accessibilityLabel={fill(t.misc.settlePayA11y, { name, amount: amountText })}
            size="sm"
            style={{ flex: 1 }}
            disabled={disabled}
            onPress={() =>
              pickAndRun(flowRef, debts.amounts, name, (transfer) => flowRef.current.pay(transfer))
            }
          />
          <Button
            label={t.balancesSimple.recordCash}
            accessibilityLabel={fill(t.misc.settleMarkPaidA11y, { name, amount: amountText })}
            variant="secondary"
            size="sm"
            style={{ flex: 1 }}
            disabled={disabled}
            onPress={() =>
              pickAndRun(flowRef, debts.amounts, name, (transfer) =>
                // Already marked and waiting on them: say so, record nothing twice.
                flowRef.current.isPending(transfer)
                  ? flowRef.current.explainPending()
                  : flowRef.current.markPaid(transfer),
              )
            }
          />
        </>
      }
    />
  );
}

/**
 * "Ravi pays you ₹500": Remind and Mark received; or, when they say they have
 * paid, Confirm and Not received right where you look.
 *
 * One reminder for everybody, however many currencies they owe in; it opens the
 * channel sheet (`useRemind`): Waves push for members on Waves, WhatsApp, SMS or
 * Share otherwise.
 */
export function OwedCard({ item, flowRef }: { item: PersonItem; flowRef: FlowRef }) {
  const { t } = useStrings();
  const { debts, member, name, pending, toConfirm, disabled, amountText } = item;
  const amounts = debts.amounts;
  const joined = Boolean(member && !isGhost(member));
  const left = hasLeft(member);
  const lead = amounts[0];
  const remind = useRemind({
    groupId: item.groupId,
    memberId: debts.memberId,
    currency: lead?.currency ?? '',
    joined,
    phone: member?.invite_phone ?? null,
    joinToken: item.joinToken,
    name,
    groupName: item.groupName,
    amountText,
  });
  const row = owedRowModel({
    joined,
    hasMember: Boolean(member),
    left,
    pending,
    reminded: remind.reminded,
  });
  const claimed = toConfirm.length > 0;
  const status =
    row.status === OwedStatus.Feedback
      ? (remind.outcome?.label ?? t.people.reminded)
      : row.status === OwedStatus.Pending
        ? t.misc.settleStatusPending
        : row.status === OwedStatus.Left
          ? t.misc.settleLeftOwes
          : row.status === OwedStatus.NotOnWaves
            ? t.notJoinedYet
            : null;
  const subtitle = claimed
    ? item.claimDate
      ? fill(t.balancesSimple.saysPaidOn, { date: item.claimDate })
      : t.misc.settleStatusPending
    : (status ?? t.balancesSimple.notPaidYet);
  const title = fill(t.balancesSimple.paysYou, { name });
  // They paid me, outside the app: the confirm sheet, after a pending check.
  const markReceived = () =>
    pickAndRun(flowRef, amounts, name, (transfer) =>
      flowRef.current.isPending(transfer)
        ? flowRef.current.explainPending()
        : flowRef.current.markReceived(transfer),
    );
  return (
    <>
      <PersonSettleCard
        owe={false}
        member={member}
        ghost={item.ghost}
        name={name}
        title={title}
        subtitle={subtitle}
        amounts={amounts}
        accessibilityLabel={[title, amountText, subtitle].filter(Boolean).join('. ')}
        actions={
          claimed ? (
            <>
              <Button
                label={t.balancesSimple.confirm}
                accessibilityLabel={fill(t.balancesSimple.confirmA11y, {
                  name,
                  amount: amountText,
                })}
                size="sm"
                style={{ flex: 1 }}
                disabled={disabled}
                onPress={() => flowRef.current.confirmClaims(toConfirm)}
              />
              <Button
                label={t.group.rejectSettlement}
                accessibilityLabel={fill(t.balancesSimple.notReceivedA11y, {
                  name,
                  amount: amountText,
                })}
                variant="secondary"
                size="sm"
                style={{ flex: 1 }}
                disabled={disabled}
                onPress={() => void flowRef.current.disputeClaims(toConfirm, debts.memberId)}
              />
            </>
          ) : (
            <>
              {row.remind ? (
                <Button
                  label={t.balancesSimple.remind}
                  accessibilityLabel={fill(t.misc.settleRemindA11y, { name, amount: amountText })}
                  size="sm"
                  style={{ flex: 1 }}
                  onPress={remind.open}
                />
              ) : null}
              <Button
                label={t.balancesSimple.markReceived}
                accessibilityLabel={fill(t.misc.settleRecordA11y, { name, amount: amountText })}
                variant={row.remind ? 'secondary' : 'primary'}
                size="sm"
                style={{ flex: 1 }}
                disabled={disabled}
                onPress={markReceived}
              />
            </>
          )
        }
      />
      {remind.sheet}
    </>
  );
}

/**
 * "2 payments between others · Show": the plan's transfers that do not touch
 * you, folded to one line under everyone's balance and opened in place. Each
 * transfer still opens the who-pays-whom view.
 */
export function OthersFold({
  item,
  onToggle,
  onOpenTransfer,
}: {
  item: Extract<SettleItem, { kind: 'settle-others' }>;
  onToggle: () => void;
  onOpenTransfer: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const label = plural(locale, item.rows.length, t.balancesSimple.othersCount);
  const action = item.open ? t.balancesSimple.hide : t.balancesSimple.show;
  return (
    <View
      style={{
        backgroundColor: theme.color.surface,
        borderWidth: 1,
        borderColor: theme.color.border,
        // Attached: the foot of the Everyone card above, which drew its own bottom line.
        borderTopWidth: item.attached ? 0 : 1,
        borderTopLeftRadius: item.attached ? 0 : theme.radius.lg,
        borderTopRightRadius: item.attached ? 0 : theme.radius.lg,
        borderBottomLeftRadius: theme.radius.lg,
        borderBottomRightRadius: theme.radius.lg,
        marginTop: item.attached ? 0 : theme.spacing.sm,
        overflow: 'hidden',
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}. ${action}`}
        accessibilityState={{ expanded: item.open }}
        onPress={onToggle}
        style={({ pressed }) => ({
          minHeight: 48,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.sm,
          paddingHorizontal: theme.spacing.md,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Text
          variant="caption"
          tone="brand"
          numberOfLines={1}
          style={{ flex: 1, fontWeight: '600' }}
        >
          {label}
        </Text>
        <Text variant="caption" tone="brand" style={{ fontWeight: '600' }}>
          {action}
        </Text>
        <Ionicons
          name={item.open ? 'chevron-up' : directionalIcon('chevron-forward')}
          size={iconSize.sm}
          color={theme.color.brand}
        />
      </Pressable>
      {item.open ? (
        <ListCard style={FLAT_LIST}>
          {item.rows.map((row) => (
            <OtherRow
              key={row.key}
              divider
              who={row.who}
              fromName={row.fromName}
              toName={row.toName}
              from={row.from}
              to={row.to}
              fromGhost={row.fromGhost}
              toGhost={row.toGhost}
              amount={row.transfer.amount}
              currency={row.transfer.currency}
              locale={locale}
              onPress={onOpenTransfer}
            />
          ))}
        </ListCard>
      ) : null}
    </View>
  );
}

/** Nobody owes anybody: one calm card instead of empty lists and zero rows. */
export function SquareCard() {
  const theme = useTheme();
  const { t } = useStrings();
  return (
    <View
      style={{ paddingBottom: theme.spacing.sm }}
      accessible
      accessibilityLabel={`${t.balancesSimple.squareTitle}. ${t.balancesSimple.squareBody}`}
      accessibilityLiveRegion="polite"
    >
      <StandardCard
        style={{ alignItems: 'center', gap: theme.spacing.xs, paddingVertical: theme.spacing.xl }}
      >
        <View
          style={{
            width: 52,
            height: 52,
            borderRadius: 26,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.color.brandSoft,
          }}
        >
          <Ionicons name="checkmark" size={iconSize.xxxl} color={theme.color.brand} />
        </View>
        <Text variant="heading" style={{ textAlign: 'center' }}>
          {t.balancesSimple.squareTitle}
        </Text>
        <Text variant="caption" tone="muted" style={{ textAlign: 'center' }}>
          {t.balancesSimple.squareBody}
        </Text>
      </StandardCard>
    </View>
  );
}

/** The rows sit inside the fold's own frame, so the list card draws no second one. */
const FLAT_LIST = { borderWidth: 0, borderRadius: 0, backgroundColor: 'transparent' } as const;
