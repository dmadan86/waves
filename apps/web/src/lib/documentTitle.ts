'use client';

/**
 * Names the browser tab after the page inside it.
 *
 * Every signed-in page was titled "Waves". A screen reader reads the title
 * first, and Next announces a client-side navigation only when the title
 * changes, so moving between pages was silent.
 *
 * The name is the page's own `<h1>`; until that has loaded, the section's name.
 */

import { useLayoutEffect } from 'react';

export function pageTitle(heading: string | null | undefined, fallback: string): string {
  const name = heading?.replace(/\s+/g, ' ').trim() || fallback;
  return name === 'Waves' ? name : `${name} · Waves`;
}

/** `path` restarts it on navigation, before Next compares titles (in an effect of the same commit). */
export function usePageTitle(fallback: string, path: string): void {
  useLayoutEffect(() => {
    const apply = () => {
      const title = pageTitle(document.querySelector('#main h1')?.textContent, fallback);
      if (document.title !== title) document.title = title;
    };
    apply();
    // The heading often arrives with the data, and Next can put its own title back.
    const observer = new MutationObserver(apply);
    const main = document.getElementById('main');
    if (main) observer.observe(main, { childList: true, subtree: true, characterData: true });
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [fallback, path]);
}
