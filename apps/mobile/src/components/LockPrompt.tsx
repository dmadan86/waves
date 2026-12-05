/**
 * The app-lock ask is no longer a modal: it is the "Lock Waves" row on Home's
 * "Needs your attention" (`components/home/HomePromptRows`), shown once the
 * account has 3 or more expenses. Settings > Privacy keeps the toggle.
 *
 * This stays only so `app/_layout.tsx` still compiles until its `<LockPrompt />`
 * mount is deleted; it renders nothing and claims no prompt slot.
 */
export function LockPrompt(): null {
  return null;
}
