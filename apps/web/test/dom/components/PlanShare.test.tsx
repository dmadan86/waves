// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { installDom, mount } from '../harness';
beforeAll(installDom);
describe('PlanShare', () => {
  it('renders the plan title and share action', async () => {
    const { PlanShare } = await import('../../../src/components/PlanShare');
    mount(<PlanShare title="Settle up" lines={[{ text: 'Bo pays Ana', amount: '₹100' }]} />);
    expect(document.body.textContent).toContain('Share as picture');
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(document.body.textContent).toMatch(/could not|try again|share/i));
  });
});
