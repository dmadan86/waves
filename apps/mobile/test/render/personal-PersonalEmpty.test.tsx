import { describe, expect, it } from 'vitest';
import { PersonalEmpty } from '@/components/personal/PersonalEmpty';
import { text } from './render';

describe('PersonalEmpty', () => {
  it('shows the empty explanation and available actions', () => {
    const out = text(
      <PersonalEmpty
        title="No transactions."
        body="Your spending will appear here."
        action="Add expense"
        onAction={() => {}}
        secondary={{ label: 'Import', onPress: () => {} }}
      />,
    );
    expect(out).toContain('No transactions');
    expect(out).toContain('Your spending will appear here.');
    expect(out).toContain('Add expense');
    expect(out).toContain('Import');
  });

  it('supports a read-only empty state without body or actions', () => {
    const out = text(<PersonalEmpty title="Nothing due." icon="checkmark-circle" />);
    expect(out).toContain('Nothing due');
    expect(out).not.toContain('Add');
  });
});
