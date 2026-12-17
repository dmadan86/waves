// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { api, installDom, mount } from '../harness';
beforeAll(installDom);
describe('SignIn', () => {
  it('validates short passwords before a network call', async () => {
    const { SignIn } = await import('../../../src/components/SignIn');
    mount(<SignIn />);
    const fields = screen.getAllByRole('textbox');
    fireEvent.change(fields[0]!, { target: { value: 'ana@example.com' } });
    fireEvent.change(screen.getByPlaceholderText('Password'), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
    await waitFor(() => expect(document.body.textContent).toMatch(/8 characters|password/i));
    expect(api.calls.some((c) => c.path === 'auth.signInWithEmail')).toBe(false);
  });
});
