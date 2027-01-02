import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const src = join(process.cwd(), 'src');

describe('hooks kept on a store object', () => {
  // React Compiler only knows a hook by its `useSomething` name. It caches a plain `store.use()`
  // and skips it on the next render, which crashed Settings ("Cannot read property 'next'").
  it('are never called as a bare .use()', () => {
    const bad = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.tsx?$/.test(file))
      .filter((file) =>
        /\w\.use\(\)/.test(readFileSync(join(src, file), 'utf8').replace(/\/\/.*$/gm, '')),
      );
    expect(bad).toEqual([]);
  });
});
