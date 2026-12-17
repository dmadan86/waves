import { describe, expect, it } from 'vitest';
import { ChangePill, SpendHistoryChart } from '@/components/home/MonthParts';
import { html } from './render';

describe('month presentation parts', () => {
  it('shows positive, negative, and unchanged month comparisons', () => {
    expect(html(<ChangePill change={12} />)).toContain('12%');
    expect(html(<ChangePill change={-8} />)).toContain('8%');
    expect(html(<ChangePill change={0} />)).toContain('0%');
  });

  it('omits an incomplete chart and labels all months when populated', () => {
    expect(html(<SpendHistoryChart values={[40n]} labels={['Jan']} />)).toBe('');
    const out = html(<SpendHistoryChart values={[40n, 75n, 60n]} labels={['Jan', 'Feb', 'Mar']} />);
    expect(out).toContain('Jan');
    expect(out).toContain('Feb');
    expect(out).toContain('Mar');
  });
});
