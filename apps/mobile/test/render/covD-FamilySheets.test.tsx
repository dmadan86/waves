// @vitest-environment happy-dom
import { createElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { AddMemberSheet } from '@/components/family/AddMemberSheet';
import {
  DependentSheet,
  ForDependentSheet,
  RelationshipSheet,
} from '@/components/family/FamilySheets';

import { fakeClock } from './covD-F5-util';
import { mount } from './covD-mount';

vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  Sheet: ({
    children,
    visible,
    title,
  }: {
    children: ReactNode;
    visible: boolean;
    title?: string;
  }) => (visible ? createElement('div', null, title, children) : null),
}));
vi.mock('@/components/FamilyInviteForm', () => ({
  FamilyInviteForm: ({ onAddChild }: { onAddChild: () => void }) =>
    createElement('button', { 'aria-label': 'add-child', onClick: onAddChild }, 'add child'),
}));

describe('Family sheets', () => {
  it('RelationshipSheet picks and clears', async () => {
    const onPick = vi.fn();
    const m = await mount(
      <RelationshipSheet visible title="Who?" value="partner" onPick={onPick} onClose={vi.fn()} />,
    );
    await m.press('Partner');
    expect(onPick).toHaveBeenCalledWith('partner');
    await m.press(/Clear/i);
    expect(onPick).toHaveBeenCalledWith(null);
    await m.unmount();
  });

  it('ForDependentSheet maps nobody to null', async () => {
    const onPick = vi.fn();
    const m = await mount(
      <ForDependentSheet
        visible
        dependents={[{ id: 'k1', name: 'Renny' } as never]}
        value={null}
        onPick={onPick}
        onClose={vi.fn()}
      />,
    );
    await m.press('Renny');
    expect(onPick).toHaveBeenCalledWith('k1');
    const chips = Array.from(m.el.querySelectorAll('[role="button"]')) as HTMLElement[];
    chips[0]!.click();
    expect(onPick).toHaveBeenCalledWith(null);
    await m.unmount();
  });

  it('DependentSheet validates, saves, re-seeds, removes', async () => {
    const tick = fakeClock();
    const onSave = vi.fn();
    const onRemove = vi.fn();
    const props = { onSave, onClose: vi.fn() };
    const m = await mount(<DependentSheet visible dependent={null} {...props} />);
    await m.press(/^Save$/i);
    expect(onSave).not.toHaveBeenCalled();
    expect(m.text().length).toBeGreaterThan(0);
    await m.type(0, 'Mia');
    await m.type(1, '20a1x9');
    await m.press('Daughter');
    tick();
    await m.press(/^Save$/i);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Mia', relationship: 'daughter', birthYear: 2019 }),
    );

    await m.rerender(
      <DependentSheet
        visible
        dependent={{ id: 'k2', name: 'Leo', relationship: 'son', birthYear: 2015 } as never}
        onRemove={onRemove}
        {...props}
      />,
    );
    expect(m.text()).toContain('Leo');
    await m.press(/Remove/i);
    expect(onRemove).toHaveBeenCalled();
    await m.rerender(
      <DependentSheet
        visible
        saving
        dependent={{ id: 'k3', name: 'Ava', relationship: 'daughter', birthYear: null } as never}
        {...props}
      />,
    );
    tick();
    await m.press(/^Save$/i);
    await m.unmount();
    vi.useRealTimers();
  });

  it('AddMemberSheet hands over to add a child', async () => {
    const onClose = vi.fn();
    const onAddChild = vi.fn();
    const m = await mount(
      <AddMemberSheet visible groupId="g1" onAddChild={onAddChild} onClose={onClose} />,
    );
    await m.press('add-child');
    expect(onClose).toHaveBeenCalled();
    expect(onAddChild).toHaveBeenCalled();
    await m.unmount();
  });
});
