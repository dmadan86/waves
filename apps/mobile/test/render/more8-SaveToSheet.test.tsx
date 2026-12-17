import { describe, expect, it, vi } from 'vitest';
import './setup-extra-more8';

import { SaveToSheet } from '@/components/SaveToSheet';
import { html } from './render';

vi.mock('@/data/hooks', () => ({
  useGroupLabeller: () => () => 'Group',
  useHomeSummary: () => ({ data: null }),
}));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ profile: null, session: null, isGuest: false }),
  useViewerId: () => 'me',
}));
vi.mock('@/lib/guestGuard', () => ({ usePersonalOffered: () => true }));
vi.mock('@/lib/viewerIdentity', () => ({
  useViewerIdentity: () => ({ id: 'me', name: 'Asha', isGuest: false }),
}));

describe('SaveToSheet', () => {
  it('offers personal and empty group destinations', () => {
    const out = html(
      <SaveToSheet
        selection={{ kind: 'none' }}
        groups={[]}
        people={[]}
        onChoose={() => {}}
        onResolvePeople={() => {}}
      />,
    );
    expect(out).toContain('Save for later');
    expect(out).toContain('Make a group first, then speak an expense into it.');
  });
});
