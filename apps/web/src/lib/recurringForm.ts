/**
 * The repeating-expense form as plain data, turned into the core edit the phone
 * builds. Only equal and exact splits are editable here; a rule on another split
 * keeps its split and only its schedule changes. Money is bigint end to end.
 */

import {
  parseMinorInput,
  rescalePayers,
  type CurrencyCode,
  type Frequency,
  type GroupRecurringFullEdit,
  type SplitParams,
} from '@waves/core';

export interface RecurringForm {
  description: string;
  amount: string;
  category: string | null;
  /** One payer's member id, or null to keep several payers in proportion. */
  payer: string | null;
  /** The rule's current payers, used when `payer` is null. */
  payers: Readonly<Record<string, bigint>>;
  participants: string[];
  splitKind: 'equal' | 'exact';
  exact: Record<string, string>;
  frequency: Frequency;
  interval: string;
  secondDay: string;
  start: string;
  end: string;
}

export function formToEdit(form: RecurringForm, currency: string): GroupRecurringFullEdit {
  const code = currency as CurrencyCode;
  const amount = parseMinorInput(form.amount, code);
  const splitParams: SplitParams =
    form.splitKind === 'exact'
      ? {
          kind: 'exact',
          amounts: Object.fromEntries(
            form.participants.map((id) => [id, parseMinorInput(form.exact[id] ?? '', code)]),
          ),
        }
      : { kind: 'equal' };
  const day = Number.parseInt(form.secondDay, 10);
  const every = Number.parseInt(form.interval, 10);
  return {
    template: {
      description: form.description,
      category: form.category,
      currency,
      amount,
      splitParams,
      participants: form.participants,
      payers: form.payer ? { [form.payer]: amount } : rescalePayers(form.payers, amount),
    },
    when: {
      frequency: form.frequency,
      interval: Number.isFinite(every) && every >= 2 ? every : 2,
      secondDay: Number.isFinite(day) && day >= 1 && day <= 28 ? day : 15,
      anchorDate: form.start,
      endDate: form.end || null,
    },
  };
}

/** A member's name for a list, from the lean member read. */
export function displayName(member: {
  profile: { display_name: string | null } | null;
  ghost_name: string | null;
}): string {
  return member.profile?.display_name ?? member.ghost_name ?? '?';
}
