/**
 * The language packs on this phone: which are here, downloading one, deleting
 * one. Nothing is downloaded unless the person asks for it in Settings.
 *
 * A pack counts as installed when its unpacked file is there at its exact size;
 * the native side only gives a file its final name after checking its hash.
 */

import { useSyncExternalStore } from 'react';
import { Directory, File, Paths } from 'expo-file-system';

import { recordConnection } from '@/lib/netLog';
import { listenModule } from '@/lib/voiceListenModule';
import {
  downloadSize,
  packDownloads,
  packFileName,
  packFor,
  packUrl,
  VAD_FILE,
  VOICE_PACKS,
  type PackFile,
  type PackLanguage,
  type VoicePack,
} from '@/lib/voicePacksPure';

const FOLDER = 'voice-packs';

export type PackFailure = 'download' | 'space';

export interface PacksState {
  readonly installed: ReadonlySet<PackLanguage>;
  /** The one download running, with its progress 0…1. */
  readonly downloading: { readonly language: PackLanguage; readonly progress: number } | null;
}

let state: PacksState | null = null;
let abort: AbortController | null = null;
const listeners = new Set<() => void>();

function set(next: PacksState): void {
  state = next;
  for (const listener of [...listeners]) listener();
}

function onPhone(file: PackFile): File {
  return new File(new Directory(Paths.document, FOLDER), packFileName(file));
}

function isWhole(file: PackFile): boolean {
  try {
    const found = onPhone(file);
    return found.exists && found.size === file.bytes;
  } catch {
    return false;
  }
}

function readInstalled(): ReadonlySet<PackLanguage> {
  if (!listenModule()?.isSupported() || !isWhole(VAD_FILE)) return new Set();
  return new Set(VOICE_PACKS.filter((p) => isWhole(p.file)).map((p) => p.language));
}

export function getPacks(): PacksState {
  state ??= { installed: readInstalled(), downloading: null };
  return state;
}

export function usePacks(): PacksState {
  return useSyncExternalStore(subscribe, getPacks, getPacks);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The pack worth offering for `language`: one exists, this phone can use it, and it is not here yet. */
export function packToOffer(language: string): VoicePack | null {
  const pack = packsSupported() ? packFor(language) : null;
  return pack && !getPacks().installed.has(pack.language) ? pack : null;
}

/** Whether this phone and build can use a pack at all. */
export function packsSupported(): boolean {
  return listenModule()?.isSupported() ?? false;
}

export interface InstalledPack {
  readonly pack: VoicePack;
  readonly uri: string;
  readonly vadUri: string;
}

/** The pack to listen in `language` with, when it is on the phone. */
export function installedPack(language: string): InstalledPack | null {
  const pack = packFor(language);
  if (!pack || !getPacks().installed.has(pack.language)) return null;
  return { pack, uri: onPhone(pack.file).uri, vadUri: onPhone(VAD_FILE).uri };
}

/** What downloading a pack would fetch now, in bytes. */
export function packDownloadSize(pack: VoicePack): number {
  return downloadSize(packDownloads(pack, isWhole(VAD_FILE)));
}

/**
 * Download and check a pack. Resolves null when it is ready or was cancelled,
 * else why it is not. One download at a time.
 */
export async function downloadPack(pack: VoicePack): Promise<PackFailure | null> {
  const native = listenModule();
  if (!native || getPacks().downloading) return null;
  const files = packDownloads(pack, isWhole(VAD_FILE));
  const total = downloadSize(files);
  // Room for the download and the unpacked copy side by side, for a moment.
  const needed = total + files.reduce((sum, file) => sum + file.bytes, 0);
  if (Paths.availableDiskSpace > 0 && Paths.availableDiskSpace < needed * 1.2) return 'space';

  const running = new AbortController();
  abort = running;
  let done = 0;
  const progress = (bytes: number): void => {
    const value = Math.min(1, (done + bytes) / total);
    const shown = state?.downloading?.progress ?? -1;
    // Whole percents only: the engine reports many times a second.
    if (value - shown >= 0.01 || value === 1) {
      set({ ...getPacks(), downloading: { language: pack.language, progress: value } });
    }
  };
  progress(0);
  try {
    for (const file of files) {
      const temp = new File(Paths.cache, file.name);
      if (temp.exists) temp.delete();
      const url = packUrl(file);
      const startedAt = Date.now();
      let ok = false;
      try {
        await File.createDownloadTask(url, temp, {
          signal: running.signal,
          onProgress: ({ bytesWritten }) => progress(bytesWritten),
        }).downloadAsync();
        ok = true;
      } finally {
        recordConnection({
          method: 'GET',
          url,
          startedAt,
          durationMs: Date.now() - startedAt,
          status: ok ? 200 : null,
        });
        if (!ok && temp.exists) temp.delete();
      }
      if (running.signal.aborted) return null;
      if (!(await native.unpack(temp.uri, onPhone(file).uri, file.sha256))) return 'download';
      done += file.downloadBytes;
    }
    return null;
  } catch {
    return running.signal.aborted ? null : 'download';
  } finally {
    if (abort === running) abort = null;
    set({ installed: readInstalled(), downloading: null });
  }
}

export function cancelPackDownload(): void {
  abort?.abort();
}

/** Delete a pack, and the shared file with the last one. */
export async function deletePack(language: PackLanguage): Promise<void> {
  const pack = packFor(language);
  if (!pack) return;
  await listenModule()?.unload();
  const others = VOICE_PACKS.some((p) => p.language !== language && isWhole(p.file));
  for (const file of others ? [pack.file] : [pack.file, VAD_FILE]) {
    try {
      const found = onPhone(file);
      if (found.exists) found.delete();
    } catch {
      // Still listed below when it could not be deleted.
    }
  }
  set({ ...getPacks(), installed: readInstalled() });
}
