/**
 * Where a Review draft was made, when it was not made in the app itself.
 *
 * The mark rides in the capture's `parsed` blob (`parsed.source`), so it needs no
 * column: the watch bridge writes `'watch'`, and every home-screen widget entry
 * writes `'widget'` — the Android silent voice drop directly, and every other
 * widget tap by opening the app with `?src=widget` on its link.
 *
 * It is a label and nothing more: nothing reads it to decide anything. A web
 * page can open the same link, so the value is still checked to be exactly
 * `'widget'` and never copied through as free text.
 */

export type CaptureSource = 'watch' | 'widget';

/** The query param a widget link carries, and the one value it may hold. */
export const WIDGET_SRC_PARAM = 'src';
export const WIDGET_SRC = 'widget';

/** Did the route param say this screen was opened from a home-screen widget? */
export function isWidgetSrc(value: unknown): boolean {
  return value === WIDGET_SRC;
}

/** The source a capture's `parsed` blob names, or null for an in-app capture. */
export function captureSourceOf(parsed: unknown): CaptureSource | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const source = (parsed as { source?: unknown }).source;
  return source === 'watch' || source === 'widget' ? source : null;
}

/**
 * `parsed` with the source stamped on, or untouched when there is none. A null
 * blob stays null when there is nothing to stamp, so an in-app capture is
 * written exactly as before.
 */
export function withCaptureSource(
  parsed: Record<string, unknown> | null,
  source: CaptureSource | null,
): Record<string, unknown> | null {
  if (!source) return parsed;
  return { ...(parsed ?? {}), source };
}
