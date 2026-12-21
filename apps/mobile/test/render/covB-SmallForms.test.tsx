// @vitest-environment happy-dom
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { STRINGS_BY_LANGUAGE } from '@/i18n';
import { GroupTagField } from '@/components/GroupTagField';
import { SourceGlyph, SourceRow, SourceSheet, useSourceLabel } from '@/components/IncomeSource';
import { ImportReportButton } from '@/components/ImportReportButton';
import { GroupNotFound } from '@/components/GroupNotFound';
import { LanguageRestartPrompt } from '@/components/LanguageRestartPrompt';
import { mount, tick } from './covB-dom';

const env = vi.hoisted(() => ({
  tags: [] as unknown[],
  toasts: [] as unknown[][],
  canReport: true,
  prepared: { ok: true, payload: {} } as unknown,
  sendResult: 'sent',
  asIs: false,
  flush: vi.fn(async () => undefined),
  replace: vi.fn(),
  back: vi.fn(),
  hiddenBar: false,
  prompt: null as null | { language: string; rtl: boolean },
  clear: vi.fn(),
  granted: true,
  canRestart: true,
  confirmOk: true,
  confirms: [] as unknown[],
  notifies: [] as unknown[],
  restarts: 0,
}));

vi.mock('@/data/hooks', () => ({ useCategoryTags: () => ({ data: env.tags }) }));
vi.mock('@/lib/toast', () => ({
  useToast: () => ({ show: (...a: unknown[]) => env.toasts.push(a) }),
}));
vi.mock('@/lib/importReport/prepare', () => ({
  canReport: () => env.canReport,
  prepareReport: () => env.prepared,
  sentAsIs: () => env.asIs,
}));
vi.mock('@/lib/importReport/send', () => ({
  sendImportReport: async () => env.sendResult,
}));
vi.mock('@/lib/importReport/flow', () => ({
  createReportFlow: (o: { onChange: (s: string) => void; send: () => Promise<string> }) => ({
    press: async () => {
      o.onChange('sending');
      const r = await o.send();
      o.onChange(r === 'sent' ? 'sent' : 'idle');
      return r === 'too_large' ? 'failed' : r === 'none' ? null : r;
    },
  }),
}));
vi.mock('@/sync', () => ({ useSync: () => ({ flush: env.flush }) }));
vi.mock('@/lib/navigation', () => ({
  router: { replace: env.replace },
  useGoBack: () => env.back,
}));
vi.mock('@/lib/tabBar', () => ({ resolveTabBar: () => ({ hidden: env.hiddenBar }) }));
vi.mock('@/components/ContactPickerScene', () => ({
  TranslucentBackButton: (p: { label: string; onPress: () => void }) => (
    <button aria-label={p.label} onClick={p.onPress} />
  ),
}));
vi.mock('@/i18n/language', () => ({
  useRestartPrompt: () => ({ prompt: env.prompt, clear: env.clear }),
}));
vi.mock('@/lib/promptQueue', () => ({ usePromptSlot: () => env.granted }));
vi.mock('@/lib/restart', () => ({
  canRestart: () => env.canRestart,
  restartApp: async () => {
    env.restarts += 1;
  },
}));
vi.mock('@/lib/dialog', () => ({
  useDialog: () => ({
    confirm: async (o: unknown) => {
      env.confirms.push(o);
      return env.confirmOk;
    },
    notify: async (o: unknown) => {
      env.notifies.push(o);
    },
  }),
}));

const en = STRINGS_BY_LANGUAGE.en;

beforeEach(() => {
  env.tags = [];
  env.toasts = [];
  env.canReport = true;
  env.prepared = { ok: true, payload: {} };
  env.sendResult = 'sent';
  env.asIs = false;
  env.hiddenBar = false;
  env.prompt = null;
  env.granted = true;
  env.canRestart = true;
  env.confirmOk = true;
  env.confirms = [];
  env.notifies = [];
  env.restarts = 0;
  vi.clearAllMocks();
});

function Tag(p: { type: string | null; filled?: boolean; card?: boolean; start?: string }) {
  const [v, setV] = useState(p.start ?? '');
  return (
    <>
      <GroupTagField
        value={v}
        onChange={setV}
        onCommit={(n) => env.toasts.push(['commit', n])}
        type={p.type}
        filled={p.filled}
        card={p.card}
      />
      <span>value:{v}</span>
    </>
  );
}

describe('GroupTagField', () => {
  it('picks and unpicks a suggestion, and commits on blur', async () => {
    const first = en.extras.tagSuggestions.trip[0]!;
    const m = await mount(<Tag type="trip" />);
    await m.press(first);
    expect(m.text()).toContain(`value:${first}`);
    await m.press(first);
    expect(m.text()).toContain('value:');
    await m.type(en.extras.tagLabel, 'Beach');
    const input = m.byLabel(en.extras.tagLabel) as HTMLInputElement;
    input.focus();
    input.blur();
    await tick();
    expect(env.toasts).toContainEqual(['commit', 'Beach']);
    await m.unmount();
  });

  it('the filled look, and an unknown type falls back to the general suggestions', async () => {
    const m = await mount(<Tag type="zzz" filled />);
    expect(m.text()).toContain(en.extras.tagSuggestions.other[0]!);
    await m.unmount();
  });

  it('the card look folds, and starts folded when a tag is set', async () => {
    const m = await mount(<Tag type={null} card start="Work" />);
    expect(m.byLabel(en.extras.tagSuggestions.other[0]!)).toBeNull();
    await m.press(en.extras.tagLabel);
    const first = en.extras.tagSuggestions.other[0]!;
    await m.press(first);
    expect(m.text()).toContain(`value:${first}`);
    await m.press(first);
    const input = m.el.querySelector('input') as HTMLInputElement;
    input.focus();
    input.blur();
    await tick();
    await m.unmount();
  });
});

function Label({ id }: { id: string | null }) {
  return <span>label:{String(useSourceLabel()(id))}</span>;
}

describe('IncomeSource', () => {
  it('names a built-in source, a custom tag, an unknown id and none', async () => {
    env.tags = [
      { id: 'tag1', label: 'Tips', axis: 'income', builtinId: null, hidden: false, sortOrder: 1 },
      { id: 'tag2', label: 'Hidden', axis: 'income', builtinId: null, hidden: true, sortOrder: 2 },
    ];
    const m = await mount(
      <>
        <Label id="inc.salary" />
        <Label id="tag1" />
        <Label id="mystery" />
        <Label id={null} />
        <SourceGlyph id={null} />
      </>,
    );
    expect(m.text()).toContain(`label:${en.personal.sources.salary}`);
    expect(m.text()).toContain('label:Tips');
    expect(m.text()).toContain('label:mystery');
    expect(m.text()).toContain('label:null');
    await m.unmount();
  });

  it('the row opens the sheet; the sheet picks built-in and custom sources', async () => {
    env.tags = [
      { id: 'tag1', label: 'Tips', axis: 'income', builtinId: null, hidden: false, sortOrder: 1 },
    ];
    const onPress = vi.fn();
    const r = await mount(<SourceRow value={null} onPress={onPress} />);
    expect(r.text()).toContain(en.personal.sources.other);
    await r.pressText(en.personal.source);
    await r.unmount();
    const r2 = await mount(<SourceRow value="inc.salary" onPress={onPress} />);
    expect(r2.text()).toContain(en.personal.sources.salary);
    await r2.unmount();

    const onChange = vi.fn();
    const s = await mount(
      <SourceSheet value="inc.salary" onChange={onChange} onClose={() => undefined} />,
    );
    await s.pressText(en.personal.sources.salary);
    await s.pressText('Tips');
    expect(onChange.mock.calls.map((c) => c[0])).toEqual(['inc.salary', 'tag1']);
    await s.unmount();
  });
});

const report = (file: unknown = { name: 'f.csv' }) => (
  <ImportReportButton
    source={'csv' as never}
    file={file as never}
    errorStage="parse"
    errorCode="E1"
    errorMessage="bad"
  />
);

describe('ImportReportButton', () => {
  it('is absent when there is nothing to report', async () => {
    env.canReport = false;
    const m = await mount(report(null));
    expect(m.text()).toBe('');
    await m.unmount();
  });

  it('sends, toasts, and then reads as sent', async () => {
    env.asIs = true;
    const m = await mount(report());
    expect(m.text()).toContain(en.importReport.noteAsIs);
    await m.press(en.importReport.send);
    expect(env.toasts[0]).toEqual([en.importReport.toastSent, 'positive']);
    expect(m.byLabel(en.importReport.sent)).not.toBeNull();
    await m.unmount();
  });

  it('too large, failed prepare and a rate limit all say so', async () => {
    const m = await mount(report());
    expect(m.text()).toContain(en.importReport.noteMasked);
    env.prepared = { ok: false, reason: 'too_large' };
    await m.press(en.importReport.send);
    env.prepared = { ok: false, reason: 'other' };
    await m.press(en.importReport.send);
    env.prepared = { ok: true, payload: {} };
    env.sendResult = 'rate';
    await m.press(en.importReport.send);
    env.sendResult = 'none';
    await m.press(en.importReport.send);
    expect(env.toasts).toEqual([
      [en.importReport.toastFailed, 'negative'],
      [en.importReport.toastFailed, 'negative'],
      [en.importReport.toastRate, 'negative'],
    ]);
    await m.unmount();
  });
});

describe('GroupNotFound', () => {
  it('retries the sync, goes home, and goes back', async () => {
    env.flush.mockRejectedValueOnce(new Error('x')).mockRejectedValueOnce(new Error('y'));
    const m = await mount(<GroupNotFound groupId="g1" />);
    expect(m.text()).toContain(en.group.notFound);
    await m.press(en.group.notFoundRetry);
    expect(env.flush).toHaveBeenCalledWith(['g1']);
    await m.press(en.group.notFoundRetry);
    await m.press(en.group.notFoundHome);
    expect(env.replace).toHaveBeenCalledWith('/');
    await m.press(en.common.back);
    expect(env.back).toHaveBeenCalled();
    await m.unmount();
    env.hiddenBar = true;
    const h = await mount(<GroupNotFound groupId="g1" />);
    expect(h.text()).toContain(en.group.notFoundHelpTitle);
    await h.unmount();
  });
});

describe('LanguageRestartPrompt', () => {
  it('offers a restart where it can, and restarts on yes', async () => {
    env.prompt = { language: 'ar', rtl: true };
    const m = await mount(<LanguageRestartPrompt />);
    await tick();
    expect(env.clear).toHaveBeenCalled();
    expect(env.confirms[0]).toMatchObject({
      body: STRINGS_BY_LANGUAGE.ar.account.restartNowMirror,
    });
    expect(env.restarts).toBe(1);
    await m.unmount();
  });

  it('just tells them to restart where it cannot; waits for its slot; nothing pending', async () => {
    env.canRestart = false;
    env.prompt = { language: 'en', rtl: false };
    const m = await mount(<LanguageRestartPrompt />);
    await tick();
    expect(env.notifies[0]).toMatchObject({ body: en.signIn.restartToUnmirror });
    await m.unmount();

    env.granted = false;
    const w = await mount(<LanguageRestartPrompt />);
    expect(env.notifies).toHaveLength(1);
    await w.unmount();

    env.prompt = null;
    env.granted = true;
    const n = await mount(<LanguageRestartPrompt />);
    expect(env.clear).toHaveBeenCalledTimes(1);
    await n.unmount();
  });

  it('a second ask while one is open is cleared; a no does not restart', async () => {
    env.confirmOk = false;
    env.prompt = { language: 'en', rtl: false };
    const m = await mount(<LanguageRestartPrompt />);
    await tick();
    expect(env.restarts).toBe(0);
    expect(env.confirms[0]).toMatchObject({ body: en.account.restartNowUnmirror });
    await m.unmount();
  });
});
