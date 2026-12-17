import { describe, expect, it, vi } from 'vitest';
import { ClaimComposer } from '@/components/claim/ClaimComposer';
import { text } from './render';
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null, setItem: async () => {} },
}));
vi.mock('@/lib/clearance', () => ({ useBottomClearance: () => 0 }));

describe('ClaimComposer filters', () => {
  it('shows empty candidate guidance and work-claim controls', () => {
    const out = text(
      <ClaimComposer
        prefsKey="empty"
        claimant="Mina"
        candidates={[]}
        workFilter
        photoUris={async () => []}
        onAddPlace={() => {}}
      />,
    );
    expect(out).toContain('Work claims');
    expect(out).toContain('Expenses');
  });
});
