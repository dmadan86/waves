/**
 * Savings goals. Personal's live in the phone's own encrypted forecast store, the same ones the
 * Forecast screen plans with; a Family or Couple space's are shared records, end to end encrypted
 * like its kids and rentals. One shape for both.
 */

import { useMemo } from 'react';

import type { Goal } from '@waves/core';

import { useRentalStore } from '@/data/personalWealth';
import { useViewerId } from '@/lib/auth';
import { decodeGoal, encodeGoal, goalsByDate } from '@/lib/goals';
import { forecastStore } from '@/lib/forecast/storeDb';
import { useForecastState } from '@/lib/forecast/useForecastState';

export interface Goals {
  /** False only while Personal's store is still being read from disk. */
  readonly loaded: boolean;
  /** Soonest first. */
  readonly goals: readonly Goal[];
  readonly put: (goal: Goal) => Promise<unknown>;
  readonly remove: (id: string) => Promise<unknown>;
}

export function useGoals(space?: string): Goals {
  const ownerId = useViewerId() ?? '';
  const personal = useForecastState();
  const store = useRentalStore(space);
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
    loaded: space ? true : personal.loaded,
    goals,
    put: (goal) =>
      space
        ? store.upsert(goal.id, 'goal', encodeGoal(goal))
        : forecastStore.putGoal(ownerId, goal),
    remove: (id) => (space ? store.del(id) : forecastStore.removeGoal(ownerId, id)),
  };
}
