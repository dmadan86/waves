import { File, Paths } from 'expo-file-system';

/**
 * A picture of the manta's first frame, saved on this phone, shown the instant a manta mounts and
 * blended into the live 3D one on its first frame (the GL context and model take a moment).
 * Bump the name when the model or camera changes so a stale picture is never shown.
 */
export const posterFile = (): File => new File(Paths.cache, 'manta-poster-v1.png');
let posterUri: string | null | undefined;
export function readPoster(): string | null {
  if (posterUri === undefined) {
    try {
      const file = posterFile();
      posterUri = file.exists ? file.uri : null;
    } catch {
      posterUri = null;
    }
  }
  return posterUri;
}
export function setPosterUri(uri: string): void {
  posterUri = uri;
}
