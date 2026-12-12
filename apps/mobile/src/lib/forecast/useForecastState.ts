import { useEffect, useSyncExternalStore } from 'react';
import { useViewerId } from '@/lib/auth';
import { forecastStore } from './storeDb';
import type { ForecastState } from './store';

export function useForecastState(): { state: ForecastState; loaded: boolean } {
  const ownerId = useViewerId() ?? '';
  const state = useSyncExternalStore(
    forecastStore.subscribe,
    () => forecastStore.get(ownerId),
    () => forecastStore.get(ownerId),
  );
  const loaded = useSyncExternalStore(
    forecastStore.subscribe,
    () => forecastStore.loaded(ownerId),
    () => forecastStore.loaded(ownerId),
  );
  useEffect(() => {
    if (ownerId) void forecastStore.ensureLoaded(ownerId);
  }, [ownerId]);
  return { state, loaded };
}
