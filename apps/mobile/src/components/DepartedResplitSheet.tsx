import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Network from 'expo-network';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from 'react-native';
import { format, money, type CurrencyCode, fallbackCurrency } from '@waves/core';
import { Button, Callout, EmptyState, iconSize, Row, Sheet, Text, useTheme } from '@waves/ui';
import { CategoryBadge } from '@/components/Category';
import { LIST_TILE, ListCard, ListItem, StandardCard } from '@/components/standard';
import { expenseTitle } from '@/data/expenseTitle';
import { useGroup, useGroupLedger, useResplitDeparted } from '@/data/hooks';
import { displayName } from '@/data/types';
import { fill, plural, useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import {
  buildResplitItem,
  departedBalanceAfter,
  RESPLIT_MODES,
  type ResplitMode,
  classifyDepartedExpenses,
  departedExpenseTotals,
  departedIds,
  groupExpensesByDate,
  resplitRowFigures,
  RESPLIT_UNDO_DAYS,
  showResplitSearch,
  summarizeDepartedExpenses,
  viewerShareDelta,
} from '@/lib/departedExpenses';
import { friendlyError } from '@/lib/errors';
import { router } from '@/lib/navigation';
import { useToast } from '@/lib/toast';
import { SyncStatus, useSync } from '@/sync';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

/** Re-split a departed member's bills among the people still in: one sheet, one confirm. */
export function DepartedResplitSheet({
  groupId,
  memberId,
  onClose,
}: {
  groupId: string;
  memberId: string;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const s = t.departedExpenses;
  const viewerId = useViewerId();
  const { group, members, everyone, expenses } = useGroup(groupId);
  const ledger = useGroupLedger(groupId, viewerId);
  const mutation = useResplitDeparted(groupId);
  const { status } = useSync();
  const network = Network.useNetworkState();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [infoOpen, setInfoOpen] = useState(false);
  // Everything starts ticked; only what the person unticks is remembered.
  const [unticked, setUntickedIds] = useState<Set<string>>(() => new Set());
  const [mode, setMode] = useState<ResplitMode>('share_equally');
  const [modeById, setModeById] = useState<Map<string, ResplitMode>>(() => new Map());
  const [showAllModes, setShowAllModes] = useState(false);
  // null until the person touches a group: then only the newest date is open.
  const [open, setOpen] = useState<Set<string> | null>(null);

  const member = everyone.data?.find((m) => m.id === memberId);
  const admin = members.data?.some(
    (m) => m.id === ledger.myMemberId && m.role === 'admin' && !m.left_at,
  );
  const viewerMember = ledger.myMemberId ?? undefined;
  const { equal, custom } = classifyDepartedExpenses(
    expenses.rows,
    memberId,
    viewerMember,
    departedIds(everyone.data),
  );
  const modeOf = (id: string) => modeById.get(id) ?? mode;
  const all = [...equal, ...custom].filter((candidate) => !candidate.noneRemaining);
  const rows = all.map((candidate) => {
    const version = candidate.expense.currentVersion!;
    const rowMode = modeOf(candidate.expense.id);
    const item = buildResplitItem(candidate, memberId, rowMode);
    return {
      candidate,
      item,
      mode: rowMode,
      ticked: item !== null && !unticked.has(candidate.expense.id),
      currency: version.currency,
      title: expenseTitle(version.description, version.category, t),
      ...(item
        ? resplitRowFigures(candidate, item, viewerMember)
        : { each: null, yours: 0n, delta: 0n }),
    };
  });
  const chosen = rows.filter((row) => row.ticked);
  const items = chosen.flatMap((row) => row.item ?? []);
  const count = items.length;
  const name = member ? displayName(member, null, undefined, t.misc.someone) : '';
  const fmt = (amount: bigint, currency = group.data?.default_currency ?? fallbackCurrency()) =>
    format(money(amount, currency as CurrencyCode), { locale });
  const showTotals = (values: Map<string, bigint>) =>
    [...values].map(([currency, amount]) => fmt(amount, currency)).join(' · ') || fmt(0n);
  const moved = summarizeDepartedExpenses(
    chosen.map((row) => row.candidate.expense),
    memberId,
    group.data,
  ).totals;
  const balance = departedBalanceAfter(ledger.net, memberId, moved);
  const settled = [...balance.values()].every((amount) => amount === 0n);
  const stillLine = [...balance]
    .filter(([, amount]) => amount !== 0n)
    .map(([currency, amount]) =>
      // What is left comes from bills not being re-split (and settlements), so no bill count here.
      fill(amount > 0n ? s.stillOwed : s.stillOwes, {
        name,
        amount: fmt(amount > 0n ? amount : -amount, currency),
      }),
    )
    .join(' · ');
  const stillIn = members.data?.filter((m) => !m.left_at).length ?? 0;
  const nameOf = (id: string) => {
    const row = everyone.data?.find((m) => m.id === id);
    return row ? displayName(row, viewerId, undefined, t.misc.someone) : t.misc.someone;
  };
  const needle = query.trim().toLowerCase();
  const shown = needle ? rows.filter((row) => row.title.toLowerCase().includes(needle)) : rows;
  const groups = groupExpensesByDate(shown.map((row) => row.candidate.expense));
  const byId = new Map(shown.map((row) => [row.candidate.expense.id, row]));
  const isOpen = (date: string) =>
    needle ? true : open ? open.has(date) : date === groups[0]?.date;
  const toggle = (date: string) =>
    setOpen((previous) => {
      const next = new Set(previous ?? groups.slice(0, 1).map((g) => g.date));
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });
  const anyCollapsed = !needle && groups.some((g) => !isOpen(g.date));
  const offline =
    status === SyncStatus.Offline ||
    network.isConnected === false ||
    network.isInternetReachable === false;
  const allowed = !!admin && !!member?.left_at && !offline && !mutation.isPending && count > 0;
  const expenseCount = (n: number) => plural(locale, n, s.expenseCount);
  const yourRise = viewerShareDelta(chosen);
  const submit = async () => {
    if (!allowed) return;
    const connection = await Network.getNetworkStateAsync().catch(() => null);
    if (
      !connection ||
      connection.isConnected === false ||
      connection.isInternetReachable === false
    ) {
      toast.show(s.offlineRetry, 'negative');
      return;
    }
    mutation.mutate({ memberId, items }, { onSuccess: onClose });
  };
  const pending = mutation.isPending;
  const setTicked = (ids: string[], on: boolean) =>
    setUntickedIds((previous) => {
      const next = new Set(previous);
      for (const id of ids) {
        if (on) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  const cycleMode = (id: string) =>
    setModeById((previous) => {
      const next = new Map(previous);
      const at = RESPLIT_MODES.indexOf(modeOf(id));
      next.set(id, RESPLIT_MODES[(at + 1) % RESPLIT_MODES.length]!);
      return next;
    });
  const modeLabels: Record<ResplitMode, string> = {
    keep: s.modeKeep,
    share_equally: s.modeShare,
    proportional: s.modeProportion,
    equal: s.modeEqual,
  };
  const modeHints: Record<ResplitMode, string> = {
    keep: s.modeKeepHint,
    share_equally: s.modeShareHint,
    proportional: s.modeProportionHint,
    equal: s.modeEqualHint,
  };
  const checkbox = (
    checked: boolean,
    onPress: () => void,
    label: string,
    disabled = false,
    mixed = false,
  ) => (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: mixed ? 'mixed' : checked, disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={{
        width: 36,
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Ionicons
        name={mixed ? 'remove-circle-outline' : checked ? 'checkbox' : 'square-outline'}
        size={24}
        color={checked || mixed ? theme.color.brand : theme.color.textMuted}
      />
    </Pressable>
  );
  const loading = members.isLoading || everyone.isLoading;
  const blocked = !member || !member.left_at ? 'missing' : !admin ? 'admin' : null;

  const cell = (
    icon: 'document-text-outline' | 'people-outline' | 'person-outline',
    head: string,
    label: string,
  ) => (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
      <Ionicons name={icon} size={iconSize.md} color={theme.color.brand} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="caption" style={{ fontWeight: '700' }}>
          {head}
        </Text>
        <Text variant="micro" tone="muted">
          {label}
        </Text>
      </View>
    </View>
  );

  return (
    <Sheet
      visible
      onClose={onClose}
      padded={false}
      closeLabel={t.common.close}
      style={{ maxHeight: '92%' }}
    >
      {loading ? (
        <ActivityIndicator color={theme.color.brand} style={{ margin: theme.spacing.xl }} />
      ) : blocked ? (
        <EmptyState
          title={blocked === 'admin' ? s.adminOnly : t.people.memberNotFound}
          body={blocked === 'admin' ? undefined : t.people.memberNotFoundBody}
        />
      ) : (
        <>
          <ScrollView
            style={{ flexShrink: 1 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: theme.spacing.md,
              paddingTop: theme.spacing.sm,
              gap: theme.spacing.sm,
            }}
          >
            <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: theme.color.negativeSoft,
                }}
              >
                <Text style={{ fontWeight: '800', color: theme.color.negative }}>
                  {[...name][0]?.toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="heading" accessibilityRole="header">
                  {fill(s.title, { name })}
                </Text>
                <Text variant="caption" tone="muted">
                  {fill(plural(locale, stillIn, s.resplitSub), { name })}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={s.resplitInfo}
                accessibilityState={{ expanded: infoOpen }}
                hitSlop={8}
                onPress={() => setInfoOpen((v) => !v)}
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="information-circle-outline" size={26} color={theme.color.brand} />
              </Pressable>
            </Row>
            {infoOpen ? <Callout tone="info">{fill(s.resplitInfoBody, { name })}</Callout> : null}
            {settled ? (
              <Row
                style={{
                  alignItems: 'center',
                  gap: theme.spacing.sm,
                  padding: theme.spacing.sm,
                  borderRadius: theme.radius.md,
                  backgroundColor: theme.color.positiveSoft,
                }}
              >
                <Ionicons name="checkmark-circle" size={iconSize.lg} color={theme.color.positive} />
                <Text variant="caption" style={{ flex: 1, fontWeight: '700' }}>
                  {fill(s.settledBanner, { name, amount: fmt(0n) })}
                </Text>
              </Row>
            ) : (
              <Callout tone="warning">{stillLine}</Callout>
            )}
            <Row
              style={{
                gap: theme.spacing.sm,
                padding: theme.spacing.sm,
                borderRadius: theme.radius.md,
                backgroundColor: theme.color.brandSoft,
              }}
            >
              {cell('document-text-outline', expenseCount(count), s.sumRe)}
              {cell(
                'people-outline',
                showTotals(
                  departedExpenseTotals(
                    chosen.map((r) => r.candidate.expense),
                    group.data,
                  ),
                ),
                s.sumTotal,
              )}
              {cell(
                'person-outline',
                [...yourRise]
                  .map(([c, a]) => `${a < 0n ? '-' : '+'}${fmt(a < 0n ? -a : a, c)}`)
                  .join(' · ') || `+${fmt(0n)}`,
                s.sumYours,
              )}
            </Row>
            <StandardCard style={{ gap: 2 }}>
              <Text variant="caption" style={{ fontWeight: '700' }}>
                {fill(s.modeTitle, { name })}
              </Text>
              {RESPLIT_MODES.filter((option) => showAllModes || option === mode).map((option) => (
                <Pressable
                  key={option}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: mode === option, disabled: pending }}
                  disabled={pending}
                  onPress={() => {
                    setMode(option);
                    // A choice here applies to every bill, overriding earlier per-bill picks.
                    setModeById(new Map());
                  }}
                  style={{
                    minHeight: 44,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.spacing.sm,
                  }}
                >
                  <Ionicons
                    name={mode === option ? 'radio-button-on' : 'radio-button-off'}
                    size={22}
                    color={mode === option ? theme.color.brand : theme.color.textMuted}
                  />
                  <View style={{ flex: 1 }}>
                    <Text variant="caption">{modeLabels[option]}</Text>
                    {showAllModes ? (
                      <Text variant="micro" tone="muted">
                        {fill(modeHints[option], { name })}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              ))}
              {showAllModes ? null : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: pending }}
                  disabled={pending}
                  onPress={() => setShowAllModes(true)}
                  style={{ minHeight: 44, justifyContent: 'center' }}
                >
                  <Text variant="caption" tone="brand">
                    {s.otherWays}
                  </Text>
                </Pressable>
              )}
            </StandardCard>
            {showResplitSearch(rows.length) ? (
              <Row
                style={{
                  alignItems: 'center',
                  gap: theme.spacing.sm,
                  minHeight: 44,
                  paddingHorizontal: theme.spacing.md,
                  borderRadius: theme.radius.pill,
                  backgroundColor: theme.color.surfaceMuted,
                }}
              >
                <Ionicons name="search" size={iconSize.sm} color={theme.color.textMuted} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder={s.searchExpenses}
                  placeholderTextColor={theme.color.textMuted}
                  accessibilityLabel={s.searchExpenses}
                  editable={!pending}
                  autoCorrect={false}
                  selectionColor={theme.color.brand}
                  style={{ flex: 1, fontSize: 15, color: theme.color.text, paddingVertical: 0 }}
                />
              </Row>
            ) : null}
            {groups.map(({ date, rows: dayRows }) => {
              const expanded = isOpen(date);
              const dayIds = dayRows.map((e) => e.id);
              const dayTicked = dayIds.filter((id) => byId.get(id)!.ticked).length;
              return (
                <View key={date} style={{ gap: theme.spacing.xs }}>
                  <Row
                    style={{
                      alignItems: 'center',
                      borderRadius: theme.radius.md,
                      backgroundColor: theme.color.brandSoft,
                    }}
                  >
                    {checkbox(
                      dayTicked === dayIds.length && dayIds.length > 0,
                      () => setTicked(dayIds, dayTicked !== dayIds.length),
                      fill(s.selectAll, { n: dayIds.length }),
                      pending || dayIds.length === 0,
                      dayTicked > 0 && dayTicked < dayIds.length,
                    )}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded }}
                      onPress={() => toggle(date)}
                      style={{
                        flex: 1,
                        minHeight: 40,
                        flexDirection: 'row',
                        alignItems: 'center',
                        columnGap: theme.spacing.sm,
                        paddingEnd: theme.spacing.md,
                      }}
                    >
                      <Text variant="caption" style={{ flex: 1, fontWeight: '700' }}>
                        {dateTimeFormat(locale, {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        }).format(new Date(`${date}T12:00:00`))}
                      </Text>
                      <Text variant="micro" tone="muted">
                        {expenseCount(dayRows.length)} ·{' '}
                        {showTotals(departedExpenseTotals(dayRows, group.data))}
                      </Text>
                      <Ionicons
                        name={expanded ? 'chevron-up' : 'chevron-down'}
                        size={iconSize.sm}
                        color={theme.color.textMuted}
                      />
                    </Pressable>
                  </Row>
                  {expanded ? (
                    <ListCard>
                      {dayRows.map((expense, index) => {
                        const row = byId.get(expense.id)!;
                        const version = expense.currentVersion!;
                        const pill =
                          row.each !== null
                            ? fill(s.eachPill, { amount: fmt(row.each, row.currency) })
                            : row.yours > 0n
                              ? fill(s.yourSharePill, { amount: fmt(row.yours, row.currency) })
                              : null;
                        return (
                          <ListItem
                            key={expense.id}
                            divider={index > 0}
                            accessibilityLabel={row.title}
                            onPress={() => router.push(`/group/${groupId}/expense/${expense.id}`)}
                            leading={
                              <Row style={{ alignItems: 'center' }}>
                                {checkbox(
                                  row.ticked,
                                  () => setTicked([expense.id], !row.ticked),
                                  row.title,
                                  pending || row.item === null,
                                )}
                                <CategoryBadge
                                  category={version.category}
                                  description={version.description}
                                  size={LIST_TILE}
                                />
                              </Row>
                            }
                            title={row.title}
                            subtitle={
                              <View style={{ gap: 2 }}>
                                <Text variant="caption" tone="muted">
                                  {fill(s.totalLine, {
                                    amount: fmt(BigInt(version.amount), row.currency),
                                  })}
                                </Text>
                                {showAllModes && row.ticked ? (
                                  <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel={s.modeChange}
                                    disabled={pending}
                                    onPress={() => cycleMode(expense.id)}
                                    hitSlop={8}
                                  >
                                    <Text variant="micro" style={{ color: theme.color.brand }}>
                                      {modeLabels[row.mode]}
                                    </Text>
                                  </Pressable>
                                ) : null}
                              </View>
                            }
                            amount={
                              pill ? (
                                <View
                                  style={{
                                    alignSelf: 'flex-end',
                                    paddingHorizontal: theme.spacing.sm,
                                    borderRadius: theme.radius.pill,
                                    backgroundColor: theme.color.brandSoft,
                                  }}
                                >
                                  <Text
                                    variant="caption"
                                    style={{ color: theme.color.brand, fontWeight: '700' }}
                                  >
                                    {pill}
                                  </Text>
                                </View>
                              ) : undefined
                            }
                            caption={
                              <Text variant="micro" tone="muted" style={{ textAlign: 'right' }}>
                                {row.candidate.remainingParticipants.map(nameOf).join(', ')}
                              </Text>
                            }
                            chevron
                          />
                        );
                      })}
                    </ListCard>
                  ) : null}
                </View>
              );
            })}
            {anyCollapsed ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setOpen(new Set(groups.map((g) => g.date)))}
                style={{
                  alignSelf: 'center',
                  minHeight: 44,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.spacing.xs,
                }}
              >
                <Text variant="caption" tone="brand" style={{ fontWeight: '700' }}>
                  {plural(locale, shown.length, s.showAll)}
                </Text>
                <Ionicons name="chevron-down" size={iconSize.sm} color={theme.color.brand} />
              </Pressable>
            ) : null}
            {mutation.isError ? (
              <Text accessibilityRole="alert" tone="negative">
                {friendlyError(mutation.error, t.couldNotSave, 'departed.resplit')}
              </Text>
            ) : null}
          </ScrollView>
          <View
            style={{
              paddingHorizontal: theme.spacing.md,
              paddingTop: theme.spacing.sm,
              gap: theme.spacing.sm,
            }}
          >
            <Row
              style={{
                alignItems: 'center',
                gap: theme.spacing.sm,
                padding: theme.spacing.sm,
                borderRadius: theme.radius.md,
                backgroundColor: theme.color.brandSoft,
              }}
            >
              <Ionicons name="calendar-outline" size={iconSize.md} color={theme.color.brand} />
              <Text variant="caption" style={{ flex: 1 }}>
                {fill(s.undoNote, { days: RESPLIT_UNDO_DAYS })}
              </Text>
            </Row>
            {offline ? (
              <Text variant="caption" tone="muted">
                {s.offline}
              </Text>
            ) : null}
            {pending ? <ActivityIndicator color={theme.color.brand} /> : null}
            <Button
              variant="brand"
              fullWidth
              label={plural(locale, count, s.confirm)}
              disabled={!allowed}
              onPress={() => void submit()}
            />
            <Button
              variant="secondary"
              fullWidth
              label={t.common.cancel}
              disabled={mutation.isPending}
              onPress={onClose}
            />
          </View>
        </>
      )}
    </Sheet>
  );
}
