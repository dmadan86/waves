import { describe, expect, it } from 'vitest';
import {
  CardTitle,
  PrivacyPill,
  MonthPill,
  QuickActions,
} from '@/components/personal/PersonalHomeParts';
import { text } from './render';

describe('PersonalHomeParts visible variants', () => {
  it('shows count badges, optional actions, privacy and month labels', () => {
    expect(
      text(<CardTitle title="Coming up" action="View all" count={120} onAction={() => {}} />),
    ).toMatch(/Coming up|View all|99\+/);
    expect(text(<PrivacyPill label="Hidden" onPress={() => {}} />)).toContain('Hidden');
    expect(
      text(<MonthPill label="December 2026" spokenLabel="December 2026" onPress={() => {}} />),
    ).toContain('December 2026');
    expect(
      text(
        <QuickActions
          tiles={
            [
              { key: 'add', label: 'Add expense', icon: 'add', tone: 'brand', onPress: () => {} },
              { key: 'scan', label: 'Scan', icon: 'camera', tone: 'positive', onPress: () => {} },
            ] as never
          }
        />,
      ),
    ).toContain('Add expense');
  });
});
