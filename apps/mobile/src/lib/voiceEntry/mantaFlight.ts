/** Where the one flying manta sits: its fixed base box is moved and scaled onto a target rect. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The base box sits at the screen's top-left, so its centre must land on the target's centre. */
export function spotTransform(
  target: Rect,
  base: { w: number; h: number },
): { x: number; y: number; scale: number } {
  return {
    x: target.x + target.w / 2 - base.w / 2,
    y: target.y + target.h / 2 - base.h / 2,
    scale: base.w > 0 ? target.w / base.w : 1,
  };
}
