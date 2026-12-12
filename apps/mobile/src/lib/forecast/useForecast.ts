/**
 * The one hook behind the Forecast screen and the Home card: the phone's ledger, kids and the
 * locally stored income and goals, run through the on-device engine. Derived on open, never stored.
 */

import { useMemo, useState } from 'react';

import {
  buildCashForecast,
  detectIncomeStreams,
  goalsFromChildren,
  resolveStreams,
  type CashForecast,
  type Goal,
  type IncomeStream,
} from '@waves/core';

import { todayIso, usePersonalLedger } from '@/data/personal';
import { useKids } from '@/data/kids';
import { useDefaultCurrency } from '@/lib/currency';
import { useEntitlement } from '@/lib/useEntitlement';

import { useForecastState } from './useForecastState';
import { buildForecastView, type ForecastView } from './viewModel';

export interface UseForecast {
  readonly loaded: boolean;
  readonly currency: string;
  readonly today: string;
  readonly isPro: boolean;
  readonly cash: bigint | null;
  readonly declaredStreams: readonly IncomeStream[];
  /** Found in the ledger and not yet confirmed. */
  readonly detectedStreams: readonly IncomeStream[];
  readonly declaredGoals: readonly Goal[];
  readonly allGoals: readonly Goal[];
  readonly forecast: CashForecast;
  readonly view: ForecastView;
}

export function useForecast(horizonDays?: number): UseForecast {
  const { state, loaded } = useForecastState();
  const { txns, recurrings, loans } = usePersonalLedger();
  const children = useKids();
  const currency = useDefaultCurrency();
  const { tier, isPro } = useEntitlement();
  const [today] = useState(() => todayIso());

  const declaredStreams = useMemo(
    () => state.streams.filter((s) => s.currency === currency),
    [state.streams, currency],
  );
  const declaredGoals = useMemo(
    () => state.goals.filter((g) => g.currency === currency),
    [state.goals, currency],
  );
  const detectedStreams = useMemo(
    () =>
      resolveStreams(
        declaredStreams,
        detectIncomeStreams(
          txns.filter((t) => t.currency === currency),
          recurrings.filter((r) => r.currency === currency),
          today,
          currency,
        ),
      ).filter((s) => s.source !== 'declared'),
    [declaredStreams, txns, recurrings, today, currency],
  );
  const forecast = useMemo(
    () =>
      buildCashForecast({
        today,
        currency,
        plan: tier,
        txns,
        recurrings,
        children,
        loans,
        declaredStreams,
        goals: declaredGoals,
        openingBalance: state.cash,
        horizonDays,
      }),
    [
      today,
      currency,
      tier,
      txns,
      recurrings,
      children,
      loans,
      declaredStreams,
      declaredGoals,
      state.cash,
      horizonDays,
    ],
  );
  const allGoals = useMemo(
    () => [...declaredGoals, ...goalsFromChildren(children, currency)],
    [declaredGoals, children, currency],
  );
  const view = useMemo(() => buildForecastView(forecast, allGoals), [forecast, allGoals]);
  return {
    loaded,
    currency,
    today,
    isPro,
    cash: state.cash,
    declaredStreams,
    detectedStreams,
    declaredGoals,
    allGoals,
    forecast,
    view,
  };
}
