/**
 * Where an `OverflowMenu` card sits, as plain arithmetic so it can be tested
 * without a device.
 *
 * Given the pressed control's window rectangle (`anchor`), the card drops just
 * below it. When there is not enough room below and more room above, it flips
 * and opens upward instead. Either way the card is clamped inside the screen
 * and the safe area: a control half scrolled under the status bar or the
 * navigation bar never pushes the card off screen. `room` is the height the
 * card may use, so a long menu scrolls inside it rather than running off the
 * edge.
 *
 * A null anchor is a header ⋮ that was not measured: the card keeps the header's
 * top-right corner.
 */

export interface AnchorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OverflowMenuPlacementInput {
  anchor: AnchorRect | null;
  window: { width: number; height: number };
  insets: { top: number; bottom: number };
  /** Space between the control and the card. */
  gap: number;
  /** Minimum space kept between the card and a screen edge. */
  margin: number;
  /** Room kept free under (or over) the card when it runs long. */
  foot: number;
  /** The card's expected height: measured content, or an estimate before layout. */
  estimate: number;
  /** The card's minimum width, so it is never pushed past the start edge. */
  cardWidth: number;
  rtl: boolean;
  /** Header fallback: distance of the card from the trailing edge with no anchor. */
  headerEnd: number;
}

export interface OverflowMenuPlacement {
  /** Opens upward from the control (transform origin at the bottom). */
  above: boolean;
  /** Distance from the window top, when the card opens downward. */
  top?: number;
  /** Distance from the window bottom, when the card opens upward. */
  bottom?: number;
  /** Distance from the trailing edge (right in LTR, left in RTL). */
  end: number;
  /** The most height the card may take before it scrolls. */
  room: number;
}

/** Header height under the status bar, where an unanchored menu drops from. */
const HEADER_DROP = 56;

export function placeOverflowMenu(input: OverflowMenuPlacementInput): OverflowMenuPlacement {
  const { anchor, window, insets, gap, margin, foot, estimate, cardWidth, rtl } = input;
  const minTop = insets.top + margin;
  const minBottom = insets.bottom + margin;

  if (!anchor) {
    const top = insets.top + HEADER_DROP;
    return {
      above: false,
      top,
      end: input.headerEnd,
      room: Math.max(0, window.height - top - insets.bottom - foot),
    };
  }

  // Horizontal: the card's trailing edge lines up with the control's, but never
  // closer than `margin` to either edge of the screen.
  const trailing = rtl ? anchor.x : window.width - (anchor.x + anchor.width);
  const end = Math.max(margin, Math.min(trailing, window.width - cardWidth - margin));

  // Vertical: the room on each side of the control, inside the safe area.
  const belowTop = Math.max(minTop, anchor.y + anchor.height + gap);
  const roomBelow = window.height - insets.bottom - foot - belowTop;
  const aboveBottom = Math.max(minBottom, window.height - anchor.y + gap);
  const roomAbove = window.height - aboveBottom - insets.top - foot;

  const above = roomBelow < estimate && roomAbove > roomBelow;
  if (above) {
    return { above, bottom: aboveBottom, end, room: Math.max(0, roomAbove) };
  }
  // Downward. When the control sits so low that even this side has less room
  // than the card needs, slide the card up so it ends at the safe area rather
  // than being cut off, never above the top inset.
  const maxTop = window.height - insets.bottom - foot - estimate;
  const top = roomBelow < estimate ? Math.max(minTop, Math.min(belowTop, maxTop)) : belowTop;
  return {
    above,
    top,
    end,
    room: Math.max(0, window.height - insets.bottom - foot - top),
  };
}
