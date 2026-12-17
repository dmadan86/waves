// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { api, installDom, mount } from '../harness';
beforeAll(installDom);
describe('NamePrompt', () => {
  it('asks for a name when the profile is unnamed', async () => {
    const { NamePrompt } = await import('../../../src/components/NamePrompt');
    api.handlers.myProfile = () => ({ display_name: null });
    mount(<NamePrompt />);
    await waitFor(() => expect(api.calls.some((c) => c.path === 'myProfile')).toBe(true));
    expect(document.body.textContent).toMatch(/name|friends call you/i);
    const field = await screen.findByRole('textbox');
    fireEvent.change(field, { target: { value: 'Ana B' } });
    api.handlers.updateProfile = () => ({});
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => expect(api.calls.some((c) => c.path === 'updateProfile')).toBe(true));
  });
});
