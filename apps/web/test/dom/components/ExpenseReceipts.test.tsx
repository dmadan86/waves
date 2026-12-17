// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { api, installDom, mount } from '../harness';
import { EXPENSES } from '../fixtures';
beforeAll(installDom);
describe('ExpenseReceipts', () => {
  it('loads the receipt and attachment rows', async () => {
    const { ExpenseReceipts } = await import('../../../src/components/ExpenseReceipts');
    api.handlers.expenseAttachments = () => [];
    api.handlers.canAddAttachment = () => false;
    mount(
      <ExpenseReceipts
        expenseId="e1"
        groupId="g1"
        version={EXPENSES[0]!.currentVersion as never}
      />,
    );
    expect(await screen.findByText(/receipt|image|attachment/i)).toBeTruthy();
  });
});
