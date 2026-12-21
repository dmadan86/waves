import { beforeEach, describe, expect, it, vi } from 'vitest';

import { VoiceAddedStrip } from '@/components/VoiceAddedStrip';
import { VoiceClarifyCard } from '@/components/VoiceClarifyCard';
import { VoiceConsentSheet } from '@/components/VoiceConsentSheet';
import { VoiceMicOrb } from '@/components/VoiceMicOrb';
import { VoiceTypedAnswer } from '@/components/VoiceTypedAnswer';
import * as H from './covC-harness';
import { html, text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);
vi.mock('react-native-gesture-handler', async () =>
  (await import('./covC-harness')).gestureModule(await vi.importActual('react')),
);

const nav = vi.hoisted(() => ({
  push: vi.fn(),
  seen: vi.fn(),
  ids: [] as string[],
  count: 0,
  /** Focus-effect cleanups, kept for a simulated blur instead of run on render. */
  blur: [] as (() => void)[],
}));
vi.mock('@/lib/navigation', () => ({ router: { push: nav.push, back: vi.fn() } }));
vi.mock('expo-router', () => ({
  useFocusEffect: (fn: () => (() => void) | void) => {
    const c = fn();
    if (typeof c === 'function') nav.blur.push(c);
  },
  useRouter: () => ({ push: nav.push }),
}));
vi.mock('@/lib/voiceSpaceStore', () => ({
  markVoiceSeen: nav.seen,
  useVoiceAdded: () => ({ newIds: () => nav.ids }),
  useVoiceNewCount: () => () => nav.count,
}));

describe('VoiceMicOrb', () => {
  beforeEach(() => H.reset());
  it('draws the full orb, the spinning arc while working, and a bare disc', async () => {
    expect(html(<VoiceMicOrb />)).toContain('mic-outline');
    expect(html(<VoiceMicOrb working size={120} />)).toContain('mic-outline');
    expect(html(<VoiceMicOrb bare working />)).toContain('mic-outline');
    expect(await H.runEffects()).toBeGreaterThan(0);
  });
});

describe('VoiceClarifyCard', () => {
  beforeEach(() => H.reset());
  const options = [
    { label: 'Goa trip', answer: 'goa', kind: 'group' },
    { label: 'Lunch', answer: 'lunch', kind: 'expense', detail: '₹450' },
  ] as never;
  const many = Array.from({ length: 8 }, (_, i) => ({
    label: `Group ${i}`,
    answer: `g${i}`,
    detail: i % 2 ? 'trip' : undefined,
    icon: 'people',
  })) as never;

  it('offers the question chips and an other-group opener', async () => {
    const onPick = vi.fn();
    const out = text(
      <VoiceClarifyCard
        question="Which group?"
        options={options}
        moreChoices={many}
        onPick={onPick}
      />,
    );
    expect(out).toContain('Which group?');
    expect(out).toContain('Goa trip');
    await H.fire();
  });

  it('lists and searches other groups while browsing, with a no-match line', async () => {
    H.stateRules.push((init) => (init === false ? true : H.NONE));
    const onPick = vi.fn();
    const out = text(
      <VoiceClarifyCard question="Which?" options={[]} moreChoices={many} onPick={onPick} />,
    );
    expect(out).toContain('Group 3');
    await H.fire();
    expect(onPick).toHaveBeenCalled();
    H.reset();
    H.stateRules.push((init) => (init === false ? true : init === '' ? 'zzzz' : H.NONE));
    expect(
      text(<VoiceClarifyCard question="Which?" options={[]} moreChoices={many} onPick={onPick} />),
    ).not.toContain('Group 3');
  });
});

describe('VoiceAddedStrip', () => {
  beforeEach(() => {
    H.reset();
    nav.push.mockReset();
    nav.seen.mockReset();
    nav.blur.length = 0;
  });
  it('hides with nothing new', () => {
    nav.count = 0;
    expect(html(<VoiceAddedStrip groupId="g" />)).toBe(html(<></>));
  });
  it('counts new voice entries and opens the only one', async () => {
    nav.count = 3;
    expect(text(<VoiceAddedStrip groupId="g" />)).toMatch(/3/);
    nav.ids = ['e1'];
    expect(html(<VoiceAddedStrip groupId="g" live={new Set(['e1'])} />)).toContain(
      'chevron-forward',
    );
    expect(nav.seen).not.toHaveBeenCalled();
    await H.fire();
    expect(nav.push).toHaveBeenCalledWith('/group/g/expense/e1');
    // The press itself marks the group seen, not the blur cleanup.
    expect(nav.seen).toHaveBeenCalledWith('g');
  });
  it('marks the group seen on blur', () => {
    nav.count = 3;
    html(<VoiceAddedStrip groupId="g" />);
    expect(nav.seen).not.toHaveBeenCalled();
    for (const c of nav.blur) c();
    expect(nav.seen).toHaveBeenCalledWith('g');
  });
});

describe('VoiceConsentSheet', () => {
  beforeEach(() => H.reset());
  it('explains voice processing and routes each choice', async () => {
    const onAllow = vi.fn();
    const onNotNow = vi.fn();
    const out = text(<VoiceConsentSheet visible onAllow={onAllow} onNotNow={onNotNow} />);
    expect(out.length).toBeGreaterThan(20);
    html(<VoiceConsentSheet visible onAllow={onAllow} onNotNow={onNotNow} />, 'dark');
    await H.fire();
    expect(onAllow).toHaveBeenCalled();
    expect(onNotNow).toHaveBeenCalled();
    expect(nav.push).toHaveBeenCalledWith('/settings/privacy');
  });
});

describe('VoiceTypedAnswer', () => {
  beforeEach(() => H.reset());
  it('sends typed text only once there is some, and switches back to voice', async () => {
    const onSubmit = vi.fn();
    const onVoice = vi.fn();
    text(<VoiceTypedAnswer onSubmit={onSubmit} onVoice={onVoice} />);
    await H.fire();
    expect(onVoice).toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
    H.reset();
    H.stateRules.push((init) => (init === '' ? 'taxi 300' : H.NONE));
    text(<VoiceTypedAnswer onSubmit={onSubmit} autoFocus={false} />);
    await H.fire();
    expect(onSubmit).toHaveBeenCalledWith('taxi 300');
  });
});
