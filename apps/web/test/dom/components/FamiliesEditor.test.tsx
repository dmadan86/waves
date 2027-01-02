// @vitest-environment happy-dom
import { fireEvent, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { installDom, mount } from '../harness';
import { MEMBERS } from '../fixtures';
beforeAll(installDom);
describe('FamiliesEditor', () => {
  it('lists people and exposes editable family controls', async () => {
    const { FamiliesEditor } = await import('../../../src/components/FamiliesEditor');
    const onChange = vi.fn();
    mount(
      <FamiliesEditor
        units={null}
        members={MEMBERS as never[]}
        canEdit
        busy={false}
        onChange={onChange}
      />,
    );
    expect(document.body.textContent).toMatch(/Put people who pay together in one subgroup/);
    expect(screen.getAllByRole('button').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /new subgroup/i }));
    const fields = screen.getAllByRole('textbox');
    fireEvent.change(fields[0]!, { target: { value: 'Household' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ana' }));
    fireEvent.click(screen.getByRole('button', { name: /create/i }));
    expect(onChange).toHaveBeenCalled();
  });
});
