import { describe, expect, it } from 'vitest';
import { QuickActionsRow } from '@/components/home/QuickActionsRow';
import { html } from './render';

describe('QuickActionsRow', () => {
  it('shows action labels and count badges in tile mode', () => {
    const out = html(
      <QuickActionsRow
        radius={20}
        discColor="#eee"
        iconColor="#222"
        tile
        actions={[
          {
            key: 'add',
            label: 'Add expense',
            badge: 4,
            glyph: () => <span>＋</span>,
            onPress: () => {},
          },
        ]}
      />,
    );
    expect(out).toContain('Add expense');
    expect(out).toContain('4');
    expect(out).toContain('Add expense (4)');
  });
});
