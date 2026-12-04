/**
 * A wage run for more than 100 people. The server takes at most 100 lines per
 * run (and one pay period), so the phone and the web split what was chosen into
 * runs of 100 and send them one after another. Each chunk keeps its own run id
 * and line ids (callers cache them by `key`), so sending the same chunk again
 * replays on the server instead of paying twice.
 */
export const WAGE_RUN_MAX_LINES = 100;

export interface WageRunChunk<T> {
  readonly periodStart: string;
  /** Set only when people are paid to different last days (someone who left); else the caller's own end. */
  readonly periodEnd?: string;
  /** Same people, same period: same key. Cache the run id and each line's payment id under it. */
  readonly key: string;
  readonly lines: readonly T[];
}

/** People grouped by pay period (the server takes one period per run), then cut into chunks of 100. */
export function planWageRuns<T extends { readonly memberId: string }>(
  lines: readonly T[],
  periodStartOf: (memberId: string) => string | undefined,
  size: number = WAGE_RUN_MAX_LINES,
  periodEndOf?: (memberId: string) => string | undefined,
): WageRunChunk<T>[] {
  const byPeriod = new Map<string, T[]>();
  for (const line of lines) {
    const from = periodStartOf(line.memberId);
    const to = periodEndOf?.(line.memberId);
    const k = to ? `${from}|${to}` : from;
    if (from && k) byPeriod.set(k, [...(byPeriod.get(k) ?? []), line]);
  }
  const chunks: WageRunChunk<T>[] = [];
  for (const [k, all] of byPeriod) {
    const [periodStart = '', periodEnd] = k.split('|');
    for (let i = 0; i < all.length; i += size) {
      const part = all.slice(i, i + size);
      chunks.push({
        periodStart,
        ...(periodEnd ? { periodEnd } : {}),
        key: `${k}:${part.map((l) => l.memberId).join(',')}`,
        lines: part,
      });
    }
  }
  return chunks;
}

export interface WageBatchResult<T> {
  readonly paid: readonly T[];
  /** The people still unpaid, with what stopped them. */
  readonly unpaid: readonly { readonly line: T; readonly error: unknown }[];
}

/**
 * Send every chunk, one at a time. A failed chunk does not stop the rest (they
 * are different people), and nobody in it is reported paid. Retrying the whole
 * selection is safe: a chunk that went through replays, one that did not is sent.
 */
export async function sendWageRuns<T>(
  chunks: readonly WageRunChunk<T>[],
  send: (chunk: WageRunChunk<T>) => Promise<unknown>,
  onProgress?: (done: number, total: number) => void,
): Promise<WageBatchResult<T>> {
  const paid: T[] = [];
  const unpaid: { line: T; error: unknown }[] = [];
  let done = 0;
  onProgress?.(0, chunks.length);
  for (const chunk of chunks) {
    try {
      await send(chunk);
      paid.push(...chunk.lines);
    } catch (error) {
      for (const line of chunk.lines) unpaid.push({ line, error });
    }
    done += 1;
    onProgress?.(done, chunks.length);
  }
  return { paid, unpaid };
}
