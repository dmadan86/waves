/**
 * "Split with": who shares ONE heard expense and how, in a sheet over the voice screen.
 *
 * Header, a summary of the total and the split, the members (ticked in or out, each with
 * their share), the split type (equally, by amount, by percentage) and who paid. Equally
 * is the default; by amount and by percentage show an inline figure per member and a
 * running "left to assign" until they add up. All the split maths is the add-expense
 * form's (`lib/expenseEdit`, `@waves/core`); the sheet only edits a copy.
 *
 * Done hands back the payer(s), the core split params and the people, and only when
 * the split adds up. When more expenses are still unedited, "Next: Petrol ₹800" saves this
 * one and moves on to that one.
 */

import { useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, View } from 'react-native';

import { format, money, type SplitParams } from '@waves/core';
import { Button, hapticSelect, iconSize, Sheet, Text, useTheme } from '@waves/ui';

import { PersonAvatar } from '@/components/PersonAvatar';
import { PayersEditor, usePayersState } from '@/components/expense/PayersEditor';
import { SplitEntryField } from '@/components/expense/SplitEditor';
import { Checkbox } from '@/components/standard/Checkbox';
import { LIST_TILE, ListCard, ListItem } from '@/components/standard/ListItem';
import { SectionHeader, SegmentedPills, StandardCard } from '@/components/standard/parts';
import { SheetHeader } from '@/components/standard/SheetHeader';
import { ValueTick } from '@/components/standard/ValueTick';
import { useGroup } from '@/data/hooks';
import { displayName, isGhost, isViewer, type MemberRow } from '@/data/types';
import { useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import {
  entriesFor,
  lineAmountFor,
  payerIssueFor,
  previewShares,
  splitIssueFor,
  splitParamsFor,
} from '@/lib/expenseEdit';
import { fillEntries, SplitKind, type SplitEntries } from '@/lib/split';
import { payerDoneAction, type SplitEdit } from '@/lib/voiceSplitPure';

export interface SplitSheetResult {
  payerId: string;
  /** Everyone who paid, with their figure against the sheet's total. */
  payers: Record<string, bigint>;
  params: SplitParams;
  participants: string[];
}

export function VoiceSplitSheet({
  visible,
  onClose,
  groupId,
  currency,
  amount,
  seed,
  onApply,
  initialView = 'people',
  seedPayers,
  subtitle,
  next,
}: {
  visible: boolean;
  onClose: () => void;
  groupId: string;
  currency: string;
  /** The expense total, minor units. */
  amount: bigint;
  /** What the sheet opens on. */
  seed: SplitEdit;
  onApply: (result: SplitSheetResult) => void;
  /** Open on the payer list instead of the people. */
  initialView?: 'people' | 'payer';
  /** Who paid, when more than the seed's one payer. */
  seedPayers?: Readonly<Record<string, bigint>>;
  /** Which expense this is ("Food · ₹500") when the sentence held several. */
  subtitle?: string;
  /** The next unedited expense ("Petrol ₹800"): Next saves this one and calls `go`. */
  next?: { label: string; go: () => void };
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const viewerId = useViewerId();
  const group = useGroup(groupId);
  const members = useMemo(
    () => (group.members.data ?? []).filter((member) => member.left_at === null),
    [group.members.data],
  );

  const payerState = usePayersState({
    amount,
    currency,
    seed: 'voice-payers',
    initial: new Map(
      Object.entries(seedPayers ?? (seed.payerId ? { [seed.payerId]: amount } : {})),
    ),
  });
  const payerId = [...payerState.payers.keys()][0] ?? '';
  const [view, setView] = useState(initialView);
  const [showKinds, setShowKinds] = useState(true);
  const [kind, setKind] = useState<SplitKind>(seed.kind);
  const [participants, setParticipants] = useState<string[]>([...seed.participants]);
  const [weights, setWeights] = useState<SplitEntries>(
    seed.kind === SplitKind.Shares ? seed.entries : {},
  );
  const [percents, setPercents] = useState<SplitEntries>(
    seed.kind === SplitKind.Percent ? seed.entries : {},
  );
  const [exacts, setExacts] = useState<SplitEntries>(
    seed.kind === SplitKind.Exact ? seed.entries : {},
  );

  // A weighted kind opens on something valid for whoever has no entry yet.
  if (kind === SplitKind.Shares) {
    const filled = fillEntries('shares', weights, participants);
    if (filled) setWeights(filled);
  } else if (kind === SplitKind.Percent) {
    const filled = fillEntries('percent', percents, participants);
    if (filled) setPercents(filled);
  }

  const edit = { splitKind: kind, weights, percents, exacts, participants, currency, amount };
  const params = splitParamsFor(edit);
  const preview = previewShares({ amount, currency, params, participants, seed: 'voice-split' });
  const issue = splitIssueFor(edit, t.expense, locale);
  const entries = entriesFor(edit);
  const setEntry = (memberId: string, text: string): void => {
    const write =
      kind === SplitKind.Shares ? setWeights : kind === SplitKind.Exact ? setExacts : setPercents;
    write((current) => ({ ...current, [memberId]: text }));
  };
  const toggle = (memberId: string): void =>
    setParticipants((current) =>
      current.includes(memberId) ? current.filter((id) => id !== memberId) : [...current, memberId],
    );
  const payerIssue = payerIssueFor(
    { amount, payers: new Map(payerState.payers), currency },
    t.expense,
    locale,
  );
  const ready =
    payerState.payers.size > 0 &&
    payerIssue === null &&
    participants.length > 0 &&
    issue === null &&
    preview !== null;
  const nameOf = (member: MemberRow): string =>
    isViewer(member, viewerId) ? t.voice.youLabel : displayName(member, viewerId);
  const apply = (): void =>
    onApply({
      payerId,
      payers: Object.fromEntries(payerState.payers),
      params,
      participants,
    });
  const fmt = (minor: bigint): string =>
    format(money(minor, currency), { locale, trimZeros: true });

  const payerText = payerState.many
    ? t.voiceScreen.payersPeople.replace('{count}', String(payerState.payers.size))
    : (() => {
        const sole = members.find((member) => member.id === payerId);
        return sole ? nameOf(sole) : t.voice.youLabel;
      })();
  const first = preview ? [...preview.values()][0] : undefined;
  const kindLabel =
    kind === SplitKind.Equal
      ? t.voiceScreen.splitEquallyTitle
      : kind === SplitKind.Exact
        ? t.voiceScreen.splitByAmount
        : kind === SplitKind.Percent
          ? t.voiceScreen.splitByPercentage
          : t.expense.shares;
  const summaryValue =
    kind === SplitKind.Equal
      ? first !== undefined
        ? t.voiceScreen.eachShare.replace('{amount}', fmt(first))
        : '—'
      : (issue ?? fmt(amount));
  const segments = [
    { value: SplitKind.Equal, label: t.expense.equally, icon: 'people-outline' as const },
    { value: SplitKind.Exact, label: t.voiceScreen.byAmount, icon: 'list-outline' as const },
    {
      value: SplitKind.Percent,
      label: t.voiceScreen.byPercentage,
      icon: 'pie-chart-outline' as const,
    },
    ...(kind === SplitKind.Shares
      ? [{ value: SplitKind.Shares, label: t.expense.shares, icon: 'stats-chart-outline' as const }]
      : []),
  ];

  const row = (member: MemberRow, index: number) => {
    const selected = participants.includes(member.id);
    const isPayer = payerState.payers.has(member.id);
    const name = nameOf(member);
    const share = selected
      ? lineAmountFor(member.id, preview, { splitKind: kind, percents, amount })
      : null;
    const shareText = share !== null ? fmt(share) : '';
    const field =
      kind !== SplitKind.Equal && selected ? (
        <SplitEntryField
          kind={kind}
          currency={currency}
          value={entries[member.id] ?? ''}
          onChange={(text) => setEntry(member.id, text)}
          name={name}
        />
      ) : null;
    return (
      <ListItem
        key={member.id}
        divider={index > 0}
        tint={isPayer && selected}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={shareText ? `${name}, ${shareText}` : name}
        onPress={() => {
          hapticSelect();
          toggle(member.id);
        }}
        leading={
          <PersonAvatar
            member={member}
            name={displayName(member)}
            ghost={isGhost(member)}
            size={LIST_TILE - 8}
          />
        }
        title={name}
        titleAccessory={
          isPayer ? (
            <View
              style={{
                paddingHorizontal: theme.spacing.sm,
                paddingVertical: 1,
                borderRadius: theme.radius.sm,
                backgroundColor: theme.color.brandSoft,
                borderWidth: 1,
                borderColor: theme.color.brand,
              }}
            >
              <Text variant="micro" tone="brand" style={{ fontWeight: '600' }}>
                {t.voiceScreen.payerChip}
              </Text>
            </View>
          ) : undefined
        }
        amount={
          selected
            ? (field ?? (
                <ValueTick value={shareText}>
                  <Text style={{ fontWeight: '700' }}>{shareText}</Text>
                </ValueTick>
              ))
            : undefined
        }
        caption={
          field && kind !== SplitKind.Exact && selected ? (
            <ValueTick value={shareText}>
              <Text variant="micro" tone="muted">
                {shareText}
              </Text>
            </ValueTick>
          ) : undefined
        }
        trailing={<Checkbox checked={selected} />}
      />
    );
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      closeLabel={t.common.close}
      style={{
        backgroundColor: theme.color.bg,
        paddingHorizontal: theme.spacing.lg,
        maxHeight: '90%',
      }}
    >
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={{ gap: theme.spacing.md, paddingBottom: theme.spacing.lg }}>
          {view === 'payer' ? (
            <>
              <SheetHeader
                icon="wallet-outline"
                title={t.voice.paidBy}
                subtitle={subtitle ?? t.voiceScreen.splitSheetSubtitle}
              />
              <PayersEditor
                members={members}
                viewerId={viewerId}
                payers={payerState.payers}
                paidText={payerState.paidText}
                manyPayers={payerState.many}
                amount={amount}
                currency={currency}
                message={payerIssue}
                onToggle={payerState.toggle}
                onEntry={payerState.entry}
                onEvenly={payerState.evenly}
                onMany={payerState.setManyPayers}
              />
              <Button
                label={t.common.done}
                variant="brand"
                fullWidth
                disabled={payerState.payers.size === 0 || payerIssue !== null}
                onPress={() => {
                  // Valid: Done applies and closes, as it always did; otherwise back to the people.
                  if (payerDoneAction(ready) === 'apply') {
                    apply();
                    onClose();
                  } else setView('people');
                }}
              />
            </>
          ) : (
            <>
              <SheetHeader
                icon="people-outline"
                title={t.voiceScreen.splitWith}
                subtitle={subtitle ?? t.voiceScreen.splitSheetSubtitle}
              />
              <StandardCard style={{ backgroundColor: theme.color.brandSoft }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showKinds }}
                  accessibilityLabel={`${kindLabel}, ${summaryValue}`}
                  onPress={() => setShowKinds((open) => !open)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}
                >
                  <Ionicons
                    name="layers-outline"
                    size={iconSize.lg}
                    color={theme.color.textMuted}
                  />
                  <View style={{ flex: 1 }}>
                    <Text variant="caption" tone="muted">
                      {t.voiceScreen.totalAmount}
                    </Text>
                    <ValueTick value={fmt(amount)}>
                      <Text variant="title" style={{ fontWeight: '700' }}>
                        {fmt(amount)}
                      </Text>
                    </ValueTick>
                  </View>
                  <View
                    style={{
                      width: 1,
                      alignSelf: 'stretch',
                      backgroundColor: theme.color.border,
                    }}
                  />
                  <Ionicons name="people-outline" size={iconSize.md} color={theme.color.brand} />
                  <View style={{ flex: 1 }}>
                    <Text variant="caption" tone="muted" numberOfLines={1}>
                      {kindLabel}
                    </Text>
                    <ValueTick value={summaryValue}>
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.7}
                        tone={issue ? 'negative' : 'brand'}
                        style={{ fontWeight: '700' }}
                      >
                        {summaryValue}
                      </Text>
                    </ValueTick>
                  </View>
                  <Ionicons
                    name={showKinds ? 'chevron-up' : 'chevron-down'}
                    size={iconSize.sm}
                    color={theme.color.textMuted}
                  />
                </Pressable>
              </StandardCard>

              <SectionHeader
                title={t.voiceScreen.selectMembers}
                trailing={
                  <Text variant="caption" tone="muted">
                    {t.voiceScreen.membersSelected
                      .replace('{chosen}', String(participants.length))
                      .replace('{total}', String(members.length))}
                  </Text>
                }
              />
              <ListCard>{members.map(row)}</ListCard>
              {issue && kind === SplitKind.Equal ? null : issue ? (
                <Text
                  variant="caption"
                  tone="negative"
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                >
                  {issue}
                </Text>
              ) : null}

              {showKinds ? (
                <View style={{ gap: theme.spacing.xs }}>
                  <Text variant="caption" tone="muted">
                    {t.voiceScreen.splitType}
                  </Text>
                  <SegmentedPills
                    filled
                    options={segments}
                    value={kind}
                    onChange={(next) => {
                      hapticSelect();
                      setKind(next);
                    }}
                  />
                </View>
              ) : null}

              {payerId ? (
                <ListCard>
                  <ListItem
                    title={t.voice.paidBy}
                    amount={payerText}
                    chevron
                    onPress={() => setView('payer')}
                    leading={
                      <Ionicons
                        name="wallet-outline"
                        size={iconSize.md}
                        color={theme.color.textMuted}
                      />
                    }
                    accessibilityLabel={t.voiceScreen.paidByName.replace('{name}', payerText)}
                  />
                </ListCard>
              ) : null}

              <Button
                label={t.common.done}
                variant="brand"
                fullWidth
                disabled={!ready}
                onPress={() => {
                  apply();
                  onClose();
                }}
              />
              {next ? (
                <Button
                  label={t.voiceScreen.nextExpense.replace('{name}', next.label)}
                  variant="ghost"
                  fullWidth
                  disabled={!ready}
                  onPress={() => {
                    apply();
                    next.go();
                  }}
                />
              ) : null}
            </>
          )}
        </View>
      </ScrollView>
    </Sheet>
  );
}
