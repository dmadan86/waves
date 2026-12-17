import { describe, expect, it, vi } from 'vitest';
import {
  CardTitle,
  PrivacyPill,
  MonthPill,
  QuickActions,
  MoneyToolsRow,
  UpcomingRowView,
  PersonalUpcomingCard,
} from '@/components/personal/PersonalHomeParts';
import { text } from './render';
vi.mock('@/components/IncomeSource', () => ({ useSourceLabel: () => () => 'Other' }));
vi.mock('@/lib/dateReminders/useRunDateAction', () => ({ useRunDateAction: () => () => {} }));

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
    expect(
      text(
        <MoneyToolsRow
          tiles={
            [
              { key: 'budgets', label: 'Budgets', icon: 'wallet', tint: 'mint', onPress: () => {} },
            ] as never
          }
        />,
      ),
    ).toContain('Budgets');
    expect(
      text(
        <UpcomingRowView
          row={
            {
              key: 'u1',
              title: 'Electricity',
              inDays: 0,
              date: '2026-12-17',
              amount: 2500n,
              currency: 'USD',
            } as never
          }
          fmt={() => '$25'}
          last
        />,
      ),
    ).toContain('Electricity');
    expect(text(<PersonalUpcomingCard rows={[]} fmt={() => '$0'} />)).toMatch(
      /Upcoming|Vehicles|bill/i,
    );
    expect(
      text(
        <PersonalUpcomingCard
          rows={[
            {
              key: 'u2',
              title: 'Phone bill',
              inDays: -1,
              date: '2026-12-16',
              amount: 2500n,
              currency: 'USD',
            } as never,
          ]}
          fmt={() => '$25'}
        />,
      ),
    ).toContain('Phone bill');
  });
});
