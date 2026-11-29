/**
 * ListPresence: rows fade in/out and reflow with the app ease-out; nothing moves under reduced motion.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ListPresence } from '../src/components/standard/ListPresence';
import { renderHook, type FakeElement } from './support/fakeReact';

vi.mock('react', async () => (await import('./support/fakeReact')).reactModule());
vi.mock('react/jsx-runtime', async () => (await import('./support/fakeReact')).jsxModule());

const env = vi.hoisted(() => ({ reduce: false }));
vi.mock('../src/lib/reducedMotion', () => ({ useReducedMotion: () => env.reduce }));
vi.mock('../src/lib/anim', () => ({ EASE_OUT: 'ease-out' }));
vi.mock('react-native-reanimated', () => {
  const builder = (kind: string, duration = 0) => ({
    kind,
    duration: (d: number) => builder(kind, d),
    easing: () => ({ kind, duration }),
  });
  return {
    default: { View: 'Animated.View' },
    FadeIn: builder('in'),
    FadeOut: builder('out'),
    LinearTransition: builder('layout'),
  };
});

beforeEach(() => {
  env.reduce = false;
});

describe('ListPresence', () => {
  it('fades rows in and out and glides the rest into place', () => {
    const el = renderHook(() => ListPresence({ children: 'row' })).result.current as FakeElement;
    expect(el.props.entering).toEqual({ kind: 'in', duration: 200 });
    expect(el.props.exiting).toEqual({ kind: 'out', duration: 180 });
    expect(el.props.layout).toEqual({ kind: 'layout', duration: 220 });
    expect(el.props.children).toBe('row');
  });

  it('stands still under reduced motion', () => {
    env.reduce = true;
    const el = renderHook(() => ListPresence({ children: 'row' })).result.current as FakeElement;
    expect(el.props.entering).toBeUndefined();
    expect(el.props.exiting).toBeUndefined();
    expect(el.props.layout).toBeUndefined();
  });
});
