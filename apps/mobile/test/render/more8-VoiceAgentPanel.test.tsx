import { describe, expect, it, vi } from 'vitest';

import { VoiceAgentPanel } from '@/components/VoiceAgentPanel';
import { html } from './render';

vi.mock('@waves/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@waves/core')>();
  return { ...actual, materialiseGroups: () => [], materialiseMembers: () => [] };
});
vi.mock('@/sync', () => ({ useSync: () => ({ mirror: {}, queue: [], status: 'online' }) }));
vi.mock('@/lib/auth', () => ({ useViewerId: () => 'me' }));
vi.mock('@/data/blocked', () => ({ useBlockedUsers: () => ({ blockedIds: new Set() }) }));
vi.mock('@/lib/useAssistantAnswerer', () => ({
  useAssistantAnswerer: () => ({ parse: () => null }),
}));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: vi.fn() }) }));

describe('VoiceAgentPanel', () => {
  it('shows a local agent answer without sending another request', () => {
    const out = html(
      <VoiceAgentPanel
        transcript="Coffee 450"
        groupId={null}
        personal
        today="2026-12-17"
        localResponse={{
          schemaVersion: 1,
          transcript: 'Coffee 450',
          actions: [],
          answer: 'Coffee is ready to add.',
          quota: { used: 1, limit: 20, tier: 'pro' },
        }}
        onFallback={() => {}}
        onRetry={() => {}}
        onAnswer={() => {}}
        onClose={() => {}}
      />,
    );
    expect(out).toContain('Coffee is ready to add.');
  });

  it('keeps an unclear local reply as a visible draft question', () => {
    const out = html(
      <VoiceAgentPanel
        transcript="Dinner with friends"
        groupId={null}
        today="2026-12-17"
        localResponse={{
          schemaVersion: 1,
          transcript: 'Dinner with friends',
          actions: [],
          clarify: 'Which group should this go to?',
          clarifyOptions: [],
          quota: { used: 1, limit: 20, tier: 'pro' },
        }}
        onFallback={() => {}}
        onRetry={() => {}}
        onAnswer={() => {}}
        onClose={() => {}}
      />,
    );
    expect(out).toContain('Which group should this go to?');
  });
});
