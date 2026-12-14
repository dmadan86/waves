import { safeBig } from '@/lib/safeBig';
import { trackFeature } from '@/lib/events';
import { owedByGroup, viewerEdge, type OwedDirection, type OwedGroupMeta } from '@/lib/owedByGroup';
import { COMPANIES_ENABLED, visibleGroups } from '@/lib/companiesEnabled';
import { requestActionAd, AdGateCancelledError } from '@/lib/adGateBridge';
import { requestFirstExpensePushPrompt } from '@/lib/pushPromptStore';
import { assertStillPending } from '@/lib/paymentWithdrawn';
/**
 * React Query hooks + the realtime bridge.
 *
 * Balances are computed twice on purpose: the server keeps trigger-maintained
 * `group_balances`, and the client recomputes the same thing from the expense
 * rows with @waves/core. They must agree. If they ever don't, `useGroupLedger`
 * refetches the server's copy and, if it still disagrees, reports it to us —
 * trust in the number is the product (ADR-004), and a cross-check is our
 * instrument, not the group's problem to read about.
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';

import {
  buildCatalog,
  categoryTagsScope,
  computeNetBalances,
  computePairwiseBalances,
  convertedCurrencies,
  groupSpend,
  type GroupSpend,
  ghostMerges,
  groupMuteId,
  groupMutesScope,
  materialiseArchivedGroups,
  materialiseCaptures,
  materialiseCategoryTags,
  materialiseExpenses,
  materialiseGroup,
  materialiseGroups,
  type MirrorState,
  type QueuedMutation,
  materialiseLedgerGroupIds,
  materialiseLedgerGroups,
  materialiseMemberBudgets,
  materialiseMembers,
  materialiseExpenseAttachments,
  materialiseExpenseComments,
  materialiseExpenseImageEvents,
  materialisePlanItems,
  materialiseSettlementProof,
  materialiseSettlementProofs,
  materialiseSettlements,
  MutationKind,
  nextSortOrder,
  pairBalances,
  openCaptures,
  openPlanItems,
  mutedGroupIds,
  rowsFor,
  simplifyKeepingGhostsDirect,
  SyncTable,
  familyTransfers,
  hasFamilies,
  memberSettleView,
  memberSettleBuckets,
  confirmsFor,
  type CatalogEntry,
  type CategoryMeta,
  type CategoryTagRow,
  type ExpenseLocation,
  type ExpenseSnapshot,
  type MemberId,
  type MirrorCategoryTag,
  type NetBalances,
  type PairBalances,
  type PairGroupInput,
  type SettlementSnapshot,
  type SettlementTransitionPayload,
  type Transfer,
  byNewest,
  toLedgerSnapshots as ledgerSnapshotsOf,
  type CurrencyCode,
  fallbackCurrency,
} from '@waves/core';

import { isCrossCheckComparable } from '@/data/crossCheck';
import { DEMO_GROUP_ID, isDemoGroupId, isDemoId } from '@/demo/ids';
import { DemoWriteBlockedError } from '@/demo/guard';
import { requestDemoGate } from '@/demo/gateStore';
import { useDemoActive } from '@/demo/useDemoActive';
import { demoExpenses, demoGroupRow, demoMembers, demoSettlements } from '@/demo/fixtures';
import { useAuth, useViewerId } from '@/lib/auth';
import { reportHandled } from '@/lib/observability';
import { isRatelessTransfer } from '@/lib/settleCurrency';
import { normaliseContactPhone } from '@/lib/phone';
import { backend } from '@/lib/backend';
import {
  expectedGroupRemaining,
  forgetExpectedGroup,
  groupMayStillArrive,
} from '@/lib/groupArrival';
import { smsDrafts } from '@/lib/smsDraftStore';
import {
  routeCaptureAssign,
  routeCaptureCreate,
  routeCaptureDelete,
  routeCaptureUpdate,
} from '@/lib/smsDraftRouting';
import { mergeCaptureLists } from '@/lib/smsLocalDrafts';
import { syncEngine, useLastSyncedAt, useSync } from '@/sync';
import { GROUP_REALTIME_FILTERS, GROUP_REALTIME_TABLES } from '@/lib/groupRealtimeTables';
import {
  createGroup,
  deleteGroup,
  fetchBalances,
  fetchGroupCurrencyReadiness,
  setGroupConvert,
  fetchExpenseVersions,
  fetchItemClaims,
  fetchOpenReceipts,
  fetchReceipt,
  fetchMemberClaims,
  decideMemberClaim,
  claimMemberAsMe,
  cancelMemberLink,
  decideMemberLink,
  fetchGroupMemberLinks,
  addCompanyPastPeople,
  fetchCompanyPastPeople,
  fetchMemberLinkCandidates,
  fetchMyMemberLinks,
  fetchGroupInvites,
  answerGroupInvite,
  answerFamilyInvite,
  cancelFamilyInvite,
  fetchGroupFamilyInvites,
  fetchMyFamilyInvites,
  inviteFamilyByPhone,
  mergeMemberInto,
  requestMemberLink,
  type LinkVerdict,
  type PlanItemRow,
  type MemberBudgetRow,
  type GroupBudget,
  recordSettlement,
  leaveGroup,
  removeMember,
  setCompanyEmployment,
  setCompanyEmploymentType,
  resplitDeparted,
  undoResplit,
  updateGroup,
  updateMember,
  setMemberRole,
  removeExpenseReceipt,
  type PersonBalanceRow,
  type WriteExpenseInput,
} from './api';
import {
  aggregatePeopleBalances,
  countOthersInGroup,
  personKeyOf,
  type PersonContribution,
} from './peopleBalances';
import { buildMergeCandidates, type MergeCandidate, type MergeableMember } from './mergePeople';
import { totalsByCurrency } from './totals';
import { serialiseExpense } from './serialiseExpense';
import { putImage, removeRestrictedImage } from '@/lib/storage';
import { pickAlbumPhoto, type PickedImage } from '@/lib/image';
import { localDay } from '@/lib/paymentProof';
import { parseAnnotations, type Annotations } from '@/lib/annotations';
import { canAddSharedExpense, sanitizeCommentMarkdown } from '@waves/core';
import type { VoiceAccess } from '@/lib/voiceAccess';
import { rememberVoiceAgentStatus, useVoiceAgentLastKnown } from '@/lib/voiceAgentLastKnown';
import { activityTime } from '@/lib/groupActivityOrder';
import { previousMonthPrefix } from '@/lib/homeDashboard';
import {
  newestActivityFromOthers,
  newestActivityFromOthersByGroup,
  recentActivity,
  type RecentActivityRow,
} from './recentActivity';
import { useBlockedUsers } from './blocked';
import {
  displayName,
  groupLabel,
  GroupType,
  isGhost,
  isPersonalScopeGroup,
  isViewer,
  SettlementStatus,
} from './types';
import { timeOfDay, type TimelineEntry } from '@/lib/timeline';
import type {
  ActivityRow,
  CaptureRow,
  ExpenseRow,
  GroupRow,
  MemberRow,
  SettlementRow,
} from './types';

export type { RecentActivityRow } from './recentActivity';

export const keys = {
  groups: ['groups'] as const,
  group: (id: string) => ['group', id] as const,
  members: (id: string) => ['group', id, 'members'] as const,
  expenses: (id: string) => ['group', id, 'expenses'] as const,
  settlements: (id: string) => ['group', id, 'settlements'] as const,
  activity: (id: string) => ['group', id, 'activity'] as const,
  balances: (id: string) => ['group', id, 'balances'] as const,
  memberClaims: (id: string) => ['group', id, 'member-claims'] as const,
  memberLinks: (id: string) => ['group', id, 'member-links'] as const,
  myMemberLinks: ['member-links', 'mine'] as const,
  groupInvites: (id: string) => ['group', id, 'invites'] as const,
  familyInvites: (id: string) => ['group', id, 'family-invites'] as const,
  myFamilyInvites: ['family-invites', 'mine'] as const,
  linkCandidates: (id: string) => ['group', id, 'link-candidates'] as const,
  memberBudgets: (id: string) => ['group', id, 'member-budgets'] as const,
  groupBudget: (id: string) => ['group', id, 'budget'] as const,
  currencyReadiness: (id: string) => ['group', id, 'currency-readiness'] as const,
};

/**
 * A mirror read, wearing the shape of a query.
 *
 * The screens were written against React Query objects, and there is no reason
 * for every one of them to learn a second vocabulary just because the rows now
 * come off the disk instead of the wire. `isLoading` means "the mirror has not
 * been read from SQLite yet" — a few milliseconds at launch — and never "we are
 * waiting for the network", because nothing here waits for the network.
 */
export interface LocalRead<T> {
  data: T;
  isLoading: boolean;
  isFetching: boolean;
  isError: false;
  refetch: () => void;
}

/** `deferred`: the data reads a deferred table (activity, captures), so it also waits for those. */
function useLocalRead<T>(data: T, deferred = false): LocalRead<T> {
  const { hydrated, deferredLoaded, status, flush } = useSync();
  return {
    data,
    isLoading: !hydrated || (deferred && !deferredLoaded),
    isFetching: status === 'syncing',
    isError: false,
    refetch: () => void flush(),
  };
}

/** Mirror groups minus company groups when companies are off (iPhone). */
function shownGroups(mirror: MirrorState, queue: readonly QueuedMutation[]): GroupRow[] {
  return visibleGroups(
    materialiseGroups(mirror, queue) as unknown as GroupRow[],
    COMPANIES_ENABLED,
  );
}

/**
 * ADR-005: the UI reads local-first, always.
 *
 * These used to be network queries, and the app was offline-first in name only
 * — the queue and the mirror were built and nothing read from them, so a phone
 * with no signal opened on an empty ledger. Rows now come from the mirror the
 * sync engine maintains; the network's only job is to fill it.
 */
export function useGroups(): LocalRead<GroupRow[]> {
  const { mirror, queue } = useSync();
  const viewerId = useViewerId();
  const realGroups = useMemo(() => shownGroups(mirror, queue), [mirror, queue]);
  // The authoritative "is this account brand new" read: this is the hook
  // every list screen calls first, Home included, so it is the one place the
  // demo decision (`demo/store.ts`) can trust `realGroups.length === 0` as
  // meaning zero groups rather than zero groups *loaded so far*.
  const demoActive = useDemoActive(viewerId, realGroups.length === 0);
  const groups = useMemo(
    () => (demoActive ? [...realGroups, demoGroupRow()] : realGroups),
    [realGroups, demoActive],
  );
  return useLocalRead(groups);
}

/**
 * The groups an ordinary expense, settlement, import or recurring rule may be
 * written to. `useGroups` minus company groups (their money is company entries;
 * the server refuses the rest). Every group picker that writes uses this.
 */
export function useExpenseGroups(): LocalRead<GroupRow[]> {
  const groups = useGroups();
  const data = useMemo(() => groups.data.filter(canAddSharedExpense), [groups.data]);
  return { ...groups, data };
}

/**
 * Every open group's members, most recent group first — the people a spoken
 * sentence may name when the mic was not opened inside one group. Read from
 * the mirror only; the voice screen biases the recogniser towards these names.
 */
export function useAllGroupMembers(): readonly MemberRow[] {
  const { mirror, queue } = useSync();
  return useMemo(() => {
    const members: MemberRow[] = [];
    for (const group of shownGroups(mirror, queue))
      members.push(
        ...(materialiseMembers(mirror, queue, { groupId: group.id }) as unknown as MemberRow[]),
      );
    return members;
  }, [mirror, queue]);
}

// ────────────────────────────────────────────────────── group mutes ──
//
// A mute is a pin's twin (the `group_mutes` migration): its own personal scope,
// a derived row id, a soft tombstone. It only changes whether pushes about the
// group reach this person — the server suppresses them at claim time — so the
// app reads it for one thing: the switch in the group's settings.

/** Whether this person has muted the group, including a mute still queued. */
export function useGroupMuted(groupId: string): boolean {
  const { session } = useAuth();
  const ownerId = session?.user?.id ?? '';
  const { mirror, queue } = useSync();
  return useMemo(
    () => (ownerId ? mutedGroupIds(mirror, queue, { ownerId }).has(groupId) : false),
    [mirror, queue, ownerId, groupId],
  );
}

/** Mute or unmute a group's notifications for this person. Works offline:
 *  the switch flips from the queued mutation, and the flush sends it. */
export function useSetGroupMute() {
  const { mutate } = useSync();
  const { session } = useAuth();
  return useMutation({
    mutationFn: async ({ groupId, muted }: { groupId: string; muted: boolean }) => {
      const ownerId = session?.user?.id;
      if (!ownerId) throw new Error('Sign in first');
      const muteId = groupMuteId(ownerId, groupId);
      const kind = muted ? MutationKind.GroupMuteSet : MutationKind.GroupMuteClear;
      const payload = muted ? { muteId, groupId } : { muteId };
      await mutate(kind, groupMutesScope(ownerId), payload);
      return muteId;
    },
  });
}

/**
 * Group ids that are a one-to-one: exactly two members still in them (you and
 * one other). These are the groups the People tab represents as a contact, so a
 * destination list can hide them to avoid listing the same conversation twice —
 * while a real multi-person group stays visible even when it happens to be your
 * only shared group with someone (a group is not a "person" just because you
 * share no other group with them).
 */
export function useOneToOneGroupIds(): LocalRead<Set<string>> {
  const { mirror, queue } = useSync();
  const ids = useMemo(() => {
    const set = new Set<string>();
    for (const group of shownGroups(mirror, queue)) {
      const members = (
        materialiseMembers(mirror, queue, { groupId: group.id }) as unknown as MemberRow[]
      ).filter((member) => member.left_at === null);
      if (members.length === 2) set.add(group.id);
    }
    return set;
  }, [mirror, queue]);
  return useLocalRead(ids);
}

/**
 * For each group I am in, the display names of its other live members — a
 * "who is in this" signature the voice review uses to tell whether a set of
 * people already share a group. Names only (not member ids), because the people
 * a picker offers are names typed or tapped, and a match on the same set of
 * names is what "they already have a group" means to the person choosing.
 */
export function useGroupPeopleSignatures(
  profileId: string | null,
): LocalRead<{ groupId: string; names: string[] }[]> {
  const { mirror, queue } = useSync();
  const sigs = useMemo(() => {
    if (!profileId) return [] as { groupId: string; names: string[] }[];
    const out: { groupId: string; names: string[] }[] = [];
    for (const group of shownGroups(mirror, queue)) {
      const members = (
        materialiseMembers(mirror, queue, { groupId: group.id }) as unknown as MemberRow[]
      ).filter((member) => member.left_at === null);
      if (!members.some((member) => isViewer(member, profileId))) continue;
      const names = members
        .filter((member) => !isViewer(member, profileId))
        .map((member) => member.profile?.display_name ?? member.ghost_name ?? '')
        .filter((name) => name.length > 0);
      out.push({ groupId: group.id, names });
    }
    return out;
  }, [mirror, queue, profileId]);
  return useLocalRead(sigs);
}

/**
 * The archived groups, read local-first like everything else (ADR-005). These
 * are the groups `useGroups` hides; the archived screen is their only way back
 * into view, and unarchiving one (an ordinary group.update clearing
 * `archived_at`) drops it out of this list and back into `useGroups` at once.
 */
export function useArchivedGroups(): LocalRead<GroupRow[]> {
  const { mirror, queue } = useSync();
  const groups = useMemo(
    () => materialiseArchivedGroups(mirror, queue) as unknown as GroupRow[],
    [mirror, queue],
  );
  return useLocalRead(groups);
}

/** Today's local calendar month, as the `YYYY-MM` prefix `snapshot.date` uses. */
function localMonthPrefix(): string {
  return new Intl.DateTimeFormat('en-CA').format(new Date()).slice(0, 7);
}

/**
 * The current local month, kept fresh across midnight.
 *
 * The month prefix is otherwise captured in a `useMemo` that only re-runs on
 * mirror/queue changes, so a phone left on the Home screen across midnight into
 * a new month would keep filtering "this month" by the old one until something
 * else happened to sync. A timer to the next local midnight re-reads it; the
 * value only actually changes on the 1st, and returning the same string is a
 * no-op re-render. The interval is a day at most, well under the setTimeout
 * overflow ceiling.
 */
function useLocalMonthPrefix(): string {
  const [prefix, setPrefix] = useState(localMonthPrefix);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      setPrefix(localMonthPrefix());
      const now = new Date();
      const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = setTimeout(tick, nextMidnight.getTime() - now.getTime());
    };
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    timer = setTimeout(tick, nextMidnight.getTime() - now.getTime());
    return () => clearTimeout(timer);
  }, []);
  return prefix;
}

/**
 * Home-screen data: my balance per group, member counts, pending confirmations.
 *
 * Every figure is computed here from mirrored rows rather than read from the
 * server's `group_balances`, so the home screen shows the same numbers with the
 * radio off as with it on — and an expense still sitting in the queue is
 * already in them, because `materialiseExpenses` replays the queue on top.
 */
/**
 * What to call a group, the way the group list calls it.
 *
 * A group with no name is named by who is in it ("You and Renny Benita"), and
 * that needs its members. `groupLabel(group)` on its own has none, so every
 * picker that called it showed each unnamed group as "New group": four identical
 * rows with nothing to tell them apart. This reads the members from the local
 * mirror, and only for the unnamed groups, since a named one never needs them.
 */
export function useGroupLabeller(): (group: Pick<GroupRow, 'id' | 'name'>) => string {
  const { mirror, queue } = useSync();
  const viewerId = useViewerId();
  const membersOfUnnamed = useMemo(() => {
    const map = new Map<string, MemberRow[]>();
    for (const group of shownGroups(mirror, queue)) {
      if (group.name?.trim()) continue;
      map.set(
        group.id,
        materialiseMembers(mirror, queue, { groupId: group.id }) as unknown as MemberRow[],
      );
    }
    return map;
  }, [mirror, queue]);
  return useCallback(
    (group: Pick<GroupRow, 'id' | 'name'>) =>
      groupLabel(group, membersOfUnnamed.get(group.id) ?? [], viewerId),
    [membersOfUnnamed, viewerId],
  );
}

/**
 * Every expense I can see, across every group, as timeline entries.
 *
 * Read from the local mirror with the queue replayed per group (the overlay is
 * per group, so an all-groups read has to ask group by group, as
 * `useHomeSummary` does). Deleted bills are left out. Each entry carries what I
 * paid minus what I owe, so the timeline can say "you lent" or "you borrowed"
 * the way every other list does. The pure half is `lib/timeline.ts`.
 */
export function useMyTimeline(): LocalRead<TimelineEntry[]> {
  const { mirror, queue } = useSync();
  const viewerId = useViewerId();
  const { blockedIds } = useBlockedUsers();
  const realGroups = useMemo(() => shownGroups(mirror, queue), [mirror, queue]);
  const demoActive = useDemoActive(viewerId, realGroups.length === 0);
  const rows = useMemo(() => {
    const out: TimelineEntry[] = [];
    // The demo trip lives outside the mirror (as in useHomeSummary), so it is added by hand;
    // without it a group that shows on Home had an empty Timeline and Map.
    const groups = demoActive && viewerId ? [...realGroups, demoGroupRow()] : realGroups;
    for (const group of groups) {
      const isDemo = group.id === DEMO_GROUP_ID;
      const members = (
        isDemo && viewerId
          ? demoMembers(viewerId)
          : materialiseMembers(mirror, queue, { groupId: group.id })
      ) as unknown as MemberRow[];
      const me = members.find((member) => isViewer(member, viewerId))?.id ?? null;
      const groupName = groupLabel(group, members, viewerId);
      const raws = isDemo ? demoExpenses() : materialiseExpenses(mirror, queue, { groupId: group.id });
      for (const raw of raws) {
        const expense = raw as unknown as ExpenseRow;
        const version = expense.currentVersion;
        // A malformed amount would otherwise throw in this render-time memo on every launch.
        if (expense.deleted_at || !version || !toSnapshot(expense)) continue;
        let paid = 0n;
        let owed = 0n;
        for (const payer of version.payers)
          if (payer.member_id === me) paid += BigInt(payer.amount);
        for (const share of version.shares)
          if (share.member_id === me) owed += BigInt(share.amount);
        // Who else is on it, as names: payers first, then whoever owes a share.
        const others: (string | null)[] = [];
        const seen = new Set<string>();
        for (const id of [
          ...version.payers.map((payer) => payer.member_id),
          ...version.shares.map((share) => share.member_id),
        ]) {
          if (id === me || seen.has(id)) continue;
          seen.add(id);
          const member = members.find((it) => it.id === id);
          // A blocked person is never named, here as everywhere else.
          if (member?.profile_id && blockedIds.has(member.profile_id)) {
            others.push(null);
            continue;
          }
          const name = (member?.profile?.display_name ?? member?.ghost_name ?? '')
            .replace(/^[^\p{L}\p{N}]+/u, '')
            .trim();
          if (name) others.push(name);
        }
        const place = version.location;
        out.push({
          id: expense.id,
          groupId: group.id,
          groupName,
          description: version.description ?? null,
          category: version.category ?? null,
          categoryMeta: version.category_meta ?? null,
          amount: BigInt(version.amount),
          currency: version.currency,
          day: version.expense_date,
          at: timeOfDay(version.expense_date, expense.created_at, version.occurred_at),
          place:
            place && Number.isFinite(place.lat) && Number.isFinite(place.lng)
              ? { lat: place.lat, lng: place.lng, name: place.name ?? null }
              : null,
          mine: paid > 0n || owed > 0n,
          myNet: paid - owed,
          pending: expense.pending === true,
          others,
          memberIds: [...seen],
        });
      }
    }
    return out;
  }, [mirror, queue, viewerId, blockedIds, realGroups, demoActive]);
  return useLocalRead(rows);
}

export function useHomeSummary(profileId: string | null) {
  const { mirror, queue, hydrated, status, hasSynced, flush } = useSync();
  const monthPrefix = useLocalMonthPrefix();
  const realGroupsForDemo = useMemo(() => shownGroups(mirror, queue), [mirror, queue]);
  const demoActive = useDemoActive(profileId, realGroupsForDemo.length === 0);

  const summary = useMemo(() => {
    const membersByGroup = new Map<string, MemberRow[]>();
    const byGroup = new Map<string, bigint>();
    // Which currency each of those balances is in. Without it the totals below
    // are a pile of numbers with no units.
    const currencyByGroup = new Map<string, string>();
    const awaiting = new Set<string>();
    // Groups where I still hold a balance in a currency other than the group's own.
    const openOtherCurrency = new Set<string>();
    // My own share of everything dated in the current month, per currency — the
    // dashboard's "this month" slide. Summed from expense shares, not balances:
    // it is money I am on the hook for this month regardless of who has paid.
    // My month total is filtered by `monthPrefix` (the local calendar month,
    // from useLocalMonthPrefix). It has to be the local month, not the UTC one:
    // `snapshot.date` comes from `expense_date`, a local date, so a UTC prefix
    // is the wrong month for the hours either side of the 1st.
    const monthByCurrency = new Map<string, bigint>();
    // The same sum for the calendar month before, so the dashboard can say
    // whether this month's spend is running ahead of last month's or behind it.
    const lastMonthPrefix = previousMonthPrefix(monthPrefix);
    const lastMonthByCurrency = new Map<string, bigint>();
    // Groups that already have a materialised ledger (any expense or settlement).
    // A freshly imported group lands in the mirror a beat before its expenses do,
    // so its balance reads a confident 0 until they arrive; this lets the row mask
    // that amount rather than flash a wrong zero (see the dashboard's GroupRow).
    const withLedger = new Set<string>();
    // When each group's ledger last moved, for the dashboard's ordering. Not
    // the expense *date* — a receipt from last week typed in this morning is
    // this morning's activity — so this reads `created_at` on the row and the
    // settlement's own timestamps. See `groupActivityOrder`.
    const activityByGroup = new Map<string, number>();
    // My balance per real group and currency, for the headline totals: the
    // group currency's always (zero included, so a settled-up group still
    // says "settled in ₹" rather than collapsing to the device currency), and
    // any other bucket only when it holds something. The demo group never
    // lands here (see below).
    const myBuckets: (readonly [string, bigint])[] = [];

    for (const group of realGroupsForDemo) {
      const currency = group.default_currency ?? fallbackCurrency();
      membersByGroup.set(
        group.id,
        materialiseMembers(mirror, queue, { groupId: group.id }) as unknown as MemberRow[],
      );
      const settlements = materialiseSettlements(mirror, queue, {
        groupId: group.id,
      }) as unknown as SettlementRow[];

      const expenses = materialiseExpenses(mirror, queue, { groupId: group.id });
      const snapshots = expenses
        .map((expense) => toSnapshot(expense as unknown as ExpenseRow))
        .filter((snapshot): snapshot is ExpenseSnapshot => snapshot !== null);
      // What balances count: converted into the group's currency when it settles
      // in it. `snapshots` above stay as written — "this month" is what was
      // spent, in what it was spent in.
      const settleSnapshots = ledgerSnapshotsOf(snapshots, group);

      if (snapshots.length > 0 || settlements.length > 0) withLedger.add(group.id);

      // The group's own creation is the floor, not zero: a group made a minute
      // ago with nothing in it yet is the most recent thing that happened, and
      // an empty ledger would otherwise sink it to the bottom of the list on
      // the very screen its maker is looking at.
      let lastActive = activityTime(group.created_at);
      for (const expense of expenses) {
        const row = expense as unknown as ExpenseRow;
        // Deleting one is activity too, and more recent than writing it was,
        // so this takes the later of the two. Ordering a group by the creation
        // date of an expense somebody has just removed would sink it below
        // groups nobody has touched since.
        const at = Math.max(activityTime(row.created_at), activityTime(row.deleted_at));
        if (at > lastActive) lastActive = at;
      }
      for (const settlement of settlements) {
        const raised = activityTime(settlement.initiated_at);
        if (raised > lastActive) lastActive = raised;
        const confirmed = activityTime(settlement.confirmed_at);
        if (confirmed > lastActive) lastActive = confirmed;
      }
      activityByGroup.set(group.id, lastActive);

      const net = computeNetBalances(settleSnapshots, toSettlementSnapshots(settlements));
      // Never `member.profile_id === profileId`: with the profile still
      // loading that matches the first ghost, and this line is what decides
      // whose balance the dashboard shows. See `isViewer`.
      const mine = (membersByGroup.get(group.id) ?? []).find((member) =>
        isViewer(member, profileId),
      );
      if (mine) {
        // With families, the settler carries the family's balance and the rest
        // of the family none (`memberSettleView`), in every currency.
        const myBalances = memberSettleBuckets(net, group.units, mine.id).balances;
        const groupBalance = myBalances.get(currency) ?? 0n;
        byGroup.set(group.id, groupBalance);
        currencyByGroup.set(group.id, currency);
        myBuckets.push([currency, groupBalance]);
        // Every other bucket I hold here too: a ₫ bill with no rate still
        // leaves me owing ₫, and the headline total must say so.
        for (const [bucketCurrency, balance] of myBalances) {
          if (bucketCurrency === currency) continue;
          myBuckets.push([bucketCurrency, balance]);
          openOtherCurrency.add(group.id);
        }
        for (const snapshot of snapshots) {
          if (snapshot.deletedAt) continue;
          const bucket = snapshot.date.startsWith(monthPrefix)
            ? monthByCurrency
            : snapshot.date.startsWith(lastMonthPrefix)
              ? lastMonthByCurrency
              : null;
          if (!bucket) continue;
          const myShare = snapshot.shares[mine.id] ?? 0n;
          if (myShare > 0n) {
            // Key by the expense's own currency, not the group default: a USD
            // expense in an INR group holds USD minor units, and bucketing it
            // under INR would render those units labelled as rupees.
            const spendCurrency = snapshot.currency;
            bucket.set(spendCurrency, (bucket.get(spendCurrency) ?? 0n) + myShare);
          }
        }
      }

      if (settlements.some((settlement) => settlement.status === SettlementStatus.Initiated)) {
        awaiting.add(group.id);
      }
    }

    // The demo group's own card needs a real balance and a real "last
    // active" so it never looks broken — but its money is not the account's
    // money, so it is deliberately left out of `totals`/`monthSpent` below
    // (the hero's headline figures) rather than folded into them with a
    // footnote. See the demo PR for why exclude won over an "incl. demo" label.
    if (demoActive && profileId) {
      const demo = demoGroupRow();
      const demoMembersList = demoMembers(profileId);
      membersByGroup.set(demo.id, demoMembersList);
      const demoSettlementsList = demoSettlements();
      const demoExpensesList = demoExpenses();
      const demoSnapshots = demoExpensesList
        .map((expense) => toSnapshot(expense))
        .filter((snapshot): snapshot is ExpenseSnapshot => snapshot !== null);
      withLedger.add(demo.id);

      let lastActive = activityTime(demo.created_at);
      for (const expense of demoExpensesList) {
        const at = Math.max(activityTime(expense.created_at), activityTime(expense.deleted_at));
        if (at > lastActive) lastActive = at;
      }
      for (const settlement of demoSettlementsList) {
        const raised = activityTime(settlement.initiated_at);
        if (raised > lastActive) lastActive = raised;
        const confirmed = activityTime(settlement.confirmed_at);
        if (confirmed > lastActive) lastActive = confirmed;
      }
      activityByGroup.set(demo.id, lastActive);

      const demoNet = computeNetBalances(demoSnapshots, toSettlementSnapshots(demoSettlementsList));
      const mine = demoMembersList.find((member) => isViewer(member, profileId));
      if (mine) {
        byGroup.set(demo.id, demoNet.get(demo.default_currency)?.get(mine.id) ?? 0n);
        currencyByGroup.set(demo.id, demo.default_currency);
      }
    }

    // The demo group sits in `byGroup` so its own card reads correctly, but
    // never here: the hero's headline total is real money only (see the
    // comment where the demo group's entry is built, above).
    const totals = totalsByCurrency(myBuckets);

    const monthSpent = [...monthByCurrency]
      .map(([currency, amount]) => ({ currency, amount }))
      .sort((a, b) => (b.amount > a.amount ? 1 : b.amount < a.amount ? -1 : 0));

    const lastMonthSpent = [...lastMonthByCurrency].map(([currency, amount]) => ({
      currency,
      amount,
    }));

    return {
      byGroup,
      membersByGroup,
      awaiting,
      openOtherCurrency,
      totals,
      monthSpent,
      lastMonthSpent,
      withLedger,
      activityByGroup,
    };
  }, [mirror, queue, profileId, monthPrefix, realGroupsForDemo, demoActive]);

  // Memoised so the returned object keeps a stable identity across renders that
  // didn't change the underlying data. Without this every consumer got a fresh
  // object (and fresh selector closures) every render — which, on the groups
  // list, made `extraData` churn and re-render the whole FlashList each frame,
  // janking the transition when you navigated away. Identity now changes only
  // when the memoised `summary` or a sync flag actually moves.
  return useMemo(
    () => ({
      balanceFor: (groupId: string) => summary.byGroup.get(groupId) ?? 0n,
      membersFor: (groupId: string) => summary.membersByGroup.get(groupId) ?? [],
      memberCountFor: (groupId: string) => summary.membersByGroup.get(groupId)?.length ?? 0,
      hasPending: (groupId: string) => summary.awaiting.has(groupId),
      /** A non-zero balance in a currency other than the group's own. */
      hasOtherCurrencyBalance: (groupId: string) => summary.openOtherCurrency.has(groupId),
      /** Whether this group's ledger has materialised yet — false for the brief
       *  window after an import lands the group but before its expenses arrive. */
      hasLedger: (groupId: string) => summary.withLedger.has(groupId),
      /** When this group's ledger last moved, in ms. Its own creation when
       *  nothing has happened in it yet. Drives the dashboard's ordering. */
      lastActivityFor: (groupId: string) => summary.activityByGroup.get(groupId) ?? 0,
      totals: summary.totals,
      /** My share of this month's expenses, per currency, biggest first. */
      monthSpent: summary.monthSpent,
      /** My share of last calendar month's expenses, per currency. */
      lastMonthSpent: summary.lastMonthSpent,
      isLoading: !hydrated,
      isFetching: status === 'syncing',
      /**
       * The profile has not arrived, so there is no "you" to compute against.
       *
       * Distinct from `isLoading` (the mirror) and `pendingFirstSync` (the
       * server): the ledger can be hydrated and synced and still be unreadable,
       * because a balance is only meaningful from somebody's point of view. Now
       * that `isViewer` refuses to guess, that state produces *no* balance
       * rather than a ghost's — which is right, but an empty total rendered
       * confidently is its own small lie ("settled up", in green). So callers
       * hold the skeleton on this, exactly as they do on the other two.
       */
      viewerUnknown: profileId === null,
      // The mirror hydrates from disk instantly (ADR-005), but that snapshot can
      // be behind the server — a settlement that cleared your debt may only exist
      // server-side until the session's first pull lands. Painting a confident,
      // colour-coded balance from stale local data means the card can read "you
      // owe" (red) and then flip once the sync reconciles — the exact jump the
      // hero skeleton exists to hide. So the balance is only trustworthy once the
      // first sync of the session has settled. `lastSyncedAt` is in-memory and
      // starts null each launch, so it marks *this session's* first success.
      //
      // Bounded, never a hang: the provider kicks one `flush` on mount, which
      // resolves to either `lastSyncedAt` set (success) or a can't-sync status
      // (offline/metered/error). In those states there is nothing better than the
      // local snapshot, so fall through and show it at once rather than shimmer
      // forever — local-first still wins whenever the network can't answer.
      pendingFirstSync: hydrated && !hasSynced && (status === 'idle' || status === 'syncing'),
      refetch: () => void flush(),
    }),
    [summary, hydrated, status, hasSynced, flush, profileId],
  );
}

/**
 * Newest activity per member in one group, approximated from the mirror: the
 * date of any expense they paid or shared, and the instant of any settlement
 * either side of. The RPC uses expense-version `created_at`; offline the finest
 * timestamp the mirror holds for an expense is its date, which is enough for the
 * "recent activity" sort — it never feeds a balance.
 */
function lastActivityByMember(
  snapshots: readonly ExpenseSnapshot[],
  settlements: readonly SettlementSnapshot[],
): Map<string, string> {
  const latest = new Map<string, string>();
  const bump = (memberId: string, ts: string): void => {
    const current = latest.get(memberId);
    if (current === undefined || ts > current) latest.set(memberId, ts);
  };
  for (const snapshot of snapshots) {
    if (snapshot.deletedAt) continue;
    for (const memberId of Object.keys(snapshot.payers)) bump(memberId, snapshot.date);
    for (const memberId of Object.keys(snapshot.shares)) bump(memberId, snapshot.date);
  }
  for (const settlement of settlements) {
    bump(settlement.from, settlement.at);
    bump(settlement.to, settlement.at);
  }
  return latest;
}

/**
 * Everybody you could merge into one person — from the mirror, so it reads the
 * same with no signal (ADR-005).
 *
 * Deliberately *not* built on `usePeopleBalances`. That list is a list of debts:
 * it drops anybody square with you, and it carries no address, so a guest you
 * gave a phone number to and then settled up with vanished from the merge screen
 * altogether — the one person you were most likely trying to merge a stray name
 * into. This walks memberships instead, which is also where the invite address
 * lives.
 *
 * Only groups you are still in are read: the merge RPC refuses a member of a
 * group you are not in, so offering one would be a merge that cannot go through.
 * Archived ones count — a ghost in a finished trip is still a person, and this
 * screen is reached from Friends, which now shows their balance. A deleted group
 * does not: the RPC would refuse it and there is nobody there to point at.
 */
export function useMergeCandidates(someoneLabel: string): LocalRead<MergeCandidate[]> {
  const { mirror, queue } = useSync();
  const { profile } = useAuth();
  const profileId = profile?.id ?? null;

  const candidates = useMemo(() => {
    if (!profileId) return [];
    const merges = new Map(ghostMerges(mirror).map((merge) => [merge.member_id, merge]));
    const members: MergeableMember[] = [];
    for (const group of materialiseLedgerGroups(mirror, queue) as unknown as GroupRow[]) {
      const rows = materialiseMembers(mirror, queue, {
        groupId: group.id,
      }) as unknown as MemberRow[];
      if (!rows.some((member) => isViewer(member, profileId) && member.left_at === null)) {
        continue;
      }
      for (const member of rows) {
        members.push({
          id: member.id,
          group_id: group.id,
          profile_id: member.profile_id,
          ghost_name: member.ghost_name,
          left_at: member.left_at,
          invite_email: member.invite_email ?? null,
          invite_phone: member.invite_phone ?? null,
          // A ghost added offline is a queue row with a client-chosen id the
          // server has never seen. The merge RPC would refuse the whole merge
          // over it, so the flag travels and the screen shows them as not ready
          // rather than either hiding them or letting them poison a pick.
          pending: member.pending === true,
        });
      }
    }
    return buildMergeCandidates(members, merges, someoneLabel);
  }, [mirror, queue, profileId, someoneLabel]);

  return useLocalRead(candidates);
}

/**
 * How many people you share a group with, whatever the balance.
 *
 * `usePeopleBalances` drops anybody square with you, because a settled person is
 * not a debt. That makes an empty result ambiguous: it is returned both to
 * somebody who has nobody yet and to somebody who has ten friends and owes them
 * all nothing. Those are opposite situations and the Friends screen has to say
 * different things about them, so this counts the people rather than the debts.
 *
 * Counted by member row, not by person: a guest in two groups is two here. That
 * is fine for the only question asked of it — is this number zero — and avoids
 * pulling ghost-merge folding (A38) into a check that does not need it.
 *
 * Counted over the same groups `usePeopleBalances` sums, archived included:
 * these two answer halves of one screen, so counting people in a set of groups
 * the balances are not drawn from would make "no friends yet" appear over a list
 * of friends.
 */
export function useKnownPeopleCount(profileId: string | null): LocalRead<number> {
  const { mirror, queue } = useSync();

  const count = useMemo(() => {
    if (!profileId) return 0;
    let total = 0;
    for (const group of materialiseLedgerGroups(mirror, queue) as unknown as GroupRow[]) {
      const members = materialiseMembers(mirror, queue, {
        groupId: group.id,
      }) as unknown as MemberRow[];
      total += countOthersInGroup(members, profileId);
    }
    return total;
  }, [mirror, queue, profileId]);

  return useLocalRead(count);
}

/** Somebody you share a group with who owes nothing either way. */
export interface SettledPerson {
  person_key: string;
  display_name: string;
  profile_id: string | null;
  is_ghost: boolean;
}

/**
 * The people `usePeopleBalances` leaves out because they are square: everyone
 * you share a group with, folded by the same person key, minus those with a
 * balance (`owedKeys`). Feeds the Friends "Settled" chip.
 */
export function useSettledPeople(
  profileId: string | null,
  owedKeys: ReadonlySet<string>,
): SettledPerson[] {
  const { mirror, queue } = useSync();
  return useMemo(() => {
    if (!profileId) return [];
    const mergeByMember = new Map(ghostMerges(mirror).map((merge) => [merge.member_id, merge]));
    const found = new Map<string, SettledPerson>();
    for (const group of materialiseLedgerGroups(mirror, queue) as unknown as GroupRow[]) {
      const members = materialiseMembers(mirror, queue, {
        groupId: group.id,
      }) as unknown as MemberRow[];
      if (countOthersInGroup(members, profileId) === 0) continue;
      for (const member of members) {
        if (member.left_at !== null || isViewer(member, profileId)) continue;
        const merge = mergeByMember.get(member.id);
        const key = personKeyOf({
          profileId: member.profile_id,
          mergePersonId: merge?.person_id ?? null,
          memberId: member.id,
        });
        if (owedKeys.has(key) || found.has(key)) continue;
        found.set(key, {
          person_key: key,
          display_name:
            member.profile?.display_name ?? merge?.display_name ?? member.ghost_name ?? 'Someone',
          profile_id: member.profile_id,
          is_ghost: isGhost(member),
        });
      }
    }
    return [...found.values()];
  }, [mirror, queue, profileId, owedKeys]);
}

/**
 * member_id → the person id a viewer's own ghost merge folds that membership
 * into (A38).
 *
 * The middle term of `personKeyOf`, and the reason a guest the viewer has said
 * is one human resolves to one person rather than to whichever group's ghost
 * happened to be tapped. Pull-only mirror data (the client never writes these),
 * so there is no queue overlay to replay — and it is read from the mirror, not
 * the network, so a tap works with no connection.
 */
export function useGhostMergePersonIds(): ReadonlyMap<string, string> {
  const { mirror } = useSync();
  return useMemo(
    () => new Map(ghostMerges(mirror).map((merge) => [merge.member_id, merge.person_id])),
    [mirror],
  );
}

/**
 * Who owes you and who you owe, across every group — from the mirror (ADR-005).
 *
 * The local-first twin of `waves_people_i_owe` (A11/A36/A38). For each group the
 * viewer is in, the pairwise edge that touches them becomes one
 * {@link PersonContribution}; a mirrored ghost merge (A38) supplies the
 * `person_id` that folds a guest seen across groups; `aggregatePeopleBalances`
 * sums it to the same rows the RPC returns. Reading the overlaid rows means a
 * queued expense already counts. Gravatar is skipped offline (a hashed email the
 * client does not hold) — a missing photo falls back to initials, as it already
 * does.
 *
 * `materialiseLedgerGroups`, not `materialiseGroups`: a debt does not stop being
 * owed because the trip it came from was put away, and this has to agree with
 * the RPC, which counts archived groups too. It used to disagree — the Friends
 * list dropped an archived group's balance while the person screen you reach by
 * tapping a row in it kept it — and one question with two answers is worse than
 * either answer. A deleted group is excluded on both sides.
 */
function useBalanceContributions(profileId: string | null, personalOnly = false) {
  const { mirror, queue } = useSync();
  const demoActive = useDemoActive(profileId, false);

  const rows = useMemo(() => {
    if (!profileId) return { contributions: [], groups: [] };

    // member_id → the viewer's recorded merge for that ghost (A38).
    const mergeByMember = new Map(ghostMerges(mirror).map((merge) => [merge.member_id, merge]));

    const contributions: PersonContribution[] = [];
    const groupMeta: OwedGroupMeta[] = [];
    // The demo trip rides the same loop as every real group: its three
    // friends are rows this screen already knows how to fold and sum, not a
    // second list bolted on beside it.
    const groups: GroupRow[] = [
      ...(materialiseLedgerGroups(mirror, queue) as unknown as GroupRow[]),
      ...(demoActive ? [demoGroupRow()] : []),
    ];
    for (const group of groups) {
      // Ask Waves' Personal chat: a Family or Company group has its own chat.
      if (personalOnly && !isPersonalScopeGroup(group.type)) continue;
      const isDemo = group.id === DEMO_GROUP_ID;
      const members = isDemo
        ? demoMembers(profileId)
        : (materialiseMembers(mirror, queue, {
            groupId: group.id,
            includeLeft: true,
          }) as unknown as MemberRow[]);
      const me = members.find((member) => isViewer(member, profileId) && member.left_at === null);
      if (!me) continue;
      groupMeta.push({
        groupId: group.id,
        groupName: groupLabel(group, members, profileId),
        coverEmoji: group.cover_emoji,
      });
      const byId = new Map(members.map((member) => [member.id, member] as const));

      const snapshots = (
        isDemo
          ? demoExpenses()
          : (materialiseExpenses(mirror, queue, { groupId: group.id }) as unknown as ExpenseRow[])
      )
        .map((expense) => toSnapshot(expense as unknown as ExpenseRow))
        .filter((snapshot): snapshot is ExpenseSnapshot => snapshot !== null);
      const settleSnapshots = ledgerSnapshotsOf(snapshots, group);
      const settlementSnapshots = toSettlementSnapshots(
        (isDemo
          ? demoSettlements()
          : (materialiseSettlements(mirror, queue, {
              groupId: group.id,
            }) as unknown as SettlementRow[])) as unknown as SettlementRow[],
      );

      const activity = lastActivityByMember(snapshots, settlementSnapshots);
      // With families the group settles family to family, settler to settler:
      // only a settler is on these lines, so a family debt is counted once and
      // is gone for everyone once paid (per-person edges would keep it).
      const edges = hasFamilies(group.units)
        ? familyTransfers(computeNetBalances(settleSnapshots, settlementSnapshots), group.units)
        : computePairwiseBalances(settleSnapshots, settlementSnapshots);

      for (const edge of edges) {
        // Keep only the edges I am on, oriented from my side: they owe me is
        // positive, I owe them is negative — the RPC's sign.
        const oriented = viewerEdge(edge, me.id);
        if (!oriented) continue;
        const { otherId, net } = oriented;

        const other = byId.get(otherId);
        if (!other) continue;
        const merge = mergeByMember.get(other.id);
        contributions.push({
          groupId: group.id,
          memberId: other.id,
          profileId: other.profile_id,
          displayName:
            other.profile?.display_name ?? merge?.display_name ?? other.ghost_name ?? 'Someone',
          avatarUrl: other.profile?.avatar_url ?? null,
          isGhost: isGhost(other),
          currency: edge.currency,
          net,
          lastActivityAt: activity.get(other.id) ?? null,
          mergePersonId: merge?.person_id ?? null,
          isDemo,
        });
      }
    }

    return { contributions, groups: groupMeta };
  }, [mirror, queue, profileId, demoActive, personalOnly]);

  return rows;
}

export function usePeopleBalances(
  profileId: string | null,
  personalOnly = false,
): LocalRead<PersonBalanceRow[]> {
  const { contributions } = useBalanceContributions(profileId, personalOnly);
  const rows = useMemo(() => aggregatePeopleBalances(contributions), [contributions]);
  return useLocalRead(rows);
}

export function useOwedByGroup(
  profileId: string | null,
  direction: OwedDirection,
  personalOnly = false,
) {
  const { contributions, groups } = useBalanceContributions(profileId, personalOnly);
  const result = useMemo(
    () => owedByGroup(contributions, groups, direction),
    [contributions, groups, direction],
  );
  return useLocalRead(result);
}

/** One group you share with a person: what the pair screens draw about it. */
export interface PairGroupMeta {
  groupId: string;
  /** The group's own name, or the member-derived label for an unnamed one. */
  name: string;
  coverEmoji: string | null;
  type: GroupType;
  photoPath: string | null;
  memberCount: number;
  startDate: string | null;
  endDate: string | null;
  simplify: boolean;
  /** The other person's active member row here (falls back to any row of theirs). */
  otherMemberId: string;
  viewerMemberId: string;
  /** What this group calls the other person, for a screen that has no profile yet. */
  otherName: string;
  /** Every row of them here is a guest added by name. */
  otherIsGhost: boolean;
  /** The viewer runs this group, so may say who a placeholder in it really is. */
  viewerIsAdmin: boolean;
  /** `otherMemberId` is a row that has left or been retired: nothing can be done to it. */
  otherHasLeft: boolean;
}

export interface PairView {
  pair: PairBalances;
  /** Every group you share with them, square or not, in the pair's order first. */
  groups: PairGroupMeta[];
}

/**
 * What one person owes you, group by group — the single source both the person
 * screen and the Who-pays-whom screen draw from (`pairBalances` in core).
 *
 * Built from the same mirror and the same pairwise edges `usePeopleBalances`
 * sums for the Friends list; a group with Simplify on additionally carries the
 * plan its own ledger proposes, so the pair can be told the amount that group
 * will actually ask for. The other person is every member row whose
 * `personKeyOf` is `personKey` — a merged ghost has several.
 */
export function usePairBalances(profileId: string | null, personKey: string): LocalRead<PairView> {
  const { mirror, queue } = useSync();
  const demoActive = useDemoActive(profileId, false);

  const view = useMemo<PairView>(() => {
    const empty: PairView = { pair: { groups: [], totals: [] }, groups: [] };
    if (!profileId || !personKey) return empty;
    const mergeByMember = new Map(ghostMerges(mirror).map((merge) => [merge.member_id, merge]));
    const inputs: PairGroupInput[] = [];
    const metas = new Map<string, PairGroupMeta>();

    const all: GroupRow[] = [
      ...(materialiseLedgerGroups(mirror, queue) as unknown as GroupRow[]),
      ...(demoActive ? [demoGroupRow()] : []),
    ];
    for (const group of all) {
      const isDemo = group.id === DEMO_GROUP_ID;
      const members = isDemo
        ? demoMembers(profileId)
        : (materialiseMembers(mirror, queue, {
            groupId: group.id,
            includeLeft: true,
          }) as unknown as MemberRow[]);
      const me = members.find((member) => isViewer(member, profileId) && member.left_at === null);
      if (!me) continue;
      const others = members.filter(
        (member) =>
          member.id !== me.id &&
          personKeyOf({
            profileId: member.profile_id,
            mergePersonId: mergeByMember.get(member.id)?.person_id ?? null,
            memberId: member.id,
          }) === personKey,
      );
      if (others.length === 0) continue;

      const snapshots = (
        isDemo
          ? demoExpenses()
          : (materialiseExpenses(mirror, queue, { groupId: group.id }) as unknown as ExpenseRow[])
      )
        .map((expense) => toSnapshot(expense as unknown as ExpenseRow))
        .filter((snapshot): snapshot is ExpenseSnapshot => snapshot !== null);
      const ledgerSnapshots = ledgerSnapshotsOf(snapshots, group);
      const settlements = toSettlementSnapshots(
        (isDemo
          ? demoSettlements()
          : (materialiseSettlements(mirror, queue, {
              groupId: group.id,
            }) as unknown as SettlementRow[])) as unknown as SettlementRow[],
      );
      const simplifies = group.simplify_debts === true;
      const familyPlan = hasFamilies(group.units)
        ? familyTransfers(computeNetBalances(ledgerSnapshots, settlements), group.units)
        : null;
      inputs.push({
        groupId: group.id,
        simplify: simplifies || familyPlan !== null,
        viewerMemberId: me.id,
        otherMemberIds: others.map((member) => member.id),
        edges: computePairwiseBalances(ledgerSnapshots, settlements),
        suggested:
          familyPlan ??
          (simplifies
            ? simplifyKeepingGhostsDirect(
                computeNetBalances(ledgerSnapshots, settlements),
                computePairwiseBalances(ledgerSnapshots, settlements),
                new Set(members.filter(isGhost).map((member) => member.id)),
              )
            : null),
      });
      metas.set(group.id, {
        groupId: group.id,
        name: groupLabel(group, members, profileId),
        coverEmoji: group.cover_emoji,
        type: group.type,
        photoPath: group.photo_path,
        memberCount: members.filter((member) => member.left_at === null).length,
        startDate: group.start_date,
        endDate: group.end_date,
        simplify: simplifies,
        otherMemberId: (others.find((member) => member.left_at === null) ?? others[0]).id,
        otherHasLeft: !others.some((member) => member.left_at === null),
        viewerMemberId: me.id,
        otherName: (() => {
          const head = others.find((member) => member.left_at === null) ?? others[0];
          return (
            head?.profile?.display_name ??
            mergeByMember.get(head?.id ?? '')?.display_name ??
            head?.ghost_name ??
            ''
          );
        })(),
        otherIsGhost: others.every((member) => isGhost(member)),
        viewerIsAdmin: me.role === 'admin',
      });
    }

    const pair = pairBalances(inputs);
    const ordered = [
      ...pair.groups.flatMap((entry) => metas.get(entry.groupId) ?? []),
      ...[...metas.values()].filter(
        (meta) => !pair.groups.some((entry) => entry.groupId === meta.groupId),
      ),
    ];
    return { pair, groups: ordered };
  }, [mirror, queue, profileId, personKey, demoActive]);

  return useLocalRead(view);
}

/**
 * What the other person owes you (or you them) in each group a shared loan
 * lives in, read off the same pairwise ledger the Friends list sums. Keyed
 * group → currency → net (positive: they owe you), so a loan's outstanding
 * amount (`syncedOutstanding` in core) is the group balance, never a figure of
 * the personal ledger's own. `groups` is the set of group ids still present on
 * this device, so a link to a deleted group can be told from a square balance.
 */
export interface SyncedLoanNets {
  nets: ReadonlyMap<string, ReadonlyMap<string, bigint>>;
  groups: ReadonlySet<string>;
}

const NO_NETS: SyncedLoanNets = { nets: new Map(), groups: new Set() };

export function useSyncedLoanNets(
  profileId: string | null,
  links: readonly { groupId: string; myMemberId: string; otherMemberId: string }[],
): SyncedLoanNets {
  const { mirror, queue } = useSync();
  const key = links
    .map((link) => `${link.groupId}:${link.myMemberId}:${link.otherMemberId}`)
    .join();
  return useMemo<SyncedLoanNets>(() => {
    if (!profileId || links.length === 0) return NO_NETS;
    const rows = materialiseLedgerGroups(mirror, queue) as unknown as GroupRow[];
    const present = new Set(rows.map((group) => group.id));
    const nets = new Map<string, ReadonlyMap<string, bigint>>();
    for (const link of links) {
      if (!present.has(link.groupId) || nets.has(link.groupId)) continue;
      const group = rows.find((row) => row.id === link.groupId);
      if (!group) continue;
      const snapshots = (
        materialiseExpenses(mirror, queue, { groupId: link.groupId }) as unknown as ExpenseRow[]
      )
        .map((expense) => toSnapshot(expense))
        .filter((snapshot): snapshot is ExpenseSnapshot => snapshot !== null);
      const settlements = toSettlementSnapshots(
        materialiseSettlements(mirror, queue, {
          groupId: link.groupId,
        }) as unknown as SettlementRow[],
      );
      const pair = pairBalances([
        {
          groupId: link.groupId,
          simplify: false,
          viewerMemberId: link.myMemberId,
          otherMemberIds: [link.otherMemberId],
          edges: computePairwiseBalances(ledgerSnapshotsOf(snapshots, group), settlements),
          suggested: null,
        },
      ]);
      nets.set(link.groupId, new Map(pair.totals.map((total) => [total.currency, total.net])));
    }
    return { nets, groups: present };
    // `key` stands for `links`, which callers rebuild every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mirror, queue, profileId, key]);
}

/**
 * The recent-activity feed, entirely from the mirror — offline-first (ADR-005).
 *
 * `activity_log` is already pulled into the mirror per group, so the global feed
 * is a read over what is on the phone rather than a network call: it shows the
 * moment the app opens, works with no connection, and never empties because a
 * request failed. The rows are stored raw (no embeds), so the group and the
 * actor are joined back on from the mirrored `groups` and `group_members` — a
 * member row carries its own `profile.display_name`, so a name needs no fetch.
 *
 * Newest-first across every group the phone knows about; the screen paginates
 * this local list rather than asking the server for the next page.
 */
const NO_ACTIVITY: RecentActivityRow[] = [];

/**
 * The activity feed from the mirror. `enabled: false` skips the build entirely,
 * for a screen that wants its push animation to finish first (see
 * `useTransitionSettled`): the pass walks the whole local history.
 */
export function useRecentActivity(
  myProfileId: string | null = null,
  enabled = true,
): RecentActivityRow[] {
  const { mirror } = useSync();
  return useMemo(
    () =>
      enabled
        ? recentActivity(mirror, myProfileId).filter(
            (row) => COMPANIES_ENABLED || row.group?.type !== 'company',
          )
        : NO_ACTIVITY,
    [mirror, myProfileId, enabled],
  );
}

/** When somebody else last did something in any group, in ms (0: never). */
export function useNewestActivityFromOthers(myProfileId: string | null): number {
  const { mirror } = useSync();
  return useMemo(
    () => newestActivityFromOthers(mirror, myProfileId, !COMPANIES_ENABLED),
    [mirror, myProfileId],
  );
}

/** Per group, when somebody else last did something in it, in ms (absent: never). */
export function useNewestActivityFromOthersByGroup(
  myProfileId: string | null,
): Map<string, number> {
  const { mirror } = useSync();
  return useMemo(
    () => newestActivityFromOthersByGroup(mirror, myProfileId, !COMPANIES_ENABLED),
    [mirror, myProfileId],
  );
}

/** How much a destination (group, or a person's 1:1 group) has been used. */
export interface DestinationUsage {
  /** ISO of the most recent non-deleted expense in it, or null if never. */
  lastAt: string | null;
  /** How many non-deleted expenses it holds — the "how often" signal. */
  count: number;
}

/**
 * Per-group usage read straight from the expense mirror: for each group, the
 * newest expense's timestamp and how many it holds. Both the destination picker's
 * "recent" and "frequent" badges are derived from this — one pass over the local
 * ledger, keyed by group id, so a person's 1:1 group is covered by the same map.
 * Soft-deleted expenses (ADR-005 tombstones) do not count towards either.
 */
export function useDestinationUsage(): Map<string, DestinationUsage> {
  const { mirror } = useSync();
  return useMemo(() => {
    const ledgerGroupIds = materialiseLedgerGroupIds(mirror, []);
    const usage = new Map<string, DestinationUsage>();
    for (const row of rowsFor(mirror, SyncTable.Expenses)) {
      const e = row as unknown as {
        group_id: string;
        created_at: string;
        deleted_at: string | null;
      };
      if (e.deleted_at || !ledgerGroupIds.has(e.group_id)) continue;
      const prev = usage.get(e.group_id);
      if (!prev) {
        usage.set(e.group_id, { lastAt: e.created_at, count: 1 });
      } else {
        prev.count += 1;
        if (String(e.created_at) > String(prev.lastAt)) prev.lastAt = e.created_at;
      }
    }
    return usage;
  }, [mirror]);
}

/**
 * One group, entirely from the mirror.
 *
 * `balances` is the exception and stays a network read — it is the server's
 * independently derived answer, kept only so `useGroupLedger` can notice if the
 * two ever disagree. It is allowed to be absent; a group opens without it.
 */
export function useGroup(groupId: string) {
  const { mirror, queue, hydrated, hasSynced, status } = useSync();
  const viewerId = useViewerId();
  const demo = isDemoGroupId(groupId);
  // `isNewAccount` is `false` here on purpose, not a real read of the group
  // count: this hook opens one already-known group, which on every ordinary
  // path (tap a row on Home or Groups) means `useGroups` has already made
  // the account's one-time demo decision. A deep link straight into a group
  // screen on a brand-new install is the one path that could ask first; in
  // that narrow case the demo simply does not resolve on this screen, and
  // resolves normally a moment later once Home mounts and decides for real.
  const demoActive = useDemoActive(demo ? viewerId : null, false);
  const showDemo = demo && demoActive && viewerId !== null;

  const rows = useMemo(() => {
    if (demo) {
      if (!showDemo || !viewerId) {
        return {
          group: null,
          members: [],
          everyone: [],
          settlements: [],
          activity: [],
          stored: [],
          withPending: [],
        };
      }
      const expenses = demoExpenses();
      return {
        group: demoGroupRow(),
        members: demoMembers(viewerId),
        everyone: demoMembers(viewerId),
        settlements: demoSettlements(),
        activity: [] as ActivityRow[],
        stored: expenses,
        withPending: expenses,
      };
    }
    // Build the one group we want instead of materialising and sorting every
    // group only to `.find` a single row.
    const built = materialiseGroup(mirror, queue, groupId) as unknown as GroupRow | undefined;
    // A deleted group (A49) resolves to null, so a stale deep link into it lands
    // on the "not found" state rather than a live screen.
    //
    // An archived one does not, any more. It used to, on the reasoning that
    // `materialiseGroups` hides archived trips and this should match — but those
    // are different questions. Hiding a finished trip from the dashboard is the
    // point of archiving; refusing to *open* it meant the Friends list could
    // show a balance owed inside an archived group with nowhere to go, and the
    // archive shelf in settings could only offer Unarchive, never a look. The
    // ledger was never deleted; it was only unreachable.
    const group = built && !built.deleted_at ? built : null;
    const members = materialiseMembers(mirror, queue, { groupId }) as unknown as MemberRow[];
    // Everyone who ever appeared in the group, for resolving names in the past.
    const everyone = materialiseMembers(mirror, queue, {
      groupId,
      includeLeft: true,
    }) as unknown as MemberRow[];
    const settlements = materialiseSettlements(mirror, queue, {
      groupId,
    }) as unknown as SettlementRow[];
    const activity = (
      rowsFor(mirror, SyncTable.ActivityLog, groupId) as unknown as ActivityRow[]
    ).sort(byNewest((row) => String(row.created_at)));

    // Server rows, and server rows with the queue replayed on top. Screens want
    // the second; anything checking what the server actually knows wants the
    // first, and conflating them is how a queued expense starts looking real
    // enough to reconcile against.
    const stored = (rowsFor(mirror, SyncTable.Expenses, groupId) as unknown as ExpenseRow[]).sort(
      byNewest((row) => String(row.created_at)),
    );
    const withPending = materialiseExpenses(mirror, queue, {
      groupId,
    }) as unknown as ExpenseRow[];

    return { group, members, everyone, settlements, activity, stored, withPending };
  }, [mirror, queue, groupId, demo, showDemo, viewerId]);

  // A group that is not in the mirror yet is not necessarily a group that does
  // not exist: one just joined, or a brand-new session's first sync, has not
  // been pulled. Keep the screen loading through that window rather than
  // announcing "not found" to somebody who joined a second ago.
  const found = rows.group !== null;
  const remaining = found || demo ? 0 : expectedGroupRemaining(groupId);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (remaining <= 0) return;
    // Re-render when the window closes, so the wait ends even if nothing syncs.
    const timer = setTimeout(() => setTick((n) => n + 1), remaining + 50);
    return () => clearTimeout(timer);
  }, [remaining]);
  useEffect(() => {
    if (found) forgetExpectedGroup(groupId);
  }, [found, groupId]);
  const arriving =
    !demo && groupMayStillArrive({ found, hydrated, hasSynced, status, expecting: remaining > 0 });

  const localGroup = useLocalRead(rows.group);
  const group = arriving ? { ...localGroup, isLoading: true } : localGroup;
  const members = useLocalRead(rows.members);
  const everyone = useLocalRead(rows.everyone);
  const settlements = useLocalRead(rows.settlements);
  const activity = useLocalRead(rows.activity, true);
  const expenses = useLocalRead(rows.stored);

  const balances = useQuery({
    queryKey: keys.balances(groupId),
    queryFn: () => fetchBalances(groupId),
    // The demo group has no server row to cross-check against — asking would
    // just be a network call that 404s on every open of a demo trip.
    enabled: Boolean(groupId) && !demo,
  });

  return {
    group,
    // Who is in the group now: what every picker for a new expense, split or
    // settle-up offers.
    members,
    // Everyone who has ever been in it, people who left or were removed included.
    // For names in bills, balances and history — never for choosing who to add.
    everyone,
    // `expenses.data` is what the server has; `expenses.rows` is what to render.
    expenses: { ...expenses, rows: rows.withPending },
    settlements,
    activity,
    balances,
  };
}

/**
 * Wire row → the shape the balance maths wants.
 *
 * Every one of these `BigInt(...)` calls throws a bare `SyntaxError` on a string
 * that is not an integer — an amount from an older build, a truncated payload, a
 * row overlaid from the offline queue. All of these run inside a render-time
 * `useMemo`, so a throw here is not a wrong number on one line: it unmounts the
 * screen, and because the row is on disk it does the same again on the next
 * launch. Core's `toExpenseSnapshot` already guards exactly this; these two are
 * the mobile copies that did not. A row that cannot be read is dropped instead —
 * every caller filters nulls — which is one line missing from a list rather than
 * a ledger nobody can open.
 */
export function toSnapshot(expense: ExpenseRow): ExpenseSnapshot | null {
  const version = expense.currentVersion;
  if (!version) return null;
  try {
    return {
      id: expense.id,
      currency: version.currency,
      amount: BigInt(version.amount),
      payers: Object.fromEntries(version.payers.map((row) => [row.member_id, BigInt(row.amount)])),
      shares: Object.fromEntries(version.shares.map((row) => [row.member_id, BigInt(row.amount)])),
      date: version.expense_date,
      deletedAt: expense.deleted_at,
      // Read by `toSettleExpense`, which decides whether it is a usable rate.
      fx: version.fx ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * A group's bills as its balances count them (ADR-003 amendment): a foreign bill
 * with a stored rate in the group's currency when the group settles in it, and
 * every other bill exactly as written. The same rule Postgres applies in
 * `waves_group_expense_lines`, so the device and the server agree to the paisa.
 */
export function toLedgerSnapshots(
  rows: readonly ExpenseRow[],
  group: Pick<GroupRow, 'default_currency' | 'convert_to_group_currency'> | null | undefined,
): ExpenseSnapshot[] {
  return ledgerSnapshotsOf(rows.map(toSnapshot), group);
}

export function toSettlementSnapshot(row: SettlementRow): SettlementSnapshot | null {
  try {
    return {
      id: row.id,
      from: row.from_member_id,
      to: row.to_member_id,
      currency: row.currency,
      amount: BigInt(row.amount),
      status: row.status,
      at: row.initiated_at,
      allocations: row.allocations?.map((allocation) => ({
        expenseId: allocation.expense_id,
        amount: BigInt(allocation.amount),
      })),
    };
  } catch {
    return null;
  }
}

/** `toSettlementSnapshot` over a list, minus the rows that would not read. */
export function toSettlementSnapshots(rows: readonly SettlementRow[]): SettlementSnapshot[] {
  return rows
    .map(toSettlementSnapshot)
    .filter((snapshot): snapshot is SettlementSnapshot => snapshot !== null);
}

export interface GroupLedger {
  balances: Map<MemberId, bigint>;
  /** Every member's balance in every currency — what `simplify` ran over; the
   *  family lens rolls it up by family and simplifies again. */
  net: NetBalances;
  transfers: Transfer[];
  myMemberId: MemberId | null;
  myBalance: bigint;
  /** The currency `myBalance` is in: the group's, unless the viewer is square
   *  there and open in another. */
  myCurrency: string;
  /** In a family but not its settler: who settles for the viewer's family
   *  (`myBalance` is then 0). Null otherwise. */
  familySettler: MemberId | null;
  /** The viewer is their family's settler, so `myBalance` is the family's. */
  forFamily: boolean;
  /** Payees whose payments the viewer may confirm: themselves, plus their
   *  family's settler when that settler has no account. */
  confirmsFor: ReadonlySet<MemberId>;
  /** Whether the WHOLE group is square — every member, in every currency (A49).
   *  Not a gate on deleting a group any more, but the reason the delete
   *  confirmation has to spell out which debts are about to vanish. */
  groupSettled: boolean;
  /** Difference the still-unconfirmed settlements would make (TDR §3.3). */
  pending: bigint;
  /** Whether this group counts foreign bills in its own currency (ADR-003
   *  amendment). When true, every transfer in another currency is a bill with no
   *  rate yet — something to fix, not something to pay. */
  convertsToGroupCurrency: boolean;
  /** Currencies of live bills that were converted into the group currency, for
   *  the "includes ₫ bills at their recorded rates" caption. Empty otherwise. */
  convertedFrom: CurrencyCode[];
  /** What the group has cost per currency and the viewer's share (their family's, in a family). */
  spend: GroupSpend[];
  /** The share is the viewer's whole family's, not just their own. */
  spendForFamily: boolean;
  /**
   * True when the server's stored balances disagree with our recomputation,
   * *and* the comparison was a fair one — see `comparable` below. Never
   * rendered: `useBalanceCrossCheck` acts on it.
   */
  mismatch: boolean;
  loading: boolean;
}

export function useGroupLedger(groupId: string, myProfileId: string | null): GroupLedger {
  const { group, members, expenses, settlements, balances } = useGroup(groupId);
  const { queue, status } = useSync();
  const lastSyncedAt = useLastSyncedAt();

  // Is the server's snapshot even comparable with ours right now? See
  // `isCrossCheckComparable` — every false alarm this fixes was a timing gap,
  // not an arithmetic one.
  const comparable = isCrossCheckComparable({
    queuedHere: queue.some((item) => item.groupId === groupId),
    syncing: status === 'syncing',
    fetching: balances.isFetching,
    fetchedAt: balances.dataUpdatedAt,
    syncedAt: lastSyncedAt ? Date.parse(lastSyncedAt) : 0,
  });

  const ledger = useMemo(() => {
    const loading =
      group.isLoading || members.isLoading || expenses.isLoading || settlements.isLoading;

    const currency = group.data?.default_currency ?? fallbackCurrency();
    const convertsToGroupCurrency = group.data?.convert_to_group_currency === true;
    const snapshots = toLedgerSnapshots(expenses.rows, group.data);
    const settlementSnapshots = toSettlementSnapshots(settlements.data ?? []);

    const net = computeNetBalances(snapshots, settlementSnapshots);
    const withPending = computeNetBalances(snapshots, settlementSnapshots, {
      includePending: true,
    });
    const computed = net.get(currency) ?? new Map<MemberId, bigint>();

    // Is the WHOLE group square (A49)? Across every currency, not just the group
    // default — a USD balance left open still means the group is not settled.
    // This no longer decides whether a delete is allowed (an admin may delete an
    // unsettled group); it decides how loudly the confirmation has to warn, since
    // deleting with balances open destroys that record for every member.
    let groupSettled = true;
    for (const perMember of net.values()) {
      for (const balance of perMember.values()) {
        if (balance !== 0n) {
          groupSettled = false;
          break;
        }
      }
      if (!groupSettled) break;
    }

    const myMemberId =
      (members.data ?? []).find((member) => isViewer(member, myProfileId))?.id ?? null;
    // Families settle as one: the settler carries the family's balance, the
    // rest of the family is told who settles for them.
    const units = group.data?.units;
    // Every currency counts: a family square in the group currency but owing
    // in another is not settled, so the header names that other bucket.
    const mine = myMemberId ? memberSettleBuckets(net, units, myMemberId) : null;
    const myCurrency =
      mine && !mine.balances.has(currency) ? ([...mine.balances.keys()][0] ?? currency) : currency;
    const myBalance = mine?.balances.get(myCurrency) ?? 0n;
    const myPending = myMemberId
      ? memberSettleView(withPending.get(myCurrency) ?? new Map(), units, myMemberId).balance -
        myBalance
      : 0n;

    // Cross-check against what the database derived independently, but only
    // when the two are describing the same moment (`comparable`).
    let mismatch = false;
    if (balances.data && comparable) {
      const stored = new Map(
        balances.data
          .filter((row) => row.currency === currency)
          .flatMap((row) => {
            const balance = safeBig(row.balance);
            return balance === null ? [] : [[row.member_id, balance] as const];
          }),
      );
      const everyone = new Set([...stored.keys(), ...computed.keys()]);
      for (const member of everyone) {
        if ((stored.get(member) ?? 0n) !== (computed.get(member) ?? 0n)) {
          mismatch = true;
          break;
        }
      }
    }

    const { spend, forFamily: spendForFamily } = groupSpend(snapshots, units, myMemberId);
    const pairwise = computePairwiseBalances(snapshots, settlementSnapshots);
    const transfers = group.data?.simplify_debts
      ? simplifyKeepingGhostsDirect(
          net,
          pairwise,
          new Set((members.data ?? []).filter(isGhost).map((member) => member.id)),
        )
      : pairwise.map((edge) => ({
          from: edge.from,
          to: edge.to,
          currency: edge.currency,
          amount: edge.amount,
        }));

    return {
      balances: computed,
      net,
      transfers,
      myMemberId,
      myBalance,
      myCurrency,
      familySettler: mine?.settler ?? null,
      forFamily: mine?.forFamily ?? false,
      confirmsFor: myMemberId
        ? confirmsFor(units, myMemberId, (id) =>
            (members.data ?? []).some((member) => member.id === id && !isGhost(member)),
          )
        : new Set<MemberId>(),
      groupSettled,
      pending: myPending,
      convertsToGroupCurrency,
      convertedFrom: convertedCurrencies(snapshots),
      spend,
      spendForFamily,
      mismatch,
      loading,
    };
  }, [
    group.data,
    group.isLoading,
    members.data,
    members.isLoading,
    expenses.rows,
    expenses.isLoading,
    settlements.data,
    settlements.isLoading,
    balances.data,
    comparable,
    myProfileId,
  ]);

  useBalanceCrossCheck(groupId, ledger.mismatch, balances);
  return ledger;
}

/**
 * What to do when the two computations disagree: check again, then tell us.
 *
 * This used to be a red card on the group screen saying the device and the
 * server disagreed about the balances. It was the wrong thing to show anybody.
 * The number beside it is derived from the append-only ledger, which ADR-004
 * makes the source of truth, and the server's projection is held to that same
 * truth by a CI invariant — so the card could not tell the reader anything
 * they could act on, and alarmed them about their own money for what was, in
 * every observed case, a stale cached snapshot on this device.
 *
 * So: refetch once, silently. If the fresh answer still disagrees, that is a
 * real defect and belongs in our inbox, not on their screen.
 */
function useBalanceCrossCheck(
  groupId: string,
  mismatch: boolean,
  balances: { dataUpdatedAt: number; refetch: () => unknown },
): void {
  // The snapshot we asked to be replaced, and the one we have already reported.
  // Both belong to one group, and the group is kept beside them: if this hook
  // is handed a different `groupId` — the same screen carrying a second group,
  // a deep link — the previous group's marks would claim a refetch had already
  // happened for a group nothing has been asked about yet, and its very first
  // mismatch would be reported without the second look that decides whether it
  // is real.
  const marks = useRef<{
    groupId: string;
    refetchedFrom: number | null;
    reportedAt: number | null;
  }>({ groupId, refetchedFrom: null, reportedAt: null });

  const { dataUpdatedAt, refetch } = balances;

  useEffect(() => {
    // Read inside the effect, never during render (the compiler forbids it, and
    // a ref read while rendering is a bug waiting for concurrent mode anyway).
    if (marks.current.groupId !== groupId) {
      marks.current = { groupId, refetchedFrom: null, reportedAt: null };
    }
    const state = marks.current;

    if (!mismatch) {
      state.refetchedFrom = null;
      state.reportedAt = null;
      return;
    }

    if (state.refetchedFrom === null) {
      state.refetchedFrom = dataUpdatedAt;
      void refetch();
      return;
    }

    // Still disagreeing on a snapshot fetched *after* we asked for a fresh one.
    if (dataUpdatedAt > state.refetchedFrom && state.reportedAt !== dataUpdatedAt) {
      state.reportedAt = dataUpdatedAt;
      reportHandled(
        new Error(`group ${groupId}: server balances disagree with the local ledger`),
        'ledger.crossCheck',
      );
    }
  }, [groupId, mismatch, dataUpdatedAt, refetch]);
}

/**
 * A monotonic suffix so each realtime subscription gets its own channel topic.
 *
 * `backend.channel(topic)` returns an *existing* channel when one with that
 * topic is still registered, and `removeChannel()` is async and fire-and-forget.
 * So a fast unmount → remount — which is exactly what React does when it freezes
 * a navigated-away screen and reconnects its effects on return — can hand the
 * new effect back the previous, still-subscribed channel; adding a
 * `postgres_changes` callback to an already-subscribed channel throws. A fresh
 * suffix on every mount sidesteps the reuse: the old channel is torn down by its
 * own cleanup while the new one is built clean and unsubscribed.
 */
let realtimeChannelSeq = 0;

/**
 * Live group channel (TDR §1). Any change to the group's rows pulls the group,
 * so a second device sees an expense without a manual refresh.
 *
 * It syncs rather than invalidates: the screen reads the mirror, so a query
 * marked stale would change nothing on it. Realtime's job here is to say "there
 * is something new", not to carry it — the row still arrives through sync,
 * which is the one path that also writes it to disk.
 */
export function useGroupRealtime(groupId: string): void {
  const queryClient = useQueryClient();
  const viewerId = useViewerId();

  useEffect(() => {
    // The demo group has no server rows to watch. With no session the socket holds the anon
    // key, which cannot read these tables: Realtime rejects the filter ("invalid column").
    if (!groupId || isDemoGroupId(groupId) || !viewerId) return;

    let channel = backend.channel(`group:${groupId}:${++realtimeChannelSeq}`);
    // expense_versions/payers/shares have no group_id column to filter on;
    // the rows below always change alongside them, so this stays cheap.
    for (const table of GROUP_REALTIME_TABLES) {
      channel = channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table,
          filter: `${GROUP_REALTIME_FILTERS[table]}=eq.${groupId}`,
        },
        () => invalidateGroup(queryClient, groupId),
      );
    }
    channel.subscribe();

    return () => {
      void backend.removeChannel(channel);
    };
  }, [groupId, viewerId, queryClient]);
}

/**
 * Pull the group, and mark stale the few things still read over the network.
 *
 * Most of what a group screen shows now comes from the mirror, so the sync is
 * the part that matters; the invalidations cover what sync does not carry —
 * the server's cross-check balances, receipts and spending.
 *
 * The invalidations wait for the flush. They used to fire alongside it, which
 * meant the refetched balances could describe the moment *before* the write
 * being invalidated for — a server snapshot one expense out of date, held
 * against a local ledger that already had it. The flush is still allowed to
 * fail; a refetch after a failed sync is merely early, not wrong.
 */
export function invalidateGroup(queryClient: QueryClient, groupId: string): void {
  void syncEngine
    .flush({ groupIds: [groupId] })
    .catch(() => undefined)
    .then(() => {
      void queryClient.invalidateQueries({ queryKey: ['group', groupId] });
      // An edit applied after the form closed (offline, or a slow sync) still
      // has to show in the open History tab.
      void queryClient.invalidateQueries({ queryKey: ['expense'] });
    });
}

// ─────────────────────────────────────────────────────────── mutations ──

/**
 * Every write below queues rather than calls.
 *
 * `mutate` persists the envelope to SQLite before it resolves and returns as
 * soon as it is on disk, so the screen can move on at the speed of the phone
 * and a force-kill on the next line still syncs. They used to call the RPCs
 * directly, which meant every one of them simply failed with no signal —
 * offline the app could read nothing and write nothing.
 *
 * The ids are generated here rather than by the database. A group has to have
 * an id the moment it exists, because the expenses queued behind it reference
 * it, and the server is told to use the one the client already chose.
 */
export function useCreateGroup() {
  const { mutate } = useSync();
  const { profile } = useAuth();
  return useMutation({
    mutationFn: async (input: Parameters<typeof createGroup>[0]) => {
      if (!(await requestActionAd('group_create_rewarded'))) throw new AdGateCancelledError();
      const groupId = input.groupId ?? randomUUID();
      // Always name the creator's membership id, even when the caller did not,
      // so any expense made in this group offline references a member that will
      // exist with this exact id once the create syncs (the server honours it).
      const creatorMemberId = input.creatorMemberId ?? randomUUID();
      await mutate(MutationKind.GroupCreate, groupId, {
        name: input.name?.trim() || null,
        type: input.type,
        currency: input.currency,
        emoji: input.emoji ?? null,
        simplify: input.simplify ?? true,
        photoPath: input.photoPath ?? null,
        country: input.country ?? null,
        creatorMemberId,
        creatorProfileId: profile?.id ?? null,
        creatorName: profile?.display_name ?? null,
      });
      trackFeature('group_created');
      return groupId;
    },
  });
}

export function useWriteExpense(groupId: string) {
  const { mutate } = useSync();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: Omit<WriteExpenseInput, 'groupId'> & { intentId?: string }) => {
      // `intentId`: a new expense's id, minted once per save intent so a double
      // tap or a retry re-sends the same expense instead of making another.
      const expenseId = input.expenseId ?? input.intentId ?? randomUUID();
      await mutate(
        input.expenseId ? MutationKind.ExpenseUpdate : MutationKind.ExpenseCreate,
        groupId,
        {
          ...serialiseExpense(input),
          expenseId,
        },
        input.expenseId ? undefined : input.intentId,
      );
      if (input.expenseId) {
        await syncEngine.flush({ groupIds: [groupId] }).catch(() => undefined);
        await queryClient.invalidateQueries({ queryKey: ['expense', expenseId, 'versions'] });
      } else {
        // Every new group expense (quick sheet, itemize, voice) can be the first shared one.
        void requestFirstExpensePushPrompt();
        trackFeature('expense_group');
      }
      return expenseId;
    },
  });
}

export function useDeleteExpense(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: (expenseId: string) => mutate(MutationKind.ExpenseDelete, groupId, { expenseId }),
  });
}

export function useRestoreExpense(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: (expenseId: string) => mutate(MutationKind.ExpenseRestore, groupId, { expenseId }),
  });
}

export function useRecordSettlement(groupId: string) {
  const { mutate, mirror, queue } = useSync();
  const { profile } = useAuth();
  return useMutation({
    mutationFn: async (input: Parameters<typeof recordSettlement>[0]) => {
      // The floor under every caller: a group that settles in its own currency
      // takes only that currency (the server refuses the rest with
      // UPDATE_APP_TO_SETTLE). A debt in another one is a bill with no rate yet;
      // the screens offer "Add rate" instead, and nothing reaches the queue.
      const group = shownGroups(mirror, queue).find((row) => row.id === input.groupId);
      if (
        group &&
        isRatelessTransfer(
          { currency: input.currency ?? group.default_currency },
          group.default_currency,
          group.convert_to_group_currency === true,
        )
      ) {
        return Promise.reject(
          new Error('NO_RATE_YET: this debt has no rate into the group currency yet'),
        );
      }
      const settlementId = randomUUID();
      // The person receiving the money recording it is the confirmation: only a
      // payer-recorded payment waits for the payee to agree. The server creates
      // it confirmed on its own (it mints its own row id, so a second "confirm"
      // mutation naming this one would never find it); `confirmed` only shapes
      // the overlay until the pull brings the real row.
      const viewerIsPayee = (
        materialiseMembers(mirror, queue, { groupId: input.groupId }) as unknown as MemberRow[]
      ).some((member) => member.id === input.toMemberId && isViewer(member, profile?.id));
      const saved = await mutate(
        MutationKind.SettlementCreate,
        input.groupId,
        {
          // Chosen here so the overlay has a stable row to show while it waits.
          settlementId,
          confirmed: viewerIsPayee,
          from: input.fromMemberId,
          to: input.toMemberId,
          amount: input.amount.toString(),
          // The enum only knows these four; `rail` carries the truth.
          method: (['upi', 'cash', 'bank', 'other'] as const).includes(
            input.rail as 'upi' | 'cash' | 'bank' | 'other',
          )
            ? input.rail
            : 'other',
          rail: input.rail,
          currency: input.currency ?? null,
          note: input.note ?? null,
          // The day the money moved: today on this phone unless the caller says otherwise.
          paidAt: input.paidAt ?? localDay(new Date()),
          ...(input.owed !== undefined ? { owed: input.owed.toString() } : {}),
          allocations: (input.allocations ?? []).map((allocation) => ({
            expenseId: allocation.expenseId,
            amount: allocation.amount.toString(),
          })),
        },
        input.clientMutationId,
      );
      trackFeature('settle_up');
      return saved;
    },
  });
}

/**
 * The payee acts on a payment only if it is still pending. The phone may be
 * minutes behind a payer who just withdrew it, so pull the group first and read
 * the fresh row: a withdrawn payment ends in a calm "X withdrew this payment"
 * (`PaymentWithdrawnError`) instead of a queued change the server must refuse.
 */
async function ensureStillPending(groupId: string, settlementId: string): Promise<void> {
  await Promise.race([
    syncEngine.flush({ groupIds: [groupId] }).catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]);
  const { mirror, queue } = syncEngine.getState();
  const members = materialiseMembers(mirror, queue, {
    groupId,
    includeLeft: true,
  }) as unknown as MemberRow[];
  assertStillPending(
    rowsFor(mirror, SyncTable.Settlements, groupId) as unknown as SettlementRow[],
    settlementId,
    (memberId) => {
      const member = members.find((candidate) => candidate.id === memberId);
      return member ? displayName(member) : '';
    },
  );
}

/** The payee confirms a claimed payment ("Confirm received"). */
export function useConfirmSettlement(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: async (settlementId: string) => {
      await ensureStillPending(groupId, settlementId);
      return mutate(MutationKind.SettlementTransition, groupId, {
        settlementId,
        to: SettlementStatus.Confirmed,
      } satisfies SettlementTransitionPayload);
    },
  });
}

/** The payer withdraws a payment they recorded (a mistaken or duplicate claim). */
export function useCancelSettlement(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: (settlementId: string) =>
      mutate(MutationKind.SettlementTransition, groupId, {
        settlementId,
        to: SettlementStatus.Cancelled,
      } satisfies SettlementTransitionPayload),
  });
}

/** The payee rejects a claimed payment that never reached them. */
export function useDisputeSettlement(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: async (settlementId: string) => {
      await ensureStillPending(groupId, settlementId);
      return mutate(MutationKind.SettlementTransition, groupId, {
        settlementId,
        to: SettlementStatus.Disputed,
      } satisfies SettlementTransitionPayload);
    },
  });
}

// ─────────────────────────────────────────────── captures / inbox (A34) ──
//
// A capture syncs under a *personal scope*: the owner's own user id sits where a
// group id normally would, so `mutate(kind, ownerId, …)` queues it in a
// per-user order and the server authorises it by ownership. Everything else —
// offline-first, replayed-on-top, force-kill-safe — is the same queue the group
// mutations use.

/**
 * This device's SMS drafts for one account, open ones only, newest first.
 *
 * They never sync (`lib/smsLocalDrafts.ts` says why), so they come from the
 * device store rather than the mirror — loaded once, then kept current by the
 * store's own subscription.
 */
export function useLocalSmsDrafts(ownerId: string): readonly CaptureRow[] {
  useEffect(() => {
    if (ownerId) void smsDrafts.ensureLoaded(ownerId).catch(() => {});
  }, [ownerId]);
  return useSyncExternalStore(smsDrafts.subscribe, () => smsDrafts.openDrafts(ownerId));
}

/**
 * The inbox: this person's open, unassigned captures, newest first — and this
 * device's SMS drafts beside them, marked `local`. Every capture action below
 * answers a local draft locally, so a screen treats the merged list as one.
 */
export function useCaptures(): LocalRead<CaptureRow[]> {
  const { session } = useAuth();
  const ownerId = session?.user?.id ?? '';
  const { mirror, queue } = useSync();
  const local = useLocalSmsDrafts(ownerId);
  const captures = useMemo(
    () =>
      ownerId
        ? mergeCaptureLists(
            openCaptures(
              materialiseCaptures(mirror, queue, { ownerId }),
            ) as unknown as CaptureRow[],
            local,
          )
        : [],
    [mirror, queue, ownerId, local],
  );
  return useLocalRead(captures, true);
}

export interface CaptureInput {
  captureId?: string;
  description: string;
  category?: string | null;
  expenseDate: string;
  currency: string;
  amount: bigint;
  notes?: string | null;
  photoPath?: string | null;
  rawText?: string | null;
  parsed?: Record<string, unknown> | null;
  /** 'cash' | 'credit' | 'debit' | 'forex' — how it was paid. Null until chosen. */
  paymentMethod?: string | null;
  /** Intended destination group; null means decide later. */
  targetGroupId?: string | null;
  /** Denormalised custom-tag display (extends TDR §8); null for a built-in. */
  categoryMeta?: CategoryMeta | null;
  /** Where the spend happened (A43); null unless the owner opted in. */
  location?: ExpenseLocation | null;
}

/**
 * bigint → decimal string at the queue boundary, like `serialiseExpense`.
 *
 * Exported for the automatic SMS reader (`lib/smsAutoReadRun.ts`), which writes
 * captures from a background worker where there is no React tree to hang
 * `useCreateCapture` off. It builds the same payload through this one function
 * rather than a second copy of the field list, so a capture written by the
 * hourly pass and one written by a person are the same row by construction.
 */
export function serialiseCapture(input: CaptureInput, captureId: string): Record<string, unknown> {
  return {
    captureId,
    description: input.description.trim(),
    category: input.category ?? null,
    expenseDate: input.expenseDate,
    currency: input.currency,
    amount: input.amount.toString(),
    notes: input.notes ?? null,
    photoPath: input.photoPath ?? null,
    rawText: input.rawText ?? null,
    parsed: input.parsed ?? null,
    paymentMethod: input.paymentMethod ?? null,
    targetGroupId: input.targetGroupId ?? null,
    categoryMeta: input.categoryMeta ?? null,
    location: input.location ?? null,
  };
}

// Every capture write goes through `lib/smsDraftRouting`: an SMS-derived draft
// stays on this device and is answered there; everything else is queued. The
// rule is kept on the one path every screen writes through, so no caller can
// forget it (`lib/smsLocalDrafts.ts` says why).

export function useCreateCapture() {
  const { mutate } = useSync();
  const { session } = useAuth();
  return useMutation({
    mutationFn: async (input: CaptureInput): Promise<string | null> => {
      const ownerId = session?.user?.id;
      if (!ownerId) throw new Error('Sign in to capture an expense');
      const captureId = input.captureId ?? randomUUID();
      const where = await routeCaptureCreate(
        { ownerId, drafts: smsDrafts, mutate },
        serialiseCapture(input, captureId),
      );
      // Null: an SMS draft this device already has, or already answered.
      // Nothing was written, so a caller counting what landed skips it.
      return where === 'duplicate' ? null : captureId;
    },
  });
}

export function useUpdateCapture() {
  const { mutate } = useSync();
  const { session } = useAuth();
  return useMutation({
    mutationFn: async (input: CaptureInput & { captureId: string }) => {
      const ownerId = session?.user?.id;
      if (!ownerId) throw new Error('Sign in first');
      await routeCaptureUpdate(
        { ownerId, drafts: smsDrafts, mutate },
        input.captureId,
        serialiseCapture(input, input.captureId),
      );
      return input.captureId;
    },
  });
}

export function useDeleteCapture() {
  const { mutate } = useSync();
  const { session } = useAuth();
  return useMutation({
    mutationFn: async (captureId: string) => {
      const ownerId = session?.user?.id;
      if (!ownerId) throw new Error('Sign in first');
      await routeCaptureDelete({ ownerId, drafts: smsDrafts, mutate }, captureId);
      return captureId;
    },
  });
}

/**
 * Close a capture once it has become a real expense. The expense is an ordinary
 * `expense.create` on the group's scope (the add-expense flow already made it);
 * this only marks the capture assigned, which removes it from the inbox. A
 * local SMS draft is held off Review instead, and removed once its expense is
 * confirmed (`lib/smsDraftUpkeep.ts`).
 */
export function useAssignCapture() {
  const { mutate } = useSync();
  const { session } = useAuth();
  return useMutation({
    mutationFn: async (input: { captureId: string; groupId: string; expenseId: string }) => {
      const ownerId = session?.user?.id;
      if (!ownerId) throw new Error('Sign in first');
      await routeCaptureAssign({ ownerId, drafts: smsDrafts, mutate }, input);
      return input.captureId;
    },
  });
}

// ─────────────────────────────── the custom expense-tag catalog (§8) ──

/** A mirror row (snake_case) as the app-facing camelCase catalog row. */
function tagRowFrom(row: MirrorCategoryTag): CategoryTagRow {
  return {
    id: row.id,
    builtinId: row.builtin_id ?? null,
    label: row.label ?? null,
    icon: row.icon ?? null,
    tint: row.tint ?? null,
    axis: row.axis === 'income' ? 'income' : 'expense',
    packId: row.pack_id ?? null,
    sortOrder: Number(row.sort_order ?? 0),
    hidden: row.hidden === true,
  };
}

/** The person's raw catalog rows — custom tags plus their built-in overrides.
 *  Feed to `buildCatalog` (with `t.categories` for the built-in labels) to get
 *  the ordered list the pickers and the manager render. */
export function useCategoryTags(): LocalRead<CategoryTagRow[]> {
  const { session } = useAuth();
  const ownerId = session?.user?.id ?? '';
  const { mirror, queue } = useSync();
  const rows = useMemo(
    () =>
      ownerId
        ? materialiseCategoryTags(mirror, queue, { ownerId }).map(tagRowFrom)
        : ([] as CategoryTagRow[]),
    [mirror, queue, ownerId],
  );
  return useLocalRead(rows);
}

/**
 * The effective catalog for rendering: built-ins merged with the person's
 * overrides and custom tags, ordered. `labelForBuiltin` supplies the translated
 * built-in labels (pass `(id) => t.categories[id]`). Returns `visible` (hidden
 * dropped, for pickers) and `all` (for the manager).
 */
export function useCategoryCatalog(labelForBuiltin: (id: string) => string): {
  visible: readonly CatalogEntry[];
  all: readonly CatalogEntry[];
  loading: boolean;
} {
  const tags = useCategoryTags();
  const rows = tags.data;
  const loading = tags.isLoading;
  return useMemo(() => {
    const { visible, all } = buildCatalog(rows ?? [], (id) => labelForBuiltin(id));
    return { visible, all, loading };
  }, [rows, labelForBuiltin, loading]);
}

export interface TagUpsertInput {
  /** Omit to create a new custom tag; pass to edit an existing row (or a
   *  built-in's override row). */
  tagId?: string;
  /** Set for a built-in override (its id, e.g. 'food'); omit for a custom tag. */
  builtinId?: string | null;
  label?: string | null;
  icon?: string | null;
  tint?: string | null;
  /** Omit on create to append after everything; required when reordering. */
  sortOrder?: number;
  hidden?: boolean;
}

/**
 * Create or edit a catalog row — one upsert covers a new custom tag, an edit,
 * and a built-in the person hides or reorders (which lazily gets an override
 * row). Scoped to the owner's catalog, so it rides the personal queue.
 */
export function useUpsertTag() {
  const { mutate, mirror, queue } = useSync();
  const { session } = useAuth();
  return useMutation({
    mutationFn: async (input: TagUpsertInput) => {
      const ownerId = session?.user?.id;
      if (!ownerId) throw new Error('Sign in first');
      const tagId = input.tagId ?? randomUUID();
      const rows = materialiseCategoryTags(mirror, queue, { ownerId }).map(tagRowFrom);
      const payload = {
        tagId,
        builtinId: input.builtinId ?? null,
        label: input.label ?? null,
        icon: input.icon ?? null,
        tint: input.tint ?? null,
        sortOrder: input.sortOrder ?? nextSortOrder(rows),
        hidden: input.hidden ?? false,
      };
      const kind = input.tagId ? MutationKind.TagUpdate : MutationKind.TagCreate;
      await mutate(kind, categoryTagsScope(ownerId), payload);
      return tagId;
    },
  });
}

/** Soft-delete a custom tag. Past expenses keep their denormalised snapshot. */
export function useDeleteTag() {
  const { mutate } = useSync();
  const { session } = useAuth();
  return useMutation({
    mutationFn: async (tagId: string) => {
      const ownerId = session?.user?.id;
      if (!ownerId) throw new Error('Sign in first');
      await mutate(MutationKind.TagDelete, categoryTagsScope(ownerId), { tagId });
      return tagId;
    },
  });
}

type GhostInput =
  | string
  | {
      name: string;
      email?: string | null;
      phone?: string | null;
      memberId?: string;
      /** On Waves: the server adds the account rather than a placeholder. */
      profileId?: string | null;
    };

type SyncMutate = ReturnType<typeof useSync>['mutate'];

/**
 * Queue "add this person to a group" through the offline queue, so it works
 * without signal. A bare local number ("9535621101") is read in the member's
 * own region before it is queued; with no region and no country code this
 * throws PHONE_NEEDS_COUNTRY_CODE, which the screen turns into a friendly ask.
 * The id is chosen here so expenses queued behind this member can name them.
 */
export async function queueAddGhost(
  mutate: SyncMutate,
  groupId: string,
  input: GhostInput,
  accountCountry?: string | null,
): Promise<string> {
  const person = typeof input === 'string' ? { name: input } : input;
  const phone = 'phone' in person ? normaliseContactPhone(person.phone, accountCountry) : null;
  const memberId = (typeof input === 'string' ? undefined : input.memberId) ?? randomUUID();
  await mutate(MutationKind.MemberAddGhost, groupId, {
    memberId,
    name: person.name,
    email: 'email' in person ? (person.email ?? null) : null,
    phone,
    ...('profileId' in person && person.profileId ? { profileId: person.profileId } : {}),
  });
  return memberId;
}

export function useAddGhostMember(groupId: string) {
  const { mutate } = useSync();
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: GhostInput) => queueAddGhost(mutate, groupId, input, profile?.country_code),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.groupInvites(groupId) }),
  });
}

export function memberLookup(members: MemberRow[] | undefined): Map<MemberId, MemberRow> {
  return new Map((members ?? []).map((member) => [member.id, member]));
}

/** Full version history for one expense — the audit trail from ADR-004. */
export function useExpenseVersions(expenseId: string) {
  return useQuery({
    queryKey: ['expense', expenseId, 'versions'],
    queryFn: () => fetchExpenseVersions(expenseId),
    // Version history is the audit source of truth. A 30s cached first version
    // hid edits when returning from the edit form on mobile.
    staleTime: 0,
    refetchOnMount: 'always',
    // A demo expense has no server history, and its id is not a UUID.
    enabled: Boolean(expenseId) && !isDemoId(expenseId),
  });
}

export function useUpdateGroup(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: (patch: Parameters<typeof updateGroup>[1]) =>
      mutate(MutationKind.GroupUpdate, groupId, patch as Record<string, unknown>),
  });
}

/**
 * `updateMember`, `setMemberRole`, `leaveGroup` and `deleteGroup` all call a
 * direct RPC rather than `mutate()` — the one choke point `touchesDemo` (and
 * `@/sync/provider`'s `mutate`) already guards, documented over `mutate`
 * itself. These four are the only writes that go around it, so each one
 * guards itself the same way: a demo group id never reaches the network,
 * and the person sees the demo sheet instead of a request that would 404.
 */
function rejectDemoWrite<T>(): Promise<T> {
  requestDemoGate();
  return Promise.reject(new DemoWriteBlockedError());
}

export function useUpdateMember(groupId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      memberId,
      patch,
    }: {
      memberId: string;
      patch: Parameters<typeof updateMember>[1];
    }) => (isDemoGroupId(groupId) ? rejectDemoWrite<void>() : updateMember(memberId, patch)),
    onSuccess: () => invalidateGroup(queryClient, groupId),
  });
}

/** Promote a member to admin, or demote back. Guards live in the RPC. */
export function useSetMemberRole(groupId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ memberId, role }: { memberId: string; role: 'admin' | 'manager' | 'member' }) =>
      isDemoGroupId(groupId) ? rejectDemoWrite<void>() : setMemberRole(memberId, role),
    onSuccess: () => invalidateGroup(queryClient, groupId),
  });
}

/**
 * Admin removes a member. Unlike leaving, the group stays on this device, so
 * there is nothing to forget: flush and refetch to pick up the member's
 * `left_at`, and the ledger recomputes with them shown as having left.
 */
export function useRemoveMember(groupId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (memberId: string) =>
      isDemoGroupId(groupId) ? rejectDemoWrite<void>() : removeMember(memberId),
    onSuccess: () => invalidateGroup(queryClient, groupId),
  });
}

/** Leaving was held back: this phone still has changes for the group that the server has not taken. */
export class LeaveUnsentError extends Error {
  readonly code = 'LEAVE_UNSENT';
  constructor() {
    super('LEAVE_UNSENT: this group has unsent changes');
    this.name = 'LeaveUnsentError';
  }
}

export function useLeaveGroup(groupId: string, onLeft?: () => void) {
  const queryClient = useQueryClient();
  const { forgetGroup, flushGroup, queue } = useSync();
  return useMutation({
    mutationFn: async (memberId: string) => {
      if (isDemoGroupId(groupId)) return rejectDemoWrite<void>();
      const pending = queue.some((item) => item.groupId === groupId);
      if (pending) {
        // A flush can resolve while offline, while retry backoff is pending, or
        // after a permanent refusal. Never commit the leave while work remains.
        if (!(await flushGroup(groupId))) throw new LeaveUnsentError();
      }
      return leaveGroup(memberId);
    },
    // Leaving hides the group server-side (RLS), so it can never be pulled again
    // to signal its removal — the client must forget it locally, or it lingers
    // on the dashboard forever. Purge the mirror first, then refresh what is left.
    onSuccess: () => {
      // Leave the group screens before the mirror update makes them render as missing.
      onLeft?.();
      // Not awaited: forgetting waits out any sync already on the wire, which
      // held the Leave button spinning for seconds after the server said yes.
      void forgetGroup(groupId).then(() => invalidateGroup(queryClient, groupId));
    },
  });
}

/**
 * Delete a group for everyone (A49). Unlike leave and archive — plain column
 * writes — this goes through `waves_delete_group`, which enforces admin-only
 * server-side (and nothing else: an unsettled group deletes too). The tombstone
 * syncs to every member and the mirror
 * filters hide it; on this device we forget it at once (like leave) so it drops
 * from the list before the pull round-trips, then flush to fetch the tombstone.
 *
 * A group whose create never reached the server (still queued, retrying or
 * refused) has nothing there to delete: the server would answer "no such
 * group". Deleting it means dropping the queued create and the group's rows on
 * this phone, which is what the person asked for.
 */
export function useDeleteGroup(groupId: string, onDeleted?: () => void) {
  const queryClient = useQueryClient();
  const { forgetGroup } = useSync();
  return useMutation({
    mutationFn: async (): Promise<'local' | 'server'> => {
      if (isDemoGroupId(groupId)) return rejectDemoWrite<'local'>();
      if (await syncEngine.isGroupUnsynced(groupId)) return 'local';
      await deleteGroup(groupId);
      return 'server';
    },
    onSuccess: (where) => {
      // Hook callbacks run before mutate-level onSuccess, which is too late for navigation.
      // Leave first: forgetting the group makes these screens render it as missing.
      onDeleted?.();
      if (where === 'local') {
        void syncEngine
          .forgetUnsyncedGroup(groupId)
          .then(async (forgot) => {
            // The create landed between the check and now: the group is on the server, so delete it there.
            if (!forgot) {
              await deleteGroup(groupId);
              await forgetGroup(groupId);
            }
          })
          .catch((error: unknown) => reportHandled(error, 'deleteGroup.unsynced'))
          .then(() => invalidateGroup(queryClient, groupId));
        return;
      }
      void forgetGroup(groupId).then(() => invalidateGroup(queryClient, groupId));
    },
  });
}

/** The trip's plan, read from the mirror so it opens with no connection (A23). */
export function usePlanItems(groupId: string): LocalRead<PlanItemRow[]> {
  const { mirror, queue } = useSync();
  const items = useMemo(
    () =>
      openPlanItems(materialisePlanItems(mirror, queue, { groupId })) as unknown as PlanItemRow[],
    [mirror, queue, groupId],
  );
  return useLocalRead(items);
}

/**
 * Personal trip budgets for the group, from the mirror. RLS already decided
 * what the pull returned — the caller's own always, plus anybody who shared
 * theirs — so a private budget belonging to somebody else was never mirrored
 * and cannot leak. The caller's own pending set/clear is overlaid by member id.
 */
export function useMemberBudgets(groupId: string): LocalRead<MemberBudgetRow[]> {
  const { mirror, queue } = useSync();
  const { profile } = useAuth();
  const budgets = useMemo(() => {
    const myMemberId =
      (materialiseMembers(mirror, queue, { groupId }) as unknown as MemberRow[]).find(
        (member) => isViewer(member, profile?.id) && member.left_at === null,
      )?.id ?? null;
    return materialiseMemberBudgets(mirror, queue, {
      groupId,
      myMemberId,
    }) as unknown as MemberBudgetRow[];
  }, [mirror, queue, groupId, profile?.id]);
  return useLocalRead(budgets);
}

/** The overall trip budget, read off the mirrored group row (ADR-005). */
export function useGroupBudget(groupId: string): LocalRead<GroupBudget> {
  const { mirror, queue } = useSync();
  const budget = useMemo(() => {
    // materialiseGroup (not materialiseGroups) so an archived trip still shows
    // its budget, and a queued group_budget.set on it is not filtered away.
    const group = materialiseGroup(mirror, queue, groupId) as unknown as GroupRow | undefined;
    const minor = group?.budget_minor;
    return {
      amountMinor: minor === null || minor === undefined ? null : safeBig(minor),
      currency: group?.budget_currency ?? null,
    } as GroupBudget;
  }, [mirror, queue, groupId]);
  return useLocalRead(budget);
}

/** Add a plan item, queued (A23). The client chooses the id so the overlay and
 *  the RPC's replay guard both key on it. */
export function useAddPlanItem(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: (input: {
      day: string;
      title: string;
      startsAt?: string | null;
      note?: string | null;
      category?: string | null;
      plannedMinor?: bigint | null;
      currency?: string | null;
    }) =>
      mutate(MutationKind.PlanItemCreate, groupId, {
        itemId: randomUUID(),
        day: input.day,
        title: input.title,
        startsAt: input.startsAt ?? null,
        note: input.note ?? null,
        category: input.category ?? null,
        plannedMinor:
          input.plannedMinor === null || input.plannedMinor === undefined
            ? null
            : input.plannedMinor.toString(),
        currency: input.currency ?? null,
      }),
  });
}

/** Tick a plan item done or undone, queued. */
export function useSetPlanItemDone(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: (input: { itemId: string; done: boolean }) =>
      mutate(MutationKind.PlanItemUpdate, groupId, { itemId: input.itemId, done: input.done }),
  });
}

/** Remove a plan item, queued (a soft delete server-side so it propagates). */
export function useRemovePlanItem(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: (itemId: string) => mutate(MutationKind.PlanItemDelete, groupId, { itemId }),
  });
}

/** Set the caller's own trip budget, queued. */
export function useSetMyTripBudget(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: (input: {
      amountMinor: bigint;
      currency?: string | null;
      visibility: 'private' | 'group';
    }) =>
      mutate(MutationKind.MemberBudgetSet, groupId, {
        amountMinor: input.amountMinor.toString(),
        currency: input.currency ?? null,
        visibility: input.visibility,
      }),
  });
}

/** Clear the caller's own trip budget, queued (soft delete server-side). */
export function useClearMyTripBudget(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: () => mutate(MutationKind.MemberBudgetClear, groupId, {}),
  });
}

/** Set (or clear, with a null amount) the overall trip budget, queued. Admin-only,
 *  enforced by the RPC the edge dispatches to. */
export function useSetGroupBudget(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: async (input: { amountMinor: bigint | null; currency?: string | null }) => {
      const result = await mutate(MutationKind.GroupBudgetSet, groupId, {
        amountMinor: input.amountMinor === null ? null : input.amountMinor.toString(),
        currency: input.currency ?? null,
      });
      trackFeature('budget_set');
      return result;
    },
  });
}

export interface CategoryBudgetRow {
  category: string;
  amountMinor: bigint;
  currency: string;
}

/** The trip's per-category caps, read off the mirrored group row (ADR-005). */
export function useCategoryBudgets(groupId: string): LocalRead<CategoryBudgetRow[]> {
  const { mirror, queue } = useSync();
  const rows = useMemo(() => {
    const group = materialiseGroup(mirror, queue, groupId);
    const map = group?.category_budgets ?? null;
    if (!map) return [];
    return Object.entries(map)
      .map(([category, value]) => ({
        category,
        amountMinor: BigInt(value.amountMinor),
        currency: value.currency,
      }))
      .sort((a, b) => (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));
  }, [mirror, queue, groupId]);
  return useLocalRead(rows);
}

/** Set (or clear, with a null amount) one category's cap, queued. Admin-only,
 *  enforced by the RPC. */
export function useSetCategoryBudget(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: (input: {
      category: string;
      amountMinor: bigint | null;
      currency?: string | null;
    }) =>
      mutate(MutationKind.CategoryBudgetSet, groupId, {
        category: input.category,
        amountMinor: input.amountMinor === null ? null : input.amountMinor.toString(),
        currency: input.currency ?? null,
      }),
  });
}

/** One currency's pinned trip rate, read off the mirrored group row. `num`/`den`
 *  are the exact rational; `from` is the currency paid in, converting to the
 *  group's own default currency. */
export interface GroupFxRateRow {
  from: string;
  num: bigint;
  den: bigint;
  /** When the rate was captured — carried through so a bill written at the
   *  trip's rate stores when that rate was taken, not when the bill was. */
  ts: string;
  source: string;
}

/** The trip's pinned rates, read off the mirrored group row (ADR-005). Keyed by
 *  the currency paid in. */
export function useGroupFxRates(groupId: string): LocalRead<GroupFxRateRow[]> {
  const { mirror, queue } = useSync();
  const rows = useMemo(() => {
    const group = materialiseGroup(mirror, queue, groupId);
    const map = group?.fx_rates ?? null;
    if (!map) return [];
    return Object.entries(map)
      .map(([from, value]) => ({
        from,
        num: BigInt(value.num),
        den: BigInt(value.den),
        ts: value.ts,
        source: value.source,
      }))
      .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  }, [mirror, queue, groupId]);
  return useLocalRead(rows);
}

/**
 * What stands between this group and settling in its own currency (ADR-003
 * amendment): per foreign currency, bills still without a rate and settlements
 * recorded in it. Empty means ready. A network read, only asked for while the
 * settings switch is on screen and off.
 */
export function useGroupCurrencyReadiness(groupId: string, enabled: boolean) {
  return useQuery({
    queryKey: keys.currencyReadiness(groupId),
    queryFn: () => fetchGroupCurrencyReadiness(groupId),
    enabled: enabled && Boolean(groupId) && !isDemoGroupId(groupId),
  });
}

/**
 * Turn settling in the group currency on (or off). Online only: the server is
 * the one that knows whether every foreign bill has a rate, and it re-derives
 * the group's balances as it flips the switch. The pull afterwards brings the
 * group row (and its new flag) into the mirror.
 */
export function useSetGroupConvert(groupId: string) {
  const { flush } = useSync();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) => setGroupConvert(groupId, on),
    onSuccess: async () => {
      await flush();
      await queryClient.invalidateQueries({ queryKey: keys.balances(groupId) });
      await queryClient.invalidateQueries({ queryKey: keys.currencyReadiness(groupId) });
    },
  });
}

/** Set (or clear, with a null ratio) one currency's trip rate, queued. Admin-only,
 *  enforced by the RPC. */
export function useSetGroupFxRate(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: (input: {
      from: string;
      num: bigint | null;
      den: bigint | null;
      source?: string;
      /** Pin only if absent (an automatic pin); the server never overwrites. */
      ifAbsent?: boolean;
    }) =>
      mutate(MutationKind.GroupFxRateSet, groupId, {
        from: input.from,
        num: input.num === null ? null : input.num.toString(),
        den: input.den === null ? null : input.den.toString(),
        source: input.source ?? 'manual',
        ...(input.ifAbsent ? { ifAbsent: true } : {}),
      }),
  });
}

// ──────────────────────────── private / party-only attachments (§3) ──
//
// Reads ride the mirror (the pull is party-filtered by RLS, so a non-party never
// receives these rows). Writes are a direct SECURITY DEFINER RPC — the bytes need
// an online upload anyway — followed by a flush to pull the new row back. The
// image is picked through `pickAlbumPhoto`, which strips EXIF and has no
// un-stripped fallback.

export interface ExpenseAttachmentRow {
  id: string;
  expenseId: string;
  groupId: string;
  storagePath: string;
  visibility: 'group' | 'parties';
  uploaderMemberId: string;
  /** Parsed pen/text markup over the image, or null when unmarked. */
  annotations: Annotations | null;
  /**
   * A tiny `data:` URI of the image, stored on the row so this device can draw
   * something the instant the row is read — before the signed URL exists, let
   * alone the bytes. Null for anything kept before the column existed.
   */
  preview: string | null;
  createdAt: string | null;
}

/** The attachments visible to the caller for one expense. RLS already decided
 *  what the pull returned — a `parties` row a non-party cannot see never reached
 *  the mirror, so nothing here can leak. */
export function useExpenseAttachments(expenseId: string): LocalRead<ExpenseAttachmentRow[]> {
  const { mirror } = useSync();
  const rows = useMemo(
    () =>
      materialiseExpenseAttachments(mirror, { expenseId }).map((row): ExpenseAttachmentRow => ({
        id: row.id,
        expenseId: row.expense_id,
        groupId: row.group_id,
        storagePath: row.storage_path,
        visibility: row.visibility === 'parties' ? 'parties' : 'group',
        uploaderMemberId: row.uploader_member_id,
        annotations: row.annotations == null ? null : parseAnnotations(row.annotations),
        preview: row.preview ?? null,
        createdAt: row.created_at,
      })),
    [mirror, expenseId],
  );
  return useLocalRead(rows);
}

/**
 * Set or clear the pen/text markup on an attachment (a party only, server-
 * enforced). `null` clears it. Direct RPC → flush, the same shape as the other
 * attachment writes; the overlay is data on the row, the bytes are untouched.
 */
export function useAnnotateExpenseAttachment() {
  const { flush } = useSync();
  return useMutation({
    mutationFn: async (input: { attachmentId: string; annotations: Annotations | null }) => {
      const { error } = await backend.rpc('waves_annotate_expense_attachment', {
        p_attachment_id: input.attachmentId,
        p_annotations: input.annotations,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => void flush(),
  });
}

/*
 * There is deliberately no "attach this image now" mutation here.
 *
 * There was one — upload → RPC → flush, driven straight from the gallery — and
 * it is gone because a mutation is the wrong shape for this particular job. It
 * lived and died with the screen that started it, so walking away mid-upload
 * dropped its result on the floor, and it held the only copy of the photograph
 * in memory, so an app killed mid-upload lost a bill somebody had already
 * thrown away. Adding a receipt now always goes through `lib/receiptQueue`,
 * which writes the bytes down first and sends them from outside React.
 */

/**
 * Replace an attachment's image with an adjusted (rotated/cropped) one: upload
 * the new bytes to a fresh key, repoint the row (which also clears any markup,
 * since the pixels moved), then free the old object best-effort. A party only,
 * server-enforced.
 */
export function useReplaceExpenseAttachmentImage(groupId: string, expenseId: string) {
  const { flush } = useSync();
  return useMutation({
    mutationFn: async (input: {
      attachmentId: string;
      oldStoragePath: string;
      picked: PickedImage;
    }) => {
      const ext = input.picked.mimeType === 'image/webp' ? 'webp' : 'jpg';
      const path = `${expenseId}/${randomUUID()}.${ext}`;
      let committed: string | null = null;
      try {
        await putImage({
          bucket: 'expense-attachments',
          path,
          base64: input.picked.base64,
          contentType: input.picked.mimeType,
          groupId,
          subjectId: expenseId,
        });
        committed = path;
        const { error } = await backend.rpc('waves_replace_expense_attachment_image', {
          p_attachment_id: input.attachmentId,
          p_new_path: path,
          // New pixels, so a new stand-in: keeping the old one would flash the
          // previous framing every time this image loaded cold.
          p_preview: input.picked.preview ?? null,
        });
        if (error) throw new Error(error.message);
        committed = null;
        // The row now points at the new key; free the old bytes best-effort.
        await removeRestrictedImage('expense-attachments', expenseId, input.oldStoragePath).catch(
          () => {},
        );
      } catch (caught) {
        if (committed)
          await removeRestrictedImage('expense-attachments', expenseId, committed).catch(() => {});
        throw caught;
      }
    },
    onSuccess: () => void flush(),
  });
}

/** Remove an expense attachment: soft-delete via RPC, then free the R2 bytes. */
export function useRemoveExpenseAttachment(expenseId: string) {
  const { flush } = useSync();
  return useMutation({
    mutationFn: async (input: { attachmentId: string; storagePath: string }) => {
      const { error } = await backend.rpc('waves_remove_expense_attachment', {
        p_attachment_id: input.attachmentId,
      });
      if (error) throw new Error(error.message);
      await removeRestrictedImage('expense-attachments', expenseId, input.storagePath).catch(
        () => {},
      );
    },
    onSuccess: () => void flush(),
  });
}

// ─────────────────────────────────────────────── expense comments (thread) ──
// A group-visible thread on one expense. The reads ride the mirror (is_group_member
// RLS decides what the pull returned); the writes are direct SECURITY DEFINER RPCs
// that enforce the role matrix server-side, each followed by a flush to pull the
// change back. Text only — no bytes, no R2.

export interface ExpenseCommentRow {
  id: string;
  expenseId: string;
  groupId: string;
  authorMemberId: string | null;
  body: string;
  editedAt: string | null;
  flaggedAt: string | null;
  flaggedBy: string | null;
  createdAt: string | null;
}

/** The comments on one expense, oldest first. */
export function useExpenseComments(expenseId: string): LocalRead<ExpenseCommentRow[]> {
  const { mirror } = useSync();
  const rows = useMemo(
    () =>
      materialiseExpenseComments(mirror, { expenseId }).map((row): ExpenseCommentRow => ({
        id: row.id,
        expenseId: row.expense_id,
        groupId: row.group_id,
        authorMemberId: row.author_member_id,
        body: row.body,
        editedAt: row.edited_at,
        flaggedAt: row.flagged_at,
        flaggedBy: row.flagged_by,
        createdAt: row.created_at,
      })),
    [mirror, expenseId],
  );
  return useLocalRead(rows);
}

// ────────────────────────────────────────────── expense image audit (A46) ──
// An append-only trail of who added/removed a receipt or attachment on one
// expense. Reads ride the mirror (the pull's RLS decides whether a `parties`
// line reached this device at all); the writes are the receipt log RPC and the
// attachment RPCs, which stamp the actor server-side.

export interface ExpenseImageEventRow {
  id: string;
  expenseId: string;
  groupId: string;
  actorMemberId: string | null;
  kind: 'receipt' | 'attachment';
  action: 'added' | 'removed';
  visibility: 'group' | 'parties';
  createdAt: string | null;
}

/** The image audit for one expense, oldest first. */
export function useExpenseImageEvents(expenseId: string): LocalRead<ExpenseImageEventRow[]> {
  const { mirror } = useSync();
  const rows = useMemo(
    () =>
      materialiseExpenseImageEvents(mirror, { expenseId }).map((row): ExpenseImageEventRow => ({
        id: row.id,
        expenseId: row.expense_id,
        groupId: row.group_id,
        actorMemberId: row.actor_member_id,
        kind: row.kind === 'attachment' ? 'attachment' : 'receipt',
        action: row.action === 'removed' ? 'removed' : 'added',
        visibility: row.visibility === 'parties' ? 'parties' : 'group',
        createdAt: row.created_at,
      })),
    [mirror, expenseId],
  );
  return useLocalRead(rows);
}

/** Remove the kept bill (E2) and record the removal in the image audit, then
 *  flush so the new line pulls back. */
export function useRemoveExpenseReceipt(groupId: string, expenseId: string) {
  const { flush } = useSync();
  return useMutation({
    mutationFn: () => removeExpenseReceipt(groupId, expenseId),
    onSuccess: () => void flush(),
  });
}

/**
 * Add a comment (any member). Client-chosen id is the idempotency key, and it is
 * returned so the caller can echo the comment optimistically — a text comment
 * should feel instant, not wait on the pull that brings it back from the mirror.
 */
export function useAddExpenseComment(groupId: string, expenseId: string) {
  const { flush } = useSync();
  return useMutation({
    mutationFn: async (input: { body: string }): Promise<{ id: string; body: string } | null> => {
      // Sanitise before it leaves the device: the stored value is Markdown but
      // only ever the safe subset the renderer understands (no HTML, no images).
      const body = sanitizeCommentMarkdown(input.body);
      if (body === '') return null;
      const id = randomUUID();
      const { error } = await backend.rpc('waves_add_expense_comment', {
        p_group_id: groupId,
        p_expense_id: expenseId,
        p_comment_id: id,
        p_body: body,
      });
      if (error) throw new Error(error.message);
      return { id, body };
    },
    onSuccess: () => void flush(),
  });
}

/** Edit a comment — the server allows it only for the author. */
export function useEditExpenseComment() {
  const { flush } = useSync();
  return useMutation({
    mutationFn: async (input: { commentId: string; body: string }) => {
      const body = sanitizeCommentMarkdown(input.body);
      if (body === '') return;
      const { error } = await backend.rpc('waves_edit_expense_comment', {
        p_comment_id: input.commentId,
        p_body: body,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => void flush(),
  });
}

/** Delete a comment — the server allows the author, or an admin for anyone's. */
export function useDeleteExpenseComment() {
  const { flush } = useSync();
  return useMutation({
    mutationFn: async (input: { commentId: string }) => {
      const { error } = await backend.rpc('waves_delete_expense_comment', {
        p_comment_id: input.commentId,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => void flush(),
  });
}

/** Flag (any member reports) or unflag (admin resolves) a comment. */
export function useFlagExpenseComment() {
  const { flush } = useSync();
  return useMutation({
    mutationFn: async (input: { commentId: string; flag: boolean }) => {
      const { error } = await backend.rpc('waves_flag_expense_comment', {
        p_comment_id: input.commentId,
        p_flag: input.flag,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => void flush(),
  });
}

export interface SettlementProofRow {
  id: string;
  settlementId: string;
  groupId: string;
  storagePath: string;
  uploaderMemberId: string;
  createdAt: string | null;
}

function toProofRow(
  row: ReturnType<typeof materialiseSettlementProofs>[number],
): SettlementProofRow {
  return {
    id: row.id,
    settlementId: row.settlement_id,
    groupId: row.group_id,
    storagePath: row.storage_path,
    uploaderMemberId: row.uploader_member_id,
    createdAt: row.created_at,
  };
}

/** The payment proofs on a settlement (up to two), oldest first. Parties only. */
export function useSettlementProofs(settlementId: string): LocalRead<SettlementProofRow[]> {
  const { mirror } = useSync();
  const proofs = useMemo(
    () => materialiseSettlementProofs(mirror, { settlementId }).map(toProofRow),
    [mirror, settlementId],
  );
  return useLocalRead(proofs);
}

/** The first payment proof on a settlement, visible to its two parties only, or null. */
export function useSettlementProof(settlementId: string): LocalRead<SettlementProofRow | null> {
  const { mirror } = useSync();
  const proof = useMemo(() => {
    const row = materialiseSettlementProof(mirror, { settlementId });
    return row ? toProofRow(row) : null;
  }, [mirror, settlementId]);
  return useLocalRead(proof);
}

/** Attach a payment proof to a settlement (party-only). Upload → RPC → flush. */
export function useAttachSettlementProof(groupId: string, settlementId: string) {
  const { flush } = useSync();
  return useMutation({
    mutationFn: async (): Promise<boolean> => {
      const picked = await pickAlbumPhoto();
      if (!picked) return false;
      const ext = picked.mimeType === 'image/webp' ? 'webp' : 'jpg';
      const path = `${settlementId}/${randomUUID()}.${ext}`;
      let committed: string | null = null;
      try {
        await putImage({
          bucket: 'settlement-proofs',
          path,
          base64: picked.base64,
          contentType: picked.mimeType,
          groupId,
          subjectId: settlementId,
        });
        committed = path;
        const { error } = await backend.rpc('waves_attach_settlement_proof', {
          p_settlement_id: settlementId,
          p_storage_path: path,
          p_proof_id: randomUUID(),
        });
        if (error) throw new Error(error.message);
        committed = null;
      } catch (caught) {
        if (committed)
          await removeRestrictedImage('settlement-proofs', settlementId, committed).catch(() => {});
        throw caught;
      }
      // Said so the caller can tell a replaced proof from a cancelled picker.
      return true;
    },
    onSuccess: () => void flush(),
  });
}

/** Remove a settlement proof: soft-delete via RPC, then free the R2 bytes. */
export function useRemoveSettlementProof(settlementId: string) {
  const { flush } = useSync();
  return useMutation({
    mutationFn: async (input: { proofId: string; storagePath: string }) => {
      const { error } = await backend.rpc('waves_remove_settlement_proof', {
        p_proof_id: input.proofId,
      });
      if (error) throw new Error(error.message);
      await removeRestrictedImage('settlement-proofs', settlementId, input.storagePath).catch(
        () => {},
      );
    },
    onSuccess: () => void flush(),
  });
}

/**
 * Ask the payee to confirm a payment still waiting on them. The server pushes a
 * payee on Waves and enforces one reminder per payment per day; for a payee who
 * is not on Waves it only stamps the cooldown and answers `external`, and the
 * caller sends the message itself (WhatsApp / share sheet).
 */
export function useRemindSettlement(settlementId: string) {
  const { flush } = useSync();
  return useMutation({
    mutationFn: async (): Promise<'notified' | 'external'> => {
      const { data, error } = await backend.rpc('waves_remind_settlement_confirm', {
        p_settlement_id: settlementId,
      });
      if (error) throw new Error(error.message);
      return data === 'external' ? 'external' : 'notified';
    },
    // The stamp comes back on the next pull; "Reminded just now" needs it.
    onSuccess: () => void flush(),
  });
}

/** Correct the day a payment was made (payer only, while it is still open). */
export function useSetSettlementPaidAt(settlementId: string) {
  const { flush } = useSync();
  return useMutation({
    mutationFn: async (paidAt: string) => {
      const { error } = await backend.rpc('waves_set_settlement_paid_at', {
        p_settlement_id: settlementId,
        p_paid_at: paidAt,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => void flush(),
  });
}

// ────────────────────────── somebody asking to be somebody (ADR-006) ──

/**
 * Claims waiting on this group's admins.
 *
 * Every member asks and only admins get an answer — the function returns
 * nothing to anybody else — which is cheaper than teaching the screen who is
 * an admin, and cannot disagree with the database about it.
 */
export function useMemberClaims(groupId: string) {
  return useQuery({
    queryKey: keys.memberClaims(groupId),
    queryFn: () => fetchMemberClaims(groupId),
    enabled: groupId !== '' && !isDemoGroupId(groupId),
  });
}

/**
 * Answering one.
 *
 * Members are invalidated alongside the claims because approving *is* the
 * claim: a ghost in the list has just become a person, and a screen still
 * showing "not joined yet" next to their name is showing something that
 * stopped being true in the same call.
 */
export function useDecideMemberClaim(groupId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ claimId, approve }: { claimId: string; approve: boolean }) =>
      isDemoGroupId(groupId)
        ? rejectDemoWrite<{ ok: boolean; reason?: string; status?: string }>()
        : decideMemberClaim(claimId, approve),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.memberClaims(groupId) });
      invalidateGroup(queryClient, groupId);
    },
  });
}

/**
 * Saying "this is me" about a placeholder in a group you are already in.
 * Members are invalidated for the same reason as a decision: when an admin
 * asks, it is approved in the same call.
 */
export function useClaimMemberAsMe(groupId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (memberId: string) =>
      isDemoGroupId(groupId)
        ? rejectDemoWrite<{ ok: boolean; reason?: string; status?: string }>()
        : claimMemberAsMe(memberId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.memberClaims(groupId) });
      invalidateGroup(queryClient, groupId);
    },
  });
}

// ──────────── an admin saying who a placeholder is (link_placeholder_member) ──

/** The asks this group's admins are waiting on. Empty for everybody else. */
export function useGroupMemberLinks(groupId: string) {
  return useQuery({
    queryKey: keys.memberLinks(groupId),
    queryFn: () => fetchGroupMemberLinks(groupId),
    enabled: groupId !== '' && !isDemoGroupId(groupId),
  });
}

/** The asks addressed to me, for the card on Home. */
export function useMyMemberLinks(enabled = true) {
  const viewerId = useViewerId();
  return useQuery({
    queryKey: keys.myMemberLinks,
    queryFn: fetchMyMemberLinks,
    enabled: enabled && viewerId !== null,
  });
}

/** Who in a group is Invited · waiting or declined — fetched, never mirrored. */
export function useGroupInvites(groupId: string) {
  return useQuery({
    queryKey: keys.groupInvites(groupId),
    queryFn: () => fetchGroupInvites(groupId),
    enabled: groupId !== '' && !isDemoGroupId(groupId),
    retry: false,
  });
}

// ─────────────── family and couple members, invited by a verified number ──

/** Numbers this family group has invited and is waiting on. Fetched, never mirrored. */
export function useGroupFamilyInvites(groupId: string, enabled = true) {
  return useQuery({
    queryKey: keys.familyInvites(groupId),
    queryFn: () => fetchGroupFamilyInvites(groupId),
    enabled: enabled && groupId !== '' && !isDemoGroupId(groupId),
    retry: false,
  });
}

/** Invite a number (E.164) into a family or couple group. Online only. */
export function useInviteFamilyByPhone(groupId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (phone: string) =>
      isDemoGroupId(groupId)
        ? rejectDemoWrite<Awaited<ReturnType<typeof inviteFamilyByPhone>>>()
        : inviteFamilyByPhone(groupId, phone),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.familyInvites(groupId) }),
  });
}

export function useCancelFamilyInvite(groupId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (inviteId: string) => cancelFamilyInvite(inviteId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.familyInvites(groupId) }),
  });
}

/** Family invites addressed to my verified number, for the card on Home. */
export function useMyFamilyInvites(enabled = true) {
  const viewerId = useViewerId();
  return useQuery({
    queryKey: keys.myFamilyInvites,
    queryFn: fetchMyFamilyInvites,
    enabled: enabled && viewerId !== null,
  });
}

/** Join or decline a family invite. Joining brings the group into my list. */
export function useAnswerFamilyInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ inviteId, accept }: { inviteId: string; accept: boolean }) =>
      answerFamilyInvite(inviteId, accept),
    onSuccess: async (verdict, { accept }) => {
      await queryClient.invalidateQueries({ queryKey: keys.myFamilyInvites });
      if (accept && verdict.ok) await queryClient.invalidateQueries({ queryKey: keys.groups });
    },
  });
}

/** Who a placeholder could be; fetched only while the sheet is open. */
export function useMemberLinkCandidates(groupId: string, enabled: boolean) {
  return useQuery({
    queryKey: keys.linkCandidates(groupId),
    queryFn: () => fetchMemberLinkCandidates(groupId),
    enabled: enabled && groupId !== '' && !isDemoGroupId(groupId),
  });
}

/** Previous-company people to offer in a company group (online only). */
export function useCompanyPastPeople(groupId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['group', groupId, 'company-past-people'] as const,
    queryFn: () => fetchCompanyPastPeople(groupId),
    enabled: enabled && groupId !== '' && !isDemoGroupId(groupId),
  });
}

export function useAddCompanyPastPeople(groupId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sourceMemberIds: readonly string[]) =>
      addCompanyPastPeople(groupId, sourceMemberIds),
    onSuccess: () => invalidateGroup(queryClient, groupId),
  });
}

/**
 * Folding a placeholder into a member who is already here. Everything about
 * the group changes at once — members, bills, balances — so the whole group
 * is invalidated, not one list.
 */
export function useMergeMemberInto(groupId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ memberId, intoMemberId }: { memberId: string; intoMemberId: string }) =>
      isDemoGroupId(groupId)
        ? rejectDemoWrite<LinkVerdict>()
        : mergeMemberInto(memberId, intoMemberId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.memberLinks(groupId) });
      invalidateGroup(queryClient, groupId);
    },
  });
}

/** Asking somebody outside the group whether they are the placeholder. */
export function useRequestMemberLink(groupId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ memberId, targetProfileId }: { memberId: string; targetProfileId: string }) =>
      isDemoGroupId(groupId)
        ? rejectDemoWrite<LinkVerdict>()
        : requestMemberLink(memberId, targetProfileId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.memberLinks(groupId) });
    },
  });
}

/** Taking an ask back. */
export function useCancelMemberLink(groupId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (requestId: string) =>
      isDemoGroupId(groupId) ? rejectDemoWrite<LinkVerdict>() : cancelMemberLink(requestId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.memberLinks(groupId) });
      await queryClient.invalidateQueries({ queryKey: keys.groupInvites(groupId) });
    },
  });
}

/**
 * Answering an ask addressed to me. Accepting puts me in a group I may not
 * have had before, so the group list is refreshed along with the asks.
 */
export function useDecideMemberLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, accept }: { requestId: string; accept: boolean }) =>
      decideMemberLink(requestId, accept),
    onSuccess: async (_verdict, { accept }) => {
      await queryClient.invalidateQueries({ queryKey: keys.myMemberLinks });
      if (accept) await queryClient.invalidateQueries({ queryKey: keys.groups });
    },
  });
}

/** Join or decline an invite to a group. Joining brings the group into my list. */
export function useAnswerGroupInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, accept }: { requestId: string; accept: boolean }) =>
      answerGroupInvite(requestId, accept),
    onSuccess: async (_verdict, { accept }) => {
      await queryClient.invalidateQueries({ queryKey: keys.myMemberLinks });
      if (accept) await queryClient.invalidateQueries({ queryKey: keys.groups });
    },
  });
}

// ──────────────────────────────── splitting one bill from several phones ──

/**
 * Who has claimed which line, kept live.
 *
 * Realtime rather than polling, because the whole point is four people round a
 * table watching each other's taps appear. `receipt_item_claims` has no
 * `group_id` to filter on, so the filter is the receipt — which is narrower
 * anyway: nobody needs to hear about a bill they are not looking at.
 */
export function useItemClaims(receiptId: string | null) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!receiptId) return;
    const channel = backend
      .channel(`receipt:${receiptId}:${++realtimeChannelSeq}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'receipt_item_claims',
          filter: `receipt_id=eq.${receiptId}`,
        },
        () => void queryClient.invalidateQueries({ queryKey: ['claims', receiptId] }),
      )
      .subscribe();

    return () => {
      void backend.removeChannel(channel);
    };
  }, [receiptId, queryClient]);

  return useQuery({
    queryKey: ['claims', receiptId],
    queryFn: () => fetchItemClaims(receiptId!),
    enabled: Boolean(receiptId),
  });
}

/** One scanned bill, for whoever did not scan it. */
export function useReceipt(receiptId: string | null) {
  return useQuery({
    queryKey: ['receipt', receiptId],
    queryFn: () => fetchReceipt(receiptId!),
    enabled: Boolean(receiptId),
  });
}

/** The bills in this group that are scanned but not yet split. */
export function useOpenReceipts(groupId: string) {
  return useQuery({
    queryKey: ['open-receipts', groupId],
    queryFn: () => fetchOpenReceipts(groupId),
    enabled: groupId !== '' && !isDemoGroupId(groupId),
  });
}

/**
 * The reader's cloud-STT entitlement (A48): paid → unlimited, free → a monthly
 * allowance, resolved per person by `waves_my_voice_access`. The UI uses it to
 * show remaining free talk-time and to pick the cloud vs on-device tier
 * (`pickVoiceMode`). A minute of staleness is harmless — the server re-meters on
 * every real STT call.
 */
/**
 * Is advanced voice on for this person? The server answers
 * (`waves_voice_agent_enabled`): never a guest; an allowlisted profile is on
 * (testers stay on while the plain flag is off); otherwise the `voice_agent`
 * flag must be on AND the person must hold a Pro subscription (active or grace,
 * unexpired) AND be inside the flag's rollout. Unknown or failed reads as off —
 * the basic voice path. Cached ten minutes; the root layout and the paywall
 * invalidate `['voiceAgentEnabled']` when the plan changes.
 */
export function useVoiceAgentEnabled(): boolean {
  return useVoiceAgentStatus().enabled;
}

/**
 * `enabled` plus whether the answer is known yet (a pending read is not "off"),
 * and `lastKnown`: the answer this phone last saw, remembered across launches,
 * so the mic can open at once on a cold start instead of waiting for the server
 * (null when it has never seen one).
 *
 * Mounted from the tab bar as well as the voice screen, so the read is already
 * in flight — usually done — by the time the mic is tapped.
 */
export function useVoiceAgentStatus(): {
  enabled: boolean;
  ready: boolean;
  lastKnown: boolean | null;
} {
  const { profile } = useAuth();
  const profileId = profile?.id ?? null;
  const query = useQuery({
    queryKey: ['voiceAgentEnabled', profileId],
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await backend.rpc('waves_my_voice_agent_enabled');
      if (error) throw new Error(error.message);
      return data === true;
    },
    enabled: !!profileId,
    staleTime: 10 * 60_000,
  });
  const lastKnown = useVoiceAgentLastKnown(profileId);
  // Only a real answer is remembered; a failed read (shown as "off") is not.
  const answer = query.isSuccess ? query.data === true : null;
  useEffect(() => {
    if (profileId && answer !== null) rememberVoiceAgentStatus(profileId, answer);
  }, [profileId, answer]);
  return { enabled: query.data === true, ready: !profileId || !query.isPending, lastKnown };
}

export function useVoiceAccess() {
  // Key on the signed-in profile: waves_my_voice_access resolves the caller from
  // the JWT, and the QueryClient is persisted across sign-outs, so a bare
  // ['voiceAccess'] key would let a second person on the same device read the
  // first person's cached entitlement for up to staleTime.
  const { profile } = useAuth();
  return useQuery({
    queryKey: ['voiceAccess', profile?.id ?? null],
    queryFn: async (): Promise<VoiceAccess> => {
      const { data, error } = await backend.rpc('waves_my_voice_access');
      if (error) throw new Error(error.message);
      return data as VoiceAccess;
    },
    enabled: !!profile?.id,
    staleTime: 60_000,
  });
}

function invalidateResplit(queryClient: QueryClient, groupId: string): void {
  invalidateGroup(queryClient, groupId);
  for (const queryKey of [
    keys.expenses(groupId),
    keys.balances(groupId),
    keys.activity(groupId),
    ['notifications'],
  ]) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

export function useResplitDeparted(groupId: string) {
  const queryClient = useQueryClient();
  // Keep the id on the input across React Query retries of the same mutation.
  const ids = useRef(new WeakMap<object, string>());
  return useMutation({
    mutationFn: (input: { memberId: string; items: import('./api').ResplitItem[] }) => {
      if (isDemoGroupId(groupId)) return rejectDemoWrite<import('./api').ResplitResult>();
      let id = ids.current.get(input);
      if (!id) {
        id = randomUUID();
        ids.current.set(input, id);
      }
      return resplitDeparted(groupId, input.memberId, input.items, id);
    },
    onSuccess: () => invalidateResplit(queryClient, groupId),
  });
}

export function useUndoResplit(groupId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ batchId }: { batchId: string }) =>
      isDemoGroupId(groupId)
        ? rejectDemoWrite<import('./api').UndoResplitResult>()
        : undoResplit(batchId),
    onSuccess: () => invalidateResplit(queryClient, groupId),
  });
}

/** Owner, or the employee's manager: set (null clears) one employee's employment type. */
export function useSetEmploymentType(groupId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Parameters<typeof setCompanyEmploymentType>[1]) =>
      isDemoGroupId(groupId) ? rejectDemoWrite<void>() : setCompanyEmploymentType(groupId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['company-people', groupId] });
      invalidateGroup(queryClient, groupId);
    },
  });
}

export function useSetCompanyEmployment(groupId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Parameters<typeof setCompanyEmployment>[1]) =>
      isDemoGroupId(groupId) ? rejectDemoWrite<void>() : setCompanyEmployment(groupId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['company-people', groupId] });
      invalidateGroup(queryClient, groupId);
    },
  });
}
