import { createElement, type ComponentType, type ReactNode } from 'react';
import { prerender } from 'react-dom/static';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { auth, fx, installWebMocks } from './support/webMocks';

// Providers import the (mocked) Supabase client, so they load only after the mocks are in place.
let Providers: (p: { children: ReactNode }) => ReactNode;
beforeAll(async () => {
  installWebMocks();
  const [{ Language }, { StringsProvider }, { SyncProvider }, { ThemeProvider }] =
    await Promise.all([
      import('../src/i18n'),
      import('../src/i18n-context'),
      import('../src/lib/sync'),
      import('../src/lib/theme'),
    ]);
  Providers = function Providers({ children }) {
    return (
      <StringsProvider language={Language.En} locale="en-GB">
        <ThemeProvider>
          <SyncProvider>{children}</SyncProvider>
        </ThemeProvider>
      </StringsProvider>
    );
  };
});

// Company code is covered by e2e, not unit tests, by owner decision.
const skip = (p: string) => /company|companies|\/app\/c\/|\/app\/api\//i.test(p);
const pages = Object.entries(import.meta.glob('../src/app/**/page.tsx')).filter(([p]) => !skip(p));

// These read an object from the api client; the generic stub answers with rows, so they render with effects off.
const NEEDS_REAL_SHAPES = /^\.\.\/src\/app\/(join|settings\/page)/;

async function render(load: () => Promise<unknown>, effects = true): Promise<string> {
  fx.on = effects;
  const mod = (await load()) as { default: ComponentType<Record<string, unknown>> };
  const params = {
    groupId: 'g1',
    memberId: 'm1',
    expenseId: 'e1',
    token: 't1',
    code: 'c1',
    personKey: 'k1',
  };
  const el = createElement(mod.default, {
    params: Promise.resolve(params),
    searchParams: Promise.resolve({}),
  });
  const { prelude } = await prerender(<Providers>{el}</Providers>);
  return new Response(prelude).text();
}

describe.each([true, false])('web pages, signed in = %s', (signedIn) => {
  beforeEach(() => {
    auth.signedIn = signedIn;
  });
  for (const [path, load] of pages) {
    it(path.replace('../src/app', ''), async () => {
      const out = await render(load, !NEEDS_REAL_SHAPES.test(path)).catch((e: Error) => e.message);
      // A page either renders markup or deliberately redirects/404s; it must never crash otherwise.
      expect(out).toMatch(/^<|^redirect:|^notFound$/);
      // Whatever the signed-out state shows, it never carries the account's details.
      if (!signedIn && out.startsWith('<')) expect(out).not.toContain('ana@example.com');
    });
  }
});
