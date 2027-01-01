/**
 * The building blocks of every picker catalog (payments, lenders, investment platforms): one
 * tappable choice, the mark it is drawn with, and the countries it belongs to.
 */

import type { BrandKey } from './brandMarks';

export type ServiceMark =
  | { readonly kind: 'brand'; readonly brand: BrandKey }
  /** A brand with no free path data: its initials on its own colour. */
  | { readonly kind: 'text'; readonly text: string; readonly bg: string; readonly fg: string }
  | { readonly kind: 'art'; readonly art: ArtKey }
  | { readonly kind: 'icon'; readonly icon: string };

export type ArtKey = 'jiohotstar' | 'googleone' | 'microsoft365';

export interface Choice {
  readonly id: string;
  /** A brand's own name; null for an everyday one named by the string table. */
  readonly name: string | null;
  readonly mark: ServiceMark;
  /** ISO countries it is offered in; absent means everywhere. */
  readonly only?: readonly string[];
  /** ISO countries it is not offered in. */
  readonly except?: readonly string[];
}

/**
 * One line of a catalog: id, name, where ('US CA', '!IN', '' for everywhere), and for a brand
 * without a drawn mark its letters, tile colour and ink. Without letters the id names the mark.
 */
export type BrandRow =
  | readonly [id: BrandKey | ArtKey, name: string, where?: string]
  | readonly [id: string, name: string, where: string, text: string, bg: string, fg?: string];

const ART: ReadonlySet<string> = new Set<ArtKey>(['jiohotstar', 'googleone', 'microsoft365']);

export function brandChoice(row: BrandRow): Choice {
  const [id, name, where = '', text, bg, fg = '#FFFFFF'] = row as readonly [
    string,
    string,
    string?,
    string?,
    string?,
    string?,
  ];
  const mark: ServiceMark =
    text !== undefined && bg !== undefined
      ? { kind: 'text', text, bg, fg }
      : ART.has(id)
        ? { kind: 'art', art: id as ArtKey }
        : { kind: 'brand', brand: id as BrandKey };
  const countries = where.replace('!', '').split(' ').filter(Boolean);
  return {
    id,
    name,
    mark,
    ...(countries.length === 0
      ? {}
      : where.startsWith('!')
        ? { except: countries }
        : { only: countries }),
  };
}

export const iconChoice = (id: string, icon: string): Choice => ({
  id,
  name: null,
  mark: { kind: 'icon', icon },
});

/** Sold in this country. An unknown country gets only what is sold everywhere. */
export function offeredIn(choice: Choice, country: string | null | undefined): boolean {
  const here = country?.toUpperCase() ?? '';
  if (!here) return !choice.only && !choice.except;
  return (!choice.only || choice.only.includes(here)) && !choice.except?.includes(here);
}

export type Labels = Readonly<Record<string, string>>;

export const choiceLabel = (choice: Choice, labels: Labels): string =>
  choice.name ?? labels[choice.id] ?? choice.id;

/** Letters only, without accents: "itau" finds "Itaú". */
export const fold = (text: string): string =>
  text
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/**
 * What a picker section shows. Browsing lists what is sold here; typing a name looks through the
 * whole world, this country first, so somebody who pays a bill back home still finds it.
 */
export function pickFrom<T extends Choice>(
  choices: readonly T[],
  country: string | null | undefined,
  query: string,
  labels: Labels,
): readonly T[] {
  const here = choices.filter((c) => offeredIn(c, country));
  const wanted = fold(query);
  if (!wanted) return here;
  const matches = (c: T): boolean => fold(choiceLabel(c, labels)).includes(wanted);
  return [...here, ...choices.filter((c) => !here.includes(c))].filter(matches);
}

/**
 * The choice with exactly this name, or null. Exact, not a guess: "Rent a car" must not wear the
 * rent mark, and a wrong logo is worse than a plain icon.
 */
export function choiceNamed<T extends Choice>(
  choices: readonly T[],
  name: string | null | undefined,
  labels: Labels,
): T | null {
  const wanted = fold(name ?? '');
  if (!wanted) return null;
  return choices.find((c) => fold(choiceLabel(c, labels)) === wanted) ?? null;
}
