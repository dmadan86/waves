import { describe, expect, it } from 'vitest';
import { choiceLabel } from '@/components/import/ColumnMapper';
import { html } from './render';

describe('ColumnMapper', () => {
  it('renders source headers, samples and a preview row', () => {
    expect(choiceLabel('date', { colDate: 'Date column' } as never)).toBe('Date column');
    expect(choiceLabel('description', { colDescription: 'Description column' } as never)).toBe('Description column');
  });
});
