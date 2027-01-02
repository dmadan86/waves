// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';
import { MEMBERS } from '../fixtures';

const palette = { data: vi.fn() };

beforeAll(async () => {
  await installDom();
  vi.doMock('@/lib/paletteData', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    paletteData: (...a: unknown[]) => palette.data(...a),
  }));
});

describe('CommandPalette', () => {
  const DATA = {
    groups: [
      { id: 'g1', name: 'Goa trip', emoji: '🏖️' },
      { id: 'g2', name: 'Flat', emoji: null },
    ],
    people: [{ key: 'k1', name: 'Bo', groupId: 'g1', memberId: 'm2' }],
    expenses: [
      { id: 'e1', name: 'Dinner at Zeta', groupId: 'g1', groupName: 'Goa trip' },
      { id: 'e2', name: 'Loose bill', groupId: 'g2', groupName: null },
    ],
  };
  async function open(onClose = vi.fn()) {
    const { CommandPalette } = await import('../../../src/components/CommandPalette');
    mount(<CommandPalette open onClose={onClose} profileId="p1" />);
    return onClose;
  }

  it('lists groups, people and expenses, and opens one with Enter', async () => {
    palette.data.mockResolvedValue(DATA);
    const onClose = await open();
    expect(await screen.findByText('🏖️ Goa trip')).toBeTruthy();
    expect(screen.getByText('in Goa trip')).toBeTruthy();
    expect(screen.getByText('People')).toBeTruthy();
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'dinner' } });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(api.router.push).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(api.router.push).toHaveBeenCalledWith('/g/g1/expense/e1');
    expect(onClose).toHaveBeenCalled();
  });

  it('moves with the mouse and clicks a person, and says when nothing matches', async () => {
    palette.data.mockResolvedValue(DATA);
    await open();
    const bo = await screen.findByText('Bo');
    const option = bo.closest('[role="option"]')!;
    fireEvent.mouseMove(option);
    expect(option.getAttribute('aria-selected')).toBe('true');
    fireEvent.click(option);
    expect(api.router.push).toHaveBeenCalledWith('/g/g1/member/m2');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'zzzzqqq' } });
    expect(screen.getByText(/Nothing matches/)).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowDown' });
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
    expect(api.router.push).toHaveBeenCalledTimes(1);
  });

  it('keeps the static actions when the data fails', async () => {
    palette.data.mockRejectedValue(new Error('x'));
    await open();
    await waitFor(() => expect(palette.data).toHaveBeenCalled());
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'nothing-like-this' } });
    expect(await screen.findByText(/Nothing matches/)).toBeTruthy();
  });

  it('closes the shortcuts sheet', async () => {
    const { ShortcutsSheet } = await import('../../../src/components/CommandPalette');
    const onClose = vi.fn();
    mount(<ShortcutsSheet open onClose={onClose} />);
    expect(screen.getAllByText('A').length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]!);
    expect(onClose).toHaveBeenCalled();
  });
});

describe('PlanShare', () => {
  const LINES = [{ text: 'Bo pays Ana', amount: '₹100' }];
  function stubCanvas(blob: Blob | null) {
    const ctx = new Proxy({}, { get: () => () => {}, set: () => true });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
    Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', {
      configurable: true,
      value(cb: (b: Blob | null) => void) {
        cb(blob);
      },
    });
  }
  async function open() {
    const { PlanShare } = await import('../../../src/components/PlanShare');
    mount(<PlanShare title="Goa plan" lines={LINES} />);
  }

  it('shares the picture as a file where the browser can', async () => {
    stubCanvas(new Blob(['png'], { type: 'image/png' }));
    const share = vi.fn(async () => {});
    Object.assign(navigator, { canShare: () => true, share });
    await open();
    fireEvent.click(screen.getByText('Share as picture'));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect((share.mock.calls[0] as unknown as [{ title: string }])[0].title).toBe('Goa plan');
  });

  it('downloads it otherwise, and ignores a closed share sheet', async () => {
    stubCanvas(new Blob(['png'], { type: 'image/png' }));
    Object.assign(navigator, { canShare: () => false });
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await open();
    fireEvent.click(screen.getByText('Share as picture'));
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');

    Object.assign(navigator, {
      canShare: () => true,
      share: async () => {
        throw Object.assign(new Error('closed'), { name: 'AbortError' });
      },
    });
    fireEvent.click(screen.getByText('Share as picture'));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says so when no picture can be made', async () => {
    stubCanvas(null);
    await open();
    fireEvent.click(screen.getByText('Share as picture'));
    expect((await screen.findByRole('alert')).textContent).toBe('Could not make the picture.');
  });
});

describe('FamiliesEditor', () => {
  const members = [...MEMBERS, { ...MEMBERS[2], id: 'm4', ghost_name: 'Dee' }] as never[];
  type Units = Record<string, { name: string; members: string[]; head?: string }> | null;

  function Harness({ start, canEdit = true }: { start: Units; canEdit?: boolean }) {
    const [units, setUnits] = useState<Units>(start);
    return (
      <>
        <FamiliesEditorRef
          units={units}
          members={members}
          canEdit={canEdit}
          busy={false}
          onChange={(next: Units) => setUnits(next)}
        />
        <pre data-testid="units">{JSON.stringify(units)}</pre>
      </>
    );
  }
  let FamiliesEditorRef: (p: Record<string, unknown>) => React.ReactElement;
  const units = () => JSON.parse(screen.getByTestId('units').textContent!) as Units;

  it('creates a family from people on their own', async () => {
    FamiliesEditorRef = (await import('../../../src/components/FamiliesEditor'))
      .FamiliesEditor as never;
    mount(<Harness start={null} />);
    fireEvent.click(screen.getByText('New subgroup'));
    const create = screen.getByText('Create subgroup') as HTMLButtonElement;
    expect(create.disabled).toBe(true);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: ' Sharmas ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Bo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dee' }));
    fireEvent.click(create);
    const made = Object.values(units()!)[0]!;
    expect(made).toEqual({ name: 'Sharmas', members: ['m2', 'm4'], head: 'm2' });
    fireEvent.click(screen.getByText('New subgroup'));
    fireEvent.click(screen.getByText('Cancel'));
    expect(screen.queryByText('Create subgroup')).toBeNull();
  });

  it('renames, changes head, moves people, and deletes a family', async () => {
    FamiliesEditorRef = (await import('../../../src/components/FamiliesEditor'))
      .FamiliesEditor as never;
    mount(<Harness start={{ f1: { name: 'Sharmas', members: ['m1', 'm2'], head: 'm1' } }} />);
    expect(screen.getByText('Settles for the subgroup')).toBeTruthy();
    expect(screen.getAllByText('On their own').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText('Rename'));
    fireEvent.change(screen.getByLabelText('Subgroup name'), { target: { value: ' Vermas ' } });
    fireEvent.click(screen.getByText('Save'));
    expect(units()!.f1!.name).toBe('Vermas');

    fireEvent.click(screen.getByText('Make them settle for the subgroup'));
    expect(units()!.f1!.head).toBe('m2');

    fireEvent.change(screen.getByRole('combobox', { name: 'Cy' }), { target: { value: 'f1' } });
    expect(units()!.f1!.members).toContain('m3');
    fireEvent.change(screen.getByRole('combobox', { name: 'Cy' }), { target: { value: '' } });
    expect(units()!.f1!.members).not.toContain('m3');

    vi.stubGlobal('confirm', () => false);
    fireEvent.click(screen.getByText('Delete subgroup'));
    expect(units()!.f1).toBeTruthy();
    vi.stubGlobal('confirm', () => true);
    fireEvent.click(screen.getByText('Delete subgroup'));
    expect(units()?.f1).toBeUndefined();
  });

  it('is read-only for a non-admin', async () => {
    FamiliesEditorRef = (await import('../../../src/components/FamiliesEditor'))
      .FamiliesEditor as never;
    mount(<Harness canEdit={false} start={{ f1: { name: 'Sharmas', members: ['m1', 'm2'] } }} />);
    expect(screen.getByText('Only an admin can change subgroups.')).toBeTruthy();
    expect(screen.queryByText('Rename')).toBeNull();
    expect(screen.queryAllByRole('combobox')).toHaveLength(0);
  });
});
