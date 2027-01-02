import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const src = join(process.cwd(), 'src');
const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((file) =>
  /(?<!\.d)\.tsx?$/.test(file),
);
const read = (file: string): string => readFileSync(join(src, file), 'utf8');

// The compiler the app is built with, found the way the build finds it. Tests run without it, so
// what it does to our code is only seen here or on a phone.
const fromExpo = createRequire(
  createRequire(join(process.cwd(), 'package.json')).resolve('expo/package.json'),
);
const fromPreset = createRequire(fromExpo.resolve('babel-preset-expo/package.json'));
const compilerPlugin = fromPreset('babel-plugin-react-compiler');
const babel = createRequire(fromExpo.resolve('@expo/metro-config/package.json'))('@babel/core');

/** Names the compiled file uses that the file as written did not take from outside. */
function namesLostByCompiler(code: string, filename: string): string[] {
  const options = {
    filename,
    babelrc: false,
    configFile: false,
    parserOpts: { plugins: ['typescript', ...(filename.endsWith('x') ? ['jsx'] : [])] },
  };
  const globals = (ast: unknown): string[] => {
    let names: string[] = [];
    babel.traverse(ast, {
      Program(path: { scope: { globals: object } }) {
        names = Object.keys(path.scope.globals);
      },
    });
    return names;
  };
  const before = new Set(globals(babel.parseSync(code, options)));
  const built = babel.transformSync(code, { ...options, plugins: [compilerPlugin] }).code;
  return globals(babel.parseSync(built, options)).filter(
    // `Symbol` and `undefined` are the compiler's own, and exist everywhere.
    (name) => !before.has(name) && name !== 'Symbol' && name !== 'undefined',
  );
}

describe('hooks and React Compiler', () => {
  // The compiler only knows a hook by its `useSomething` name. It caches a plain `store.use()`
  // and skips it on the next render, which crashed Settings ("Cannot read property 'next'").
  it('are never called as a bare .use()', () => {
    const bad = files.filter((file) => /\w\.use\(\)/.test(read(file).replace(/\/\/.*$/gm, '')));
    expect(bad).toEqual([]);
  });

  it('catches a hook inside a function losing that function’s variables', () => {
    const code = `import { useSyncExternalStore } from 'react';
      export function make() {
        let value = 1;
        const useValue = () => useSyncExternalStore(() => () => {}, () => value);
        return { useValue };
      }`;
    expect(namesLostByCompiler(code, 'sample.ts')).toEqual(['value']);
  });

  // That fault stopped the app at launch ("Property 'value' doesn't exist") with every test green.
  it('never lose a variable when the app is compiled', () => {
    const bad = files
      .filter((file) => /\buse[A-Z]|<[A-Z]/.test(read(file)))
      .flatMap((file) => namesLostByCompiler(read(file), file).map((name) => `${file}: ${name}`));
    expect(bad).toEqual([]);
  }, 600_000);
});
