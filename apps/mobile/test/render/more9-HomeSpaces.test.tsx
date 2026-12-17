import { describe, expect, it, vi } from 'vitest';
import { GroupRowView, buildGroupRow, SpacesGrid } from '@/components/home/HomeSpaces';
import { useStrings } from '@/i18n';
import { text } from './render';
vi.mock('@/data/hooks', () => ({ useCaptures: () => ({ data: [] }) }));
vi.mock('@/data/personalWealth', () => ({ usePersonalWealth: () => ({ investments: [] }) }));
vi.mock('@/lib/importProgress', () => ({ useImportedGroupId: () => null }));
vi.mock('@/lib/voiceSpaceStore', () => ({
  useVoiceDefaultSpace: () => ({ defaultId: null }),
  useVoiceNewCount: () => () => 0,
}));
vi.mock('@/lib/tour', () => ({
  TourTarget: ({ children }: { children: React.ReactNode }) => children,
}));

function BuiltSnapshotRow() {
  const { t, locale } = useStrings();
  const summary = {
    balanceFor: () => 0n,
    membersFor: () => [],
    memberCountFor: () => 2,
    hasPending: () => false,
  };
  const row = buildGroupRow({
    group: {
      id: 'g1',
      name: 'Lake weekend',
      created_at: '2026-12-17T00:00:00Z',
      default_currency: 'USD',
      type: 'trip',
    } as never,
    summary: summary as never,
    viewerId: 'v1',
    figure: undefined,
    drafts: 0,
    locale,
    t,
    env: { nowMs: Date.parse('2026-12-17T12:00:00Z'), voiceDefaultId: null, justAddedId: null },
  });
  return <GroupRowView row={row} locale={locale} hidden={false} divider />;
}

describe('HomeSpaces row variants', () => {
  it('renders status, amount, and divider variants', () => {
    for (const [statusLabel, divider] of [
      ['Shared', false],
      ['Settled', true],
    ] as const) {
      const out = text(
        <GroupRowView
          row={
            {
              key: 'g',
              title: 'Lake weekend',
              memberLabel: 'Asha and Ravi',
              amountText: '$42',
              statusLabel,
              href: '/group/g',
            } as never
          }
          locale="en-US"
          hidden={false}
          divider={divider}
        />,
      );
      expect(out).toContain('Lake weekend');
      expect(out).toContain('$42');
    }
  });
  it('masks amounts when privacy is enabled', () => {
    const masked = text(
      <GroupRowView
        row={
          {
            key: 'g',
            title: 'Trip',
            memberLabel: 'Asha',
            amountText: '$42',
            statusLabel: 'Shared',
            href: '/group/g',
          } as never
        }
        locale="en-US"
        hidden
        divider={false}
      />,
    );
    expect(masked).toContain('Trip');
    expect(masked).not.toContain('$42');
  });
  it('builds a saved group snapshot from its balance and member summary', () => {
    const out = text(<BuiltSnapshotRow />);
    expect(out).toContain('Lake weekend');
    expect(out).toMatch(/settled|owe|owed/i);
  });
  it('shows the starter-space choices for a new account', () => {
    const out = text(
      <SpacesGrid
        groups={[]}
        summary={
          {
            balanceFor: () => 0n,
            membersFor: () => [],
            memberCountFor: () => 0,
            hasPending: () => false,
          } as never
        }
        viewerId={null}
        pool={new Map()}
        ledger={{ txns: [], recurrings: [], budgets: [], currency: 'USD', today: '2026-12-17' }}
        hidden={false}
        personalHidden={false}
        locale="en-US"
        newUser
        unreadGroups={new Set()}
        onNewSpace={() => {}}
        onNewGroup={() => {}}
      />,
    );
    expect(out).toMatch(/My money|Start splitting|Start a home/i);
  });
});
