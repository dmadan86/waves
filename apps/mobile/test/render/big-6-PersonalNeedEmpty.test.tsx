import { describe, expect, it, vi } from 'vitest';
import { UncategorizedNeedRow } from '@/components/personal/PersonalToday';
import { text } from './render';

vi.mock('@/components/wealth/parts', () => ({ useWealthMoney: () => () => '$0' }));

describe('PersonalToday empty uncategorized row', () => {
  it('still offers category selection when there are no listed notes', () => {
    const out = text(<UncategorizedNeedRow txns={[]} onPick={() => {}} />);
    expect(out).toContain('Pick category');
  });
});
