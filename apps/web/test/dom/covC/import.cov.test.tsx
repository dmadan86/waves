// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';
import { seedGroup } from '../fixtures';

beforeAll(installDom);

async function open() {
  const Page = (await import('../../../src/app/g/[groupId]/import/page')).default;
  return mount(<Page />);
}

function pick(text: string, name = 'sheet.csv') {
  const input = document.querySelector('input[type=file]') as HTMLInputElement;
  const file = new File([text], name, { type: 'text/csv' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
}

const button = (re: RegExp) =>
  screen.getAllByRole('button').find((b) => re.test(b.textContent ?? '')) as HTMLButtonElement;

describe('import page', () => {
  it('says it could not load when the group read fails', async () => {
    api.handlers.groupRow = () => {
      throw new Error('boom');
    };
    await open();
    expect(await screen.findByText(/couldn.t|could not/i)).toBeTruthy();
  });

  it('refuses an empty file with the file problem', async () => {
    seedGroup();
    await open();
    await screen.findByText('Choose a file');
    pick('');
    expect(await screen.findByText('That file has nothing in it.')).toBeTruthy();
  });

  it('downloads a template', async () => {
    seedGroup();
    const create = vi.fn(() => 'blob:x');
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    await open();
    fireEvent.click(await screen.findByText('Download a template'));
    expect(create).toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith('blob:x');
  });

  it('walks a plain sheet through columns, people, review and the write', async () => {
    seedGroup();
    api.handlers['rpc:waves_import_into_group'] = () => ({
      data: { totals: { expenses: 2, settlements: 0, ghosts: 1 } },
      error: null,
    });
    await open();
    await screen.findByText('Choose a file');
    pick(
      'Date,Description,Amount,Paid by,Notes\n2026-02-01,Lunch,300,Ana,x\n2026-02-02,Cab,120,Dee,y\n',
    );
    expect(await screen.findByText('Check the columns')).toBeTruthy();
    // Mark the notes column as ignore and back, then go on.
    const selects = document.querySelectorAll('select');
    fireEvent.change(selects[selects.length - 1]!, { target: { value: 'category' } });
    fireEvent.click(button(/^Next$/));
    expect(await screen.findByText('Who is who')).toBeTruthy();
    // Dee is unknown: map them to a new person; Next stays disabled until then.
    const next = button(/^Next$/);
    const people = [...document.querySelectorAll('select')];
    for (const select of people) {
      if ((select as HTMLSelectElement).value === '') {
        const ghostOption = [...select.querySelectorAll('option')].find((o) =>
          /new person/i.test(o.textContent ?? ''),
        );
        fireEvent.change(select, { target: { value: ghostOption!.value } });
      }
    }
    await waitFor(() => expect(next.disabled).toBe(false));
    fireEvent.click(next);
    expect(await screen.findByText('Review the rows')).toBeTruthy();
    expect(document.body.textContent).toMatch(/2 rows will be imported/);
    // Untick one row, then tick it back.
    const box = screen.getByRole('checkbox', { name: 'Cab' });
    fireEvent.click(box);
    await waitFor(() => expect(document.body.textContent).toMatch(/1 rows will be imported/));
    fireEvent.click(box);
    fireEvent.click(button(/^Import 2 rows$/));
    expect(await screen.findByText('Imported')).toBeTruthy();
    expect(document.body.textContent).toMatch(/2 expenses, 0 payments and 1 new people/);
    const call = api.calls.find((c) => c.path === 'rpc:waves_import_into_group')!;
    expect(JSON.stringify(call.args)).toContain('Lunch');
  });

  it('shows the write error and stays on review, then goes back', async () => {
    seedGroup();
    api.handlers['rpc:waves_import_into_group'] = () => ({
      data: null,
      error: { message: 'nope' },
    });
    await open();
    await screen.findByText('Choose a file');
    pick('Date,Description,Amount,Paid by\n2026-02-01,Lunch,300,Ana\n');
    await screen.findByText('Check the columns');
    fireEvent.click(button(/^Next$/));
    await screen.findByText('Who is who');
    fireEvent.click(button(/^Next$/));
    await screen.findByText('Review the rows');
    fireEvent.click(button(/^Import 1 rows$/));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('Review the rows')).toBeTruthy();
    fireEvent.click(button(/^Back$/));
    expect(await screen.findByText('Who is who')).toBeTruthy();
    fireEvent.click(button(/^Back$/));
    expect(await screen.findByText('Check the columns')).toBeTruthy();
    fireEvent.click(button(/^Back$/));
    expect(await screen.findByText('Choose a file')).toBeTruthy();
  });

  it('blocks a sheet with no amount column until one is marked', async () => {
    seedGroup();
    await open();
    await screen.findByText('Choose a file');
    pick('Foo,Bar\nLunch,300\n');
    await screen.findByText('Check the columns');
    expect(screen.getByText(/Mark the amount column/)).toBeTruthy();
    expect(button(/^Next$/).disabled).toBe(true);
  });

  it('reads a person-column sheet', async () => {
    seedGroup();
    await open();
    await screen.findByText('Choose a file');
    pick('Date,Description,Ana,Bo\n2026-02-01,Lunch,100,-100\n');
    await screen.findByText(/Check the columns|Who is who/);
    expect(document.body.textContent).toMatch(/Check the columns|Who is who/);
  });
});
