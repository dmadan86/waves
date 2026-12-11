/**
 * Sheets for Kids: one term, the "same amount every…" shortcut, paying a term, a save-up plan and
 * logging money set aside. Every sheet locks all its inputs while its save is in flight, and stays
 * open with the error when the save fails.
 */

import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { randomUUID } from 'expo-crypto';

import {
  generateTerms,
  SAVE_CADENCES,
  type ChildItem,
  type ChildTerm,
  type CurrencyCode,
  type SaveCadence,
  type SavePlan,
  type TermEvery,
} from '@waves/core';
import {
  AmountField,
  Button,
  Callout,
  ChipRow,
  Row,
  Sheet,
  Text,
  Toggle,
  useTheme,
} from '@waves/ui';

import { DateAnswer, TextAnswer } from '@/components/wealth/parts';
import { localIsoDate } from '@/data/personal';
import { fill, useStrings } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { startBefore, unpaidTotal } from '@/lib/kidsPlan';
import { capError, capText } from '@/lib/kidsText';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

/** One save at a time; the error stays on the sheet. */
function useBusy(context: string) {
  const { t } = useStrings();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (work: () => Promise<void>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (caught) {
      setError(capError(t.kids, caught) ?? friendlyError(caught, t.couldNotSave, context));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

function Shell({
  title,
  onClose,
  error,
  children,
}: {
  title: string;
  onClose: () => void;
  error: string | null;
  children: ReactNode;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  return (
    <Sheet visible onClose={onClose} title={title} closeLabel={t.common.close}>
      <View style={{ gap: theme.spacing.md }}>
        {children}
        {error ? <Callout tone="negative">{error}</Callout> : null}
      </View>
    </Sheet>
  );
}

const today = () => localIsoDate(new Date());

export function TermSheet({
  initial,
  currency,
  onSave,
  onDelete,
  onClose,
}: {
  initial: ChildTerm | null;
  currency: CurrencyCode;
  onSave: (t: ChildTerm) => Promise<void>;
  onDelete?: () => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useStrings();
  const k = t.kids;
  const { busy, error, run } = useBusy('kids.term');
  const [name, setName] = useState(initial?.name ?? '');
  const [due, setDue] = useState<string | null>(initial?.dueDate ?? null);
  const [amount, setAmount] = useState(initial?.amount ?? 0n);
  return (
    <Shell
      title={initial ? (initial.name ?? k.termsTitle) : k.addTerm}
      onClose={onClose}
      error={error}
    >
      <TextAnswer
        value={name}
        onChange={setName}
        placeholder={k.termNamePlaceholder}
        label={k.termName}
        disabled={busy}
      />
      <DateAnswer
        label={k.dueDate}
        value={due}
        onChange={setDue}
        clearLabel={k.notSet}
        disabled={busy}
      />
      <Text variant="caption" tone="muted">
        {k.amount}
      </Text>
      <View pointerEvents={busy ? 'none' : 'auto'}>
        <AmountField
          currency={currency}
          value={amount}
          onChange={setAmount}
          size="compact"
          label={k.amount}
        />
      </View>
      <Button
        fullWidth
        label={t.common.save}
        disabled={!due || busy}
        onPress={() =>
          void run(async () => {
            if (!due) return;
            await onSave({
              id: initial?.id ?? randomUUID(),
              name: name.trim() || null,
              dueDate: due,
              amount: amount > 0n ? amount : null,
              paidOn: initial?.paidOn ?? null,
              txnId: initial?.txnId ?? null,
            });
          })
        }
      />
      {onDelete ? (
        <Button
          fullWidth
          variant="secondary"
          label={k.deleteTerm}
          disabled={busy}
          onPress={() => void run(onDelete)}
        />
      ) : null}
    </Shell>
  );
}

const EVERY: readonly TermEvery[] = ['month', 'quarter', 'year'];
const COUNT_CHOICES = [2, 3, 4, 10, 12] as const;

/**
 * `room` is how many more terms the item can hold (MAX_TERMS less what it has): the counts on
 * offer never go past it, so a generate can never push terms out of the item.
 */
export function GenerateSheet({
  currency,
  room,
  onSave,
  onClose,
}: {
  currency: CurrencyCode;
  room: number;
  onSave: (terms: ChildTerm[]) => Promise<void>;
  onClose: () => void;
}) {
  const { t, locale } = useStrings();
  const k = t.kids;
  const { busy, error, run } = useBusy('kids.generate');
  const fit = (n: number): number => Math.max(0, Math.min(n, room));
  const counts = [
    ...new Set([
      ...COUNT_CHOICES.filter((n) => n <= room),
      ...(room > 0 && room < 12 ? [room] : []),
    ]),
  ].sort((a, b) => a - b);
  const [every, setEvery] = useState<TermEvery>('month');
  const [count, setCount] = useState(() => fit(12));
  const [first, setFirst] = useState<string | null>(today());
  const [amount, setAmount] = useState(0n);
  return (
    <Shell title={k.generateTitle} onClose={onClose} error={error}>
      <ChipRow
        wrap
        variant="brand"
        options={EVERY.map((e) => ({ value: e, label: k.every[e] }))}
        value={every}
        onChange={(e) => {
          if (busy) return;
          setEvery(e);
          setCount(fit(e === 'month' ? 12 : e === 'quarter' ? 4 : 2));
        }}
      />
      <Text variant="caption" tone="muted">
        {k.howMany}
      </Text>
      <ChipRow
        wrap
        variant="brand"
        options={counts.map((n) => ({
          value: String(n),
          label: new Intl.NumberFormat(locale).format(n),
        }))}
        value={String(count)}
        onChange={(n) => !busy && setCount(Number(n))}
      />
      {room < 12 ? (
        <Callout tone={room > 0 ? 'info' : 'warning'}>
          {room > 0 ? fill(k.termsRoom, { n: room }) : capText(k, 'terms')}
        </Callout>
      ) : null}
      <DateAnswer label={k.firstDue} value={first} onChange={setFirst} disabled={busy} />
      <Text variant="caption" tone="muted">
        {k.amount}
      </Text>
      <View pointerEvents={busy ? 'none' : 'auto'}>
        <AmountField
          currency={currency}
          value={amount}
          onChange={setAmount}
          size="compact"
          label={k.amount}
        />
      </View>
      <Button
        fullWidth
        label={k.generate}
        disabled={!first || busy || count < 1 || count > room}
        onPress={() =>
          void run(async () => {
            if (!first || count < 1 || count > room) return;
            await onSave(
              generateTerms({
                first,
                every,
                count,
                amount: amount > 0n ? amount : null,
                name: (n) => fill(k.termAuto[every], { n }),
                newId: randomUUID,
              }),
            );
          })
        }
      />
    </Shell>
  );
}

export function PaySheet({
  title,
  currency,
  initialAmount,
  onSave,
  onClose,
}: {
  title: string;
  currency: CurrencyCode;
  initialAmount: bigint | null;
  onSave: (amount: bigint, date: string) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useStrings();
  const k = t.kids;
  const { busy, error, run } = useBusy('kids.pay');
  const [amount, setAmount] = useState(initialAmount ?? 0n);
  const [date, setDate] = useState<string>(today());
  return (
    <Shell title={title} onClose={onClose} error={error}>
      <View pointerEvents={busy ? 'none' : 'auto'}>
        <AmountField currency={currency} value={amount} onChange={setAmount} label={k.amount} />
      </View>
      <DateAnswer
        label={k.paidDate}
        value={date}
        onChange={(d) => d && setDate(d)}
        disabled={busy}
      />
      <Button
        fullWidth
        label={k.markPaid}
        disabled={amount <= 0n || busy}
        onPress={() => void run(() => onSave(amount, date))}
      />
    </Shell>
  );
}

const START_MONTHS = [1, 3, 6, 12] as const;

export function PlanSheet({
  item,
  itemLabel,
  currency,
  onSave,
  onRemove,
  onClose,
}: {
  item: ChildItem;
  itemLabel: string;
  currency: CurrencyCode;
  onSave: (plan: SavePlan) => Promise<void>;
  onRemove?: () => Promise<void>;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const k = t.kids;
  const { busy, error, run } = useBusy('kids.plan');
  const now = today();
  const unpaid = item.terms.filter((x) => !x.paidOn);
  const initial = item.plan;
  const lastUnpaid = unpaid[unpaid.length - 1];
  const [termId, setTermId] = useState<string>(initial?.termId ?? '');
  const forTerm = (id: string) => item.terms.find((x) => x.id === id) ?? null;
  const [target, setTarget] = useState<bigint>(
    initial?.target ?? (unpaidTotal(item) > 0n ? unpaidTotal(item) : 0n),
  );
  const [due, setDue] = useState<string | null>(initial?.dueDate ?? lastUnpaid?.dueDate ?? null);
  const [start, setStart] = useState<string | null>(initial?.startFrom ?? now);
  const [cadence, setCadence] = useState<SaveCadence>(initial?.cadence ?? 'monthly');
  const [nudge, setNudge] = useState(initial?.nudge ?? true);
  const pickFor = (id: string): void => {
    if (busy) return;
    setTermId(id);
    const term = forTerm(id);
    if (term) {
      if (term.amount) setTarget(term.amount);
      setDue(term.dueDate);
    } else {
      setTarget(unpaidTotal(item));
      setDue(lastUnpaid?.dueDate ?? due);
    }
  };
  const termLabel = (x: ChildTerm): string =>
    x.name ??
    dateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
    }).format(new Date(`${x.dueDate}T12:00:00`));
  return (
    <Shell title={`${k.planTitle} · ${itemLabel}`} onClose={onClose} error={error}>
      {unpaid.length > 1 ? (
        <>
          <Text variant="caption" tone="muted">
            {k.planFor}
          </Text>
          <ChipRow
            wrap
            variant="brand"
            options={[
              { value: '', label: k.wholeItem },
              ...unpaid.map((x) => ({ value: x.id, label: termLabel(x) })),
            ]}
            value={termId}
            onChange={pickFor}
          />
        </>
      ) : null}
      <Text variant="caption" tone="muted">
        {k.target}
      </Text>
      <View pointerEvents={busy ? 'none' : 'auto'}>
        <AmountField
          currency={currency}
          value={target}
          onChange={setTarget}
          size="compact"
          label={k.target}
        />
      </View>
      <DateAnswer label={k.dueDate} value={due} onChange={setDue} min={now} disabled={busy} />
      <DateAnswer
        label={k.startFrom}
        value={start}
        onChange={setStart}
        max={due ?? undefined}
        disabled={busy}
      />
      {due ? (
        <ChipRow
          wrap
          variant="brand"
          options={START_MONTHS.map((n) => ({
            value: String(n),
            label: fill(k.startShortcut, { n }),
          }))}
          value={String(START_MONTHS.find((n) => start === startBefore(due, n, now)) ?? '')}
          onChange={(n) => !busy && setStart(startBefore(due, Number(n), now))}
        />
      ) : null}
      <ChipRow
        wrap
        variant="brand"
        options={SAVE_CADENCES.map((c) => ({ value: c, label: k.cadence[c] }))}
        value={cadence}
        onChange={(c) => !busy && setCadence(c)}
      />
      <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
        <Text variant="body" style={{ flex: 1 }}>
          {k.nudge}
        </Text>
        <Toggle
          value={nudge}
          onValueChange={setNudge}
          disabled={busy}
          accessibilityLabel={k.nudge}
        />
      </Row>
      <Button
        fullWidth
        label={t.common.save}
        disabled={!due || !start || target <= 0n || busy}
        onPress={() =>
          void run(async () => {
            if (!due || !start) return;
            await onSave({
              target,
              dueDate: due,
              startFrom: start <= due ? start : due,
              cadence,
              nudge,
              termId: termId || null,
              setAside: initial?.setAside ?? [],
            });
          })
        }
      />
      {onRemove ? (
        <Button
          fullWidth
          variant="secondary"
          label={k.removePlan}
          disabled={busy}
          onPress={() => void run(onRemove)}
        />
      ) : null}
    </Shell>
  );
}

export function SetAsideSheet({
  currency,
  suggested,
  onSave,
  onClose,
}: {
  currency: CurrencyCode;
  suggested: bigint;
  onSave: (amount: bigint, date: string) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useStrings();
  const k = t.kids;
  const { busy, error, run } = useBusy('kids.setAside');
  const [amount, setAmount] = useState(suggested);
  const [date, setDate] = useState<string>(today());
  return (
    <Shell title={k.setAsideTitle} onClose={onClose} error={error}>
      <View pointerEvents={busy ? 'none' : 'auto'}>
        <AmountField currency={currency} value={amount} onChange={setAmount} label={k.amount} />
      </View>
      <DateAnswer
        label={t.wealth.today}
        value={date}
        onChange={(d) => d && setDate(d)}
        disabled={busy}
      />
      <Button
        fullWidth
        label={t.common.save}
        disabled={amount <= 0n || busy}
        onPress={() => void run(() => onSave(amount, date))}
      />
    </Shell>
  );
}
