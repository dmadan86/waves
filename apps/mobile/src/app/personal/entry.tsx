/**
 * The private ledger's one form (A56) — an expense or an income, once or
 * repeating. No group, no split, no members: an amount, what it was for, when,
 * and whether it happens again.
 *
 * It used to be three forms. "Add expense" and "Add income" were two buttons
 * into this screen, which then asked the same question again with a segmented
 * control; and "Recurring" was a room of its own holding a second editor that
 * forked into expense and income for a third time. Three ways to say the same
 * sentence, each laid out differently, and the person had to answer "which
 * screen am I on" before they could answer "what happened". So: one form.
 * Direction is a control inside it, and repeating is a property of the entry —
 * a row that reads "Never" until it reads "Monthly".
 *
 * The recurring *list* is still its own screen, because a list of rules and the
 * form that writes one are different things; it now opens this form instead of
 * carrying an editor of its own.
 *
 * The fields below the amount are the rows the expense screens use — the same
 * `DetailRows` in the same `Card` that add-expense folds its date, category,
 * rail and currency into, and that the expense screen states a filed bill's
 * facts in. A short answer already filled in, changed from a sheet, read down
 * one column. The private ledger was the last place still asking those
 * questions as stacked captions and chip lanes.
 *
 * Reached from the Me tab's add buttons, from the ledger's "+", from the
 * recurring list (`repeats=1` to create, `recurringId` to edit), and — with a
 * `loanId` — as a loan repayment. A repayment is neither categorised nor
 * repeatable: the loan decides its direction and the schedule belongs to the
 * loan, not to one payment on it.
 */

import { useState, type ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { DatePickerBlock } from '@/components/personal/DatePickerBlock';
import { trackFeature } from '@/lib/events';
import { useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  currencySymbol,
  Frequency,
  frequencyOf,
  incomeSource,
  type CurrencyCode,
  type PersonalRecurring,
  type PersonalTxn,
  type TxnKind,
  normalizePaymentMethod,
} from '@waves/core';
import {
  AmountField,
  AmountKeypad,
  Button,
  Card,
  directionalIcon,
  IconButton,
  iconSize,
  Row,
  Screen,
  Text,
  Toggle,
  useTheme,
} from '@waves/ui';

import { TranslucentBackButton } from '@/components/ContactPickerScene';
import { CategoryBadge, CategorySheet } from '@/components/Category';
import { InfoDisclosure } from '@/components/InfoDisclosure';
import { ChoiceRow, SheetOverlay } from '@/components/expense/SheetOverlay';
import { DetailRow, DetailRows } from '@/components/DetailRows';
import { DayStepper, RepeatSheet } from '@/components/RepeatPicker';
import { MoveReceiptNotice } from '@/components/MoveToFamily';
import { PersonalMoveSheet } from '@/components/PersonalMoveSheet';
import { PersonalNoteField } from '@/components/PersonalNoteField';
import { PersonalReceiptRow } from '@/components/PersonalReceiptRow';
import { SourceSheet, useSourceLabel } from '@/components/IncomeSource';
import {
  todayIso,
  useDeletePersonalRecord,
  usePersonalLedger,
  useUpsertPersonalRecord,
} from '@/data/personal';
import { useRecordWrites, useSpaceCurrency, useSpaceName } from '@/data/personalWealth';
import { showDate } from '@/lib/expenseDay';
import { friendlyError } from '@/lib/errors';
import { router } from '@/lib/navigation';
import { useToast } from '@/lib/toast';
import { planningHref } from '@/lib/openPlanning';
import { routeAmount } from '@/lib/routeAmount';
import { useSync } from '@/sync';
import { useViewerId } from '@/lib/auth';
import { currentPlaceIfGranted } from '@/lib/location';
import { removePersonalReceipt, staleReceiptKeys } from '@/lib/personalReceipt';
import { deviceCountry, useStrings } from '@/i18n';
import { paymentMethodLabel } from '@/lib/paymentMethodLabel';
import { PersonalGuard } from '@/components/PersonalGuard';
import { useBottomClearance } from '@/lib/clearance';
import { useDialog } from '@/lib/dialog';
import { frequencyLabel, frequencyParam } from '@/lib/frequencyLabel';
import {
  categoryAfterKindChange,
  entryRecord,
  NEW_REPEAT,
  quickPickIds,
  repeatOf,
  type EntryRepeat,
} from '@/lib/personalEntry';
import { recurringTabMemory } from '@/lib/recurringList';
import { CurrencySheet } from '@/components/expense/CurrencySheet';
import { amountInCurrency } from '@/lib/expenseForm';
import { KindPills } from '@/components/KindPills';
import { SPEC_ACCENT, SPEC_INK, SPEC_MUTED } from '@/lib/specPalette';

function PersonalEntryScreenBody() {
  const theme = useTheme();
  const { t } = useStrings();
  const params = useLocalSearchParams<{
    kind?: string;
    id?: string;
    loanId?: string;
    recurringId?: string;
    repeats?: string;
    addRecurring?: string;
    /** How often a new rule repeats, when the picker knows (insurance is yearly). */
    frequency?: string;
    /** Opened from Big Bills: the form is titled for a big bill. */
    bigBill?: string;
    recordPayment?: string;
    category?: string;
    /** Handed over by the quick sheet's "More details": what was already typed
        there, so the form opens on it rather than throwing it away. */
    amount?: string;
    currency?: string;
    /** The quick sheet's note, when one was typed before "Advanced". */
    note?: string;
    /** A couple/home group: read and write that space's records, not Personal's. */
    space?: string;
  }>();
  const dc = useSpaceCurrency(params.space);
  const { hydrated } = useSync();
  const { txns, recurrings } = usePersonalLedger(params.space);

  const editingTxn = params.id ? txns.find((txn) => txn.id === params.id) : undefined;
  const editingRule = params.recurringId
    ? recurrings.find((rule) => rule.id === params.recurringId)
    : undefined;

  // Editing an id that has not resolved — a transaction or a rule, the same two
  // very different cases either way:
  //  - the mirror is still loading from disk (`!hydrated`): hold a spinner rather
  //    than render a blank form whose Save would overwrite the record with empties;
  //  - hydration is done and the id still isn't there (deleted, or a stale link):
  //    say so and offer a way back, instead of a spinner that never ends.
  if ((params.id || params.recurringId) && !editingTxn && !editingRule) {
    return (
      <Screen>
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            gap: theme.spacing.lg,
            padding: theme.spacing.xl,
          }}
        >
          {hydrated ? (
            <>
              <Text tone="muted" align="center">
                {t.personal.entryMissing}
              </Text>
              <Button label={t.common.back} variant="secondary" onPress={() => router.back()} />
            </>
          ) : (
            <ActivityIndicator color={theme.color.brand} />
          )}
        </View>
      </Screen>
    );
  }

  // Keyed so a create and each distinct edited record mount their own fresh form.
  return (
    <EntryForm
      key={editingTxn?.id ?? editingRule?.id ?? 'new'}
      editingTxn={editingTxn}
      editingRule={editingRule}
      defaultKind={params.kind === 'income' ? 'income' : 'expense'}
      paramLoanId={typeof params.loanId === 'string' ? params.loanId : null}
      startRepeating={params.repeats === '1'}
      addRecurring={params.addRecurring === '1'}
      startFrequency={frequencyParam(params.frequency)}
      bigBill={params.bigBill === '1'}
      recordPayment={params.recordPayment === '1'}
      startCategory={typeof params.category === 'string' ? params.category : null}
      startAmount={routeAmount(params.amount)}
      startNote={typeof params.note === 'string' ? params.note : ''}
      currency={editingTxn?.currency ?? editingRule?.currency ?? params.currency ?? dc}
      space={params.space}
      t={t}
    />
  );
}

function EntryForm({
  editingTxn,
  editingRule,
  defaultKind,
  paramLoanId,
  startRepeating,
  addRecurring,
  startFrequency,
  bigBill,
  recordPayment,
  startCategory,
  startAmount,
  startNote,
  currency: startCurrency,
  space,
  t,
}: {
  editingTxn?: PersonalTxn;
  editingRule?: PersonalRecurring;
  defaultKind: TxnKind;
  paramLoanId: string | null;
  startRepeating: boolean;
  addRecurring: boolean;
  startFrequency: Frequency;
  bigBill: boolean;
  recordPayment: boolean;
  startCategory: string | null;
  /** What a hand-off already knows the amount to be; zero for a bare new entry. */
  startAmount: bigint;
  startNote: string;
  currency: string;
  space?: string;
  t: ReturnType<typeof useStrings>['t'];
}) {
  const theme = useTheme();
  const { locale } = useStrings();
  const { confirm } = useDialog();
  const toast = useToast();
  const clearance = useBottomClearance();
  const upsert = useUpsertPersonalRecord();
  const remove = useDeletePersonalRecord();
  const spaceWrites = useRecordWrites(space);
  const spaceName = useSpaceName(space);

  const editing = editingTxn ?? editingRule;
  // Starts on the person's own currency (or the one handed in); a new entry can
  // switch it through the one shared currency sheet.
  const [currency, setCurrency] = useState(startCurrency);
  const [pickingCurrency, setPickingCurrency] = useState(false);
  const [kind, setKind] = useState<TxnKind>(
    editingTxn?.kind ?? editingRule?.txnKind ?? defaultKind,
  );
  const [amount, setAmount] = useState<bigint>(editing?.amount ?? startAmount);
  const [note, setNote] = useState(editing?.note ?? startNote);
  const [category, setCategory] = useState<string | null>(editing?.category ?? startCategory);
  // For a one-off this is the day it happened; for a repeating one it is the day
  // the schedule *starts*, which is why an existing rule opens on its anchor and
  // not on its next due date. A rule can only be told it began last year from
  // here, and knowing which months are missing is the whole point of its
  // timeline.
  const [date, setDate] = useState(editingRule?.anchorDate || editingTxn?.date || todayIso());
  const [repeat, setRepeat] = useState<EntryRepeat | null>(
    editingRule
      ? repeatOf(editingRule, frequencyOf(editingRule))
      : startRepeating
        ? { ...NEW_REPEAT, frequency: startFrequency }
        : null,
  );
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [picking, setPicking] = useState<'what' | 'repeat' | 'method' | null>(null);
  const [splitting, setSplitting] = useState(false);
  // How it was paid. A new entry starts on cash, the answer most spends have;
  // an existing one keeps what it has, or none.
  const [paymentMethod, setPaymentMethod] = useState<string | null>(
    editingTxn ? (editingTxn.paymentMethod ?? null) : 'cash',
  );

  // A work spend to claim back (the agent's "Claim this from work?" sets it too).
  const [reimbursable, setReimbursable] = useState<boolean>(editingTxn?.reimbursable === true);
  // Claim evidence: when it was captured, and where only if location was already allowed.
  const [capturedAt] = useState<string | null>(() =>
    editingTxn ? (editingTxn.capturedAt ?? null) : new Date().toISOString(),
  );
  const [place, setPlace] = useState<string | null>(editingTxn?.place ?? null);
  const turnWorkOn = (): void => {
    const on = !reimbursable;
    setReimbursable(on);
    // Personal only (a shared space must never get a place), and a lookup that finishes after
    // the switch went off again is dropped.
    if (on && !place && !space) {
      void currentPlaceIfGranted().then((here) => {
        if (here?.name) setPlace((cur) => cur ?? here.name);
      });
    }
  };

  // The receipt photo. `savedReceipt` is what the stored entry holds; the form's
  // own value only reaches the ledger on Save.
  const ownerId = useViewerId();
  const savedReceipt = editingTxn?.receiptKey ?? null;
  const [receiptKey, setReceiptKey] = useState<string | null>(savedReceipt);

  // A repayment carries the loan it settles through from the loans screen; kept
  // as-is on an edit so the link survives.
  const loanId = editingTxn?.loanId ?? paramLoanId;
  // A repayment answers to its loan, and an existing transaction cannot grow a
  // schedule: the two are different record kinds under different ids, so making
  // one into the other would either orphan the entry or mint a second copy of
  // it. Write a rule from a fresh entry instead, or edit the rule itself.
  const canRepeat = !loanId && !editingTxn;
  // An existing rule has no way back to "Never" either, for the same reason.
  // Stopping one is what pausing and deleting are for, and both are on this
  // screen.
  const canStopRepeating = !editingRule;

  const [saveError, setSaveError] = useState<string | null>(null);
  const canSave = amount > 0n && !upsert.isPending && !spaceWrites.upsert.isPending;

  const onSave = (): void => {
    if (!canSave) return;
    const input = entryRecord(
      {
        kind,
        amount,
        currency,
        category: loanId ? null : category,
        note: note.trim() || null,
        date,
        loanId,
        recurringId: editingTxn?.recurringId ?? null,
        paymentMethod: loanId ? null : paymentMethod,
        reimbursable: kind === 'expense' && !loanId && reimbursable,
        receiptKey: repeat || loanId ? null : receiptKey,
        // Auto-found places belong to work claims only; an entry that is not one keeps what it had.
        place: reimbursable ? place : (editingTxn?.place ?? null),
        capturedAt,
      },
      // Belt and braces: neither a repayment nor an existing transaction can
      // reach a repeat state at all, and a save is the wrong place to find
      // out that a form let somebody set something it had nowhere to put.
      canRepeat || editingRule !== undefined ? repeat : null,
      { txn: editingTxn, rule: editingRule },
    );
    const onSuccess = (): void => {
      if (!editingTxn && !editingRule) trackFeature('expense_personal');
      // The photo the entry no longer points at goes with the save.
      for (const stale of staleReceiptKeys(ownerId, savedReceipt, receiptKey)) {
        void removePersonalReceipt(ownerId, stale);
      }
      // A new repeating item lands on the list that shows it, even when
      // the form was opened from somewhere else.
      if (repeat) recurringTabMemory.tab = kind;
      if (repeat && !editingRule && !startRepeating) router.replace(planningHref('recurring'));
      else router.back();
    };
    if (space) {
      setSaveError(null);
      spaceWrites.upsert
        .mutateAsync(input)
        .then(onSuccess, (caught: unknown) =>
          setSaveError(friendlyError(caught, t.couldNotSave, 'entry.save')),
        );
    } else {
      setSaveError(null);
      upsert.mutate(input, {
        onSuccess,
        onError: (caught) => setSaveError(friendlyError(caught, t.couldNotSave, 'entry.save')),
      });
    }
  };

  const onDelete = async (): Promise<void> => {
    if (!editing) return;
    const ok = await confirm({
      title: t.common.delete,
      body: t.personal.deleteConfirm,
      confirmLabel: t.common.delete,
      tone: 'danger',
    });
    if (ok) {
      void (space ? spaceWrites.remove : remove)
        .mutateAsync(editing.id)
        .then(() => {
          // Deleting the entry deletes its receipt (and any unsaved replacement).
          void removePersonalReceipt(ownerId, savedReceipt);
          if (receiptKey !== savedReceipt) void removePersonalReceipt(ownerId, receiptKey);
        })
        // The screen is already gone, so a failed delete is said as a toast.
        .catch((caught: unknown) =>
          toast.show(friendlyError(caught, t.couldNotSave, 'entry.delete'), 'negative'),
        );
      // The delete is optimistic: leave now, not when the server answers, or the screen
      // re-renders as "That entry is no longer here" while offline or on a slow network.
      router.back();
    }
  };

  const recurringTitle = bigBill ? t.comingUp.addBigBill : t.personal.addRecurring;
  const title = addRecurring
    ? recurringTitle
    : recordPayment
      ? t.personal.recordPayment
      : editingRule
        ? t.personal.editRecurring
        : editingTxn
          ? kind === 'income'
            ? t.personal.editIncome
            : t.personal.editExpense
          : kind === 'income'
            ? t.personal.addIncome
            : t.personal.addExpense;

  return (
    <Screen edges={[]}>
      {/* Save is pinned under the scroll, and the keyboard lifts both so it stays reachable
          while typing. Padding on Android too: the app is edge-to-edge, so the window no
          longer resizes for the keyboard (adjustResize is ignored) and nothing else lifts it. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: theme.spacing.lg }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <EntryHeader
            title={title}
            subtitle={
              spaceName ??
              (editingTxn || recordPayment
                ? null
                : kind === 'income'
                  ? t.personal.entryScreen.incomeSub
                  : t.personal.entryScreen.expenseSub)
            }
            onDelete={editing ? onDelete : undefined}
          />

          <View
            style={{
              paddingHorizontal: theme.spacing.lg,
              marginTop: theme.spacing.md,
              gap: theme.spacing.md,
            }}
          >
            {/* Which way the money went — the one question that has to be answered
              before any other field means anything, so it stays a control at the
              top. A repayment's direction is fixed by the loan, so only a plain
              entry chooses. */}
            {loanId ? null : (
              <KindPills
                value={kind}
                onChange={(next) => {
                  setKind(next);
                  // Spend categories and income sources are different lists.
                  setCategory((current) => categoryAfterKindChange(current, kind, next));
                }}
                expenseLabel={t.personal.expense}
                incomeLabel={t.personal.incomeKind}
              />
            )}

            <AmountCard
              currency={currency}
              amount={amount}
              onChange={setAmount}
              onPickCurrency={editing || loanId ? undefined : () => setPickingCurrency(true)}
              calculatorLabel={t.personal.entryScreen.calculator}
            />

            {/* What it was for, as a row of the usual answers — the five most
              reached-for and More — with "View all" opening the whole list.
              Income asks where the money came from and an expense what it was
              spent on: two different questions, two different lists. */}
            {loanId ? null : (
              <QuickPicks
                kind={kind}
                value={category}
                onPick={setCategory}
                onMore={() => setPicking('what')}
                t={t}
              />
            )}

            <NoteCard value={note} onChange={setNote} t={t} />

            {/* Move a saved expense into a Share-it household. Its bill photo is
              copied to the group expense before the private entry goes. */}
            {editingTxn && !space ? <MoveReceiptNotice personalId={editingTxn.id} /> : null}
            {editingTxn && !space && kind === 'expense' && !loanId ? (
              <Card padded={false} style={{ paddingHorizontal: theme.spacing.lg }}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setSplitting(true)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.spacing.md,
                    minHeight: 56,
                  }}
                >
                  <Ionicons name="people-outline" size={iconSize.lg} color={theme.color.brand} />
                  <Text style={{ flex: 1, fontSize: 16, fontWeight: '700' }}>
                    {t.personal.splitRow}
                  </Text>
                  <Ionicons
                    name={directionalIcon('chevron-forward')}
                    size={iconSize.md}
                    color={theme.color.textMuted}
                  />
                </Pressable>
              </Card>
            ) : null}

            {/* The entry's facts, as one card of divided rows. */}
            <FormCard style={{ paddingVertical: 0, paddingHorizontal: theme.spacing.lg }}>
              <DetailRows>
                <DetailRow
                  icon="calendar-outline"
                  label={repeat ? t.personal.startsOn : t.personal.date}
                  value={showDate(date, locale)}
                  onPress={() => setShowDatePicker(true)}
                />

                {canRepeat || editingRule ? (
                  <DetailRow
                    icon={repeat ? 'repeat' : 'repeat-outline'}
                    // Brand only once it actually repeats: the mark is then saying
                    // something the word beside it also says.
                    iconColor={repeat ? theme.color.brand : undefined}
                    label={t.personal.repeats}
                    value={
                      repeat
                        ? frequencyLabel(t, repeat.frequency, repeat.interval)
                        : t.personal.repeatsNever
                    }
                    onPress={() => setPicking('repeat')}
                  />
                ) : null}

                {repeat && !editingRule ? (
                  <Text variant="micro" tone="muted" style={{ paddingBottom: theme.spacing.sm }}>
                    {t.personal.startsOnHint}
                  </Text>
                ) : null}

                {/* How it was paid belongs to a single entry; a repeating rule and
                  a loan repayment carry none. */}
                {repeat || loanId ? null : (
                  <DetailRow
                    icon="wallet-outline"
                    label={t.personal.entryScreen.paymentMethod}
                    value={
                      paymentMethod ? methodLabel(t, paymentMethod) : t.personal.entryScreen.notSet
                    }
                    onPress={() => setPicking('method')}
                  />
                )}

                {/* A work spend to claim back: only a one-off expense can be one. */}
                {repeat || loanId || kind !== 'expense' ? null : (
                  <DetailRow
                    icon="briefcase-outline"
                    label={t.followUps.reimbursableRow}
                    value={reimbursable ? t.followUps.yes : t.followUps.no}
                    onPress={turnWorkOn}
                  />
                )}

                {/* A photo of the bill, for a single entry. Private to the owner. */}
                {repeat || loanId || editingRule || space ? null : (
                  <PersonalReceiptRow
                    value={receiptKey}
                    savedKey={savedReceipt}
                    onChange={setReceiptKey}
                  />
                )}
              </DetailRows>
            </FormCard>

            <DatePickerBlock
              open={showDatePicker}
              value={date}
              onChange={setDate}
              onClose={() => setShowDatePicker(false)}
            />

            {/* Everything that only means something once the entry repeats, kept
            below the facts rather than inside the pattern sheet: the sheet
            answers "how often", and these are what the answer then implies. The
            block simply is not there while the entry happens once, which is the
            common case and the reason the form is short again. */}
            {repeat &&
            (repeat.frequency === Frequency.TwiceAMonth ||
              repeat.frequency === Frequency.EveryNMonths) ? (
              <Card style={{ gap: theme.spacing.md }}>
                {repeat.frequency === Frequency.TwiceAMonth ? (
                  <DayStepper
                    label={t.personal.secondDay}
                    value={repeat.secondDay}
                    min={1}
                    max={31}
                    onChange={(secondDay) => setRepeat({ ...repeat, secondDay })}
                  />
                ) : null}

                {repeat.frequency === Frequency.EveryNMonths ? (
                  <DayStepper
                    label={t.personal.everyNMonths}
                    value={repeat.interval}
                    min={2}
                    max={24}
                    onChange={(interval) => setRepeat({ ...repeat, interval })}
                  />
                ) : null}
              </Card>
            ) : null}

            {repeat ? (
              <FormCard style={{ gap: theme.spacing.md, padding: theme.spacing.md }}>
                {/* Both switches read the same: title, ⓘ for the why, toggle. */}
                <InfoDisclosure
                  title={t.personal.autoPost}
                  info={t.personal.autoPostHint}
                  right={
                    <Toggle
                      value={repeat.autoPost}
                      onValueChange={(autoPost) => setRepeat({ ...repeat, autoPost })}
                      accessibilityLabel={t.personal.autoPost}
                    />
                  }
                />
                {/* Pausing belongs to a rule that already exists — a new one is
                being written precisely because it is meant to run. */}
                {editingRule ? (
                  <InfoDisclosure
                    title={t.personal.active}
                    info={t.personal.activeHint}
                    right={
                      <Toggle
                        value={repeat.active}
                        onValueChange={(active) => setRepeat({ ...repeat, active })}
                        accessibilityLabel={t.personal.active}
                      />
                    }
                  />
                ) : null}
              </FormCard>
            ) : null}
          </View>
        </ScrollView>
        <View
          style={{
            paddingHorizontal: theme.spacing.lg,
            paddingTop: theme.spacing.sm,
            paddingBottom: clearance,
          }}
        >
          <Button
            fullWidth
            label={
              addRecurring
                ? t.personal.save
                : recordPayment
                  ? t.personal.savePayment
                  : editing
                    ? t.personal.save
                    : kind === 'income'
                      ? t.personal.entryScreen.saveIncome
                      : t.personal.entryScreen.saveExpense
            }
            disabled={!canSave}
            onPress={onSave}
          />
          {saveError ? (
            <Text variant="caption" tone="negative" align="center">
              {saveError}
            </Text>
          ) : null}
        </View>
      </KeyboardAvoidingView>

      {pickingCurrency ? (
        <CurrencySheet
          value={currency}
          onPick={(code) => {
            setAmount(amountInCurrency(amount, currency as CurrencyCode, code as CurrencyCode));
            setCurrency(code);
            setPickingCurrency(false);
          }}
          onClose={() => setPickingCurrency(false)}
        />
      ) : null}
      {picking === 'what' ? (
        kind === 'income' ? (
          <SourceSheet
            value={category}
            onChange={(picked) => {
              setCategory(picked);
              setPicking(null);
            }}
            onClose={() => setPicking(null)}
          />
        ) : (
          <CategorySheet
            value={category}
            onChange={(picked) => {
              setCategory(picked);
              setPicking(null);
            }}
            onClose={() => setPicking(null)}
          />
        )
      ) : null}

      {picking === 'method' ? (
        <PaymentMethodSheet
          value={paymentMethod}
          onChange={(next) => {
            setPaymentMethod(next);
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      ) : null}

      {picking === 'repeat' ? (
        <RepeatSheet
          value={repeat}
          fallback={NEW_REPEAT}
          canStop={canStopRepeating}
          onChange={(next) => {
            setRepeat(next);
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      ) : null}

      {editingTxn && !space ? (
        <PersonalMoveSheet
          visible={splitting}
          entry={{
            id: editingTxn.id,
            amount: editingTxn.amount,
            currency,
            date: editingTxn.date,
            note: editingTxn.note ?? null,
            category: editingTxn.category ?? null,
            receiptKey: savedReceipt,
          }}
          onClose={() => setSplitting(false)}
          onMoved={(groupId, expenseId) =>
            router.replace(`/group/${groupId}/expense/${expenseId}` as never)
          }
        />
      ) : null}
    </Screen>
  );
}

// ───────────────────────────────────────────────────────────── the form's parts ──

/** The spec's violet and text colours, and the soft fill the amount sits in. */
const ACCENT = SPEC_ACCENT;
const accentOf = (theme: Theme): string => (theme.scheme === 'dark' ? theme.color.brand : ACCENT);
const inkOf = (theme: Theme): string => (theme.scheme === 'dark' ? theme.color.text : SPEC_INK);
const mutedOf = (theme: Theme): string =>
  theme.scheme === 'dark' ? theme.color.textMuted : SPEC_MUTED;

type Theme = ReturnType<typeof useTheme>;

/**
 * The header: the scene across the top (a calm desk by the water), the back
 * chevron, the title big and bold, and the line under it — then the page runs
 * on underneath. The picture is decoration, hidden from screen readers.
 */
function EntryHeader({
  title,
  subtitle,
  onDelete,
}: {
  title: string;
  subtitle: string | null;
  onDelete?: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const insets = useSafeAreaInsets();
  return (
    <View>
      <Row
        style={{
          paddingTop: insets.top + theme.spacing.md,
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: theme.spacing.sm,
          alignItems: 'center',
          gap: theme.spacing.md,
        }}
      >
        <TranslucentBackButton label={t.common.back} onPress={() => router.back()} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            style={{ fontSize: 19, lineHeight: 24, fontWeight: '800', color: inkOf(theme) }}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text numberOfLines={1} style={{ fontSize: 13, lineHeight: 17, color: mutedOf(theme) }}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {onDelete ? (
          <IconButton label={t.common.delete} onPress={onDelete}>
            <Ionicons name="trash-outline" size={iconSize.md} color={theme.color.negative} />
          </IconButton>
        ) : null}
      </Row>
    </View>
  );
}

/** The amount in an outlined card, with a calculator that opens the keypad below. */
function AmountCard({
  currency,
  amount,
  onChange,
  onPickCurrency,
  calculatorLabel,
}: {
  currency: string;
  amount: bigint;
  onChange: (next: bigint) => void;
  /** Present when the currency can still be changed: the symbol opens the picker. */
  onPickCurrency?: () => void;
  calculatorLabel: string;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const [calculating, setCalculating] = useState(false);
  // The keypad keeps its own pending entry. An amount typed straight into the
  // field starts it afresh, or the next key would append to the old entry and
  // overwrite what was just typed.
  const [keypadRun, setKeypadRun] = useState(0);
  return (
    <View
      style={{
        gap: theme.spacing.sm,
        paddingVertical: theme.spacing.sm,
        paddingHorizontal: theme.spacing.md,
        borderRadius: 16,
        borderWidth: 1.5,
        borderColor: `${accentOf(theme)}59`,
        backgroundColor: theme.color.surface,
      }}
    >
      <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
        <Pressable
          accessibilityRole={onPickCurrency ? 'button' : undefined}
          accessibilityLabel={currency}
          disabled={!onPickCurrency}
          onPress={onPickCurrency}
          hitSlop={4}
          style={{
            width: 40,
            height: 40,
            borderRadius: 10,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.color.brandSoft,
          }}
        >
          <Text style={{ fontSize: 17, fontWeight: '700', color: accentOf(theme) }}>
            {currencySymbol(currency as CurrencyCode)}
          </Text>
        </Pressable>
        <View style={{ width: 1.5, height: 28, backgroundColor: accentOf(theme), opacity: 0.6 }} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <AmountField
            currency={currency as CurrencyCode}
            value={amount}
            onChange={(next) => {
              onChange(next);
              setKeypadRun((run) => run + 1);
            }}
            showSymbol={false}
            align="start"
            size="hero"
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={calculatorLabel}
          accessibilityState={{ expanded: calculating }}
          onPress={() => setCalculating((open) => !open)}
          hitSlop={4}
          style={({ pressed }) => ({
            width: 40,
            height: 40,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: theme.color.border,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.color.surface,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Ionicons
            name="calculator-outline"
            size={iconSize.md}
            color={calculating ? accentOf(theme) : inkOf(theme)}
          />
        </Pressable>
      </Row>
      {calculating ? (
        <AmountKeypad
          key={keypadRun}
          currency={currency as CurrencyCode}
          value={amount}
          onChange={onChange}
          keyLabels={{
            '⌫': t.common.keypadDelete,
            '+': t.common.keypadPlus,
            '-': t.common.keypadMinus,
            '×': t.common.keypadMultiply,
            '÷': t.common.keypadDivide,
            '.': t.common.keypadPoint,
          }}
        />
      ) : null}
    </View>
  );
}

/** The five everyday answers and More, as tinted square tiles over their names. The
 *  chosen one is framed; one picked from the full list takes the first place. */
function QuickPicks({
  kind,
  value,
  onPick,
  onMore,
  t,
}: {
  kind: TxnKind;
  value: string | null;
  onPick: (next: string) => void;
  onMore: () => void;
  t: ReturnType<typeof useStrings>['t'];
}) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const sourceLabel = useSourceLabel();
  const income = kind === 'income';
  // Five picks and More need about 320pt before the form's padding; a narrower
  // phone shows four, so no tile overflows its space.
  const shown = width < NARROW_PICKS ? 4 : 5;
  const all = quickPickIds(kind);
  const base = all.slice(0, shown);
  const ids = value && !base.includes(value) ? [value, ...base.slice(0, shown - 1)] : base;
  const labelOf = (id: string): string =>
    (income
      ? sourceLabel(id)
      : (t.categories[id as keyof typeof t.categories] as string | undefined)) ??
    t.categories.other;
  return (
    <View style={{ gap: theme.spacing.md }}>
      <Row style={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ fontSize: 17, fontWeight: '600', color: inkOf(theme) }}>
          {income ? t.personal.entryScreen.source : t.personal.entryScreen.category}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.personal.entryScreen.viewAll}
          onPress={onMore}
          hitSlop={8}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 2,
            opacity: pressed ? 0.5 : 1,
          })}
        >
          <Text style={{ fontSize: 13, color: accentOf(theme) }}>
            {t.personal.entryScreen.viewAll}
          </Text>
          <Ionicons
            name={directionalIcon('chevron-forward')}
            size={iconSize.sm}
            color={accentOf(theme)}
          />
        </Pressable>
      </Row>
      {/* Top-aligned: a two-line label must not lift its tile above the others. */}
      <Row style={{ gap: 4, alignItems: 'flex-start' }}>
        {ids.map((id) => (
          <PickTile
            key={id}
            label={labelOf(id)}
            selected={id === value}
            onPress={() => onPick(id)}
            disc={
              income ? (
                <SourceDisc id={id} />
              ) : (
                <CategoryBadge category={id} meta={null} size={PICK_DISC} shape="square" />
              )
            }
          />
        ))}
        <PickTile
          label={t.personal.entryScreen.more}
          selected={false}
          onPress={onMore}
          disc={
            <View
              style={{
                width: PICK_DISC,
                height: PICK_DISC,
                borderRadius: PICK_RADIUS,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.color.surfaceMuted,
              }}
            >
              <Ionicons name="ellipsis-horizontal" size={20} color={inkOf(theme)} />
            </View>
          }
        />
      </Row>
    </View>
  );
}

/** One quick pick: its square tile over its name, framed in the accent when chosen. */
function PickTile({
  label,
  selected,
  onPress,
  disc,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  disc: ReactNode;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minWidth: 0,
        alignItems: 'center',
        gap: 4,
        paddingVertical: 2,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View
        style={{
          width: PICK_DISC,
          height: PICK_DISC,
          borderRadius: PICK_RADIUS,
          overflow: 'hidden',
        }}
      >
        {disc}
        {/* Ring drawn over the disc: a border would shrink the box and push the icon off-centre. */}
        {selected ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              borderRadius: PICK_RADIUS,
              borderWidth: 1.5,
              borderColor: accentOf(theme),
            }}
          />
        ) : null}
      </View>
      <Text
        numberOfLines={2}
        // A long single word shrinks to fit rather than breaking mid-word ("Shoppin/g").
        adjustsFontSizeToFit
        minimumFontScale={0.75}
        align="center"
        style={{
          fontSize: 12,
          fontWeight: selected ? '600' : '500',
          color: selected ? accentOf(theme) : inkOf(theme),
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** An income source's square tile: its glyph on its own pastel. */
function SourceDisc({ id }: { id: string }) {
  const theme = useTheme();
  const source = incomeSource(id);
  const tint = theme.tint[source?.tint ?? 'lilac'];
  return (
    <View
      style={{
        width: PICK_DISC,
        height: PICK_DISC,
        borderRadius: PICK_RADIUS,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: tint.bg,
      }}
    >
      <Ionicons
        name={(source?.icon ?? 'cash-outline') as keyof typeof Ionicons.glyphMap}
        size={20}
        color={tint.ink}
      />
    </View>
  );
}

/** What it was for: a glyph, the question, and the note typed under it. */
function NoteCard({
  value,
  onChange,
  t,
}: {
  value: string;
  onChange: (next: string) => void;
  t: ReturnType<typeof useStrings>['t'];
}) {
  const theme = useTheme();
  return (
    <FormCard
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.md,
        paddingVertical: theme.spacing.sm,
        paddingHorizontal: theme.spacing.md,
      }}
    >
      <Ionicons name="document-text-outline" size={22} color={inkOf(theme)} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ fontSize: 15, fontWeight: '700', color: inkOf(theme) }}>
          {t.personal.entryScreen.whatFor}
        </Text>
        {/* The shared note field, so the note can be spoken as well as typed —
            the mic sits at the end of the line. */}
        <PersonalNoteField
          value={value}
          onChange={onChange}
          placeholder={t.personal.entryScreen.notePlaceholder}
          accessibilityLabel={t.personal.note}
          plain
          minHeight={24}
        />
      </View>
    </FormCard>
  );
}

/** A white card with the redesign's soft corners and lift. */
function FormCard({ children, style }: { children: ReactNode; style?: object }) {
  const theme = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: theme.color.surface,
          borderRadius: theme.radius.lg,
          padding: theme.spacing.lg,
          borderWidth: 1,
          borderColor: theme.color.border,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** How it was paid, as a sheet of the usual answers. */
function PaymentMethodSheet({
  value,
  onChange,
  onClose,
}: {
  value: string | null;
  onChange: (next: string | null) => void;
  onClose: () => void;
}): React.JSX.Element {
  const theme = useTheme();
  const { t } = useStrings();
  return (
    <SheetOverlay title={t.personal.entryScreen.paymentMethod} onClose={onClose}>
      <View style={{ gap: theme.spacing.xs }}>
        {/* Unset, so a method picked by mistake can be taken back. */}
        <ChoiceRow
          label={t.personal.entryScreen.notSet}
          selected={value === null}
          leading={
            <Ionicons
              name="remove-circle-outline"
              size={iconSize.md}
              color={value === null ? theme.color.brand : theme.color.textMuted}
            />
          }
          onPress={() => onChange(null)}
        />
        {PAYMENT_METHODS.map((method) => (
          <ChoiceRow
            key={method.id}
            label={methodLabel(t, method.id)}
            selected={normalizePaymentMethod(value) === method.id}
            leading={
              <Ionicons
                name={method.icon}
                size={iconSize.md}
                color={
                  normalizePaymentMethod(value) === method.id
                    ? theme.color.brand
                    : theme.color.textMuted
                }
              />
            }
            onPress={() => onChange(method.id)}
          />
        ))}
      </View>
    </SheetOverlay>
  );
}

type MethodId = 'cash' | 'instant_transfer' | 'card' | 'bank' | 'wallet' | 'other';

const PAYMENT_METHODS: readonly { id: MethodId; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'cash', icon: 'cash-outline' },
  { id: 'instant_transfer', icon: 'phone-portrait-outline' },
  { id: 'card', icon: 'card-outline' },
  { id: 'bank', icon: 'business-outline' },
  { id: 'wallet', icon: 'wallet-outline' },
  { id: 'other', icon: 'ellipsis-horizontal' },
];

/** A stored method in words; one this version does not know reads "Other". */
function methodLabel(t: ReturnType<typeof useStrings>['t'], id: string): string {
  return paymentMethodLabel(t.personal.entryScreen.methods, id, deviceCountry());
}

/** A quick pick's square tile. */
const PICK_DISC = 48;
const PICK_RADIUS = 14;
/** Below this window width the quick row offers four picks rather than five. */
const NARROW_PICKS = 375;

/**
 * Behind the section shield: one unlock covers the Me tab and every room
 * under `personal/`, so arriving here from the ledger never asks again.
 */
export default function PersonalEntryScreen() {
  return (
    <PersonalGuard>
      <PersonalEntryScreenBody />
    </PersonalGuard>
  );
}
