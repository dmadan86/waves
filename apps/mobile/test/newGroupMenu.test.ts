/**
 * Home's "New group" menu opens beside the button that was tapped, and the
 * create-group screen's cards wear Home's card edge (owner reports: "the pop-up
 * comes in somewhere else" and "the borders are different from the home screen").
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { newGroupMenuMode } from '../src/lib/newGroupMenuMode';
import {
  placeOverflowMenu,
  type OverflowMenuPlacementInput,
} from '../src/lib/overflowMenuPlacement';

const SRC = join(__dirname, '../src');
const read = (path: string): string => readFileSync(join(SRC, path), 'utf8');

/** A 390 x 844 phone, 3 rows in the card (~ 3 x 52 + 8), the menu's own constants. */
const phone: OverflowMenuPlacementInput = {
  anchor: null,
  window: { width: 390, height: 844 },
  insets: { top: 47, bottom: 34 },
  gap: 4,
  margin: 12,
  foot: 24,
  estimate: 164,
  cardWidth: 248,
  rtl: false,
  headerEnd: 20,
};

/** The "New group" column of the balance card's action strip (5 columns). */
const strip = (y: number, column = 1) => ({ x: 16 + column * 71.6, y, width: 71.6, height: 52 });

describe('newGroupMenuMode', () => {
  it('drops from a measured button', () => {
    expect(newGroupMenuMode({ x: 10, y: 300, width: 70, height: 50 })).toBe('anchored');
  });
  it('opens as a sheet when nothing was measured, never at a guessed corner', () => {
    expect(newGroupMenuMode(null)).toBe('sheet');
    expect(newGroupMenuMode({ x: 0, y: 0, width: 0, height: 0 })).toBe('sheet');
  });
});

describe('the menu placed against the New group button', () => {
  it('drops just under the button when the strip sits high (the inline balance card)', () => {
    const anchor = strip(330);
    const p = placeOverflowMenu({ ...phone, anchor });
    expect(p.above).toBe(false);
    expect(p.top).toBe(anchor.y + anchor.height + phone.gap);
  });

  it('opens upward from the button when the strip sits low on the screen', () => {
    const anchor = strip(720);
    const p = placeOverflowMenu({ ...phone, anchor });
    expect(p.above).toBe(true);
    expect(p.bottom).toBe(phone.window.height - anchor.y + phone.gap);
  });

  it('lines up with the button and never runs past the start edge', () => {
    const anchor = strip(330);
    const p = placeOverflowMenu({ ...phone, anchor });
    // The card's trailing edge cannot sit at the button's (too close to the start),
    // so it is pushed in until the whole card fits inside the margin.
    expect(p.end).toBe(phone.window.width - phone.cardWidth - phone.margin);
    const cardStart = phone.window.width - p.end - phone.cardWidth;
    expect(cardStart).toBeGreaterThanOrEqual(phone.margin);
    // ...and still covers the button it came from.
    expect(cardStart).toBeLessThanOrEqual(anchor.x);
  });

  it('keeps clear of the trailing edge for a button at the far end', () => {
    const anchor = { x: 360, y: 330, width: 30, height: 30 };
    const p = placeOverflowMenu({ ...phone, anchor });
    expect(p.end).toBe(phone.margin);
  });

  it('mirrors in right-to-left: the same button measures from the other edge', () => {
    // In RTL the strip runs right to left: column 1 sits near the right edge.
    const anchor = { x: phone.window.width - 16 - 2 * 71.6, y: 330, width: 71.6, height: 52 };
    const p = placeOverflowMenu({ ...phone, anchor, rtl: true });
    // `end` is measured from the left in RTL: the card's trailing (left) edge.
    expect(p.end).toBe(phone.window.width - phone.cardWidth - phone.margin);
    // The card covers the button and stays inside both margins.
    expect(p.end).toBeLessThanOrEqual(anchor.x);
    expect(p.end + phone.cardWidth).toBeGreaterThanOrEqual(anchor.x + anchor.width);
    expect(p.end + phone.cardWidth).toBeLessThanOrEqual(phone.window.width - phone.margin);
  });
});

describe('wiring', () => {
  it('Home hands the measured button to the menu, never a null anchor', () => {
    const home = read('app/(tabs)/index.tsx');
    expect(home).not.toContain('openNewGroupMenu(null)');
    expect(home).toMatch(/onCreateGroup=\{\(anchor\) => \{[\s\S]{0,120}openNewGroupMenu\(anchor\)/);
  });

  it('the quick action measures its own button at press time, in both layouts', () => {
    const qa = read('components/home/HomeQuickActions.tsx');
    expect(qa).toContain('measureAnchor(createRef, onCreateGroup)');
    expect(qa.match(/ref: createRef/g)?.length).toBe(2);
    expect(read('components/dashboard/DashboardActions.tsx')).toContain('ref={a.ref}');
  });

  it("the menu is the app's shared anchored menu and sheet, not a hand-rolled Modal", () => {
    const menu = read('components/home/NewGroupMenu.tsx');
    expect(menu).toContain('<OverflowMenu');
    expect(menu).toContain('<Sheet');
    expect(menu).not.toMatch(/<Modal\b/);
    expect(menu).not.toMatch(/borderWidth|borderRadius/);
  });
});

describe('the create-group screen uses Home’s card edge', () => {
  it('its cards are StandardCard, with no shadow or corner of their own', () => {
    const screen = read('app/new-group.tsx');
    const formCard = screen.slice(screen.indexOf('function FormCard'));
    const body = formCard.slice(0, formCard.indexOf('\n}\n'));
    expect(body).toContain('<StandardCard');
    expect(body).not.toMatch(/shadow|borderRadius|elevation/);
  });

  it('no heavier-than-hairline borders on the screen or its ledger cards', () => {
    const screen = read('app/new-group.tsx');
    // The type tiles and the Add contacts button: a 1pt edge, as Home's cards.
    expect(screen).not.toMatch(/borderWidth:\s*1\.5,\s*borderColor:\s*(selected|accent)/);
    expect(screen).not.toMatch(/borderWidth:\s*more \? 1\.5/);
    expect(read('components/LedgerModeCards.tsx')).not.toMatch(/borderWidth:\s*2\b/);
  });
});
