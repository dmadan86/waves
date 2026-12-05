/**
 * Every prompt-queue slot has its own priority. On a tie the queue picks
 * whichever claimed first, so two asks at the same number take turns by
 * accident of mount order.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..', 'src');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

function slots(): { id: string; priority: number; file: string }[] {
  const found: { id: string; priority: number; file: string }[] = [];
  for (const file of files(SRC)) {
    const text = readFileSync(file, 'utf8');
    const re = /usePromptSlot\(\{\s*id:\s*'([^']+)',\s*priority:\s*([A-Z_]+|\d+)/g;
    for (const [, id, raw] of text.matchAll(re)) {
      const constant = new RegExp(`const ${raw} = (\\d+);`).exec(text)?.[1];
      found.push({ id: id!, priority: Number(constant ?? raw), file });
    }
  }
  return found;
}

describe('prompt priorities', () => {
  it('finds the slots', () => {
    expect(slots().length).toBeGreaterThan(10);
    expect(slots().every((s) => Number.isFinite(s.priority))).toBe(true);
  });

  it('gives every slot a distinct priority', () => {
    const byPriority = new Map<number, string[]>();
    for (const { id, priority } of slots())
      byPriority.set(priority, [...(byPriority.get(priority) ?? []), id]);
    const ties = [...byPriority].filter(([, ids]) => ids.length > 1);
    expect(ties).toEqual([]);
  });
});
