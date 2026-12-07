/**
 * The agent's several actions as one list: what each row says, how an edit to a
 * row's amount or words turns back into a proposal, and what the one footer
 * button is. Pure, so the list can be tested without a phone.
 */

import {
  defaultMatchIndex,
  findKnownPeople,
  type KnownPerson,
  type VoiceAgentAction,
} from '@waves/core';

import { plural, type PluralForms } from '@/i18n';
import type { AgentLocalData } from '@/lib/voiceAgentPlan';
import { initialFields, resolveConfirm, type ConfirmableAction } from '@/lib/voiceConfirmPure';

export type CardStatus = 'pending' | 'running' | 'done' | 'failed' | 'discarded';

/** What a row's inline edit holds: the two fields a person fixes in place. */
export interface RowEdit {
  amountText: string;
  description: string;
}

/** The row's starting edit, as the proposal states it. */
export function rowEditFrom(
  action: ConfirmableAction,
  local: AgentLocalData,
  youLabel: string,
): RowEdit {
  const { amountText, description } = initialFields(action, local, youLabel);
  return { amountText, description };
}

/** The proposal with the row's edit applied, or null while the amount is not a number. */
export function editedAction(
  action: ConfirmableAction,
  local: AgentLocalData,
  youLabel: string,
  fallbackNote: string,
  edit: RowEdit,
): ConfirmableAction | null {
  const initial = initialFields(action, local, youLabel);
  const resolved = resolveConfirm(
    action,
    initial,
    { ...initial, ...edit },
    local,
    youLabel,
    fallbackNote,
  );
  if (resolved.ok) return resolved.action;
  // A row keeps the group and people it came with; only a bad amount fails it.
  return resolved.reason === 'amount' ? null : action;
}

export interface ListFooter {
  kind: 'none' | 'add' | 'done';
  /** Rows still to add (the button says "Add" for one, "Add all" for more). */
  count: number;
  disabled: boolean;
  /** After a save, "Add another" is offered. */
  addAnother: boolean;
}

/**
 * The one primary action under the list. Rows dropped with ✕ are out of it; once
 * every row is added or dropped it becomes Done. A failed row stays in, so the
 * same button retries it. A row with a bad amount disables it until fixed.
 */
export function listFooter(rows: readonly { problem: boolean; status: CardStatus }[]): ListFooter {
  if (rows.length === 0) return { kind: 'none', count: 0, disabled: true, addAnother: false };
  const settled = rows.every((row) => row.status === 'done' || row.status === 'discarded');
  if (settled) {
    return {
      kind: 'done',
      count: 0,
      disabled: false,
      addAnother: rows.some((row) => row.status === 'done'),
    };
  }
  const count = rows.filter(
    (row) => !row.problem && (row.status === 'pending' || row.status === 'failed'),
  ).length;
  const running = rows.some((row) => row.status === 'running');
  // A row still waiting with a bad amount holds the button: it is fixed or
  // dropped with ✕, never silently left out of "Add all".
  const blocked = rows.some(
    (row) => row.problem && (row.status === 'pending' || row.status === 'failed'),
  );
  return { kind: 'add', count, disabled: count === 0 || running || blocked, addAnother: false };
}

// ---- What the screen says about the parsed actions (button, replies, people) ----
// Pure templates: no AI call, so the wording always follows the real actions.

type Kind = VoiceAgentAction['type'];

export interface ActionLabelStrings {
  createGroup: string;
  addExpense: string;
  recordPayment: string;
  remind: string;
  addPerson: string;
  save: string;
  doAll: PluralForms;
  /** Nothing parsed (or nothing left to do): the disabled button's hint. */
  none: string;
}

const SINGLE: Record<Kind, keyof Omit<ActionLabelStrings, 'doAll'>> = {
  create_group: 'createGroup',
  add_expense: 'addExpense',
  add_personal: 'addExpense',
  record_settlement: 'recordPayment',
  nudge: 'remind',
  add_member: 'addPerson',
  add_income: 'save',
  add_bill: 'save',
};

/** The primary button: names the one action, or counts several ("Do all 3"). */
export function actionLabel(
  locale: string,
  actions: readonly VoiceAgentAction[],
  s: ActionLabelStrings,
): string {
  if (actions.length === 0) return s.none;
  if (actions.length > 1) return plural(locale, actions.length, s.doAll);
  return s[SINGLE[actions[0]!.type]];
}

export interface ReplyStrings {
  /** "I'll create {name} with {names}, in {currency}." */
  createGroup: string;
  /** "I'll create {name}, in {currency}." */
  createGroupSolo: string;
  /** One non-group action: the card below says which. */
  one: string;
  many: PluralForms;
  and: string;
  doneGroup: string;
  doneExpense: string;
  donePayment: string;
  doneMany: PluralForms;
  done: string;
}

/** "A", "A and B", "A, B and C". */
export function joinNames(names: readonly string[], and: string): string {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} ${and} ${names[names.length - 1]}`;
}

const fill = (template: string, values: Record<string, string>): string =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '');

/** "₹ INR" where the runtime knows a symbol, else just the code. */
export function currencyShown(locale: string, code: string): string {
  try {
    const symbol = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
    })
      .formatToParts(0)
      .find((part) => part.type === 'currency')?.value;
    return symbol && symbol !== code ? `${symbol} ${code}` : code;
  } catch {
    return code;
  }
}

/** The line above the cards, before anything runs. Null with nothing to say. */
export function replyBefore(
  locale: string,
  actions: readonly VoiceAgentAction[],
  s: ReplyStrings,
): string | null {
  if (actions.length === 0) return null;
  if (actions.length > 1) return plural(locale, actions.length, s.many);
  const only = actions[0]!;
  if (only.type !== 'create_group') return s.one;
  const names = only.memberNames.map((name) => name.trim()).filter(Boolean);
  const currency = currencyShown(locale, only.currency);
  return names.length > 0
    ? fill(s.createGroup, { name: only.name.trim(), names: joinNames(names, s.and), currency })
    : fill(s.createGroupSolo, { name: only.name.trim(), currency });
}

export type NextStep = 'addFirstExpense' | 'addAnother';

/** The line after the actions ran, with the next steps worth offering. */
export function replyAfter(
  locale: string,
  actions: readonly VoiceAgentAction[],
  s: ReplyStrings,
): { text: string; steps: NextStep[] } {
  if (actions.length > 1) {
    return { text: plural(locale, actions.length, s.doneMany), steps: ['addAnother'] };
  }
  const only = actions[0];
  if (only?.type === 'create_group') {
    return {
      text: fill(s.doneGroup, { name: only.name.trim() }),
      steps: ['addFirstExpense'],
    };
  }
  if (only?.type === 'add_expense') {
    return { text: s.doneExpense, steps: ['addAnother'] };
  }
  if (only?.type === 'add_personal') return { text: s.doneExpense, steps: ['addAnother'] };
  if (only?.type === 'record_settlement') return { text: s.donePayment, steps: ['addAnother'] };
  return { text: s.done, steps: ['addAnother'] };
}

/** Someone already known that a spoken name could mean (see core's nameMatch). */
export type PersonCandidate = KnownPerson;

/**
 * The known people (anyone but the reader, in any local group) a spoken name
 * could mean. Only flattens the local groups; the matching is core's.
 */
export function personCandidates(spoken: string, local: AgentLocalData): PersonCandidate[] {
  return findKnownPeople(
    spoken,
    local.groups.flatMap((group) =>
      group.members
        .filter((member) => !member.isViewer && member.name.trim())
        .map((member) => ({
          name: member.name.trim(),
          profileId: member.profileId ?? null,
          email: member.email ?? null,
          phone: member.phone ?? null,
          from: group.name,
        })),
    ),
  );
}

/** The pick for a person: a candidate's index, or null for a new person. */
export type PersonPick = number | null;

type CreateGroup = Extract<VoiceAgentAction, { type: 'create_group' }>;

/** What the person changed on a create-group card: its currency, who each name is. */
export interface GroupEdit {
  currency?: string;
  /** Per spoken name (by position): a candidate index, or null for a new person. */
  picks?: Readonly<Record<number, PersonPick>>;
}

/** One person to put in the new group. */
export interface GroupPerson {
  name: string;
  /** On Waves: add the account itself, never a placeholder with the same name. */
  profileId: string | null;
  /** A matched placeholder's contact, carried so a later join can claim it. */
  email: string | null;
  phone: string | null;
}

/**
 * Who each spoken name becomes: the picked (or defaulted) known person, with the
 * account or contact they carry, or a plain new placeholder.
 */
export function resolveGroupPeople(
  spokenNames: readonly string[],
  edit: GroupEdit | undefined,
  local: AgentLocalData,
): GroupPerson[] {
  return spokenNames.map((spoken, index) => {
    const candidates = personCandidates(spoken, local);
    const pick = edit?.picks && index in edit.picks ? edit.picks[index] : undefined;
    const chosen = pick === undefined ? defaultMatchIndex(spoken, candidates) : pick;
    const known = chosen === null || chosen === undefined ? undefined : candidates[chosen];
    return {
      name: known?.name ?? spoken.trim(),
      profileId: known?.profileId ?? null,
      email: known?.email ?? null,
      phone: known?.phone ?? null,
    };
  });
}

/** The create-group action as it will run: picked currency, each person by their chosen name. */
export function applyGroupEdit(
  action: CreateGroup,
  edit: GroupEdit | undefined,
  local: AgentLocalData,
): CreateGroup {
  return {
    ...action,
    currency: edit?.currency ?? action.currency,
    memberNames: resolveGroupPeople(action.memberNames, edit, local).map((p) => p.name),
  };
}

/** What a person row shows: their name, and "from Goa trip" or "new". */
export function personView(
  spoken: string,
  candidates: readonly PersonCandidate[],
  pick: PersonPick,
  s: { from: string; isNew: string },
): { name: string; note: string; choices: number } {
  const chosen = pick === null ? undefined : candidates[pick];
  return {
    name: chosen?.name ?? spoken.trim(),
    note: chosen ? fill(s.from, { group: chosen.from }) : s.isNew,
    choices: candidates.length,
  };
}

/** A blocked person is never named, offered or linked: their rows are left out (rule in hooks.ts). */
export function withoutBlocked<T extends { profile_id?: string | null }>(
  members: readonly T[],
  blockedIds: ReadonlySet<string>,
): T[] {
  return members.filter((member) => !(member.profile_id && blockedIds.has(member.profile_id)));
}
