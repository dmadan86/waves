/**
 * The optional parts of a group that both "new group" and "group settings" edit:
 * description, short tag, cover colour, trip dates, starting budget, event
 * template and household split/pool mode.
 *
 * Pure on purpose. The pages only collect the values; what is valid, what is
 * worth sending and what the server's column guard accepts is decided here, so
 * a test can read it without a browser.
 */

import {
  GROUP_COVER_COLORS,
  POOLABLE_GROUP_TYPES,
  parseMinorInput,
  type CurrencyCode,
  type EventTemplateId,
  type LedgerMode,
} from '@waves/core';
import type { GroupRow } from '@waves/api-client';

export const GROUP_DESCRIPTION_MAX = 280;
export const GROUP_TAG_MAX = 24;
export const EVENT_TEMPLATE_IDS: readonly EventTemplateId[] = [
  'wedding_in',
  'wedding_west',
  'birthday',
  'other',
];

/** A bigger set than the old ten, for the common cases; anything else is typed. */
export const EMOJI_CHOICES: readonly string[] = [
  '🏖️',
  '🏠',
  '❤️',
  '🎉',
  '👥',
  '🍽️',
  '✈️',
  '🎬',
  '🏔️',
  '🛒',
  '🚗',
  '🚆',
  '⛺',
  '🏕️',
  '🌴',
  '🗺️',
  '🧳',
  '🏨',
  '🎂',
  '💍',
  '🎓',
  '⚽',
  '🏏',
  '🎮',
  '🎵',
  '🍕',
  '🍻',
  '☕',
  '🛍️',
  '💼',
  '🐶',
  '👶',
  '🏥',
  '🔧',
  '🌱',
  '📚',
  '🎁',
  '💡',
  '🧾',
  '💸',
];

export { GROUP_COVER_COLORS };

export function normaliseGroupDescription(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? '').trim();
  return trimmed ? trimmed.slice(0, GROUP_DESCRIPTION_MAX) : null;
}

export function normaliseGroupTag(raw: string | null | undefined): string | null {
  const collapsed = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!collapsed) return null;
  return Array.from(collapsed).slice(0, GROUP_TAG_MAX).join('').trim() || null;
}

/** The first emoji or character a person typed, whole (a flag or a family is one). */
export function firstGrapheme(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const first = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
      .segment(text)
      [Symbol.iterator]()
      .next();
    return first.done ? null : first.value.segment;
  }
  return Array.from(text)[0] ?? null;
}

export const isPoolable = (type: string): boolean => POOLABLE_GROUP_TYPES.includes(type);
export const hasDates = (type: string): boolean => type === 'trip' || type === 'event';

export enum DatesCheck {
  Ok = 'ok',
  Empty = 'empty',
  Incomplete = 'incomplete',
  Order = 'order',
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Dates turn on the trip's reminders, so only a full, ordered pair counts. */
export function checkTripDates(start: string, end: string): DatesCheck {
  if (!start && !end) return DatesCheck.Empty;
  if (!ISO_DAY.test(start) || !ISO_DAY.test(end)) return DatesCheck.Incomplete;
  return end < start ? DatesCheck.Order : DatesCheck.Ok;
}

/** A typed budget in minor units, or null for unset (zero or unparseable is unset). */
export function budgetMinor(typed: string, currency: string): bigint | null {
  if (!typed.trim()) return null;
  const value = parseMinorInput(typed, currency as CurrencyCode);
  return value > 0n ? value : null;
}

export interface GroupExtras {
  description: string;
  tag: string;
  color: string | null;
  startDate: string;
  endDate: string;
  budget: string;
  mode: LedgerMode;
  template: EventTemplateId | null;
}

export const EMPTY_EXTRAS: GroupExtras = {
  description: '',
  tag: '',
  color: null,
  startDate: '',
  endDate: '',
  budget: '',
  mode: 'split',
  template: null,
};

export interface ExtrasPatch {
  description?: string | null;
  custom_tag?: string | null;
  cover_color?: string | null;
  event_template?: string | null;
  ledger_mode?: 'pool';
  start_date?: string;
  end_date?: string;
  time_zone?: string;
}

/**
 * What to write behind a fresh `createGroup`: only what was actually filled in,
 * so the ordinary path (name, people, create) sends exactly what it always did.
 * `time_zone` rides with the dates, because the trip is on its own day.
 */
export function createPatch(type: string, extras: GroupExtras, timeZone: string): ExtrasPatch {
  const patch: ExtrasPatch = {};
  const description = normaliseGroupDescription(extras.description);
  if (description) patch.description = description;
  const tag = normaliseGroupTag(extras.tag);
  if (tag) patch.custom_tag = tag;
  if (extras.color) patch.cover_color = extras.color;
  if (type === 'event' && extras.template) patch.event_template = extras.template;
  if (isPoolable(type) && extras.mode === 'pool') patch.ledger_mode = 'pool';
  if (hasDates(type) && checkTripDates(extras.startDate, extras.endDate) === DatesCheck.Ok) {
    patch.start_date = extras.startDate;
    patch.end_date = extras.endDate;
    patch.time_zone = timeZone;
  }
  return patch;
}

/** A minor amount back to what a person types: major units, no trailing zeros. */
export function minorToTyped(minor: bigint, currency: string): string {
  const perMajor = parseMinorInput('1', currency as CurrencyCode);
  if (perMajor <= 1n) return minor.toString();
  const digits = perMajor.toString().length - 1;
  const whole = minor / perMajor;
  const frac = (minor % perMajor).toString().padStart(digits, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole.toString();
}

/** The form's values from an existing group (settings, and clone). */
export function extrasOf(group: GroupRow): GroupExtras {
  const budget = group.budget_minor ? BigInt(group.budget_minor) : null;
  return {
    description: group.description ?? '',
    tag: group.custom_tag ?? '',
    color: group.cover_color ?? null,
    startDate: group.start_date ?? '',
    endDate: group.end_date ?? '',
    budget:
      budget && budget > 0n
        ? minorToTyped(budget, group.budget_currency ?? group.default_currency)
        : '',
    mode: group.ledger_mode === 'pool' ? 'pool' : 'split',
    template: (group.event_template as EventTemplateId | null) ?? null,
  };
}

interface CloneMember {
  profile_id: string | null;
  ghost_name: string | null;
  left_at: string | null;
  profile?: { display_name?: string | null } | null;
}

/** The people to carry over when cloning: not anyone who left, and not me. */
export function clonePeople(members: readonly CloneMember[], myProfileId: string): string[] {
  const names: string[] = [];
  for (const member of members) {
    if (member.left_at || member.profile_id === myProfileId) continue;
    const name = member.ghost_name?.trim() || member.profile?.display_name?.trim();
    if (name) names.push(name);
  }
  return names;
}
