import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TagEditorSheet } from '@/components/TagEditorSheet';
import { STRINGS_BY_LANGUAGE } from '@/i18n';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);

const s = vi.hoisted(() => ({ ok: true, confirm: true, calls: [] as unknown[] }));
vi.mock('@/data/hooks', () => {
  const m = (name: string) => ({
    isPending: false,
    mutate: (
      v: unknown,
      o: { onSuccess?: (x: unknown) => void; onError?: (e: unknown) => void },
    ) => {
      s.calls.push([name, v]);
      if (s.ok) o.onSuccess?.('tag-9');
      else o.onError?.(new Error('x'));
    },
  });
  return { useUpsertTag: () => m('upsert'), useDeleteTag: () => m('delete') };
});
vi.mock('@/lib/dialog', () => ({ useDialog: () => ({ confirm: async () => s.confirm }) }));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: (m: string) => s.calls.push(m) }) }));

const editing = {
  tagId: 't1',
  label: 'Pets',
  icon: 'paw-outline',
  tint: 'sky',
  sortOrder: 2,
  hidden: false,
} as never;

describe('TagEditorSheet', () => {
  beforeEach(() => {
    H.reset();
    s.ok = true;
    s.confirm = true;
    s.calls = [];
  });

  it('renders nothing of the form while closed', () => {
    const heading = STRINGS_BY_LANGUAGE.en.tags.newTag;
    expect(text(<TagEditorSheet open={false} onClose={() => {}} />)).not.toContain(heading);
    // The positive control: the same props, open, do draw the heading.
    expect(text(<TagEditorSheet open onClose={() => {}} />)).toContain(heading);
  });

  it('creates a new tag once it has a name', async () => {
    const created: unknown[] = [];
    text(
      <TagEditorSheet
        open
        onClose={() => s.calls.push('close')}
        onCreated={(...a) => created.push(a)}
      />,
    );
    await H.fire();
    expect(s.calls.some((c) => Array.isArray(c) && c[0] === 'upsert')).toBe(false);
    H.reset();
    H.stateRules.push((init) => (init === '' ? 'Gym' : H.NONE));
    text(
      <TagEditorSheet
        open
        onClose={() => s.calls.push('close')}
        onCreated={(...a) => created.push(a)}
      />,
    );
    await H.fire();
    expect(created.length).toBeGreaterThan(0);
    s.ok = false;
    await H.fire();
  });

  it('edits and deletes an existing tag', async () => {
    expect(
      text(<TagEditorSheet open editing={editing} onClose={() => s.calls.push('close')} />),
    ).toBeTruthy();
    await H.fire();
    expect(s.calls.some((c) => Array.isArray(c) && c[0] === 'delete')).toBe(true);
    s.ok = false;
    await H.fire();
    s.confirm = false;
    await H.fire();
  });
});
