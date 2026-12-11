/**
 * The real disk behind `LocalFilesPort` (loaded lazily by `localFiles.ts`): the two phone-only stores in the app's
 * document folder. Kept out of `files.ts` so the rest stays testable without
 * expo-file-system. Not backed up on purpose: thumbnails and caches
 * (`thumbStore`), the receipt upload queue, voice clips and SMS review drafts.
 */

import * as FileSystem from 'expo-file-system';

import { readIndex } from '../propertyDocs';
import { docFileName, type DocIndex } from '../propertyDocsPure';
import type { LocalFileInfo, LocalFilesPort } from './files';

const doc = () => FileSystem.Paths.document;
const fileAt = (path: string) => new FileSystem.File(doc(), ...path.split('/'));

export const localFilesImpl: LocalFilesPort = {
  async list(ownerId) {
    const out: LocalFileInfo[] = [];
    // Receipt photos: only this account's folder, never a `.part` download left behind.
    if (/^[A-Za-z0-9-]{1,64}$/.test(ownerId)) {
      const dir = new FileSystem.Directory(doc(), 'personal-photos', ownerId);
      if (dir.exists) {
        for (const entry of dir.list()) {
          if (entry instanceof FileSystem.File && !entry.name.endsWith('.part') && entry.size > 0) {
            out.push({
              kind: 'photo',
              path: `personal-photos/${ownerId}/${entry.name}`,
              size: entry.size,
            });
          }
        }
      }
    }
    // Rental, vehicle and child documents: whatever the index lists and the disk really holds.
    for (const [propertyId, docs] of Object.entries(await readIndex())) {
      for (const d of docs) {
        const path = `property-docs/${propertyId}/${docFileName(d)}`;
        const f = fileAt(path);
        if (f.exists && f.size > 0) out.push({ kind: 'propertyDoc', path, size: f.size });
      }
    }
    return out;
  },
  read: async (path) => fileAt(path).bytes(),
  exists: (path) => {
    try {
      return fileAt(path).exists;
    } catch {
      return false;
    }
  },
  async write(path, bytes) {
    const f = fileAt(path);
    f.parentDirectory.create({ intermediates: true, idempotent: true });
    f.create({ intermediates: true });
    f.write(bytes);
  },
  readDocIndex: readIndex,
  async writeDocIndex(index: DocIndex) {
    const root = new FileSystem.Directory(doc(), 'property-docs');
    root.create({ intermediates: true, idempotent: true });
    const f = new FileSystem.File(root, 'index.json');
    if (!f.exists) f.create({ intermediates: true });
    f.write(JSON.stringify(index));
  },
};
