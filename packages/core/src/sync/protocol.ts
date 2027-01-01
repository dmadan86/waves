/**
 * Sync protocol types (ADR-005 / TDR §4). Defined in M0 so the client, the
 * `/sync` edge function and the tests all compile against one contract; the
 * engine that uses them lands in M2.
 *
 * Every mutation carries a client-generated UUID which is the idempotency key —
 * the server upserts by it, so replaying a queue after a crash or a flaky
 * network can never double-post an expense.
 */

import { deterministicId } from '../ids';
import { MoneyError, MoneyErrorCode, type CurrencyCode } from '../money/currency';
import type { CategoryMeta } from '../category/catalog';
import type { MemberId, SplitParams } from '../split/types';
import type { SettlementAllocation, SettlementStatus } from '../balances/types';

export enum MutationKind {
  ExpenseCreate = 'expense.create',
  ExpenseUpdate = 'expense.update',
  ExpenseDelete = 'expense.delete',
  ExpenseRestore = 'expense.restore',
  SettlementCreate = 'settlement.create',
  SettlementTransition = 'settlement.transition',
  MemberAddGhost = 'member.add_ghost',
  GroupCreate = 'group.create',
  GroupUpdate = 'group.update',
  // Personal-scope kinds (TDR A34). A capture is an expense caught before it has
  // a group — it carries no members and no split, so it cannot be an `expenses`
  // row (that table is group-scoped, NOT NULL). It rides the same offline queue
  // under a *personal scope*: the envelope's `groupId` slot holds the owner's
  // user id, so ordering is per-user and the server authorises by ownership
  // rather than group membership. `capture.assign` records the moment a capture
  // became a real expense in some group; the expense itself is a normal
  // `expense.create` on that group's scope.
  CaptureCreate = 'capture.create',
  CaptureUpdate = 'capture.update',
  CaptureDelete = 'capture.delete',
  CaptureAssign = 'capture.assign',
  // Personal-scope kinds for the user's expense-tag catalog (extends TDR §8).
  // Like captures they ride a personal scope, but their own cursor key
  // (`categoryTagsScope`) so the two do not share a cursor. A create/update is an
  // upsert by `tagId`; a built-in the person hides or reorders gets an override
  // row through the same upsert. Delete soft-removes a custom tag.
  TagCreate = 'tag.create',
  TagUpdate = 'tag.update',
  TagDelete = 'tag.delete',
  // Trip plan + budgets (A23) — group-scoped, so unlike captures these carry a
  // real group id in the envelope and are authorised by membership. Plan items
  // get create/update/delete; a personal budget is a single upsert with an
  // explicit clear; the overall budget stays admin-gated through its own kind.
  PlanItemCreate = 'plan_item.create',
  PlanItemUpdate = 'plan_item.update',
  PlanItemDelete = 'plan_item.delete',
  // A repeating group expense (a flat's monthly rent). Group-scoped and authorised
  // by membership, like the plan: any live member creates, edits, pauses, resumes
  // or stops one. The rule is the only thing queued — the expenses it produces
  // are posted by the server generator, never by a client, so a rule made offline
  // cannot double-post when two phones come back at once.
  GroupRecurringCreate = 'group_recurring.create',
  GroupRecurringUpdate = 'group_recurring.update',
  // What each household member plans to bring in each month. A plan, never an expense.
  GroupIncomeSet = 'group_income.set',
  GroupIncomeDelete = 'group_income.delete',
  // Company expenses (Phase 1). Group-scoped like the plan; the server decides
  // who may write what (an employee only their own expense / bata, an admin any
  // entry) and RLS decides who may read it (an employee only their own rows).
  CompanyEntryCreate = 'company_entry.create',
  CompanyEntryUpdate = 'company_entry.update',
  CompanyEntryVoid = 'company_entry.void',
  CompanyEntryTransition = 'company_entry.transition',
  CompanyMemberRateSet = 'company_member.rate_set',
  CompanySettingsSet = 'company.settings_set',
  CompanyTagAdd = 'company_tag.add',
  CompanyTagsSet = 'company_tags.set',
  CompanyPoliciesSet = 'company.policies_set',
  CompanyMileageRateSet = 'company.mileage_rate_set',
  CompanyDistanceUnitSet = 'company.distance_unit_set',
  CompanyReimburse = 'company.reimburse',
  // Phase 4: team, projects, manager pools and the wage run. The server decides
  // who may do what (owner / the employee's own manager); the client hides the rest.
  CompanyMemberAdd = 'company_member.add',
  CompanyMemberAssign = 'company_member.assign',
  CompanyMemberProjectsSet = 'company_member.projects_set',
  CompanyMemberEmployeeIdSet = 'company_member.employee_id_set',
  CompanyDepartmentsSet = 'company_departments.set',
  CompanyMemberDepartmentSet = 'company_member.department_set',
  CompanyAttendanceSet = 'company_attendance.set',
  CompanyWorkSet = 'company_work.set',
  CompanyWorkRemove = 'company_work.remove',
  CompanyCalendarSettingsSet = 'company_calendar.settings_set',
  CompanyHolidaySet = 'company_holiday.set',
  CompanyHolidayRemove = 'company_holiday.remove',
  CompanyLeaveSet = 'company_leave.set',
  CompanyLeaveDecide = 'company_leave.decide',
  CompanyLeaveRemove = 'company_leave.remove',
  CompanyLeaveTypeSet = 'company_leave_type.set',
  CompanyLeaveTypeRemove = 'company_leave_type.remove',
  CompanyEventSet = 'company_event.set',
  CompanyEventRemove = 'company_event.remove',
  CompanyDatesSet = 'company_dates.set',
  CompanyProjectSet = 'company_project.set',
  CompanyPoolPost = 'company_pool.post',
  CompanyWagePay = 'company_wage.pay',
  /** Pay (part of) the wages still due to a person, with no new wage period. */
  CompanyWageDuePay = 'company_wage.due_pay',
  CompanySecondApprovalSet = 'company.second_approval_set',
  // Vendors: a named payee with a ledger (bill / advance / payment) against the company.
  CompanyVendorSet = 'company_vendor.set',
  CompanyVendorRemove = 'company_vendor.remove',
  CompanyVendorEntryCreate = 'company_vendor_entry.create',
  CompanyVendorEntryReview = 'company_vendor_entry.review',
  CompanyVendorEntryVoid = 'company_vendor_entry.void',
  CompanyVendorEntryReceived = 'company_vendor_entry.received',
  // A vendor's own bill: edit while pending; "not received" on a payment; one reply to a rejection; remind about an unpaid bill.
  CompanyVendorEntryUpdate = 'company_vendor_entry.update',
  CompanyVendorEntryDispute = 'company_vendor_entry.dispute',
  CompanyVendorEntryReply = 'company_vendor_entry.reply',
  CompanyVendorEntryRemind = 'company_vendor_entry.remind',
  // Clients and inquiries (one record with a stage); notes are append-only text.
  CompanyClientSet = 'company_client.set',
  CompanyClientRemove = 'company_client.remove',
  CompanyClientNoteAdd = 'company_client_note.add',
  // A client has many inquiries (INQ-001...) and several assigned people.
  CompanyInquirySet = 'company_inquiry.set',
  CompanyInquiryReject = 'company_inquiry.reject',
  CompanyInquiryRemove = 'company_inquiry.remove',
  CompanyClientAssign = 'company_client.assign',
  // Complaints: a ticket for a client, assigned to an employee; escalation is derived from its due time.
  CompanyTicketSet = 'company_ticket.set',
  CompanyTicketStatus = 'company_ticket.status',
  CompanyTicketCommentAdd = 'company_ticket_comment.add',
  CompanyTicketRemove = 'company_ticket.remove',
  // Details card (contact + bank), one per side. Owner sets the company's; owner, owning manager or the vendor set a vendor's.
  CompanyDetailsSet = 'company_details.set',
  CompanyVendorDetailsSet = 'company_vendor_details.set',
  // Material orders: the company creates/edits/cancels; the vendor accepts, rejects or marks delivered.
  CompanyVendorOrderSet = 'company_vendor_order.set',
  CompanyVendorOrderStatus = 'company_vendor_order.status',
  // Estimates and bills (owners; managers for their own). The server numbers them and recomputes totals.
  CompanyDocSave = 'company_doc.save',
  CompanyDocStatus = 'company_doc.status',
  CompanyDocConvert = 'company_doc.convert',
  CompanyDocPayment = 'company_doc.payment',
  CompanyDocVoid = 'company_doc.void',
  MemberBudgetSet = 'member_budget.set',
  MemberBudgetClear = 'member_budget.clear',
  GroupBudgetSet = 'group_budget.set',
  CategoryBudgetSet = 'category_budget.set',
  // The trip's shared exchange rate for one currency, in the group row's
  // `fx_rates` map. Admin-gated in its RPC like the budgets; a null ratio clears
  // that currency's entry.
  GroupFxRateSet = 'group_fx_rate.set',
  // Personal-scope kinds for the private personal-finance ledger (A48): solo
  // expenses/income, recurring rules, loans and monthly budgets. Like captures
  // they ride a personal scope, under their own suffixed cursor
  // (`personalScope`). One generic upsert/delete pair covers all four record
  // kinds; `recordKind` in the payload says which, and the `data` blob is opaque
  // to the server, which only relays it. A delete is a soft tombstone.
  // A pack somebody installed, under their own suffixed scope
  // (`packInstallsScope`). Installing is two things at once — the tags, written
  // as ordinary `tag.create`s, and this row saying which pack they came from —
  // and both ride the queue, so installing a pack works with no signal.
  PackInstall = 'pack.install',
  PackUninstall = 'pack.uninstall',
  PersonalUpsert = 'personal.upsert',
  PersonalDelete = 'personal.delete',
  // One person's pin on one group, under its own suffixed scope
  // (`groupPinsScope`). A pin is a preference about a group, not a property of
  // it: it sorts that group to the top of *this* person's lists and the other
  // members never learn it exists, which is why it cannot live on the shared
  // `groups` row. Set is an upsert keyed by a pin id the client derives from
  // (owner, group), so two devices pinning offline write the same row; clear is
  // a soft tombstone, so an unpin reaches the person's other devices.
  GroupPinSet = 'group_pin.set',
  GroupPinClear = 'group_pin.clear',
  // One person's mute on one group, under `groupMutesScope`: pushes about that
  // group stop reaching them. A pin's twin in shape and for the same reasons —
  // personal, derived id, soft tombstone — see the `group_mutes` migration.
  GroupMuteSet = 'group_mute.set',
  GroupMuteClear = 'group_mute.clear',
  // Family groups (TDR A87). Labels only: none of these moves a share or a
  // balance. Each is applied by the sync function calling a definer RPC as the
  // caller, so who may do what (admin / self / whoever added the kid) is
  // decided in SQL; the client only hides what it knows will be refused.
  /** Set or clear one member's relationship (admin: anyone; a member: themselves). */
  MemberRelationshipSet = 'member.relationship_set',
  /** Add or edit a dependent (a kid with no account), by the id the phone chose. */
  DependentSet = 'dependent.set',
  /** Remove a dependent (a tombstone). */
  DependentRemove = 'dependent.remove',
  /** Mark an expense as "for" one dependent, or clear it (null). Never changes shares. */
  ExpenseDependentSet = 'expense.dependent_set',
  // Group Photos (TDR A88, docs/group-photos.md): the revived trip album as a
  // group's Photos tab. Group-scoped and never money. The bytes are PUT to the
  // `trip-photos` R2 bucket through r2-sign first; these only record the row.
  // Any member adds, links and unlinks; the uploader or an admin captions,
  // replaces and deletes. Each is a definer RPC called as the caller, so that
  // rule lives in SQL; the client only hides what it knows will be refused.
  /** Add a photo or PDF already uploaded to R2, by the id the phone chose. */
  TripPhotoAdd = 'trip_photo.add',
  /** Set or clear a photo's caption (uploader or admin). */
  TripPhotoCaption = 'trip_photo.caption',
  /** Show a photo on one more bill of the same group (any member). */
  TripPhotoLink = 'trip_photo.link',
  /** Take a photo off one bill; the photo stays in Photos (any member). */
  TripPhotoUnlink = 'trip_photo.unlink',
  /** Point a photo at new bytes, keeping id, caption and links (uploader or admin). */
  TripPhotoReplace = 'trip_photo.replace',
  /** Delete a photo everywhere, links included (uploader or admin). A tombstone. */
  TripPhotoDelete = 'trip_photo.delete',
}

/** The content types a group photo may be: images, or a PDF document. No video. */
export const TRIP_PHOTO_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
] as const;
export type TripPhotoContentType = (typeof TRIP_PHOTO_CONTENT_TYPES)[number];

/**
 * `trip_photo.add`. `photoId` is client-chosen and the idempotency key.
 * `storagePath` is the R2 key (`<groupId>/…`) in the `trip-photos` bucket the
 * phone already uploaded to; the bytes are not on the wire. `expenseId` lands
 * it already linked to that bill (the "add to this bill" path).
 */
export interface TripPhotoAddPayload {
  readonly photoId: string;
  readonly storagePath: string;
  readonly contentType: TripPhotoContentType;
  readonly expenseId?: string | null;
  /** The day it belongs to, 'YYYY-MM-DD'. */
  readonly day?: string | null;
  readonly caption?: string | null;
}
/** `trip_photo.caption`. Null or blank clears it. */
export interface TripPhotoCaptionPayload {
  readonly photoId: string;
  readonly caption: string | null;
}
/** `trip_photo.link` and `trip_photo.unlink`. */
export interface TripPhotoLinkPayload {
  readonly photoId: string;
  readonly expenseId: string;
}
/** `trip_photo.replace`. The new bytes are already uploaded under the group. */
export interface TripPhotoReplacePayload {
  readonly photoId: string;
  readonly storagePath: string;
  readonly contentType: TripPhotoContentType;
}
export interface TripPhotoDeletePayload {
  readonly photoId: string;
}

/** `member.relationship_set`. `relationship` is a `FamilyRelationship`, or null to clear. */
export interface MemberRelationshipSetPayload {
  readonly memberId: string;
  readonly relationship: string | null;
}
/** `dependent.set`. `relationship` is a `DependentRelationship`. */
export interface DependentSetPayload {
  readonly id: string;
  readonly name: string;
  readonly relationship: string;
  readonly birthYear: number | null;
}
export interface DependentRemovePayload {
  readonly id: string;
}
/** `expense.dependent_set`. `dependentId` null clears the tag. */
export interface ExpenseDependentSetPayload {
  readonly expenseId: string;
  readonly dependentId: string | null;
}

export interface MutationEnvelope<K extends MutationKind = MutationKind, P = unknown> {
  /** Client-generated UUID v4. The idempotency key. */
  readonly clientMutationId: string;
  readonly kind: K;
  readonly groupId: string;
  /** Client clock, ISO instant. Advisory only — the server orders by receipt. */
  readonly clientCreatedAt: string;
  readonly payload: P;
  /** Local retry counter; not sent to the server. */
  readonly attempts?: number;
}

export interface ExpenseCreatePayload {
  readonly expenseId: string;
  readonly description: string;
  readonly category?: string;
  readonly expenseDate: string;
  readonly currency: CurrencyCode;
  readonly amount: string; // bigint serialised as a decimal string
  readonly splitParams: SplitParams;
  readonly participants: readonly MemberId[];
  readonly payers: Readonly<Record<MemberId, string>>;
  readonly receiptId?: string | null;
  readonly notes?: string | null;
  /** How the money moved: cash | credit | debit | forex. Optional. */
  readonly paymentMethod?: PaymentMethod | null;
  /**
   * An anyone-with-link view of the owner's OWN cloud copy of the receipt, so
   * group members can see the bill (E3). Optional and null unless the owner
   * explicitly opted in; the image itself never touches Waves.
   */
  readonly receiptShareUrl?: string | null;
  /**
   * Denormalised {label, icon, tint} of a custom tag (extends TDR §8), so a
   * group member without the author's catalog still renders it. Null/omitted for
   * a built-in category, which every client resolves from its own list.
   */
  readonly categoryMeta?: CategoryMeta | null;
  /**
   * Where the spend happened (A43), set only on explicit opt-in. A {lat, lng,
   * name} snapshot — the name is reverse-geocoded on the device that captured
   * it, so a member reading the expense sees a place, not two numbers. Null/
   * omitted unless the person tapped "Add location"; never a background track,
   * and never part of the split or a balance.
   */
  readonly location?: ExpenseLocation | null;
  /**
   * Which sub-event (of the group's `eventTemplate`) this spend belongs to —
   * 'mehendi' | 'sangeet' | … (`event-organizer.md`). Optional and null unless
   * the group is an Event with a template and the person tagged it; never part
   * of the split or a balance, like `category`.
   */
  readonly subEventId?: string | null;
  /**
   * This expense is a part-payment to a vendor with a balance still owing
   * (`event-organizer.md`). Optional, defaults to false server-side.
   */
  readonly isDeposit?: boolean;
  /** What is still owed, in minor units of `currency`. Null unless `isDeposit`. */
  readonly balanceDueMinor?: string | null;
  /** When the balance above is due (ISO date). Null unless `isDeposit`. */
  readonly balanceDueDate?: string | null;
  /** The time of day the person chose (ISO instant, UTC); null/absent keeps
   *  whatever the server already has, or none on a new expense. */
  readonly occurredAt?: string | null;
  /** "Paid to": who outside the group the money went to. Absent (an older
   *  build) keeps what the server already has; '' clears it. */
  readonly payee?: string | null;
  /** "Work expense (to claim)". Absent (an older build) keeps what the server
   *  already has; true/false replaces it. */
  readonly reimbursable?: boolean | null;
}

/** The four ways an expense is paid for; optional everywhere it appears. */
export type PaymentMethod = 'cash' | 'upi' | 'credit' | 'debit' | 'forex';

/**
 * Where an expense was incurred (A43). `lat`/`lng` are WGS84 degrees; `name` is
 * an optional reverse-geocoded label ("Third Wave Coffee, Indiranagar") — absent
 * when the lookup failed or ran offline, in which case the UI shows the point on
 * a map instead. A plain snapshot, never part of any ledger maths.
 */
export interface ExpenseLocation {
  readonly lat: number;
  readonly lng: number;
  readonly name?: string | null;
}

export interface ExpenseUpdatePayload extends ExpenseCreatePayload {
  /** Version the client edited, so the server can detect a concurrent edit. */
  readonly baseVersionNo: number;
}

export interface ExpenseDeletePayload {
  readonly expenseId: string;
}

export interface SettlementCreatePayload {
  readonly settlementId: string;
  /** Recorded by the payee: shown confirmed in the overlay (the server creates it confirmed). */
  readonly confirmed?: boolean;
  readonly from: MemberId;
  readonly to: MemberId;
  readonly currency: CurrencyCode;
  readonly amount: string;
  readonly method: 'upi' | 'cash' | 'bank' | 'other';
  readonly note?: string | null;
  /** The day the money moved, YYYY-MM-DD. Omitted by older builds (the server dates it today). */
  readonly paidAt?: string | null;
  /** The total of the plan transfer being paid (B-368); omitted by older builds. */
  readonly owed?: string;
  readonly allocations?: readonly { expenseId: string; amount: string }[];
}

export interface SettlementTransitionPayload {
  readonly settlementId: string;
  readonly to: SettlementStatus;
}

/**
 * A captured expense with no group yet (TDR A34). Everything a normal expense
 * knows *before* there are members to split it among: what it cost, roughly
 * what for, when, and the receipt behind it. No payer, no participants, no
 * split — those are decided at assignment, against a specific group's members.
 */
export interface CaptureCreatePayload {
  readonly captureId: string;
  readonly description: string;
  readonly category?: string | null;
  readonly expenseDate: string;
  readonly currency: CurrencyCode;
  readonly amount: string; // bigint serialised as a decimal string
  readonly notes?: string | null;
  /** Storage path of the receipt photo, owner-scoped; null when none. */
  readonly photoPath?: string | null;
  /** On-device OCR text (ADR-008 / A5), kept so assignment can prefill. */
  readonly rawText?: string | null;
  /** Parsed receipt fields, if the scan produced any. */
  readonly parsed?: Readonly<Record<string, unknown>> | null;
  /** How it was paid: 'cash' | 'credit' | 'debit' | 'forex'. Null until chosen. */
  readonly paymentMethod?: string | null;
  /** Intended destination group, chosen up front; null means decide later. */
  readonly targetGroupId?: string | null;
  /** Denormalised custom-tag display, carried onto the expense at assignment
   *  (extends TDR §8). Null for a built-in category. */
  readonly categoryMeta?: CategoryMeta | null;
  /** Where the spend happened (A43), carried onto the expense at assignment.
   *  Null unless the owner opted in. See {@link ExpenseLocation}. */
  readonly location?: ExpenseLocation | null;
}

/**
 * A row of the user's personal expense-tag catalog (extends TDR §8). An upsert
 * by `tagId`: a custom tag carries `label`/`icon`/`tint`; a hidden or reordered
 * built-in carries `builtinId` plus its `sortOrder`/`hidden` bookkeeping.
 */
export interface TagUpsertPayload {
  readonly tagId: string;
  /** Set → this row overrides a built-in (its id); null/omitted → a custom tag. */
  readonly builtinId?: string | null;
  readonly label?: string | null;
  readonly icon?: string | null;
  readonly tint?: string | null;
  /** Which picker the tag belongs in: a spending category or an income source.
   *  Omitted reads as `expense`, which is what every tag written before this
   *  field existed was. */
  readonly axis?: 'expense' | 'income' | null;
  /** The pack this tag arrived from, if any. Provenance for the catalog to
   *  show — never a dependency: the tag outlives the pack being uninstalled. */
  readonly packId?: string | null;
  readonly sortOrder: number;
  readonly hidden: boolean;
}

export type TagCreatePayload = TagUpsertPayload;
export type TagUpdatePayload = TagUpsertPayload;

export interface TagDeletePayload {
  readonly tagId: string;
}

/** Editing a capture before it is assigned. Last write wins — a capture has one owner and no versions. */
export type CaptureUpdatePayload = CaptureCreatePayload;

export interface CaptureDeletePayload {
  readonly captureId: string;
}

/**
 * Records that a capture turned into a real expense. The expense itself is a
 * normal {@link ExpenseCreatePayload} on the target group's scope; this only
 * closes the capture so it leaves the inbox and cannot be assigned twice.
 */
export interface CaptureAssignPayload {
  readonly captureId: string;
  /** The group the expense was created in. */
  readonly groupId: string;
  /** The expense the capture became. */
  readonly expenseId: string;
}

/**
 * Trip plan + budgets (A23). Amounts are minor-unit decimal strings, like every
 * other money field on the wire. `itemId` is client-chosen and the idempotency
 * key, so a replayed create returns the same row.
 */
export interface PlanItemCreatePayload {
  readonly itemId: string;
  readonly day: string;
  readonly title: string;
  readonly startsAt?: string | null;
  readonly note?: string | null;
  readonly category?: string | null;
  readonly plannedMinor?: string | null;
  readonly currency?: CurrencyCode | null;
}

export interface PlanItemUpdatePayload {
  readonly itemId: string;
  readonly day?: string;
  readonly title?: string;
  readonly startsAt?: string | null;
  readonly note?: string | null;
  readonly category?: string | null;
  readonly plannedMinor?: string | null;
  readonly done?: boolean;
  readonly expenseId?: string | null;
  /** Fields to clear to NULL — maps to the RPC's `p_clear text[]`. Only the
   *  nullable plan-item columns; anything else the RPC would ignore anyway. */
  readonly clear?: readonly PlanItemClearField[];
}

/** The nullable plan-item columns a {@link PlanItemUpdatePayload} may clear. */
export type PlanItemClearField = 'starts_at' | 'note' | 'category' | 'planned_minor' | 'expense_id';

export interface PlanItemDeletePayload {
  readonly itemId: string;
}

export interface MemberBudgetSetPayload {
  readonly amountMinor: string;
  readonly currency?: CurrencyCode | null;
  readonly visibility: 'private' | 'group';
}

/** One side of a rule's stored expense: a member and what they paid / owe. */
export interface GroupRecurringLine {
  readonly memberId: MemberId;
  /** Minor units as a decimal string. */
  readonly amount: string;
}

/**
 * A repeating group expense. `payers` and `shares` are the expense already
 * computed on the phone (the split maths lives in @waves/core), each summing to
 * `amount`; the server checks that and never re-derives it. `ruleId` is
 * client-chosen and the idempotency key, so a replayed create returns the same
 * rule.
 */
export interface GroupRecurringCreatePayload {
  readonly ruleId: string;
  readonly description: string;
  readonly category?: string | null;
  readonly currency: CurrencyCode;
  readonly amount: string;
  readonly splitType: string;
  readonly splitParams: unknown;
  readonly payers: readonly GroupRecurringLine[];
  readonly shares: readonly GroupRecurringLine[];
  readonly notes?: string | null;
  readonly cadence: 'weekly' | 'semimonthly' | 'monthly' | 'yearly';
  readonly interval: number;
  readonly secondDay?: number | null;
  readonly anchorDate: string;
  readonly endDate?: string | null;
  /** The first occurrence is an expense the person just added by hand, so the
   *  rule starts at the one after it (that date must not be posted twice). */
  readonly skipFirst?: boolean;
}

/**
 * Edit, pause, resume or stop. Keys are the RPC's own (snake_case); an absent
 * key leaves the value alone and `end_date: null` clears the end. `stopped` is
 * final.
 */
export interface GroupRecurringPatch {
  readonly status?: 'active' | 'paused' | 'stopped';
  readonly description?: string;
  readonly category?: string | null;
  readonly currency?: CurrencyCode;
  readonly amount?: string;
  readonly split_type?: string;
  readonly split_params?: unknown;
  readonly payers?: readonly GroupRecurringLine[];
  readonly shares?: readonly GroupRecurringLine[];
  readonly notes?: string | null;
  readonly cadence?: 'weekly' | 'semimonthly' | 'monthly' | 'yearly';
  readonly interval?: number;
  readonly second_day?: number | null;
  readonly anchor_date?: string;
  readonly end_date?: string | null;
}

export interface GroupRecurringUpdatePayload {
  readonly ruleId: string;
  readonly patch: GroupRecurringPatch;
}

/** Make or edit an income plan (an upsert by `planId`; the currency is fixed on first save). */
export interface GroupIncomeSetPayload {
  readonly planId: string;
  readonly memberId: string;
  readonly label: string;
  readonly kind: 'salary' | 'pension' | 'business' | 'rent' | 'other';
  /** Minor units as a decimal string. */
  readonly amountMinor: string;
  readonly currency: CurrencyCode;
  readonly dayOfMonth: number;
  readonly active: boolean;
}

export interface GroupIncomeDeletePayload {
  readonly planId: string;
}

/** The fields of a company entry the client may set (the server recomputes bata). */
export interface CompanyEntryData {
  /** Minor units as a decimal string. Ignored by the server for `days_rate`. */
  readonly amount?: string;
  readonly category?: string | null;
  readonly days?: string | null;
  readonly rateMinor?: string | null;
  readonly calcMode?: 'typed' | 'days_rate' | 'fixed_weekly' | 'fixed_monthly' | 'distance_rate';
  /** Phase 4: the site, and the manager whose pool pays (an advance / reimbursement). */
  readonly projectId?: string | null;
  readonly fundingManagerId?: string | null;
  /** Create only: the company paid directly (memberId null; owners and managers only). */
  readonly paidByCompany?: boolean;
  /** Optional GST / vendor details (India, INR expenses). Money as decimal strings. */
  readonly vendor?: string | null;
  readonly gstin?: string | null;
  readonly invoiceNo?: string | null;
  readonly gstRateBps?: number | null;
  readonly gstAmountMinor?: string | null;
  /** Mileage: the distance (decimal string, two places) in `distanceUnit`; the rate is `rateMinor` per unit. */
  readonly distanceKm?: string | null;
  /** 'km' or 'mi'; absent means km (an older app). */
  readonly distanceUnit?: 'km' | 'mi' | null;
  readonly fromText?: string | null;
  readonly toText?: string | null;
  readonly occurredOn?: string;
  readonly note?: string | null;
  readonly direction?: 'company_to_employee' | 'employee_to_company' | null;
}

/** `entryId` is client-chosen and the idempotency key. */
export interface CompanyEntryCreatePayload {
  readonly entryId: string;
  /** null only for a company-paid entry (`data.paidByCompany`). */
  readonly memberId: string | null;
  readonly entryKind: 'expense' | 'advance' | 'allowance' | 'wages' | 'reimbursement';
  readonly data: CompanyEntryData;
}

export interface CompanyEntryUpdatePayload {
  readonly entryId: string;
  readonly patch: CompanyEntryData;
}

export interface CompanyEntryVoidPayload {
  readonly entryId: string;
  readonly reason?: string | null;
}

export interface CompanyEntryTransitionPayload {
  readonly entryId: string;
  readonly to: 'approved' | 'rejected';
  readonly note?: string | null;
  readonly expectedVersion: number;
}

export interface CompanySettingsSetPayload {
  readonly defaultDailyRateMinor: string | null;
  readonly approvalsEnabled: boolean;
}

/** A null rate clears the employee's default daily rate. Admin only. */
export interface CompanyMemberRateSetPayload {
  readonly memberId: string;
  readonly dailyRateMinor: string | null;
  /** Pay type saved on the person; the wage screen prefills from it. Optional: older phones omit all four. */
  readonly payType?: 'daily' | 'weekly' | 'monthly' | 'hourly' | 'piece';
  readonly payAmountMinor?: string;
  readonly hourlyRateMinor?: string;
  readonly otRateMinor?: string;
}

/** Admin: the company's policy rules (`CompanyPolicies`); names the revision it edited. */
export interface CompanyPoliciesSetPayload {
  readonly policies: unknown;
  readonly expectedRevision: number;
}

/** Admin: the per-km rate. `memberId` null is the company default; a null rate clears. */
export interface CompanyMileageRateSetPayload {
  readonly memberId: string | null;
  readonly rateMinor: string | null;
}

/** Admin: the unit new mileage entries default to; existing entries keep their own. */
export interface CompanyDistanceUnitSetPayload {
  readonly unit: 'km' | 'mi';
}

/** Admin: pay one employee's frozen list of claims (and the credits netted in) with one entry. */
export interface CompanyReimbursePayload {
  readonly reimbursementId: string;
  readonly memberId: string;
  readonly claims: readonly { readonly entryId: string; readonly expectedVersion: number }[];
  readonly adjustments: readonly { readonly entryId: string; readonly expectedVersion: number }[];
  readonly cutoff: string;
  readonly paidOn: string;
  readonly expectedAmountMinor: string;
  readonly note: string | null;
}

/** Owner or manager: add an employee. A manager's hire is always on their own team. */
export interface CompanyMemberAddPayload {
  readonly memberId: string;
  readonly name: string;
  readonly managerId?: string | null;
  readonly projectIds?: readonly string[];
}

/** Owner: move an employee to a manager (null = report to the owners); promote via the role mutation. */
export interface CompanyMemberAssignPayload {
  readonly memberId: string;
  readonly managerId: string | null;
  readonly reason: string;
}

/** Owner or the employee's manager: set (or clear with null/blank) the free-text employee ID. */
export interface CompanyMemberEmployeeIdSetPayload {
  readonly memberId: string;
  readonly employeeId: string | null;
}

/** Owner: replace the company's department list (anyone on a removed one is cleared). */
export interface CompanyDepartmentsSetPayload {
  readonly departments: readonly { readonly id: string; readonly name: string }[];
}

/** Owner or the employee's manager: set (null clears) the employee's department. */
export interface CompanyMemberDepartmentSetPayload {
  readonly memberId: string;
  readonly departmentId: string | null;
}

/** Owner or the person's manager: mark one day (status null clears the mark). */
export interface CompanyAttendanceSetPayload {
  readonly memberId: string;
  readonly day: string;
  readonly status: 'present' | 'half' | 'absent' | null;
  readonly note: string | null;
  /** Worked and overtime hours (0 to 24, 2 decimals); omitted = keep, "0" = clear. */
  readonly hours?: string;
  readonly otHours?: string;
}

/** Create/edit a task (owner, manager); the employee it is for may only change status, reason and note. */
export interface CompanyWorkSetPayload {
  readonly taskId: string;
  readonly memberId: string;
  readonly day: string;
  readonly title: string;
  readonly projectId: string | null;
  readonly status: 'todo' | 'doing' | 'done' | 'blocked';
  readonly blockedReason: string | null;
  readonly note: string | null;
  /** Optional time of day, 'HH:MM'. */
  readonly dueTime?: string | null;
  /** The client this task follows up. Absent keeps the saved link; null clears it. */
  readonly clientId?: string | null;
  /** Absent keeps the saved priority (an older client never sends it). */
  readonly priority?: TaskPriority;
  /** The others working on it (max 5, never the responsible memberId). Absent keeps the saved list. */
  readonly helperIds?: readonly string[];
}

export type TaskPriority = 'normal' | 'urgent' | 'very_urgent';
export const TASK_PRIORITIES: readonly TaskPriority[] = ['normal', 'urgent', 'very_urgent'];

export interface CompanyWorkRemovePayload {
  readonly taskId: string;
}

/** Owner: whether holidays and approved sick/casual leave count as paid days in the wage-days prefill. */
export interface CompanyCalendarSettingsSetPayload {
  readonly paidHolidays: boolean;
  readonly paidLeave: boolean;
}
/** Owner: add or edit a holiday (a day or a range). */
export interface CompanyHolidaySetPayload {
  readonly id: string;
  readonly startDay: string;
  readonly endDay: string;
  readonly name: string;
}
export interface CompanyHolidayRemovePayload {
  readonly id: string;
}
export type LeaveKind = 'casual' | 'sick' | 'other';
/** A person asks for their own leave (pending); the owner or their manager records it (approved). */
export interface CompanyLeaveSetPayload {
  readonly id: string;
  readonly memberId: string;
  readonly startDay: string;
  readonly endDay: string;
  readonly halfDay: boolean;
  readonly kind: LeaveKind;
  readonly reason: string | null;
  /** The leave type (policy) this request draws from; null/absent = unspecified, never deducted. */
  readonly leaveTypeId?: string | null;
}
export interface CompanyLeaveDecidePayload {
  readonly id: string;
  readonly approve: boolean;
  readonly note: string | null;
}
export interface CompanyLeaveRemovePayload {
  readonly id: string;
}
/** Owner: create or edit a leave type (policy). Days are in quarters at the finest (0, 0.5, 1 ... 5). */
export interface CompanyLeaveTypeSetPayload {
  readonly id: string;
  readonly name: string;
  readonly accrualPerMonth: number;
  readonly carryForward: boolean;
  /** Max days carried into the next year; null = no cap. Ignored when carry forward is off. */
  readonly carryForwardCap: number | null;
  /** Max days earned per calendar year; null = no cap. */
  readonly annualCap: number | null;
  /** A paid type counts as a paid day in the wage-days prefill. */
  readonly paid: boolean;
  /** Allow approving beyond the balance (default off). */
  readonly allowOverdraw: boolean;
  readonly active: boolean;
}
export interface CompanyLeaveTypeRemovePayload {
  readonly id: string;
}
/** Owner/manager: a simple dated event. `people` empty = the whole company (owner only). */
export interface CompanyEventSetPayload {
  readonly id: string;
  readonly title: string;
  readonly day: string;
  readonly time: string | null;
  readonly projectId: string | null;
  readonly people: readonly string[];
}
export interface CompanyEventRemovePayload {
  readonly id: string;
}
/** Birthday (day + month only) and joining date; `showBirthday` is honoured only from the person themself. */
export interface CompanyDatesSetPayload {
  readonly memberId: string;
  readonly birthDay: number | null;
  readonly birthMonth: number | null;
  readonly joinedOn: string | null;
  readonly showBirthday: boolean;
}

export interface CompanyMemberProjectsSetPayload {
  readonly memberId: string;
  readonly projectIds: readonly string[];
}

/** Owner: create or edit a project (site). `budgetMinor` null = no budget. */
export interface CompanyProjectSetPayload {
  readonly projectId: string;
  readonly name: string;
  readonly budgetMinor: string | null;
  readonly archived: boolean;
}

/** Owner: allocate to / take back from / adjust a manager's pool. Return and adjustment need a reason. */
export interface CompanyPoolPostPayload {
  readonly entryId: string;
  readonly managerId: string;
  readonly kind: 'allocation' | 'pool_return' | 'pool_adjustment' | 'pool_request';
  readonly amountMinor: string;
  readonly projectId: string | null;
  readonly occurredOn: string;
  readonly reason: string | null;
}

/** Create or edit an estimate / bill. Bigints travel as decimal strings; the server recomputes every amount. */
export interface CompanyDocSavePayload {
  readonly docId: string;
  readonly data: {
    readonly docType: 'estimate' | 'bill';
    readonly customerName: string;
    readonly customerPhone: string | null;
    readonly docDate: string;
    readonly items: readonly {
      readonly description: string;
      readonly qtyMilli: string;
      readonly rateMinor: string;
    }[];
    readonly discountMinor: string;
    readonly notes: string | null;
    /** The client this document is for. Absent keeps the saved link; null clears it. */
    readonly clientId?: string | null;
    /** The inquiry (of that client) this document answers. Absent keeps the saved link; null clears it. */
    readonly inquiryId?: string | null;
    /** A bill's due date. Absent keeps the saved date (old apps never send it); null clears it. */
    readonly dueOn?: string | null;
    /** One tax line: label and rate in basis points. Absent keeps the saved tax; null clears it. */
    readonly tax?: { readonly label: string; readonly bp: number } | null;
  };
}
export type ClientStage = 'inquiry' | 'quoted' | 'client' | 'lost';
export type ClientPriority = 'normal' | 'urgent' | 'high';
export type ClientSource = 'walk_in' | 'call' | 'whatsapp' | 'referral' | 'other';
/** Create or edit a client. The whole record travels each time; money as a decimal string. */
export interface CompanyClientSetPayload {
  readonly clientId: string;
  readonly name: string;
  readonly phone: string | null;
  readonly need: string | null;
  readonly source: ClientSource;
  readonly expectedValueMinor: string | null;
  readonly address: string | null;
  /** The next four are optional: left out, the server keeps what the client already has. */
  readonly email?: string | null;
  readonly company?: string | null;
  readonly category?: string | null;
  readonly priority?: ClientPriority;
  readonly stage: ClientStage;
  readonly lostReason: string | null;
  readonly ownerMemberId: string | null;
}
export interface CompanyClientRemovePayload {
  readonly clientId: string;
}
export interface CompanyClientNoteAddPayload {
  readonly noteId: string;
  readonly clientId: string;
  readonly body: string;
}
/** Create or edit an inquiry of a client. Money as a decimal string; the number is assigned by the server. */
export interface CompanyInquirySetPayload {
  readonly inquiryId: string;
  readonly clientId: string;
  readonly title: string;
  readonly details: string | null;
  readonly expectedValueMinor: string | null;
  /** ISO day. */
  readonly inquiryDate: string;
}
/** Reject (with a reason) or reopen. */
export interface CompanyInquiryRejectPayload {
  readonly inquiryId: string;
  readonly rejected: boolean;
  readonly reason: string | null;
}
export interface CompanyInquiryRemovePayload {
  readonly inquiryId: string;
}
/** Replace the people assigned to a client; the primary owner stays when still listed, else the first becomes it. */
export interface CompanyClientAssignPayload {
  readonly clientId: string;
  readonly memberIds: readonly string[];
}
export type TicketPriority = 'low' | 'normal' | 'high' | 'urgent';
export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
/** Create or edit a ticket (reassigning is an edit). `dueAt` is an ISO instant the phone set from the priority. */
export interface CompanyTicketSetPayload {
  readonly ticketId: string;
  readonly clientId: string | null;
  readonly title: string;
  readonly details: string | null;
  readonly priority: TicketPriority;
  readonly assigneeMemberId: string;
  readonly dueAt: string;
}
/** `note` is required to resolve. */
export interface CompanyTicketStatusPayload {
  readonly ticketId: string;
  readonly status: TicketStatus;
  readonly note: string | null;
}
export interface CompanyTicketCommentAddPayload {
  readonly eventId: string;
  readonly ticketId: string;
  readonly body: string;
}
export interface CompanyTicketRemovePayload {
  readonly ticketId: string;
}
export interface CompanyDocStatusPayload {
  readonly docId: string;
  readonly status: 'draft' | 'sent' | 'accepted' | 'declined';
}
export interface CompanyDocConvertPayload {
  readonly docId: string;
  readonly billId: string;
  /** Waves Business: the person's calendar day (YYYY-MM-DD) when they converted; it dates the bill. */
  readonly localDay?: string;
}
export interface CompanyDocPaymentPayload {
  readonly docId: string;
  readonly paymentId: string;
  readonly amountMinor: string;
  readonly paidOn: string;
}
export interface CompanyDocVoidPayload {
  readonly docId: string;
}

export interface CompanyWageLinePayload {
  readonly paymentEntryId: string;
  readonly memberId: string;
  readonly projectId: string | null;
  readonly fundingManagerId: string | null;
  readonly calcMode:
    'typed' | 'days_rate' | 'fixed_weekly' | 'fixed_monthly' | 'hours_rate' | 'qty_rate';
  readonly days: string | null;
  readonly rateMinor: string | null;
  readonly fixedMinor: string | null;
  readonly claimIds: readonly { readonly entryId: string; readonly expectedVersion: number }[];
  /** Divides the wage base (gross less folded claims) across sites; then `projectId` is null. */
  readonly splits?: readonly { readonly projectId: string; readonly amountMinor: string }[];
  readonly expectedGrossMinor: string;
  readonly expectedRecoveryMinor: string;
  readonly expectedNetMinor: string;
  readonly note: string | null;
  /** hours_rate: hours worked (2 decimals) at `rateMinor`. qty_rate: quantity (3 decimals) at `rateMinor`. */
  readonly hours?: string;
  readonly qty?: string;
  readonly unitLabel?: string;
  /** Overtime on any line: round_half_up(otHours x otRateMinor) joins the wage base. */
  readonly otHours?: string;
  readonly otRateMinor?: string;
  /** Advance taken back, 0..the maximum; omitted = the maximum. */
  readonly recoveryMinor?: string;
  readonly deductions?: readonly { readonly label: string; readonly amountMinor: string }[];
  /** Signed, at most one major unit. */
  readonly roundingMinor?: string;
  /** Cash actually paid now (default: all of it); the rest stays as wages due. */
  readonly paidMinor?: string;
  /** Earlier wages due paid with this line. */
  readonly dueMinor?: string;
}

/** Pay wages still due (from part payments) to one person; `entryId` makes a retry safe. */
export interface CompanyWageDuePayPayload {
  readonly entryId: string;
  readonly memberId: string;
  readonly amountMinor: string;
  readonly paidOn: string;
  readonly note: string | null;
}

/** One wage run: bulk, idempotent on `runId` (the same payload replays, a changed one is refused). */
export interface CompanyWagePayPayload {
  readonly runId: string;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly paidOn: string;
  readonly lines: readonly CompanyWageLinePayload[];
}

/** Owner: a second owner must approve large or owner-raised claims. Needs two owners and approvals on. */
export interface CompanySecondApprovalSetPayload {
  readonly enabled: boolean;
  /** Claims at or above this need the second owner; null = only owner-raised claims. */
  readonly thresholdMinor: string | null;
}

/** Clearing carries nothing — the scope (group) and the caller identify the row. */
export type MemberBudgetClearPayload = Record<string, never>;

/** The overall trip budget on the group row; null amount clears it. Admin-only. */
export interface GroupBudgetSetPayload {
  readonly amountMinor: string | null;
  readonly currency?: CurrencyCode | null;
}

/**
 * A per-category cap in the group row's `category_budgets` map, keyed by the
 * category id (a built-in key or a custom tag id). A null amount removes that
 * category's cap. Admin-only, like the overall budget — a category cap is a
 * group signal, never private.
 */
export interface CategoryBudgetSetPayload {
  readonly category: string;
  readonly amountMinor: string | null;
  readonly currency?: CurrencyCode | null;
}

/**
 * The trip's pinned rate for one currency in the group's `fx_rates` map, keyed
 * by the currency paid in (`from`); the `to` is always the group's settle
 * currency, so it is not carried. A null `num`/`den` clears that currency's
 * entry. The rate is the exact rational the client already computed — never a
 * decimal (ADR-003). Admin-only, like the budgets: one shared rate is a group
 * signal, never private.
 */
export interface GroupFxRateSetPayload {
  readonly from: CurrencyCode;
  readonly num: string | null;
  readonly den: string | null;
  readonly source?: string;
  /**
   * Pin only if the currency has no entry yet (an automatic pin from a saved
   * bill). Absent or false is a deliberate pin that overwrites.
   */
  readonly ifAbsent?: boolean;
}

/**
 * Installing a pack, recorded. The tags themselves arrive as ordinary
 * `tag.create` mutations queued alongside this one — this row only says which
 * pack they came from, so the shelf can show "installed" and an update can offer
 * what is new.
 */
export interface PackInstallPayload {
  readonly installId: string;
  readonly packId: string;
  readonly version: number;
}

/** Uninstalling. The categories the pack wrote are deliberately untouched: by
 *  now they are the person's own, with their own expenses filed under them. */
export interface PackUninstallPayload {
  readonly installId: string;
}

/** The kinds of row the personal ledger holds (A48). `date` is a private date
 *  (birthday, anniversary) — not money, but owner-only like the rest. */
export type PersonalRecordKind =
  | 'txn'
  | 'recurring'
  | 'loan'
  | 'budget'
  | 'date'
  | 'investment'
  | 'property'
  | 'tenancy'
  | 'vehicle'
  | 'licence'
  | 'child';

/**
 * An upsert of one personal-finance record (A48). `recordId` is client-chosen
 * and the idempotency key. `data` carries the record's fields shaped by
 * `recordKind` — money fields are minor-unit decimal strings, like everywhere
 * on the wire — and is opaque to the server, which stores and relays it without
 * reading it (all summaries and balances are computed on the device).
 */
export interface PersonalUpsertPayload {
  readonly recordId: string;
  readonly recordKind: PersonalRecordKind;
  readonly data: Readonly<Record<string, unknown>>;
}

/** Soft-deletes one personal-finance record; the tombstone rides the pull. */
export interface PersonalDeletePayload {
  readonly recordId: string;
}

/**
 * Pinning one group to the top of this person's lists.
 *
 * `pinId` is derived from (owner, group) rather than drawn at random — see
 * `groupPinId`. That is what makes two devices pinning the same group while
 * both offline converge on one row instead of racing to create two, and it is
 * why the payload carries the group id as well: the id alone is a hash and
 * cannot be read back, so the row has to say what it is about.
 */
export interface GroupPinSetPayload {
  readonly pinId: string;
  readonly groupId: string;
}

/** Unpinning. A soft tombstone, so it reaches the person's other devices —
 *  a row that simply vanished would never be pulled anywhere. */
export interface GroupPinClearPayload {
  readonly pinId: string;
}

/**
 * Muting one group: pushes about it stop reaching this person. `muteId` is
 * derived from (owner, group) — `groupMuteId` — for the same convergence reason
 * as a pin's, and the payload carries the group because the id is a hash.
 */
export interface GroupMuteSetPayload {
  readonly muteId: string;
  readonly groupId: string;
}

/** Unmuting. A soft tombstone, so it reaches the person's other devices. */
export interface GroupMuteClearPayload {
  readonly muteId: string;
}

/**
 * What this build can parse, sent with every sync. A server never sends a client a row kind it did not declare.
 *
 * A change to this list also makes the phone pull everything once more from the start (the engine
 * compares it with the caps it last pulled under). `group_photos` (A88) is there for that: an older
 * build skipped `trip_photos` / `trip_photo_links` rows while its cursors moved past them, so the
 * first build that reads them must pull them again or it would never see photos added meanwhile.
 */
export const SYNC_CAPS: readonly string[] = ['advance_writeoff', 'group_photos'];

export interface SyncRequest {
  readonly deviceId: string;
  /** Row kinds beyond the original set this client understands (see SYNC_CAPS); absent on old builds. */
  readonly caps?: readonly string[];
  readonly mutations: readonly MutationEnvelope[];
  /** Cursor per group the client already has, keyed by group id. */
  readonly cursors: Readonly<Record<string, number>>;
}

export type SyncMutationOutcome =
  | { readonly clientMutationId: string; readonly status: 'applied' }
  | { readonly clientMutationId: string; readonly status: 'duplicate' }
  | {
      readonly clientMutationId: string;
      readonly status: 'rejected';
      readonly code: SyncRejectionCode;
      readonly message: string;
    };

export enum SyncRejectionCode {
  ShareMismatch = 'SHARE_MISMATCH',
  NotAMember = 'NOT_A_MEMBER',
  GroupArchived = 'GROUP_ARCHIVED',
  ValidationFailed = 'VALIDATION_FAILED',
  ConflictSuperseded = 'CONFLICT_SUPERSEDED',
  RateLimited = 'RATE_LIMITED',
  /** Waves suspended the company; its queued writes are dropped, never listed as refused. */
  CompanyBlocked = 'COMPANY_BLOCKED',
  /** The owner already has a company; another needs its own company subscription. The app shows the paywall. */
  CompanySlotRequired = 'COMPANY_SLOT_REQUIRED',
  /** Two admins edited the families at the same time; the sender's baseUnits differ from the current DB value. */
  UnitsConflict = 'UNITS_CONFLICT',
}

export interface SyncResponse {
  readonly outcomes: readonly SyncMutationOutcome[];
  /** Authoritative rows the client must reconcile into SQLite. */
  readonly changes: readonly SyncChange[];
  readonly cursors: Readonly<Record<string, number>>;
  readonly serverTime: string;
}

export interface SyncChange {
  readonly table: SyncTable;
  readonly groupId: string;
  /** Monotonic per-group sequence; the client's cursor. */
  readonly seq: number;
  readonly row: Readonly<Record<string, unknown>>;
  readonly deleted?: boolean;
}

export enum SyncTable {
  Groups = 'groups',
  GroupMembers = 'group_members',
  Expenses = 'expenses',
  ExpenseVersions = 'expense_versions',
  ExpensePayers = 'expense_payers',
  ExpenseShares = 'expense_shares',
  Settlements = 'settlements',
  SettlementAllocations = 'settlement_allocations',
  ActivityLog = 'activity_log',
  /** Personal scope (TDR A34): captured expenses not yet assigned to a group. */
  Captures = 'captures',
  /** Personal scope (A38): the viewer's ghost merges, pull-only, so Friends can
   * fold merged guests offline. Never written through the queue. */
  GhostMerges = 'ghost_merges',
  /** Personal scope (extends TDR §8): the user's expense-tag catalog — custom
   * tags plus their hidden/reordered built-ins. Read + write. */
  CategoryTags = 'category_tags',
  /** Group-scoped, read+write (A23). The trip plan is not money, so it never
   * touches a balance — but it is a group's shared list and belongs offline. */
  TripPlanItems = 'trip_plan_items',
  /** Group-scoped, read+write. A repeating group expense; the expenses it
   * produces arrive as ordinary `expenses` rows. */
  GroupRecurringExpenses = 'group_recurring_expenses',
  /** Group-scoped, read+write. What each household member plans to bring in monthly. */
  GroupIncomePlans = 'group_income_plans',
  /** Group-scoped, read+write, PRIVATE per employee by RLS: an employee is only
   * ever pulled their own rows, an admin all of them. */
  CompanyEntries = 'company_entries',
  CompanyEntryAttachments = 'company_entry_attachments',
  /** Group-scoped, pull-only (names for everyone; budgets only for owners). */
  CompanyProjects = 'company_projects',
  CompanyProjectMembers = 'company_project_members',
  CompanyProjectBudgets = 'company_project_budgets',
  /** Group-scoped, pull-only: a wage payment divided across sites; as private as the payment. */
  CompanyWageSplits = 'company_wage_splits',
  /** Group-scoped, pull-only. Owner: all; manager: the vendors they added; a vendor login: only itself (RLS). */
  CompanyVendors = 'company_vendors',
  CompanyVendorEntries = 'company_vendor_entries',
  /** Group-scoped, pull-only. Photos on a vendor ledger line; readable exactly where the line is (RLS). */
  CompanyVendorEntryAttachments = 'company_vendor_entry_attachments',
  /** Group-scoped, pull-only. Photos on a daily-work task; readable exactly where the task is (RLS). */
  CompanyWorkTaskAttachments = 'company_work_task_attachments',
  /** Group-scoped, pull-only. The company card: public part to every live member; secure part (bank, PAN) never to an employee (RLS). */
  CompanyDetails = 'company_details',
  CompanyDetailsSecure = 'company_details_secure',
  /** Group-scoped, pull-only. A vendor's card, readable exactly where the vendor is (RLS). */
  CompanyVendorDetails = 'company_vendor_details',
  /** Group-scoped, pull-only. Orders, their items and status history; readable exactly where the vendor is (RLS). */
  CompanyVendorOrders = 'company_vendor_orders',
  CompanyVendorOrderItems = 'company_vendor_order_items',
  CompanyVendorOrderEvents = 'company_vendor_order_events',
  /** Group-scoped, pull-only: estimates and bills; owners see all, a manager only their own (RLS). */
  CompanyDocuments = 'company_documents',
  /** Group-scoped, pull-only: clients and their notes; owner and manager all, an employee only theirs (RLS). */
  CompanyClients = 'company_clients',
  CompanyClientNotes = 'company_client_notes',
  /** Group-scoped, pull-only: a client's inquiries and assigned people; readable exactly where the client is (RLS). */
  CompanyInquiries = 'company_inquiries',
  CompanyClientAssignees = 'company_client_assignees',
  /** Group-scoped, pull-only: complaints and their timeline; owner all, a manager their team's, an employee their own (RLS). */
  CompanyTickets = 'company_tickets',
  CompanyTicketEvents = 'company_ticket_events',
  /** Group-scoped, pull-only: per-day attendance and daily tasks; an employee is pulled only their own (RLS). */
  CompanyAttendance = 'company_attendance',
  CompanyWorkTasks = 'company_work_tasks',
  /** Group-scoped, pull-only: company folders, files and links; each row shows to the roles its visibility names (RLS), never to a vendor. */
  CompanyFileFolders = 'company_file_folders',
  CompanyFiles = 'company_files',
  /** Group-scoped, pull-only: holidays (every member), leave and birthdays/joining dates (RLS: own, team, owner; opted-in birthdays), events (those involved). */
  CompanyHolidays = 'company_holidays',
  CompanyLeave = 'company_leave',
  /** Group-scoped, pull-only: leave types (policies); every live member reads them. */
  CompanyLeaveTypes = 'company_leave_types',
  CompanyEvents = 'company_events',
  CompanyMemberDates = 'company_member_dates',
  /** Group-scoped, read+write. A member's personal spend ceiling for a trip;
   * a `private` one is only ever pulled to its owner (RLS). */
  TripMemberBudgets = 'trip_member_budgets',
  /** Group-scoped but PARTY-filtered by RLS (private attachments). A payment
   * proof, visible to the settlement's two parties only. Pull-only here: the
   * write is a direct SECURITY DEFINER RPC (the bytes need an online upload
   * anyway), so there is no mutation kind — only the read rides the mirror, and
   * the pull reads as the caller so a non-party never receives the row. */
  SettlementProofs = 'settlement_proofs',
  /** Group-scoped, RLS-filtered: a `group` attachment is visible to any member,
   * a `parties` one only to the expense's payers/author. Pull-only, like the
   * proofs above. */
  ExpenseAttachments = 'expense_attachments',
  /** Group-scoped, group-visible: a comment thread on one expense. Pull-only —
   * the writes (add/edit/delete/flag) are direct SECURITY DEFINER RPCs that
   * enforce the role matrix (author edits/deletes own, admin deletes any, any
   * member flags), so there is no mutation kind; only the read rides the mirror. */
  ExpenseComments = 'expense_comments',
  /** Group-scoped, append-only image audit: who added/removed a receipt or an
   * attachment on one expense, and when. Pull-only — the writes are the receipt
   * log RPC and the attachment RPCs, which stamp the actor from the session; a
   * `parties` row is RLS-filtered so a non-party never receives it. */
  ExpenseImageEvents = 'expense_image_events',
  /** Group-scoped, Family groups (A87): kids and other dependents, no account,
   * never a member. Read + write (`dependent.set` / `dependent.remove`);
   * removals arrive as `deleted_at` tombstones. */
  GroupDependents = 'group_dependents',
  /** Group-scoped (A87): which dependent an expense was "for", one row per
   * tagged expense; `dependent_id` null means cleared. Read + write
   * (`expense.dependent_set`). Never read by shares or balances. */
  ExpenseDependents = 'expense_dependents',
  /** Group-scoped, group-visible (A88): the group's Photos — free photos and
   * PDF documents, not bill attachments (those stay in `expense_attachments`).
   * Read + write (`trip_photo.*`); a delete arrives as a `deleted_at` tombstone. */
  TripPhotos = 'trip_photos',
  /** Group-scoped (A88): which bills a group photo is shown on, many per photo.
   * Read + write (`trip_photo.link` / `.unlink`); an unlink arrives as a
   * `deleted_at` tombstone. Never read by shares or balances. */
  TripPhotoLinks = 'trip_photo_links',
  /** Personal scope (A48): the caller's own personal-finance ledger — solo
   * expenses/income, recurring rules, loans and budgets. Read + write, one
   * generic row per record, keyed by the owner's user id under `personalScope`. */
  PersonalRecords = 'personal_records',
  /** Which packs this person has installed, under `packInstallsScope`. */
  PackInstalls = 'pack_installs',
  /** Which groups this person has pinned to the top of their lists, under
   * `groupPinsScope`. Read + write, one row per pinned group. Personal: a pin
   * is never pulled to anybody but its owner. */
  GroupPins = 'group_pins',
  /** Which groups this person has muted, under `groupMutesScope`. Read + write,
   * one row per muted group. Personal: never pulled to anybody but its owner. */
  GroupMutes = 'group_mutes',
}

/**
 * The sync scope key for a viewer's ghost merges. Distinct from the plain
 * profile id that captures uses, so the two personal-scope tables keep separate
 * cursors instead of starving one another. The edge and the client must agree
 * on this string, so it lives here.
 */
export function ghostMergesScope(profileId: string): string {
  return `${profileId}:ghost_merges`;
}

/**
 * The sync scope key for a viewer's category-tag catalog. Distinct from the bare
 * profile id captures uses and from `ghostMergesScope`, so each personal-scope
 * table keeps its own cursor. The edge and the client must agree on this string.
 */
export function categoryTagsScope(profileId: string): string {
  return `${profileId}:category_tags`;
}

/**
 * The sync scope key for a user's personal-finance ledger (A48). Suffixed, so it
 * keeps its own cursor apart from captures, ghost merges and the tag catalog.
 * The edge and the client must agree on this string.
 */
export function personalScope(profileId: string): string {
  return `${profileId}:personal`;
}

/** The personal-scope key for the packs a person has installed. Suffixed like
 *  the others so it keeps its own cursor. */
export function packInstallsScope(profileId: string): string {
  return `${profileId}:pack_installs`;
}

/**
 * The personal-scope key for the groups a person has pinned. Suffixed like the
 * others so it keeps its own cursor — and, less obviously, so a pin can never
 * block anything that matters. `nextBatch` holds a scope behind its own stuck
 * mutation; a pin sharing a group's scope would mean a refused preference
 * stopping that group's expenses from sending. On its own key the worst a
 * wedged pin can hold up is another pin.
 */
export function groupPinsScope(profileId: string): string {
  return `${profileId}:group_pins`;
}

/**
 * The row id for one person's pin on one group, derived rather than drawn.
 *
 * Two devices, both offline, both pinning the same group: with random ids that
 * is two rows racing for one partial unique index, and the loser is a refusal
 * over something the person did nothing wrong to cause. Derived, it is the same
 * id twice and the second write is an upsert of the first — the convergence
 * rule is "last write the server receives wins", and there is only ever one row
 * for it to win on.
 */
export function groupPinId(ownerId: string, groupId: string): string {
  return deterministicId(`group_pin:${ownerId}:${groupId}`);
}

/**
 * The personal-scope key for the groups a person has muted. Its own key for
 * the reason `groupPinsScope` gives: a wedged mute can hold up another mute and
 * nothing else.
 */
export function groupMutesScope(profileId: string): string {
  return `${profileId}:group_mutes`;
}

/** The row id for one person's mute on one group, derived like `groupPinId`
 *  so two devices muting the same group offline converge on one row. */
export function groupMuteId(ownerId: string, groupId: string): string {
  return deterministicId(`group_mute:${ownerId}:${groupId}`);
}

/** bigint ↔ string at the wire boundary; JSON has no integers this size. */
export function serialiseAmount(amount: bigint): string {
  return amount.toString();
}

/**
 * The other direction, and not a one-liner, because `BigInt` is the wrong shape
 * of function for a wire boundary in two separate ways.
 *
 * It **invents numbers**. `BigInt('')` is `0n` and so is `BigInt('   ')`, so an
 * amount that never arrived becomes a settlement of zero rather than an error
 * — the ledger stays internally consistent and describes something nobody did.
 * `'0x10'`, `'0b11'` and `'0o17'` are read as 16, 3 and 15, so a string that is
 * not a decimal number at all still produces one. These are the dangerous
 * cases: nothing throws and nothing looks wrong afterwards.
 *
 * And where it does refuse, it throws a bare `SyntaxError`. Every other parser
 * here refuses with an error of this library's own, which is what lets a caller
 * tell "the wire was malformed" from "the code above me has a bug" — a
 * distinction the sync queue has to make, because one is worth retrying and the
 * other never is.
 *
 * So the string is checked before it is converted, on the same rule as
 * `integer()` in `split/wire.ts`: an optional sign and decimal digits, nothing
 * else. A float is refused rather than rounded for the reason given there —
 * rounding here would put a number in the ledger that nobody chose.
 */
export function parseAmount(amount: string): bigint {
  if (typeof amount !== 'string' || !/^[+-]?\d+$/.test(amount.trim())) {
    throw new MoneyError(
      MoneyErrorCode.InvalidAmount,
      `${String(amount)} is not a whole minor-unit amount`,
    );
  }
  return BigInt(amount.trim());
}

export const SETTLEMENT_ALLOCATION_WIRE = {
  serialise(allocation: SettlementAllocation): { expenseId: string; amount: string } {
    return { expenseId: allocation.expenseId, amount: serialiseAmount(allocation.amount) };
  },
  parse(wire: { expenseId: string; amount: string }): SettlementAllocation {
    return { expenseId: wire.expenseId, amount: parseAmount(wire.amount) };
  },
};

export interface CompanyTagAddPayload {
  readonly key: string;
  readonly label: string;
  readonly unit?: string;
}
export interface CompanyTagsSetPayload {
  readonly tags: readonly import('../company/tags').CompanyTag[];
  readonly industry: import('../company/tags').CompanyIndustry | null;
}
