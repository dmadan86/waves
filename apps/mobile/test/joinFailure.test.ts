import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/observability', () => ({ reportHandled: vi.fn() }));
const { joinFailureKind } = await import('../src/lib/joinFailure');

describe('joinFailureKind', () => {
  it.each([
    ['REMOVED_FROM_GROUP: x', 'removed'],
    ['LEFT_GROUP: x', 'left'],
    ['INVITE_INVALID: This invite link is no longer valid', 'invalid'],
    ['Network request failed', 'network'],
    ['Failed to send a request to the Edge Function', 'network'],
    ['boom', 'other'],
  ])('%s -> %s', (message, kind) => {
    expect(joinFailureKind(new Error(message))).toBe(kind);
  });
});
