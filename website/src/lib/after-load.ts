/**
 * Runs `cb` once the page has finished loading and the main thread is idle,
 * so heavy media (films) never competes with the first paint or hydration.
 * Client-only. Returns a cancel function.
 */
export function afterLoad(cb: () => void, timeout = 2000): () => void {
  let cancelled = false;
  let idle: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = () => {
    if (cancelled) return;
    if ('requestIdleCallback' in window) idle = window.requestIdleCallback(() => cb(), { timeout });
    else timer = setTimeout(cb, 200);
  };
  const onLoad = () => run();
  if (document.readyState === 'complete') run();
  else window.addEventListener('load', onLoad, { once: true });
  return () => {
    cancelled = true;
    window.removeEventListener('load', onLoad);
    if (idle !== undefined) window.cancelIdleCallback(idle);
    if (timer !== undefined) clearTimeout(timer);
  };
}
