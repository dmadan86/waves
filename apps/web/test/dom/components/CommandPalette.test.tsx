// @vitest-environment happy-dom
import { fireEvent, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { installDom, mount } from '../harness';
beforeAll(installDom);
describe('CommandPalette', () => {
  it('filters actions from the query', async () => {
    const { CommandPalette } = await import('../../../src/components/CommandPalette');
    mount(<CommandPalette open onClose={vi.fn()} profileId="p1" />);
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'settle' } });
    expect(document.body.textContent).toMatch(/settle/i);
  });
});
