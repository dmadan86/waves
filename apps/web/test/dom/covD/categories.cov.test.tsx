// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';
import { seedGroup } from '../fixtures';

beforeAll(installDom);

const TAG = {
  id: 't1',
  owner_user_id: 'p1',
  builtin_id: null,
  label: 'Client dinner',
  icon: null,
  tint: 'rose',
  sort_order: 50,
  hidden: false,
};

async function open() {
  const Page = (await import('../../../src/app/settings/categories/page')).default;
  return mount(<Page />);
}
const writes = () => api.calls.filter((c) => c.path === 'upsertCategoryTag');
const byText = (re: RegExp) =>
  screen.getAllByRole('button').filter((b) => re.test(b.textContent ?? ''));

describe('categories settings', () => {
  it('says so when the list cannot load', async () => {
    seedGroup();
    api.handlers.categoryTags = () => {
      throw new Error('boom');
    };
    await open();
    await waitFor(() => expect(document.querySelector('.error')).toBeTruthy());
  });

  it('shows the empty prompt, refuses a blank name, and creates a tag', async () => {
    seedGroup();
    api.handlers.categoryTags = () => [];
    api.handlers.upsertCategoryTag = () => ({});
    await open();
    expect(await screen.findByText(/No tags of your own yet/)).toBeTruthy();
    fireEvent.click(byText(/^New tag$/)[0]!);
    fireEvent.click(screen.getByText('Save tag'));
    expect(await screen.findByText('Give the tag a name.')).toBeTruthy();
    expect(writes()).toHaveLength(0);
    fireEvent.change(screen.getByPlaceholderText('e.g. Client dinner'), {
      target: { value: '  Gym  ' },
    });
    const radios = screen.getAllByRole('radio');
    fireEvent.click(radios[radios.length - 1]!);
    expect(radios[radios.length - 1]!.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByText('Save tag'));
    await waitFor(() => expect(writes()).toHaveLength(1));
    const arg = writes()[0]!.args[0] as Record<string, unknown>;
    expect(arg.label).toBe('Gym');
    expect(arg.builtinId).toBeNull();
    await waitFor(() => expect(screen.queryByText('Save tag')).toBeNull());
  });

  it('cancels the editor without writing', async () => {
    seedGroup();
    api.handlers.categoryTags = () => [];
    await open();
    fireEvent.click((await screen.findAllByText('New tag'))[0]!);
    fireEvent.click(screen.getByText('Cancel'));
    expect(screen.queryByText('Save tag')).toBeNull();
    expect(writes()).toHaveLength(0);
  });

  it('edits, hides, moves, and deletes a custom tag', async () => {
    seedGroup();
    api.handlers.categoryTags = () => [TAG];
    api.handlers.upsertCategoryTag = () => ({});
    api.handlers.deleteCategoryTag = () => ({});
    await open();
    await screen.findByText('Client dinner');
    fireEvent.click(byText(/^Edit tag$/)[0]!);
    const input = screen.getByDisplayValue('Client dinner');
    fireEvent.change(input, { target: { value: 'Client lunch' } });
    fireEvent.click(screen.getByText('Save tag'));
    await waitFor(() => expect(writes()).toHaveLength(1));
    const edited = writes()[0]!.args[0] as Record<string, unknown>;
    expect(edited).toMatchObject({ id: 't1', label: 'Client lunch', sortOrder: 50 });

    fireEvent.click(byText(/^Hide$/)[0]!);
    await waitFor(() => expect(writes().length).toBeGreaterThanOrEqual(2));
    expect(JSON.stringify(writes().map((w) => w.args))).toContain('"hidden":true');

    const before = writes().length;
    const down = screen
      .getAllByLabelText(/Move down/)
      .find((b) => !(b as HTMLButtonElement).disabled)!;
    fireEvent.click(down);
    await waitFor(() => expect(writes().length).toBeGreaterThan(before));
    const mid = writes().length;
    const up = screen.getAllByLabelText(/Move up/).find((b) => !(b as HTMLButtonElement).disabled)!;
    fireEvent.click(up);
    await waitFor(() => expect(writes().length).toBeGreaterThan(mid));

    vi.stubGlobal('confirm', () => false);
    fireEvent.click(byText(/^Delete$/)[0]!);
    expect(api.calls.some((c) => c.path === 'deleteCategoryTag')).toBe(false);
    vi.stubGlobal('confirm', () => true);
    fireEvent.click(byText(/^Delete$/)[0]!);
    await waitFor(() =>
      expect(api.calls.find((c) => c.path === 'deleteCategoryTag')?.args[0]).toBe('t1'),
    );
  });

  it('shows a hidden built-in and reports failed writes and deletes', async () => {
    seedGroup();
    api.handlers.categoryTags = () => [
      TAG,
      {
        ...TAG,
        id: 'o1',
        builtin_id: 'food',
        label: null,
        tint: null,
        sort_order: 1,
        hidden: true,
      },
    ];
    api.handlers.upsertCategoryTag = () => {
      throw new Error('nope');
    };
    api.handlers.deleteCategoryTag = () => {
      throw new Error('nope');
    };
    await open();
    expect(await screen.findByText('Hidden')).toBeTruthy();
    fireEvent.click(byText(/^Show$/)[0]!);
    await waitFor(() => expect(document.querySelector('.error')).toBeTruthy());
    vi.stubGlobal('confirm', () => true);
    fireEvent.click(byText(/^Delete$/)[0]!);
    await waitFor(() => expect(api.calls.some((c) => c.path === 'deleteCategoryTag')).toBe(true));
    expect(document.querySelector('.error')).toBeTruthy();
  });
});
