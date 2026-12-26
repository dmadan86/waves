'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';

import {
  CATEGORIES,
  Frequency,
  formatMinorInput,
  MutationKind,
  groupRecurringFromRow,
  recurringEditProblem,
  frequencyOf,
  type GroupRecurringRule,
  type GroupRecurringRowLike,
} from '@waves/core';
import type { Member, GroupRow } from '@waves/api-client';

import { AppFrame } from '@/components/AppFrame';
import { Section } from '@/components/Shell';
import { SkeletonRows } from '@/components/Skeleton';
import { useStrings } from '@/i18n-context';
import { friendlyError } from '@/lib/errors';
import { goAfterSave } from '@/lib/navigate';
import { parseAmountText } from '@/lib/amount';
import {
  recurringCreatePayload,
  recurringShapeLocked,
  recurringUpdatePatch,
  type RecurringFormState,
} from '@/lib/recurringForm';
import { localIsoDate } from '@/lib/localDate';
import { useSync } from '@/lib/sync';
import { supabase, waves } from '@/lib/waves';

type RuleRow = GroupRecurringRowLike & { readonly group_id: string };

export default function RecurringEditPage() {
  const params = useParams<{ groupId: string }>();
  const groupId = params?.groupId ?? '';
  return (
    <AppFrame current={Section.Groups}>
      {(props) => <Editor key={groupId} groupId={groupId} profileId={props.profileId} />}
    </AppFrame>
  );
}

function Editor({ groupId, profileId }: { groupId: string; profileId: string | null }) {
  const { t } = useStrings();
  const r = t.groupRecurring;
  const memberText = (member: {
    profile_id: string | null;
    profile?: { display_name?: string | null } | null;
    ghost_name: string | null;
  }) =>
    member.profile_id && member.profile_id === profileId
      ? t.add.you
      : member.profile?.display_name?.trim() || member.ghost_name || r.unknownMember;
  const router = useRouter();
  const search = useSearchParams();
  const ruleId = search.get('rule');
  const { mutate } = useSync();
  const [group, setGroup] = useState<GroupRow | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [rule, setRule] = useState<GroupRecurringRule | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [amountText, setAmountText] = useState('');
  const [frequency, setFrequency] = useState<Frequency>(Frequency.Monthly);
  const [interval, setInterval] = useState('2');
  const [secondDay, setSecondDay] = useState('15');
  const [startDate, setStartDate] = useState(localIsoDate());
  const [endDate, setEndDate] = useState('');
  const [payerId, setPayerId] = useState('');
  const [participantIds, setParticipantIds] = useState<string[]>([]);
  const [category, setCategory] = useState<string>('');
  const [exactSplit, setExactSplit] = useState(false);
  const [exactText, setExactText] = useState<Record<string, string>>({});

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [groupRow, people, result] = await Promise.all([
          waves.groupRow(groupId),
          waves.members(groupId),
          ruleId
            ? supabase
                .from('group_recurring_expenses')
                .select('*')
                .eq('group_id', groupId)
                .eq('id', ruleId)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
        ]);
        if (result.error) throw result.error;
        if (!live) return;
        setGroup(groupRow);
        const activeMembers = people.filter((person) => person.left_at === null);
        setMembers(activeMembers);
        const fullRule = result.data
          ? groupRecurringFromRow(result.data as unknown as RuleRow)
          : null;
        if (ruleId && !fullRule) throw new Error('Repeating rule not found');
        setRule(fullRule);
        if (fullRule) {
          setDescription(fullRule.description);
          setAmountText(
            formatMinorInput(
              fullRule.amount,
              fullRule.currency as Parameters<typeof formatMinorInput>[1],
            ),
          );
          setFrequency(frequencyOf(fullRule));
          setInterval(String(fullRule.interval > 1 ? fullRule.interval : 2));
          setSecondDay(String(fullRule.secondDay ?? 15));
          setStartDate(fullRule.anchorDate);
          setEndDate(fullRule.endDate ?? '');
          setPayerId(Object.keys(fullRule.payers)[0] ?? '');
          setParticipantIds([...fullRule.participants]);
          setCategory(fullRule.category ?? '');
          if (fullRule.splitParams.kind === 'exact') {
            setExactSplit(true);
            setExactText(
              Object.fromEntries(
                Object.entries(fullRule.splitParams.amounts).map(([id, minor]) => [
                  id,
                  formatMinorInput(
                    minor,
                    fullRule.currency as Parameters<typeof formatMinorInput>[1],
                  ),
                ]),
              ),
            );
          }
        } else {
          setPayerId(
            activeMembers.find((person) => person.profile_id === profileId)?.id ??
              activeMembers[0]?.id ??
              '',
          );
          setParticipantIds(activeMembers.map((person) => person.id));
        }
      } catch (caught) {
        if (live)
          setError(
            friendlyError(caught, 'web.recurring.load', {
              fallback: t.errors.couldNotLoad,
              offline: t.errors.offline,
            }),
          );
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [groupId, ruleId, profileId, t.errors.couldNotLoad, t.errors.offline]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) router.push(`/g/${groupId}/recurring`);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, groupId, router]);

  const currency = group?.default_currency ?? 'INR';
  const amount = useMemo(
    () => parseAmountText(amountText, currency as Parameters<typeof parseAmountText>[1]),
    [amountText, currency],
  );
  // Exact amounts for the ticked people; null while the split is equal.
  const exactAmounts = useMemo(
    () =>
      exactSplit
        ? Object.fromEntries(
            participantIds.map((id) => [
              id,
              parseAmountText(
                exactText[id] ?? '',
                currency as Parameters<typeof parseAmountText>[1],
              ) ?? 0n,
            ]),
          )
        : null,
    [exactSplit, exactText, participantIds, currency],
  );
  const exactSum = exactAmounts ? Object.values(exactAmounts).reduce((a, b) => a + b, 0n) : 0n;
  const exactInvalid = exactAmounts !== null && (amount === null || exactSum !== amount);
  const toggleParticipant = (id: string) =>
    setParticipantIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!amount || amount <= 0n) {
      setError(r.amountRequired);
      return;
    }
    const form: RecurringFormState = {
      description,
      amount,
      currency,
      category: category || null,
      payerId,
      participantIds,
      frequency,
      interval: Number(interval),
      secondDay: Number(secondDay),
      startDate,
      endDate,
      exact: exactAmounts,
    };
    const edit = {
      template: {
        description,
        amount,
        currency,
        category: category || null,
        splitParams: exactAmounts
          ? { kind: 'exact' as const, amounts: exactAmounts }
          : { kind: 'equal' as const },
        participants: participantIds,
        payers: payerId ? { [payerId]: amount } : {},
      },
      when: {
        frequency,
        interval: Number(interval),
        secondDay: Number(secondDay),
        anchorDate: startDate,
        endDate: endDate || null,
      },
    };
    const problem = recurringEditProblem(edit);
    if (problem) {
      if (problem === 'split') {
        setError(t.add.invalidSplit);
        return;
      }
      setError(r[`${problem}Required` as keyof typeof r] as string);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (rule) {
        const patch = recurringUpdatePatch(rule, form);
        if (patch)
          await mutate(MutationKind.GroupRecurringUpdate, groupId, { ruleId: rule.id, patch });
      } else {
        await mutate(
          MutationKind.GroupRecurringCreate,
          groupId,
          recurringCreatePayload(crypto.randomUUID(), form) as unknown as Record<string, unknown>,
        );
      }
      goAfterSave(router, `/g/${groupId}/recurring`);
    } catch (caught) {
      setError(
        friendlyError(caught, 'web.recurring.save', {
          fallback: r.couldNotSave,
          offline: t.errors.offline,
        }),
      );
      setBusy(false);
    }
  };

  if (loading) return <SkeletonRows rows={5} />;
  return (
    <div className="app-body">
      <div className="app-main">
        <div className="page-head">
          <div>
            <h1>{rule ? r.editTitle : r.createTitle}</h1>
            <div className="sub">{group?.name?.trim() || r.sub}</div>
          </div>
        </div>
        {rule && recurringShapeLocked(rule) ? (
          <p className="muted">{t.add.cannotEditSplit}</p>
        ) : null}
        <form className="panel" onSubmit={(event) => void save(event)}>
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}
          <label className="field">
            <span className="field-label">{r.description}</span>
            <input
              required
              autoFocus
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">{r.amount}</span>
            <input
              required
              inputMode="decimal"
              value={amountText}
              onChange={(event) => setAmountText(event.target.value)}
              aria-describedby="recurring-amount-help"
            />
            <span className="faint" id="recurring-amount-help">
              {currency}
            </span>
          </label>
          <label className="field">
            <span className="field-label">{r.frequency}</span>
            <select
              value={frequency}
              onChange={(event) => setFrequency(event.target.value as Frequency)}
            >
              {[
                Frequency.Monthly,
                Frequency.TwiceAMonth,
                Frequency.Weekly,
                Frequency.Fortnightly,
                Frequency.Quarterly,
                Frequency.HalfYearly,
                Frequency.Yearly,
                Frequency.EveryNMonths,
              ].map((value) => (
                <option key={value} value={value}>
                  {frequencyLabel(value, r)}
                </option>
              ))}
            </select>
          </label>
          {frequency === Frequency.EveryNMonths ? (
            <label className="field">
              <span className="field-label">{r.intervalMonths}</span>
              <input
                type="number"
                min="2"
                max="120"
                value={interval}
                onChange={(event) => setInterval(event.target.value)}
              />
            </label>
          ) : null}
          {frequency === Frequency.TwiceAMonth ? (
            <label className="field">
              <span className="field-label">{r.secondDay}</span>
              <input
                type="number"
                min="1"
                max="31"
                value={secondDay}
                onChange={(event) => setSecondDay(event.target.value)}
              />
            </label>
          ) : null}
          <label className="field">
            <span className="field-label">{r.startDate}</span>
            <input
              type="date"
              required
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">{r.endDate}</span>
            <input
              type="date"
              value={endDate}
              min={startDate}
              onChange={(event) => setEndDate(event.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">{r.payer}</span>
            <select required value={payerId} onChange={(event) => setPayerId(event.target.value)}>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {memberText(member)}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="field">
            <legend className="field-label">{r.splitAmong}</legend>
            <div className="list">
              {members.map((member) => (
                <label className="item" key={member.id}>
                  <input
                    type="checkbox"
                    checked={participantIds.includes(member.id)}
                    onChange={() => toggleParticipant(member.id)}
                  />
                  <span>{memberText(member)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {rule && recurringShapeLocked(rule) ? null : (
            <div className="field">
              <label className="field-label" htmlFor="recurring-split-kind">
                {t.add.splitMethod}
              </label>
              <select
                id="recurring-split-kind"
                value={exactSplit ? 'exact' : 'equal'}
                onChange={(event) => setExactSplit(event.target.value === 'exact')}
              >
                <option value="equal">{t.expense.splitKind.equal}</option>
                <option value="exact">{t.expense.splitKind.exact}</option>
              </select>
              {exactSplit ? (
                <div className="list" style={{ marginTop: 12 }}>
                  {members
                    .filter((member) => participantIds.includes(member.id))
                    .map((member) => (
                      <div key={member.id} className="split-input">
                        <span className="grow">{memberText(member)}</span>
                        <input
                          inputMode="decimal"
                          aria-label={memberText(member)}
                          value={exactText[member.id] ?? ''}
                          onChange={(event) =>
                            setExactText((current) => ({
                              ...current,
                              [member.id]: event.target.value,
                            }))
                          }
                        />
                        <span className="unit">{currency}</span>
                      </div>
                    ))}
                  {exactInvalid ? (
                    <p role="alert" className="error">
                      {t.add.invalidSplit}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}
          <label className="field">
            <span className="field-label">{r.category}</span>
            <select value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="">{r.noCategory}</option>
              {CATEGORIES.map((item) => (
                <option key={item.id} value={item.id}>
                  {t.categories[item.id]}
                </option>
              ))}
            </select>
          </label>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button className="btn" type="submit" disabled={busy}>
              {busy ? r.saving : r.save}
            </button>
            <Link className="btn soft" href={`/g/${groupId}/recurring`}>
              {r.cancel}
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}

function frequencyLabel(
  frequency: Frequency,
  strings: ReturnType<typeof useStrings>['t']['groupRecurring'],
): string {
  if (frequency === Frequency.Weekly) return strings.weekly;
  if (frequency === Frequency.Fortnightly) return strings.fortnightly;
  if (frequency === Frequency.TwiceAMonth) return strings.twiceAMonth;
  if (frequency === Frequency.Quarterly) return strings.quarterly;
  if (frequency === Frequency.HalfYearly) return strings.halfYearly;
  if (frequency === Frequency.Yearly) return strings.yearly;
  if (frequency === Frequency.EveryNMonths) return strings.intervalMonths;
  return strings.monthly;
}
