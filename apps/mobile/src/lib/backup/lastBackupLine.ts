/**
 * The "Last backup" line on the Backup screen's top card, once Drive is linked.
 *
 * Three states and only three:
 *
 * - **never**: linked, and nothing has ever landed. "No backup yet".
 * - **ok**: the newest thing that happened is a backup that landed. "Last
 *   backup: 11 Dec 2026, 9:13 PM · 2 hours ago".
 * - **failed**: the newest thing that happened is a run that broke (a thrown
 *   error, or a run the app was killed in the middle of). Said plainly, with a
 *   retry beside it, and with the last good one still named when there is one,
 *   because "it failed" alone reads as "you have no backup".
 *
 * A failure older than the last success is history, not news, so it does not
 * count. A refusal ("on mobile data and set to Wi‑Fi only") is not a failure
 * either and never reaches this function; see `settings.ts`.
 *
 * Pure, so the screen's most important sentence can be tested without a phone.
 */

export type LastBackupStatus =
  | { readonly kind: 'never' }
  | { readonly kind: 'ok'; readonly at: number }
  | { readonly kind: 'failed'; readonly failedAt: number; readonly lastOkAt: number | null };

export function lastBackupStatus(
  last: { readonly at: number } | null,
  failedAt: number | null,
): LastBackupStatus {
  if (failedAt !== null && (last === null || failedAt > last.at)) {
    return { kind: 'failed', failedAt, lastOkAt: last?.at ?? null };
  }
  if (last) return { kind: 'ok', at: last.at };
  return { kind: 'never' };
}

export interface LastBackupCopy {
  /** "No backup yet" */
  readonly never: string;
  /** "Last backup: {when}" */
  readonly ok: string;
  /** "Last backup failed" */
  readonly failed: string;
  /** "Last backup failed. Last good one: {when}" */
  readonly failedSince: string;
}

export interface LastBackupLine {
  readonly text: string;
  readonly tone: 'muted' | 'negative';
  /** Whether a "Try again" belongs beside the line. */
  readonly retry: boolean;
}

/**
 * The words for a status. `when` turns an epoch into the date, time and
 * relative age ("11 Dec 2026, 9:13 PM · 2 hours ago"); it is passed in so the
 * locale's formatters stay with the screen.
 */
export function lastBackupLine(
  status: LastBackupStatus,
  copy: LastBackupCopy,
  when: (at: number) => string,
): LastBackupLine {
  switch (status.kind) {
    case 'never':
      return { text: copy.never, tone: 'muted', retry: false };
    case 'ok':
      return { text: copy.ok.replace('{when}', when(status.at)), tone: 'muted', retry: false };
    case 'failed':
      return {
        text:
          status.lastOkAt === null
            ? copy.failed
            : copy.failedSince.replace('{when}', when(status.lastOkAt)),
        tone: 'negative',
        retry: true,
      };
  }
}
