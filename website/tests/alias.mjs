// Lets a plain node test load files that use the "@/" alias or imports without an extension.
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = new URL('../src/', import.meta.url);

registerHooks({
  resolve(specifier, context, next) {
    const alias = specifier.startsWith('@/');
    if (!alias && !/^\.\.?\//.test(specifier)) return next(specifier, context);
    const base = alias ? new URL(specifier.slice(2), src) : new URL(specifier, context.parentURL);
    if (base.protocol !== 'file:') return next(specifier, context);
    const hit = ['', '.ts', '/index.ts'].find(
      (end) => /\.\w+$/.test(base.pathname + end) && existsSync(fileURLToPath(base) + end),
    );
    return next(hit === undefined ? specifier : base.href + hit, context);
  },
});
