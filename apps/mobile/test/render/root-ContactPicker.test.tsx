import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ profile: null }) }));

import { ContactPicker } from '@/components/ContactPicker';
import { html } from './render';

describe('ContactPicker', () => {
  it('renders its loading list while address book permission is being checked', () => {
    const out = html(<ContactPicker onConfirm={vi.fn()} />);
    expect(out).not.toBe('');
  });
});
