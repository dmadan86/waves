import { describe, expect, it } from 'vitest';
import {
  AGENT_WAIT_MS,
  AGENT_WAIT_UNKNOWN_MS,
  parseLastKnown,
  planAgentWait,
} from '../src/lib/voiceStartPure';

describe('voice start wait plan', () => {
  it('starts capture without waiting when live entitlement is ready', () => {
    expect(
      planAgentWait({ ready: true, streamLive: true, lastKnown: null, streamAvailable: true }),
    ).toEqual({ earlyCapture: true, waitMs: 0 });
    expect(
      planAgentWait({ ready: true, streamLive: false, lastKnown: true, streamAvailable: true })
        .earlyCapture,
    ).toBe(false);
  });
  it('uses prior answer to choose short/no delay and capture policy', () => {
    expect(
      planAgentWait({ ready: false, streamLive: false, lastKnown: false, streamAvailable: true }),
    ).toEqual({ earlyCapture: false, waitMs: 0 });
    expect(
      planAgentWait({ ready: false, streamLive: false, lastKnown: true, streamAvailable: true })
        .waitMs,
    ).toBe(AGENT_WAIT_MS);
    expect(
      planAgentWait({ ready: false, streamLive: false, lastKnown: null, streamAvailable: true })
        .waitMs,
    ).toBe(AGENT_WAIT_UNKNOWN_MS);
    expect(parseLastKnown('true')).toBe(true);
    expect(parseLastKnown('maybe')).toBeNull();
  });
});
