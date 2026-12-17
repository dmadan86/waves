// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { api, installDom, mount } from '../harness';
import { seedGroup } from '../fixtures';
beforeAll(installDom);
describe('ExpenseForm', () => {
  it('renders add form, validates required fields, and offers split choices', async () => {
    const { ExpenseForm } = await import('../../../src/components/ExpenseForm');
    seedGroup();
    mount(<ExpenseForm groupId="g1" myProfileId="p1" expenseId={null} />);
    const description = await screen.findByRole('textbox', { name: /what was it/i });
    expect(description).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /save|add expense/i }));
    await waitFor(() => expect(document.body.textContent).toMatch(/required|description|amount/i));
    expect(api.calls.filter((c) => c.path === 'writeExpense')).toHaveLength(0);
  });

  it('saves a described amount and switches through the split methods', async () => {
    const { ExpenseForm } = await import('../../../src/components/ExpenseForm');
    seedGroup();
    api.handlers.writeExpense = () => ({ id: 'e9' });
    mount(<ExpenseForm groupId="g1" myProfileId="p1" expenseId={null} />);
    fireEvent.change(await screen.findByLabelText('What was it?'), { target: { value: 'Lunch' } });
    fireEvent.change(screen.getByLabelText('Amount in INR'), { target: { value: '90' } });
    for (const label of ['Exact amounts', 'By percentage', 'By shares', 'Split equally']) {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(label, 'i') }));
    }
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(api.calls.some((c) => c.path === 'writeExpense')).toBe(true));
    expect(
      JSON.stringify(api.calls.find((c) => c.path === 'writeExpense')?.args, (_key, value) =>
        typeof value === 'bigint' ? value.toString() : value,
      ),
    ).toMatch(/Lunch[\s\S]*9000|9000[\s\S]*Lunch/);
  });
});
