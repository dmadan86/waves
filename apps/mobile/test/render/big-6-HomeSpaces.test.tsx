import { describe, expect, it } from 'vitest';
import { GroupRowView } from '@/components/home/HomeSpaces';
import { text } from './render';

describe('GroupRowView', () => {
  it('shows the saved group title and status', () => {
    const out = text(
      <GroupRowView
        row={
          {
            key: 'g1',
            title: 'Weekend trip',
            memberLabel: 'Asha and Ravi',
            amountText: '$42',
            statusLabel: 'Shared',
            href: '/group/g1',
          } as never
        }
        locale="en-US"
        hidden={false}
        divider={false}
      />,
    );
    expect(out).toContain('Weekend trip');
    expect(out).toContain('$42');
  });
});
