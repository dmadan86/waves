// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DismissibleCallout } from '@/components/DismissibleCallout';
import { activeStrings } from '@/i18n';
import { cleanup, mount, press } from './covA-dom';

const state = vi.hoisted(() => ({
  loading: false,
  dismissed: false as boolean | null,
  dismiss: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ session: { user: { id: 'u1' } }, loading: state.loading }),
}));
vi.mock('@/lib/dismissed', () => ({
  useDismissed: () => ({ dismissed: state.dismissed, dismiss: state.dismiss }),
}));

afterEach(cleanup);

describe('DismissibleCallout', () => {
  it('shows the note with a close mark that dismisses it', async () => {
    state.loading = false;
    state.dismissed = false;
    const m = await mount(<DismissibleCallout name="home.tip">Tip text</DismissibleCallout>);
    expect(m.text()).toContain('Tip text');
    await press(activeStrings().common.close);
    expect(state.dismiss).toHaveBeenCalled();
  });

  it('renders nothing while auth loads, while the flag is unread, or once closed', async () => {
    state.loading = true;
    state.dismissed = false;
    const a = await mount(<DismissibleCallout name="x">A</DismissibleCallout>);
    expect(a.el.innerHTML).toBe('');
    state.loading = false;
    state.dismissed = null;
    const b = await mount(<DismissibleCallout name="x">B</DismissibleCallout>);
    expect(b.el.innerHTML).toBe('');
    state.dismissed = true;
    const c = await mount(<DismissibleCallout name="x">C</DismissibleCallout>);
    expect(c.el.innerHTML).toBe('');
  });
});
