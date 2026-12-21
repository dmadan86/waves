// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';
import { EXPENSES } from '../fixtures';

const ctl = vi.hoisted(() => ({
  canAdd: true as boolean | Error,
  attach: vi.fn(async () => {}),
  remove: vi.fn(async () => {}),
}));
vi.mock('@/lib/expenseAttachments', async (orig) => ({
  ...(await orig<typeof import('../../../src/lib/expenseAttachments')>()),
  canAddAttachment: async () => {
    if (ctl.canAdd instanceof Error) throw ctl.canAdd;
    return ctl.canAdd;
  },
  attachReceipt: (...a: unknown[]) => ctl.attach(...(a as [])),
  removeAttachment: (...a: unknown[]) => ctl.remove(...(a as [])),
}));

beforeAll(installDom);
beforeEach(() => {
  ctl.canAdd = true;
  ctl.attach = vi.fn(async () => {});
  ctl.remove = vi.fn(async () => {});
});

const version = (over: Record<string, unknown> = {}) =>
  ({ ...EXPENSES[0]!.currentVersion, ...over }) as never;

async function render(over: Record<string, unknown> = {}, canRemove = false) {
  const { ExpenseReceipts } = await import('../../../src/components/ExpenseReceipts');
  return mount(
    <ExpenseReceipts expenseId="e1" groupId="g1" version={version(over)} canRemove={canRemove} />,
  );
}

function seedImages() {
  api.handlers.receipt = () => ({ id: 'r1', storage_path: 'g1/r1.jpg' });
  api.handlers.expenseAttachments = () => [
    { id: 'a1', visibility: 'group', storage_path: 'e1/a1.jpg' },
    { id: 'a2', visibility: 'parties', storage_path: 'e1/a2.jpg' },
    { id: 'a3', visibility: 'group', storage_path: 'e1/a3.jpg' },
  ];
  api.handlers.imageUrl = (_bucket: unknown, path: unknown) =>
    path === 'e1/a3.jpg' ? null : `https://img/${String(path)}`;
  api.handlers.restrictedImageUrl = () => {
    throw new Error('R2 off');
  };
}

describe('ExpenseReceipts', () => {
  it('shows the kept bill and attachments, with stated absences', async () => {
    seedImages();
    await render({ receipt_id: 'r1', receipt_share_url: 'https://drive.example.com/x' });
    expect(await screen.findByAltText('The bill')).toBeTruthy();
    expect(await screen.findByText('Not viewable in the browser yet')).toBeTruthy();
    expect(await screen.findByText('This image is no longer here')).toBeTruthy();
    const link = screen.getByText('Open the shared copy').closest('a')!;
    expect(link.getAttribute('href')).toBe('https://drive.example.com/x');
    expect(api.calls.some((c) => c.path === 'restrictedImageUrl')).toBe(true);
  });

  it('opens a tile in the viewer and closes it', async () => {
    seedImages();
    await render({ receipt_id: 'r1' });
    fireEvent.click((await screen.findByAltText('The bill')).closest('button')!);
    const close = await screen.findByRole('button', { name: 'Close' });
    fireEvent.click(close);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Close' })).toBeNull());
  });

  it('renders nothing with no images, no link and no right to add', async () => {
    ctl.canAdd = new Error('nope');
    const { container } = await render({ receipt_id: null });
    await waitFor(() => expect(api.calls.some((c) => c.path === 'expenseAttachments')).toBe(true));
    await new Promise((r) => setTimeout(r, 20));
    expect(container.textContent).toBe('');
  });

  it('adds images with the chosen visibility, refusing a non-image', async () => {
    api.handlers.expenseAttachments = () => [];
    await render();
    const input = await screen.findByTestId('receipt-add');
    fireEvent.change(screen.getByLabelText('Who can see it'), { target: { value: 'parties' } });
    fireEvent.change(input, {
      target: {
        files: [
          new File(['x'], 'doc.pdf', { type: 'application/pdf' }),
          new File(['x'], 'a.jpg', { type: 'image/jpeg' }),
        ],
      },
    });
    expect(await screen.findByText('Pick a picture under 15 MB.')).toBeTruthy();
    await waitFor(() => expect(ctl.attach).toHaveBeenCalledTimes(1));
    expect(ctl.attach.mock.calls[0]).toEqual([
      expect.objectContaining({ groupId: 'g1', expenseId: 'e1', visibility: 'parties' }),
    ]);
  });

  it.each([
    ['storage', 'Your free storage is full.'],
    ['cap', 'This bill has all the receipts it can hold.'],
    ['other', 'Could not add that receipt.'],
  ])('explains an add refused by %s', async (why, message) => {
    const { StorageCapError } = await import('../../../src/lib/upload');
    ctl.attach = vi.fn(async () => {
      throw why === 'storage'
        ? new StorageCapError()
        : new Error(why === 'cap' ? 'ATTACHMENT_CAP' : 'x');
    });
    api.handlers.expenseAttachments = () => [];
    await render();
    fireEvent.change(await screen.findByTestId('receipt-add'), {
      target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] },
    });
    expect(await screen.findByText(message)).toBeTruthy();
  });

  it('removes an attachment, and says so when that fails', async () => {
    seedImages();
    ctl.canAdd = false;
    await render({ receipt_id: 'r1' }, true);
    const remove = await screen.findAllByRole('button', { name: 'Remove Attachment' });
    fireEvent.click(remove[0]!);
    await waitFor(() =>
      expect(ctl.remove).toHaveBeenCalledWith({
        expenseId: 'e1',
        attachmentId: 'a1',
        storagePath: 'e1/a1.jpg',
      }),
    );
    ctl.remove = vi.fn(async () => {
      throw new Error('denied');
    });
    fireEvent.click((await screen.findAllByRole('button', { name: 'Remove Attachment' }))[0]!);
    expect(await screen.findByText('Could not remove that receipt.')).toBeTruthy();
  });
});
