import { describe, expect, it, vi } from 'vitest';
import { TimelineMap } from '@/components/timeline/TimelineMap';
import { html } from './render';

vi.mock('@/lib/clearance', () => ({ useBottomClearance: () => 0 }));

describe('TimelineMap', () => {
  it('renders an empty map state when there are no mapped days', () => {
    const out = html(<TimelineMap days={[]} focusId={null} onOpen={() => {}} bottomInset={0} />);
    expect(out.length).toBeGreaterThan(0);
  });
});
