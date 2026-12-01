#!/usr/bin/env node
// Fails when the App Clip is bigger than 5 MB (the spec's budget; Apple's hard
// limit is 15 MB uncompressed, thinned). Usage: node scripts/clip-size.mjs <path/to/WavesClip.app>
// This sums the bundle's files; the final number is Xcode's App Thinning Size Report on the archive.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const LIMIT = 5 * 1024 * 1024;
const root = process.argv[2];
if (!root) {
  console.error('usage: clip-size.mjs <WavesClip.app>');
  process.exit(2);
}
const size = (path) => {
  const stat = statSync(path);
  return stat.isDirectory()
    ? readdirSync(path).reduce((sum, name) => sum + size(join(path, name)), 0)
    : stat.size;
};
const bytes = size(root);
console.log(`${root}: ${(bytes / 1024 / 1024).toFixed(2)} MB (limit 5 MB)`);
process.exit(bytes > LIMIT ? 1 : 0);
