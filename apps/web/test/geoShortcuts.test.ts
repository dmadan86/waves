import { afterEach, describe, expect, it, vi } from 'vitest';

import { isBlocked, isTypingTarget } from '../src/lib/shortcuts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function geoWith(geolocation: unknown) {
  vi.resetModules();
  vi.stubGlobal('navigator', geolocation ? { geolocation } : {});
  return import('../src/lib/geo');
}

describe('geo', () => {
  it('reports unsupported without the API', async () => {
    const geo = await geoWith(null);
    expect(await geo.captureLocation()).toEqual({
      ok: false,
      why: geo.LocationFailure.Unsupported,
    });
  });

  it('returns coordinates with no name', async () => {
    const geo = await geoWith({
      getCurrentPosition: (ok: (p: unknown) => void) =>
        ok({ coords: { latitude: 12.97, longitude: 77.59 } }),
    });
    expect(await geo.captureLocation()).toEqual({
      ok: true,
      location: { lat: 12.97, lng: 77.59, name: null },
    });
  });

  it('treats a non-finite fix as unavailable', async () => {
    const geo = await geoWith({
      getCurrentPosition: (ok: (p: unknown) => void) =>
        ok({ coords: { latitude: NaN, longitude: 1 } }),
    });
    expect(await geo.captureLocation()).toEqual({
      ok: false,
      why: geo.LocationFailure.Unavailable,
    });
  });

  it('tells a refusal from other trouble', async () => {
    const fail = (code: number) => ({
      getCurrentPosition: (_ok: unknown, bad: (e: unknown) => void) =>
        bad({ code, PERMISSION_DENIED: 1 }),
    });
    expect(await (await geoWith(fail(1))).captureLocation()).toMatchObject({ why: 'denied' });
    expect(await (await geoWith(fail(2))).captureLocation()).toMatchObject({ why: 'unavailable' });
  });

  it('builds a maps link and a trimmed label', async () => {
    const geo = await geoWith(null);
    const loc = { lat: 1.23456789, lng: -2.5, name: null };
    expect(geo.mapsUrl(loc)).toBe(
      'https://www.google.com/maps/search/?api=1&query=1.23456789,-2.5',
    );
    expect(geo.coordLabel(loc)).toBe('1.2346, -2.5000');
  });
});

describe('shortcuts guards', () => {
  it('recognises fields, not other elements', () => {
    expect(isTypingTarget({ tagName: 'INPUT' } as never)).toBe(true);
    expect(isTypingTarget({ tagName: 'DIV', isContentEditable: true } as never)).toBe(true);
    expect(isTypingTarget({ tagName: 'DIV' } as never)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });

  it('blocks while a dialog is open or a field has focus', () => {
    expect(isBlocked({ tagName: 'DIV' } as never, true)).toBe(true);
    expect(isBlocked({ tagName: 'TEXTAREA' } as never, false)).toBe(true);
    expect(isBlocked({ tagName: 'BODY' } as never, false)).toBe(false);
  });
});
