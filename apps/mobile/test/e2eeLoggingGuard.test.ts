import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const root = join(__dirname, '../src/e2ee');
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sourceFiles(path) : path.endsWith('.ts') ? [path] : [];
  });
}

describe('E2EE logging boundary', () => {
  it('does not log debug output or plaintext-bearing values', () => {
    const violations: string[] = [];
    for (const file of sourceFiles(root)) {
      const source = readFileSync(file, 'utf8');
      if (/console\.(?:log|info|debug)\s*\(/.test(source))
        violations.push(`${file}: debug console call`);
      if (/console\.[a-z]+\s*\([^)]*\b(?:plaintext|ops|records)\b/.test(source)) {
        violations.push(`${file}: content passed to console`);
      }
    }
    expect(violations).toEqual([]);
  });
});
