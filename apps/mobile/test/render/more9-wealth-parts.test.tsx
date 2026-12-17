import { describe, expect, it, vi } from 'vitest';
import {
  RecordMissing,
  StatusPill,
  StepHeader,
  FlowShell,
  Pick,
  TextAnswer,
  DateAnswer,
} from '@/components/wealth/parts';
import { html, text } from './render';
vi.mock('@/lib/amountsHidden', () => ({ usePersonalAmountsHidden: () => ({ hidden: false }) }));
vi.mock('@/sync', () => ({ useSync: () => ({ hydrated: true }) }));
vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  useTabBarClearance: () => 0,
  Sheet: ({ children }: { children: React.ReactNode }) => children,
}));

describe('wealth parts', () => {
  it('renders missing-record guidance and each status tone', () => {
    expect(text(<RecordMissing title="Household insurance" />)).toContain('Household insurance');
    for (const tone of ['positive', 'warning', 'negative', 'neutral'] as const)
      expect(text(<StatusPill label={`Status ${tone}`} tone={tone} />)).toContain(`Status ${tone}`);
  });
  it('shows an optional step heading', () => {
    expect(text(<StepHeader icon="home" label="Property details" />)).toContain('Property details');
    expect(
      text(
        <Pick
          options={[
            { value: 'rent', label: 'Rent' },
            { value: 'own', label: 'Own' },
          ]}
          value="rent"
          onPick={() => {}}
        />,
      ),
    ).toContain('Rent');
    expect(
      html(
        <TextAnswer
          label="Property name"
          value="Flat"
          placeholder="Name"
          onChange={() => {}}
          bordered
        />,
      ),
    ).toContain('Name');
    expect(
      text(
        <DateAnswer
          label="Purchase date"
          value="2026-01-02"
          clearLabel="Clear"
          onChange={() => {}}
        />,
      ),
    ).toContain('2 Jan');
    expect(
      text(
        <FlowShell title="Property" index={0} total={3} note="You can change this later">
          <span>Address</span>
        </FlowShell>,
      ),
    ).toContain('Address');
  });
});
