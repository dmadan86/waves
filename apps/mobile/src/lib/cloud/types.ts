/**
 * The shape a personal-cloud backend is reduced to.
 *
 * Only Google Drive implements this today, and that is deliberate — but the
 * seam stays because the interesting part of "back up somewhere that is yours"
 * is the *somewhere*, and Dropbox, OneDrive and Box are the same three calls
 * with different endpoints. An earlier version of this file carried all four
 * (PR #164, deleted by #393 when receipt images moved to R2); this one is the
 * ledger-backup half of that, narrowed to one provider so there is exactly one
 * OAuth console dependency to set up rather than four.
 *
 * The interface is deliberately not about images. A personal backup is one
 * small named blob of text that gets read back whole, so the provider only has
 * to find it, write it, and hand it back — no folder trees, no thumbnails, no
 * partial reads.
 */

/** Every backend this build knows how to talk to. */
export type CloudProviderId = 'gdrive' | 'icloud';

export const CLOUD_PROVIDER_IDS: readonly CloudProviderId[] = ['gdrive', 'icloud'];

/** OAuth tokens for one provider, as stored in the keystore. */
export interface CloudTokens {
  readonly accessToken: string;
  /** Null when the provider issued no refresh token (re-auth needed on expiry). */
  readonly refreshToken: string | null;
  /** Epoch ms the access token expires, or null when the provider didn't say. */
  readonly expiresAt: number | null;
}

/** One file in the provider's app storage, as the backup engine sees it. */
export interface CloudFile {
  /** The provider's own id — the handle for a later read or overwrite. */
  readonly remoteId: string;
  readonly name: string;
  /** Bytes, or 0 when the provider did not report a size. */
  readonly size: number;
  /** Epoch ms of the last write, or null when the provider did not say. */
  readonly modifiedAt: number | null;
}

export interface UploadControl {
  signal?: AbortSignal;
  onProgress?: (sent: number, total: number) => void;
}

export interface CloudProvider {
  readonly id: CloudProviderId;
  readonly label: string;
  /** False when this build has no client id — "Connect" is inert, not broken. */
  isConfigured(): boolean;
  /**
   * Tokens that exist without any sign-in step of ours (iCloud rides the
   * device's own account). Null when this provider always needs `connect()`.
   */
  ambient?(): CloudTokens | null;
  /** Interactive OAuth. Resolves to tokens, or null if the user cancelled. */
  connect(): Promise<CloudTokens | null>;
  /** Tokens good to use now, refreshed first if they are near expiry. */
  ensureValid(tokens: CloudTokens): Promise<CloudTokens>;
  /**
   * Which account these tokens belong to, for the "Google account" row.
   * Null when the provider will not say under the scopes we hold — the screen
   * then names the provider without naming the person, rather than guessing.
   */
  account(tokens: CloudTokens): Promise<string | null>;
  /** The named file in the app's private storage, or null when absent. */
  find(tokens: CloudTokens, name: string): Promise<CloudFile | null>;
  /**
   * Write `content` as `name`. `existingId` overwrites that file in place;
   * null creates a new one. Resolves with the stored file.
   */
  put(
    tokens: CloudTokens,
    name: string,
    content: string,
    existingId: string | null,
    control?: UploadControl,
  ): Promise<CloudFile>;
  /**
   * Every file in app storage whose name starts with `prefix` (the backup's file
   * blobs). Optional: a provider without it simply backs up no files.
   */
  list?(tokens: CloudTokens, prefix: string): Promise<CloudFile[]>;
  /** Atomically publish a verified staging file by renaming it. */
  commit?(tokens: CloudTokens, remoteId: string, name: string): Promise<CloudFile>;
  /** Read a file's whole text back. */
  read(tokens: CloudTokens, remoteId: string, signal?: AbortSignal): Promise<string>;
  /**
   * Delete a file from the app's private storage, for good.
   *
   * Added for the escrowed backup key: turning Extra protection on means the
   * copy of the key kept beside the blob has to actually leave the folder, and
   * "overwrite it with something harmless" is not the same promise. A file that
   * is already gone is a success, not an error — the delete runs after a
   * re-seal that may have been retried, and a second attempt must not report a
   * failure for work the first one finished.
   */
  remove(tokens: CloudTokens, remoteId: string): Promise<void>;
  /** Best-effort token revocation on unlink. Optional; failure is not fatal. */
  revoke?(tokens: CloudTokens): Promise<void>;
}
