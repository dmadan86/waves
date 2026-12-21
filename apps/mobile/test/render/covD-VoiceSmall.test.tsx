// @vitest-environment happy-dom
import { createElement } from 'react';
import { PanResponder, Platform } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AudioWaveform, WAVEFORM_HEIGHT } from '@/components/voice/AudioWaveform';
import { SlideToCancel } from '@/components/voice/SlideToCancel';
import { isoDay, VoiceDetailRows } from '@/components/voice/VoiceDetailRows';

import { flush, mount } from './covD-mount';
import { clearBody, en, tap } from './covD-F1-util';

const s = vi.hoisted(() => ({
  androidOpen: vi.fn(),
  picker: null as null | ((e: { type: string }, d?: Date) => void),
}));

vi.mock('@/components/standard/DatePicker', () => ({
  DateTimePickerAndroid: { open: s.androidOpen },
  default: (p: { onChange: (e: { type: string }, d?: Date) => void }) => {
    s.picker = p.onChange;
    return createElement('div', null, 'native-picker');
  },
}));
vi.mock('@/components/Category', () => ({
  CategorySheet: (p: { onChange: (k: string) => void; onClose: () => void }) =>
    createElement(
      'div',
      null,
      createElement('button', { onClick: () => p.onChange('food') }, 'cat-food'),
      createElement('button', { onClick: p.onClose }, 'cat-close'),
    ),
}));

const os = Platform.OS;
afterEach(() => {
  (Platform as { OS: string }).OS = os;
  clearBody();
});

describe('AudioWaveform', () => {
  it('draws a live, looping wave of six ribbons', async () => {
    const m = await mount(<AudioWaveform level={{ value: 0.7 } as never} reduceMotion={false} />);
    expect(m.el.innerHTML.length).toBeGreaterThan(0);
    expect(WAVEFORM_HEIGHT).toBe(72);
    await m.unmount();
  });
  it('draws one static wave under reduced motion', async () => {
    const m = await mount(<AudioWaveform level={{ value: 0 } as never} reduceMotion />);
    expect(m.el.innerHTML.length).toBeGreaterThan(0);
    await m.unmount();
  });
});

describe('SlideToCancel', () => {
  type Handlers = Record<string, (e: unknown, g: { dx: number; dy: number }) => unknown>;
  const capture = () => {
    let cfg: Handlers = {};
    const spy = vi.spyOn(PanResponder, 'create').mockImplementation((c) => {
      cfg = c as unknown as Handlers;
      return { panHandlers: {} } as never;
    });
    return { get: () => cfg, spy };
  };

  it('a tap on the knob cancels, once', async () => {
    const cap = capture();
    const onCancel = vi.fn();
    const m = await mount(<SlideToCancel label="Slide to cancel" onCancel={onCancel} />);
    expect(m.text()).toContain('Slide to cancel');
    const h = cap.get();
    expect(h.onStartShouldSetPanResponder!(null, { dx: 0, dy: 0 })).toBe(true);
    expect(h.onMoveShouldSetPanResponder!(null, { dx: 0, dy: 0 })).toBe(true);
    expect(h.onPanResponderTerminationRequest!(null, { dx: 0, dy: 0 })).toBe(false);
    h.onPanResponderRelease!(null, { dx: 1, dy: 2 });
    h.onPanResponderRelease!(null, { dx: 1, dy: 2 });
    expect(onCancel).toHaveBeenCalledTimes(1);
    cap.spy.mockRestore();
    await m.unmount();
  });

  it('a short drag springs back; a long drag cancels', async () => {
    const cap = capture();
    const onCancel = vi.fn();
    const m = await mount(<SlideToCancel label="Cancel" onCancel={onCancel} />);
    const h = cap.get();
    h.onPanResponderMove!(null, { dx: -40, dy: 0 });
    h.onPanResponderRelease!(null, { dx: 30, dy: 0 });
    expect(onCancel).not.toHaveBeenCalled();
    h.onPanResponderTerminate!(null, { dx: 0, dy: 0 });
    h.onPanResponderRelease!(null, { dx: -400, dy: 0 });
    expect(onCancel).toHaveBeenCalledTimes(1);
    cap.spy.mockRestore();
    await m.unmount();
  });
});

describe('VoiceDetailRows', () => {
  it('formats local days as ISO', () => {
    expect(isoDay(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('shows today and the category; picks a category from the sheet', async () => {
    const onCategory = vi.fn();
    const m = await mount(
      <VoiceDetailRows
        category={null}
        categoryLabel={null}
        onCategory={onCategory}
        date={null}
        onDate={vi.fn()}
      />,
    );
    expect(m.text()).toContain(en.voice.confirmToday);
    expect(m.text()).toContain('—');
    await tap(new RegExp(`^${en.voiceScreen.category}:`));
    await tap('cat-food');
    expect(onCategory).toHaveBeenCalledWith('food');
    expect(m.text()).not.toContain('cat-food');
    await tap(new RegExp(`^${en.voiceScreen.category}:`));
    await tap('cat-close');
    expect(m.text()).not.toContain('cat-close');
    await m.unmount();
  });

  it('on Android opens the native date dialog and applies a picked day', async () => {
    (Platform as { OS: string }).OS = 'android';
    const onDate = vi.fn();
    const m = await mount(
      <VoiceDetailRows
        category="food"
        categoryLabel="Food"
        onCategory={vi.fn()}
        date="2026-01-10"
        onDate={onDate}
      />,
    );
    expect(m.text()).toContain('Food');
    await tap(new RegExp(`^${en.voiceScreen.date}:`));
    const arg = s.androidOpen.mock.calls[0]![0] as {
      onChange: (e: { type: string }, d?: Date) => void;
    };
    arg.onChange({ type: 'dismissed' });
    expect(onDate).not.toHaveBeenCalled();
    arg.onChange({ type: 'set' }, new Date(2026, 0, 3));
    expect(onDate).toHaveBeenCalledWith('2026-01-03');
    await m.unmount();
  });

  it('on iOS shows the inline picker in a sheet', async () => {
    (Platform as { OS: string }).OS = 'ios';
    const onDate = vi.fn();
    const m = await mount(
      <VoiceDetailRows
        category={null}
        categoryLabel={null}
        onCategory={vi.fn()}
        date={null}
        onDate={onDate}
      />,
    );
    await tap(new RegExp(`^${en.voiceScreen.date}:`));
    expect(document.body.textContent).toContain('native-picker');
    s.picker!({ type: 'set' }, new Date(2026, 1, 2));
    await flush(1);
    expect(onDate).toHaveBeenCalledWith('2026-02-02');
    await m.unmount();
  });
});
