import {
  buildGroupRecurringCreate,
  recurringFullPatch,
  type GroupRecurringFullEdit,
  type GroupRecurringRule,
} from '@waves/core';
import type { GroupRecurringCreatePayload, GroupRecurringPatch } from '@waves/core';

export interface RecurringFormState {
  description: string;
  amount: bigint;
  currency: string;
  category: string | null;
  payerId: string;
  participantIds: string[];
  frequency: GroupRecurringFullEdit['when']['frequency'];
  interval: number;
  secondDay: number;
  startDate: string;
  endDate: string;
}

export function recurringFormEdit(form: RecurringFormState): GroupRecurringFullEdit {
  const amount = form.amount;
  const splitParams = { kind: 'equal' as const };
  return {
    template: {
      description: form.description,
      category: form.category,
      currency: form.currency,
      amount,
      splitParams,
      participants: [...form.participantIds],
      payers: form.payerId ? { [form.payerId]: amount } : {},
    },
    when: {
      frequency: form.frequency,
      interval: form.interval,
      secondDay: form.secondDay,
      anchorDate: form.startDate,
      endDate: form.endDate || null,
    },
  };
}

export function recurringCreatePayload(
  ruleId: string,
  form: RecurringFormState,
): GroupRecurringCreatePayload {
  const edit = recurringFormEdit(form);
  return buildGroupRecurringCreate(ruleId, edit.template, edit.when);
}

export function recurringUpdatePatch(
  rule: GroupRecurringRule,
  form: RecurringFormState,
): GroupRecurringPatch | null {
  return recurringFullPatch(rule, recurringFormEdit(form));
}
