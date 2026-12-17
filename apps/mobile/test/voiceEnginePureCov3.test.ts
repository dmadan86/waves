import { describe, expect, it } from 'vitest';
import {
  engineAfterAgentFailure,
  isOnline,
  planMicStart,
  resolveEngine,
} from '../src/lib/voiceEnginePure';

describe('voice engine decisions', () => {
  it('treats unknown network state as online but explicit disconnect as offline', () => {
    expect(isOnline(undefined)).toBe(true);
    expect(isOnline({ isConnected: true, isInternetReachable: false })).toBe(false);
    expect(isOnline({ isConnected: false })).toBe(false);
  });
  it('resolves consent, quota, stream and agent failure fallbacks', () => {
    expect(resolveEngine({ enabled: false, online: true }).reason).toBe('free');
    expect(resolveEngine({ enabled: true, online: true, consent: 'pending' }).reason).toBeNull();
    expect(resolveEngine({ enabled: true, online: true, quotaReached: true }).reason).toBe('quota');
    expect(resolveEngine({ enabled: true, online: true, streamOk: false }).reason).toBe(
      'cloud-down',
    );
    expect(engineAfterAgentFailure('timeout', false).reason).toBe('offline');
  });
  it('plans local capture timing for holds and unavailable streams', () => {
    const held = planMicStart({ enabled: true, online: true, held: true, streamAvailable: false });
    expect(held.stream).toBe(false);
    expect(held.silenceMs).toBeGreaterThan(
      planMicStart({ enabled: true, online: true, held: false }).silenceMs!,
    );
    expect(held.firstWordMs).toBeGreaterThan(0);
  });
});
