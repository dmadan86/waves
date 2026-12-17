// @types/react-dom is not a dependency of the app; only this one call is used by the render tests.
declare module 'react-dom/server' {
  import type { ReactNode } from 'react';
  export function renderToStaticMarkup(node: ReactNode): string;
}
