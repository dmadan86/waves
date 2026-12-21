/**
 * Headless: when `shared_e2ee_money` is on, creates the Family expenses that recurring rules owe,
 * on app open and whenever the app comes back to the foreground. Idempotent by deterministic id.
 */

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { e2ee } from '@waves/core';

import { useMyMemberId } from '@/data/personalWealth';
import { clockId, e2eeSpace } from '@/e2ee/runtime';
import { useViewerId } from '@/lib/auth';
import { useSharedE2eeMoneyEnabled } from '@/lib/familyRecurring/enabled';

const today = (): string => e2ee.localDate(Date.now(), -new Date().getTimezoneOffset());

function GroupGenerator({ groupId }: { groupId: string }) {
  const memberId = useMyMemberId(groupId);
  const viewerId = useViewerId();
  useEffect(() => {
    if (!memberId || !viewerId) return;
    const run = (): void => {
      void clockId(viewerId)
        .then((id) => e2eeSpace.generateRecurring(groupId, { memberId, clockId: id }, today()))
        .catch(() => {
          // Offline or read-only: the next open tries again; ids make a retry harmless.
        });
    };
    run();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    return () => sub.remove();
  }, [groupId, memberId, viewerId]);
  return null;
}

export function FamilyRecurringGenerator() {
  const on = useSharedE2eeMoneyEnabled();
  const version = useSyncExternalStore(
    e2eeSpace.subscribe,
    () => e2eeSpace.version,
    () => 0,
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const groups = useMemo(() => e2eeSpace.liveGroupIds(), [version]);
  // Flag off: render nothing, so nothing runs.
  if (!on) return null;
  return (
    <>
      {groups.map((g) => (
        <GroupGenerator key={g} groupId={g} />
      ))}
    </>
  );
}
