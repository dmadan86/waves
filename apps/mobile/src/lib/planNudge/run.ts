import { byCodeUnit } from '@waves/core';

import { localNotificationsAllowed } from '@/lib/push';

import { planNudges, type PlanItem, type PlanNudgeInput } from './plan';
import { cancelPlanNudges, pendingPlanIds, schedulePlanNudges } from './schedule';
import {
  loadForecastMissing,
  loadPlanHistory,
  loadPlanPrefs,
  recordPlanScheduled,
} from './settings';

export interface PlanRunInput extends Pick<
  PlanNudgeInput,
  'now' | 'txns' | 'recurrings' | 'budgets' | 'currency' | 'textKey'
> {
  readonly ownerId: string;
  readonly forecastOn: boolean;
  readonly text: (item: PlanItem) => { title: string; body: string };
}

async function run(input: PlanRunInput): Promise<PlanItem[]> {
  if (!input.ownerId) return [];
  const [prefs, permitted, pending, history, forecastMissingStored] = await Promise.all([
    loadPlanPrefs(input.ownerId),
    localNotificationsAllowed(),
    pendingPlanIds(),
    loadPlanHistory(input.ownerId),
    loadForecastMissing(input.ownerId),
  ]);
  // No permission, nothing scheduled. This never asks: the soft ask does that.
  const items = permitted
    ? planNudges({
        ...input,
        forecastMissing: input.forecastOn && forecastMissingStored,
        prefs,
        history,
      })
    : [];
  const want = items.map((i) => i.id).sort(byCodeUnit);
  if (want.join('\n') === [...pending].sort(byCodeUnit).join('\n')) return items;

  await cancelPlanNudges();
  const set = await schedulePlanNudges(
    items.map((i) => ({
      id: i.id,
      fireAt: i.fireAt,
      url: i.url,
      ownerId: input.ownerId,
      ...input.text(i),
    })),
  );
  await recordPlanScheduled(input.ownerId, set);
  return items;
}

let chain: Promise<unknown> = Promise.resolve();

/** Re-plan. Serialised, so a foreground and a ledger change never interleave cancel/schedule. */
export function syncPlanNudges(input: PlanRunInput): Promise<PlanItem[]> {
  const next = chain.then(() => run(input));
  chain = next.catch(() => {});
  return next;
}
