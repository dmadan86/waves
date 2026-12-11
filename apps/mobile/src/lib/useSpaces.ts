import { useCallback, useEffect, useRef, useState } from 'react';
import { useGlobalSearchParams, useSegments } from 'expo-router';

import { useViewerId } from '@/lib/auth';
import { trackFeature } from '@/lib/events';
import { holdLaunch } from '@/lib/launchReady';
import { useViewerCompanyIds } from '@/lib/useCompanyTab';
import { router } from '@/lib/navigation';
import {
  coldStartPlan,
  coldStartSettled,
  followSpace,
  isHomeTab,
  readLastSpace,
  rememberSpace,
  settleColdStart,
  spaceForRoute,
  takeColdStart,
  type Space,
} from '@/lib/spaces';

/** Remembers the viewer's explicit space switch. */
export function useRememberSpace(): (space: Space, isCompany?: boolean) => void {
  const viewerId = useViewerId();
  return useCallback(
    (space, isCompany) => {
      trackFeature('space_switched');
      void rememberSpace(viewerId, space, isCompany);
    },
    [viewerId],
  );
}

/**
 * Cold start: the first Home mount opens the remembered company. Returns true while that is
 * undecided, so Home paints nothing (no Personal flash) until it stays or redirects. Deep links
 * never mount Home first, so they are left alone. `ready` waits for the local mirror.
 */
export function useColdStartSpace(
  ready: boolean,
  companyIds: readonly string[],
  /** Also keeps the splash up (e.g. Home's mirror is still hydrating), so the first frame is final. */
  alsoHold = false,
): boolean {
  const viewerId = useViewerId();
  // Both are tagged with the account they belong to, so an account change can't reuse them.
  const [read, setRead] = useState<{ id: string; value: string | null } | null>(null);
  const [doneFor, setDoneFor] = useState<string | null>(null);
  const redirecting = useRef(false);
  const holding =
    viewerId !== null &&
    doneFor !== viewerId &&
    // eslint-disable-next-line react-hooks/refs -- synchronous flag; state would repaint Personal first
    (redirecting.current || !coldStartSettled(viewerId));
  useEffect(() => {
    if (viewerId === null || coldStartSettled(viewerId)) return;
    let stale = false;
    void readLastSpace(viewerId).then((value) => !stale && setRead({ id: viewerId, value }));
    return () => {
      stale = true;
    };
  }, [viewerId]);
  useEffect(() => {
    if (viewerId === null || read?.id !== viewerId || doneFor === viewerId || redirecting.current)
      return;
    const plan = coldStartPlan(read.value, ready, companyIds);
    if (plan === 'wait') return;
    // A deep link that settled first wins: takeColdStart is then false and nothing redirects.
    const first = takeColdStart(viewerId);
    if (first && plan === 'money') {
      // Closed on the Personal money tab: switch to it under the splash. Home is its sibling
      // tab and stays mounted, so release the hold as usual instead of waiting for an unmount.
      router.navigate('/me');
    } else if (first && plan !== 'stay' && plan !== 'personal') {
      // Stay held: the redirect unmounts Home, and releasing now would repaint Personal.
      redirecting.current = true;
      // Under the splash, so no animation: the splash lifts straight onto the company.
      router.replace(`/group/${plan}?nav=launch`);
      requestAnimationFrame(() => holdLaunch(false));
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot release once the plan is known
    setDoneFor(viewerId);
  }, [viewerId, read, ready, companyIds, doneFor]);
  useEffect(() => {
    holdLaunch(holding || alsoHold);
    return () => holdLaunch(false);
  }, [holding, alsoHold]);
  return holding;
}

const ONBOARDING = new Set([
  'sign-in',
  'sign-up',
  'welcome',
  'verify-email',
  'phone',
  'language',
  'country',
]);

/**
 * The remembered space follows where the viewer actually is: inside a company -> that company,
 * on a Personal tab -> Personal. Neutral screens leave it alone, and a quick pass-through
 * (debounced) does not count. Mount once, in the root bar.
 */
export function useFollowSpace(): void {
  const viewerId = useViewerId();
  const segments = useSegments() as readonly string[];
  const params = useGlobalSearchParams<{ id?: string }>();
  const companyIds = useViewerCompanyIds();
  const groupId = segments[0] === 'group' && typeof params.id === 'string' ? params.id : null;
  const space = spaceForRoute(segments, groupId, companyIds);
  const home = isHomeTab(segments);
  useEffect(() => {
    if (viewerId === null) return;
    // Any real screen other than Home reached first means the link wins: no redirect later.
    if (!home && segments.length > 0 && !ONBOARDING.has(segments[0] ?? ''))
      settleColdStart(viewerId);
    if (space === null) return;
    // The first Home mount decides the cold-start redirect from what is stored; wait for it.
    if (home && !coldStartSettled(viewerId)) return;
    const timer = setTimeout(() => void followSpace(viewerId, space), 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- segments is read only for its root
  }, [viewerId, space, home]);
}
