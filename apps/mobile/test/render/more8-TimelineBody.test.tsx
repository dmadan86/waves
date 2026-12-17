import { describe, expect, it, vi } from 'vitest';

import { TimelineBody } from '@/components/timeline/TimelineBody';
import { html } from './render';

vi.mock('@/data/hooks', () => ({
  useMyTimeline: () => ({ data: [] }),
  useGroups: () => ({ data: [] }),
  useGroupLabeller: () => () => 'Group',
}));
vi.mock('@/lib/useAdPlan', () => ({ useAdPlan: () => ({ plan: { slots: [] }, minGap: 0 }) }));
vi.mock('@/lib/clearance', () => ({ useBottomClearance: () => 0 }));
vi.mock('@/lib/dialog', () => ({ useDialog: () => ({ choose: vi.fn() }) }));

describe('TimelineBody', () => {
  it('shows the map empty state when there are no places', () => {
    const out = html(<TimelineBody fixedView="map" />);
    expect(out).toContain('No places yet');
  });

  it('shows the day-by-day empty state in timeline mode', () => {
    const out = html(<TimelineBody fixedView="timeline" />);
    expect(out).toContain('Nothing here yet');
    expect(out).toContain('Expenses you add show up here, day by day.');
  });
});
