import { describe, expect, it } from 'vitest';
import { YesNoPills } from '@/components/wealth/FormParts';
import { html } from './render';

describe('YesNoPills', () => {
  const options = [
    { value: 'yes' as const, label: 'Yes' },
    { value: 'no' as const, label: 'No' },
  ];

  it('marks the affirmative choice selected', () => {
    const out = html(<YesNoPills value="yes" onChange={() => {}} options={options} />);
    expect(out).toContain('Yes');
    expect(out).toContain('No');
    expect(out.match(/background-color:rgba\(10,102,194,1\.00\)/g)).toHaveLength(1);
  });

  it('marks the negative choice selected', () => {
    expect(html(<YesNoPills value="no" onChange={() => {}} options={options} />)).toContain(
      'background-color:rgba(10,102,194,1.00)',
    );
  });
});
