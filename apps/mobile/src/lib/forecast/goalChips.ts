/** The ready goal chips: one tap fills name, icon and a sensible date. Neutral, no region gates. */

import type Ionicons from '@expo/vector-icons/Ionicons';

import { addPlanDays } from '@waves/core';

import type { ForecastStrings } from '@/i18n/forecast';

export type GoalChipKey = keyof ForecastStrings['chips'];
type Icon = keyof typeof Ionicons.glyphMap;

export const GOAL_CHIPS: readonly { key: GoalChipKey; icon: Icon; days: number }[] = [
  { key: 'school', icon: 'school-outline', days: 180 },
  { key: 'vacation', icon: 'airplane-outline', days: 240 },
  { key: 'house', icon: 'home-outline', days: 730 },
  { key: 'gold', icon: 'diamond-outline', days: 365 },
  { key: 'emergency', icon: 'shield-checkmark-outline', days: 365 },
  { key: 'gadget', icon: 'phone-portrait-outline', days: 120 },
  { key: 'wedding', icon: 'heart-outline', days: 545 },
  { key: 'festival', icon: 'gift-outline', days: 180 },
];

/** Icons a goal can wear besides the chips'. */
export const GOAL_ICONS: readonly Icon[] = [
  ...new Set<Icon>([
    ...GOAL_CHIPS.map((c) => c.icon),
    'flag-outline',
    'car-outline',
    'cash-outline',
  ]),
];

export const DEFAULT_GOAL_ICON: Icon = 'flag-outline';

export function chipDefaults(
  key: GoalChipKey,
  today: string,
  label: string,
): { name: string; icon: Icon; dueDate: string } {
  const chip = GOAL_CHIPS.find((c) => c.key === key)!;
  return { name: label, icon: chip.icon, dueDate: addPlanDays(today, chip.days) };
}

/** Whole months from today to the date, at least one: the same rounding the engine plans in. */
export function monthsUntil(today: string, due: string): number {
  const [ty, tm, td] = today.split('-').map(Number);
  const [dy, dm, dd] = due.split('-').map(Number);
  const raw = (dy! - ty!) * 12 + (dm! - tm!) + (dd! > td! ? 1 : 0);
  return Math.max(1, raw);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}
