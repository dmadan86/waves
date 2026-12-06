'use client';

/**
 * Make or edit a repeating group expense. The split maths is @waves/core's
 * (`buildGroupRecurringCreate`, `recurringFullPatch`), the same the phone runs;
 * the write is the same sync mutation, so the server checks it identically.
 * Equal and exact splits are editable; a rule on another split keeps it and only
 * its schedule and wording change.
 */

import { useState } from 'react';

import {
  CATEGORIES,
  Frequency,
  FREQUENCIES,
  MutationKind,
  buildGroupRecurringCreate,
  formatMinorInput,
  frequencyOf,
  groupRecurringFromRow,
  recurringEditProblem,
  recurringFullPatch,
  sanitiseMinorInput,
  type CurrencyCode,
  type GroupRecurringRule,
} from '@waves/core';
import { type GroupRecurringRow, type Member } from '@waves/api-client';

import { useStrings } from '@/i18n-context';
import { fill } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { localIsoDate } from '@/lib/localDate';
import { displayName, formToEdit, type RecurringForm } from '@/lib/recurringForm';
import { useSync } from '@/lib/sync';

function initial(
  rule: GroupRecurringRule | null,
  currency: string,
  members: Member[],
  myMemberId: string | null,
): RecurringForm {
  const code = currency as CurrencyCode;
  if (!rule) {
    return {
      description: '',
      amount: '',
      category: null,
      payer: myMemberId ?? members[0]?.id ?? null,
      payers: {},
      participants: members.map((member) => member.id),
      splitKind: 'equal',
      exact: {},
      frequency: Frequency.Monthly,
      interval: '2',
      secondDay: '15',
      start: localIsoDate(),
      end: '',
    };
  }
  const payerIds = Object.keys(rule.payers).filter((id) => (rule.payers[id] ?? 0n) > 0n);
  const exact: Record<string, string> = {};
  if (rule.splitParams.kind === 'exact') {
    for (const [id, value] of Object.entries(rule.splitParams.amounts)) {
      exact[id] = formatMinorInput(value, code);
    }
  }
  return {
    description: rule.description,
    amount: formatMinorInput(rule.amount, code),
    category: rule.category,
    payer: payerIds.length === 1 ? payerIds[0]! : null,
    payers: rule.payers,
    participants: [...rule.participants],
    splitKind: rule.splitParams.kind === 'exact' ? 'exact' : 'equal',
    exact,
    frequency: frequencyOf(rule),
    interval: String(rule.interval > 1 ? rule.interval : 2),
    secondDay: String(rule.secondDay ?? 15),
    start: rule.anchorDate,
    end: rule.endDate ?? '',
  };
}

export function RecurringEditor({
  groupId,
  currency,
  members,
  myMemberId,
  row,
  onDone,
  onCancel,
}: {
  groupId: string;
  currency: string;
  members: Member[];
  myMemberId: string | null;
  row: GroupRecurringRow | null;
  onDone: () => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useStrings();
  const r = t.groupsTools.recurring;
  const fr = t.groupRecurring;
  const { mutate } = useSync();
  // The decoded rule; null when creating.
  const rule = row ? groupRecurringFromRow(row) : null;
  const locked =
    rule !== null && rule.splitParams.kind !== 'equal' && rule.splitParams.kind !== 'exact';
  const [form, setForm] = useState(() => initial(rule, currency, members, myMemberId));
  // One id for the life of the form, so a retry after a lost reply never makes a second rule.
  const [newRuleId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<RecurringForm>) => setForm((current) => ({ ...current, ...patch }));
  const code = currency as CurrencyCode;

  const freqLabel = (frequency: Frequency): string =>
    ({
      [Frequency.Weekly]: fr.weekly,
      [Frequency.Fortnightly]: fr.fortnightly,
      [Frequency.TwiceAMonth]: fr.twiceAMonth,
      [Frequency.Monthly]: fr.monthly,
      [Frequency.Quarterly]: fr.quarterly,
      [Frequency.HalfYearly]: fr.halfYearly,
      [Frequency.Yearly]: fr.yearly,
      [Frequency.EveryNMonths]: r.everyN,
    })[frequency];

  const save = async () => {
    setError(null);
    const edit = formToEdit(form, currency);
    // A locked rule keeps its own template: only the schedule and wording move.
    const withNotes = {
      ...edit,
      template: { ...edit.template, notes: rule?.notes ?? edit.template.notes },
    };
    const effective =
      locked && rule
        ? {
            ...withNotes,
            template: {
              ...withNotes.template,
              amount: rule.amount,
              splitParams: rule.splitParams,
              participants: rule.participants,
              payers: rule.payers,
            },
          }
        : withNotes;
    const problem = recurringEditProblem(effective);
    if (problem) {
      setError(r.problems[problem]);
      return;
    }
    setBusy(true);
    try {
      if (rule) {
        const patch = recurringFullPatch(rule, effective);
        if (patch)
          await mutate(MutationKind.GroupRecurringUpdate, groupId, { ruleId: rule.id, patch });
      } else {
        await mutate(
          MutationKind.GroupRecurringCreate,
          groupId,
          buildGroupRecurringCreate(newRuleId, effective.template, effective.when) as never,
        );
      }
    } catch (caught) {
      setError(
        friendlyError(caught, 'web.recurring.save', {
          fallback: t.groupRecurring.couldNotSave,
          offline: t.errors.offline,
        }),
      );
      setBusy(false);
      return;
    }
    // The write is committed; a failed reread is only a stale list.
    await onDone().catch(() => undefined);
    setBusy(false);
  };

  const toggle = (id: string) =>
    set({
      participants: form.participants.includes(id)
        ? form.participants.filter((x) => x !== id)
        : [...form.participants, id],
    });

  return (
    <section className="panel" aria-labelledby="rec-form-title">
      <div className="panel-head">
        <h2 id="rec-form-title">{rule ? r.editTitle : r.newTitle}</h2>
      </div>
      <label className="field">
        <span className="field-label">{r.description}</span>
        <input
          value={form.description}
          onChange={(event) => set({ description: event.target.value })}
          autoComplete="off"
        />
      </label>
      {locked ? (
        <p className="faint">{r.otherSplit}</p>
      ) : (
        <>
          <label className="field">
            <span className="field-label">{r.amount}</span>
            <input
              inputMode="decimal"
              value={form.amount}
              onChange={(event) => set({ amount: sanitiseMinorInput(event.target.value, code) })}
            />
          </label>
          <label className="field">
            <span className="field-label">{r.paidBy}</span>
            <select
              value={form.payer ?? ''}
              onChange={(event) => set({ payer: event.target.value || null })}
            >
              {form.payer === null ? <option value="">{r.severalPayers}</option> : null}
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {displayName(member)}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="field">
            <legend className="field-label">{r.splitBetween}</legend>
            <div className="people">
              {members.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  className="chip"
                  aria-pressed={form.participants.includes(member.id)}
                  onClick={() => toggle(member.id)}
                >
                  {displayName(member)}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="people" role="group" aria-label={r.splitKind}>
            {(['equal', 'exact'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                className="chip"
                aria-pressed={form.splitKind === kind}
                onClick={() => set({ splitKind: kind })}
              >
                {kind === 'equal' ? r.equal : r.exact}
              </button>
            ))}
          </div>
          {form.splitKind === 'exact'
            ? members
                .filter((member) => form.participants.includes(member.id))
                .map((member) => (
                  <label key={member.id} className="field">
                    <span className="field-label">
                      {fill(r.exactFor, { name: displayName(member) })}
                    </span>
                    <input
                      inputMode="decimal"
                      value={form.exact[member.id] ?? ''}
                      onChange={(event) =>
                        set({
                          exact: {
                            ...form.exact,
                            [member.id]: sanitiseMinorInput(event.target.value, code),
                          },
                        })
                      }
                    />
                  </label>
                ))
            : null}
        </>
      )}
      <div className="field">
        <span className="field-label" id="rec-cat">
          {r.category}
        </span>
        <div className="people" role="group" aria-labelledby="rec-cat">
          {CATEGORIES.map((option) => (
            <button
              key={option.id}
              type="button"
              className="chip"
              aria-pressed={form.category === option.id}
              onClick={() => set({ category: form.category === option.id ? null : option.id })}
            >
              {t.categories[option.id]}
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        <span className="field-label">{r.repeats}</span>
        <select
          value={form.frequency}
          onChange={(event) => set({ frequency: event.target.value as Frequency })}
        >
          {FREQUENCIES.map((frequency) => (
            <option key={frequency} value={frequency}>
              {freqLabel(frequency)}
            </option>
          ))}
        </select>
      </label>
      {form.frequency === Frequency.EveryNMonths ? (
        <label className="field">
          <span className="field-label">{r.everyNLabel}</span>
          <input
            inputMode="numeric"
            value={form.interval}
            onChange={(event) => set({ interval: event.target.value.replace(/\D/g, '') })}
          />
        </label>
      ) : null}
      {form.frequency === Frequency.TwiceAMonth ? (
        <label className="field">
          <span className="field-label">{r.secondDay}</span>
          <input
            inputMode="numeric"
            value={form.secondDay}
            onChange={(event) => set({ secondDay: event.target.value.replace(/\D/g, '') })}
          />
        </label>
      ) : null}
      <label className="field">
        <span className="field-label">{r.starts}</span>
        <input
          type="date"
          value={form.start}
          onChange={(event) => set({ start: event.target.value })}
        />
      </label>
      <label className="field">
        <span className="field-label">{r.ends}</span>
        <input
          type="date"
          value={form.end}
          onChange={(event) => set({ end: event.target.value })}
        />
      </label>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <div style={{ display: 'flex', gap: 10 }}>
        <button type="button" className="btn" disabled={busy} onClick={() => void save()}>
          {busy ? r.saving : r.save}
        </button>
        <button type="button" className="btn soft" disabled={busy} onClick={onCancel}>
          {r.cancel}
        </button>
      </div>
    </section>
  );
}
