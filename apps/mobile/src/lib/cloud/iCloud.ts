/**
 * iCloud Drive, as a place to keep the same sealed backup file Drive holds.
 *
 * Files live in the app's own ubiquity container (iCloud.app.wavs.mobile), so
 * no server and no OAuth: the user's iCloud account is the grant. The blob is
 * already XChaCha20-Poly1305 sealed by the engine; the escrowed key (Standard
 * tier) sits beside it in the same folder, exactly as in Drive's appDataFolder.
 *
 * There are no tokens to speak of. A fixed placeholder satisfies the shared
 * interface, and `ensureValid` is where signed-out turns into the same 401 the
 * engine already treats as "link is dead".
 */

import { Platform } from 'react-native';

import type { ICloudFileInfo } from '../../../modules/waves-icloud';
import { CloudHttpError } from './http';
import type { CloudFile, CloudProvider, CloudTokens } from './types';

type IcloudModule = typeof import('../../../modules/waves-icloud');

/** Loaded on first use, like the Google module, to stay out of the cold-start graph. */
let cached: IcloudModule['nativeICloud'] | undefined;
function loadNative(): IcloudModule['nativeICloud'] {
  if (Platform.OS !== 'ios') return null;
  if (cached !== undefined) return cached;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  cached ??= (require('../../../modules/waves-icloud') as IcloudModule).nativeICloud;
  return cached;
}

/** Test seam: vitest cannot mock a lazy `require`, so tests hand the module in. */
export function setNativeICloudForTests(native: IcloudModule['nativeICloud']): void {
  cached = native;
}

/**
 * Remote kill switch: feature_flags row `icloud_backup_off`, enabled=true,
 * rollout 100 turns iCloud off (no row = on). Set from _layout; not persisted,
 * so it bites once the flag table has been read on a launch.
 */
let killed = false;
export function setICloudKilled(value: boolean): void {
  killed = value;
}

const TOKENS: CloudTokens = { accessToken: 'icloud', refreshToken: null, expiresAt: null };

/**
 * A file's id is `name#modifiedAt`, not just its name. The engine deletes the
 * previous canonical file by id *after* committing the new one over the same
 * name; with name-only ids that delete would remove the new backup. With a
 * stamp, deleting a replaced generation is a no-op.
 */
const idOf = (name: string, modifiedAt: number | null): string => `${name}#${modifiedAt ?? ''}`;
const parseId = (id: string): { name: string; stamp: string } => {
  const at = id.lastIndexOf('#');
  return at < 0 ? { name: id, stamp: '' } : { name: id.slice(0, at), stamp: id.slice(at + 1) };
};

const toFile = (info: ICloudFileInfo): CloudFile => ({
  remoteId: idOf(info.name, info.modifiedAt),
  name: info.name,
  size: info.size > 0 ? info.size : 0,
  modifiedAt: info.modifiedAt ?? null,
});

/** Native errors carry a code; map them onto the HTTP shapes the engine knows. */
function mapError(error: unknown): never {
  const code = (error as { code?: string } | null)?.code;
  const message = error instanceof Error ? error.message : String(error);
  if (code === 'E_ICLOUD_SIGNED_OUT' || code === 'E_ICLOUD_CONTAINER') {
    throw new CloudHttpError(401, message);
  }
  if (code === 'E_ICLOUD_QUOTA')
    throw new CloudHttpError(
      507,
      JSON.stringify({ error: { errors: [{ reason: 'storageQuotaExceeded' }] } }),
    );
  throw error;
}

function native() {
  const nativeICloud = loadNative();
  if (!nativeICloud) throw new CloudHttpError(401, 'iCloud is not available in this build');
  return nativeICloud;
}

async function call<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    return mapError(error);
  }
}

export const iCloud: CloudProvider = {
  id: 'icloud',
  label: 'iCloud',
  // Sync and cheap: signed in on iOS with the module in this build. Whether the
  // container resolves is checked asynchronously in `ensureValid`.
  isConfigured: () => {
    if (killed) return false;
    try {
      return loadNative()?.isSignedIn() ?? false;
    } catch {
      return false; // a native fault must never reach the backup UI
    }
  },
  ambient: () => (iCloud.isConfigured() ? TOKENS : null),
  connect: async () =>
    (await iCloud.ensureValid(TOKENS).then(
      () => true,
      () => false,
    ))
      ? TOKENS
      : null,
  async ensureValid(tokens) {
    const module = native();
    if (!module.isSignedIn() || !(await call(() => module.isContainerReachable()))) {
      throw new CloudHttpError(401, 'iCloud is signed out or unreachable');
    }
    return tokens;
  },
  // iCloud does not reveal the Apple ID address.
  account: async () => null,
  async find(_tokens, name) {
    const files = await call(() => native().list());
    const found = files.find((f) => f.name === name);
    return found ? toFile(found) : null;
  },
  async list(_tokens, prefix) {
    return (await call(() => native().list())).filter((f) => f.name.startsWith(prefix)).map(toFile);
  },
  async put(_tokens, name, content, existingId) {
    // An overwrite keeps the file's name; nothing else to do natively.
    void existingId;
    return toFile(await call(() => native().write(name, content)));
  },
  async commit(_tokens, remoteId, name) {
    const moved = await call(() => native().rename(parseId(remoteId).name, name));
    // The engine checks the id survives a commit, as a Drive id does a rename.
    return { ...toFile(moved), remoteId };
  },
  async read(_tokens, remoteId) {
    return call(() => native().read(parseId(remoteId).name));
  },
  async remove(_tokens, remoteId) {
    const { name, stamp } = parseId(remoteId);
    const current = (await call(() => native().list())).find((f) => f.name === name);
    // Gone already, or replaced by a newer generation: nothing of ours to delete.
    if (!current || (stamp && stamp !== String(current.modifiedAt ?? ''))) return;
    await call(() => native().remove(name));
  },
};
