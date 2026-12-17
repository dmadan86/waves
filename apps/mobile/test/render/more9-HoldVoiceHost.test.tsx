import { describe, expect, it, vi } from 'vitest';
import { HoldVoiceHost } from '@/components/voice/HoldVoiceHost';
import { html } from './render';
vi.mock('@/components/VoiceAgentPanel', () => ({ useAgentLocalData: () => ({}) }));
vi.mock('@/data/hooks', () => ({
  useDeleteCapture: () => ({}),
  useCreateCapture: () => ({}),
  useExpenseGroups: () => ({ data: [] }),
  useGroup: () => ({ members: { data: [] }, group: { data: null } }),
  useVoiceAgentStatus: () => ({ enabled: false }),
}));
vi.mock('@/data/personal', () => ({
  useDeletePersonalRecord: () => ({}),
  useUpsertPersonalRecord: () => ({}),
}));
vi.mock('@/lib/auth', () => ({ useViewerId: () => 'viewer-1' }));
vi.mock('@/lib/clearance', () => ({ useBottomClearance: () => 0 }));
vi.mock('@/lib/currency', () => ({ useDefaultCurrency: () => 'USD' }));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => true }));
vi.mock('@/lib/useVoiceRouting', () => ({ useVoiceStreamsToCloud: () => false }));
vi.mock('@/lib/voiceConsentStore', () => ({ useVoiceConsent: () => ({ consented: false }) }));
vi.mock('@/lib/voiceNameStore', () => ({ useVoiceNameMemory: () => ({}) }));
vi.mock('@/lib/voiceSpaceStore', () => ({
  useOpenSpaces: () => ({ ids: [] }),
  useVoiceAdded: () => ({}),
  useVoiceDefaultSpace: () => ({ defaultId: null }),
}));
vi.mock('@/sync', () => ({ useSync: () => ({ mutate: () => {} }) }));

describe('HoldVoiceHost mode branches', () => {
  it('keeps the overlay absent when the hold is off and produces a stable server shell while sending', () => {
    expect(html(<HoldVoiceHost mode="off" groupId={null} personal onFinished={() => {}} />)).toBe(
      '',
    );
    expect(
      html(<HoldVoiceHost mode="send" groupId={null} personal onFinished={() => {}} />),
    ).toContain('Slide to cancel');
  });
});
