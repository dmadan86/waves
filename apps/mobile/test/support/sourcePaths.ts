import { relative, sep } from 'node:path';

/**
 * `path` relative to `from`, always with forward slashes.
 *
 * The source-scanning guards compare paths with literals ('app/voice.tsx') and
 * patterns (/^demo\//). `path.relative` answers with backslashes on Windows, so
 * there an allowlist stops matching and, worse, a pattern can quietly match
 * nothing. Guards name files through this instead.
 */
export function sourcePath(from: string, path: string): string {
  return relative(from, path).split(sep).join('/');
}
