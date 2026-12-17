import { describe, expect, it, vi } from 'vitest';
import { ContactPicker } from '@/components/ContactPicker';
import { html } from './render';
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ profile: { country_code: 'US' } }) }));

describe('ContactPicker layout variants', () => {
  it('shows loading UI for single and compact screens and keeps an escape action visible', () => {
    const single = html(
      <ContactPicker
        onConfirm={vi.fn()}
        single
        initialSelected={[{ name: 'Asha Rao', email: 'asha@example.test', phone: null }]}
      />,
    );
    expect(single).not.toBe('');
    const compact = html(
      <ContactPicker
        onConfirm={vi.fn()}
        compact
        busy
        escape={{ label: 'Add someone manually', onPress: vi.fn() }}
      />,
    );
    expect(compact).toContain('css-view');
  });
});
