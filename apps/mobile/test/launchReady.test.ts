/**
 * The launch splash waits on this rather than a clock, so it must say "ready"
 * exactly once and tell a listener that arrived before or after.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flush, renderHook } from './support/fakeReact';

vi.mock('react', async () => (await import('./support/fakeReact')).reactModule());

const { holdLaunch, isLaunchReady, markLaunchReady, resetLaunchReadyForTest, useLaunchReady } =
  await import('../src/lib/launchReady');

beforeEach(() => resetLaunchReadyForTest());

describe('launch ready', () => {
  it('starts not ready and flips once', () => {
    expect(isLaunchReady()).toBe(false);
    markLaunchReady();
    markLaunchReady();
    expect(isLaunchReady()).toBe(true);
  });

  it('tells a splash that was already waiting', async () => {
    const view = renderHook(() => useLaunchReady());
    expect(view.result.current).toBe(false);
    markLaunchReady();
    await flush();
    expect(view.result.current).toBe(true);
  });

  it('answers ready at once for a splash that mounts afterwards', async () => {
    markLaunchReady();
    const view = renderHook(() => useLaunchReady());
    await flush();
    expect(view.result.current).toBe(true);
  });

  it('waits for a hold to release before lifting', () => {
    holdLaunch(true);
    markLaunchReady();
    expect(isLaunchReady()).toBe(false);
    holdLaunch(false);
    expect(isLaunchReady()).toBe(true);
    holdLaunch(true);
    expect(isLaunchReady()).toBe(true);
  });
});

describe('whenScreenReady', () => {
  it('resolves once the first screen is marked, and at once after that', async () => {
    const { whenScreenReady } = await import('../src/lib/launchReady');
    let done = false;
    void whenScreenReady(60_000).then(() => (done = true));
    await Promise.resolve();
    expect(done).toBe(false);
    markLaunchReady();
    await new Promise((r) => setTimeout(r, 0));
    expect(done).toBe(true);
    await expect(whenScreenReady()).resolves.toBeUndefined();
  });
});
