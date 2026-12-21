// @vitest-environment happy-dom
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { STRINGS_BY_LANGUAGE } from '@/i18n';
import { ImportProgressBanner } from '@/components/ImportProgressBanner';
import { LinkMemberSheet } from '@/components/LinkMemberSheet';
import { flushAll, mount } from './covB-dom';

const env = vi.hoisted(() => ({
  imp: { phase: 'idle' } as Record<string, unknown>,
  reduce: false,
  undoFails: null as unknown,
  undone: [] as string[],
  dismiss: vi.fn(),
  replace: vi.fn(),
  candidates: { data: [] as unknown[], isLoading: false },
  found: null as unknown,
  findFails: null as unknown,
}));

vi.mock('@/lib/importProgress', () => ({
  useImportProgress: () => env.imp,
  dismissImport: env.dismiss,
}));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => env.reduce }));
vi.mock('@/lib/navigation', () => ({ router: { replace: env.replace } }));
vi.mock('@/data/api', () => ({
  undoImport: async (id: string) => {
    env.undone.push(id);
    if (env.undoFails) throw env.undoFails;
  },
  findPerson: async () => {
    if (env.findFails) throw env.findFails;
    return env.found;
  },
}));
vi.mock('@/data/hooks', () => ({ useMemberLinkCandidates: () => env.candidates }));
vi.mock('@/components/ProfileAvatar', () => ({ ProfileAvatar: () => null }));

const en = STRINGS_BY_LANGUAGE.en;

beforeEach(() => {
  env.reduce = false;
  env.undoFails = null;
  env.undone = [];
  env.found = null;
  env.findFails = null;
  env.candidates = { data: [], isLoading: false };
  vi.clearAllMocks();
});

describe('ImportProgressBanner', () => {
  it('renders nothing idle, or for another group', async () => {
    env.imp = { phase: 'idle' };
    const a = await mount(<ImportProgressBanner />);
    expect(a.text()).toBe('');
    env.imp = { phase: 'running', groupName: 'Goa', targetGroupId: 'g2' };
    const b = await mount(<ImportProgressBanner groupId="g1" />);
    expect(b.text()).toBe('');
    await b.unmount();
  });

  it('running names the group, with a real fraction when it knows one', async () => {
    env.imp = { phase: 'running', groupName: 'Goa' };
    const a = await mount(<ImportProgressBanner />);
    expect(a.text()).toContain('Goa');
    env.reduce = true;
    env.imp = { phase: 'running', groupName: 'Goa', progress: { done: 3, total: 10 } };
    const b = await mount(<ImportProgressBanner />);
    expect(b.text()).toContain('3');
    expect(b.text()).toContain('10');
    await b.unmount();
  });

  it('waiting and error offer a dismiss', async () => {
    env.imp = { phase: 'waiting', groupName: 'Goa' };
    const a = await mount(<ImportProgressBanner />);
    expect(a.text()).toContain(en.importLedger.waitingHint);
    await a.press(en.common.close);
    expect(env.dismiss).toHaveBeenCalledTimes(1);
    env.imp = { phase: 'error', error: 'Bad file' };
    const b = await mount(<ImportProgressBanner />);
    expect(b.text()).toContain(en.importLedger.importFailed);
    expect(b.text()).toContain('Bad file');
    await b.unmount();
  });

  it('success on Home opens the group', async () => {
    env.imp = {
      phase: 'success',
      groupName: 'Goa',
      groupId: 'g1',
      summary: { expenses: 4, batchId: 'b1' },
    };
    const m = await mount(<ImportProgressBanner />);
    expect(m.byLabel(en.groupImport.undo)).toBeNull();
    await m.press(/Goa/);
    expect(env.replace).toHaveBeenCalledWith('/group/g1');
    await m.unmount();
  });

  it('success on the group screen can be undone, and says why an undo was refused', async () => {
    env.imp = {
      phase: 'success',
      groupName: 'Goa',
      groupId: 'g1',
      targetGroupId: 'g1',
      summary: { expenses: 2, batchId: 'b1' },
    };
    const m = await mount(<ImportProgressBanner groupId="g1" />);
    await m.press(en.groupImport.undo);
    expect(env.undone).toEqual(['b1']);
    expect(m.byLabel(en.groupImport.undo)).toBeNull();
    await m.unmount();

    env.undoFails = { code: 'IMPORT_EDITED' };
    const r = await mount(<ImportProgressBanner groupId="g1" />);
    await r.press(en.groupImport.undo);
    expect(r.text()).toContain(en.groupImport.undoEdited);
    await r.unmount();
  });
});

const inGroup = [{ profileId: 'p1', name: 'Asha', avatarUrl: null, memberId: 'm1' }];

describe('LinkMemberSheet', () => {
  it('lists group members and people you know, filters by name, and picks', async () => {
    env.candidates = {
      data: [
        { profile_id: 'p1', display_name: 'Asha', avatar_url: null },
        { profile_id: 'p2', display_name: 'Bala', avatar_url: null },
      ],
      isLoading: false,
    };
    const onPick = vi.fn();
    const m = await mount(
      <LinkMemberSheet
        visible
        groupId="g"
        placeholderName="Renny"
        inGroup={inGroup}
        onPick={onPick}
        onClose={() => undefined}
      />,
    );
    await flushAll();
    expect(m.text()).toContain('Renny');
    expect(m.text()).toContain(en.link.peopleYouKnow);
    await m.pressText('Bala');
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ profileId: 'p2' }));
    await m.type(en.link.searchPlaceholder, 'zzz');
    expect(m.text()).toContain(en.link.noMatches);
    await m.unmount();
  });

  it('shows a spinner while candidates load', async () => {
    env.candidates = { data: [], isLoading: true };
    const m = await mount(
      <LinkMemberSheet
        visible
        groupId="g"
        placeholderName="R"
        inGroup={[]}
        onPick={() => undefined}
        onClose={() => undefined}
      />,
    );
    expect(m.text()).not.toContain(en.link.noMatches);
    await m.unmount();
  });

  it('looks up an address: found (in group or not), none, rate limited, error', async () => {
    const onPick = vi.fn();
    const m = await mount(
      <LinkMemberSheet
        visible
        groupId="g"
        placeholderName="R"
        inGroup={inGroup}
        onPick={onPick}
        onClose={() => undefined}
      />,
    );
    await m.type(en.link.searchPlaceholder, 'x@y.com');
    env.found = { profile_id: 'p9', display_name: 'Zed', avatar_url: null };
    await m.press(en.link.lookUp);
    expect(m.text()).toContain('Zed');
    await m.pressText('Zed');
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ profileId: 'p9' }));

    await m.type(en.link.searchPlaceholder, 'x@y.co');
    env.found = { profile_id: 'p1', display_name: 'Asha', avatar_url: null };
    await m.press(en.link.lookUp);
    expect(m.text()).toContain(en.link.inThisGroup);

    await m.type(en.link.searchPlaceholder, '9876543210');
    env.found = null;
    await m.press(en.link.lookUp);
    expect(m.text()).toContain(en.link.notFound);

    await m.type(en.link.searchPlaceholder, '98765432100');
    env.findFails = new Error('LOOKUP_RATE_LIMIT');
    await m.press(en.link.lookUp);
    expect(m.text()).toContain(en.person.findRateLimited);

    await m.type(en.link.searchPlaceholder, '98765432101');
    env.findFails = 'weird';
    await m.press(en.link.lookUp);
    await act(async () => undefined);
    expect(m.byLabel(en.link.lookUp)).toBeNull();
    // The rejection leaves "searching" for the generic error, not a spinner.
    expect(m.text()).toContain(en.loadError);
    await m.unmount();
  });

  it('resets when closed and reopened', async () => {
    const props = {
      groupId: 'g',
      placeholderName: 'R',
      inGroup,
      onPick: () => undefined,
      onClose: () => undefined,
    };
    const m = await mount(<LinkMemberSheet visible {...props} />);
    await m.type(en.link.searchPlaceholder, 'zzz');
    expect(m.text()).not.toContain('Asha');
    await m.rerender(<LinkMemberSheet visible={false} {...props} />);
    await m.rerender(<LinkMemberSheet visible {...props} />);
    expect(m.text()).toContain('Asha');
    await m.unmount();
  });
});
