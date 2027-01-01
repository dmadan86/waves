import type { Goal, IncomeStream } from '../../../../../packages/core/src/forecast/types';
import { Serial } from '@/sync/serial';

export interface ForecastState {
  readonly streams: readonly IncomeStream[];
  readonly goals: readonly Goal[];
  readonly cash: bigint | null;
  readonly cashAsOf: string | null;
}

export interface ForecastBackend {
  load(ownerId: string): Promise<ForecastState | null>;
  save(ownerId: string, state: ForecastState): Promise<void>;
  forgetOwner(ownerId: string): Promise<void>;
  forgetEverything(): Promise<void>;
}

export const EMPTY_FORECAST_STATE: ForecastState = Object.freeze({
  streams: Object.freeze([]),
  goals: Object.freeze([]),
  cash: null,
  cashAsOf: null,
});

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const bigintPattern = /^-?\d+$/;
const cadences = new Set(['weekly', 'semimonthly', 'monthly', 'yearly']);
const shapes = new Set(['fixed', 'periodic', 'rental', 'daily', 'irregular']);

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validDate(value: unknown, nullable = false): boolean {
  return (nullable && value === null) || (typeof value === 'string' && datePattern.test(value));
}

function parseMoney(value: unknown, nullable = false): bigint | null | undefined {
  if (nullable && value === null) return null;
  if (typeof value !== 'string' || !bigintPattern.test(value)) return undefined;
  try {
    return BigInt(value);
  } catch {
    return undefined;
  }
}

function parseStream(value: unknown): IncomeStream | null {
  if (!record(value)) return null;
  const amount = parseMoney(value.amount, true);
  const low = parseMoney(value.low, true);
  const expected = parseMoney(value.expected, true);
  if (
    amount === undefined ||
    low === undefined ||
    expected === undefined ||
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.shape !== 'string' ||
    !shapes.has(value.shape) ||
    typeof value.currency !== 'string' ||
    typeof value.cadence !== 'string' ||
    !cadences.has(value.cadence) ||
    !Number.isInteger(value.interval) ||
    !(value.secondDay === null || Number.isInteger(value.secondDay)) ||
    !validDate(value.anchorDate, true) ||
    !validDate(value.endDate, true) ||
    !Array.isArray(value.workDays) ||
    !value.workDays.every((day) => Number.isInteger(day) && day >= 0 && day <= 6) ||
    !['declared', 'detected', 'rule'].includes(String(value.source))
  )
    return null;
  return { ...value, amount, low, expected } as IncomeStream;
}

export function parseGoal(value: unknown): Goal | null {
  if (!record(value)) return null;
  const target = parseMoney(value.target);
  const saved = parseMoney(value.saved);
  if (
    target === undefined ||
    target === null ||
    saved === undefined ||
    saved === null ||
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.currency !== 'string' ||
    !validDate(value.dueDate) ||
    !validDate(value.startFrom, true) ||
    !(
      value.priority === null ||
      (typeof value.priority === 'number' && Number.isFinite(value.priority))
    )
  )
    return null;
  return { ...value, target, saved } as Goal;
}

export function serializeState(state: ForecastState): string {
  return JSON.stringify(state, (_key, value: unknown) =>
    typeof value === 'bigint' ? value.toString() : value,
  );
}

export function parseState(serialized: string): ForecastState {
  try {
    const value: unknown = JSON.parse(serialized);
    if (!record(value)) return EMPTY_FORECAST_STATE;
    const streams = Array.isArray(value.streams)
      ? value.streams
          .map(parseStream)
          .filter((item): item is IncomeStream => item !== null)
          .slice(0, 20)
      : [];
    const goals = Array.isArray(value.goals)
      ? value.goals
          .map(parseGoal)
          .filter((item): item is Goal => item !== null)
          .slice(0, 100)
      : [];
    const cash = parseMoney(value.cash, true);
    return {
      streams,
      goals,
      cash: cash === undefined ? null : cash,
      cashAsOf: validDate(value.cashAsOf, true) ? (value.cashAsOf as string | null) : null,
    };
  } catch {
    return EMPTY_FORECAST_STATE;
  }
}

export function createForecastStore(backend: ForecastBackend) {
  const serial = new Serial();
  const states = new Map<string, ForecastState>();
  const loading = new Map<string, Promise<void>>();
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of listeners) listener();
  };

  const ensureLoaded = async (ownerId: string): Promise<void> => {
    if (!ownerId || states.has(ownerId)) return;
    let pending = loading.get(ownerId);
    if (!pending) {
      pending = serial.run(async () => {
        if (states.has(ownerId)) return;
        states.set(ownerId, (await backend.load(ownerId)) ?? EMPTY_FORECAST_STATE);
        notify();
      });
      loading.set(ownerId, pending);
    }
    try {
      await pending;
    } finally {
      loading.delete(ownerId);
    }
  };

  const update = (
    ownerId: string,
    change: (current: ForecastState) => ForecastState,
  ): Promise<void> => {
    if (!ownerId) return Promise.resolve();
    return (async () => {
      await ensureLoaded(ownerId);
      await serial.run(async () => {
        const next = change(states.get(ownerId) ?? EMPTY_FORECAST_STATE);
        await backend.save(ownerId, next);
        states.set(ownerId, next);
        notify();
      });
    })();
  };

  return {
    ensureLoaded,
    get(ownerId: string): ForecastState {
      return states.get(ownerId) ?? EMPTY_FORECAST_STATE;
    },
    loaded(ownerId: string): boolean {
      return states.has(ownerId);
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    putStream(ownerId: string, stream: IncomeStream): Promise<void> {
      return update(ownerId, (current) => {
        if (
          !current.streams.some((item) => item.id === stream.id) &&
          current.streams.length >= 20
        ) {
          throw new Error('limit');
        }
        return {
          ...current,
          streams: [...current.streams.filter((item) => item.id !== stream.id), stream],
        };
      });
    },
    removeStream(ownerId: string, id: string): Promise<void> {
      return update(ownerId, (current) => ({
        ...current,
        streams: current.streams.filter((item) => item.id !== id),
      }));
    },
    putGoal(ownerId: string, goal: Goal): Promise<void> {
      return update(ownerId, (current) => {
        if (!current.goals.some((item) => item.id === goal.id) && current.goals.length >= 100) {
          throw new Error('limit');
        }
        return {
          ...current,
          goals: [...current.goals.filter((item) => item.id !== goal.id), goal],
        };
      });
    },
    removeGoal(ownerId: string, id: string): Promise<void> {
      return update(ownerId, (current) => ({
        ...current,
        goals: current.goals.filter((item) => item.id !== id),
      }));
    },
    setCash(ownerId: string, cash: bigint | null, cashAsOf: string | null): Promise<void> {
      return update(ownerId, (current) => ({ ...current, cash, cashAsOf }));
    },
    forgetOwner(ownerId: string): Promise<void> {
      return serial.run(async () => {
        await backend.forgetOwner(ownerId);
        states.set(ownerId, EMPTY_FORECAST_STATE);
        notify();
      });
    },
  };
}
