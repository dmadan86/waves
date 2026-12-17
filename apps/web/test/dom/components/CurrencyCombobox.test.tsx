// @vitest-environment happy-dom
import { fireEvent, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CurrencyCombobox } from '../../../src/components/CurrencyCombobox';
import { installDom, mount } from '../harness';
beforeAll(installDom);
describe('CurrencyCombobox', () => {
  it('filters options and reports the selected currency', async () => {
    const change = vi.fn();
    mount(<CurrencyCombobox value="INR" onChange={change} label="Currency" groupCurrency="INR" />);
    const input = screen.getByRole('combobox');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'US Dollar' } });
    expect(await screen.findByText(/USD/)).toBeTruthy();
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(change).toHaveBeenCalledWith('USD');
  });
});
