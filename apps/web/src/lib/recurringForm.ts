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

/**
 * True when the rule splits unevenly or has several payers, which this form
 * cannot express. Its split, payers, people and notes are kept exactly as
 * stored, so changing only the schedule never rewrites every future bill.
 */
export function recurringShapeLocked(rule: GroupRecurringRule): boolean {
  return rule.splitParams.kind !== 'equal' || Object.keys(rule.payers).length !== 1;
}

export function recurringFormEdit(
  form: RecurringFormState,
  rule?: GroupRecurringRule | null,
): GroupRecurringFullEdit {
  const locked = rule ? recurringShapeLocked(rule) : false;
  // A locked rule keeps its own amount too: the stored split adds up to it.
  const amount = rule && locked ? rule.amount : form.amount;
  return {
    template: {
      description: form.description,
      category: form.category,
      currency: form.currency,
      amount,
      splitParams: rule && locked ? rule.splitParams : { kind: 'equal' as const },
      participants: rule && locked ? [...rule.participants] : [...form.participantIds],
      payers: rule && locked ? { ...rule.payers } : form.payerId ? { [form.payerId]: amount } : {},
      notes: rule?.notes ?? null,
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
  return recurringFullPatch(rule, recurringFormEdit(form, rule));
}
