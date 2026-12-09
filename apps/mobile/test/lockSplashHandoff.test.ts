/**
 * A locked launch reads as one splash: the privacy cover and the held
 * biometric prompt both draw the brand splash field, never the themed grey, and
 * the app is never drawn while locked.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { lockGateView } from '../src/lib/lockGateView';

const src = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');

describe('privacy cover', () => {
  const layout = src('app/_layout.tsx');
  const gate = layout.slice(
    layout.indexOf('function LockGate('),
    layout.indexOf('function LockScreenGate'),
  );

  it('is the splash field, not the themed background or text', () => {
    expect(gate).toContain('<SplashField />');
    expect(gate).not.toContain('theme.color.bg');
    expect(gate).not.toContain('appName');
  });

  it('SplashField is the splash colour with the static WaveMark at the splash size', () => {
    const splash = src('components/AnimatedSplash.tsx');
    const field = splash.slice(
      splash.indexOf('export function SplashField'),
      splash.indexOf('export function AnimatedSplash'),
    );
    expect(field).toContain('backgroundColor: SPLASH_BG');
    expect(field).toContain('<WaveMark size={MARK_WIDTH}');
    expect(field).not.toContain('<Text');
  });
});

describe('lock gate sequencing', () => {
  it('never draws the app while locked', () => {
    for (const tried of [false, true]) {
      expect(lockGateView({ ready: true, locked: true, tried })).not.toBe('app');
    }
    expect(lockGateView({ ready: false, locked: true, tried: true })).toBe('blank');
  });

  it('holds the splash field until the first prompt fails, then shows the lock screen', () => {
    expect(lockGateView({ ready: true, locked: true, tried: false })).toBe('brand');
    expect(lockGateView({ ready: true, locked: true, tried: true })).toBe('lock');
    expect(lockGateView({ ready: true, locked: false, tried: false })).toBe('app');
  });

  it('draws the brand field, never an empty (black) root, while the lock state loads', () => {
    const layout = src('app/_layout.tsx');
    expect(layout).toContain("if (view === 'blank' || view === 'brand') return <SplashField />;");
    expect(layout).not.toContain("if (view === 'blank') return null;");
  });

  it('only the lock screen view releases the launch splash', () => {
    const layout = src('app/_layout.tsx');
    expect(layout).toContain("if (view === 'lock') markLaunchReady();");
  });
});
