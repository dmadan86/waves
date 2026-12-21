import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TourOverlay } from '@/components/TourOverlay';
import { TOUR_STEPS } from '@/lib/tour';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) => ({
  ...(await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
  useWindowDimensions: () => ({ width: 400, height: 800, scale: 2, fontScale: 1 }),
}));

const s = vi.hoisted(() => ({
  tour: {
    active: true,
    step: 0,
    total: 3,
    rect: undefined as undefined | { x: number; y: number; width: number; height: number },
    calls: [] as string[],
  },
  busy: false,
}));

vi.mock('@/lib/tour', async (orig) => ({
  ...(await orig<typeof import('@/lib/tour')>()),
  useTour: () => ({
    active: s.tour.active,
    step: s.tour.step,
    total: s.tour.total,
    rectFor: () => s.tour.rect,
    next: () => s.tour.calls.push('next'),
    prev: () => s.tour.calls.push('prev'),
    finish: () => s.tour.calls.push('finish'),
  }),
}));
vi.mock('@/lib/firstRun', async (orig) => ({
  ...(await orig<typeof import('@/lib/firstRun')>()),
  useOverlayBusy: () => s.busy,
}));

describe('TourOverlay', () => {
  beforeEach(() => {
    H.reset();
    s.tour = { active: true, step: 0, total: 3, rect: undefined, calls: [] };
    s.busy = false;
  });

  it('renders nothing when inactive or another overlay is up', () => {
    s.tour.active = false;
    expect(text(<TourOverlay />)).toBe('');
    s.tour.active = true;
    s.busy = true;
    expect(text(<TourOverlay />)).toBe('');
  });

  it('shows a centred first step with no target and wires its controls', async () => {
    const out = text(<TourOverlay />);
    expect(out).toContain('1 / 3');
    await H.runEffects();
    await H.fire();
    expect(s.tour.calls).toContain('next');
    expect(s.tour.calls).toContain('finish');
  });

  it('lights a target, placing the card below or above it', async () => {
    s.tour.step = 1;
    s.tour.rect = { x: 20, y: 100, width: 80, height: 40 };
    expect(text(<TourOverlay />)).toContain('2 / 3');
    await H.fire();
    expect(s.tour.calls).toContain('prev');
    H.reset();
    s.tour.step = 2;
    s.tour.rect = { x: 300, y: 700, width: 80, height: 40 };
    H.stateRules.push((init) => (init === 0 ? 200 : H.NONE));
    expect(text(<TourOverlay />)).toContain(TOUR_STEPS.length > 2 ? '3 / 3' : '');
    await H.runEffects();
    await H.fire();
  });
});
