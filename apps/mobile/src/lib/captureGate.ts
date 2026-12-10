/**
 * Whether this build may block screenshots.
 *
 * Internal builds (the `.preview` and `.debug` Android variants, and any
 * development bundle) allow screenshots everywhere, so the team can capture
 * bugs and marketing shots. Only the store build blocks them on secret screens.
 *
 * Pure so it can be tested without native modules.
 */
export function captureBlockAllowed(applicationId: string | null, dev: boolean): boolean {
  if (dev) return false;
  if (!applicationId) return true;
  return !/\.(preview|debug)$/.test(applicationId);
}
