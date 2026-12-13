/**
 * Whether this build may block screenshots.
 *
 * Internal builds (the `.preview` and `.debug` Android variants, and any
 * development bundle) allow screenshots everywhere, so the team can capture
 * bugs and marketing shots. Only the store build blocks them on secret screens.
 *
 * Test builds made with EXPO_PUBLIC_ALLOW_SCREENSHOTS=1 (the AI testers and the
 * Maestro e2e build) allow them too, or every test screenshot is black. Store
 * builds never set it.
 *
 * Pure so it can be tested without native modules.
 */
export function captureBlockAllowed(
  applicationId: string | null,
  dev: boolean,
  testBuild = process.env.EXPO_PUBLIC_ALLOW_SCREENSHOTS === '1',
): boolean {
  if (dev || testBuild) return false;
  if (!applicationId) return true;
  return !/\.(preview|debug)$/.test(applicationId);
}
