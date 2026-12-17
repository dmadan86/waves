import { describe, expect, it, vi } from 'vitest';
import { RemindersRow } from '@/components/household/RemindersRow';
import { html } from './render';

vi.mock('@/lib/familyReminders/enabled', () => ({ useFamilyRemindersEnabled: () => true }));

describe('RemindersRow', () => {
  it('renders the family reminder entry when enabled', () => {
    const out = html(<RemindersRow groupId="family-1" />);
    expect(out).toContain('Reminders');
    expect(out).toContain('family-reminders-row');
  });
});
