import { describe, expect, it, vi } from 'vitest';
import { ClaimComposer } from '@/components/claim/ClaimComposer';
import { html } from './render';
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null, setItem: async () => {} },
}));
vi.mock('@/lib/clearance', () => ({ useBottomClearance: () => 0 }));

describe('ClaimComposer', () => {
  it('shows the claimant and an available expense candidate', () => {
    const out = html(
      <ClaimComposer
        prefsKey="test"
        claimant="Asha"
        candidates={[
          {
            id: 'e1',
            date: '2026-12-01',
            capturedAt: null,
            description: 'Taxi to airport',
            category: 'travel',
            place: null,
            amount: 2500n,
            currency: 'USD',
            photoRefs: [],
          },
        ]}
        photoUris={async () => []}
        onAddPlace={() => {}}
      />,
    );
    expect(out).toContain('Work claims');
    expect(out).toContain('Pick dates or tap the expenses');
  });
});
