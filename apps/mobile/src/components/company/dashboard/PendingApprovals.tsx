/**
 * Claims and advances waiting for review: an owner sees all, a manager their team's (never their own).
 * Swipe a row right to approve, left to reject (with a reason); "Approve all shown" clears the rest.
 * Nothing is sent for 5 seconds, so Undo on the toast just brings the rows back. There is no
 * server-side way to reverse a review, so the wait is the Undo: leaving the screen sends what is
 * waiting (and drops the Undo), and anything still waiting when the app is killed is kept on the
 * phone and sent on the next start.
 */

import { useEffect, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { View } from 'react-native';
import { LayoutAnimationConfig } from 'react-native-reanimated';

import { billDue, flagsForEntry, type CompanyEntry } from '@waves/core';
import { Button, hapticLight, IconButton, iconSize, useTheme } from '@waves/ui';

import { EditTextSheet } from '@/components/EditTextSheet';
import { SwipeRow } from '@/components/SwipeRow';
import { kindLabel } from '@/components/company/CompanyStatementView';
import { TitleRow, useMoney } from '@/components/company/dashboard/parts';
import { ListPresence, ListRow, StandardCard, ValueTick } from '@/components/standard';
import { useCompanySpend } from '@/data/companyCapital';
import { useReviewCompanyEntry } from '@/data/companyEntries';
import { useCompanyTags } from '@/data/companyTags';
import type { CompanyView } from '@/data/companyEntries';
import { displayName } from '@/data/types';
import { fill, useStrings } from '@/i18n';
import { awaitingApprovals } from '@/lib/companyPending';
import { useDialog } from '@/lib/dialog';
import { useViewerId } from '@/lib/auth';
import { friendlyError } from '@/lib/errors';
import { router } from '@/lib/navigation';
import {
  createReviewQueue,
  legacyReviewStoreKey,
  parseWaiting,
  reviewStoreKey,
  type ReviewQueue,
} from '@/lib/reviewQueue';
import { useToast } from '@/lib/toast';

/** How long Undo stays on the toast before the change is sent. */
const UNDO_MS = 5000;

function useDeferredReview(groupId: string) {
  const { t } = useStrings();
  const toast = useToast();
  const review = useReviewCompanyEntry(groupId);
  const viewerId = useViewerId();
  const viewerRef = useRef(viewerId);
  useEffect(() => {
    viewerRef.current = viewerId;
  });
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const unhide = (ids: readonly string[]) =>
    setHidden((prev) => new Set([...prev].filter((id) => !ids.includes(id))));

  // The queue only reads viewerRef later, from a timer or callback, never while rendering.
  // eslint-disable-next-line react-hooks/refs
  const [queue] = useState<ReviewQueue>(() =>
    createReviewQueue({
      delayMs: UNDO_MS,
      send: (item) =>
        review.mutateAsync({
          entryId: item.entryId,
          to: item.to,
          expectedVersion: item.version,
          ...(item.note ? { note: item.note } : {}),
        }),
      // Queued for sync: the entry leaves the list on its own now. A failed send brings its row back.
      onSettled: (id, error) => {
        unhide([id]);
        if (error)
          toast.show(friendlyError(error, t.company.couldNotSave, 'company.approve'), 'negative');
      },
      persist: (waiting) => {
        const viewer = viewerRef.current;
        if (!viewer) return;
        const key = reviewStoreKey(viewer, groupId);
        void (
          waiting.length > 0
            ? AsyncStorage.setItem(key, JSON.stringify(waiting))
            : AsyncStorage.removeItem(key)
        ).catch(() => undefined);
      },
    }),
  );

  useEffect(() => {
    // Decisions the app was killed on, for this signed-in person only: send them now.
    // The old un-scoped key may belong to someone else, so it is cleared and never sent.
    void AsyncStorage.removeItem(legacyReviewStoreKey(groupId)).catch(() => undefined);
    if (!viewerId) return;
    const key = reviewStoreKey(viewerId, groupId);
    void AsyncStorage.getItem(key)
      .then((raw) => {
        if (!raw) return;
        void AsyncStorage.removeItem(key).catch(() => undefined);
        queue.recover(parseWaiting(raw));
      })
      .catch(() => undefined);
  }, [viewerId, groupId, queue]);

  useEffect(
    () => () => {
      // Leaving: send what is waiting, and replace the toast so its Undo is not left lying.
      if (queue.waiting().length > 0) toast.show(t.company.sentToReview);
      queue.flush();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per mount
    [],
  );

  const add = (
    entries: readonly CompanyEntry[],
    to: 'approved' | 'rejected',
    message: string,
    note?: string,
  ) => {
    if (entries.length === 0) return;
    setHidden((prev) => new Set([...prev, ...entries.map((e) => e.id)]));
    queue.add(
      entries.map((e) => ({ entryId: e.id, to, version: e.version, ...(note ? { note } : {}) })),
    );
    const n = queue.waiting().length;
    // Undo cancels everything still waiting, so the toast says how much that is.
    toast.show(
      n === entries.length ? message : fill(t.company.reviewedMany, { n: String(n) }),
      'positive',
      { label: t.common.undo, onPress: () => unhide(queue.undoAll()) },
      UNDO_MS,
    );
  };
  return { hidden, add };
}

export function PendingApprovals({
  groupId,
  view,
  teaser = false,
}: {
  groupId: string;
  view: CompanyView;
  /** On Overview: the first few, with "View all" opening the Pending tab. */
  teaser?: boolean;
}) {
  const { t } = useStrings();
  const theme = useTheme();
  const { confirm } = useDialog();
  const { hidden, add } = useDeferredReview(groupId);
  const [rejecting, setRejecting] = useState<CompanyEntry | null>(null);
  const fmt = useMoney(view.currency);
  const tagLabel = useCompanyTags(groupId, view).label;
  const spend = useCompanySpend(groupId);
  const all = awaitingApprovals(view).filter((e) => !hidden.has(e.id));
  const awaiting = teaser ? all.slice(0, 3) : all;
  const nameOf = (e: CompanyEntry) => {
    const who = view.members.find((m) => m.id === e.memberId);
    return who ? displayName(who, null, null, t.misc.someone) : t.misc.someone;
  };
  const flagsOf = (e: CompanyEntry) =>
    flagsForEntry(e, view.entries, view.policies, view.receiptEntryIds, spend);
  // Bulk: synced and nothing over policy (a missing receipt alone is not). A blocked claim is never in it.
  const bulk = teaser
    ? []
    : all.filter((e) => !e.pending && flagsOf(e).every((f) => f.code === 'RECEIPT'));
  const approveAll = async () => {
    const total = bulk.reduce((sum, e) => sum + e.amount, 0n);
    const skipped = all.length - bulk.length;
    const ok = await confirm({
      title: fill(t.company.approveAllTitle, { n: String(bulk.length), amount: fmt(total) }),
      body: skipped > 0 ? fill(t.company.approveAllSkipped, { n: String(skipped) }) : undefined,
      confirmLabel: t.company.approve,
    });
    if (!ok) return;
    hapticLight();
    add(bulk, 'approved', fill(t.company.approvedMany, { n: String(bulk.length) }));
  };
  const rejectSheet = (
    <EditTextSheet
      visible={rejecting !== null}
      title={t.company.rejectTitle}
      hint={rejecting ? fill(t.company.rejectHint, { name: nameOf(rejecting) }) : undefined}
      value=""
      multiline
      onClose={() => setRejecting(null)}
      onSave={(text) => {
        const note = text.trim();
        if (!rejecting || !note) return;
        const entry = rejecting;
        setRejecting(null);
        add([entry], 'rejected', fill(t.company.rejectedOne, { name: nameOf(entry) }), note);
      }}
    />
  );
  if (awaiting.length === 0) return rejectSheet;
  return (
    <View style={{ gap: 8 }}>
      <ValueTick value={String(all.length)}>
        <TitleRow
          title={`${t.company.pendingApprovals} · ${all.length}`}
          onViewAll={
            teaser && all.length > awaiting.length
              ? () => router.push(`/group/${groupId}/company-pending`)
              : undefined
          }
        />
      </ValueTick>
      {bulk.length > 1 ? (
        <Button
          label={t.company.approveAllShown}
          size="sm"
          variant="secondary"
          onPress={() => void approveAll()}
        />
      ) : null}
      <LayoutAnimationConfig skipEntering>
        <StandardCard>
          {awaiting.map((e, i) => {
            const who = view.members.find((m) => m.id === e.memberId);
            const name = nameOf(e);
            const flags = flagsOf(e);
            // One-tap approve from the list; a blocked or unsynced claim still opens the full view.
            const quick = !e.pending && !flags.some((f) => f.effect === 'block');
            const approve = () => add([e], 'approved', `${t.company.statusApproved} · ${name}`);
            return (
              <ListPresence key={e.id}>
                {/* The swipe gives its own haptic, so only the tap on the button adds one. */}
                <SwipeRow
                  leading={
                    quick
                      ? {
                          label: t.company.swipeApprove,
                          icon: 'checkmark-circle',
                          tone: 'brand',
                          onAction: approve,
                        }
                      : null
                  }
                  trailing={
                    !e.pending
                      ? {
                          label: t.company.swipeReject,
                          icon: 'close-circle',
                          tone: 'muted',
                          onAction: () => setRejecting(e),
                        }
                      : null
                  }
                >
                  <ListRow
                    title={`${name} · ${kindLabel(t, e, tagLabel)}`}
                    subtitle={[
                      who?.employee_id,
                      billDue(e, view.entries, view.policies, view.receiptEntryIds)
                        ? t.company.noBillYet
                        : null,
                      flags.some((f) => f.code !== 'RECEIPT' && f.code !== 'COMPANY_CAP')
                        ? `! ${t.company.policyFlagged}`
                        : null,
                      flags.some((f) => f.code === 'COMPANY_CAP') ? `! ${t.company.capOver}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    amount={fmt(e.amount)}
                    onPress={() =>
                      router.push(`/group/${groupId}/company-entry-view?entry=${e.id}`)
                    }
                    trailing={
                      quick ? (
                        <IconButton
                          label={`${t.company.approve}: ${name}, ${fmt(e.amount)}`}
                          onPress={() => {
                            hapticLight();
                            approve();
                          }}
                        >
                          <Ionicons
                            name="checkmark-circle"
                            size={iconSize.xl}
                            color={theme.color.brand}
                          />
                        </IconButton>
                      ) : undefined
                    }
                    divider={i < awaiting.length - 1}
                  />
                </SwipeRow>
              </ListPresence>
            );
          })}
        </StandardCard>
      </LayoutAnimationConfig>
      {rejectSheet}
    </View>
  );
}
