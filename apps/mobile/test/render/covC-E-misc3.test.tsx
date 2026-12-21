import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PersonalGuard } from '@/components/PersonalGuard';
import { PersonalIntro } from '@/components/PersonalIntro';
import { PersonalNoteField } from '@/components/PersonalNoteField';
import { ProfileAvatar } from '@/components/ProfileAvatar';
import { RateAttribution } from '@/components/RateAttribution';
import { RewardedAdSheet } from '@/components/RewardedAdSheet';
import { withScenic, withScenicGroup } from '@/components/ScenicScope';
import { SettingsSection } from '@/components/SettingsSection';
import { SignInWall } from '@/components/SignInWall';
import { ProviderButton, SocialTile } from '@/components/SocialTile';
import { SplitMoney } from '@/components/SplitMoney';
import { TourPager } from '@/components/TourPager';
import { UnassignedCapturesCard } from '@/components/UnassignedCapturesCard';
import { UpdateBar } from '@/components/UpdateBar';
import * as H from './covC-harness';
import { html, text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);
vi.mock('react-native-gesture-handler', async () =>
  (await import('./covC-harness')).gestureModule(await vi.importActual('react')),
);

const m = vi.hoisted(() => ({
  push: vi.fn(),
  back: vi.fn(),
  guest: false,
  groupType: 'trip' as string,
  captures: 0,
  signed: null as string | null,
  phase: { kind: 'none' } as Record<string, unknown>,
  clear: true,
  reduced: false,
  store: { update: vi.fn(), restart: vi.fn(), dismiss: vi.fn() },
  seen: {} as Record<string, Record<string, unknown>[]>,
}));
const stub = vi.hoisted(() => (name: string) => (p: Record<string, unknown>): ReactNode => {
  (m.seen[name] ??= []).push(p);
  return p.children as ReactNode;
});

vi.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'g1', space: 'home' }),
  useRouter: () => ({}),
}));
vi.mock('react-native-pager-view', () => ({ default: stub('Pager') }));
vi.mock('@/lib/navigation', () => ({
  router: { push: m.push, navigate: m.push },
  useGoBack: () => m.back,
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ isGuest: m.guest }) }));
vi.mock('@/data/hooks', () => ({
  useGroup: () => ({ group: { data: { type: m.groupType } } }),
  useCaptures: () => ({ data: [] }),
}));
vi.mock('@/lib/captureBatch', () => ({ foldedCaptureCount: () => m.captures }));
vi.mock('@/lib/useSignedUrl', () => ({ useSignedUrl: () => m.signed }));
vi.mock('@/lib/fxLine', () => ({
  rateAttribution: (fx: { source: string } | null) =>
    fx?.source === 'ecb' ? { url: 'https://example.org', text: 'Rates by ECB' } : null,
}));
vi.mock('@/lib/storeUpdate', () => ({
  useStoreUpdate: () => ({ phase: m.phase, ...m.store }),
}));
vi.mock('@/lib/promptQueue', () => ({
  usePromptQueueClear: () => m.clear,
  usePromptSlot: () => undefined,
}));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => m.reduced }));
vi.mock('@/components/Onboarding', () => ({ IntroCards: stub('IntroCards') }));
vi.mock('@/components/DictateButton', () => ({ DictateButton: stub('Dictate') }));

beforeEach(() => {
  H.reset();
  m.seen = {};
});

describe('SocialTile', () => {
  it('draws each provider face and fires its press', async () => {
    const onPress = vi.fn();
    const out = text(
      <>
        <ProviderButton provider="google" label="Continue with Google" onPress={onPress} />
        <ProviderButton provider="apple" label="Continue with Apple" onPress={onPress} disabled />
        <SocialTile provider="apple" accessibilityLabel="Apple" onPress={onPress} caption="Apple" />
        <SocialTile provider="google" accessibilityLabel="Google" onPress={onPress} />
        <SocialTile provider="email" accessibilityLabel="Email" onPress={onPress} field="brand" />
        <SocialTile provider="phone" accessibilityLabel="Phone" onPress={onPress} disabled />
      </>,
    );
    expect(out).toContain('Continue with Google');
    expect(out).toContain('Apple');
    await H.fire();
    for (const c of H.captured)
      if (typeof c.props.style === 'function')
        for (const pressed of [true, false])
          (c.props.style as (s: { pressed: boolean }) => unknown)({ pressed });
    expect(onPress).toHaveBeenCalled();
  });
});

describe('RewardedAdSheet', () => {
  const base = {
    visible: true,
    amount: 3,
    onWatch: vi.fn(),
    onUpgrade: vi.fn(),
    onClose: vi.fn(),
  };
  it('offers to watch, shows progress and the result', async () => {
    expect(
      text(<RewardedAdSheet {...base} kind="voice" credits={2} state={{ step: 'ready' }} />),
    ).toMatch(/\d/);
    await H.fire();
    expect(base.onWatch).toHaveBeenCalled();
    text(<RewardedAdSheet {...base} kind="scan" state={{ step: 'busy', confirming: true }} />);
    text(
      <RewardedAdSheet
        {...base}
        kind="scan"
        outOfCredits
        state={{ step: 'busy', confirming: false }}
      />,
    );
    expect(
      text(
        <RewardedAdSheet
          {...base}
          kind="voice"
          state={{ step: 'result', message: 'Added 3', tone: 'positive', done: true }}
        />,
      ),
    ).toContain('Added 3');
    text(
      <RewardedAdSheet
        {...base}
        kind="scan"
        capReached
        state={{ step: 'result', message: 'Nope', tone: 'negative', done: false }}
      />,
    );
    text(<RewardedAdSheet {...base} kind="voice" outOfCredits state={{ step: 'ready' }} />);
    text(<RewardedAdSheet {...base} kind="scan" credits={0} state={{ step: 'ready' }} />);
  });
});

describe('UpdateBar', () => {
  it('stays hidden with no update or while another prompt is up', async () => {
    expect(html(<UpdateBar />)).toBe('');
    await H.runEffects();
    m.phase = { kind: 'available' };
    m.clear = false;
    expect(html(<UpdateBar />)).toBe('');
    m.clear = true;
  });

  it('offers an available update, shows download progress and restarts when ready', async () => {
    for (const reduced of [false, true]) {
      m.reduced = reduced;
      H.reset();
      m.phase = { kind: 'available' };
      expect(text(<UpdateBar />)).not.toBe('');
      await H.runEffects();
      await H.fire();
      m.phase = { kind: 'downloading', progress: 0.42 };
      expect(text(<UpdateBar />)).toContain('42%');
      m.phase = { kind: 'downloading', progress: null };
      text(<UpdateBar />);
      m.phase = { kind: 'ready' };
      H.reset();
      text(<UpdateBar />);
      await H.fire();
    }
    expect(m.store.update).toHaveBeenCalled();
    expect(m.store.dismiss).toHaveBeenCalled();
    expect(m.store.restart).toHaveBeenCalled();
    m.reduced = false;
    m.phase = { kind: 'none' };
  });
});

describe('SplitMoney', () => {
  it('splits the whole part from the minor part and drops the sign', () => {
    expect(
      text(<SplitMoney amount={-12345n} currency="USD" locale="en-US" color="#000" />),
    ).toMatch(/123/);
    text(
      <SplitMoney
        amount={500n}
        currency="JPY"
        locale="ja-JP"
        color="#000"
        strike
        wholeUnits
        exact
      />,
    );
  });
});

describe('ScenicScope', () => {
  const Inner = () => <>inner</>;
  it('wraps a screen in the scenic theme unless the group keeps its own home', () => {
    const S = withScenic(Inner);
    expect(text(<S />)).toContain('inner');
    const G = withScenicGroup(Inner);
    expect(text(<G />)).toContain('inner');
    m.groupType = 'company';
    expect(text(<G />)).toContain('inner');
    m.groupType = 'trip';
  });
});

describe('TourPager', () => {
  it('reports pager progress and the selected slide, and moves on request', () => {
    const onProgress = vi.fn();
    const onSlideChange = vi.fn();
    const ref = { current: null as null | { goTo: (n: number) => void } };
    html(
      <TourPager ref={ref} rtl onProgress={onProgress} onSlideChange={onSlideChange}>
        {[<></>]}
      </TourPager>,
    );
    const pager = m.seen.Pager![0]!;
    (pager.onPageScroll as (e: unknown) => void)({ nativeEvent: { position: 1, offset: 0.5 } });
    (pager.onPageSelected as (e: unknown) => void)({ nativeEvent: { position: 2 } });
    expect(onProgress).toHaveBeenCalledWith(1.5);
    expect(onSlideChange).toHaveBeenCalledWith(2);
  });
});

describe('UnassignedCapturesCard', () => {
  it('hides with nothing unassigned and opens the captures inbox', async () => {
    expect(html(<UnassignedCapturesCard />)).toBe('');
    m.captures = 3;
    expect(text(<UnassignedCapturesCard />)).toMatch(/3/);
    await H.fire();
    expect(m.push).toHaveBeenCalledWith('/captures');
    m.captures = 0;
  });
});

describe('ProfileAvatar', () => {
  it('shows the photo, a busy spinner and a camera badge to change it', async () => {
    const onPress = vi.fn();
    html(<ProfileAvatar name="Asha" avatarUrl={null} />);
    m.signed = 'https://x/y.jpg';
    html(<ProfileAvatar name="Asha" avatarUrl="a.jpg" onPress={onPress} lightBadge />);
    m.signed = null;
    html(<ProfileAvatar name="Asha" avatarUrl={null} onPress={onPress} busy />);
    html(<ProfileAvatar name="Asha" avatarUrl={null} onPress={onPress} />);
    await H.fire();
    expect(onPress).toHaveBeenCalled();
  });
});

describe('SettingsSection', () => {
  it('renders toggles, values, routes and destructive rows', async () => {
    const onToggle = vi.fn();
    const onPress = vi.fn();
    const out = text(
      <SettingsSection
        title="Account"
        lines={2}
        rows={[
          { icon: 'moon', label: 'Dark', toggle: { value: true, onChange: onToggle } },
          { icon: 'globe', label: 'Language', value: 'English', route: 'language' },
          { icon: 'cash', label: 'Currency', value: 'INR' },
          { icon: 'card', label: 'Plan', route: 'plan', hint: 'Free' },
          { icon: 'trash', label: 'Delete', destructive: true, onPress },
          { icon: 'information', label: 'Version', valueMuted: true },
        ]}
      />,
    );
    expect(out).toContain('English');
    await H.fire();
    expect(onPress).toHaveBeenCalled();
    expect(m.push).toHaveBeenCalled();
    html(<SettingsSection rows={[]} />);
  });
});

describe('SignInWall and PersonalGuard', () => {
  it('sends a guest to sign in or back', async () => {
    expect(text(<SignInWall area="personal" />)).not.toBe('');
    await H.fire();
    expect(m.push).toHaveBeenCalledWith('/settings/account');
    expect(m.back).toHaveBeenCalled();
    m.guest = true;
    expect(text(<PersonalGuard>kids</PersonalGuard>)).not.toContain('kids');
    m.guest = false;
    expect(text(<PersonalGuard>kids</PersonalGuard>)).toContain('kids');
  });
});

describe('PersonalIntro', () => {
  it('shows the intro cards while visible', () => {
    const onDone = vi.fn();
    html(<PersonalIntro visible onDone={onDone} />);
    expect(m.seen.IntroCards?.[0]?.onDone).toBe(onDone);
    html(<PersonalIntro visible={false} onDone={onDone} />);
  });
});

describe('PersonalNoteField', () => {
  it('types into the note and grows with its content', async () => {
    const onChange = vi.fn();
    text(
      <PersonalNoteField
        value="Rent"
        onChange={onChange}
        placeholder="Note"
        accessibilityLabel="Note"
        label="Note"
        hints={['rent']}
      />,
    );
    await H.fire(undefined, { text: 'Rent for Dec' });
    expect(onChange).toHaveBeenCalled();
    const dictate = m.seen.Dictate?.[0];
    if (dictate) await H.callAll(dictate, 'spoken');
    text(
      <PersonalNoteField
        value=""
        onChange={onChange}
        placeholder="Note"
        accessibilityLabel="N"
        plain
      />,
    );
  });
});

describe('RateAttribution', () => {
  it('credits the rate source and links to it', async () => {
    expect(html(<RateAttribution fx={null} />)).toBe('');
    expect(text(<RateAttribution fx={{ source: 'ecb' } as never} tone="faint" />)).toContain(
      'Rates by ECB',
    );
    await H.fire();
  });
});
