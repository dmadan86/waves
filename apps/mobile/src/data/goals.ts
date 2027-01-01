/**
 * Savings goals. Personal's live in the phone's own encrypted forecast store, the same ones the
 * Forecast screen plans with; a Family or Couple space's are shared records, end to end encrypted
 * like its kids and rentals. One shape for both.
 */

import { useMemo } from 'react';

import type { Goal } from '@waves/core';

import { useRentalStore } from '@/data/personalWealth';
import { useE2eeReady } from '@/e2ee/runtime';
import { useViewerId } from '@/lib/auth';
import { decodeGoal, encodeGoal, goalsByDate, rebaseGoal } from '@/lib/goals';
import { forecastStore } from '@/lib/forecast/storeDb';
import { useForecastState } from '@/lib/forecast/useForecastState';

export interface Goals {
  /** False only while the goals are still being read from disk. */
  readonly loaded: boolean;
  /** Soonest first. */
  readonly goals: readonly Goal[];
  /** `opened` is the goal as the form first showed it; absent for a new one. */
  readonly put: (goal: Goal, opened?: Goal | null) => Promise<unknown>;
  readonly remove: (id: string) => Promise<unknown>;
}

export function useGoals(space?: string): Goals {
  const ownerId = useViewerId() ?? '';
  const personal = useForecastState();
  const store = useRentalStore(space);
  const sharedReady = useE2eeReady(ownerId);
  const goals = useMemo(
    () =>
      goalsByDate(
        space
          ? store.records
              .filter((r) => r.record_kind === 'goal')
              .flatMap((r) => decodeGoal(r.id, r.data) ?? [])
          : personal.state.goals,
      ),
    [space, store.records, personal.state.goals],
  );
  return {
    loaded: space ? sharedReady : personal.loaded,
    goals,
    put: (edited, opened) => {
      const latest = opened ? goals.find((g) => g.id === opened.id) : undefined;
      const goal = opened && latest ? rebaseGoal(opened, edited, latest) : edited;
      return space
        ? store.upsert(goal.id, 'goal', encodeGoal(goal))
        : forecastStore.putGoal(ownerId, goal);
    },
    remove: (id) => (space ? store.del(id) : forecastStore.removeGoal(ownerId, id)),
  };
}
