import { payableFor } from '@waves/core';

import { getDemoGroupName } from '@/demo/label';
import type {
  CategoryMeta,
  ExpenseLocation,
  FxRecord,
  GroupUnits,
  MemberId,
  Payable,
  SplitParams,
} from '@waves/core';

export enum GroupType {
  Trip = 'trip',
  Home = 'home',
  Event = 'event',
  Friends = 'friends',
  Other = 'other',
  /** Employee expenses: no splitting, each person sees only their own entries. */
  Company = 'company',
}
export enum SettlementMethod {
  Upi = 'upi',
  Cash = 'cash',
  Bank = 'bank',
  Other = 'other',
}
export enum SettlementStatus {
  Initiated = 'initiated',
  Confirmed = 'confirmed',
  AutoConfirmed = 'auto_confirmed',
  Disputed = 'disputed',
  Cancelled = 'cancelled',
}

export interface GroupRow {
  id: string;
  /** Optional — an unnamed group is labelled by who is in it (see groupLabel). */
  name: string | null;
  /** What the group is for, in the maker's own words. Optional, capped at
   *  GROUP_DESCRIPTION_MAX by both the input and a CHECK on the column. NULL,
   *  never '' — an empty string would render as a blank line everywhere this is
   *  shown, where an absent one renders as nothing. */
  description: string | null;
  type: GroupType;
  /**
   * ISO-3166 alpha-2 — where this group settles, which decides which payment
   * rails it is offered. Null is a supported state: it falls back to bank,
   * cash and the cross-border wallets.
   */
  country_code: string | null;
  default_currency: string;
  simplify_debts: boolean;
  cover_emoji: string | null;
  /** Object path in the private `group-photos` bucket, or null. */
  photo_path: string | null;
  /** Raw token of the group's durable join link (re-showable as a QR), or null
   *  until first created. Member-only (the group row is RLS-scoped). Optional
   *  because the narrow REST selects omit it; the `*` mirror pull carries it. */
  join_token?: string | null;
  /** ISO dates, both ends inclusive. Null on a group that is not a trip. */
  start_date: string | null;
  end_date: string | null;
  /** IANA zone the daily reminders are scheduled in — the trip's, not the reader's. */
  time_zone: string;
  remind_daily: boolean;
  /** `HH:MM:SS` local to `time_zone`. */
  remind_morning_at: string;
  remind_evening_at: string;
  archived_at: string | null;
  /** A group-wide tombstone (A49): set when an admin deletes a settled group.
   *  Hides the group from every list — active AND archive — on all members'
   *  devices; the rows stay (ADR-004). */
  deleted_at: string | null;
  created_at: string;
  /** The overall trip budget, minor units, or null for "no cap". Set by an admin
   *  and always group-visible; the private per-member caps live elsewhere.
   *  Optional because the narrow contact/group REST selects omit it — the mirror
   *  row (a full `*` pull) always carries it. */
  budget_minor?: string | null;
  budget_currency?: string | null;
  /** Which event template this group was started from (`event-organizer.md`):
   *  'wedding_in' | 'wedding_west' | 'birthday' | 'other', or null for every
   *  group made before this shipped and for every non-Event group. Drives the
   *  fixed sub-event list `@waves/core`'s `subEventsForTemplate` offers.
   *  Optional for the same reason `budget_minor` is — a narrow REST select can
   *  omit it; the mirror row (a full `*` pull) always carries it. */
  event_template?: string | null;
  /** A member-typed short tag shown instead of the automatic type tag (<= 24
   *  chars, trimmed), or null. Optional for the same reason `event_template` is. */
  custom_tag?: string | null;
  /** Palette key (`GROUP_COVER_COLORS`) behind the group's icon, or null for the app's colour. Optional like `custom_tag`. */
  cover_color?: string | null;
  /** The families inside the group (`@waves/core` `GroupUnits`), or null for
   *  none. Admin-set, group-visible. Optional like `custom_tag`. */
  units?: GroupUnits | null;
  /** 'split' (who paid, who owes) or 'pool' (Share it: one household pot). Absent
   *  on a row from before the column existed, which reads as 'split'. */
  ledger_mode?: 'split' | 'pool';
  /** Whether a foreign bill with a stored rate counts in `default_currency`
   *  (ADR-003 amendment). Set only through `waves_set_group_convert`; new groups
   *  start true. Absent on a row mirrored before the column existed — which is
   *  exactly a group that has not opted in, so `undefined` reads as false. */
  convert_to_group_currency?: boolean;
  /** True while this row exists only in the local queue (ADR-005). */
  pending?: boolean;
  /**
   * True for the one client-side fixture group (`@/demo`), never for a real
   * one. It never arrives from the mirror or the server — `@/data/hooks`
   * stamps it on the single row it splices in — and every screen that reads
   * it uses it for exactly one thing: showing the "Demo" mark. Nothing that
   * decides whether a write reaches the server reads this flag; that guard
   * goes by id (`demo/guard.ts`), because a flag is something a stale prop
   * could drop and an id cannot.
   */
  isDemo?: boolean;
  /**
   * Sync sequence stamp, bumped on every write by a DB trigger. Present on
   * every mirrored row; absent only on a pending (queue-only) row. Used by
   * the families screen to guard against concurrent admin overwrites.
   */
  updated_seq?: number | null;
  /** Company groups: the company-wide default daily bata rate, minor units (decimal string). */
  company_default_daily_rate_minor?: string | null;
  /** Company groups: new entries wait for an admin's approval. Off by default. */
  company_approvals_enabled?: boolean;
  /** Company groups: holidays count as paid days in the wage prefill (default on). */
  company_paid_holidays?: boolean;
  /** Company groups: approved casual/sick leave counts as paid days (default off). */
  company_paid_leave?: boolean;
  /** Company groups: large or owner-raised claims need an owner other than their creator. */
  /** Set while Waves has suspended this company: it is read-only for everyone. */
  suspended_at?: string | null;
  /** Set while this extra company's slot subscription has lapsed: read-only until renewed (nothing is deleted). */
  slot_lapsed_at?: string | null;
  /** Who created the company; the owner who pays for its slot. Absent on a pending (queue-only) row. */
  created_by?: string | null;
  company_second_approval?: boolean;
  company_second_approval_threshold_minor?: string | null;
  /** Company groups: default mileage rate per km, minor units (decimal string). */
  company_default_mileage_rate_minor?: string | null;
  /** Default claim PDF layout (classic | compact | modern); null = app default. */
  company_claim_template?: string | null;
  /** Company groups: unit new mileage entries default to; absent on an older row means km. */
  distance_unit?: string;
  /** Company groups: the admin's policy rules (see `CompanyPolicies` in @waves/core). */
  company_policies?: unknown;
  company_policy_revision?: number;
  /** Company groups: the shared expense tags (see `CompanyTag` in @waves/core). */
  company_tags?: unknown;
  /** Company groups: the department list, [{ id, name }]. */
  company_departments?: unknown;
  company_industry?: string | null;
}

export interface MemberRow {
  id: MemberId;
  /** Where their invite goes. A hint for one invited person, not a contact book. */
  invite_email?: string | null;
  /** E.164. */
  invite_phone?: string | null;
  group_id: string;
  profile_id: string | null;
  ghost_name: string | null;
  /** Company groups also have 'manager' (a team lead); everywhere else only admin / member. */
  role: 'admin' | 'manager' | 'member' | 'vendor';
  /** Company groups: the manager this employee reports to (null = the owners). */
  manager_id?: string | null;
  /** Company groups: the free-text employee ID, e.g. EMP-014 (owner/manager/self can read it). */
  employee_id?: string | null;
  /** Company groups: the employee's department (an id in the group's company_departments). */
  department_id?: string | null;
  /** Company groups: 'full_time' | 'part_time' | 'contractor', null/absent = not set. */
  employment_type?: string | null;
  /** Family groups (A87): who this person is to the family, a `FamilyRelationship`; null/absent = not set. */
  relationship?: string | null;
  /** The UPI-shaped fields. Superseded by the rail pair; still read as a fallback. */
  vpa: string | null;
  /** Which rail this person is paid on here — a `RailId` from `@waves/core`. */
  payment_rail?: string | null;
  payment_handle?: string | null;
  left_at: string | null;
  /** When they were added (ISO instant); a company's leave balance starts counting from here. */
  created_at?: string | null;
  employment_ended_on?: string | null;
  employment_note?: string | null;
  /** Company groups: this employee's default daily bata rate, minor units (decimal string). */
  daily_rate_minor?: string | null;
  /** Company groups: the pay type saved on this person (wage screen prefill) and its amount / rates. */
  pay_type?: 'daily' | 'weekly' | 'monthly' | 'hourly' | 'piece' | null;
  pay_amount_minor?: string | null;
  hourly_rate_minor?: string | null;
  ot_rate_minor?: string | null;
  /** Company groups: this employee's mileage rate per km, minor units (decimal string). */
  mileage_rate_minor?: string | null;
  profile?: {
    id: string;
    display_name: string;
    avatar_url: string | null;
    default_vpa: string | null;
    payment_rail?: string | null;
    payment_handle?: string | null;
  } | null;
  /** True while this row exists only in the local queue (ADR-005). */
  pending?: boolean;
  /** A queue-only row whose add the server refused (see `MirrorMember.refused`). */
  refused?: { code: string; message: string } | null;
  /** A queue-only row: the queued add that made it. */
  queued_mutation_id?: string;
}

export interface ExpenseVersionRow {
  id: string;
  version_no: number;
  description: string;
  category: string | null;
  /** A custom tag's {label, icon, tint} snapshot (extends TDR §8); null for a
   *  built-in category. Lets any member render the tag without the author's catalog. */
  category_meta: CategoryMeta | null;
  expense_date: string;
  currency: string;
  /** BIGINT arrives as a string from PostgREST — parse, never Number(). */
  amount: string;
  split_type: SplitParams['kind'];
  split_params: SplitParams;
  author_member_id: MemberId | null;
  notes: string | null;
  payment_method: string | null;
  /** A view-only link to the owner's own cloud copy of the receipt (E3), or null. */
  receipt_share_url: string | null;
  /**
   * The scanned receipt this expense is linked to (ADR-008), or null.
   *
   * Absent from the pull until now, with the same consequence the missing `fx`
   * had and worse: a write carries every field or the server nulls it, so an
   * edit made from a screen that could not see this field detached the receipt
   * from the expense. Optional for the same reason `fx` is — a row mirrored by
   * an older pull does not carry it.
   */
  receipt_id?: string | null;
  /** Where the spend happened (A43): a {lat, lng, name} snapshot, or null. */
  location: ExpenseLocation | null;
  /**
   * The rate this expense was written with, when its currency is not the
   * group's (ADR-003). Null for an expense in the group's own currency, and
   * null for a foreign one written before anybody gave it a rate.
   *
   * Stored on the version since the beginning and only now read back: the pull
   * never asked for the column, so the app could not show a saved expense's
   * rate, could not offer to change it, and could not say what a foreign bill
   * came to in the group's money. All three were the same missing field.
   *
   * Optional rather than `| null` alone, because a row already sitting in a
   * device's mirror was written by a pull that did not select the column: it
   * is `undefined` there until the next sync replaces it, which is a third
   * state from "no rate" and the type should not pretend otherwise.
   */
  fx?: FxRecord | null;
  created_at: string;
  payers: { member_id: MemberId; amount: string }[];
  shares: { member_id: MemberId; amount: string }[];
  /**
   * Which sub-event this spend belongs to (`event-organizer.md`), or null for
   * an untagged expense. Optional for the same reason `fx` is — a row
   * mirrored before this shipped does not carry the column.
   */
  sub_event_id?: string | null;
  /** A vendor deposit with a balance still owing (`event-organizer.md`), and
   *  what/when. `is_deposit` optional for the same reason as `sub_event_id`. */
  is_deposit?: boolean;
  balance_due_minor?: string | null;
  balance_due_date?: string | null;
  /** The time of day the person chose (ISO instant); null on an older expense. */
  occurred_at?: string | null;
  /** "Paid to": who outside the group the money went to; null when unset.
   *  Optional because a row mirrored before it existed does not carry it. */
  payee?: string | null;
  /** "Work expense (to claim)". Optional because a row mirrored before it
   *  existed does not carry it (read as false). */
  reimbursable?: boolean;
}

export interface ExpenseRow {
  id: string;
  group_id: string;
  deleted_at: string | null;
  created_at: string;
  currentVersion: ExpenseVersionRow | null;
  /** Set while this row exists only in the local mutation queue (ADR-005). */
  pending?: boolean;
}

export enum CaptureStatus {
  /** In the inbox, waiting to be assigned to a group. */
  Open = 'open',
  /** Turned into a real expense; kept for the record but out of the inbox. */
  Assigned = 'assigned',
}

/**
 * An expense caught before it has a group (TDR A34).
 *
 * It is personal until it is assigned: owned by one user, synced under that
 * user's own scope rather than any group's, and split among nobody yet. On
 * assignment it becomes an ordinary `expenses` row in the chosen group and this
 * row flips to `assigned`, which is what removes it from the inbox.
 */
export interface CaptureRow {
  id: string;
  owner_user_id: string;
  description: string;
  category: string | null;
  /** A custom tag's {label, icon, tint} snapshot (extends TDR §8); null for a built-in. */
  category_meta: CategoryMeta | null;
  expense_date: string;
  currency: string;
  /** BIGINT arrives as a string from PostgREST — parse, never Number(). */
  amount: string;
  notes: string | null;
  /** Object path in the owner-scoped receipts bucket, or null. */
  photo_path: string | null;
  /** On-device OCR text (A5), kept so assignment can prefill the expense form. */
  raw_text: string | null;
  parsed: Record<string, unknown> | null;
  /** How it was paid: 'cash' | 'credit' | 'debit' | 'forex', or null. */
  payment_method: string | null;
  /** Intended destination group, chosen up front; null means decide later. */
  target_group_id: string | null;
  /** Where the spend happened (A43): a {lat, lng, name} snapshot, or null. */
  location: ExpenseLocation | null;
  status: CaptureStatus;
  assigned_expense_id: string | null;
  assigned_group_id: string | null;
  created_at: string;
  /** True while this row exists only in the local queue (ADR-005). */
  pending?: boolean;
  /**
   * An SMS draft kept on this device only (`lib/smsDraftStore`). It never
   * syncs; every action on it — edit, place, dismiss — is answered locally.
   */
  local?: boolean;
}

export interface SettlementRow {
  id: string;
  group_id: string;
  from_member_id: MemberId;
  to_member_id: MemberId;
  currency: string;
  amount: string;
  method: SettlementMethod;
  status: SettlementStatus;
  note: string | null;
  initiated_at: string;
  confirmed_at: string | null;
  /** The day the money moved (YYYY-MM-DD); missing on rows pulled before the column existed. */
  paid_at?: string | null;
  /** When the payer last reminded the payee to confirm. */
  reminded_at?: string | null;
  allocations?: { expense_id: string; amount: string }[];
  /** True while this row exists only in the local queue (ADR-005). */
  pending?: boolean;
}

/** Who did the thing. Null when the actor has since left the group. */
export interface ActivityActor {
  id: MemberId;
  profile_id: string | null;
  ghost_name: string | null;
  /** `avatar_url` is the photo the feed draws beside the row; absent on older rows. */
  profile: { display_name: string | null; avatar_url?: string | null } | null;
}

export interface ActivityGroup {
  id: string;
  name: string | null;
  cover_emoji: string | null;
  /** Set when the group has been archived — the activity feed shows a badge so a
   *  row from an archived group is recognisable without opening it. Null on a
   *  live group. */
  archived_at: string | null;
  /** The kind of group ('trip', 'home', …), for the feed's Trip filter. Absent
   *  on rows built before it was carried. */
  type?: string | null;
  /** For the feed's tag pill: the event kind, and the member's own tag. */
  event_template?: string | null;
  custom_tag?: string | null;
}

export interface ActivityRow {
  id: string;
  group_id: string;
  actor_member_id: MemberId | null;
  actor?: ActivityActor | null;
  verb: string;
  object_type: string;
  object_id: string | null;
  payload: Record<string, unknown>;
  created_at: string;
}

/**
 * "Ravi", or "You" when it was this person — an activity feed that cannot say
 * who changed an expense is not answering the question it exists for.
 *
 * Matched on profile id rather than member id: the cross-group feed spans
 * groups, and the same person holds a different member id in each one.
 */
/**
 * What the viewer is called to themselves, in the language on screen. A module
 * value because `displayName` and `actorName` are called from well over a
 * hundred places that have no strings in hand; `LanguageProvider` is its one
 * writer.
 */
let youLabel = 'You';
export function setYouLabel(label: string): void {
  youLabel = label;
}
export function getYouLabel(): string {
  return youLabel;
}

export function actorName(
  actor: ActivityActor | null | undefined,
  myProfileId: string | null,
  blocked?: ReadonlySet<string> | null,
  someoneLabel = 'Someone',
): string {
  if (!actor) return someoneLabel;
  if (myProfileId && actor.profile_id === myProfileId) return youLabel;
  // A blocked person is shown as the anonymous ghost everywhere they surface —
  // the feed included — never their real name. Never applied to yourself.
  if (actor.profile_id && blocked?.has(actor.profile_id)) return someoneLabel;
  return actor.profile?.display_name ?? actor.ghost_name ?? someoneLabel;
}

export interface BalanceRow {
  group_id: string;
  member_id: MemberId;
  currency: string;
  balance: string;
}

/**
 * Display name for a member, real or ghost.
 *
 * `blocked` is the set of profile ids the viewer has blocked (device-local, see
 * `data/blocked`). A blocked person is never shown by their real name — they
 * read as the anonymous ghost (`someoneLabel`, the localized `t.misc.someone`)
 * so the block is a genuine change in how they appear, not a cosmetic tag. The
 * viewer is never blocked against themselves, so "You" always wins first. This
 * only touches the label; nothing here reads or moves a balance.
 */
export function displayName(
  member: MemberRow,
  myProfileId?: string | null,
  blocked?: ReadonlySet<string> | null,
  someoneLabel = 'Someone',
): string {
  if (member.profile_id && member.profile_id === myProfileId) return youLabel;
  if (member.profile_id && blocked?.has(member.profile_id)) return someoneLabel;
  const name = (member.profile?.display_name ?? member.ghost_name ?? '')
    // Private-use glyphs (e.g. U+F8FF from iOS contacts) render as junk on Android.
    .replace(/[\uE000-\uF8FF]/g, '')
    .trim();
  // "Guest" is what the server stores before anyone has set a name: not a name to show.
  if (name && name.toLowerCase() !== 'guest') return name;
  const hint = member.invite_email?.split('@')[0]?.trim() || member.invite_phone?.trim();
  return hint || someoneLabel;
}

/**
 * Whether this member is a person the viewer has blocked — used to give them the
 * ghost look (dashed avatar) alongside the ghost name. Only real people (with a
 * profile id) can be blocked; a plain ghost has no cross-group identity to key
 * a block on.
 */
export function isBlockedMember(
  member: Pick<MemberRow, 'profile_id'>,
  blocked?: ReadonlySet<string> | null,
): boolean {
  return Boolean(member.profile_id && blocked?.has(member.profile_id));
}

/** Who has left or been removed. `left_at` is set for both, but a row may carry either. */
export const hasLeft = (member: { left_at?: string | null; removed_at?: string | null }): boolean =>
  Boolean(member.left_at || member.removed_at);

/**
 * The people a NEW bill may be split with. Every default participant list
 * (add, voice, quick add, select-all, bulk assign) comes from here, so nobody
 * who has left is ticked in without anyone choosing it.
 */
export function activeMembers<T extends { left_at?: string | null; removed_at?: string | null }>(
  members: readonly T[] | undefined,
): T[] {
  return (members ?? []).filter((member) => !hasLeft(member));
}

/**
 * Is this member the person holding the phone?
 *
 * Written out as a function because the obvious spelling is wrong, and wrong in
 * a way nothing catches. `member.profile_id === profile?.id` reads perfectly and
 * behaves perfectly — until the profile has not loaded yet. Then `profile?.id`
 * is `undefined`, `profileId` is passed down as `null`, and the comparison
 * matches **the first ghost in the group**, because a ghost is exactly a member
 * with no `profile_id`.
 *
 * That is not an edge case, it is the first second of every cold start, and it
 * is not a harmless one. The dashboard computes its balances from whichever
 * member it decides is you — so for that second the whole ledger was being read
 * from a ghost's point of view, and the hero said "Net payable −₹82,001" with
 * the sign, the colour, the label and every group row agreeing, before flipping
 * to "Net receivable +₹112,807" when the profile arrived. Nothing about the
 * first number looked provisional; it was simply somebody else's balance shown
 * as yours.
 *
 * `captureBulkAssign.AssignMember` warns about the same trap for payers, having
 * hit it from the other direction. This is the shared, safe spelling: no viewer,
 * no match, ever.
 */
export function isViewer(
  member: Pick<MemberRow, 'profile_id'>,
  profileId: string | null | undefined,
): boolean {
  if (!profileId) return false;
  return member.profile_id === profileId;
}

/**
 * Whether a group of this type belongs to Ask Waves' Personal chat. A Family (`home`) or Company
 * space has its own chat and is never read by Personal's (see `lib/ask/scope`).
 */
export const isPersonalScopeGroup = (type: string | null | undefined): boolean =>
  type !== 'home' && type !== 'company';

/**
 * What to call a group that has no name.
 *
 * The people are the group, so they are the label: "You, Priya and Ravi". It
 * beats "Untitled group" for the same reason a photo of your friends beats a
 * filename — you recognise it without reading it.
 */
export function groupLabel(
  group: Pick<GroupRow, 'name' | 'isDemo'> | null | undefined,
  members: readonly MemberRow[] = [],
  myProfileId?: string | null,
): string {
  // The fixture group always reads "Demo group" (localized), never a realistic
  // name or the friends' names — so it cannot pass for the user's own money.
  if (group?.isDemo) return getDemoGroupName();
  const named = group?.name?.trim();
  if (named) return named;

  const others = members
    .filter((member) => !member.left_at)
    .filter((member) => !(member.profile_id && member.profile_id === myProfileId))
    .map((member) => displayName(member, myProfileId));

  if (others.length === 0) return 'New group';
  if (others.length === 1) return `You and ${others[0]}`;
  if (others.length === 2) return `You, ${others[0]} and ${others[1]}`;
  return `You, ${others[0]} and ${others.length - 1} others`;
}

/**
 * A member with no account behind them — somebody a person added by name.
 *
 * Narrowed to the one field it reads, as `isViewer` is, so it can be asked of
 * anything member-shaped rather than only of a full row. This *is* the
 * definition of a ghost, which is why it is the one place in the app allowed to
 * compare `profile_id` against null directly.
 */
export function isGhost(member: Pick<MemberRow, 'profile_id'>): boolean {
  return member.profile_id === null;
}

/**
 * How this person is paid: the rail, and the handle on it.
 *
 * The precedence lives in `@waves/core` (`payableFor`), because the web settle
 * screen has to answer the same question off the same columns and used to
 * answer it differently — reading `vpa ?? default_vpa` alone, so a payee on any
 * rail but UPI looked like somebody who had given no details. This is the thin
 * wrapper that types it against the mobile row.
 */
export function payableAt(member: MemberRow): Payable | null {
  return payableFor(member);
}
