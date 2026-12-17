import { describe, expect, it, vi } from 'vitest';
import { RecordMissing, StepHeader } from '@/components/wealth/parts';
import { html } from './render';

vi.mock('@/sync', () => ({ useSync: () => ({ hydrated: true }) }));

describe('wealth parts', () => {
  it('renders a step label and a hydrated missing-record state', () => {
    expect(html(<StepHeader icon="home-outline" label="Step 2 of 4" />)).toContain('Step 2 of 4');
    expect(html(<RecordMissing title="Rental" />)).toContain('Rental');
  });
});
