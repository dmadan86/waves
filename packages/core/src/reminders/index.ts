import { compareHlc } from '../e2ee/hlc';
import { materialise, type RecordState, type Store } from '../e2ee/merge';
import { dec, enc } from '../e2ee/shared';

export const REMINDER_CATEGORIES = ['medicine', 'school', 'exam', 'trip', 'bill', 'other'] as const;
export type ReminderCategory = (typeof REMINDER_CATEGORIES)[number];
export type ReminderRepeat = 'none' | 'daily' | 'weekly' | 'monthly';
export interface Reminder {
  id: string;
  title: string;
  category: ReminderCategory;
  at: string;
  repeat: ReminderRepeat;
  weekdays: number[];
  note: string;
  assignees: string[];
  createdBy: string;
}
export interface DecodedStatus {
  reminderId: string;
  memberId: string;
  date: string;
  response: 'accepted' | 'declined' | null;
  doneAt: string | null;
  createdBy: string;
}
export type MemberStatus = 'pending' | 'accepted' | 'declined' | 'done' | 'missed';
export interface Row {
  reminder: Reminder;
  date: string;
  dueMs: number;
  members: { memberId: string; status: MemberStatus }[];
}
export const assigneeField = (memberId: string): string => `as_${enc(memberId)}`;
export function encodeReminder(r: Omit<Reminder, 'id' | 'createdBy'>): Record<string, unknown> {
  const fields: Record<string, unknown> = {
    v: 1,
    title: r.title,
    category: r.category,
    at: r.at,
    repeat: r.repeat,
    weekdays: r.weekdays,
    note: r.note,
  };
  for (const id of r.assignees) fields[assigneeField(id)] = true;
  return fields;
}
const alive = (r: RecordState, h: string): boolean =>
  r.createdBy !== '' && (!r.deleted || compareHlc(h, r.deleted) > 0);
const value = (r: RecordState, key: string): unknown => {
  const f = r.fields[key];
  return f && alive(r, f[1]) ? f[0] : undefined;
};
const validDateTime = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v);
export function decodeReminder(rec: RecordState): Reminder | null {
  if (rec.kind !== 'reminder' || !materialise(rec)) return null;
  const title = value(rec, 'title');
  if (typeof title !== 'string' || !title.trim()) return null;
  const category = value(rec, 'category'),
    repeat = value(rec, 'repeat'),
    at = value(rec, 'at');
  if (!validDateTime(at)) return null;
  const days = value(rec, 'weekdays');
  const weekdays = Array.isArray(days)
    ? [...new Set(days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort(
        (a, b) => a - b,
      )
    : [];
  const assignees = Object.entries(rec.fields)
    .filter(([k, f]) => k.startsWith('as_') && f[0] === true && alive(rec, f[1]))
    .map(([k]) => dec(k.slice(3)))
    .slice(0, 20);
  return {
    id: rec.id,
    title: title.slice(0, 120),
    category: REMINDER_CATEGORIES.includes(category as ReminderCategory)
      ? (category as ReminderCategory)
      : 'other',
    at,
    repeat: repeat === 'daily' || repeat === 'weekly' || repeat === 'monthly' ? repeat : 'none',
    weekdays,
    note: (typeof value(rec, 'note') === 'string' ? String(value(rec, 'note')) : '').slice(0, 1000),
    assignees,
    createdBy: rec.createdBy,
  };
}
export const statusId = (reminderId: string, memberId: string, date: string): string =>
  `rs:${reminderId}:${memberId}:${date}`;
/** Returns the member encoded in a reminder status id, or null for malformed ids. */
export function statusOwner(id: string): string | null {
  const match = /^rs:[^:]+:([^:]+):\d{4}-\d{2}-\d{2}$/.exec(id);
  return match?.[1] ?? null;
}
export function encodeStatus(
  s: Omit<DecodedStatus, 'createdBy'> | DecodedStatus,
): Record<string, unknown> {
  return {
    v: 1,
    reminderId: s.reminderId,
    memberId: s.memberId,
    date: s.date,
    response: s.response,
    doneAt: s.doneAt,
  };
}
export function decodeStatus(rec: RecordState): DecodedStatus | null {
  if (rec.kind !== 'reminder_status' || !materialise(rec)) return null;
  const get = (k: string) => value(rec, k),
    memberId = get('memberId'),
    reminderId = get('reminderId'),
    date = get('date');
  if (
    typeof memberId !== 'string' ||
    rec.createdBy !== memberId ||
    statusOwner(rec.id) !== memberId ||
    typeof reminderId !== 'string' ||
    typeof date !== 'string'
  )
    return null;
  const response = get('response');
  const doneAt = get('doneAt');
  return {
    reminderId,
    memberId,
    date,
    response: response === 'accepted' || response === 'declined' ? response : null,
    doneAt: typeof doneAt === 'string' ? doneAt : null,
    createdBy: rec.createdBy,
  };
}
const parts = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return { y: y!, m: m!, d: d! };
};
const iso = (y: number, m: number, d: number) =>
  `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const weekday = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();
export function occurrenceDates(r: Reminder, fromDate: string, toDate: string): string[] {
  const start = parts(r.at.slice(0, 10)),
    to = parts(toDate),
    first = iso(start.y, start.m, start.d);
  let cur = fromDate < first ? first : fromDate;
  const out: string[] = [];
  const limit = Date.UTC(to.y, to.m - 1, to.d);
  for (let n = 0; n < 200000 && out.length < 400; n++) {
    const p = parts(cur),
      ms = Date.UTC(p.y, p.m - 1, p.d);
    if (ms > limit) break;
    let hit = false;
    if (r.repeat === 'none') hit = cur === first;
    else if (r.repeat === 'daily') hit = true;
    else if (r.repeat === 'weekly')
      hit = (r.weekdays.length ? r.weekdays : [weekday(start.y, start.m, start.d)]).includes(
        weekday(p.y, p.m, p.d),
      );
    else hit = p.d === Math.min(start.d, daysIn(p.y, p.m));
    if (hit) out.push(cur);
    const next = new Date(ms + 86400000);
    cur = iso(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
  }
  return out;
}
export function occurrenceMs(r: Reminder, date: string): number {
  const { y, m, d } = parts(date);
  const [, time = '00:00'] = r.at.split('T');
  const [hh, mm] = time.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm).getTime();
}
export function memberStatus(
  s: DecodedStatus | undefined,
  dueMs: number,
  nowMs: number,
  missedAfterMs = 6 * 3600_000,
): MemberStatus {
  if (s?.doneAt) return 'done';
  if (s?.response === 'declined') return 'declined';
  if (nowMs > dueMs + missedAfterMs) return 'missed';
  if (s?.response === 'accepted') return 'accepted';
  return 'pending';
}
const dayString = (ms: number) => {
  const d = new Date(ms);
  return iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
};
const mapStatuses = (store: Store) => {
  const m = new Map<string, DecodedStatus>();
  for (const rec of Object.values(store)) {
    const s = decodeStatus(rec);
    if (s) m.set(`${s.reminderId}|${s.memberId}|${s.date}`, s);
  }
  return m;
};
export function buildAgenda(
  store: Store,
  nowMs: number,
  opts: { horizonDays?: number; lookbackDays?: number } = {},
): { today: Row[]; upcoming: Row[]; done: Row[] } {
  const todayDate = dayString(nowMs),
    horizon = opts.horizonDays ?? 30,
    lookback = opts.lookbackDays ?? 7,
    from = dayString(nowMs - lookback * 86400000),
    to = dayString(nowMs + horizon * 86400000),
    statuses = mapStatuses(store),
    today: Row[] = [],
    upcoming: Row[] = [],
    done: Row[] = [];
  for (const rec of Object.values(store)) {
    const reminder = decodeReminder(rec);
    if (!reminder) continue;
    for (const date of occurrenceDates(reminder, from, to)) {
      const dueMs = occurrenceMs(reminder, date),
        members = reminder.assignees.map((memberId) => ({
          memberId,
          status: memberStatus(statuses.get(`${reminder.id}|${memberId}|${date}`), dueMs, nowMs),
        }));
      const row = { reminder, date, dueMs, members };
      const allDone = members.length > 0 && members.every((m) => m.status === 'done');
      if (allDone) {
        if (date >= from && date <= todayDate) done.push(row);
      } else if (date === todayDate || (date < todayDate && date >= from)) today.push(row);
      else if (date > todayDate) upcoming.push(row);
    }
  }
  done.sort((a, b) => b.dueMs - a.dueMs);
  today.sort((a, b) => a.dueMs - b.dueMs);
  upcoming.sort((a, b) => a.dueMs - b.dueMs);
  return { today, upcoming, done };
}
export function pendingFor(store: Store, memberId: string, nowMs: number, horizonDays = 14): Row[] {
  const agenda = buildAgenda(store, nowMs, { horizonDays, lookbackDays: 0 });
  return [...agenda.today, ...agenda.upcoming]
    .filter(
      (r) =>
        r.dueMs > nowMs &&
        r.members.some(
          (m) => m.memberId === memberId && m.status !== 'declined' && m.status !== 'done',
        ),
    )
    .sort((a, b) => a.dueMs - b.dueMs)
    .slice(0, 60);
}
