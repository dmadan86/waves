/**
 * Reads the Android voice widget's drop folder and files each sentence in Review.
 *
 * The trampoline writes `<filesDir>/widget-voice/<uuid>.json` (see
 * `plugins/withWavesWidgets.js`, `VOICE_DROP_DIR`) and never opens the app. That
 * folder is private to this app — no other app, link or web page can put a file
 * there — which is why a drop may write a draft on its own while a
 * `waves://voice?heard=` link never does.
 *
 * A file is deleted only once its draft is written; the draft id is the drop id,
 * so a crash between the two refiles the same draft rather than a second one.
 */

import { Platform } from 'react-native';

import { parseWidgetVoiceDrop, type WidgetVoiceDrop } from '@/lib/widgetVoiceDropPure';

/** Keep in step with `VOICE_DROP_DIR` in plugins/withWavesWidgets.js. */
export const VOICE_DROP_DIR = 'widget-voice';

/** More than this in one pass waits for the next one; a widget is tapped, not scripted. */
const MAX_PER_PASS = 25;

type FileSystemModule = typeof import('expo-file-system');

// Lazy, behind a non-throwing check: a build without the native module must
// launch, and only Android has the widget.
function fileSystem(): FileSystemModule | null {
  if (Platform.OS !== 'android') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-file-system') as FileSystemModule;
  } catch {
    return null;
  }
}

export interface PendingDrop {
  readonly drop: WidgetVoiceDrop;
  /** Delete the file once its draft is safely written. */
  readonly remove: () => void;
}

/** Every complete drop waiting, oldest first. Unreadable files are deleted as found. */
export async function pendingWidgetVoiceDrops(): Promise<PendingDrop[]> {
  const fs = fileSystem();
  if (!fs) return [];
  try {
    const dir = new fs.Directory(fs.Paths.document, VOICE_DROP_DIR);
    if (!dir.exists) return [];
    const out: PendingDrop[] = [];
    for (const entry of dir.list()) {
      // `.tmp` is a write still in progress (or one that died); never read it.
      if (!(entry instanceof fs.File) || !entry.name.endsWith('.json')) continue;
      let drop: WidgetVoiceDrop | null = null;
      try {
        drop = parseWidgetVoiceDrop(await entry.text());
      } catch {
        drop = null;
      }
      if (!drop) {
        safeDelete(entry);
        continue;
      }
      out.push({ drop, remove: () => safeDelete(entry) });
    }
    return out.sort((a, b) => a.drop.at - b.drop.at).slice(0, MAX_PER_PASS);
  } catch {
    return [];
  }
}

function safeDelete(file: { delete: () => void }): void {
  try {
    file.delete();
  } catch {
    // Left for the next pass; the draft id keeps a refile from doubling.
  }
}
