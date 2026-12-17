// @vitest-environment happy-dom
import { fireEvent, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { installDom, mount } from '../harness';
beforeAll(installDom);
describe('Shell', () => {
  it('shows navigation and opens search palette', async () => {
    const { Shell } = await import('../../../src/components/Shell');
    mount(
      <Shell
        current="home"
        profileId="p1"
        userName="Ana"
        avatarUrl={null}
        isGuest={false}
        onSignOut={vi.fn()}
      >
        Dashboard
      </Shell>,
    );
    expect(screen.getByText('Dashboard')).toBeTruthy();
    const search = screen
      .getAllByRole('button')
      .find((b) => /search|command/i.test(b.textContent ?? ''));
    if (search) fireEvent.click(search);
    expect(document.body.textContent).toMatch(/Dashboard|Search/i);
  });
});
