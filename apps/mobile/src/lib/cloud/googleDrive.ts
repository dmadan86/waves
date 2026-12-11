/**
 * Google Drive, as a place to keep one encrypted backup file.
 *
 * The scope is `drive.appdata` and nothing else. That is the narrowest thing
 * Google offers: it grants access to a hidden per-application folder — the
 * *appDataFolder* — and to nothing whatsoever in the user's visible Drive. The
 * app cannot list their documents, cannot read a photo, cannot be tricked into
 * it, because the token was never issued for it. The wider `drive.file` scope
 * the deleted receipt-backup version used would have put the backup in the
 * user's own file list, which reads as tidier and is strictly more access than
 * this needs; `drive` (full) is never requested and never should be.
 *
 * What the user sees in exchange for the narrow scope: the file does not show
 * up in their Drive. It is still theirs — Drive's storage settings list the app
 * and offer "Delete hidden app data", and the quota it uses is their quota —
 * but they cannot open it, and it would be meaningless if they did, because it
 * is sealed with a key Google does not have (see `backup/recoveryKey.ts`).
 *
 * Backups are staged privately, verified, then renamed to the canonical name.
 * The previous canonical file is removed only after that commit succeeds.
 */

import { isExpired } from './oauth';
import { CloudHttpError, requestJson, requestRaw, requestText, uploadRaw } from './http';
import { isConfigured as clientConfigured } from './config';
import {
  nativeAuthAvailable,
  nativeAuthorize,
  nativeReauthorize,
  nativeRevoke,
} from './nativeGoogle';
import type { CloudFile, CloudProvider, CloudTokens, UploadControl } from './types';

/** Where a grant is handed back when somebody unlinks. */
const REVOCATION_ENDPOINT = 'https://oauth2.googleapis.com/revoke';

/** The hidden per-app folder. Not an id we look up — Drive accepts the alias. */
const APP_DATA = 'appDataFolder';
/** The fields worth asking for; Drive returns only what it is asked for. */
const FILE_FIELDS = 'id,name,size,modifiedTime';

function authHeader(tokens: CloudTokens): Record<string, string> {
  return { Authorization: `Bearer ${tokens.accessToken}` };
}

/** Drive reports `size` as a string of bytes, and omits it for some kinds. */
function toFile(raw: Record<string, unknown>): CloudFile {
  const modified = typeof raw.modifiedTime === 'string' ? Date.parse(raw.modifiedTime) : NaN;
  const size = Number(raw.size);
  return {
    remoteId: String(raw.id ?? ''),
    name: typeof raw.name === 'string' ? raw.name : '',
    size: Number.isFinite(size) && size > 0 ? size : 0,
    modifiedAt: Number.isFinite(modified) ? modified : null,
  };
}

export const googleDrive: CloudProvider = {
  id: 'gdrive',
  label: 'Google Drive',
  // Both halves have to hold: a project to ask consent for, and a build that
  // carries the module able to ask.
  isConfigured: () => clientConfigured('gdrive') && nativeAuthAvailable(),
  connect: () => nativeAuthorize(),

  /**
   * A token good to use now, asked for again when the one held is stale.
   *
   * There is no refresh token to present — Play services keeps the grant — so
   * "refreshing" is asking for the scopes a second time. That is silent while
   * the consent stands, and it is exactly what stops standing when somebody
   * revokes access in their Google account settings: Google then has a decision
   * to put to them, which cannot be done from a background backup, and the
   * request comes back with nothing.
   *
   * Nothing is the same dead grant a rejected refresh used to be, so it becomes
   * the same 401 a Drive call would produce and the one caller-side predicate
   * (`isAuthFailure`) recognises it. Anything else thrown here is a transport
   * failure and is left alone: treating a bad minute of signal as a dead link
   * would unlink somebody from their own backup.
   */
  async ensureValid(tokens: CloudTokens): Promise<CloudTokens> {
    if (!isExpired(tokens)) return tokens;
    const renewed = await nativeReauthorize(tokens);
    if (!renewed) throw new CloudHttpError(401, 'the Drive authorization is no longer granted');
    return renewed;
  },

  /**
   * The signed-in Google account's address, for the screen's "Google account"
   * row. `drive.about.get` is reachable under `drive.appdata`, but the exact
   * set of scopes Google accepts here has changed before, so a refusal is
   * swallowed: not knowing the address is a cosmetic loss, and widening the
   * scope to `userinfo.email` just to print a string would not be worth it.
   */
  async account(tokens: CloudTokens): Promise<string | null> {
    try {
      const about = await requestJson(
        'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)',
        { headers: authHeader(tokens) },
      );
      const user = about.user as { emailAddress?: string; displayName?: string } | undefined;
      return user?.emailAddress ?? user?.displayName ?? null;
    } catch {
      return null;
    }
  },

  async find(tokens: CloudTokens, name: string): Promise<CloudFile | null> {
    // The name is ours, not the user's, so there is nothing to escape — but the
    // query is a string Drive parses, so quote-strip anyway rather than trust
    // that it stays that way.
    const safe = name.replace(/'/g, '');
    const q = encodeURIComponent(`name='${safe}' and trashed=false`);
    const found = await requestJson(
      `https://www.googleapis.com/drive/v3/files?spaces=${APP_DATA}&q=${q}` +
        `&fields=files(${FILE_FIELDS})&pageSize=10&orderBy=modifiedTime%20desc`,
      { headers: authHeader(tokens) },
    );
    const files = (found.files as Record<string, unknown>[] | undefined) ?? [];
    // Newest wins if a past failure ever left two behind, so a restore reads
    // the most recent backup rather than whichever Drive listed first.
    const best = files
      .map(toFile)
      .filter((file) => file.remoteId.length > 0)
      .sort((a, b) => (b.modifiedAt ?? 0) - (a.modifiedAt ?? 0))[0];
    return best ?? null;
  },

  async list(tokens: CloudTokens, prefix: string): Promise<CloudFile[]> {
    const safe = prefix.replace(/'/g, '');
    const q = encodeURIComponent(`name contains '${safe}' and trashed=false`);
    const out: CloudFile[] = [];
    let page = '';
    do {
      const found = await requestJson(
        `https://www.googleapis.com/drive/v3/files?spaces=${APP_DATA}&q=${q}` +
          `&fields=nextPageToken,files(${FILE_FIELDS})&pageSize=1000${page}`,
        { headers: authHeader(tokens) },
      );
      for (const raw of (found.files as Record<string, unknown>[] | undefined) ?? []) {
        const file = toFile(raw);
        // `contains` matches anywhere in the name; only names that start with the prefix are ours.
        if (file.remoteId && file.name.startsWith(prefix)) out.push(file);
      }
      page = found.nextPageToken
        ? `&pageToken=${encodeURIComponent(String(found.nextPageToken))}`
        : '';
    } while (page);
    return out;
  },

  async put(
    tokens: CloudTokens,
    name: string,
    content: string,
    existingId: string | null,
    control?: UploadControl,
  ): Promise<CloudFile> {
    // An overwrite is a plain media PATCH: the name and the parent are already
    // right, and re-sending `parents` on an update is an error in Drive v3.
    if (existingId) {
      const updated = await requestRaw(
        `https://www.googleapis.com/upload/drive/v3/files/${existingId}` +
          `?uploadType=media&fields=${FILE_FIELDS}`,
        {
          method: 'PATCH',
          headers: { ...authHeader(tokens), 'Content-Type': 'application/json' },
          body: content,
        },
      );
      return toFile(updated);
    }

    // A create has to carry the metadata (the name, and the appDataFolder
    // parent) alongside the bytes, which in Drive v3 means one multipart/related
    // body with the JSON metadata as the first part and the content as the
    // second. Built by hand: the payload is a string we already hold, and
    // FormData would give us multipart/form-data, which Drive does not accept.
    const boundary = `waves-${Math.random().toString(36).slice(2)}-${Date.now()}`;
    const metadata = JSON.stringify({ name, parents: [APP_DATA] });
    const body =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
      `--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n` +
      `--${boundary}--`;

    const created = control
      ? await uploadRaw(
          `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=${FILE_FIELDS}`,
          { ...authHeader(tokens), 'Content-Type': `multipart/related; boundary=${boundary}` },
          body,
          control,
        )
      : await requestRaw(
          `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=${FILE_FIELDS}`,
          {
            method: 'POST',
            headers: {
              ...authHeader(tokens),
              'Content-Type': `multipart/related; boundary=${boundary}`,
            },
            body,
          },
        );
    return toFile(created);
  },

  async commit(tokens, remoteId, name) {
    return toFile(
      await requestJson(
        `https://www.googleapis.com/drive/v3/files/${remoteId}?fields=${FILE_FIELDS}`,
        {
          method: 'PATCH',
          headers: authHeader(tokens),
          body: { name },
        },
      ),
    );
  },

  read(tokens: CloudTokens, remoteId: string, signal?: AbortSignal): Promise<string> {
    return requestText(`https://www.googleapis.com/drive/v3/files/${remoteId}?alt=media`, {
      headers: authHeader(tokens),
      signal,
    });
  },

  /**
   * Delete a file outright. Used for the escrowed backup key when somebody
   * turns Extra protection on, where the whole point is that Google stops
   * holding it.
   *
   * A 404 is treated as done. Drive answers that for a file already deleted,
   * and this call sits at the end of a sequence that can legitimately be run
   * twice — the delete is retried on a later run if it failed the first time —
   * so "it is not there" is exactly the state being asked for.
   */
  async remove(tokens: CloudTokens, remoteId: string): Promise<void> {
    try {
      await requestRaw(`https://www.googleapis.com/drive/v3/files/${remoteId}`, {
        method: 'DELETE',
        headers: authHeader(tokens),
      });
    } catch (error) {
      if (error instanceof CloudHttpError && error.status === 404) return;
      throw error;
    }
  },

  /**
   * Hand the grant back when somebody unlinks, so "disconnect" means it in
   * Google's account settings too and not only in this app's keystore.
   *
   * Two things have to happen, and the local one is not optional: revoking at
   * Google kills the grant, but Play services would keep handing out the token
   * it has already cached until that token expires on its own.
   */
  async revoke(tokens: CloudTokens): Promise<void> {
    // Play services can do this properly — it drops its cached token and tells
    // Google in one go. The HTTP call below is the fallback for a build that
    // somehow has tokens without the module that made them, or for a partial
    // native failure while unlinking: disconnect is best-effort, but if one path
    // to Google failed and another remains, take it.
    try {
      if (await nativeRevoke(tokens)) return;
    } catch {
      // Fall through to HTTP revoke below.
    }
    const token = tokens.refreshToken ?? tokens.accessToken;
    if (!token) return;
    await fetch(REVOCATION_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `token=${encodeURIComponent(token)}`,
    });
  },
};
