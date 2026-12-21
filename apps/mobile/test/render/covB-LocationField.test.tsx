// @vitest-environment happy-dom
import { useState } from 'react';
import { Linking } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { STRINGS_BY_LANGUAGE } from '@/i18n';
import { LocationField } from '@/components/LocationField';
import { mount, tick } from './covB-dom';

const env = vi.hoisted(() => ({
  available: true,
  granted: null as unknown,
  capture: { ok: true, location: { lat: 1, lng: 2 } } as unknown,
  name: 'Cafe' as string | null,
  picker: null as null | { onConfirm: (l: unknown) => void; onClose: () => void },
  changes: [] as unknown[],
}));

vi.mock('@/lib/location', () => ({
  LocationFailure: { Denied: 'denied', Unavailable: 'unavailable', Unsupported: 'unsupported' },
  locationAvailable: () => env.available,
  captureLocation: async () => env.capture,
  captureLocationIfGranted: async () => env.granted,
  coordLabel: (l: { lat: number; lng: number }) => `${l.lat},${l.lng}`,
  locationUnchanged: (c: { lat: number; lng: number } | null, lat: number, lng: number) =>
    Boolean(c && c.lat === lat && c.lng === lng),
  // Answers at once, before the owner re-renders: the name must still land.
  reverseGeocode: async () => env.name,
}));
vi.mock('@/components/MapPreview', () => ({
  MapPreview: (p: { onPress?: () => void; accessibilityLabel?: string }) =>
    p.onPress ? <button aria-label={`map ${p.accessibilityLabel}`} onClick={p.onPress} /> : null,
}));
vi.mock('@/components/LocationPickerSheet', () => ({
  LocationPickerSheet: (p: {
    visible: boolean;
    onConfirm: (l: unknown) => void;
    onClose: () => void;
  }) => {
    env.picker = p;
    return p.visible ? (
      <div>
        <button aria-label="pick-confirm" onClick={() => p.onConfirm({ lat: 9, lng: 9 })} />
        <button aria-label="pick-close" onClick={p.onClose} />
      </div>
    ) : null;
  },
}));

const en = STRINGS_BY_LANGUAGE.en;

function Field(props: { start?: unknown; autoFill?: boolean; tiles?: boolean; compact?: boolean }) {
  const [v, setV] = useState(props.start ?? null);
  return (
    <LocationField
      value={v as never}
      onChange={(n) => {
        env.changes.push(n);
        setV(n);
      }}
      autoFill={props.autoFill}
      tiles={props.tiles}
      compact={props.compact}
    />
  );
}

beforeEach(() => {
  env.available = true;
  env.granted = null;
  env.capture = { ok: true, location: { lat: 1, lng: 2 } };
  env.name = 'Cafe';
  env.changes = [];
});

describe('LocationField', () => {
  it('is absent where location cannot work', async () => {
    env.available = false;
    const m = await mount(<Field />);
    expect(m.text()).toBe('');
    await m.unmount();
  });

  it('adds the current place, names it, adjusts on the map and removes it', async () => {
    const m = await mount(<Field />);
    expect(m.text()).toContain(en.location.label);
    await m.press(en.location.add);
    await tick();
    expect(env.changes).toEqual([
      { lat: 1, lng: 2 },
      { lat: 1, lng: 2, name: 'Cafe' },
    ]);
    expect(m.text()).toContain('Cafe');
    await m.press(`map ${en.location.adjust}`);
    await m.press('pick-confirm');
    expect(env.changes.at(-1)).toEqual({ lat: 9, lng: 9 });
    expect(m.text()).toContain('9,9');
    await m.press(en.location.adjust);
    await m.press('pick-close');
    await m.press(en.location.remove);
    expect(env.changes.at(-1)).toBeNull();
    await m.unmount();
  });

  it('a refusal offers Settings; an unavailable fix says so; unsupported is quiet', async () => {
    const open = vi.fn(async () => undefined);
    (Linking as unknown as { openSettings: typeof open }).openSettings = open;
    env.capture = { ok: false, why: 'denied' };
    const m = await mount(<Field />);
    await m.press(en.location.add);
    expect(m.text()).toContain(en.location.blocked);
    await m.press(en.location.openSettings);
    expect(open).toHaveBeenCalled();
    env.capture = { ok: false, why: 'unavailable' };
    await m.press(en.location.add);
    expect(m.text()).toContain(en.location.unavailable);
    env.capture = { ok: false, why: 'unsupported' };
    await m.press(en.location.add);
    expect(m.text()).not.toContain(en.location.unavailable);
    env.capture = { ok: true, location: { lat: 3, lng: 3 } };
    env.name = null;
    await m.press(en.location.add);
    expect(m.text()).toContain('3,3');
    await m.unmount();
  });

  it('auto-fills a granted place once, with its name', async () => {
    env.granted = { lat: 5, lng: 6 };
    const m = await mount(<Field autoFill />);
    await tick();
    expect(env.changes).toEqual([
      { lat: 5, lng: 6 },
      { lat: 5, lng: 6, name: 'Cafe' },
    ]);
    await m.unmount();
    env.changes = [];
    env.granted = null;
    const none = await mount(<Field autoFill />);
    expect(env.changes).toEqual([]);
    expect(none.byLabel(en.location.add)).not.toBeNull();
    await none.unmount();
    const kept = await mount(<Field autoFill start={{ lat: 1, lng: 1, name: 'Home' }} />);
    expect(kept.text()).toContain('Home');
    await kept.unmount();
  });

  it('tiles: a heading and two tiles', async () => {
    const m = await mount(<Field tiles />);
    expect(m.text()).toContain(en.captureForm.optional);
    expect(m.text()).toContain(en.captureForm.addLocationSub);
    await m.press(en.location.pick);
    expect(m.byLabel('pick-confirm')).not.toBeNull();
    await m.press('pick-close');
    await m.press(en.location.add);
    await tick();
    expect(m.text()).toContain('Cafe');
    await m.unmount();
  });

  it('compact: inline links, then a one-line row that folds the map', async () => {
    const m = await mount(<Field compact />);
    await m.press(en.location.pick);
    await m.press('pick-close');
    await m.press(en.location.add);
    await tick();
    const row = `${en.location.label}, Cafe`;
    expect(m.byLabel(row)).not.toBeNull();
    expect(m.byLabel(en.location.remove)).not.toBeNull();
    await m.press(row);
    expect(m.byLabel(en.location.remove)).toBeNull();
    await m.press(row);
    await m.press(`map ${en.location.adjust}`);
    await m.press('pick-close');
    await m.press(en.location.adjust);
    await m.press('pick-close');
    await m.press(en.location.remove);
    expect(env.changes.at(-1)).toBeNull();
    await m.unmount();
  });

  it('shows the getting-location line while an owner reads', async () => {
    const m = await mount(<LocationField value={null} onChange={() => undefined} busy compact />);
    expect(m.text()).toContain(en.location.adding);
    await m.unmount();
  });
});
