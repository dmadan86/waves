/**
 * The app's real document folder as a `LocalFilesPort`. A thin shell that loads the
 * expo-file-system code on first use, so the backup screen and the automatic check
 * do not pull the file stores into the cold-start import graph.
 */

import type { LocalFilesPort } from './files';

type Impl = typeof import('./localFilesImpl');
const impl = (): LocalFilesPort =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  (require('./localFilesImpl') as Impl).localFilesImpl;

export const localFilesPort: LocalFilesPort = {
  list: (ownerId) => impl().list(ownerId),
  read: (path) => impl().read(path),
  exists: (path) => impl().exists(path),
  write: (path, bytes) => impl().write(path, bytes),
  readDocIndex: () => impl().readDocIndex(),
  writeDocIndex: (index) => impl().writeDocIndex(index),
};
