import { beforeEach, describe, expect, it, vi } from 'vitest';

import { dismissedFor, dismissSubscription } from '../src/lib/subscriptionDismissed';

const store = vi.hoisted(() => new Map<string, string>());
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => store.get(k) ?? null,
    setItem: async (k: string, v: string) => void store.set(k, v),
  },
}));
vi.mock('react', () => ({ useSyncExternalStore: () => undefined }));


describe('dismissed subscriptions', () => {
  beforeEach(() => store.clear());
  it('is kept per account, in memory and in storage', () => {
    dismissSubscription('alice', 'netflix\u0000expense\u0000INR');
    expect(dismissedFor('alice').has('netflix\u0000expense\u0000INR')).toBe(true);
    expect(dismissedFor('bob').size).toBe(0);
    expect(dismissedFor(null).size).toBe(0);
    expect([...store.keys()]).toEqual(['waves.subscriptions.dismissed.alice']);
  });
});
