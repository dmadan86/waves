/**
 * sync — the offline queue's other half (ADR-005 / TDR §4).
 *
 * One POST does both directions: it applies the client's queued mutations in
 * the order they were made, then returns everything that has changed in the
 * client's groups since its cursor. Push and pull share a request because they
 * have to share an instant — pulling separately would let a client see its own
 * write land twice, or not at all.
 *
 * Three invariants this function exists to hold:
 *
 *   **Replay is free.** Every mutation is keyed by a client-generated UUID and
 *   recorded in `sync_mutations` with the result it produced. A queue replayed
 *   after a crash gets the original answers back, not a second expense.
 *
 *   **The client never computes money.** Shares are recomputed here from
 *   `split_params` with the same @waves/core the app uses, and a client whose
 *   arithmetic disagrees is rejected with SHARE_MISMATCH rather than believed.
 *
 *   **One bad mutation is not a broken app.** A rejection is reported per
 *   mutation; the rest of the batch still applies, and the client is told
 *   exactly which one failed and why.
 */

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

import {
  adoptUnstampedEdits,
  buildApplyExpenseArgs,
  GUEST_TRIAL_DAYS,
  isTagIcon,
  mergeFields,
  parseSplitParams,
  sanitiseCategoryMeta,
  sanitiseExpenseLocation,
  stampFields,
  unitsEqual,
  validateGroupUnits,
  verifyClientShares,
  type FxRecord,
  type SplitParams,
} from '../_shared/core.js';
import {
  errorResponse,
  HttpError,
  assertSessionLive,
  validReceiptShareUrl,
  json,
  parseMinor,
  personalOnly,
  type AppClients,
  type AppSchema,
} from '../_shared/auth.ts';
import { assertNoAgentMutations } from '../_shared/agent.ts';
import { ownGroupRows } from '../_shared/business.ts';
import { checkCompanyEntry } from '../_shared/companyEntry.ts';
import { applyReconciled, noteLeftOut } from '../_shared/removedMembers.ts';
import { enforceRateLimit } from '../_shared/rateLimit.ts';

type MutationKind =
  | 'expense.create'
  | 'expense.update'
  | 'expense.delete'
  | 'expense.restore'
  | 'settlement.create'
  | 'settlement.transition'
  | 'member.add_ghost'
  | 'group.create'
  | 'group.update'
  // Personal-scope kinds (TDR A34): a capture is owned by one user and its
  // envelope `groupId` carries that user's own id, not a group. Authorised by
  // ownership rather than membership, and recorded with a null group.
  | 'capture.create'
  | 'capture.update'
  | 'capture.delete'
  | 'capture.assign'
  // The user's expense-tag catalog (extends TDR §8): personal like captures, but
  // under its own suffixed scope key so it keeps a separate cursor.
  | 'tag.create'
  | 'tag.update'
  | 'tag.delete'
  // The private personal-finance ledger (A48): personal like captures, under its
  // own suffixed scope. One generic upsert/delete covers all four record kinds.
  | 'personal.upsert'
  | 'personal.delete'
  // Trip plan + budgets (A23) — group-scoped, authorised by membership, so NOT
  // in isPersonalKind below.
  | 'plan_item.create'
  | 'plan_item.update'
  | 'plan_item.delete'
  // Private company entries; RPCs enforce employee/admin permissions.
  | 'company_entry.create'
  | 'company_entry.update'
  | 'company_entry.void'
  | 'company_entry.transition'
  | 'company_member.rate_set'
  | 'company.settings_set'
  | 'company_tag.add'
  | 'company_tags.set'
  | 'company.policies_set'
  | 'company.mileage_rate_set'
  | 'company.distance_unit_set'
  | 'company.reimburse'
  | 'company_member.add'
  | 'company_member.assign'
  | 'company_member.projects_set'
  | 'company_member.employee_id_set'
  | 'company_departments.set'
  | 'company_member.department_set'
  | 'company_attendance.set'
  | 'company_work.set'
  | 'company_work.remove'
  | 'company_calendar.settings_set'
  | 'company_holiday.set'
  | 'company_holiday.remove'
  | 'company_leave.set'
  | 'company_leave.decide'
  | 'company_leave.remove'
  | 'company_leave_type.set'
  | 'company_leave_type.remove'
  | 'company_event.set'
  | 'company_event.remove'
  | 'company_dates.set'
  | 'company_project.set'
  | 'company_pool.post'
  | 'company_wage.pay'
  | 'company_wage.due_pay'
  | 'company.second_approval_set'
  | 'company_vendor.set'
  | 'company_vendor.remove'
  | 'company_vendor_entry.create'
  | 'company_vendor_entry.review'
  | 'company_vendor_entry.void'
  | 'company_vendor_entry.received'
  | 'company_vendor_entry.update'
  | 'company_vendor_entry.dispute'
  | 'company_vendor_entry.reply'
  | 'company_vendor_entry.remind'
  | 'company_client.set'
  | 'company_client.remove'
  | 'company_client_note.add'
  | 'company_inquiry.set'
  | 'company_inquiry.reject'
  | 'company_inquiry.remove'
  | 'company_client.assign'
  | 'company_ticket.set'
  | 'company_ticket.status'
  | 'company_ticket_comment.add'
  | 'company_ticket.remove'
  | 'company_details.set'
  | 'company_vendor_details.set'
  | 'company_vendor_order.set'
  | 'company_vendor_order.status'
  | 'company_doc.save'
  | 'company_doc.status'
  | 'company_doc.convert'
  | 'company_doc.payment'
  | 'company_doc.void'
  // Repeating group expenses are posted by the server generator.
  | 'group_recurring.create'
  | 'group_recurring.update'
  | 'group_income.set'
  | 'group_income.delete'
  | 'member_budget.set'
  | 'member_budget.clear'
  | 'group_budget.set'
  | 'category_budget.set'
  // The trip's shared exchange rate — group-scoped, admin-gated in its RPC.
  | 'group_fx_rate.set'
  | 'pack.install'
  | 'pack.uninstall'
  // One person's pin on one group (see the `group_pins` migration): personal
  // like captures, under its own suffixed scope so it keeps a separate cursor.
  | 'group_pin.set'
  | 'group_pin.clear'
  // One person's mute on one group (see the `group_mutes` migration): a pin's
  // twin, under its own suffixed scope.
  | 'group_mute.set'
  | 'group_mute.clear'
  // Group Photos (A88): the revived trip album. Group-scoped, authorised by the
  // definer RPCs (any member adds/links/unlinks; uploader or admin captions,
  // replaces, deletes; company groups refused).
  | 'trip_photo.add'
  | 'trip_photo.caption'
  | 'trip_photo.link'
  | 'trip_photo.unlink'
  | 'trip_photo.replace'
  | 'trip_photo.delete';

/** What a business may be sent besides its own `company…` commands. */
const BUSINESS_SHARED_KINDS: ReadonlySet<string> = new Set([
  'group.create',
  'group.update',
  'member.add_ghost',
  'group_mute.set',
  'group_mute.clear',
]);

/** The tables a business pull reads: its own records, its people and its activity. */
function isBusinessTable(table: string): boolean {
  return table.startsWith('company_') || table === 'group_members' || table === 'activity_log';
}

/** Refuse anything that is not business work before it reaches the database. */
function assertBusinessMutation(mutation: MutationEnvelope): void {
  const kind = String(mutation.kind);
  if (!/^company[._]/.test(kind) && !BUSINESS_SHARED_KINDS.has(kind)) {
    throw personalOnly(`"${kind.slice(0, 60)}"`);
  }
  if (kind === 'group.create' && mutation.payload?.type !== 'company') {
    throw personalOnly('A group that is not a business');
  }
}

/** True for the kinds whose scope is a user, not a group. */
function isPersonalKind(kind: MutationKind): boolean {
  return (
    kind === 'capture.create' ||
    kind === 'capture.update' ||
    kind === 'capture.delete' ||
    kind === 'capture.assign' ||
    kind === 'tag.create' ||
    kind === 'tag.update' ||
    kind === 'tag.delete' ||
    kind === 'personal.upsert' ||
    kind === 'personal.delete' ||
    kind === 'pack.install' ||
    kind === 'pack.uninstall' ||
    kind === 'group_pin.set' ||
    kind === 'group_pin.clear' ||
    kind === 'group_mute.set' ||
    kind === 'group_mute.clear'
  );
}

/** The personal-scope key for a user's category-tag catalog. Must match the
 *  client's `categoryTagsScope`; unlike captures (bare profile id) it is
 *  suffixed, so the two personal scopes keep separate cursors. */
function categoryTagsScope(profileId: string): string {
  return `${profileId}:category_tags`;
}

/** The personal-scope key for a user's personal-finance ledger (A48). Must match
 *  the client's `personalScope`; suffixed so it keeps its own cursor. */
function personalScope(profileId: string): string {
  return `${profileId}:personal`;
}

/** The personal-scope key for the packs a user has installed. Must match the
 *  client's `packInstallsScope`; suffixed so it keeps its own cursor. */
function packInstallsScope(profileId: string): string {
  return `${profileId}:pack_installs`;
}

/** The personal-scope key for the groups a user has pinned. Must match the
 *  client's `groupPinsScope`; suffixed so it keeps its own cursor. */
function groupPinsScope(profileId: string): string {
  return `${profileId}:group_pins`;
}

/** The personal-scope key for the groups a user has muted. Must match the
 *  client's `groupMutesScope`; suffixed so it keeps its own cursor. */
function groupMutesScope(profileId: string): string {
  return `${profileId}:group_mutes`;
}

interface MutationEnvelope {
  clientMutationId: string;
  kind: MutationKind;
  groupId: string;
  clientCreatedAt: string;
  payload: Record<string, unknown>;
}

/** Columns a member is allowed to set via `group.update` (mirrors client `updateGroup`). */
const GROUP_UPDATABLE_FIELDS = [
  'name',
  'description',
  'type',
  'cover_emoji',
  'photo_path',
  'simplify_debts',
  'default_currency',
  'country_code',
  'archived_at',
  'start_date',
  'end_date',
  'time_zone',
  'remind_daily',
  'remind_morning_at',
  'remind_evening_at',
  // Which event template this group was started from (event-organizer.md);
  // ordinary member-writable, like `type`/`cover_emoji` above it — kept in
  // step with `waves_guard_group_columns`'s allowlist, the same pairing this
  // comment block already warns has drifted before.
  'event_template',
  // The member-typed short tag shown instead of the automatic type tag;
  // paired with `waves_guard_group_columns` in 20261006120000_group_custom_tag.
  'custom_tag',
  // The palette key behind the group's icon; paired with
  // `waves_guard_group_columns` in 20261022120000_group_cover_color.
  'cover_color',
  // The families inside the group (`group/units.ts`); admin-only and
  // shape-checked below, paired with `waves_guard_group_columns` in
  // 20261025100000_group_units.
  'units',
  // 'split' | 'pool' (household Share it); admin-only in the SQL guard, paired
  // with `waves_guard_group_columns` in 20261216090000_group_ledger_mode.
  'ledger_mode',
] as const;

function pick(source: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(source, key)) out[key] = source[key];
  }
  return out;
}

interface SyncRequest {
  deviceId?: string;
  mutations?: MutationEnvelope[];
  cursors?: Record<string, number>;
  /** Row kinds the client can parse beyond the original set; old builds send none. */
  caps?: string[];
}

/** A bigint column as the row carried it (PostgREST sends numbers, a test may send strings), shifted by `by`. */
function shifted(value: unknown, by: bigint): string | number {
  const next = BigInt(String(value ?? 0)) + by;
  return typeof value === 'string' ? next.toString() : Number(next);
}

/**
 * Rows for a client that did not declare `advance_writeoff` (builds 1.3.4 to 1.3.6, which read a balance as
 * recovery - claims on a wage_payment and know no wage-due columns). The same money in kinds they parse:
 *  - an owner's write-off becomes a wage_payment of 0 with the advance "taken back" (recovery = amount): +amount
 *    owed, the advance is cleared, and no cash is shown as handed back;
 *  - a wage_payment that kept wages due (part payment) or paid earlier due moves that difference d =
 *    wage_due - due_paid into claims and gross alike: balance is recovery - claims', so +d is owed, and the wage
 *    base (gross - claims) stays what it was.
 * `advance_writeoff` is declared by the same builds that read the due columns, so one cap covers both.
 * Rows already pulled in another shape are re-sent by the migration that bumps their updated_seq.
 */
export function downlevelEntryRow(row: Record<string, unknown>): Record<string, unknown> {
  if (row.entry_kind === 'advance_writeoff') {
    return {
      ...row,
      entry_kind: 'wage_payment',
      amount: typeof row.amount === 'string' ? '0' : 0,
      direction: null,
      reimbursement_details: null,
      gross_minor: typeof row.amount === 'string' ? '0' : 0,
      claims_minor: typeof row.amount === 'string' ? '0' : 0,
      recovery_minor: row.amount,
    };
  }
  if (row.entry_kind !== 'wage_payment') return row;
  const d = BigInt(String(row.wage_due_minor ?? 0)) - BigInt(String(row.due_paid_minor ?? 0));
  if (d === 0n) return row;
  return {
    ...row,
    gross_minor: shifted(row.gross_minor, -d),
    claims_minor: shifted(row.claims_minor, -d),
    wage_due_minor: null,
    due_paid_minor: null,
  };
}

type Outcome =
  | { clientMutationId: string; status: 'applied'; result?: unknown }
  | { clientMutationId: string; status: 'duplicate'; result?: unknown }
  | { clientMutationId: string; status: 'rejected'; code: string; message: string };

interface SyncChange {
  table: string;
  groupId: string;
  seq: number;
  row: Record<string, unknown>;
}

/** A batch bigger than this is a bug or an attack, not a weekend in a dead zone. */
const MAX_MUTATIONS = 200;
/** Per group, per pull. A client behind by more simply pulls again. */
const MAX_ROWS_PER_TABLE = 500;

const EXPENSE_SELECT = `
  id, group_id, deleted_at, created_at, updated_seq,
  currentVersion:expense_versions!expenses_current_version_id_fkey (
    id, version_no, description, category, category_meta, expense_date, currency, amount,
    split_type, split_params, author_member_id, notes, payment_method, receipt_share_url,
    fx, receipt_id,
    location, created_at,
    sub_event_id, is_deposit, balance_due_minor, balance_due_date,
    occurred_at, payee, reimbursable,
    payers:expense_payers ( member_id, amount ),
    shares:expense_shares ( member_id, amount )
  )
`;

const SETTLEMENT_SELECT = `
  id, group_id, from_member_id, to_member_id, currency, amount, method, status, note,
  initiated_at, confirmed_at, paid_at, reminded_at, updated_seq,
  allocations:settlement_allocations ( expense_id, amount )
`;

/**
 * How many groups one pull works on at a time.
 *
 * Each group fires its child-table reads together, so a wave costs
 * `GROUP_CONCURRENCY × GROUP_TABLES.length` in-flight PostgREST requests. Four
 * keeps that comfortably inside the pooler for a member of many groups while
 * still collapsing the serial walk that used to dominate a first sync.
 */
const GROUP_CONCURRENCY = 4;

/**
 * How many never-synced groups one pull will take on. A fresh phone in 29 groups
 * would otherwise download everything in one response and show nothing until it
 * lands; the rest are picked up by the client's hasMore re-sync, newest first.
 */
const FRESH_GROUPS_PER_PULL = 2 * GROUP_CONCURRENCY;

/**
 * How many times a personal-record write will re-read and re-merge before it
 * gives up and writes the blob whole.
 *
 * Three. Each attempt loses only if another request committed to the *same
 * record* between this one's read and its write, and the loser immediately
 * re-reads, so three misses in a row means two devices are hammering one record
 * in the same instant — which is not the case this is protecting, and is not
 * worth an unbounded loop holding a connection open.
 */
const PERSONAL_MERGE_ATTEMPTS = 3;
const PERSONAL_RECORD_KINDS = [
  'txn',
  'recurring',
  'loan',
  'budget',
  'date',
  'investment',
  'property',
  'tenancy',
  'vehicle',
  'licence',
  'child',
];

/**
 * Every group-scoped table one pull walks, with the shape each is read in.
 *
 * Hoisted out of the loop it used to be declared inside so the reads can be
 * fired as one batch — and so this list is somewhere findable when a table is
 * added, rather than buried mid-function.
 */
const GROUP_TABLES = [
  // profiles is embedded by the explicit FK column: ghost_merges references
  // both group_members and profiles, so PostgREST otherwise sees two
  // group_members↔profiles relationships and refuses to guess.
  // The rail pair travels with the member, not only `default_vpa`: the mirror
  // is what the settle screen reads, and a payee whose handle is a PayID or a
  // Pix key had no handle at all here — `payableAt` looked for
  // `payment_handle`, this pull never fetched it, and the screen said the
  // person had given no details.
  [
    'group_members',
    '*, profile:profiles!profile_id ( id, display_name, avatar_url, default_vpa, payment_rail, payment_handle )',
  ],
  ['expenses', EXPENSE_SELECT],
  ['settlements', SETTLEMENT_SELECT],
  ['activity_log', '*'],
  // Trip plan + budgets (A23). Flat rows, no embeds. Read as the caller, so a
  // co-member's private budget is filtered by RLS and simply not returned.
  ['trip_plan_items', '*'],
  ['trip_member_budgets', '*'],
  // Repeating group expenses. Flat rows; RLS limits them to the group's members.
  ['group_recurring_expenses', '*'],
  // Household income plans (RLS: members only). Deleted plans arrive with deleted_at set.
  ['group_income_plans', '*'],
  // Company employees receive only their own entries, including tombstones.
  // Phase 3 fields travel through these wildcard projections under caller RLS:
  // groups: company_tags, company_industry, company_policies, company_policy_revision, company_default_mileage_rate_minor;
  // group_members: mileage_rate_minor; company_entries: vendor, gstin, invoice_no,
  // gst_rate_bps, gst_amount_minor, distance_km, from_text, to_text,
  // reimbursement_id, reimbursement_details (plus existing rate_minor/calc_mode).
  ['company_entries', '*'],
  ['company_entry_attachments', '*'],
  // Phase 4: sites. Names reach every member who may see the site; the budget lives in an
  // owner-only table so a manager or employee is never sent it.
  ['company_projects', '*'],
  ['company_project_members', '*'],
  ['company_project_budgets', '*'],
  // A wage payment divided across sites; readable exactly where the payment is.
  ['company_wage_splits', '*'],
  // Vendors: owner all, manager the ones they added, a vendor login only itself (RLS, read as the caller).
  ['company_vendors', '*'],
  ['company_vendor_entries', '*'],
  ['company_vendor_entry_attachments', '*'],
  ['company_work_task_attachments', '*'],
  // Details cards. The company's bank + PAN live in their own table whose RLS excludes employees, so an employee's pull never carries them.
  ['company_details', '*'],
  ['company_details_secure', '*'],
  ['company_vendor_details', '*'],
  ['company_vendor_orders', '*'],
  ['company_vendor_order_items', '*'],
  ['company_vendor_order_events', '*'],
  // Estimates and bills: RLS gives an owner all, a manager only the ones they created, others none.
  ['company_documents', '*'],
  // Clients and notes: owner and manager all, an employee only the ones assigned to them (RLS).
  ['company_clients', '*'],
  ['company_client_notes', '*'],
  ['company_inquiries', '*'],
  ['company_client_assignees', '*'],
  // Complaints and their timeline: owner all, a manager their team's, an employee their own (RLS).
  ['company_tickets', '*'],
  ['company_ticket_events', '*'],
  // Attendance marks and daily tasks; RLS gives an employee only their own, a manager their team.
  ['company_attendance', '*'],
  ['company_work_tasks', '*'],
  // Files and links: each row shows to the roles its visibility names (RLS, read as the caller); a vendor login sees none.
  ['company_file_folders', '*'],
  ['company_files', '*'],
  // Calendar: holidays (every member), leave, events and birthdays; RLS filters each to what the caller may see.
  ['company_holidays', '*'],
  ['company_leave', '*'],
  ['company_leave_types', '*'],
  ['company_events', '*'],
  ['company_member_dates', '*'],
  // Private attachments (party-only). Read AS THE CALLER, so the party RLS
  // filters non-parties at the sync boundary — a non-party's response simply
  // omits these rows, and the bytes are never in any row (only a path, itself
  // gated a second time at r2-sign). No restricted path is ever added to
  // SETTLEMENT_SELECT / EXPENSE_SELECT — that would ship the key to everyone.
  ['settlement_proofs', '*'],
  ['expense_attachments', '*'],
  // Expense comment threads — group-visible, read as the caller (is_group_member
  // RLS). Tombstones (deleted_at set) ride the pull so a delete propagates.
  ['expense_comments', '*'],
  // Expense image audit — who added/removed a receipt or attachment. Read AS
  // THE CALLER: a `parties` row is RLS-filtered exactly like the attachment
  // it describes, so a non-party never receives the line. Append-only, no
  // tombstone.
  ['expense_image_events', '*'],
  // Family groups (A87): kids and other dependents (never members), and which
  // one an expense was for. Group-visible, read as the caller (is_group_member
  // RLS); a removed dependent rides the pull as a deleted_at tombstone, a
  // cleared tag as dependent_id null.
  ['group_dependents', '*'],
  ['expense_dependents', '*'],
  // Group Photos (A88): the group's photos and PDFs, and the bills each is on.
  // Group-visible, read as the caller (is_group_member RLS); a delete or an
  // unlink rides the pull as a deleted_at tombstone the mirror filters out.
  ['trip_photos', '*'],
  ['trip_photo_links', '*'],
] as const;

// Only these child tables can be skipped when the group high-water mark is
// unchanged: their updated_seq is stamped by waves_stamp_seq(), which also
// advances groups.updated_seq. Keep this explicit and in sync with the DB
// trigger inventory; tables absent from this set are still polled every sync.
const GROUP_SEQ_STAMPED_TABLES = new Set([
  'group_members',
  'expenses',
  'settlements',
  'activity_log',
  'trip_plan_items',
  'trip_member_budgets',
  'group_recurring_expenses',
  'group_income_plans',
  'company_entries',
  'company_entry_attachments',
  'company_projects',
  'company_project_members',
  'company_project_budgets',
  'company_wage_splits',
  'company_vendors',
  'company_vendor_entries',
  'company_vendor_entry_attachments',
  'company_work_task_attachments',
  'company_details',
  'company_details_secure',
  'company_vendor_details',
  'company_vendor_orders',
  'company_vendor_order_items',
  'company_vendor_order_events',
  'company_documents',
  'company_clients',
  'company_client_notes',
  'company_inquiries',
  'company_client_assignees',
  'company_tickets',
  'company_ticket_events',
  'company_attendance',
  'company_work_tasks',
  'company_file_folders',
  'company_files',
  'company_holidays',
  'company_leave',
  'company_leave_types',
  'company_events',
  'company_member_dates',
  'settlement_proofs',
  'expense_attachments',
  'expense_comments',
  'expense_image_events',
  'group_dependents',
  'expense_dependents',
  'trip_photos',
  'trip_photo_links',
]);

/** One sync request against `app`'s data: personal Waves or Waves Business (see `index.ts` and `business-sync`). */
export async function handleSync(request: Request, app: AppClients): Promise<Response> {
  try {
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Use POST');

    const body = (await request.json()) as SyncRequest;
    const mutations = body.mutations ?? [];
    const cursors = body.cursors ?? {};

    if (mutations.length > MAX_MUTATIONS) {
      throw new HttpError(
        413,
        'BATCH_TOO_LARGE',
        `Send at most ${MAX_MUTATIONS} mutations per request`,
      );
    }

    const caller = app.asCaller(request);
    const service = app.asService();

    const { data: user, error: userError } = await caller.auth.getUser();
    if (userError || !user?.user) {
      throw new HttpError(401, 'NOT_AUTHENTICATED', 'Sign in first');
    }
    const profileId = user.user.id;
    assertNoAgentMutations(request, mutations.length);
    // Independent of the session/rate-limit checks and never throws, so it runs beside them.
    const blockedPromise = twoStepBlocked(caller);
    await assertSessionLive(service, request);

    // A guest's writes stop after the trial (ADR-006 addendum); the pull below
    // still runs, so everything they made stays visible — read-only, not gone.
    // Mirrors GUEST_TRIAL_DAYS in @waves/core, the number the app gates on too.
    const guest = user.user.is_anonymous === true;
    // Waves Business has no guests; the database refuses them too (20270503090000).
    const noGuests = guest && app.schema === 'business';
    const guestExpired =
      guest &&
      Date.now() >=
        new Date(user.user.created_at).getTime() + GUEST_TRIAL_DAYS * 24 * 60 * 60 * 1000;

    // After the identity is known, so a person is counted rather than whatever
    // address they happen to be behind — a café full of users on one NAT is not
    // one abuser.
    await enforceRateLimit(service, request, 'sync', profileId);

    const session = new SyncSession(caller, service, profileId, await blockedPromise, app.schema);
    await session.prefetchSeen(mutations);
    const outcomes: Outcome[] = [];

    for (const mutation of mutations) {
      if (noGuests) {
        outcomes.push({
          clientMutationId: mutation.clientMutationId ?? '',
          status: 'rejected',
          code: 'ACCOUNT_REQUIRED',
          message: 'Sign up to use Waves Business',
        });
        continue;
      }
      if (guestExpired) {
        // Rejected per mutation, not by failing the request: the client keeps
        // the queued write to replay once they sign up, and still gets its pull.
        outcomes.push({
          clientMutationId: mutation.clientMutationId ?? '',
          status: 'rejected',
          code: 'GUEST_TRIAL_EXPIRED',
          message: 'Your guest trial has ended — sign up to keep adding to Waves',
        });
        continue;
      }
      outcomes.push(await session.apply(mutation));
    }

    // Pull every group the client already knows about, plus any it just
    // created — otherwise a group made offline would stay invisible until the
    // next sync.
    //
    // And every group this person is actually in, which is not the same set. A
    // device that has never synced has no cursors to name, and a group somebody
    // else added you to has no cursor either: without this, "read local-first"
    // could never get its first row, and being invited would do nothing until
    // you happened to open the group by link. The membership read runs as the
    // caller, so it can only ever return groups their own RLS already allows.
    const { mine, memberOf } = await memberships(caller, service, profileId);

    const groupIds = new Set<string>([
      ...Object.keys(cursors),
      ...session.touchedGroups,
      ...mine.map((row) => row.group_id),
    ]);
    const {
      changes,
      cursors: nextCursors,
      hasMore,
    } = await pull(
      caller,
      groupIds,
      cursors,
      profileId,
      session.touchedGroups,
      new Set(body.caps ?? []),
      app.schema,
    );
    // Any phone that is not an owner's may still hold detail it can no longer read (an employee
    // moved to another manager, a manager demoted); owners see everyone, so they never purge.
    const managerGroupIds = mine.filter((row) => row.role !== 'admin').map((row) => row.group_id);
    const [companyVisible, calendarVisible] = await Promise.all([
      companyVisibleMembers(caller, managerGroupIds),
      companyCalendarVisible(
        caller,
        mine.map((row) => row.group_id),
      ),
    ]);

    return json({
      outcomes,
      changes,
      cursors: nextCursors,
      hasMore,
      // The groups this person is still in. Leaving or being removed hides a
      // group from the pull (RLS), so the pull alone can never say "it is gone";
      // this list lets a device drop a group an admin removed them from.
      // Read with the service client for this profile only, so a company hidden by two-step is still listed and the
      // phone keeps its cached copy instead of treating the gate as a removal.
      memberOf,
      // Companies this session must verify two-step for before it can read or write them.
      twoStepRequired: [...session.twoStepBlocked.keys()],
      // Company groups only: who this caller may still see. A phone drops cached
      // detail for anyone else (an employee who moved to another manager).
      companyVisible,
      calendarVisible,
      serverTime: new Date().toISOString(),
    });
  } catch (error) {
    return errorResponse(error, { fn: app.schema === 'business' ? 'business-sync' : 'sync' });
  }
}

/**
 * Which groups this person is in. `mine` is what the caller can read (RLS, so a two-step company this session has not
 * verified is absent) and drives the pull and visibility lists; `memberOf` comes from the service client, filtered to
 * this profile, so it still names gated companies and the phone does not drop them.
 */
export async function memberships(
  caller: SupabaseClient,
  service: SupabaseClient,
  profileId: string,
): Promise<{ mine: { group_id: string; role: string }[]; memberOf: string[] }> {
  const [mine, all] = await Promise.all([
    caller.from('group_members').select('group_id, role').is('left_at', null),
    service
      .from('group_members')
      .select('group_id')
      .eq('profile_id', profileId)
      .is('left_at', null),
  ]);
  if (mine.error) throw new HttpError(500, 'PULL_FAILED', `memberships: ${mine.error.message}`);
  if (all.error) throw new HttpError(500, 'PULL_FAILED', `memberships: ${all.error.message}`);
  return {
    mine: (mine.data ?? []) as { group_id: string; role: string }[],
    memberOf: [...new Set(((all.data ?? []) as { group_id: string }[]).map((row) => row.group_id))],
  };
}

/** Two-step companies (id → name) this session has not verified. RLS is the real gate; this names the refusal. */
export async function twoStepBlocked(caller: SupabaseClient): Promise<Map<string, string>> {
  const { data, error } = await caller.rpc('waves_two_step_status');
  if (error || !data) return new Map();
  const status = data as {
    sessionVerified?: boolean;
    requiring?: { groupId: string; name: string }[];
  };
  if (status.sessionVerified) return new Map();
  return new Map((status.requiring ?? []).map((row) => [row.groupId, row.name]));
}

/**
 * Applies one batch, remembering per-group membership so a hundred mutations in
 * one group cost one membership lookup rather than a hundred.
 */
export class SyncSession {
  readonly touchedGroups = new Set<string>();
  private readonly memberIds = new Map<string, string | null>();
  /** Scopes where a mutation hit an unclassified error this request: later ones wait, to keep order. */
  private readonly failedScopes = new Set<string>();
  /** Idempotency rows for the whole batch in one read; null means look each one up. */
  private seenCache: Map<string, { result: unknown; profile_id: string }> | null = null;

  constructor(
    private readonly caller: SupabaseClient,
    private readonly service: SupabaseClient,
    private readonly profileId: string,
    readonly twoStepBlocked: ReadonlyMap<string, string> = new Map(),
    private readonly app: AppSchema = 'public',
  ) {}

  async prefetchSeen(mutations: readonly MutationEnvelope[]): Promise<void> {
    const ids = [...new Set(mutations.map((m) => m.clientMutationId).filter(Boolean))];
    if (ids.length === 0) return;
    const cache = new Map<string, { result: unknown; profile_id: string }>();
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await this.service
        .from('sync_mutations')
        .select('client_mutation_id, result, profile_id')
        .in('client_mutation_id', ids.slice(i, i + 100));
      if (error) return; // fall back to one lookup per mutation
      for (const row of data ?? []) cache.set(row.client_mutation_id as string, row);
    }
    this.seenCache = cache;
  }

  /** A per-mutation answer the phone keeps queued and retries quietly (RATE_LIMITED is the transient code every build knows). */
  private transient(clientMutationId: string): Outcome {
    return {
      clientMutationId,
      status: 'rejected',
      code: 'RATE_LIMITED',
      message: 'Waves is busy. This will go through shortly.',
    };
  }

  async apply(mutation: MutationEnvelope): Promise<Outcome> {
    const { clientMutationId } = mutation;
    if (!clientMutationId) {
      return {
        clientMutationId: '',
        status: 'rejected',
        code: 'VALIDATION_FAILED',
        message: 'Every mutation needs a clientMutationId',
      };
    }

    const personal = isPersonalKind(mutation.kind);

    // Replay: return exactly what the first attempt produced.
    const seen = this.seenCache
      ? this.seenCache.get(clientMutationId)
      : (
          await this.service
            .from('sync_mutations')
            .select('result, profile_id')
            .eq('client_mutation_id', clientMutationId)
            .maybeSingle()
        ).data;
    // Another profile's id: refuse without echoing their stored result.
    if (seen && seen.profile_id !== this.profileId) {
      return {
        clientMutationId,
        status: 'rejected',
        code: 'MUTATION_ID_CONFLICT',
        message: 'That clientMutationId is already in use',
      };
    }
    if (seen) {
      if (!personal) this.touchedGroups.add(mutation.groupId);
      return { clientMutationId, status: 'duplicate', result: seen.result };
    }

    const scope = personal ? '' : mutation.groupId;
    if (this.failedScopes.has(scope)) return this.transient(clientMutationId);

    const blockedName = personal ? undefined : this.twoStepBlocked.get(mutation.groupId);
    if (blockedName !== undefined) {
      // Kept in the phone's queue (a transient refusal) and replayed once this device verifies.
      await this.recordRefusal(mutation, 'TWO_STEP_REQUIRED', null);
      return {
        clientMutationId,
        status: 'rejected',
        code: 'TWO_STEP_REQUIRED',
        message: `Verify two-step to keep working in ${blockedName}. If you do not see it, update Waves.`,
      };
    }

    try {
      const result = await this.dispatch(mutation);
      // A capture's scope is the owner, not a group — it must not join the group
      // pull set, and its `groups` FK on the idempotency row would be violated.
      if (!personal) this.touchedGroups.add(mutation.groupId);

      // Recorded after the fact: if the write succeeded but this insert fails,
      // the mutation's own idempotency key (on expense_versions, settlements,
      // or the row's primary key) still stops a replay from acting twice.
      await this.service.from('sync_mutations').insert({
        client_mutation_id: clientMutationId,
        profile_id: this.profileId,
        group_id: personal ? null : mutation.groupId,
        kind: mutation.kind,
        result: result ?? {},
      });
      this.seenCache?.set(clientMutationId, { result: result ?? {}, profile_id: this.profileId });

      return { clientMutationId, status: 'applied', result };
    } catch (error) {
      // Only deterministic client errors belong in the permanent rejection queue.
      // Anything else (timeout, 5xx, an overlapping replay's unique key) is transient: answer
      // for this mutation alone so one bad row never fails the batch, the other groups or the pull.
      const db = error as { code?: string; message?: string } | null;
      const deterministic =
        error instanceof HttpError
          ? error.status < 500
          : RAISED_CODE.test(db?.message ?? '') || (isFinal(db?.code) && db?.code !== '23505');
      if (!deterministic) {
        this.failedScopes.add(scope);
        console.error('sync: transient mutation error', {
          kind: mutation.kind,
          status: error instanceof HttpError ? error.status : undefined,
          sqlstate: db?.code,
        });
        return this.transient(clientMutationId);
      }
      const { code, message } = classify(error);
      await this.recordRefusal(mutation, code, error);
      return { clientMutationId, status: 'rejected', code, message };
    }
  }

  /**
   * sync_mutations only remembers successes, so a refusal used to leave no trace.
   * Kind, code and SQLSTATE only: never the payload or the database's message,
   * which can quote a name or an amount. Best-effort; it must never turn a
   * refusal into a failure.
   */
  private async recordRefusal(
    mutation: MutationEnvelope,
    code: string,
    error: unknown,
  ): Promise<void> {
    const sqlstate = (error as { code?: unknown } | null)?.code;
    try {
      await this.service.from('sync_refusals').insert({
        profile_id: this.profileId,
        group_id: isPersonalKind(mutation.kind) ? null : mutation.groupId,
        kind: mutation.kind,
        code,
        sqlstate: typeof sqlstate === 'string' && /^[0-9A-Z]{5}$/.test(sqlstate) ? sqlstate : null,
      });
    } catch {
      /* diagnostics only */
    }
  }

  /** Null when the caller is not in the group. RLS is still the real gate. */
  private async memberId(groupId: string): Promise<string | null> {
    const cached = this.memberIds.get(groupId);
    if (cached !== undefined) return cached;

    const { data, error } = await this.caller.rpc('waves_my_member_id', { p_group_id: groupId });
    if (error) throw lookupFailed(error);
    const memberId = (data as string | null) ?? null;
    this.memberIds.set(groupId, memberId);
    return memberId;
  }

  private async requireMemberId(groupId: string): Promise<string> {
    const memberId = await this.memberId(groupId);
    if (!memberId) throw new HttpError(403, 'NOT_A_MEMBER', 'You are not a member of this group');
    return memberId;
  }

  /** `groups.units` as it may be stored: admin-written, every id a member here. */
  private async validatedUnits(groupId: string, raw: unknown): Promise<unknown> {
    const me = await this.requireMemberId(groupId);
    const { data, error } = await this.caller
      .from('group_members')
      .select('id, role')
      .eq('group_id', groupId);
    if (error) throw lookupFailed(error);
    const rows = (data ?? []) as { id: string; role: string }[];
    if (rows.find((row) => row.id === me)?.role !== 'admin') {
      throw new HttpError(403, 'NOT_AN_ADMIN', 'Only an admin changes the families');
    }
    const verdict = validateGroupUnits(raw, new Set(rows.map((row) => row.id)));
    if (!verdict.ok) throw new HttpError(400, 'VALIDATION_FAILED', verdict.reason);
    return verdict.units;
  }

  /**
   * Write a `units` patch only when the current DB units match `base`.
   *
   * Reads the current `groups.units` and `updated_seq`, compares using
   * `unitsEqual` (key-order-insensitive; null and {} are equal).
   *
   * If the content matches → update with `.eq('updated_seq', readSeq)` so that
   * a concurrent writer who won the race (but didn't change units either) will
   * also succeed, while a writer who changed units will trigger a re-read.
   *
   * If the conditional write touches zero rows a concurrent write landed
   * between our read and our write. Re-read once: if units still match base,
   * write again (the other writer only changed something else, e.g. the name);
   * if units differ → genuine conflict.
   */
  private async guardedUnitsWrite(
    groupId: string,
    patch: Record<string, unknown>,
    base: Record<string, unknown> | null,
  ): Promise<{ ok: boolean }> {
    const read = async () => {
      const { data, error } = await this.caller
        .from('groups')
        .select('units, updated_seq')
        .eq('id', groupId)
        .maybeSingle();
      if (error) throw lookupFailed(error);
      return data as { units: unknown; updated_seq: unknown } | null;
    };

    const tryWrite = async (readSeq: unknown) => {
      const { data, error } = await this.caller
        .from('groups')
        .update(patch)
        .eq('id', groupId)
        .eq('updated_seq', readSeq as string)
        .select('id');
      if (error) throw dbRefusal(error);
      return (data?.length ?? 0) > 0;
    };

    // Lost races (another write between read and update) are retried; only a
    // different families map is a conflict. Constant churn is a transient error.
    for (let attempt = 0; attempt < 5; attempt++) {
      const row = await read();
      const current = (row?.units ?? null) as Record<string, unknown> | null;
      if (!unitsEqual(current, base)) return { ok: false };
      if (await tryWrite(row?.updated_seq ?? 0)) return { ok: true };
    }
    throw new HttpError(503, 'BUSY', 'The group is changing too fast; try again.');
  }

  private async dispatch(mutation: MutationEnvelope): Promise<unknown> {
    if (this.app === 'business') assertBusinessMutation(mutation);
    switch (mutation.kind) {
      case 'expense.create':
      case 'expense.update':
        return await this.writeExpense(mutation);
      case 'expense.delete':
        return await this.rpcAsCaller('waves_delete_expense', {
          p_expense_id: requireString(mutation.payload.expenseId, 'expenseId'),
        });
      case 'expense.restore':
        return await this.rpcAsCaller('waves_restore_expense', {
          p_expense_id: requireString(mutation.payload.expenseId, 'expenseId'),
        });
      case 'settlement.create':
        return await this.createSettlement(mutation);
      case 'settlement.transition': {
        // `to` is the target status. Absent on mutations queued by older builds,
        // which only ever meant confirm.
        const settlementId = requireString(mutation.payload.settlementId, 'settlementId');
        const to = (mutation.payload.to as string | undefined) ?? 'confirmed';
        if (to === 'cancelled')
          return await this.rpcAsCaller('waves_cancel_settlement', {
            p_settlement_id: settlementId,
          });
        if (to === 'disputed')
          return await this.rpcAsCaller('waves_dispute_settlement', {
            p_settlement_id: settlementId,
            p_reason: (mutation.payload.reason as string | undefined) ?? null,
          });
        // Anything other than the three known targets is a client the server
        // does not speak the same vocabulary as — reject it rather than silently
        // confirming, which would leave the client recording a different state.
        if (to !== 'confirmed')
          throw new HttpError(
            400,
            'INVALID_TRANSITION',
            `Unsupported settlement transition target: ${to}`,
          );
        return await this.rpcAsCaller('waves_confirm_settlement', {
          p_settlement_id: settlementId,
        });
      }
      case 'member.add_ghost':
        return await this.rpcAsCaller('waves_add_ghost_member', {
          p_group_id: mutation.groupId,
          p_name: requireString(mutation.payload.name, 'name'),
          p_member_id: (mutation.payload.memberId as string | undefined) ?? null,
          // An address is the whole point of adding somebody from your contacts
          // — it is what lets them claim their share later (ADR-006). This case
          // dropped it, so the same person added offline and online became two
          // different rows.
          p_email: (mutation.payload.email as string | undefined) ?? null,
          p_phone: (mutation.payload.phone as string | undefined) ?? null,
          // Only when the client named an account (a member cloned from another
          // group): the argument exists from 20261023110000_add_member_by_profile
          // on, and leaving it out keeps every other add working against a
          // database that has not had that migration yet.
          ...(typeof mutation.payload.profileId === 'string'
            ? { p_profile_id: mutation.payload.profileId }
            : {}),
        });
      case 'group.create':
        return await this.rpcAsCaller('waves_create_group', {
          // A group does not need a name — one with none is labelled by who is
          // in it, which is what `new-group.tsx` sends ("Blank is fine") and
          // what `waves_create_group` accepts. Requiring it here refused that
          // create for good: the group never reached the server, so it never
          // came back through the mirror either, and the phone showed "Group
          // not found" for the group it had just made, with a red refusal in
          // the header and no way to tell why.
          p_name: optionalString(mutation.payload.name, 'name'),
          p_type: (mutation.payload.type as string | undefined) ?? 'other',
          p_currency: (mutation.payload.currency as string | undefined) ?? 'INR',
          p_emoji: (mutation.payload.emoji as string | undefined) ?? null,
          p_simplify: mutation.payload.simplify !== false,
          // The client already chose this id and its queued expenses reference it.
          p_group_id: mutation.groupId,
          p_photo_path: (mutation.payload.photoPath as string | undefined) ?? null,
          // And the creator's membership id, so an IOU expense queued in the same
          // breath names a member that will exist with this exact id (A34-style
          // offline group creation). Absent, the RPC mints one as before.
          p_creator_member_id: (mutation.payload.creatorMemberId as string | undefined) ?? null,
          // Which country the group is in decides which payment rails it is
          // offered (ADR-012). Dropped here, a group created offline came back
          // with no rails and no way to settle on one.
          p_country: (mutation.payload.country as string | undefined) ?? null,
          p_company_default_daily_rate_minor:
            mutation.payload.companyDefaultDailyRateMinor == null
              ? null
              : requireString(
                  mutation.payload.companyDefaultDailyRateMinor,
                  'companyDefaultDailyRateMinor',
                ),
        });
      case 'group.update': {
        await this.requireMemberId(mutation.groupId);
        // Whitelist the columns a member may set. RLS scopes the row, not the
        // columns, and PostgREST grants UPDATE on every column of `groups` to
        // `authenticated` — so spreading the raw payload let a member write any
        // column (e.g. poison `updated_seq` and break every member's sync).
        // These are exactly the fields `updateGroup` in the client sends.
        const patch = pick(mutation.payload, GROUP_UPDATABLE_FIELDS);
        if (Object.keys(patch).length === 0) {
          throw new HttpError(400, 'VALIDATION_FAILED', 'No updatable fields in payload');
        }
        // The same reading of a name that `group.create` uses. Clearing one is
        // an ordinary thing to do — the group goes back to being labelled by
        // who is in it — and it has to reach the column as NULL, because ''
        // renders as nothing everywhere instead of falling back to the members.
        // The app's own rename screen already trims, but `/sync` is a boundary:
        // one column normalised on the way in and trusted on the way past is
        // how the two ends drift apart. Only when the key is actually there, so
        // a patch that never mentioned the name is untouched.
        if ('name' in patch) patch.name = optionalString(patch.name, 'name');
        // The description reads the same way, and for the same reason: clearing
        // it has to reach the column as NULL, because '' is a blank line in
        // every reader rather than an absent one. The length is not checked
        // here — the column's CHECK is the boundary for that, and a second
        // number in a second place is the drift this file has been bitten by
        // before (see GROUP_UPDATABLE_FIELDS vs the guard trigger).
        if ('description' in patch)
          patch.description = optionalString(patch.description, 'description');
        // Same reading for the tag: cleared means NULL, never '' (the column's
        // CHECK refuses a blank one and enforces the 24-character cap).
        if ('custom_tag' in patch)
          patch.custom_tag = optionalString(patch.custom_tag, 'custom_tag');
        // The icon colour is a palette key, lowercase letters; cleared means
        // NULL. The column's CHECK enforces the shape, this just normalises.
        if ('cover_color' in patch) {
          const key = optionalString(patch.cover_color, 'cover_color');
          patch.cover_color = key === null ? null : key.toLowerCase();
        }
        // Split / Share: a known value only; the column CHECK repeats it and the
        // SQL guard makes it admin-only.
        if ('ledger_mode' in patch && patch.ledger_mode !== 'split' && patch.ledger_mode !== 'pool')
          throw new HttpError(400, 'VALIDATION_FAILED', 'ledger_mode must be split or pool');
        // The families: only an admin arranges them, and the map must name
        // only this group's members (one family each), with a head who is in
        // it. The SQL guard repeats the admin gate for direct PostgREST
        // writers; the shape is this boundary's job.
        if ('units' in patch) {
          patch.units = await this.validatedUnits(mutation.groupId, patch.units);
          // Content guard: when the mobile client sends the units map it was
          // editing FROM (baseUnits), compare it to the current DB value.
          // Two admins concurrently editing families are detected by content
          // difference, not by the seq counter — so an unrelated rename (seq
          // bumps, units unchanged) does not block a families edit, and two
          // consecutive edits by the same admin chain correctly because each
          // base is the previous optimistic result.
          // Absent baseUnits means an older build — let it through unchanged.
          const baseUnits = mutation.payload.baseUnits;
          if (baseUnits !== undefined) {
            const writeResult = await this.guardedUnitsWrite(
              mutation.groupId,
              patch,
              baseUnits as Record<string, unknown> | null,
            );
            if (!writeResult.ok) {
              throw new HttpError(
                409,
                'UNITS_CONFLICT',
                'The families were changed by someone else. Reload and try again.',
              );
            }
            return { groupId: mutation.groupId };
          }
        }
        const { error } = await this.caller.from('groups').update(patch).eq('id', mutation.groupId);
        if (error) throw dbRefusal(error);
        return { groupId: mutation.groupId };
      }
      case 'capture.create':
        return await this.createCapture(mutation);
      case 'capture.update':
        return await this.updateCapture(mutation);
      case 'capture.delete':
        return await this.deleteCapture(mutation);
      case 'capture.assign':
        return await this.assignCapture(mutation);
      case 'tag.create':
      case 'tag.update':
        return await this.upsertTag(mutation);
      case 'tag.delete':
        return await this.deleteTag(mutation);
      case 'pack.install':
        return await this.installPack(mutation);
      case 'pack.uninstall':
        return await this.uninstallPack(mutation);
      case 'group_pin.set':
        return await this.setGroupPin(mutation);
      case 'group_pin.clear':
        return await this.clearGroupPin(mutation);
      case 'group_mute.set':
        return await this.setGroupMute(mutation);
      case 'group_mute.clear':
        return await this.clearGroupMute(mutation);
      // Family groups (A87): labels only. Each RPC decides who may (admin, self,
      // whoever added the kid) and refuses outside a Family group.
      case 'member.relationship_set':
        return await this.rpcAsCaller('waves_set_member_relationship', {
          p_group_id: mutation.groupId,
          p_member_id: companyUuid(mutation.payload.memberId, 'memberId'),
          p_relationship: optionalString(mutation.payload.relationship, 'relationship'),
        });
      case 'dependent.set':
        return await this.rpcAsCaller('waves_group_dependent_set', {
          p_group_id: mutation.groupId,
          p_id: companyUuid(mutation.payload.id, 'id'),
          p_name: requireString(mutation.payload.name, 'name'),
          p_relationship: requireString(mutation.payload.relationship, 'relationship'),
          p_birth_year: dependentBirthYear(mutation.payload.birthYear),
        });
      case 'dependent.remove':
        return await this.rpcAsCaller('waves_group_dependent_remove', {
          p_group_id: mutation.groupId,
          p_id: companyUuid(mutation.payload.id, 'id'),
        });
      case 'expense.dependent_set':
        return await this.rpcAsCaller('waves_expense_dependent_set', {
          p_group_id: mutation.groupId,
          p_expense_id: companyUuid(mutation.payload.expenseId, 'expenseId'),
          p_dependent_id: companyUuid(mutation.payload.dependentId ?? null, 'dependentId', true),
        });
      // Group Photos (A88). The bytes were already PUT to the `trip-photos`
      // bucket through r2-sign; these record and change the row. Who may do
      // what is decided in the RPCs; client-chosen ids make a replay a no-op.
      case 'trip_photo.add':
        return await this.rpcAsCaller('waves_add_trip_photo', {
          p_group_id: mutation.groupId,
          p_storage_path: requireString(mutation.payload.storagePath, 'storagePath'),
          p_photo_id: companyUuid(mutation.payload.photoId, 'photoId'),
          p_expense_id: companyUuid(mutation.payload.expenseId ?? null, 'expenseId', true),
          p_day: tripPhotoDay(mutation.payload.day),
          p_caption: optionalString(mutation.payload.caption, 'caption'),
          p_content_type: tripPhotoContentType(mutation.payload.contentType),
        });
      case 'trip_photo.caption':
        return await this.rpcAsCaller('waves_set_trip_photo_caption', {
          p_photo_id: companyUuid(mutation.payload.photoId, 'photoId'),
          p_caption: optionalString(mutation.payload.caption, 'caption'),
        });
      case 'trip_photo.link':
        return await this.rpcAsCaller('waves_link_trip_photo', {
          p_photo_id: companyUuid(mutation.payload.photoId, 'photoId'),
          p_expense_id: companyUuid(mutation.payload.expenseId, 'expenseId'),
        });
      case 'trip_photo.unlink':
        return await this.rpcAsCaller('waves_unlink_trip_photo', {
          p_photo_id: companyUuid(mutation.payload.photoId, 'photoId'),
          p_expense_id: companyUuid(mutation.payload.expenseId, 'expenseId'),
        });
      case 'trip_photo.replace':
        return await this.rpcAsCaller('waves_replace_trip_photo_image', {
          p_photo_id: companyUuid(mutation.payload.photoId, 'photoId'),
          p_new_path: requireString(mutation.payload.storagePath, 'storagePath'),
          p_content_type: tripPhotoContentType(mutation.payload.contentType),
        });
      case 'trip_photo.delete':
        return await this.rpcAsCaller('waves_remove_trip_photo', {
          p_photo_id: companyUuid(mutation.payload.photoId, 'photoId'),
        });
      case 'personal.upsert':
        return await this.upsertPersonal(mutation);
      case 'personal.delete':
        return await this.deletePersonal(mutation);
      case 'plan_item.create':
        return await this.rpcAsCaller('waves_add_plan_item', {
          p_group_id: mutation.groupId,
          p_day: requireString(mutation.payload.day, 'day'),
          p_title: requireString(mutation.payload.title, 'title'),
          p_starts_at: (mutation.payload.startsAt as string | undefined) ?? null,
          p_note: (mutation.payload.note as string | undefined) ?? null,
          p_category: (mutation.payload.category as string | undefined) ?? null,
          p_planned_minor: (mutation.payload.plannedMinor as string | undefined) ?? null,
          p_currency: (mutation.payload.currency as string | undefined) ?? null,
          // Client-chosen id: the RPC's replay guard dedupes on it.
          p_item_id: requireString(mutation.payload.itemId, 'itemId'),
        });
      case 'plan_item.update':
        return await this.rpcAsCaller('waves_update_plan_item', {
          p_item_id: requireString(mutation.payload.itemId, 'itemId'),
          // NULL means "leave alone"; p_clear (below) is how a field is emptied.
          p_day: (mutation.payload.day as string | undefined) ?? null,
          p_starts_at: (mutation.payload.startsAt as string | undefined) ?? null,
          p_title: (mutation.payload.title as string | undefined) ?? null,
          p_note: (mutation.payload.note as string | undefined) ?? null,
          p_category: (mutation.payload.category as string | undefined) ?? null,
          p_planned_minor: (mutation.payload.plannedMinor as string | undefined) ?? null,
          p_done: (mutation.payload.done as boolean | undefined) ?? null,
          p_expense_id: (mutation.payload.expenseId as string | undefined) ?? null,
          p_clear: (mutation.payload.clear as string[] | undefined) ?? [],
        });
      case 'plan_item.delete':
        return await this.rpcAsCaller('waves_remove_plan_item', {
          p_item_id: requireString(mutation.payload.itemId, 'itemId'),
        });
      case 'company_entry.create':
        return await this.rpcAsCaller('waves_company_entry_create', {
          p_group_id: mutation.groupId,
          p_entry_id: requireString(mutation.payload.entryId, 'entryId'),
          // A company-paid entry has no employee: memberId is null exactly when data.paidByCompany is true.
          p_member_id: companyPaidMemberId(mutation.payload),
          p_entry_kind: requireString(mutation.payload.entryKind, 'entryKind'),
          p_data: checkedCompanyEntry(
            requireString(mutation.payload.entryKind, 'entryKind'),
            companyData(mutation.payload.data),
            true,
          ),
        });
      case 'company_entry.update':
        return await this.rpcAsCaller('waves_company_entry_update', {
          p_entry_id: requireString(mutation.payload.entryId, 'entryId'),
          p_patch: checkedCompanyEntry('', companyData(mutation.payload.patch), false),
        });
      case 'company_entry.void':
        return await this.rpcAsCaller('waves_company_entry_void', {
          p_entry_id: requireString(mutation.payload.entryId, 'entryId'),
          p_reason: optionalText(mutation.payload.reason, 'reason'),
        });
      case 'company_entry.transition':
        return await this.rpcAsCaller('waves_company_entry_transition', {
          p_entry_id: requireString(mutation.payload.entryId, 'entryId'),
          p_to: requireString(mutation.payload.to, 'to'),
          p_note: optionalText(mutation.payload.note, 'note'),
          p_expected_version: requireInteger(mutation.payload.expectedVersion, 'expectedVersion'),
        });
      case 'company.settings_set':
        if (typeof mutation.payload.approvalsEnabled !== 'boolean') {
          throw new HttpError(400, 'VALIDATION_FAILED', 'approvalsEnabled must be boolean');
        }
        return await this.rpcAsCaller('waves_company_settings_set', {
          p_group_id: mutation.groupId,
          p_default_daily_rate_minor: nullableString(
            mutation.payload.defaultDailyRateMinor,
            'defaultDailyRateMinor',
          ),
          p_approvals_enabled: mutation.payload.approvalsEnabled,
        });
      case 'company_tag.add': {
        const tag = companyTag(mutation.payload, false);
        return await this.rpcAsCaller('waves_company_tag_add', {
          p_group_id: mutation.groupId,
          p_key: tag.key,
          p_label: tag.label,
          p_unit: tag.unit ?? null,
        });
      }
      case 'company_tags.set': {
        const tags = mutation.payload.tags;
        const industry = mutation.payload.industry;
        if (
          !Array.isArray(tags) ||
          tags.length > 50 ||
          (industry !== null &&
            !['construction', 'transport', 'field_sales'].includes(industry as string))
        )
          companyInvalid('tags');
        const validated = (tags as unknown[]).map((tag) => companyTag(tag, true));
        if (new Set(validated.map((tag) => tag.key)).size !== validated.length)
          companyInvalid('tags');
        return await this.rpcAsCaller('waves_company_tags_set', {
          p_group_id: mutation.groupId,
          p_tags: validated,
          p_industry: industry,
        });
      }
      case 'company.policies_set':
        return await this.rpcAsCaller('waves_company_policies_set', {
          p_group_id: mutation.groupId,
          p_policies: companyPolicies(mutation.payload.policies),
          p_expected_revision: companyNonnegativeInteger(
            mutation.payload.expectedRevision,
            'expectedRevision',
          ),
        });
      case 'company.mileage_rate_set':
        return await this.rpcAsCaller('waves_company_mileage_rate_set', {
          p_group_id: mutation.groupId,
          p_member_id: companyUuid(mutation.payload.memberId, 'memberId', true),
          p_rate_minor: companyDecimal(mutation.payload.rateMinor, 'rateMinor', true),
        });
      case 'company.distance_unit_set': {
        const unit = mutation.payload.unit;
        if (unit !== 'km' && unit !== 'mi') companyInvalid('unit');
        return await this.rpcAsCaller('waves_company_distance_unit_set', {
          p_group_id: mutation.groupId,
          p_unit: unit,
        });
      }
      case 'company.reimburse':
        return await this.rpcAsCaller('waves_company_reimburse', {
          p_group_id: mutation.groupId,
          p_reimbursement_id: companyUuid(mutation.payload.reimbursementId, 'reimbursementId'),
          p_member_id: companyUuid(mutation.payload.memberId, 'memberId'),
          p_claims: companySelection(mutation.payload.claims, 'claims', true),
          p_adjustments: companySelection(mutation.payload.adjustments, 'adjustments', false),
          p_cutoff: companyDate(mutation.payload.cutoff, 'cutoff'),
          p_paid_on: companyDate(mutation.payload.paidOn, 'paidOn'),
          p_expected_amount_minor: companyDecimal(
            mutation.payload.expectedAmountMinor,
            'expectedAmountMinor',
          ),
          p_note: optionalText(mutation.payload.note, 'note'),
        });
      case 'company_member.add':
        return await this.rpcAsCaller('waves_company_member_add', {
          p_group_id: mutation.groupId,
          p_member_id: companyUuid(mutation.payload.memberId, 'memberId'),
          p_data: companyMemberData(mutation.payload),
        });
      case 'company_member.assign':
        return await this.rpcAsCaller('waves_company_member_assign', {
          p_member_id: companyUuid(mutation.payload.memberId, 'memberId'),
          p_manager_id: companyUuid(mutation.payload.managerId, 'managerId', true),
          p_reason: companyReason(mutation.payload.reason, 'reason', false),
        });
      case 'company_member.employee_id_set':
        return await this.rpcAsCaller('waves_company_employee_id_set', {
          p_group_id: mutation.groupId,
          p_member_id: companyUuid(mutation.payload.memberId, 'memberId'),
          p_employee_id: optionalText(mutation.payload.employeeId, 'employeeId'),
        });
      case 'company_departments.set': {
        const list = mutation.payload.departments;
        if (!Array.isArray(list) || list.length > 30) companyInvalid('departments');
        const departments = (list as unknown[]).map((d) => {
          const r = d as { id?: unknown; name?: unknown };
          return {
            id: companyUuid(r?.id, 'departments'),
            name: companyReason(r?.name, 'departments', true),
          };
        });
        return await this.rpcAsCaller('waves_company_departments_set', {
          p_group_id: mutation.groupId,
          p_departments: departments,
        });
      }
      case 'company_member.department_set':
        return await this.rpcAsCaller('waves_company_department_set', {
          p_group_id: mutation.groupId,
          p_member_id: companyUuid(mutation.payload.memberId, 'memberId'),
          p_department_id: companyUuid(mutation.payload.departmentId ?? null, 'departmentId', true),
        });
      case 'company_attendance.set': {
        const status = mutation.payload.status;
        if (status !== null && status !== 'present' && status !== 'half' && status !== 'absent')
          companyInvalid('status');
        return await this.rpcAsCaller('waves_company_attendance_set', {
          p_group_id: mutation.groupId,
          p_member_id: companyUuid(mutation.payload.memberId, 'memberId'),
          p_day: companyDate(mutation.payload.day, 'day'),
          p_status: status,
          p_note: companyReason(mutation.payload.note, 'note', false),
          // Older phones send no hours: omitted so the saved hours are kept.
          ...companyOptionalNumber(mutation.payload.hours, 'hours', 2, 'p_hours'),
          ...companyOptionalNumber(mutation.payload.otHours, 'otHours', 2, 'p_ot_hours'),
        });
      }
      case 'company_work.set': {
        const status = mutation.payload.status;
        if (status !== 'todo' && status !== 'doing' && status !== 'done' && status !== 'blocked')
          companyInvalid('status');
        // priority is its own call (the writer's overloads can't take another optional); absent (an older client) keeps the saved one.
        const priority = mutation.payload.priority;
        if (
          priority !== undefined &&
          priority !== 'normal' &&
          priority !== 'urgent' &&
          priority !== 'very_urgent'
        )
          companyInvalid('priority');
        // helpers are their own call too; absent (an older client) keeps the saved list. Validated here before any write.
        const helpers =
          mutation.payload.helperIds === undefined
            ? undefined
            : companyUuidList(mutation.payload.helperIds, 'helperIds');
        if (helpers && (helpers.length > 5 || new Set(helpers).size !== helpers.length))
          companyInvalid('helperIds');
        const written = await this.rpcAsCaller('waves_company_work_set', {
          p_group_id: mutation.groupId,
          p_task_id: companyUuid(mutation.payload.taskId, 'taskId'),
          p_member_id: companyUuid(mutation.payload.memberId, 'memberId'),
          p_day: companyDate(mutation.payload.day, 'day'),
          p_title: companyReason(mutation.payload.title, 'title', true),
          p_project_id: companyUuid(mutation.payload.projectId ?? null, 'projectId', true),
          p_status: status,
          p_blocked_reason: companyReason(mutation.payload.blockedReason, 'blockedReason', false),
          p_note: companyReason(mutation.payload.note, 'note', false),
          // An older client omits dueTime: leave it out so the 9-argument wrapper keeps the saved time.
          // clientId names the 11-argument form, which has no default for the time: keep the sent one.
          ...(mutation.payload.clientId === undefined
            ? mutation.payload.dueTime === undefined
              ? {}
              : { p_due_time: companyTime(mutation.payload.dueTime) }
            : {
                p_due_time: companyTime(mutation.payload.dueTime ?? null),
                p_client_id: companyUuid(mutation.payload.clientId, 'clientId', true),
              }),
        });
        if (priority !== undefined)
          await this.rpcAsCaller('waves_company_work_priority_set', {
            p_group_id: mutation.groupId,
            p_task_id: companyUuid(mutation.payload.taskId, 'taskId'),
            p_priority: priority,
          });
        if (helpers)
          await this.rpcAsCaller('waves_company_work_helpers_set', {
            p_group_id: mutation.groupId,
            p_task_id: companyUuid(mutation.payload.taskId, 'taskId'),
            p_helper_ids: helpers,
          });
        return written;
      }
      case 'company_work.remove':
        return await this.rpcAsCaller('waves_company_work_remove', {
          p_group_id: mutation.groupId,
          p_task_id: companyUuid(mutation.payload.taskId, 'taskId'),
        });
      case 'company_calendar.settings_set': {
        const { paidHolidays, paidLeave } = mutation.payload;
        if (typeof paidHolidays !== 'boolean' || typeof paidLeave !== 'boolean')
          companyInvalid('settings');
        return await this.rpcAsCaller('waves_company_calendar_settings_set', {
          p_group_id: mutation.groupId,
          p_paid_holidays: paidHolidays,
          p_paid_leave: paidLeave,
        });
      }
      case 'company_holiday.set':
        return await this.rpcAsCaller('waves_company_holiday_set', {
          p_group_id: mutation.groupId,
          p_id: companyUuid(mutation.payload.id, 'id'),
          p_start: companyDate(mutation.payload.startDay, 'startDay'),
          p_end: companyDate(mutation.payload.endDay, 'endDay'),
          p_name: companyReason(mutation.payload.name, 'name', true),
        });
      case 'company_holiday.remove':
        return await this.rpcAsCaller('waves_company_holiday_remove', {
          p_group_id: mutation.groupId,
          p_id: companyUuid(mutation.payload.id, 'id'),
        });
      case 'company_leave.set': {
        const kind = mutation.payload.kind;
        if (kind !== 'casual' && kind !== 'sick' && kind !== 'other') companyInvalid('kind');
        return await this.rpcAsCaller('waves_company_leave_set', {
          p_group_id: mutation.groupId,
          p_id: companyUuid(mutation.payload.id, 'id'),
          p_member_id: companyUuid(mutation.payload.memberId, 'memberId'),
          p_start: companyDate(mutation.payload.startDay, 'startDay'),
          p_end: companyDate(mutation.payload.endDay, 'endDay'),
          p_half: mutation.payload.halfDay === true,
          p_kind: kind,
          p_reason: companyReason(mutation.payload.reason, 'reason', false),
          p_leave_type_id: companyUuid(mutation.payload.leaveTypeId ?? null, 'leaveTypeId', true),
        });
      }
      case 'company_leave_type.set': {
        const p = mutation.payload;
        const days = (v: unknown, field: string, nullable: boolean): number | null => {
          if (nullable && (v === null || v === undefined)) return null;
          if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 366)
            companyInvalid(field);
          return v as number;
        };
        for (const f of ['carryForward', 'paid', 'allowOverdraw', 'active'] as const)
          if (typeof p[f] !== 'boolean') companyInvalid(f);
        return await this.rpcAsCaller('waves_company_leave_type_set', {
          p_group_id: mutation.groupId,
          p_id: companyUuid(p.id, 'id'),
          p_name: companyReason(p.name, 'name', true),
          p_accrual: days(p.accrualPerMonth, 'accrualPerMonth', false),
          p_carry: p.carryForward,
          p_carry_cap: days(p.carryForwardCap, 'carryForwardCap', true),
          p_annual_cap: days(p.annualCap, 'annualCap', true),
          p_paid: p.paid,
          p_allow_overdraw: p.allowOverdraw,
          p_active: p.active,
        });
      }
      case 'company_leave_type.remove':
        return await this.rpcAsCaller('waves_company_leave_type_remove', {
          p_group_id: mutation.groupId,
          p_id: companyUuid(mutation.payload.id, 'id'),
        });
      case 'company_leave.decide':
        if (typeof mutation.payload.approve !== 'boolean') companyInvalid('approve');
        return await this.rpcAsCaller('waves_company_leave_decide', {
          p_group_id: mutation.groupId,
          p_id: companyUuid(mutation.payload.id, 'id'),
          p_approve: mutation.payload.approve,
          p_note: companyReason(mutation.payload.note, 'note', false),
        });
      case 'company_leave.remove':
        return await this.rpcAsCaller('waves_company_leave_remove', {
          p_group_id: mutation.groupId,
          p_id: companyUuid(mutation.payload.id, 'id'),
        });
      case 'company_event.set':
        return await this.rpcAsCaller('waves_company_event_set', {
          p_group_id: mutation.groupId,
          p_id: companyUuid(mutation.payload.id, 'id'),
          p_title: companyReason(mutation.payload.title, 'title', true),
          p_day: companyDate(mutation.payload.day, 'day'),
          p_time: companyReason(mutation.payload.time, 'time', false),
          p_project_id: companyUuid(mutation.payload.projectId ?? null, 'projectId', true),
          p_people: companyUuidList(mutation.payload.people, 'people'),
        });
      case 'company_event.remove':
        return await this.rpcAsCaller('waves_company_event_remove', {
          p_group_id: mutation.groupId,
          p_id: companyUuid(mutation.payload.id, 'id'),
        });
      case 'company_dates.set': {
        const { birthDay, birthMonth } = mutation.payload;
        const joined = mutation.payload.joinedOn;
        if (birthDay !== null) companyNonnegativeInteger(birthDay, 'birthDay');
        if (birthMonth !== null) companyNonnegativeInteger(birthMonth, 'birthMonth');
        return await this.rpcAsCaller('waves_company_dates_set', {
          p_group_id: mutation.groupId,
          p_member_id: companyUuid(mutation.payload.memberId, 'memberId'),
          p_birth_day: birthDay,
          p_birth_month: birthMonth,
          p_joined_on: joined === null ? null : companyDate(joined, 'joinedOn'),
          p_show: mutation.payload.showBirthday === true,
        });
      }
      case 'company_member.projects_set':
        return await this.rpcAsCaller('waves_company_member_projects_set', {
          p_member_id: companyUuid(mutation.payload.memberId, 'memberId'),
          p_project_ids: companyUuidList(mutation.payload.projectIds, 'projectIds'),
        });
      case 'company_doc.save':
        return await this.rpcAsCaller('waves_company_doc_save', {
          p_group_id: mutation.groupId,
          p_doc_id: companyUuid(mutation.payload.docId, 'docId'),
          p_data: companyDocData(mutation.payload.data),
        });
      case 'company_doc.status': {
        const status = mutation.payload.status;
        if (!['draft', 'sent', 'accepted', 'declined'].includes(status as string))
          companyInvalid('status');
        return await this.rpcAsCaller('waves_company_doc_status', {
          p_doc_id: companyUuid(mutation.payload.docId, 'docId'),
          p_status: status,
        });
      }
      case 'company_doc.convert':
        return await this.rpcAsCaller('waves_company_doc_convert', {
          p_doc_id: companyUuid(mutation.payload.docId, 'docId'),
          p_bill_id: companyUuid(mutation.payload.billId, 'billId'),
          // The person's calendar day, for the bill's date. Business only; an older app does not send it.
          ...(this.app === 'business' &&
            mutation.payload.localDay != null && {
              p_local_day: companyDate(mutation.payload.localDay, 'localDay'),
            }),
        });
      case 'company_doc.payment':
        return await this.rpcAsCaller('waves_company_doc_payment', {
          p_doc_id: companyUuid(mutation.payload.docId, 'docId'),
          p_payment_id: companyUuid(mutation.payload.paymentId, 'paymentId'),
          p_amount: companyDecimal(mutation.payload.amountMinor, 'amountMinor'),
          p_paid_on: companyDate(mutation.payload.paidOn, 'paidOn'),
        });
      case 'company_doc.void':
        return await this.rpcAsCaller('waves_company_doc_void', {
          p_doc_id: companyUuid(mutation.payload.docId, 'docId'),
        });
      case 'company_project.set':
        return await this.rpcAsCaller('waves_company_project_set', {
          p_group_id: mutation.groupId,
          p_project_id: companyUuid(mutation.payload.projectId, 'projectId'),
          p_data: {
            name: companyReason(mutation.payload.name, 'name', true),
            budgetMinor: companyDecimal(mutation.payload.budgetMinor, 'budgetMinor', true),
            archived: mutation.payload.archived === true,
          },
        });
      case 'company_pool.post': {
        const kind = mutation.payload.kind;
        if (
          kind !== 'allocation' &&
          kind !== 'pool_return' &&
          kind !== 'pool_adjustment' &&
          kind !== 'pool_request'
        )
          companyInvalid('kind');
        return await this.rpcAsCaller('waves_company_pool_post', {
          p_group_id: mutation.groupId,
          p_entry_id: companyUuid(mutation.payload.entryId, 'entryId'),
          p_manager_id: companyUuid(mutation.payload.managerId, 'managerId'),
          p_kind: kind,
          // An adjustment may be negative, so it carries an optional leading minus.
          p_amount_minor: companySignedDecimal(mutation.payload.amountMinor, 'amountMinor'),
          p_project_id: companyUuid(mutation.payload.projectId, 'projectId', true),
          p_occurred_on: companyDate(mutation.payload.occurredOn, 'occurredOn'),
          p_reason: companyReason(
            mutation.payload.reason,
            'reason',
            kind === 'pool_return' || kind === 'pool_adjustment',
          ),
        });
      }
      case 'company_wage.pay':
        return await this.rpcAsCaller('waves_company_wage_pay', {
          p_group_id: mutation.groupId,
          p_run_id: companyUuid(mutation.payload.runId, 'runId'),
          p_period_start: companyDate(mutation.payload.periodStart, 'periodStart'),
          p_period_end: companyDate(mutation.payload.periodEnd, 'periodEnd'),
          p_paid_on: companyDate(mutation.payload.paidOn, 'paidOn'),
          p_lines: companyWageLines(mutation.payload.lines),
        });
      case 'company_wage.due_pay':
        return await this.rpcAsCaller('waves_company_wage_due_pay', {
          p_group_id: mutation.groupId,
          p_entry_id: companyUuid(mutation.payload.entryId, 'entryId'),
          p_member_id: companyUuid(mutation.payload.memberId, 'memberId'),
          p_amount: companyDecimal(mutation.payload.amountMinor, 'amountMinor'),
          p_paid_on: companyDate(mutation.payload.paidOn, 'paidOn'),
          p_note: companyReason(mutation.payload.note ?? null, 'note', false),
        });
      case 'company.second_approval_set':
        if (typeof mutation.payload.enabled !== 'boolean') companyInvalid('enabled');
        return await this.rpcAsCaller('waves_company_second_approval_set', {
          p_group_id: mutation.groupId,
          p_enabled: mutation.payload.enabled,
          p_threshold_minor: companyDecimal(
            mutation.payload.thresholdMinor ?? null,
            'thresholdMinor',
            true,
          ),
        });
      case 'company_vendor.set':
        return await this.rpcAsCaller('waves_company_vendor_set', {
          p_group_id: mutation.groupId,
          p_vendor_id: companyUuid(mutation.payload.vendorId, 'vendorId'),
          p_data: {
            name: companyReason(mutation.payload.name, 'name', true),
            phone: companyReason(mutation.payload.phone ?? null, 'phone', false),
            category: companyReason(mutation.payload.category ?? null, 'category', false),
            // Older apps send no list: the database then only replaces the first category.
            ...(mutation.payload.categories === undefined
              ? {}
              : { categories: companyVendorCategories(mutation.payload.categories) }),
          },
        });
      case 'company_vendor.remove':
        return await this.rpcAsCaller('waves_company_vendor_remove', {
          p_vendor_id: companyUuid(mutation.payload.vendorId, 'vendorId'),
        });
      case 'company_vendor_entry.create':
        return await this.rpcAsCaller('waves_company_vendor_entry_create', {
          p_group_id: mutation.groupId,
          p_entry_id: companyUuid(mutation.payload.entryId, 'entryId'),
          p_vendor_id: companyUuid(mutation.payload.vendorId, 'vendorId'),
          p_kind: requireString(mutation.payload.kind, 'kind'),
          p_data: {
            amount: companyDecimal(mutation.payload.amountMinor, 'amountMinor'),
            occurredOn: companyDate(mutation.payload.occurredOn, 'occurredOn'),
            note: companyReason(mutation.payload.note ?? null, 'note', false),
            // Only sent when set, so an older client's request hash is unchanged.
            ...(mutation.payload.dueOn
              ? { dueOn: companyDate(mutation.payload.dueOn, 'dueOn') }
              : {}),
            ...(mutation.payload.method
              ? { method: requireString(mutation.payload.method, 'method') }
              : {}),
            ...(mutation.payload.reference
              ? { reference: companyReason(mutation.payload.reference, 'reference', false) }
              : {}),
            ...(mutation.payload.invoiceNo
              ? { invoiceNo: companyReason(mutation.payload.invoiceNo, 'invoiceNo', false) }
              : {}),
            ...(mutation.payload.projectId
              ? { projectId: companyUuid(mutation.payload.projectId, 'projectId') }
              : {}),
          },
        });
      case 'company_vendor_entry.update':
        return await this.rpcAsCaller('waves_company_vendor_entry_update', {
          p_entry_id: companyUuid(mutation.payload.entryId, 'entryId'),
          p_data: {
            amount: companyDecimal(mutation.payload.amountMinor, 'amountMinor'),
            occurredOn: companyDate(mutation.payload.occurredOn, 'occurredOn'),
            note: companyReason(mutation.payload.note ?? null, 'note', false),
            dueOn: mutation.payload.dueOn ? companyDate(mutation.payload.dueOn, 'dueOn') : null,
            invoiceNo: companyReason(mutation.payload.invoiceNo ?? null, 'invoiceNo', false),
            projectId: mutation.payload.projectId
              ? companyUuid(mutation.payload.projectId, 'projectId')
              : null,
          },
          p_version: companyNonnegativeInteger(mutation.payload.expectedVersion, 'expectedVersion'),
        });
      case 'company_vendor_entry.dispute':
        return await this.rpcAsCaller('waves_company_vendor_entry_dispute', {
          p_entry_id: companyUuid(mutation.payload.entryId, 'entryId'),
          p_note: companyReason(mutation.payload.note, 'note', true),
        });
      case 'company_vendor_entry.reply':
        return await this.rpcAsCaller('waves_company_vendor_entry_reply', {
          p_entry_id: companyUuid(mutation.payload.entryId, 'entryId'),
          p_note: companyReason(mutation.payload.note, 'note', true),
        });
      case 'company_vendor_entry.remind':
        return await this.rpcAsCaller('waves_company_vendor_entry_remind', {
          p_entry_id: companyUuid(mutation.payload.entryId, 'entryId'),
        });
      case 'company_vendor_entry.review':
        return await this.rpcAsCaller('waves_company_vendor_entry_review', {
          p_entry_id: companyUuid(mutation.payload.entryId, 'entryId'),
          p_to: requireString(mutation.payload.to, 'to'),
          p_note: companyReason(mutation.payload.note ?? null, 'note', false),
          p_version: companyNonnegativeInteger(mutation.payload.expectedVersion, 'expectedVersion'),
        });
      case 'company_vendor_entry.void':
        return await this.rpcAsCaller('waves_company_vendor_entry_void', {
          p_entry_id: companyUuid(mutation.payload.entryId, 'entryId'),
          p_reason: companyReason(mutation.payload.reason ?? null, 'reason', false),
        });
      case 'company_vendor_entry.received':
        if (typeof mutation.payload.received !== 'boolean') companyInvalid('received');
        return await this.rpcAsCaller('waves_company_vendor_entry_received', {
          p_entry_id: companyUuid(mutation.payload.entryId, 'entryId'),
          p_received: mutation.payload.received,
        });
      case 'company_client.set': {
        const source = mutation.payload.source;
        const stage = mutation.payload.stage;
        if (!['walk_in', 'call', 'whatsapp', 'referral', 'other'].includes(source as string))
          companyInvalid('source');
        if (!['inquiry', 'quoted', 'client', 'lost'].includes(stage as string))
          companyInvalid('stage');
        return await this.rpcAsCaller('waves_company_client_set', {
          p_group_id: mutation.groupId,
          p_client_id: companyUuid(mutation.payload.clientId, 'clientId'),
          p_data: {
            name: companyReason(mutation.payload.name, 'name', true),
            phone: companyReason(mutation.payload.phone ?? null, 'phone', false),
            need: companyReason(mutation.payload.need ?? null, 'need', false),
            source,
            expectedValue: companyDecimal(
              mutation.payload.expectedValueMinor ?? null,
              'expectedValueMinor',
              true,
            ),
            address: companyReason(mutation.payload.address ?? null, 'address', false),
            // Only what the app sent: an absent key keeps the stored value.
            ...(mutation.payload.email !== undefined && {
              email: companyReason(mutation.payload.email ?? null, 'email', false),
            }),
            ...(mutation.payload.company !== undefined && {
              company: companyReason(mutation.payload.company ?? null, 'company', false),
            }),
            ...(mutation.payload.category !== undefined && {
              category: companyReason(mutation.payload.category ?? null, 'category', false),
            }),
            ...(mutation.payload.priority !== undefined && {
              priority: mutation.payload.priority,
            }),
            stage,
            lostReason: companyReason(mutation.payload.lostReason ?? null, 'lostReason', false),
            ownerMemberId: companyUuid(
              mutation.payload.ownerMemberId ?? null,
              'ownerMemberId',
              true,
            ),
          },
        });
      }
      case 'company_client.remove':
        return await this.rpcAsCaller('waves_company_client_remove', {
          p_client_id: companyUuid(mutation.payload.clientId, 'clientId'),
        });
      case 'company_client_note.add': {
        const body = mutation.payload.body;
        if (typeof body !== 'string' || !body.trim() || body.trim().length > 1000)
          companyInvalid('body');
        return await this.rpcAsCaller('waves_company_client_note_add', {
          p_group_id: mutation.groupId,
          p_note_id: companyUuid(mutation.payload.noteId, 'noteId'),
          p_client_id: companyUuid(mutation.payload.clientId, 'clientId'),
          p_body: body.trim(),
        });
      }
      case 'company_inquiry.set':
        return await this.rpcAsCaller('waves_company_inquiry_set', {
          p_group_id: mutation.groupId,
          p_inquiry_id: companyUuid(mutation.payload.inquiryId, 'inquiryId'),
          p_client_id: companyUuid(mutation.payload.clientId, 'clientId'),
          p_data: {
            title: companyReason(mutation.payload.title, 'title', true),
            details: companyReason(mutation.payload.details ?? null, 'details', false),
            expectedValue: companyDecimal(
              mutation.payload.expectedValueMinor ?? null,
              'expectedValueMinor',
              true,
            ),
            inquiryDate: companyDate(mutation.payload.inquiryDate, 'inquiryDate'),
          },
        });
      case 'company_inquiry.reject': {
        if (typeof mutation.payload.rejected !== 'boolean') companyInvalid('rejected');
        return await this.rpcAsCaller('waves_company_inquiry_reject', {
          p_inquiry_id: companyUuid(mutation.payload.inquiryId, 'inquiryId'),
          p_rejected: mutation.payload.rejected,
          p_reason: companyReason(mutation.payload.reason ?? null, 'reason', false),
        });
      }
      case 'company_inquiry.remove':
        return await this.rpcAsCaller('waves_company_inquiry_remove', {
          p_inquiry_id: companyUuid(mutation.payload.inquiryId, 'inquiryId'),
        });
      case 'company_client.assign':
        return await this.rpcAsCaller('waves_company_client_assign', {
          p_group_id: mutation.groupId,
          p_client_id: companyUuid(mutation.payload.clientId, 'clientId'),
          p_member_ids: companyUuidList(mutation.payload.memberIds, 'memberIds'),
        });
      case 'company_ticket.set': {
        const priority = mutation.payload.priority;
        if (!['low', 'normal', 'high', 'urgent'].includes(priority as string))
          companyInvalid('priority');
        const dueAt = mutation.payload.dueAt;
        const details = mutation.payload.details;
        if (details != null && (typeof details !== 'string' || details.trim().length > 1000))
          companyInvalid('details');
        if (typeof dueAt !== 'string' || Number.isNaN(Date.parse(dueAt))) companyInvalid('dueAt');
        return await this.rpcAsCaller('waves_company_ticket_set', {
          p_group_id: mutation.groupId,
          p_ticket_id: companyUuid(mutation.payload.ticketId, 'ticketId'),
          p_data: {
            clientId: companyUuid(mutation.payload.clientId ?? null, 'clientId', true),
            title: companyReason(mutation.payload.title, 'title', true),
            details: typeof details === 'string' ? details.trim() || null : null,
            priority,
            assigneeMemberId: companyUuid(mutation.payload.assigneeMemberId, 'assigneeMemberId'),
            dueAt: new Date(dueAt as string).toISOString(),
          },
        });
      }
      case 'company_ticket.status': {
        const status = mutation.payload.status;
        if (!['open', 'in_progress', 'resolved', 'closed'].includes(status as string))
          companyInvalid('status');
        return await this.rpcAsCaller('waves_company_ticket_status', {
          p_ticket_id: companyUuid(mutation.payload.ticketId, 'ticketId'),
          p_status: status,
          p_note: companyReason(mutation.payload.note ?? null, 'note', false),
        });
      }
      case 'company_ticket_comment.add': {
        const body = mutation.payload.body;
        if (typeof body !== 'string' || !body.trim() || body.trim().length > 1000)
          companyInvalid('body');
        return await this.rpcAsCaller('waves_company_ticket_comment_add', {
          p_group_id: mutation.groupId,
          p_event_id: companyUuid(mutation.payload.eventId, 'eventId'),
          p_ticket_id: companyUuid(mutation.payload.ticketId, 'ticketId'),
          p_body: body.trim(),
        });
      }
      case 'company_ticket.remove':
        return await this.rpcAsCaller('waves_company_ticket_remove', {
          p_ticket_id: companyUuid(mutation.payload.ticketId, 'ticketId'),
        });
      case 'company_details.set':
        return await this.rpcAsCaller('waves_company_details_set', {
          p_group_id: mutation.groupId,
          p_data: companyCardData(mutation.payload.data),
        });
      case 'company_vendor_details.set':
        return await this.rpcAsCaller('waves_company_vendor_details_set', {
          p_group_id: mutation.groupId,
          p_vendor_id: companyUuid(mutation.payload.vendorId, 'vendorId'),
          p_data: companyCardData(mutation.payload.data),
        });
      case 'company_vendor_order.set':
        return await this.rpcAsCaller('waves_company_vendor_order_set', {
          p_group_id: mutation.groupId,
          p_order_id: companyUuid(mutation.payload.orderId, 'orderId'),
          p_vendor_id: companyUuid(mutation.payload.vendorId, 'vendorId'),
          p_data: companyOrderData(mutation.payload),
        });
      case 'company_vendor_order.status':
        return await this.rpcAsCaller('waves_company_vendor_order_status', {
          p_order_id: companyUuid(mutation.payload.orderId, 'orderId'),
          p_to: requireString(mutation.payload.to, 'to'),
        });
      case 'company_member.rate_set':
        return await this.rpcAsCaller('waves_company_member_rate_set', {
          p_group_id: mutation.groupId,
          p_member_id: requireString(mutation.payload.memberId, 'memberId'),
          p_daily_rate_minor: nullableString(mutation.payload.dailyRateMinor, 'dailyRateMinor'),
          ...companyRatePay(mutation.payload),
        });
      case 'group_recurring.create':
        return await this.rpcAsCaller('waves_create_group_recurring_expense', {
          p_group_id: mutation.groupId,
          // Client-chosen id: the RPC returns the same rule for a replay.
          p_id: requireString(mutation.payload.ruleId, 'ruleId'),
          p_description: requireString(mutation.payload.description, 'description'),
          p_category: optionalText(mutation.payload.category, 'category'),
          p_currency: requireString(mutation.payload.currency, 'currency'),
          p_amount: requireString(mutation.payload.amount, 'amount'),
          p_split_type: requireString(mutation.payload.splitType, 'splitType'),
          p_split_params: mutation.payload.splitParams ?? {},
          p_payers: requireLines(mutation.payload.payers, 'payers'),
          p_shares: requireLines(mutation.payload.shares, 'shares'),
          p_notes: optionalText(mutation.payload.notes, 'notes'),
          p_cadence: requireString(mutation.payload.cadence, 'cadence'),
          p_interval: Number(mutation.payload.interval ?? 1),
          p_second_day:
            mutation.payload.secondDay === undefined || mutation.payload.secondDay === null
              ? null
              : Number(mutation.payload.secondDay),
          p_anchor_date: requireString(mutation.payload.anchorDate, 'anchorDate'),
          p_end_date: optionalText(mutation.payload.endDate, 'endDate'),
          p_skip_first: mutation.payload.skipFirst === true,
        });
      case 'group_recurring.update': {
        const patch = mutation.payload.patch;
        if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
          throw new HttpError(400, 'VALIDATION_FAILED', 'patch must be an object');
        }
        return await this.rpcAsCaller('waves_update_group_recurring_expense', {
          p_id: requireString(mutation.payload.ruleId, 'ruleId'),
          p_patch: patch,
        });
      }
      case 'group_income.set':
        return await this.rpcAsCaller('waves_set_group_income', {
          p_group_id: mutation.groupId,
          p_id: requireString(mutation.payload.planId, 'planId'),
          p_member_id: requireString(mutation.payload.memberId, 'memberId'),
          p_label: requireString(mutation.payload.label, 'label'),
          p_kind: requireString(mutation.payload.kind, 'kind'),
          p_amount_minor: requireString(mutation.payload.amountMinor, 'amountMinor'),
          p_currency: requireString(mutation.payload.currency, 'currency'),
          p_day_of_month: Number(mutation.payload.dayOfMonth),
          p_active: mutation.payload.active !== false,
        });
      case 'group_income.delete':
        return await this.rpcAsCaller('waves_delete_group_income', {
          p_id: requireString(mutation.payload.planId, 'planId'),
        });
      case 'member_budget.set':
        return await this.rpcAsCaller('waves_set_my_trip_budget', {
          p_group_id: mutation.groupId,
          p_amount_minor: requireString(mutation.payload.amountMinor, 'amountMinor'),
          p_currency: (mutation.payload.currency as string | undefined) ?? null,
          p_visibility: (mutation.payload.visibility as string | undefined) ?? 'private',
        });
      case 'member_budget.clear':
        return await this.rpcAsCaller('waves_clear_my_trip_budget', {
          p_group_id: mutation.groupId,
        });
      case 'group_budget.set':
        // Admin-gated inside the RPC — kept a distinct kind rather than widening
        // group.update, so any member cannot move the overall ceiling. `null` is
        // the clear operation; absent or malformed is a rejected payload, not an
        // accidental clear.
        return await this.rpcAsCaller('waves_set_group_budget', {
          p_group_id: mutation.groupId,
          p_amount_minor: nullableString(mutation.payload.amountMinor, 'amountMinor'),
          p_currency: optionalText(mutation.payload.currency, 'currency'),
        });
      case 'category_budget.set':
        // Admin-gated inside the RPC, same as the overall budget; a null amount
        // clears that category's cap.
        return await this.rpcAsCaller('waves_set_category_budget', {
          p_group_id: mutation.groupId,
          p_category: requireString(mutation.payload.category, 'category'),
          p_amount_minor: nullableString(mutation.payload.amountMinor, 'amountMinor'),
          p_currency: optionalText(mutation.payload.currency, 'currency'),
        });
      case 'group_fx_rate.set':
        // Admin-gated inside the RPC, like the budgets; a null ratio clears that
        // currency's entry. The rate is passed as the two integers the client
        // computed — never a decimal (ADR-003).
        if (mutation.payload.ifAbsent === true) {
          // An automatic pin: written only if no admin has pinned this currency,
          // so a queued one replayed late never overwrites a deliberate rate.
          return await this.rpcAsCaller('waves_pin_group_fx_rate_if_absent', {
            p_group_id: mutation.groupId,
            p_from: requireString(mutation.payload.from, 'from'),
            p_num: nullableString(mutation.payload.num, 'num'),
            p_den: nullableString(mutation.payload.den, 'den'),
            p_source: optionalText(mutation.payload.source, 'source') ?? 'ecb',
          });
        }
        return await this.rpcAsCaller('waves_set_group_fx_rate', {
          p_group_id: mutation.groupId,
          p_from: requireString(mutation.payload.from, 'from'),
          p_num: nullableString(mutation.payload.num, 'num'),
          p_den: nullableString(mutation.payload.den, 'den'),
          p_source: optionalText(mutation.payload.source, 'source') ?? 'manual',
        });
      default:
        throw new HttpError(
          400,
          'VALIDATION_FAILED',
          `Unknown mutation kind: ${String(mutation.kind)}`,
        );
    }
  }

  private async rpcAsCaller(name: string, args: Record<string, unknown>): Promise<unknown> {
    const { data, error } = await this.caller.rpc(name, args);
    if (error) throw error;
    return data ?? {};
  }

  private async writeExpense(mutation: MutationEnvelope): Promise<unknown> {
    const memberId = await this.requireMemberId(mutation.groupId);
    const payload = mutation.payload as {
      expenseId?: string;
      description: string;
      category?: string | null;
      expenseDate: string;
      currency: string;
      amount: string;
      splitParams: SplitParams;
      participants: string[];
      payers: Record<string, string>;
      expectedShares?: Record<string, string>;
      fx?: FxRecord | null;
      notes?: string | null;
      paymentMethod?: string | null;
      receiptShareUrl?: string | null;
      categoryMeta?: { label: string; icon: string; tint: string } | null;
      location?: { lat: number; lng: number; name?: string | null } | null;
      receiptId?: string | null;
      baseVersionNo?: number;
      subEventId?: string | null;
      isDeposit?: boolean;
      balanceDueMinor?: string | null;
      balanceDueDate?: string | null;
      occurredAt?: string | null;
      payee?: string | null;
      reimbursable?: boolean | null;
    };

    const amount = parseMinor(payload.amount, 'amount');
    if (amount <= 0n) throw new HttpError(400, 'INVALID_AMOUNT', 'Amount must be more than zero');

    const payers = Object.entries(payload.payers ?? {}).map(
      ([id, value]) => [id, parseMinor(value, 'payer amount')] as const,
    );
    const paid = payers.reduce((total, [, value]) => total + value, 0n);
    if (paid !== amount) {
      throw new HttpError(
        400,
        'PAYER_MISMATCH',
        `Payers add up to ${paid} but the expense is ${amount}`,
      );
    }

    const expenseId = payload.expenseId ?? crypto.randomUUID();
    // Minor units arrive as strings; JSON has no bigint. A queued mutation can
    // be months old (ADR-005), so this also has to accept what older clients
    // sent — but never a fractional minor unit, whoever sent it.
    let splitParams: SplitParams;
    try {
      splitParams = parseSplitParams(payload.splitParams);
    } catch (bad) {
      throw new HttpError(400, 'VALIDATION_FAILED', (bad as Error).message);
    }
    // The phone's mirror can be behind a removal. Nobody who left BEFORE the
    // bill was made takes a share: equal and weighted splits are re-split among
    // who remains (the pull carries the corrected version back), a typed split
    // is refused only if the leaver would carry money. A SplitError escaping
    // here would be a 500 the queue retries eight times, so it becomes a
    // refusal with its reason.
    const sharesInput = {
      groupId: mutation.groupId,
      expenseId: payload.expenseId,
      amount,
      currency: payload.currency,
      params: splitParams,
      participants: payload.participants,
      seed: expenseId,
      createdAt: mutation.clientCreatedAt,
    };
    let applied;
    try {
      applied = await applyReconciled(this.service, sharesInput, (resolved) => {
        // The client computed these too, offline, from the same inputs. If they
        // differ, one of us is wrong and it is not going in the ledger (TDR §4).
        // (Not after a drop: the client's figures still include whoever left.)
        try {
          if (resolved.dropped.length === 0)
            verifyClientShares(resolved.shares, payload.expectedShares);
        } catch (mismatch) {
          throw new HttpError(409, 'SHARE_MISMATCH', (mismatch as Error).message);
        }
        // The one shared builder the direct `expense-write` path uses too
        // (`buildApplyExpenseArgs` in @waves/core), so a queued write and a direct
        // write reach `waves_apply_expense` with an identical set of fields. It
        // carries `p_base_version_no` (edit conflict, TDR §4.4) and the sanitised
        // `p_category_meta`/`p_location` snapshots every group member reads.
        return this.service.rpc(
          'waves_apply_expense',
          buildApplyExpenseArgs({
            groupId: mutation.groupId,
            expenseId,
            authorMemberId: memberId,
            description: payload.description,
            category: payload.category ?? null,
            expenseDate: payload.expenseDate,
            currency: payload.currency,
            amount,
            splitParams: resolved.params,
            payers,
            shares: resolved.shares,
            clientMutationId: mutation.clientMutationId,
            notes: payload.notes ?? null,
            receiptId: payload.receiptId ?? null,
            baseVersionNo: payload.baseVersionNo ?? null,
            fx: payload.fx ?? null,
            paymentMethod: payload.paymentMethod ?? null,
            receiptShareUrl: validReceiptShareUrl(payload.receiptShareUrl),
            categoryMeta: payload.categoryMeta,
            location: payload.location,
            subEventId: payload.subEventId ?? null,
            isDeposit: payload.isDeposit ?? false,
            balanceDueMinor:
              payload.balanceDueMinor == null
                ? null
                : parseMinor(payload.balanceDueMinor, 'balanceDueMinor'),
            balanceDueDate: payload.balanceDueDate ?? null,
            occurredAt: payload.occurredAt ?? null,
            // Absent on a payload queued by an older build: null, so the server
            // carries the previous payee forward instead of wiping it.
            payee: typeof payload.payee === 'string' ? payload.payee : null,
            // Absent (or null) keeps the flag the expense already has.
            reimbursable: typeof payload.reimbursable === 'boolean' ? payload.reimbursable : null,
            // The bill's own moment: someone who left after it keeps their share.
            createdAt: mutation.clientCreatedAt,
          }),
        );
      });
    } catch (bad) {
      if (bad instanceof HttpError) throw bad;
      throw new HttpError(400, 'VALIDATION_FAILED', (bad as Error).message);
    }
    if (applied.error) throw applied.error;
    const { resolved } = applied;
    // A replay (the mutation already landed) writes no second note and is no news.
    if (resolved.moved.length > 0 && !(applied.data as { replayed?: boolean } | null)?.replayed) {
      await noteLeftOut(this.service, {
        groupId: mutation.groupId,
        actorMemberId: memberId,
        expenseId,
        description: payload.description,
        moved: resolved.moved,
      });
      return {
        ...(applied.data as Record<string, unknown>),
        droppedMemberIds: resolved.moved.map((m) => m.id),
      };
    }
    return applied.data;
  }

  private async createSettlement(mutation: MutationEnvelope): Promise<unknown> {
    const payload = mutation.payload as {
      from: string;
      to: string;
      amount: string;
      method: string;
      rail?: string | null;
      currency?: string | null;
      note?: string | null;
      paidAt?: string | null;
      /** The total of the plan transfer the payer tapped (B-368); absent from older builds. */
      owed?: string | null;
      allocations?: { expenseId: string; amount: string }[];
    };

    return await this.rpcAsCaller('waves_record_settlement', {
      p_group_id: mutation.groupId,
      p_from_member_id: payload.from,
      p_to_member_id: payload.to,
      p_amount: payload.amount,
      p_method: payload.method,
      // The enum knows four methods; the rail is the truth (ADR-012). Without
      // this, a settlement paid over Pix and queued offline arrived as "other"
      // and the group lost the one detail that says how it was actually paid.
      p_rail: payload.rail ?? payload.method,
      p_currency: payload.currency ?? null,
      p_note: payload.note ?? null,
      p_allocations: payload.allocations ?? [],
      p_client_mutation_id: mutation.clientMutationId,
      // The day the money moved. Absent from an older client's payload, in which
      // case the database dates it today.
      p_paid_at: payload.paidAt ?? null,
      // Only when sent: a database that has not taken the migration yet still accepts an older build's call.
      ...(payload.owed != null ? { p_owed: payload.owed } : {}),
    });
  }

  // ─────────────────────────────────────────────────── captures (A34) ──
  // The scope of a personal mutation is the owner. A client that put someone
  // else's id in `groupId` would be trying to write into another person's inbox
  // — the row RLS would refuse it anyway, but rejecting here says why. Ownership
  // is set from the authenticated identity, never trusted from the payload.

  private requireOwnScope(mutation: MutationEnvelope): void {
    if (mutation.groupId !== this.profileId) {
      throw new HttpError(403, 'NOT_OWNER', 'A capture may only be written under its own owner');
    }
  }

  private async createCapture(mutation: MutationEnvelope): Promise<unknown> {
    this.requireOwnScope(mutation);
    const payload = mutation.payload as {
      captureId?: string;
      description?: string;
      category?: string | null;
      expenseDate: string;
      currency: string;
      amount: string;
      notes?: string | null;
      photoPath?: string | null;
      rawText?: string | null;
      parsed?: Record<string, unknown> | null;
      paymentMethod?: string | null;
      targetGroupId?: string | null;
      categoryMeta?: { label: string; icon: string; tint: string } | null;
      location?: { lat: number; lng: number; name?: string | null } | null;
    };

    const captureId = requireString(payload.captureId, 'captureId');

    // A draft made from a bank message stays on the phone that read it until
    // it becomes an expense (apps/mobile `lib/smsLocalDrafts.ts`); current
    // builds never send one. Older builds still do, and a capture here is
    // pulled by every device on the account — which is how a phone's bank
    // messages reached an iPad. So it is acknowledged and not stored.
    //
    // Acknowledged, not refused: a refusal stays in the old phone's queue
    // behind a banner, and "a refusal is not a deletion" — discarding it
    // would be the person's only way out. An acknowledgement clears the queue
    // like any applied write; the draft simply does not come back from the
    // server, and the expense it becomes still syncs the ordinary way.
    if (payload.parsed?.source === 'sms') return { captureId, stored: false };

    const amount = parseMinor(payload.amount, 'amount');
    if (amount < 0n) throw new HttpError(400, 'INVALID_AMOUNT', 'Amount cannot be negative');

    const { error } = await this.caller.from('captures').insert({
      id: captureId,
      // From the authenticated identity, not the payload — the row's owner is
      // who is signed in, full stop.
      owner_user_id: this.profileId,
      description: payload.description ?? '',
      category: payload.category ?? null,
      category_meta: sanitiseCategoryMeta(payload.categoryMeta),
      expense_date: payload.expenseDate,
      // Checked, not assumed: reading it off a missing value would throw, which
      // counts as temporary and holds back every later change of this person.
      currency: requireString(payload.currency, 'currency').toUpperCase(),
      amount: amount.toString(),
      notes: payload.notes ?? null,
      photo_path: payload.photoPath ?? null,
      raw_text: payload.rawText ?? null,
      parsed: payload.parsed ?? null,
      // A tag, not a commitment: the split and the real expense are still chosen
      // at assignment. Constrained to the known set on the client.
      payment_method: normalisePaymentMethod(payload.paymentMethod),
      target_group_id: payload.targetGroupId ?? null,
      location: sanitiseExpenseLocation(payload.location),
      status: 'open',
    });
    if (error) {
      // The capture is already here. Its id is the client's own, so this is the
      // same create arriving twice: the first attempt landed but its outcome
      // never got back to the phone (the reply was lost, or the idempotency row
      // that follows the write failed to record), and the queue — or a person
      // tapping Save again on an error — sent it once more under a fresh
      // mutation id, which slips past the `sync_mutations` replay guard.
      //
      // A create that finds its own row already written has nothing left to do,
      // so it reports the success it already achieved. Deliberately NOT an
      // upsert: a capture that has since been assigned to a group would have its
      // fields and its `status` written back to a fresh 'open' row and reappear
      // in the inbox. A real edit is `capture.update`; this path only ever
      // acknowledges.
      //
      // Ownership decides between the two readings of a duplicate id. The select
      // runs as the caller, so RLS answers it: a visible row is the caller's own
      // retry; an invisible one means the id belongs to somebody else's inbox
      // and the write must be refused rather than silently swallowed.
      if (error.code === '23505') {
        const { data: mine, error: readError } = await this.caller
          .from('captures')
          .select('id')
          .eq('id', captureId)
          .maybeSingle();
        // A read that failed says nothing about whose id it is.
        if (readError) throw dbRefusal(readError);
        if (mine) return { captureId };
        throw new HttpError(409, 'CAPTURE_ID_TAKEN', 'That capture id is already in use');
      }
      throw dbRefusal(error);
    }
    return { captureId };
  }

  private async updateCapture(mutation: MutationEnvelope): Promise<unknown> {
    this.requireOwnScope(mutation);
    const payload = mutation.payload as Record<string, unknown>;
    const captureId = requireString(payload.captureId, 'captureId');

    // The payload is camelCase on the wire; the columns are snake_case. Map only
    // the fields that are present, so a partial edit does not blank the rest.
    const CAPTURE_FIELD_COLUMNS: Record<string, string> = {
      description: 'description',
      category: 'category',
      expenseDate: 'expense_date',
      currency: 'currency',
      amount: 'amount',
      notes: 'notes',
      photoPath: 'photo_path',
      rawText: 'raw_text',
      parsed: 'parsed',
      paymentMethod: 'payment_method',
      targetGroupId: 'target_group_id',
      categoryMeta: 'category_meta',
      location: 'location',
    };
    const patch: Record<string, unknown> = {};
    for (const [key, column] of Object.entries(CAPTURE_FIELD_COLUMNS)) {
      if (Object.prototype.hasOwnProperty.call(payload, key)) patch[column] = payload[key];
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'payment_method')) {
      patch.payment_method = normalisePaymentMethod(patch.payment_method);
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'category_meta')) {
      patch.category_meta = sanitiseCategoryMeta(patch.category_meta);
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'location')) {
      patch.location = sanitiseExpenseLocation(patch.location);
    }
    if (typeof patch.amount === 'string') {
      const amount = parseMinor(patch.amount, 'amount');
      // Zero is a draft with no amount yet, as in `createCapture`: a voice draft
      // may be rewritten to a sentence that names none.
      if (amount < 0n) throw new HttpError(400, 'INVALID_AMOUNT', 'Amount cannot be negative');
      patch.amount = amount.toString();
    }
    if (typeof patch.currency === 'string') patch.currency = patch.currency.toUpperCase();
    if (Object.keys(patch).length === 0) {
      throw new HttpError(400, 'VALIDATION_FAILED', 'No updatable fields in payload');
    }
    patch.updated_at = new Date().toISOString();
    // Only an open capture may be edited — once assigned it is a record, not a draft.
    const { error } = await this.caller
      .from('captures')
      .update(patch)
      .eq('id', captureId)
      .eq('status', 'open');
    if (error) throw dbRefusal(error);
    return { captureId };
  }

  private async deleteCapture(mutation: MutationEnvelope): Promise<unknown> {
    this.requireOwnScope(mutation);
    const captureId = requireString(mutation.payload.captureId, 'captureId');
    // Soft delete, so the removal propagates to the owner's other devices.
    const { error } = await this.caller
      .from('captures')
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', captureId);
    if (error) throw dbRefusal(error);
    return { captureId };
  }

  private async assignCapture(mutation: MutationEnvelope): Promise<unknown> {
    this.requireOwnScope(mutation);
    const captureId = requireString(mutation.payload.captureId, 'captureId');
    const groupId = requireString(mutation.payload.groupId, 'groupId');
    const expenseId = requireString(mutation.payload.expenseId, 'expenseId');

    // A draft may only be closed against an expense that actually exists.
    //
    // This flip is what takes a spend out of somebody's inbox, and it used to
    // be taken on the client's word alone. The two writes are separate
    // mutations in separate scopes — the expense under the group, this under
    // the owner — so a refused expense (an unknown member, a share mismatch)
    // did not stop its assign: the draft left the inbox for good while the
    // money sat refused behind the sync banner, and discarding that banner lost
    // it with nothing to fall back on. The client now holds an assign until its
    // expense is confirmed (`nextBatch`), and this is the guarantee underneath:
    // no expense, no close. Read with the service client because this is a bare
    // existence question — RLS not seeing the row is not the same as it not
    // being there, and a false refusal here would strand a real draft.
    const { data: expense, error: lookupError } = await this.service
      .from('expenses')
      .select('id, group_id')
      .eq('id', expenseId)
      .maybeSingle();
    if (lookupError) throw lookupFailed(lookupError);
    if (!expense || expense.group_id !== groupId) {
      // Refused, not quietly ignored: a draft the server would not close is a
      // thing the person has to see, and rule 3 keeps this in the queue where
      // the banner can offer a retry once the expense lands.
      throw new HttpError(
        409,
        'EXPENSE_MISSING',
        'That expense has not been saved to this group, so the draft stays in the inbox',
      );
    }

    // Idempotent and one-way: only an open capture flips, so a replay after the
    // expense already exists is a no-op rather than a second assignment.
    const { error } = await this.caller
      .from('captures')
      .update({
        status: 'assigned',
        assigned_group_id: groupId,
        assigned_expense_id: expenseId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', captureId)
      .eq('status', 'open');
    if (error) throw dbRefusal(error);
    return { captureId, expenseId, groupId };
  }

  // A tag's scope is suffixed (`<profileId>:category_tags`), so ownership is
  // asserted against that, not the bare profile id captures uses. Ownership on
  // the row itself is set from the authenticated identity, never the payload.
  private requireTagScope(mutation: MutationEnvelope): void {
    if (mutation.groupId !== categoryTagsScope(this.profileId)) {
      throw new HttpError(403, 'NOT_OWNER', 'A tag may only be written under its own owner');
    }
  }

  private async upsertTag(mutation: MutationEnvelope): Promise<unknown> {
    this.requireTagScope(mutation);
    const payload = mutation.payload as {
      tagId?: string;
      builtinId?: string | null;
      label?: string | null;
      icon?: string | null;
      tint?: string | null;
      axis?: string | null;
      packId?: string | null;
      sortOrder?: number;
      hidden?: boolean;
    };
    const tagId = requireString(payload.tagId, 'tagId');
    const builtinId = typeof payload.builtinId === 'string' ? payload.builtinId : null;
    const label = typeof payload.label === 'string' ? payload.label.trim().slice(0, 40) : null;
    // A custom tag (no builtinId) must carry a label; a built-in override never
    // does — the DB check enforces this too, but reject early with a reason.
    if (!builtinId && !label) {
      throw new HttpError(400, 'VALIDATION_FAILED', 'A custom tag needs a label');
    }
    // The icon is checked against the curated set, not merely length-capped. For
    // as long as a picker was the only writer this could not be wrong; a pack is
    // a second writer, authored elsewhere, and a glyph that does not exist
    // renders as a blank box on every device that installs it. Refused rather
    // than repaired, so the mistake stays visible where it was made.
    const icon = typeof payload.icon === 'string' ? payload.icon.trim() : null;
    if (icon !== null && !isTagIcon(icon)) {
      throw new HttpError(400, 'VALIDATION_FAILED', 'Unknown icon');
    }
    const tint =
      typeof payload.tint === 'string' && TAG_TINTS.has(payload.tint) ? payload.tint : null;
    // Which picker the tag belongs in. Anything else reads as `expense`, which
    // is what every tag written before this field existed already was.
    const axis = payload.axis === 'income' ? 'income' : 'expense';
    const packId = typeof payload.packId === 'string' ? payload.packId : null;
    // Upsert by id, so a create and its later edits are the same row and a replay
    // is harmless. owner_user_id comes from the identity, never the payload.
    const { error } = await this.caller.from('category_tags').upsert(
      {
        id: tagId,
        owner_user_id: this.profileId,
        builtin_id: builtinId,
        label,
        icon,
        tint,
        axis,
        pack_id: packId,
        sort_order: Number.isFinite(payload.sortOrder)
          ? Math.trunc(payload.sortOrder as number)
          : 0,
        hidden: payload.hidden === true,
        deleted_at: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );
    if (error) throw dbRefusal(error);
    return { tagId };
  }

  private async deleteTag(mutation: MutationEnvelope): Promise<unknown> {
    this.requireTagScope(mutation);
    const tagId = requireString(mutation.payload.tagId, 'tagId');
    // Soft delete, so the removal reaches the owner's other devices through the
    // cursor rather than vanishing from only one.
    const { error } = await this.caller
      .from('category_tags')
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', tagId);
    if (error) throw dbRefusal(error);
    return { tagId };
  }

  // ────────────────────────────────── personal finance (A48) ──
  // A personal record's scope is suffixed (`<profileId>:personal`). The server
  // is only a relay: `data` is stored as sent (all sums are computed on the
  // device), so there is nothing to validate beyond the record kind and the
  // scope. owner_user_id is set from the identity, never the payload.
  private requirePersonalScope(mutation: MutationEnvelope): void {
    if (mutation.groupId !== personalScope(this.profileId)) {
      throw new HttpError(
        403,
        'NOT_OWNER',
        'A personal record may only be written under its own owner',
      );
    }
  }

  private requirePackScope(mutation: MutationEnvelope): void {
    if (mutation.groupId !== packInstallsScope(this.profileId)) {
      throw new HttpError(403, 'NOT_OWNER', 'A pack install belongs to its own owner');
    }
  }

  /**
   * Record that somebody installed a pack.
   *
   * The categories themselves are not written here: they arrive as ordinary
   * `tag.create` mutations queued beside this one, because a packed category is
   * an ordinary category and giving it a privileged write path would make it
   * something else. This row only says which pack they came from — enough for
   * the shelf to show "installed" and for a later version to offer what is new.
   *
   * The pack must be one we have published. `packs` is readable by
   * `authenticated` only where `status = 'published'`, so reading it as the
   * caller is the check: a draft or an unlisted pack simply is not there.
   */
  private async installPack(mutation: MutationEnvelope): Promise<unknown> {
    this.requirePackScope(mutation);
    const installId = requireString(mutation.payload.installId, 'installId');
    const packId = requireString(mutation.payload.packId, 'packId');
    const version = Number.isFinite(mutation.payload.version)
      ? Math.max(1, Math.trunc(mutation.payload.version as number))
      : 1;

    const { data: pack, error: lookupError } = await this.caller
      .from('packs')
      .select('id')
      .eq('id', packId)
      .maybeSingle();
    if (lookupError) throw lookupFailed(lookupError);
    if (!pack) throw new HttpError(404, 'NO_SUCH_PACK', 'No such pack');

    const { error } = await this.caller.from('pack_installs').upsert(
      {
        id: installId,
        owner_user_id: this.profileId,
        pack_id: packId,
        version,
        deleted_at: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );
    if (error) throw dbRefusal(error);
    return { installId };
  }

  /** Uninstall. A soft delete, so the tombstone reaches their other devices —
   *  and only of this row: the categories the pack wrote are the person's own by
   *  now, and taking them back would rewrite what they have already filed. */
  private async uninstallPack(mutation: MutationEnvelope): Promise<unknown> {
    this.requirePackScope(mutation);
    const installId = requireString(mutation.payload.installId, 'installId');
    const { error } = await this.caller
      .from('pack_installs')
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', installId);
    if (error) throw dbRefusal(error);
    return { installId };
  }

  // ────────────────────────────────── pinned groups ──
  // A pin's scope is suffixed (`<profileId>:group_pins`), like a tag's — see
  // the `group_pins` migration for why the table carries no foreign key to
  // `groups` and why writing it is a plain RLS-scoped upsert rather than a
  // SECURITY DEFINER RPC (ADR-013: a definer function is for doing what your
  // own grants would not allow, and writing a row you already own is not
  // that). `this.caller`, not `this.service`, so RLS is what actually holds.
  private requireGroupPinScope(mutation: MutationEnvelope): void {
    if (mutation.groupId !== groupPinsScope(this.profileId)) {
      throw new HttpError(403, 'NOT_OWNER', 'A pin may only be written under its own owner');
    }
  }

  /** Pin a group. Upsert by `pinId` — the client derives it from (owner,
   *  group), so two devices pinning the same group offline write the same
   *  row and the second is a no-op replay of the first, never a duplicate. */
  private async setGroupPin(mutation: MutationEnvelope): Promise<unknown> {
    this.requireGroupPinScope(mutation);
    const pinId = requireString(mutation.payload.pinId, 'pinId');
    const groupId = requireString(mutation.payload.groupId, 'groupId');
    const { error } = await this.caller.from('group_pins').upsert(
      {
        id: pinId,
        owner_user_id: this.profileId,
        group_id: groupId,
        deleted_at: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );
    if (error) throw dbRefusal(error);
    return { pinId, groupId };
  }

  /** Unpin. A soft delete, so the tombstone reaches the owner's other devices
   *  through the cursor rather than only vanishing from this one. */
  private async clearGroupPin(mutation: MutationEnvelope): Promise<unknown> {
    this.requireGroupPinScope(mutation);
    const pinId = requireString(mutation.payload.pinId, 'pinId');
    const { error } = await this.caller
      .from('group_pins')
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', pinId);
    if (error) throw dbRefusal(error);
    return { pinId };
  }

  // ─────────────────────────────────── muted groups ──
  // A pin's twin (see the `group_mutes` migration): the same owner-scoped,
  // RLS-held upsert and soft delete, written as the caller. What a mute does
  // lives in `waves_claim_push_notifications`, not here.
  private requireGroupMuteScope(mutation: MutationEnvelope): void {
    if (mutation.groupId !== groupMutesScope(this.profileId)) {
      throw new HttpError(403, 'NOT_OWNER', 'A mute may only be written under its own owner');
    }
  }

  /** Mute a group. Upsert by the derived `muteId`, so two devices muting the
   *  same group offline write one row. */
  private async setGroupMute(mutation: MutationEnvelope): Promise<unknown> {
    this.requireGroupMuteScope(mutation);
    const muteId = requireString(mutation.payload.muteId, 'muteId');
    const groupId = requireString(mutation.payload.groupId, 'groupId');
    const { error } = await this.caller.from('group_mutes').upsert(
      {
        id: muteId,
        owner_user_id: this.profileId,
        group_id: groupId,
        deleted_at: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );
    if (error) throw dbRefusal(error);
    return { muteId, groupId };
  }

  /** Unmute. A soft delete, so it reaches the owner's other devices. */
  private async clearGroupMute(mutation: MutationEnvelope): Promise<unknown> {
    this.requireGroupMuteScope(mutation);
    const muteId = requireString(mutation.payload.muteId, 'muteId');
    const { error } = await this.caller
      .from('group_mutes')
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', muteId);
    if (error) throw dbRefusal(error);
    return { muteId };
  }

  /**
   * Write a personal record, merging it field by field instead of replacing it.
   *
   * This used to be one `upsert` of the whole `data` blob, which meant the last
   * device to sync silently replaced the other's work even when the two of them
   * had changed nothing in common — a phone fixing an amount and a tablet
   * re-categorising the same record in the same minute, and one of those edits
   * gone, with no conflict and no trace. The merge (`@waves/core`'s `lww.ts`) is
   * per field, so only a genuine collision on the same field has to pick a
   * winner.
   *
   * WHY A READ THEN A WRITE IS SAFE HERE.
   *
   * Merging needs the stored row, and reading it before writing it is a race:
   * two devices syncing the same record at once would both read the same
   * version, and the second would overwrite the first's merge — the original bug
   * wearing a hat. So the write is a compare-and-swap rather than an overwrite.
   * `personal_records.updated_seq` is assigned by a BEFORE INSERT OR UPDATE
   * trigger out of a per-owner sequence, so it changes on every write and never
   * repeats; `.eq('updated_seq', <what we read>)` makes the update conditional
   * on nothing having happened in between. No rows written means we lost the
   * race, so we read and merge again — free, because the merge is a CRDT join
   * and replaying it changes nothing.
   *
   * The fallback after the last attempt is deliberate. It is the old
   * whole-record write, not a rejection: a rejected mutation is one the client
   * may drop, and dropping it would delete what it made. Losing three
   * compare-and-swaps in a row on one record means two devices are writing that
   * record in the same instant, over and over, and the worst this can then cost
   * is the behaviour that shipped before this paragraph existed.
   */
  private async upsertPersonal(mutation: MutationEnvelope): Promise<unknown> {
    this.requirePersonalScope(mutation);
    return this.upsertRecord(
      mutation,
      'personal_records',
      'owner_user_id',
      this.profileId,
      PERSONAL_RECORD_KINDS,
    );
  }

  /**
   * The merge/CAS body shared by `personal_records` (scoped by owner). See `upsertPersonal`'s history above:
   * read, per-field merge, compare-and-swap on `updated_seq`, a bounded retry,
   * and the old whole-record write as the last resort.
   */
  private async upsertRecord(
    mutation: MutationEnvelope,
    table: 'personal_records',
    scopeColumn: 'owner_user_id' | 'group_id',
    scopeValue: string,
    kinds: readonly string[],
  ): Promise<unknown> {
    const payload = mutation.payload as {
      recordId?: string;
      recordKind?: string;
      data?: Record<string, unknown> | null;
    };
    const recordId = requireString(payload.recordId, 'recordId');
    const recordKind = requireString(payload.recordKind, 'recordKind');
    if (!kinds.includes(recordKind)) {
      throw new HttpError(
        400,
        'VALIDATION_FAILED',
        `Unknown ${table === 'personal_records' ? 'personal' : 'group'} record kind: ${recordKind}`,
      );
    }
    const data =
      payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
        ? payload.data
        : {};

    for (let attempt = 0; attempt < PERSONAL_MERGE_ATTEMPTS; attempt += 1) {
      const { data: stored, error: readError } = await this.caller
        .from(table)
        .select(`data, updated_seq, ${scopeColumn}`)
        .eq('id', recordId)
        .maybeSingle();
      if (readError) throw dbRefusal(readError);

      if (!stored) {
        const now = Date.now();
        const { error: insertError } = await this.caller.from(table).insert({
          id: recordId,
          [scopeColumn]: scopeValue,
          record_kind: recordKind,
          data: stampFields(null, data, { now, deviceId: 'server' }),
          deleted_at: null,
          updated_at: new Date(now).toISOString(),
        });
        if (!insertError) return { recordId };
        // Another request inserted the same id between our read and our write.
        // Not a failure — go round again and merge against what it wrote.
        if (insertError.code !== '23505') {
          throw dbRefusal(insertError);
        }
        continue;
      }

      // A record id that already lives in another scope is not ours to merge into.
      if ((stored as Record<string, unknown>)[scopeColumn] !== scopeValue) {
        throw new HttpError(403, 'NOT_OWNER', 'That record belongs to somebody else');
      }

      const before =
        stored.data && typeof stored.data === 'object' && !Array.isArray(stored.data)
          ? (stored.data as Record<string, unknown>)
          : {};
      const now = Date.now();
      // `adoptUnstampedEdits` first, because a client that does not stamp its
      // own edits sends the whole blob with stale stamps on everything,
      // including the one field it actually changed. It is the only step that
      // can tell that change apart from a field the client was merely carrying
      // along unchanged — see its doc comment. Without it the merge would
      // discard real edits from every app version already in the field.
      const merged = mergeFields(
        before,
        adoptUnstampedEdits(before, data, { now, deviceId: 'server' }),
        { now },
      );

      const { data: written, error: writeError } = await this.caller
        .from(table)
        .update({
          record_kind: recordKind,
          data: merged,
          // Lets an edit after a remove un-delete the record, matching the tag
          // path and the behaviour this replaced.
          deleted_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', recordId)
        .eq('updated_seq', stored.updated_seq)
        .select('id');
      if (writeError) throw dbRefusal(writeError);
      if (written && written.length > 0) return { recordId };
    }

    // Contended past patience. Write it the old way rather than refusing it,
    // for the reason in the doc comment above. Stamp the blob we leave behind so
    // the next edit has a baseline for per-field merging again.
    const now = Date.now();
    const { error } = await this.caller.from(table).upsert(
      {
        id: recordId,
        [scopeColumn]: scopeValue,
        record_kind: recordKind,
        data: stampFields(null, data, { now, deviceId: 'server' }),
        deleted_at: null,
        updated_at: new Date(now).toISOString(),
      },
      { onConflict: 'id' },
    );
    if (error) throw dbRefusal(error);
    return { recordId };
  }

  private async deletePersonal(mutation: MutationEnvelope): Promise<unknown> {
    this.requirePersonalScope(mutation);
    const recordId = requireString(mutation.payload.recordId, 'recordId');
    const { error } = await this.caller
      .from('personal_records')
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', recordId);
    if (error) throw dbRefusal(error);
    return { recordId };
  }
}

/**
 * Everything in these groups since the client's cursor.
 *
 * Read as the caller, never as the service role: a client can only ever be sent
 * rows its own RLS policies already allow, so widening the sync set can never
 * accidentally widen what it can see (ADR-013).
 *
 * The new cursor is the group's own `updated_seq`. That is safe because
 * `waves_next_group_seq` takes the sequence by updating the groups row, which
 * holds a row lock until commit — so within a group, sequence order and commit
 * order are the same and no lower-numbered row can appear after a higher one.
 */
export async function pull(
  caller: SupabaseClient,
  groupIds: Set<string>,
  cursors: Record<string, number>,
  profileId: string,
  mustInclude: ReadonlySet<string> = new Set(),
  caps: ReadonlySet<string> = new Set(),
  app: AppSchema = 'public',
): Promise<{ changes: SyncChange[]; cursors: Record<string, number>; hasMore: boolean }> {
  const changes: SyncChange[] = [];
  const nextCursors: Record<string, number> = {};
  // Set whenever any table returned a full page, so at least one scope's cursor
  // was pinned below its high-water and more rows remain. The client drains them
  // by re-syncing promptly instead of waiting out the poll interval.
  let hasMore = false;

  // The personal scope is keyed by the caller's own user id (A34). It rides the
  // same cursor map as the groups, but it is not a group — drop it here so the
  // group loop does not waste a `groups` lookup on it.
  groupIds.delete(profileId);

  // Ghost merges (A38) ride a second personal scope, keyed distinctly so it does
  // not share a cursor with captures. Must equal `ghostMergesScope(profileId)`
  // in @waves/core; inlined to keep the edge bundle free of that import.
  const gmScope = `${profileId}:ghost_merges`;
  groupIds.delete(gmScope);

  // The category-tag catalog (extends TDR §8) rides a third personal scope, its
  // own suffixed key so it shares a cursor with neither captures nor ghost
  // merges. Must equal `categoryTagsScope(profileId)` in @waves/core.
  const tagScope = `${profileId}:category_tags`;
  groupIds.delete(tagScope);

  // The personal-finance ledger (A48) rides a fourth personal scope, its own
  // suffixed key. Must equal `personalScope(profileId)` in @waves/core.
  const pfScope = `${profileId}:personal`;
  groupIds.delete(pfScope);

  // Installed packs ride a fifth personal scope, its own suffixed key. Must
  // equal `packInstallsScope(profileId)` in @waves/core.
  const packScope = `${profileId}:pack_installs`;
  groupIds.delete(packScope);

  // Pinned groups ride a sixth personal scope, its own suffixed key. Must
  // equal `groupPinsScope(profileId)` in @waves/core.
  const pinScope = groupPinsScope(profileId);
  groupIds.delete(pinScope);

  // Muted groups ride a seventh personal scope. Must equal
  // `groupMutesScope(profileId)` in @waves/core.
  const muteScope = groupMutesScope(profileId);
  groupIds.delete(muteScope);

  // Every group's own row in one query rather than one lookup per group. The
  // per-group `maybeSingle` was the first of twelve serial round trips each
  // group cost, and twelve of anything serial is what made a five-group first
  // sync take seconds.
  // A group id is a bare uuid; every personal scope key carries a ':<name>'
  // suffix (':ghost_merges', ':category_tags', ':personal'). The deletes above
  // drop the *current* caller's scope keys, but a stale cursor from a previous
  // account slips past them: a re-login leaves the old '<oldId>:ghost_merges'
  // cursor in the client, it is sent on every poll, and its uuid no longer
  // matches the computed `gmScope`, so the exact-key delete misses it. Handed to
  // a uuid column ('.in(id, …)' on groups, '.eq(group_id, …)' per group) it is
  // the '22P02 invalid input syntax for type uuid: "<id>:ghost_merges"' that
  // floods the logs every poll. Keep only bare ids so no scoped key can reach a
  // uuid column, whatever account minted it.
  let groupList = [...groupIds].filter((id) => !id.includes(':'));
  const groupRows = new Map<string, Record<string, unknown>>();
  if (groupList.length > 0) {
    const { data, error } = await caller.from(ownGroupRows(app)).select('*').in('id', groupList);
    if (error) throw new HttpError(500, 'INTERNAL', error.message);
    for (const row of data ?? []) {
      const record = row as Record<string, unknown>;
      groupRows.set(String(record.id), record);
    }
  }

  // Fresh = no cursor yet. Take the most recently active few per pull (groups made
  // offline always ride along); left-out ones get no cursor, so they stay fresh.
  const isFresh = (id: string) => !cursors[id];
  const fresh = groupList
    .filter((id) => isFresh(id) && !mustInclude.has(id) && groupRows.has(id))
    // updated_seq is a per-group counter, so only updated_at compares across groups.
    .sort(
      (a, b) =>
        Date.parse(String(groupRows.get(b)?.updated_at ?? 0)) -
        Date.parse(String(groupRows.get(a)?.updated_at ?? 0)),
    );
  const leftOut = new Set(fresh.slice(FRESH_GROUPS_PER_PULL));
  if (leftOut.size > 0) {
    hasMore = true;
    groupList = groupList.filter((id) => !leftOut.has(id));
  }

  /**
   * One group's slice of the pull: its own row, then every child table.
   *
   * The child reads are independent — different tables, one shared `since`, no
   * ordering between them — so they go out together and the group costs one
   * round trip instead of eleven. `Promise.all` keeps the old failure semantics
   * exactly: the first rejection propagates and the whole pull fails, because a
   * failed read must never look like "nothing changed".
   */
  const pullGroup = async (
    groupId: string,
  ): Promise<{ changes: SyncChange[]; cursor: number; truncated: boolean } | null> => {
    const since = cursors[groupId] ?? 0;
    const group = groupRows.get(groupId);
    // Left the group, or never was in it: nothing to say, and no cursor either.
    if (!group) return null;

    const highWater = Number(group.updated_seq ?? 0);
    const groupChanges: SyncChange[] = [];

    // The group's cursor covers every child table below, and may only advance to
    // a seq under which ALL of them have been fully delivered. A table capped at
    // MAX_ROWS_PER_TABLE has more rows past its last delivered seq, so it pins the
    // cursor there and the next pull resumes from it. Previously the cursor jumped
    // straight to `highWater`, so a table with more than a page of changes since
    // `since` had its overflow skipped for good — worst case, a fresh device
    // joining a group with >500 expenses synced only the first page and lost the
    // rest. Starts at highWater and is dragged down by any truncated table.
    let groupCursor = Math.max(highWater, since);
    let truncated = false;

    if (highWater > since) {
      groupChanges.push({ table: 'groups', groupId, seq: highWater, row: group });
    }

    const tablesToRead = GROUP_TABLES.filter(([table]) => {
      if (app === 'business' && !isBusinessTable(table)) return false;
      if (table.startsWith('company_') && group.type !== 'company') return false;
      return highWater > since || !GROUP_SEQ_STAMPED_TABLES.has(table);
    });
    const pages = await Promise.all(
      tablesToRead.map(async ([table, select]) => {
        const { data, error } = await caller
          .from(table)
          .select(select)
          .eq('group_id', groupId)
          .gt('updated_seq', since)
          .order('updated_seq', { ascending: true })
          .limit(MAX_ROWS_PER_TABLE);

        // A failed read must never look like "nothing changed" — that is how a
        // client silently ends up with half a ledger.
        if (error) throw new HttpError(500, 'PULL_FAILED', `${table}: ${error.message}`);
        return { table, rows: data ?? [] };
      }),
    );

    for (const { table, rows } of pages) {
      for (const row of rows) {
        const record = row as Record<string, unknown>;
        groupChanges.push({
          table,
          groupId,
          seq: Number(record.updated_seq ?? 0),
          row:
            table === 'company_entries' && !caps.has('advance_writeoff')
              ? downlevelEntryRow(record)
              : record,
        });
      }
      if (rows.length === MAX_ROWS_PER_TABLE) {
        // Truncated page: rows ordered by ascending updated_seq, so the last one
        // is the highest we delivered. Pin the group cursor there — nothing past
        // it in this table has been sent yet.
        const lastSeq = Number((rows[rows.length - 1] as Record<string, unknown>).updated_seq ?? 0);
        if (lastSeq < groupCursor) groupCursor = lastSeq;
        truncated = true;
      }
    }

    return { changes: groupChanges, cursor: groupCursor, truncated };
  };

  // Groups go out in waves rather than one at a time. Bounded rather than all at
  // once: a member of thirty groups would otherwise open thirty × eleven
  // connections in one breath, and the pooler — not the loop — would become the
  // thing making this slow.
  for (let index = 0; index < groupList.length; index += GROUP_CONCURRENCY) {
    const wave = groupList.slice(index, index + GROUP_CONCURRENCY);
    const results = await Promise.all(wave.map((groupId) => pullGroup(groupId)));
    wave.forEach((groupId, position) => {
      const result = results[position];
      if (!result) return;
      for (const change of result.changes) changes.push(change);
      nextCursors[groupId] = result.cursor;
      if (result.truncated) hasMore = true;
    });
  }

  /**
   * The personal scopes, fetched together.
   *
   * Each is one owner-filtered table on its own cursor, with nothing to say to
   * the others — so they were four serial round trips for no reason. Read as the
   * caller throughout, so owner-only RLS is what guarantees the rows are theirs;
   * that is the same safety property the group reads above rely on, and it does
   * not change with the ordering.
   *
   * A user is never a member of a group whose id equals their own, so the
   * captures key cannot collide with a group's.
   */
  const personalScopes = [
    // A34: the caller's own captures, keyed by their user id.
    { table: 'captures', column: 'owner_user_id', scope: profileId, as: 'captures' },
    // A38: the caller's own ghost merges, pull-only. The mirror keys every row
    // by a string `id`, but ghost_merges has a composite PK and no id column —
    // so one is synthesised below from member_id, unique within an owner.
    { table: 'ghost_merges', column: 'owner', scope: gmScope, as: 'ghost_merges' },
    // Extends TDR §8: the caller's own category-tag catalog.
    { table: 'category_tags', column: 'owner_user_id', scope: tagScope, as: 'category_tags' },
    // A48: the caller's own personal-finance ledger. Tombstones (deleted_at set)
    // ride the pull like every soft delete.
    {
      table: 'personal_records',
      column: 'owner_user_id',
      scope: pfScope,
      as: 'personal_records',
    },
    // The packs this person has installed. The packs themselves are not pulled:
    // a catalogue of what we publish is not the user's data, and mirroring it
    // would make every shelf browse an offline read of a stale shelf.
    {
      table: 'pack_installs',
      column: 'owner_user_id',
      scope: packScope,
      as: 'pack_installs',
    },
    // The groups this person has pinned. `group_pins` carries no foreign key
    // to `groups` (see the migration), so a pin naming a group the puller
    // cannot see is pulled anyway — the client's own join against the groups
    // it already has is what makes that invisible rather than wrong.
    {
      table: 'group_pins',
      column: 'owner_user_id',
      scope: pinScope,
      as: 'group_pins',
    },
    // The groups this person has muted — like pins, pulled to nobody else.
    {
      table: 'group_mutes',
      column: 'owner_user_id',
      scope: muteScope,
      as: 'group_mutes',
    },
  ] as const;

  // Of these a business has only its mutes; the rest is the person's own Waves.
  const scopes =
    app === 'business'
      ? personalScopes.filter((entry) => entry.table === 'group_mutes')
      : personalScopes;
  const personalPages = await Promise.all(
    scopes.map(async (entry) => {
      const since = cursors[entry.scope] ?? 0;
      const { data, error } = await caller
        .from(entry.table)
        .select('*')
        .eq(entry.column, profileId)
        .gt('updated_seq', since)
        .order('updated_seq', { ascending: true })
        .limit(MAX_ROWS_PER_TABLE);
      if (error) throw new HttpError(500, 'PULL_FAILED', `${entry.table}: ${error.message}`);
      return { entry, since, rows: data ?? [] };
    }),
  );

  for (const { entry, since, rows } of personalPages) {
    let highWater = since;
    for (const row of rows) {
      const record = row as Record<string, unknown>;
      const seq = Number(record.updated_seq ?? 0);
      changes.push({
        table: entry.as,
        groupId: entry.scope,
        seq,
        row: entry.as === 'ghost_merges' ? { ...record, id: record.member_id } : record,
      });
      if (seq > highWater) highWater = seq;
    }
    nextCursors[entry.scope] = highWater;
    if (rows.length === MAX_ROWS_PER_TABLE) hasMore = true;
  }

  return { changes, cursors: nextCursors, hasMore };
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new HttpError(400, 'VALIDATION_FAILED', `${field} is required`);
  }
  return value;
}

/** A non-empty list of `{ memberId, amount }` lines (a repeating expense's payers or shares). */
function requireLines(value: unknown, field: string): { memberId: string; amount: string }[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new HttpError(400, 'VALIDATION_FAILED', `${field} must be a non-empty list`);
  }
  return value.map((line) => {
    const row = line as { memberId?: unknown; amount?: unknown } | null;
    if (!row || typeof row.memberId !== 'string' || typeof row.amount !== 'string') {
      throw new HttpError(400, 'VALIDATION_FAILED', `${field} lines need memberId and amount text`);
    }
    return { memberId: row.memberId, amount: row.amount };
  });
}

/**
 * A required field whose explicit `null` means "clear it". Missing is not the
 * same thing as clearing, and a non-text value is a malformed sync payload.
 */
function nullableString(value: unknown, field: string): string | null {
  if (value === null) return null;
  return requireString(value, field);
}

/** Optional text that may be absent/null, but may not be some other shape. */
function optionalText(value: unknown, field: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') {
    throw new HttpError(400, 'VALIDATION_FAILED', `${field} must be text`);
  }
  return value;
}

/**
 * A string the client may legitimately leave out.
 *
 * Blank and whitespace-only collapse to null rather than travelling on as '':
 * the database's "no name" is NULL, and an empty string stored there is a name
 * that renders as nothing everywhere instead of falling back to the members.
 *
 * Absent and *wrong* are not the same thing, though, and this is a boundary:
 * the request body is cast to `SyncRequest`, never parsed, so a payload can
 * carry anything. Folding a number or an object into null would make a
 * malformed `group.update` silently **clear** a name somebody chose — a
 * destructive answer to a client bug. Only null and undefined mean "not given";
 * anything else is refused and says so.
 */
/** A group photo's content type: an image or a PDF, never video. The RPC checks again. */
const TRIP_PHOTO_CONTENT_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
]);
function tripPhotoContentType(value: unknown): string {
  if (typeof value !== 'string' || !TRIP_PHOTO_CONTENT_TYPES.has(value)) {
    throw new HttpError(400, 'VALIDATION_FAILED', 'contentType must be an image or a PDF');
  }
  return value;
}

/** A group photo's day, 'YYYY-MM-DD', or null/absent for none. */
function tripPhotoDay(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError(400, 'VALIDATION_FAILED', 'day must be YYYY-MM-DD');
  }
  return value;
}

/** A dependent's birth year: a whole number, or null/absent for none. The range is the RPC's. */
function dependentBirthYear(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new HttpError(400, 'VALIDATION_FAILED', 'birthYear must be a whole number');
  }
  return value;
}

function optionalString(value: unknown, field: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') {
    throw new HttpError(400, 'VALIDATION_FAILED', `${field} must be text`);
  }
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

/**
 * The payment method is a tag the client picks from a fixed set. Anything the
 * server does not recognise — a future value, a typo, a client bug — becomes
 * null rather than a rejected sync: it is a hint, and a wrong hint must never
 * block the capture it rides on. Null passes through untouched.
 */
// In step with `PaymentMethod` in @waves/core, which is a type only.
const PAYMENT_METHODS = new Set(['cash', 'upi', 'credit', 'debit', 'forex']);
function normalisePaymentMethod(value: unknown): string | null {
  return typeof value === 'string' && PAYMENT_METHODS.has(value) ? value : null;
}

/** The six design-system tints a custom tag may carry (kept in step with the
 *  client's `TINTS`); anything else is coerced to a safe default. Used to
 *  validate a tag's own tint in `upsertTag`; the denormalised category snapshot
 *  is validated by `sanitiseCategoryMeta` in @waves/core. */
const TAG_TINTS = new Set(['lilac', 'pink', 'mint', 'peach', 'sky', 'coral']);

/** Turn a thrown error into the vocabulary the client's queue understands. */
// The database raises 'CODE: detail' or a bare 'CODE' (ADMIN_ONLY, GROUP_DELETED).
const RAISED_CODE = /^([A-Z][A-Z_]+)(?::|$)/;

/**
 * SQLSTATEs, and PostgREST's own codes, that say "not now" rather than "no":
 * connection trouble (08), serialization failure and deadlock (40), out of
 * connections, memory or disk (53), a cancelled or timed-out statement and a
 * server going down (57), a storage fault (58), a lock not available, a database
 * that is read-only for the moment, PostgREST unable to reach the database
 * (PGRST000 to 003), and a session that expired while the batch was running.
 *
 * A list of what is temporary, not of what is final: the phone retries a
 * temporary answer every half minute with no limit, and holds back every later
 * change in that group meanwhile. So a code nobody has thought of is a refusal,
 * which the person sees and can retry or discard.
 */
const TEMPORARY = /^(?:(?:08|40|53|57|58)[0-9A-Z]{3}|55P03|25006|PGRST00[0-3]|PGRST30[13])$/;

/**
 * A database error as an HttpError: a 4xx when it is a refusal, a 503 when it is
 * temporary (`SyncSession.apply` then has the phone keep the change and retry).
 * The raw text can quote table and constraint names, so it is logged here and
 * the caller gets only the raised code (the app matches PHONE_NOT_VALID,
 * SHARE_MISMATCH and friends in code + message) or a fixed line.
 */
export function dbRefusal(error: { message: string; code?: string }): HttpError {
  console.error('sync refusal:', error.message);
  if (error.code && TEMPORARY.test(error.code)) {
    return new HttpError(503, 'UNAVAILABLE', SAFE_REFUSAL);
  }
  const raised =
    /\b[A-Z]{2,}(?:_[A-Z]+)+\b/.exec(error.message)?.[0] ?? RAISED_CODE.exec(error.message)?.[1];
  // Postgres and PostgREST always send a code. Without one the answer came from
  // in between (supabase-js on a failed fetch, a gateway's 502 or 504 page).
  if (!error.code && !raised) return new HttpError(503, 'UNAVAILABLE', SAFE_REFUSAL);
  return new HttpError(400, 'VALIDATION_FAILED', raised ?? SAFE_REFUSAL);
}

const SAFE_REFUSAL = 'That change could not be saved';

/**
 * Whether a database error is a refusal: it carries a code, and not a TEMPORARY
 * one. The same change would fail the same way every time, so retrying it would
 * only hold back every later change in its group. An error with no database code
 * (a failed fetch, a fault of our own) says nothing either way and is retried.
 */
function isFinal(code: unknown): boolean {
  return (
    typeof code === 'string' &&
    /^(?:(?=.*[0-9])[0-9A-Z]{5}|PGRST[0-9]{3})$/.test(code) &&
    !TEMPORARY.test(code)
  );
}

/** A read made on the way to a write, under the same rule. */
function lookupFailed(error: { message: string; code?: string }): HttpError {
  return isFinal(error.code) ? dbRefusal(error) : new HttpError(500, 'INTERNAL', error.message);
}

function classify(error: unknown): { code: string; message: string } {
  if (error instanceof HttpError) return { code: error.code, message: error.message };

  // A raw PostgrestError / RPC failure is a plain object ({ message, code,
  // details, hint }), not an Error — so `String(error)` flattens it to the
  // literal "[object Object]", which then reached the banner as the reason and
  // told the user nothing. Read the object's own `message` before falling back,
  // so the DB's own words (RAISE EXCEPTION text, RLS 42501, SHARE_MISMATCH …)
  // survive to the screen and to Sentry.
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' &&
          error !== null &&
          typeof (error as { message?: unknown }).message === 'string'
        ? (error as { message: string }).message
        : String(error);
  // The database raises 'UNKNOWN_MEMBER: ...', 'NOT_A_MEMBER: ...' and friends;
  // keep its own word for what went wrong rather than flattening to INTERNAL.
  const raised = RAISED_CODE.exec(message)?.[1];
  if (raised) {
    console.error('sync refusal:', message);
    return { code: raised, message: raised };
  }

  const wrapped = (error as { code?: string })?.code;
  console.error('sync refusal:', message);
  if (wrapped === '42501') return { code: 'NOT_A_MEMBER', message: SAFE_REFUSAL };

  return { code: 'VALIDATION_FAILED', message: SAFE_REFUSAL };
}

/** `memberId` for a company entry create: null only for a company-paid entry (the RPC enforces who may). */
function companyPaidMemberId(payload: Record<string, unknown>): string | null {
  const data = payload.data as Record<string, unknown> | null | undefined;
  if (data?.paidByCompany === true) {
    if (payload.memberId !== null && payload.memberId !== undefined) {
      throw new HttpError(400, 'VALIDATION_FAILED', 'A company-paid entry has no memberId');
    }
    return null;
  }
  return requireString(payload.memberId, 'memberId');
}

function checkedCompanyEntry(
  entryKind: string,
  data: Record<string, unknown>,
  creating: boolean,
): Record<string, unknown> {
  checkCompanyEntry(entryKind, data, creating);
  return data;
}

function companyData(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'VALIDATION_FAILED', 'business data must be an object');
  }
  const data = value as Record<string, unknown>;
  const keys = [
    'amount',
    'category',
    'days',
    'rateMinor',
    'calcMode',
    'occurredOn',
    'note',
    'direction',
    'vendor',
    'gstin',
    'invoiceNo',
    'gstRateBps',
    'gstAmountMinor',
    'distanceKm',
    'distanceUnit',
    'fromText',
    'toText',
    'projectId',
    'fundingManagerId',
    'paidByCompany',
  ];
  for (const [key, field] of Object.entries(data)) {
    if (
      !keys.includes(key) ||
      (field !== null &&
        (key === 'gstRateBps'
          ? typeof field !== 'number' || !Number.isInteger(field) || field < 0 || field > 10000
          : key === 'paidByCompany'
            ? typeof field !== 'boolean'
            : typeof field !== 'string'))
    ) {
      throw new HttpError(400, 'VALIDATION_FAILED', `Invalid business field: ${key}`);
    }
  }
  if (
    data.distanceUnit !== undefined &&
    data.distanceUnit !== null &&
    data.distanceUnit !== 'km' &&
    data.distanceUnit !== 'mi'
  ) {
    throw new HttpError(400, 'VALIDATION_FAILED', 'Invalid business field: distanceUnit');
  }
  for (const key of ['projectId', 'fundingManagerId']) {
    if (data[key] !== undefined && data[key] !== null) companyUuid(data[key], key);
  }
  for (const key of ['amount', 'rateMinor', 'gstAmountMinor']) {
    if (data[key] !== undefined && data[key] !== null) companyDecimal(data[key], key);
  }
  for (const key of ['days', 'distanceKm']) {
    if (data[key] !== undefined && data[key] !== null) companyDecimal(data[key], key, false, true);
  }
  return data;
}

function requireInteger(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
    throw new HttpError(400, 'VALIDATION_FAILED', `${field} must be a positive integer`);
  }
  return value;
}

function companyUuidList(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || value.length > 200) companyInvalid(field);
  return value.map((v) => companyUuid(v, field)!);
}
function companySignedDecimal(value: unknown, field: string): string {
  if (typeof value !== 'string' || !/^-?\d{1,19}$/.test(value)) companyInvalid(field);
  if (BigInt(value) > 9223372036854775807n || BigInt(value) < -9223372036854775807n)
    companyInvalid(field);
  return value as string;
}
/** Trimmed text of 1-500 characters (a reason or a name); optional ones may be null. */
function companyReason(value: unknown, field: string, required: boolean): string | null {
  if (value === null || value === undefined || (typeof value === 'string' && !value.trim())) {
    if (required) companyInvalid(field);
    return null;
  }
  if (typeof value !== 'string' || value.trim().length > 500) companyInvalid(field);
  return (value as string).trim();
}
/** Up to 10 trimmed, non-empty names (the database also rejects duplicates and over-long ones). */
function companyVendorCategories(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 10) companyInvalid('categories');
  return (value as unknown[]).map((c) => {
    if (typeof c !== 'string' || !c.trim() || c.trim().length > 40) companyInvalid('categories');
    return (c as string).trim();
  });
}
/** Order body: the database checks every item; this only keeps the shape and size sane. */
function companyOrderData(payload: Record<string, unknown>): Record<string, unknown> {
  const items = payload.items;
  if (!Array.isArray(items) || items.length < 1 || items.length > 50) companyInvalid('items');
  return {
    expectedOn: payload.expectedOn ? companyDate(payload.expectedOn, 'expectedOn') : null,
    note: companyReason(payload.note ?? null, 'note', false),
    items: (items as Record<string, unknown>[]).map((i) => ({
      name: requireString(i?.name, 'name'),
      qty: requireString(i?.qty, 'qty'),
      unit: requireString(i?.unit, 'unit'),
      unitPrice: companyDecimal(i?.unitPrice, 'unitPrice'),
    })),
  };
}
/** Details card body: known keys, strings or null; the database checks each format. */
const CARD_KEYS = [
  'bankName',
  'bankAccount',
  'ifsc',
  'upi',
  'pan',
  'address',
  'phone',
  'email',
  'gstin',
  'note',
];
function companyCardData(value: unknown): Record<string, string | null> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) companyInvalid('data');
  const d = value as Record<string, unknown>;
  for (const k of Object.keys(d)) if (!CARD_KEYS.includes(k)) companyInvalid(k);
  const out: Record<string, string | null> = {};
  for (const k of CARD_KEYS) {
    const v = d[k];
    if (v !== null && v !== undefined && (typeof v !== 'string' || v.length > 500))
      companyInvalid(k);
    out[k] = typeof v === 'string' ? v : null;
  }
  return out;
}
/** The one tax line of a document: a short label and a rate in basis points (18% = 1800). */
function companyDocTax(value: unknown): { label: string; bp: number } | null {
  if (value === null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) companyInvalid('tax');
  const { label, bp } = value as { label?: unknown; bp?: unknown };
  if (typeof label !== 'string' || !label.trim() || label.trim().length > 24) companyInvalid('tax');
  if (typeof bp !== 'number' || !Number.isInteger(bp) || bp < 1 || bp > 10000)
    companyInvalid('tax');
  return { label: (label as string).trim(), bp: bp as number };
}
/** Estimate / bill body: shape-checked here, amounts recomputed by the database. */
function companyDocData(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) companyInvalid('data');
  const d = value as Record<string, unknown>;
  const items = d.items;
  if (!Array.isArray(items) || items.length < 1 || items.length > 50) companyInvalid('items');
  if (d.docType !== 'estimate' && d.docType !== 'bill') companyInvalid('docType');
  return {
    docType: d.docType,
    customerName: companyReason(d.customerName, 'customerName', true),
    customerPhone: companyReason(d.customerPhone ?? null, 'customerPhone', false),
    docDate: companyDate(d.docDate, 'docDate'),
    discountMinor: companyDecimal(d.discountMinor ?? '0', 'discountMinor'),
    // Absent keeps the saved link; null clears it.
    ...(d.clientId === undefined ? {} : { clientId: companyUuid(d.clientId, 'clientId', true) }),
    ...(d.inquiryId === undefined
      ? {}
      : { inquiryId: companyUuid(d.inquiryId, 'inquiryId', true) }),
    // Absent keeps the saved due date; null clears it.
    ...(d.dueOn === undefined
      ? {}
      : { dueOn: d.dueOn === null ? null : companyDate(d.dueOn, 'dueOn') }),
    // Absent keeps the saved tax; null clears it.
    ...(d.tax === undefined ? {} : { tax: companyDocTax(d.tax) }),
    notes:
      d.notes === null || d.notes === undefined || d.notes === ''
        ? null
        : typeof d.notes === 'string' && d.notes.trim().length <= 1000
          ? d.notes.trim() || null
          : companyInvalid('notes'),
    items: (items as unknown[]).map((raw) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) companyInvalid('items');
      const i = raw as Record<string, unknown>;
      return {
        description: companyReason(i.description, 'description', true),
        qtyMilli: companyDecimal(i.qtyMilli, 'qtyMilli'),
        rateMinor: companyDecimal(i.rateMinor, 'rateMinor'),
      };
    }),
  };
}
function companyMemberData(p: Record<string, unknown>): Record<string, unknown> {
  return {
    name: companyReason(p.name, 'name', true),
    managerId: companyUuid(p.managerId ?? null, 'managerId', true),
    projectIds: companyUuidList(p.projectIds ?? [], 'projectIds'),
  };
}
function companyWageLines(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 500) companyInvalid('lines');
  const modes = ['typed', 'days_rate', 'fixed_weekly', 'fixed_monthly', 'hours_rate', 'qty_rate'];
  const seen = new Set<string>();
  return value.map((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) companyInvalid('lines');
    const l = raw as Record<string, unknown>;
    if (!modes.includes(l.calcMode as string)) companyInvalid('calcMode');
    const id = companyUuid(l.paymentEntryId, 'paymentEntryId')!;
    if (seen.has(id.toLowerCase())) companyInvalid('lines');
    seen.add(id.toLowerCase());
    return {
      paymentEntryId: id,
      memberId: companyUuid(l.memberId, 'memberId'),
      projectId: companyUuid(l.projectId ?? null, 'projectId', true),
      fundingManagerId: companyUuid(l.fundingManagerId ?? null, 'fundingManagerId', true),
      calcMode: l.calcMode,
      days: l.days == null ? null : companyDecimal(l.days, 'days', false, true),
      rateMinor: l.rateMinor == null ? null : companyDecimal(l.rateMinor, 'rateMinor'),
      fixedMinor: l.fixedMinor == null ? null : companyDecimal(l.fixedMinor, 'fixedMinor'),
      claimIds: companySelection(l.claimIds, 'claimIds', false),
      ...companySplits(l.splits),
      ...companyWageExtras(l),
      expectedGrossMinor: companyDecimal(l.expectedGrossMinor, 'expectedGrossMinor'),
      expectedRecoveryMinor: companyDecimal(l.expectedRecoveryMinor, 'expectedRecoveryMinor'),
      expectedNetMinor: companyDecimal(l.expectedNetMinor, 'expectedNetMinor'),
      note: companyReason(l.note ?? null, 'note', false),
    };
  });
}
/** Optional decimal number with at most `places` decimals; omitted when absent so old payloads keep their shape. */
function companyOptionalNumber(
  value: unknown,
  field: string,
  places: number,
  key: string,
): Record<string, string> {
  if (value === undefined || value === null) return {};
  if (typeof value !== 'string' || !new RegExp(`^\\d{1,9}(?:\\.\\d{1,${places}})?$`).test(value))
    companyInvalid(field);
  return { [key]: value };
}
/** Pay type and rates saved on a person; each only when sent. */
function companyRatePay(p: Record<string, unknown>): Record<string, unknown> {
  const types = ['daily', 'weekly', 'monthly', 'hourly', 'piece'];
  const out: Record<string, unknown> = {};
  if (p.payType != null) {
    if (typeof p.payType !== 'string' || !types.includes(p.payType)) companyInvalid('payType');
    out.p_pay_type = p.payType;
    out.p_pay_amount_minor = companyDecimal(p.payAmountMinor, 'payAmountMinor');
  }
  if (p.hourlyRateMinor != null)
    out.p_hourly_rate_minor = companyDecimal(p.hourlyRateMinor, 'hourlyRateMinor');
  if (p.otRateMinor != null) out.p_ot_rate_minor = companyDecimal(p.otRateMinor, 'otRateMinor');
  return out;
}
/** Contractor wage fields (hours, piece qty, overtime, recovery, deductions, rounding, part pay); emitted only when present. */
function companyWageExtras(l: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, places] of [
    ['hours', 2],
    ['qty', 3],
    ['otHours', 2],
  ] as const)
    Object.assign(out, companyOptionalNumber(l[k], k, places, k));
  for (const k of ['otRateMinor', 'recoveryMinor', 'paidMinor', 'dueMinor'])
    if (l[k] != null) out[k] = companyDecimal(l[k], k);
  if (l.unitLabel != null) out.unitLabel = companyReason(l.unitLabel, 'unitLabel', false);
  if (l.roundingMinor != null) {
    if (typeof l.roundingMinor !== 'string' || !/^-?\d{1,18}$/.test(l.roundingMinor))
      companyInvalid('roundingMinor');
    out.roundingMinor = l.roundingMinor;
  }
  if (l.deductions != null && !(Array.isArray(l.deductions) && l.deductions.length === 0)) {
    if (!Array.isArray(l.deductions) || l.deductions.length > 5) companyInvalid('deductions');
    out.deductions = l.deductions.map((raw: unknown) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) companyInvalid('deductions');
      const d = raw as Record<string, unknown>;
      return {
        label: companyReason(d.label, 'label', true),
        amountMinor: companyDecimal(d.amountMinor, 'amountMinor'),
      };
    });
  }
  return out;
}
/** Wage base divided across sites; emitted only when present so older payloads keep their request hash. */
function companySplits(value: unknown): { splits?: unknown[] } {
  if (value == null || (Array.isArray(value) && value.length === 0)) return {};
  if (!Array.isArray(value) || value.length > 20) companyInvalid('splits');
  return {
    splits: value.map((raw) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) companyInvalid('splits');
      const x = raw as Record<string, unknown>;
      return {
        projectId: companyUuid(x.projectId, 'projectId'),
        amountMinor: companyDecimal(x.amountMinor, 'amountMinor'),
      };
    }),
  };
}
function companyInvalid(field: string): never {
  throw new HttpError(400, 'VALIDATION_FAILED', `Invalid business field: ${field}`);
}
function companyNonnegativeInteger(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 2147483647)
    companyInvalid(field);
  return value;
}
function companyDecimal(
  value: unknown,
  field: string,
  nullable = false,
  fractional = false,
): string | null {
  if (nullable && value === null) return null;
  if (
    typeof value !== 'string' ||
    !(fractional ? /^\d{1,6}(?:\.\d{1,2})?$/ : /^\d{1,19}$/).test(value)
  )
    companyInvalid(field);
  if (!fractional && BigInt(value) > 9223372036854775807n) companyInvalid(field);
  return value;
}
function companyUuid(value: unknown, field: string, nullable = false): string | null {
  if (nullable && value === null) return null;
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  )
    companyInvalid(field);
  return value;
}
/** Optional 'HH:MM' time of day; null clears it. */
function companyTime(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value))
    companyInvalid('dueTime');
  return value;
}

function companyDate(value: unknown, field: string): string {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    companyInvalid(field);
  return value;
}
function companySelection(value: unknown, field: string, nonempty: boolean): unknown[] {
  if (!Array.isArray(value) || (nonempty && value.length === 0)) companyInvalid(field);
  const ids = new Set<string>();
  for (const item of value) {
    if (
      !item ||
      typeof item !== 'object' ||
      Array.isArray(item) ||
      Object.keys(item).some((k) => !['entryId', 'expectedVersion'].includes(k))
    )
      companyInvalid(field);
    const id = companyUuid(item.entryId, field)!;
    requireInteger(item.expectedVersion, field);
    if (item.expectedVersion > 2147483647 || ids.has(id.toLowerCase())) companyInvalid(field);
    ids.add(id.toLowerCase());
  }
  return value;
}
function companyPolicies(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) companyInvalid('policies');
  const p = value as Record<string, unknown>;
  if (
    p.version !== 1 ||
    !Array.isArray(p.rules) ||
    p.rules.length > 500 ||
    Object.keys(p).some((k) => !['version', 'rules'].includes(k))
  )
    companyInvalid('policies');
  const ids = new Set<string>();
  for (const rule of p.rules) {
    if (
      !rule ||
      typeof rule !== 'object' ||
      Array.isArray(rule) ||
      typeof rule.id !== 'string' ||
      !rule.id.length ||
      rule.id.length > 120 ||
      ids.has(rule.id)
    )
      companyInvalid('policies');
    ids.add(rule.id);
    companyDecimal(rule.limitMinor, 'limitMinor');
    if (!['warn', 'block'].includes(rule.effect)) companyInvalid('policies');
    if (rule.type === 'receipt_above') {
      if (
        rule.effect !== 'warn' ||
        Object.keys(rule).some((k) => !['id', 'type', 'limitMinor', 'effect'].includes(k))
      )
        companyInvalid('policies');
    } else if (rule.type === 'period_limit') {
      if (
        typeof rule.target !== 'string' ||
        !COMPANY_TAG_KEY_RE.test(rule.target) ||
        !['day', 'month'].includes(rule.period) ||
        Object.keys(rule).some(
          (k) => !['id', 'type', 'target', 'period', 'limitMinor', 'effect'].includes(k),
        )
      )
        companyInvalid('policies');
    } else if (rule.type === 'capital') {
      if (
        rule.effect !== 'warn' ||
        !['in', 'out'].includes(rule.direction) ||
        typeof rule.at !== 'string' ||
        rule.at.length > 40 ||
        (rule.by !== undefined && rule.by !== null && typeof rule.by !== 'string') ||
        Object.keys(rule).some(
          (k) => !['id', 'type', 'limitMinor', 'effect', 'direction', 'by', 'at'].includes(k),
        )
      )
        companyInvalid('policies');
    } else if (rule.type === 'company_cap') {
      const days = rule.days;
      if (
        rule.effect !== 'warn' ||
        !['days', 'week', 'month', 'year'].includes(rule.period) ||
        (rule.period === 'days'
          ? !Number.isInteger(days) || days < 1 || days > 9999
          : days !== undefined) ||
        Object.keys(rule).some(
          (k) => !['id', 'type', 'limitMinor', 'effect', 'period', 'days'].includes(k),
        )
      )
        companyInvalid('policies');
    } else companyInvalid('policies');
  }
  return value;
}

const COMPANY_TAG_KEY_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;
function companyTag(
  value: unknown,
  stored: boolean,
): Record<string, unknown> & { key: string; label: string; unit?: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) companyInvalid('tags');
  const t = value as Record<string, unknown>;
  const allowed = stored ? ['key', 'label', 'unit', 'hidden', 'addedBy'] : ['key', 'label', 'unit'];
  if (
    Object.keys(t).some((key) => !allowed.includes(key)) ||
    typeof t.key !== 'string' ||
    !COMPANY_TAG_KEY_RE.test(t.key) ||
    typeof t.label !== 'string' ||
    !t.label.trim().length ||
    [...t.label].length > 40 ||
    (t.unit !== undefined &&
      (typeof t.unit !== 'string' || !t.unit.length || [...t.unit].length > 16)) ||
    (t.hidden !== undefined && typeof t.hidden !== 'boolean') ||
    (t.addedBy !== undefined &&
      (typeof t.addedBy !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t.addedBy)))
  )
    companyInvalid('tags');
  return t as Record<string, unknown> & { key: string; label: string; unit?: string };
}

/**
 * For each company group a non-owner belongs to, the member ids this caller can read (RLS decides, so it is
 * exactly the people whose entries they may hold). A group is left out when the list
 * could not be read in full, so a failure can never make a phone discard data.
 */
/**
 * Company groups only: the birthday rows, events and clients the caller can read right now. RLS hides a row the
 * moment access is revoked (a birthday switched off, removal from an event) without sending a tombstone,
 * so the phone drops whatever is not on this list. A group whose list could not be read completely is left out.
 */
async function companyCalendarVisible(
  caller: SupabaseClient,
  groupIds: readonly string[],
): Promise<
  Record<
    string,
    { dates: string[]; events: string[]; clients: string[]; tickets: string[]; files?: string[] }
  >
> {
  const out: Record<
    string,
    { dates: string[]; events: string[]; clients: string[]; tickets: string[]; files?: string[] }
  > = {};
  if (groupIds.length === 0) return out;
  const groups = await caller.from('groups').select('id').eq('type', 'company').in('id', groupIds);
  if (groups.error) return out;
  const PAGE = 1000;
  const ids = async (table: string, groupId: string): Promise<string[] | null> => {
    const all: string[] = [];
    for (let from = 0; from < PAGE * 5; from += PAGE) {
      const page = await caller
        .from(table)
        .select('id')
        .eq('group_id', groupId)
        .order('id')
        .range(from, from + PAGE - 1);
      if (page.error) return null;
      all.push(...(page.data ?? []).map((row) => row.id as string));
      if ((page.data ?? []).length < PAGE) return all;
    }
    return null;
  };
  await Promise.all(
    (groups.data ?? []).map(async ({ id }) => {
      const [dates, events, clients, tickets, folders, files] = await Promise.all([
        ids('company_member_dates', id as string),
        ids('company_events', id as string),
        ids('company_clients', id as string),
        ids('company_tickets', id as string),
        ids('company_file_folders', id as string),
        ids('company_files', id as string),
      ]);
      if (dates && events && clients && tickets)
        out[id as string] = {
          dates,
          events,
          clients,
          tickets,
          // Left out when unreadable, so a failure never makes a phone drop its files.
          ...(folders && files ? { files: [...folders, ...files] } : {}),
        };
    }),
  );
  return out;
}

async function companyVisibleMembers(
  caller: SupabaseClient,
  groupIds: readonly string[],
): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  if (groupIds.length === 0) return out;
  const groups = await caller.from('groups').select('id').eq('type', 'company').in('id', groupIds);
  if (groups.error) return out;
  const PAGE = 1000;
  await Promise.all(
    (groups.data ?? []).map(async ({ id }) => {
      const ids: string[] = [];
      let complete = false;
      for (let from = 0; from < PAGE * 5; from += PAGE) {
        const page = await caller
          .from('group_members')
          .select('id')
          .eq('group_id', id)
          .order('id')
          .range(from, from + PAGE - 1);
        if (page.error) break;
        ids.push(...(page.data ?? []).map((row) => row.id as string));
        if ((page.data ?? []).length < PAGE) {
          complete = true;
          break;
        }
      }
      if (complete) out[id as string] = ids;
    }),
  );
  return out;
}
