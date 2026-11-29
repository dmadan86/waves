import { plural, type PluralForms } from '@/i18n';
import {
  ticketActions,
  ticketDueIn,
  ticketSpan,
  type CompanyTicket,
  type TicketAction,
} from '@waves/core';

/** The due tile: how late (overdue) or how long left (due) in ms; null once the complaint is finished. */
export function dueTile(
  tk: Pick<CompanyTicket, 'status' | 'dueAt'>,
  now: number,
): { kind: 'overdue' | 'due'; ms: number } | null {
  if (tk.status === 'resolved' || tk.status === 'closed' || !tk.dueAt) return null;
  const ms = ticketDueIn(tk, now);
  if (Number.isNaN(ms)) return null;
  return { kind: ms < 0 ? 'overdue' : 'due', ms };
}

/** The actions this viewer may take: none unless they can write. */
export const viewerActions = (
  status: CompanyTicket['status'],
  canWrite: boolean,
): TicketAction[] => (canWrite ? ticketActions(status) : []);

/** Reassign shows only to a writer, on an open complaint, with someone other than the assignee to give it to. */
export const canReassign = (
  canWrite: boolean,
  open: boolean,
  people: readonly { id: string }[],
  assigneeId: string | null | undefined,
): boolean => canWrite && open && people.some((p) => p.id !== assigneeId);

/** "17 days" with the right plural; hours and minutes keep the short unit text from `short`. */
export function tileSpanText(
  ms: number,
  locale: string,
  days: PluralForms,
  short: (ms: number) => string,
): string {
  const { n, unit } = ticketSpan(ms);
  return unit === 'd' ? plural(locale, n, days) : short(ms);
}
