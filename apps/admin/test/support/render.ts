import type { ReactNode } from 'react';
import { prerender } from 'react-dom/static';

/** Full render including async children (renderToString cannot await them). */
export async function html(el: ReactNode): Promise<string> {
  const { prelude } = await prerender(el);
  return new Response(prelude).text();
}
