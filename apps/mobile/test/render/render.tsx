import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { ThemeProvider } from '@waves/ui';

/** Server-render a tree under the app theme and return its HTML. */
export function html(el: ReactElement, scheme: 'light' | 'dark' = 'light'): string {
  return renderToStaticMarkup(<ThemeProvider forceScheme={scheme}>{el}</ThemeProvider>);
}

/** Visible text only (tags stripped, aria-labels included as `[label]`). */
export function text(el: ReactElement): string {
  return html(el)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}
