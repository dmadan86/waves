/**
 * Cold-start timing marks, logged as one `[startup]` line (dev builds only).
 * `splashLift` is the last mark; it flushes the line.
 */
const t0 = Date.now();
const marks: Record<string, number> = {};

export function startupMark(name: string, rows?: number): void {
  if (typeof __DEV__ === 'undefined' || !__DEV__ || name in marks) return;
  marks[name] = Date.now() - t0;
  if (rows !== undefined) marks[`${name}Rows`] = rows;
  if (name === 'splashLift') console.log(`[startup] ${JSON.stringify(marks)}`);
}
