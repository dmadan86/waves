import { captureAttribution } from './attribution';

/**
 * Cookieless first-party counter: one beacon per page view or store-button tap,
 * to /api/pv. Sends the path, referrer, utm tags, locale and event name only;
 * skipped when the browser says Do Not Track or Global Privacy Control.
 */
export function sendPageEvent(event: 'view' | 'get_app_click'): void {
  if (typeof navigator === 'undefined' || !navigator.sendBeacon) return;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (navigator.doNotTrack === '1' || nav.globalPrivacyControl) return;
  const { pathname, search } = window.location;
  const body = JSON.stringify({
    event,
    path: pathname,
    referrer: document.referrer,
    utm: captureAttribution(search),
    locale: pathname.split('/')[1] ?? '',
  });
  // text/plain keeps the beacon a CORS "simple" request (no preflight).
  navigator.sendBeacon('/api/pv', new Blob([body], { type: 'text/plain' }));
}
