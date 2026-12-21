// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildCatalog, SyncTable } from '@waves/core';

import {
  builtinCategoryLabel,
  CategoryBadge,
  CategoryChoices,
  CategoryPicker,
  CategoryRow,
  CategorySheet,
} from '@/components/Category';
import { cleanup, mount, press } from './covA-dom';

const tags = vi.hoisted(() => ({
  rows: [] as unknown[],
  mirror: { tables: { expenses: {} } as Record<string, Record<string, unknown>> },
}));

vi.mock('@/data/hooks', () => ({
  useCategoryCatalog: (label: (id: string) => string) => ({
    ...buildCatalog(tags.rows as never, label as never),
    loading: false,
  }),
}));
vi.mock('@/sync', () => ({ useSync: () => ({ mirror: tags.mirror }) }));

afterEach(async () => {
  await cleanup();
  tags.rows = [];
  tags.mirror = { tables: { expenses: {} } };
});

const custom = {
  id: 'tag-1',
  builtinId: null,
  label: 'Vet bills',
  icon: 'paw',
  tint: 'sky',
  hidden: false,
  sortOrder: -1,
  axis: 'spend',
};

describe('Category', () => {
  it('draws a badge for built-in, custom, accented and guessed categories', async () => {
    const m = await mount(
      <>
        <CategoryBadge category="food" />
        <CategoryBadge
          category="x"
          meta={{ label: 'X', icon: 'star', tint: 'sky' as never }}
          shape="square"
        />
        <CategoryBadge category={null} accent="#3366CC" description="uber ride" />
        <CategoryBadge category="food" iconOverride="pizza" />
      </>,
    );
    const icons = Array.from(m.el.querySelectorAll('i')).map((i) => i.getAttribute('data-icon'));
    expect(icons).toContain('star');
    expect(icons).toContain('pizza');
    expect(icons.length).toBe(4);
  });

  it('picker lists the catalog, marks the chosen one, and reports a pick', async () => {
    tags.rows = [custom];
    const onChange = vi.fn();
    const onCreate = vi.fn();
    const m = await mount(
      <CategoryPicker value="tag-1" onChange={onChange} onCreate={onCreate} wrap />,
    );
    expect(m.text()).toContain('Vet bills');
    // The chosen chip wears the brand tint; the others the plain surface.
    const bg = (label: string) =>
      (m.el.querySelector(`[aria-label="${label}"]`) as HTMLElement).style.backgroundColor;
    expect(bg('Vet bills')).not.toBe(bg('Travel'));
    await press('Vet bills');
    expect(onChange).toHaveBeenCalledWith('tag-1', {
      label: 'Vet bills',
      icon: 'paw',
      tint: 'sky',
    });
    await press('New tag');
    expect(onCreate).toHaveBeenCalled();
  });

  it('ranks the picker by recent use when the mirror has expenses', async () => {
    tags.mirror = {
      tables: {
        [SyncTable.Expenses]: {
          e1: {
            id: 'e1',
            group_id: 'g',
            deleted_at: null,
            created_at: new Date().toISOString(),
            currentVersion: { category: 'travel' },
          },
          e2: { id: 'e2', group_id: 'g', deleted_at: 'x', currentVersion: { category: 'food' } },
        },
      },
    };
    const onChange = vi.fn();
    const m = await mount(<CategoryPicker value={null} onChange={onChange} />);
    const first = m.el.querySelector('[role="radio"]');
    expect(first?.getAttribute('aria-label')).toBe('Travel');
    await press('Travel');
    expect(onChange).toHaveBeenCalledWith('travel', null);
  });

  it('row shows the catalog label or the resolved fallback', async () => {
    tags.rows = [custom];
    const onPress = vi.fn();
    const m = await mount(
      <>
        <CategoryRow value="tag-1" onPress={onPress} tinted dense />
        <CategoryRow
          value="gone"
          meta={{ label: 'Old tag', icon: 'leaf', tint: 'sky' as never }}
          label="Kind"
          subtitle="sub"
          stacked
        />
      </>,
    );
    expect(m.text()).toContain('Vet bills');
    expect(m.text()).toContain('Old tag');
    expect(m.text()).toContain('Kind');
    expect(m.text()).toContain('What kind of expense');
  });

  it('builtinCategoryLabel prefers the translation for a built-in', () => {
    expect(
      builtinCategoryLabel({ categories: { food: 'Essen' } }, { builtinId: 'food', label: 'Food' }),
    ).toBe('Essen');
    expect(builtinCategoryLabel({ categories: {} }, { builtinId: null, label: 'Mine' })).toBe(
      'Mine',
    );
  });

  it('sheet lists choices with badges and a new-tag row', async () => {
    tags.rows = [custom];
    const onChange = vi.fn();
    const onCreate = vi.fn();
    const m = await mount(
      <CategorySheet value="food" onChange={onChange} onCreate={onCreate} onClose={vi.fn()} />,
    );
    expect(m.text()).toContain('What kind of expense');
    await press('Vet bills');
    expect(onChange).toHaveBeenCalledWith('tag-1', expect.objectContaining({ label: 'Vet bills' }));
    await press('New tag');
    expect(onCreate).toHaveBeenCalled();
  });

  it('choices without a create action pass null meta for a built-in', async () => {
    const onChange = vi.fn();
    const m = await mount(<CategoryChoices value={null} onChange={onChange} />);
    expect(m.text()).not.toContain('New tag');
    await press('Travel');
    expect(onChange).toHaveBeenCalledWith('travel', null);
  });
});
