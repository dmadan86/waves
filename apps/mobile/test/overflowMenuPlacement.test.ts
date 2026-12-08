import { describe, expect, it } from 'vitest';

import {
  placeOverflowMenu,
  type OverflowMenuPlacementInput,
} from '../src/lib/overflowMenuPlacement';

/** A 400 x 800 phone with a 24 status bar and a 48 gesture bar. */
const base: OverflowMenuPlacementInput = {
  anchor: null,
  window: { width: 400, height: 800 },
  insets: { top: 24, bottom: 48 },
  gap: 4,
  margin: 12,
  foot: 24,
  estimate: 200,
  cardWidth: 248,
  rtl: false,
  headerEnd: 24,
};

const rowAt = (y: number, x = 16, width = 368, height = 64) => ({ x, y, width, height });

describe('placeOverflowMenu', () => {
  it('drops just below a control with room under it', () => {
    const p = placeOverflowMenu({ ...base, anchor: rowAt(100) });
    expect(p.above).toBe(false);
    expect(p.top).toBe(100 + 64 + 4);
    expect(p.room).toBeGreaterThanOrEqual(200);
  });

  it('flips upward from a row near the bottom of the screen (the group settings exit row)', () => {
    const p = placeOverflowMenu({ ...base, anchor: rowAt(650) });
    expect(p.above).toBe(true);
    // The card's bottom edge sits just over the row, not at the header corner.
    expect(p.bottom).toBe(800 - 650 + 4);
    expect(p.top).toBeUndefined();
    expect(p.room).toBeGreaterThanOrEqual(200);
  });

  it('keeps an upward card under the status bar', () => {
    const p = placeOverflowMenu({ ...base, anchor: rowAt(650), estimate: 900 });
    expect(p.above).toBe(true);
    // room is what fits between the safe-area top and the row; the card scrolls inside it.
    expect(800 - (p.bottom ?? 0) - p.room).toBeGreaterThanOrEqual(base.insets.top);
  });

  it('clamps a control scrolled under the status bar to the safe area', () => {
    const p = placeOverflowMenu({ ...base, anchor: rowAt(-80) });
    expect(p.above).toBe(false);
    expect(p.top).toBe(24 + 12);
  });

  it('clamps a control half under the gesture bar inside the screen', () => {
    const p = placeOverflowMenu({ ...base, anchor: rowAt(790) });
    expect(p.above).toBe(true);
    expect(p.bottom).toBeGreaterThanOrEqual(48 + 12);
  });

  it('slides a downward card up rather than running past the bottom inset', () => {
    // A control near the top of a short window: little room either side.
    const p = placeOverflowMenu({
      ...base,
      window: { width: 400, height: 300 },
      anchor: rowAt(40, 300, 40, 40),
      estimate: 220,
    });
    expect(p.above).toBe(false);
    expect((p.top ?? 0) + Math.min(p.room, 220)).toBeLessThanOrEqual(300 - 48 - 24);
    expect(p.top).toBeGreaterThanOrEqual(24 + 12);
  });

  it('lines the trailing edge up with the control and clamps it to the screen', () => {
    // A ⋮ hard against the right edge: the card stays `margin` in.
    expect(placeOverflowMenu({ ...base, anchor: rowAt(100, 390, 10, 40) }).end).toBe(12);
    // A ⋮ on the left: the card is pulled right so its 248 width still fits.
    expect(placeOverflowMenu({ ...base, anchor: rowAt(100, 0, 40, 40) }).end).toBe(400 - 248 - 12);
    // A wide row: trailing edges line up.
    expect(placeOverflowMenu({ ...base, anchor: rowAt(100) }).end).toBe(16);
  });

  it('measures from the left edge in RTL', () => {
    const p = placeOverflowMenu({ ...base, rtl: true, anchor: rowAt(100, 20, 40, 40) });
    expect(p.end).toBe(20);
  });

  it('keeps the header corner with no anchor', () => {
    const p = placeOverflowMenu(base);
    expect(p).toMatchObject({ above: false, top: 24 + 56, end: 24 });
  });
});
