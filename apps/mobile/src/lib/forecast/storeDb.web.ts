import { createForecastStore, type ForecastBackend, type ForecastState } from './store';

const memory = new Map<string, ForecastState>();
const memoryBackend: ForecastBackend = {
  async load(ownerId) {
    return memory.get(ownerId) ?? null;
  },
  async save(ownerId, state) {
    memory.set(ownerId, state);
  },
  async forgetOwner(ownerId) {
    memory.delete(ownerId);
  },
  async forgetEverything() {
    memory.clear();
  },
};

export const forecastStore = createForecastStore(memoryBackend);
export function forgetForecastForOwner(ownerId: string): Promise<void> {
  return forecastStore.forgetOwner(ownerId);
}
