// @vitest-environment happy-dom
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { STRINGS_BY_LANGUAGE } from '@/i18n';
import { LocationPickerSheet } from '@/components/LocationPickerSheet';
import { MapPreview } from '@/components/MapPreview';
import { mount, tick } from './covB-dom';

const env = vi.hoisted(() => ({
  native: null as unknown,
  granted: null as unknown,
  capture: { ok: true, location: { lat: 12, lng: 77 } } as unknown,
  name: 'Spot' as string | null,
  center: null as ((c: { lat: number; lng: number }) => void) | null,
  animate: vi.fn(),
}));

vi.mock('@/lib/nativeMaps', () => ({
  get nativeMaps() {
    return env.native;
  },
}));
vi.mock('@/lib/location', () => ({
  captureLocation: async () => env.capture,
  captureLocationIfGranted: async () => env.granted,
  coordLabel: (l: { lat: number; lng: number }) => `${l.lat.toFixed(2)},${l.lng.toFixed(2)}`,
  reverseGeocode: async () => env.name,
}));

const en = STRINGS_BY_LANGUAGE.en;

async function nativeStub() {
  const real = await import('@/components/GoogleMapSurface');
  return {
    regionForCenter: real.regionForCenter,
    StaticMapSurface: real.StaticMapSurface,
    GoogleMapSurface: (p: Parameters<typeof real.GoogleMapSurface>[0]) => {
      env.center = p.onCenterChange;
      (p.mapRef as { current: unknown }).current = { animateToRegion: env.animate };
      return <real.GoogleMapSurface {...p} mapRef={{ current: null }} />;
    },
  };
}

beforeEach(() => {
  env.native = null;
  env.granted = null;
  env.capture = { ok: true, location: { lat: 12, lng: 77 } };
  env.name = 'Spot';
  env.center = null;
  env.animate.mockClear();
});

describe('LocationPickerSheet (tile map)', () => {
  it('opens on the world, zooms, snaps to here and confirms with a name', async () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    const m = await mount(
      <LocationPickerSheet visible initial={null} onClose={onClose} onConfirm={onConfirm} />,
    );
    expect(m.text()).toContain(en.location.pickerTitle);
    expect(m.text()).toContain('20.00,0.00');
    await m.press(en.location.zoomIn);
    await m.press(en.location.zoomOut);
    await m.press(en.location.pickerHint);
    await m.press(en.location.useCurrentLocation);
    expect(m.text()).toContain('12.00,77.00');
    await m.press(en.location.usePlace);
    expect(onConfirm).toHaveBeenCalledWith({ lat: 12, lng: 77, name: 'Spot' });
    await m.press(en.common.close);
    expect(onClose).toHaveBeenCalled();
    await m.unmount();
  });

  it('upgrades a fresh pick to a granted fix, reseeds on reopen, and ignores a refusal', async () => {
    env.granted = { lat: 1, lng: 2 };
    env.capture = { ok: false, why: 'denied' };
    const props = { initial: null, onClose: () => undefined, onConfirm: () => undefined };
    const m = await mount(<LocationPickerSheet visible {...props} />);
    await tick();
    expect(m.text()).toContain('1.00,2.00');
    await m.press(en.location.useCurrentLocation);
    expect(m.text()).toContain('1.00,2.00');
    await m.rerender(<LocationPickerSheet visible={false} {...props} />);
    await m.rerender(
      <LocationPickerSheet visible {...props} initial={{ lat: 5, lng: 5 } as never} />,
    );
    expect(m.text()).toContain('5.00,5.00');
    await m.unmount();
  });
});

describe('LocationPickerSheet (native map)', () => {
  it('flies the native camera and reads the centre back from the map', async () => {
    env.native = await nativeStub();
    env.granted = { lat: 3, lng: 4 };
    const onConfirm = vi.fn();
    const m = await mount(
      <LocationPickerSheet
        visible
        initial={null}
        onClose={() => undefined}
        onConfirm={onConfirm}
      />,
    );
    await tick();
    expect(m.byLabel(en.location.zoomIn)).toBeNull();
    expect(env.animate).toHaveBeenCalled();
    await act(async () => env.center?.({ lat: 8, lng: 9 }));
    await m.press(en.location.useCurrentLocation);
    expect(env.animate).toHaveBeenCalledTimes(2);
    env.name = null;
    await m.press(en.location.usePlace);
    expect(onConfirm).toHaveBeenCalledWith({ lat: 12, lng: 77, name: null });
    await m.unmount();
  });
});

describe('MapPreview', () => {
  it('a pressable preview, on tiles and on the native static map', async () => {
    const onPress = vi.fn();
    const a = await mount(
      <MapPreview location={{ lat: 1, lng: 1 }} onPress={onPress} accessibilityLabel="Open map" />,
    );
    await a.press('Open map');
    expect(onPress).toHaveBeenCalled();
    env.native = await nativeStub();
    const b = await mount(<MapPreview location={{ lat: 1, lng: 1 }} height={60} />);
    expect(b.html()).toBeTruthy();
    await b.unmount();
  });
});
