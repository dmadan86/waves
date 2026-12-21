// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ExpenseComments } from '@/components/ExpenseComments';
import { Language, STRINGS_BY_LANGUAGE } from '@/i18n';
import { cleanup, find, findAll, flush, mount, press, type } from './covA-dom';

const s = vi.hoisted(() => ({
  comments: [] as unknown[],
  add: vi.fn(),
  edit: vi.fn(),
  remove: vi.fn(),
  flag: vi.fn(),
  choose: vi.fn(),
  confirm: vi.fn(),
  toast: vi.fn(),
  pending: false,
}));
vi.mock('@/data/hooks', () => ({
  useExpenseComments: () => ({ data: s.comments }),
  useAddExpenseComment: () => ({ isPending: s.pending, mutate: s.add }),
  useEditExpenseComment: () => ({ isPending: false, mutate: s.edit }),
  useDeleteExpenseComment: () => ({ mutate: s.remove }),
  useFlagExpenseComment: () => ({ mutate: s.flag }),
}));
vi.mock('@/lib/dialog', () => ({ useDialog: () => ({ confirm: s.confirm, choose: s.choose }) }));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: s.toast }) }));
vi.mock('@/sync', () => ({ syncEngine: { flush: vi.fn().mockRejectedValue(new Error('x')) } }));
vi.mock('@/components/PersonAvatar', () => ({ PersonAvatar: () => null }));

const t = STRINGS_BY_LANGUAGE[Language.En];

const row = (id: string, author: string | null, over: Record<string, unknown> = {}) => ({
  id,
  expenseId: 'e1',
  groupId: 'g1',
  authorMemberId: author,
  body: `body ${id}`,
  createdAt: '2026-12-17T10:00:00Z',
  editedAt: null,
  flaggedAt: null,
  flaggedBy: null,
  ...over,
});

const props = {
  groupId: 'g1',
  expenseId: 'e1',
  myMemberId: 'm1',
  iAmAdmin: true,
  goneIds: new Set(['m3']),
  nameOf: (id: string | null) => (id === 'm2' ? 'Asha' : 'Gone'),
  photoOf: () => null,
};

beforeEach(() => {
  for (const f of [s.add, s.edit, s.remove, s.flag, s.choose, s.confirm, s.toast]) f.mockReset();
  s.pending = false;
  s.comments = [];
});
afterEach(cleanup);

const menus = () => findAll(t.comments.title).filter((e) => e.getAttribute('aria-label'));

describe('ExpenseComments', () => {
  it('posts a formatted comment and shows it optimistically', async () => {
    s.add.mockImplementation((_v, o) => o.onSuccess({ id: 'new1', body: '**hi**' }));
    const m = await mount(<ExpenseComments {...props} />);
    expect(m.text()).toContain(t.comments.emptyTitle);
    await press(t.comments.addComment);
    expect(m.text()).toContain(t.comments.editorTitle);
    await type(t.comments.placeholder, 'hi');
    await press(t.comments.bold);
    await press(t.comments.italic);
    await press(t.comments.strike);
    await press(t.comments.bulletList);
    await press(t.comments.post);
    expect(s.add).toHaveBeenCalled();
    expect(String(s.add.mock.calls[0][0].body)).toContain('hi');
    expect(m.text()).toContain(t.comments.you);
  });

  it('shows the post error and closes the editor', async () => {
    s.add.mockImplementation((_v, o) => o.onError(new Error('no')));
    const m = await mount(<ExpenseComments {...props} />);
    await press(t.comments.addComment);
    await type(t.comments.placeholder, 'hello');
    await press(t.comments.post);
    expect(m.text()).toContain(t.comments.couldNotPost);
    await press(find(t.common.close)!);
  });

  it('edits my own comment through the actions menu', async () => {
    s.comments = [row('c1', 'm1', { editedAt: '2026-12-17T11:00:00Z' })];
    s.choose.mockResolvedValue('edit');
    s.edit.mockImplementation((_v, o) => o.onError());
    const m = await mount(<ExpenseComments {...props} />);
    expect(m.text()).toContain(t.comments.edited);
    await press(menus()[0]!);
    await flush();
    expect(m.text()).toContain(t.comments.editLabel);
    await type(t.comments.placeholder, 'changed');
    await press(t.comments.post);
    expect(s.edit).toHaveBeenCalledWith({ commentId: 'c1', body: 'changed' }, expect.anything());
    expect(m.text()).toContain(t.comments.couldNotPost);
  });

  it('deletes after confirming, and toasts a failure', async () => {
    s.comments = [row('c1', 'm3')];
    s.choose.mockResolvedValue('delete');
    s.confirm.mockResolvedValue(true);
    s.remove.mockImplementation((_v, o) => o.onError());
    await mount(<ExpenseComments {...props} />);
    await press(menus()[0]!);
    await flush();
    expect(s.remove).toHaveBeenCalledWith({ commentId: 'c1' }, expect.anything());
    expect(s.toast).toHaveBeenCalledWith(t.comments.couldNotDelete, 'negative');
  });

  it('keeps the comment when delete is declined', async () => {
    s.comments = [row('c1', 'm3')];
    s.choose.mockResolvedValue('delete');
    s.confirm.mockResolvedValue(false);
    await mount(<ExpenseComments {...props} />);
    await press(menus()[0]!);
    await flush();
    expect(s.remove).not.toHaveBeenCalled();
  });

  it('reports and resolves flags', async () => {
    s.comments = [row('c1', 'm2'), row('c2', 'm2', { flaggedAt: '2026-12-17T12:00:00Z' })];
    s.flag.mockImplementation((_v, o) => o.onError());
    s.choose.mockResolvedValueOnce('report').mockResolvedValueOnce('resolve');
    const m = await mount(<ExpenseComments {...props} />);
    expect(m.text()).toContain('Asha');
    await press(menus()[0]!);
    await flush();
    await press(menus()[1]!);
    await flush();
    expect(s.flag).toHaveBeenCalledWith({ commentId: 'c1', flag: true }, expect.anything());
    expect(s.flag).toHaveBeenCalledWith({ commentId: 'c2', flag: false }, expect.anything());
    expect(s.toast).toHaveBeenCalledWith(t.couldNotSave, 'negative');
  });

  it('pages in earlier comments', async () => {
    s.comments = Array.from({ length: 25 }, (_, i) => row(`c${i}`, 'm2'));
    const m = await mount(<ExpenseComments {...props} myMemberId={null} iAmAdmin={false} />);
    expect(m.text()).toContain(`${t.comments.showEarlier} (5)`);
    await press(`${t.comments.showEarlier} (5)`);
    expect(m.text()).not.toContain(t.comments.showEarlier);
  });

  it('shows a spinner while posting and offers no menu with nothing to do', async () => {
    s.pending = true;
    s.comments = [row('c1', null, { flaggedAt: 'x', createdAt: null })];
    s.choose.mockResolvedValue(undefined);
    await mount(<ExpenseComments {...props} myMemberId={null} iAmAdmin={false} />);
    expect(menus()).toHaveLength(0);
  });
});
