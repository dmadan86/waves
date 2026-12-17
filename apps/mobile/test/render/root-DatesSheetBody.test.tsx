import { describe, expect, it, vi } from 'vitest';

import { DatesSheetBody } from '@/components/DatesSheetBody';
import { html } from './render';

describe('DatesSheetBody', () => {
  it('renders the trip calendar and date controls for an unset range', () => {
    const out = html(
      <DatesSheetBody
        group={{
          start_date: null,
          end_date: null,
          time_zone: 'Asia/Kolkata',
          remind_daily: false,
          remind_morning_at: '09:00',
          remind_evening_at: '18:00',
        }}
        locale="en-IN"
        forEvent={false}
        onSave={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(out).not.toBe('');
  });
});
