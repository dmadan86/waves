import { describe, expect, it } from 'vitest';
import { TextField } from '@/components/forecast/fields';
import { html } from './render';

describe('TextField', () => {
  it('renders the field label and value', () => {
    const out = html(<TextField label="Monthly income" value="5000" onChangeText={() => {}} />);
    expect(out).toContain('Monthly income');
    expect(out).toContain('5000');
  });
});
