/**
 * Which JavaScript this phone is running — built into the store binary, or an
 * over-the-air update — formatted for Settings > App updates.
 *
 * Pure on purpose (no `expo-updates`, no React Native) so the mobile vitest run
 * can cover it; `lib/restart` is where the native module is read.
 */

import { compareVersions } from '@waves/core';

export interface UpdateIdentity {
  /** `Updates.isEmbeddedLaunch` — true when the bundle came with the binary. */
  readonly embedded: boolean;
  readonly updateId: string | null;
  readonly createdAt: Date | null;
}

/** First 8 characters of an update id, enough to tell two updates apart. */
export function shortUpdateId(id: string | null | undefined): string {
  return id ? id.replace(/-/g, '').slice(0, 8) : '';
}

/** `2026-11-10` — numeric and locale-free, so it reads the same in every language. */
export function formatUpdateDate(date: Date | null | undefined): string {
  return date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : '';
}

/**
 * The detail line: the built-in label alone, or `Over-the-air · 1a2b3c4d · 2026-11-10`
 * with whichever of the id and date are known.
 */
export function describeUpdate(
  identity: UpdateIdentity,
  labels: { builtIn: string; overTheAir: string },
): string {
  if (identity.embedded) return labels.builtIn;
  return [labels.overTheAir, shortUpdateId(identity.updateId), formatUpdateDate(identity.createdAt)]
    .filter(Boolean)
    .join(' · ');
}

/**
 * The version a device reports, with the OTA update it runs: `1.3.2+1a2b3c4d`.
 * Plain `1.3.2` for the built-in bundle. Admin counts devices per update from this.
 */
export function versionWithUpdate(
  version: string | null,
  identity: UpdateIdentity | null,
): string | null {
  const id = identity && !identity.embedded ? shortUpdateId(identity.updateId) : '';
  return version && id ? `${version}+${id}` : version;
}

/**
 * The store-update row on Settings > App updates. `none` when the release
 * policy named no version (no row); `available` only when the store's newest
 * is strictly above this build; otherwise `current`. Unreadable versions never
 * claim an update.
 */
export function storeUpdateRow(
  installed: string,
  latest: string | null,
): 'none' | 'available' | 'current' {
  if (!latest) return 'none';
  return compareVersions(latest, installed) === 1 ? 'available' : 'current';
}
