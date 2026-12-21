/** SVG transforms about a pivot, as `matrix(...)` strings, so a part can turn or shear on the UI thread. */

function f(v: number, digits = 5): string {
  'worklet';
  return v.toFixed(digits);
}

/**
 * Rotate by `deg` (clockwise on screen) and shear the y axis by `shear` (the tip travels more than
 * the root), both about (px, py), scale y by `sy` about the same point, then move by (dx, dy).
 */
export function aboutMatrix(
  px: number,
  py: number,
  deg: number,
  shear: number,
  sy: number,
  dx: number,
  dy: number,
): string {
  'worklet';
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  // L = R * K * S, with K = [1 0; shear 1] and S = [1 0; 0 sy].
  const a = c - s * shear;
  const b = s + c * shear;
  const cc = -s * sy;
  const d = c * sy;
  const e = px - (a * px + cc * py) + dx;
  const g = py - (b * px + d * py) + dy;
  return `matrix(${f(a)} ${f(b)} ${f(cc)} ${f(d)} ${f(e, 3)} ${f(g, 3)})`;
}
