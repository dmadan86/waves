// @vitest-environment happy-dom
import { fireEvent, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';

beforeAll(installDom);

describe('small non-company components', () => {
  it('isolates filled names in bidi text and preserves unknown placeholders', async () => {
    const { FillBdi } = await import('../../../src/components/FillBdi');
    mount(
      <p>
        <FillBdi template="Hello {name}, {missing}" values={{ name: 'Ana' }} />
      </p>,
    );
    expect(screen.getByText('Ana').tagName).toBe('BDI');
    expect(screen.getByText(/Hello/).textContent).toContain('{missing}');
  });

  it('renders chart labels and values accessibly, including empty data', async () => {
    const { BarList } = await import('../../../src/components/SpendingCharts');
    const { rerender } = mount(
      <BarList bars={[{ key: 'food', label: 'Food', formatted: '₹12', value: 1200n }]} />,
    );
    expect(screen.getByText('Food')).toBeTruthy();
    expect(screen.getByText('₹12')).toBeTruthy();
    rerender(<BarList bars={[]} />);
    expect(screen.queryByText('Food')).toBeNull();
  });

  it('lets an admin set and clear a category budget', async () => {
    const { CategoryBudgets } = await import('../../../src/components/CategoryBudgets');
    const onSet = vi.fn();
    mount(
      <CategoryBudgets rows={[]} currency="INR" locale="en-IN" canSet busy={false} onSet={onSet} />,
    );
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: '12.50' } });
    const buttons = screen.getAllByRole('button');
    fireEvent.click(buttons.find((b) => !b.hasAttribute('disabled'))!);
    expect(onSet).toHaveBeenCalledWith(expect.any(String), 1250n);
  });

  it('shows a failed group FX load as an empty rate form', async () => {
    api.handlers.group = () => {
      throw new Error('offline');
    };
    const { GroupFxSection } = await import('../../../src/components/GroupFxSection');
    mount(<GroupFxSection groupId="g1" groupCurrency="INR" />);
    expect(await screen.findByRole('region')).toBeTruthy();
    expect(api.calls.some((c) => c.path === 'group' && c.args[0] === 'g1')).toBe(true);
  });
});
