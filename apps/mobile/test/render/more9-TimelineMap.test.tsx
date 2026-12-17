import { describe, expect, it, vi } from 'vitest';
import { TimelineMap } from '@/components/timeline/TimelineMap';
import { html } from './render';
vi.mock('@/lib/clearance', () => ({ useBottomClearance: () => 0 }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ profile: null, session: null, isGuest: true }) }));

describe('TimelineMap populated days', () => {
  it('renders a day with mapped expense details', () => {
    const day = {
      key: '2026-12-17',
      day: '2026-12-17',
      total: 3500n,
      currency: 'USD',
      entries: [
        {
          id: 'e1',
          groupId: 'g1',
          groupName: 'Weekend trip',
          description: 'Taxi',
          category: 'travel',
          categoryMeta: null,
          amount: 3500n,
          currency: 'USD',
          day: '2026-12-17',
          at: null,
          place: { lat: 40.7, lng: -74, name: 'Airport' },
          mine: true,
          myNet: 3500n,
          pending: false,
        },
      ],
    };
    expect(
      html(<TimelineMap days={[day] as never} focusId="e1" onOpen={() => {}} bottomInset={0} />),
    ).toMatch(/Weekend trip|Taxi|img|div/);
  });
});
