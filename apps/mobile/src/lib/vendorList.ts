/** Pure logic for the Vendors list: status buckets, standing, category icon and category filter. */
import type Ionicons from '@expo/vector-icons/Ionicons';

import type { VendorRow } from '@waves/core';

export type VendorKind = 'active' | 'pending' | 'inactive';
type IconName = keyof typeof Ionicons.glyphMap;

/** Pending: bills waiting to be confirmed. Inactive: nothing ever recorded. Else active. */
export const vendorKind = (r: VendorRow): VendorKind =>
  r.toReview > 0 ? 'pending' : r.latest ? 'active' : 'inactive';

export function vendorKindCounts(rows: readonly VendorRow[]): Record<VendorKind, number> {
  const out = { active: 0, pending: 0, inactive: 0 };
  for (const r of rows) out[vendorKind(r)] += 1;
  return out;
}

export const vendorStanding = (balance: bigint): 'toPay' | 'settled' | 'advance' =>
  balance > 0n ? 'toPay' : balance < 0n ? 'advance' : 'settled';

export const vendorsToPayCount = (rows: readonly VendorRow[]): number =>
  rows.filter((r) => r.balance > 0n).length;

/** Preset key -> icon. Keys match the preset categories in the vendor form. */
const ICONS: Record<string, IconName> = {
  materials: 'layers-outline',
  cement: 'layers-outline',
  electrical: 'flash-outline',
  plumbing: 'water-outline',
  painting: 'color-palette-outline',
  hardware: 'construct-outline',
  labour: 'people-outline',
  supplier: 'cube-outline',
  contractor: 'hammer-outline',
  landlord: 'home-outline',
  utilities: 'bulb-outline',
  transport: 'bus-outline',
  refreshments: 'cafe-outline',
};
const FALLBACK: IconName = 'storefront-outline';

/** `labels` are the app-language names of the presets (key -> text), so a saved Hindi "परिवहन" still matches. */
export function vendorCategoryIcon(
  category: string | undefined,
  labels: Readonly<Record<string, string>>,
): IconName {
  const c = category?.trim().toLowerCase();
  if (!c) return FALLBACK;
  if (ICONS[c]) return ICONS[c];
  const key = Object.keys(labels).find((k) => labels[k]?.trim().toLowerCase() === c);
  if (key && ICONS[key]) return ICONS[key];
  if (/\b(tea|coffee|food|snack|cafe|canteen)/.test(c)) return 'cafe-outline';
  return FALLBACK;
}

/** Distinct categories across vendors (case-insensitive), sorted, first spelling kept. */
export function vendorCategoryList(rows: readonly VendorRow[]): string[] {
  const seen = new Map<string, string>();
  for (const r of rows)
    for (const c of r.vendor.categories)
      if (!seen.has(c.toLowerCase())) seen.set(c.toLowerCase(), c);
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

export const filterByCategory = (rows: readonly VendorRow[], category: string | null) =>
  category
    ? rows.filter((r) =>
        r.vendor.categories.some((c) => c.toLowerCase() === category.toLowerCase()),
      )
    : [...rows];
