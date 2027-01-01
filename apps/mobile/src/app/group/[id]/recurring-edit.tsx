/**
 * Change a repeating group expense: every part of it.
 *
 * Built from the expense form's own pieces rather than a lookalike — the same
 * description field, amount field, category list, split chips and participant
 * rows, driven by the same `ExpenseEditState` — plus the repeat sheet the
 * personal ledger uses for "how often". The state becomes a template, the core
 * validates it and diffs it against the saved rule (`recurringFullPatch`), and
 * only what changed is sent. The server makes the editor the author of what
 * posts next, and never back-pays: a new schedule starts from today.
 *
 * The currency is not editable (a repeating expense never converts and a rule
 * has no exchange rate), and an adjusted or itemised split is kept as saved.
 *
 * `create=1` (the recurring payment picker) opens the same form on a rule that does not exist yet:
 * split equally, paid by you, from today, with the name, category and frequency handed in.
 */

import { useMemo, useState } from 'react';
import DateTimePicker, { DateTimePickerAndroid } from '@/components/standard/DatePicker';
import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams } from 'expo-router';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';

import {
  editFromRule,
  fallbackCurrency,
  Frequency,
  isPoolGroup,
  recurringEditProblem,
  recurringFullPatch,
  type CurrencyCode,
  type GroupRecurringRule,
  type GroupRecurringWhen,
  type MemberId,
} from '@waves/core';
import { AmountField, Button, Callout, Card, Row, Screen, Text, useTheme } from '@waves/ui';

import { useDialog } from '@/lib/dialog';
import { withScenicGroup } from '@/components/ScenicScope';
import { CategoryRow, CategorySheet } from '@/components/Category';
import { DetailRow, DetailRows } from '@/components/DetailRows';
import { DescriptionField } from '@/components/expense/DescriptionField';
import { ChoiceRow, SheetOverlay } from '@/components/expense/SheetOverlay';
import { SplitKindChips, SplitParticipants } from '@/components/expense/SplitEditor';
import { DayStepper, RepeatSheet } from '@/components/RepeatPicker';
import {
  useCreateGroupRecurring,
  useGroupRecurring,
  useUpdateGroupRecurring,
} from '@/data/groupRecurring';
import { useGroup } from '@/data/hooks';
import { useCompanyGroupGuard } from '@/lib/useCompanyGroupGuard';
import { todayIso } from '@/data/personal';
import { displayName, isGhost, isViewer } from '@/data/types';
import { fill, useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { friendlyError } from '@/lib/errors';
import {
  editBlocker,
  entriesFor,
  lineAmountFor,
  previewShares,
  splitIssueFor,
  splitParamsFor,
  type ExpenseEditState,
} from '@/lib/expenseEdit';
import { dateFrom, isoDate, showDate } from '@/lib/expenseDay';
import { frequencyLabel, frequencyParam } from '@/lib/frequencyLabel';
import {
  editStateFromRule,
  newRuleDraft,
  splitIsEditable,
  templateFromState,
} from '@/lib/groupRecurringEdit';
import { fillEntries, SplitKind, type SplitEntries } from '@/lib/split';
import { useViewerId } from '@/lib/auth';
import { router } from '@/lib/navigation';
import { PlainHeader } from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { PersonAvatar } from '@/components/PersonAvatar';

function GroupRecurringEditScreen() {
  const { id, ruleId, create, name, category, frequency } = useLocalSearchParams<{
    id: string;
    ruleId?: string;
    create?: string;
    name?: string;
    category?: string;
    frequency?: string;
  }>();
  const groupId = id ?? '';
  useCompanyGroupGuard(groupId);
  const { rules, isLoading } = useGroupRecurring(groupId);
  const theme = useTheme();
  const { t } = useStrings();
  const { group, members } = useGroup(groupId);
  const viewerId = useViewerId();
  const [newId] = useState(() => randomUUID());
  const creating = create === '1';
  const live = (members.data ?? []).filter((member) => member.left_at === null);
  const me = live.find((member) => isViewer(member, viewerId));
  const rule = !creating
    ? rules.find((candidate) => candidate.id === ruleId)
    : group.data && me
      ? newRuleDraft({
          id: newId,
          groupId,
          me: me.id,
          members: live.map((member) => member.id),
          currency: group.data.default_currency ?? fallbackCurrency(),
          name: name ?? '',
          category: category ?? null,
          today: todayIso(),
        })
      : undefined;

  if (!rule) {
    return (
      <Screen edges={[]}>
        <PlainHeader title={creating ? t.recurringPay.newTitle : t.groupRecurring.editTitle} />
        {isLoading || creating ? null : (
          <Text tone="muted" align="center" style={{ paddingTop: theme.spacing.xxxl }}>
            {t.groupRecurring.empty}
          </Text>
        )}
      </Screen>
    );
  }
  // Keyed by the rule so a sync that rewrites it does not rewrite a half-made edit.
  return (
    <EditForm
      key={rule.id}
      groupId={groupId}
      opened={rule}
      creating={creating}
      startFrequency={creating ? frequencyParam(frequency) : null}
    />
  );
}

function EditForm({
  groupId,
  opened,
  creating,
  startFrequency,
}: {
  groupId: string;
  opened: GroupRecurringRule;
  creating: boolean;
  startFrequency: Frequency | null;
}) {
  const [collapseRef, collapse] = useCollapsingTitle();
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const r = t.groupRecurring;
  const dialog = useDialog();
  const viewerId = useViewerId();
  const { group, members } = useGroup(groupId);
  const pool = isPoolGroup(group.data);
  const update = useUpdateGroupRecurring(groupId);
  const createRule = useCreateGroupRecurring(groupId);
  // The rule as it was when the form opened; the diff is against this.
  const [rule] = useState(opened);
  const saving = update.isPending || createRule.isPending;
  const title = creating ? t.recurringPay.newTitle : r.editTitle;

  const [state, setState] = useState<ExpenseEditState>(() => editStateFromRule(rule));
  const today = todayIso();
  const [notes, setNotes] = useState(rule.notes ?? '');
  const [when, setWhen] = useState<GroupRecurringWhen>(() => ({
    ...editFromRule(rule).when,
    ...(startFrequency ? { frequency: startFrequency } : {}),
  }));
  const [picking, setPicking] = useState<'category' | 'payer' | 'repeat' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const people = members.data ?? [];
  const live = people.filter(
    (member) => member.left_at === null || state.participants.includes(member.id),
  );
  // Share it: the bill stays pooled, so there is no split to edit here.
  const editableSplit = !pool && splitIsEditable(rule);

  // Everyone in a weighted split needs a number to start from (as the form does).
  if (state.splitKind === SplitKind.Shares) {
    const filled = fillEntries('shares', state.weights, state.participants);
    if (filled) setState((current) => ({ ...current, weights: filled }));
  } else if (state.splitKind === SplitKind.Percent) {
    const filled = fillEntries('percent', state.percents, state.participants);
    if (filled) setState((current) => ({ ...current, percents: filled }));
  }

  const template = useMemo(
    () => templateFromState(state, rule, notes, pool),
    [state, rule, notes, pool],
  );
  const problem = recurringEditProblem({ template, when });
  const patch = recurringFullPatch(rule, { template, when });
  // A by-family rule keeps its own split (no controls here), so its typed entries must not be checked.
  const checked = editableSplit ? state : { ...state, splitKind: SplitKind.Equal };
  const splitIssue = splitIssueFor(checked, t.expense, locale);
  const blocker = editBlocker(checked, { ...t.expense }, locale);
  // A new form is not scolded for what nobody has typed yet; Save waits instead.
  const untouched = creating && (problem === 'name' || problem === 'amount');
  const message =
    !problem || untouched
      ? null
      : problem === 'name'
        ? r.problemName
        : problem === 'amount'
          ? r.problemAmount
          : problem === 'people'
            ? r.problemPeople
            : problem === 'payers'
              ? (blocker ?? r.problemPayers)
              : problem === 'split'
                ? (splitIssue ?? r.problemSplit)
                : r.problemDates;

  const preview = previewShares({
    amount: state.amount,
    currency: state.currency,
    params: splitParamsFor(state),
    participants: state.participants,
    seed: rule.id,
  });

  const setEntry = (memberId: MemberId, text: string): void => {
    const next = (current: SplitEntries): SplitEntries => ({ ...current, [memberId]: text });
    setState((current) =>
      current.splitKind === SplitKind.Shares
        ? { ...current, weights: next(current.weights) }
        : current.splitKind === SplitKind.Exact
          ? { ...current, exacts: next(current.exacts) }
          : { ...current, percents: next(current.percents) },
    );
  };

  const save = async (): Promise<void> => {
    if (saving) return;
    if (creating) {
      // The form may have stayed open past midnight.
      if (when.anchorDate < todayIso()) {
        setError(t.recurringPay.startPassed);
        return;
      }
      setError(null);
      try {
        await createRule.mutateAsync({ ruleId: rule.id, template, when });
        router.back();
      } catch (caught) {
        setError(friendlyError(caught, r.couldNotSave, 'recurring.create'));
      }
      return;
    }
    if (!patch) {
      router.back();
      return;
    }
    setError(null);
    try {
      await update.mutateAsync({ ruleId: rule.id, patch });
      router.back();
    } catch (caught) {
      setError(friendlyError(caught, r.couldNotSave, 'recurring.edit'));
    }
  };

  const pickDate = (value: string, onPick: (iso: string) => void): void => {
    DateTimePickerAndroid.open({
      value: dateFrom(value),
      mode: 'date',
      // A new payment starts today or later: a past start would post every one since.
      minimumDate: creating ? dateFrom(today) : undefined,
      onChange: (event, picked) => {
        if (event.type === 'set' && picked) onPick(isoDate(picked));
      },
    });
  };

  const dateRow = (label: string, value: string | null, onPick: (iso: string) => void) =>
    Platform.OS === 'ios' ? (
      <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Text variant="body">{label}</Text>
        <DateTimePicker
          value={dateFrom(value ?? when.anchorDate)}
          mode="date"
          minimumDate={creating ? dateFrom(today) : undefined}
          display="compact"
          onChange={(_event, picked) => picked && onPick(isoDate(picked))}
        />
      </Row>
    ) : (
      <DetailRow
        icon="calendar-outline"
        dense
        label={label}
        value={value ? showDate(value, locale) : r.endsNever}
        placeholder={!value}
        onPress={() => pickDate(value ?? when.anchorDate, onPick)}
      />
    );

  const payerNames = people
    .filter((member) => state.payers.has(member.id))
    .map((member) => displayName(member, viewerId));

  return (
    <Screen edges={[]}>
      <PlainHeader title={title} collapse={collapse} />

      {/* The keyboard lifts the form, as on Add vehicle, so the field being typed in stays in view.
       */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          ref={collapseRef}
          scrollEventThrottle={16}
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.xl,
            paddingBottom: clearance,
            gap: theme.spacing.md,
          }}
          showsVerticalScrollIndicator={false}
        >
          <LargeTitle collapse={collapse} title={title} />
          <Text variant="micro" tone="muted" align="center">
            {creating ? t.recurringPay.newHint : r.editHint}
          </Text>

          <DescriptionField
            value={state.description}
            onChange={(description) => setState((current) => ({ ...current, description }))}
            placeholder={t.expense.descriptionPlaceholder}
            accessibilityLabel={t.description}
            card
          />

          <Card style={{ gap: theme.spacing.xs }}>
            <AmountField
              currency={state.currency as CurrencyCode}
              value={state.amount}
              size="compact"
              framed
              onChange={(amount) =>
                setState((current) => {
                  const only =
                    current.payers.size === 1 ? [...current.payers.keys()][0] : undefined;
                  return {
                    ...current,
                    amount,
                    payers: only ? new Map([[only, amount]]) : current.payers,
                  };
                })
              }
            />
            <Text variant="micro" tone="muted">
              {fill(r.currencyNote, { currency: state.currency })}
            </Text>
          </Card>

          <DetailRows>
            <CategoryRow
              value={state.category}
              meta={state.categoryMeta}
              dense
              onPress={() => setPicking('category')}
            />
            <DetailRow
              icon="wallet-outline"
              dense
              label={t.paidBy}
              value={payerNames.join(', ') || t.paidBy}
              onPress={() => setPicking('payer')}
            />
          </DetailRows>
          {state.payers.size > 1 ? (
            <Text variant="micro" tone="muted">
              {r.severalPayers}
            </Text>
          ) : null}

          {editableSplit ? (
            <Card style={{ gap: theme.spacing.md }}>
              <Text variant="caption" tone="muted">
                {t.expense.detailSplit}
              </Text>
              <SplitKindChips
                value={state.splitKind}
                onChange={(splitKind) => setState((current) => ({ ...current, splitKind }))}
              />
              <SplitParticipants
                members={live}
                viewerId={viewerId}
                participants={state.participants}
                onToggle={(memberId) =>
                  setState((current) => ({
                    ...current,
                    participants: current.participants.includes(memberId)
                      ? current.participants.filter((existing) => existing !== memberId)
                      : [...current.participants, memberId],
                  }))
                }
                splitKind={state.splitKind}
                entries={entriesFor(state)}
                onEntryChange={setEntry}
                currency={state.currency}
                amount={state.amount}
                lineAmount={(memberId) => lineAmountFor(memberId, preview, state)}
                splitIssue={splitIssue}
              />
            </Card>
          ) : (
            <Text variant="micro" tone="muted">
              {pool ? t.household.splitThisOneHint : r.splitKept}
            </Text>
          )}

          <Card style={{ gap: theme.spacing.md }}>
            <DetailRow
              icon="repeat"
              dense
              label={r.repeat}
              value={frequencyLabel(t, when.frequency, when.interval ?? 2)}
              onPress={() => setPicking('repeat')}
            />
            {when.frequency === Frequency.TwiceAMonth ? (
              <DayStepper
                label={t.personal.secondDay}
                value={when.secondDay ?? 15}
                min={1}
                max={31}
                onChange={(secondDay) => setWhen((current) => ({ ...current, secondDay }))}
              />
            ) : null}
            {when.frequency === Frequency.EveryNMonths ? (
              <DayStepper
                label={t.personal.everyNMonths}
                value={when.interval ?? 2}
                min={2}
                max={24}
                onChange={(interval) => setWhen((current) => ({ ...current, interval }))}
              />
            ) : null}
            {dateRow(r.nextOn, when.anchorDate, (anchorDate) =>
              setWhen((current) => ({ ...current, anchorDate })),
            )}
            {dateRow(r.ends, when.endDate ?? null, (endDate) =>
              setWhen((current) => ({ ...current, endDate })),
            )}
            {when.endDate ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setWhen((current) => ({ ...current, endDate: null }))}
              >
                <Text variant="caption" tone="brand">
                  {r.endsNever}
                </Text>
              </Pressable>
            ) : null}
          </Card>

          <Card>
            <Text variant="micro" tone="muted">
              {r.notesLabel}
            </Text>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              multiline
              maxLength={500}
              accessibilityLabel={r.notesLabel}
              style={{ color: theme.color.text, fontSize: 16, minHeight: 40 }}
            />
          </Card>

          {message ? (
            <Text variant="micro" tone="negative" accessibilityRole="alert">
              {message}
            </Text>
          ) : null}
          {error ? <Callout tone="negative">{error}</Callout> : null}
          <Button
            label={r.save}
            disabled={problem !== null || saving}
            onPress={() => void save()}
          />
        </ScrollView>
      </KeyboardAvoidingView>

      {picking === 'category' ? (
        <CategorySheet
          value={state.category}
          onChange={(category, categoryMeta) => {
            setState((current) => ({ ...current, category, categoryMeta }));
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      ) : null}

      {picking === 'payer' ? (
        <SheetOverlay title={t.paidBy} onClose={() => setPicking(null)}>
          <View style={{ gap: theme.spacing.xs }}>
            {live.map((member) => (
              <ChoiceRow
                key={member.id}
                leading={
                  <PersonAvatar
                    member={member}
                    name={displayName(member)}
                    ghost={isGhost(member)}
                    size={32}
                  />
                }
                label={displayName(member, viewerId)}
                selected={state.payers.has(member.id)}
                onPress={() => {
                  const choose = () => {
                    setState((current) => ({
                      ...current,
                      payers: new Map([[member.id, current.amount]]),
                    }));
                    setPicking(null);
                  };
                  // Several payers become one: ask first, never drop them silently.
                  if (state.payers.size > 1)
                    void dialog
                      .confirm({
                        title: r.replacePayersTitle,
                        body: r.replacePayersBody,
                        confirmLabel: r.replacePayersAction,
                      })
                      .then((ok) => ok && choose());
                  else choose();
                }}
              />
            ))}
          </View>
        </SheetOverlay>
      ) : null}

      {picking === 'repeat' ? (
        <RepeatSheet
          value={{ frequency: when.frequency, interval: when.interval ?? 2 }}
          fallback={{ frequency: Frequency.Monthly, interval: 2 }}
          canStop={false}
          onChange={(next) => {
            if (next)
              setWhen((current) => ({
                ...current,
                frequency: next.frequency,
                interval: next.interval,
              }));
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      ) : null}
    </Screen>
  );
}

export default withScenicGroup(GroupRecurringEditScreen);
