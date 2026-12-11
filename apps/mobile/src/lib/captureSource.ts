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

/** Which widget surface opened the app: the Speak mic, the scanner, the photo picker, or quick add. */
export type WidgetTapKind = 'speak' | 'scan' | 'gallery' | 'capture' | 'other';

/**
 * The kind of a widget tap, from the incoming link, or null when the link is not
 * a widget's (no `src=widget`). Only the path and which flag is present are read.
 */
export function widgetTapKind(url: URL): WidgetTapKind | null {
  if (url.searchParams.get(WIDGET_SRC_PARAM) !== WIDGET_SRC) return null;
  const first = url.pathname.replace(/^\/+/, '').split('/')[0] || url.hostname;
  if (first === 'voice') return 'speak';
  if (first === 'capture') {
    if (url.searchParams.has('scan')) return 'scan';
    if (url.searchParams.has('gallery')) return 'gallery';
    return 'capture';
  }
  return 'other';
}

/** How long the same scanner or photo link is treated as one tap. */
export const WIDGET_TAP_REPEAT_MS = 10 * 60 * 1000;

/**
 * Decides whether a widget link is a new tap. Android delivers a scanner or
 * photo link a second time when it returns from the camera, so the same link
 * within `WIDGET_TAP_REPEAT_MS` is not counted again. Speak and quick add have
 * no such echo, so each of their links counts.
 */
export function widgetTapGate(): (path: string, kind: WidgetTapKind, now: number) => boolean {
  const seen = new Map<string, number>();
  return (path, kind, now) => {
    if (kind !== 'scan' && kind !== 'gallery') return true;
    const at = seen.get(path);
    if (at !== undefined && now - at < WIDGET_TAP_REPEAT_MS) return false;
    seen.set(path, now);
    return true;
  };
}
