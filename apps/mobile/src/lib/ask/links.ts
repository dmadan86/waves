/**
 * The "Go" buttons under a model answer. The server may suggest where to look
 * (`links[]`, a closed list of targets); the phone maps each one to a screen
 * here and drops anything it does not know, so a reply can never send the app
 * to a route it made up. Pure.
 */

import type { AskCardLink } from './types';

/**
 * Recurring, Budgets and Loans are Planning tab segments, opened only through
 * `openPlanning`: a card names them `planning:<segment>` and the button that
 * opens it resolves that (see AskExtras `openAskRoute`).
 */
export const PLANNING_PREFIX = 'planning:';
export const planningPath = (segment: 'recurring' | 'budgets' | 'loans'): string =>
  `${PLANNING_PREFIX}${segment}`;

/** A suggested place, as the model's reply carries it. */
export interface AskLink {
  label: string;
  target: string;
}

/** Ids come from the context the server gave the model: uuids or short keys, nothing else. */
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_LINKS = 4;
const MAX_LABEL = 40;

const STATIC: Readonly<Record<string, string>> = {
  transactions: '/personal/transactions',
  upcoming: '/personal/upcoming',
  vehicles: '/vehicles',
  loans: planningPath('loans'),
  subscriptions: '/personal/subscriptions',
  budgets: planningPath('budgets'),
  dates: '/dates',
  kids: '/kids',
};

const WITH_ID: Readonly<Record<string, string>> = {
  vehicle: '/vehicles/[id]',
  group: '/group/[id]',
  kid: '/kids/[id]',
};

/** Is this target one of the closed list (`vehicle:<id>` and friends included)? */
export function isLinkTarget(target: string): boolean {
  if (target in STATIC) return true;
  const at = target.indexOf(':');
  if (at <= 0) return false;
  return target.slice(0, at) in WITH_ID && ID.test(target.slice(at + 1));
}

/**
 * The screen a target opens, or null for an unknown one. `kids` is false when
 * this build has no Kids screens (they arrive with the Kids feature); a kids
 * link is dropped then rather than opening a missing route.
 */
export function linkRoute(
  target: string,
  opts: { kids: boolean },
): Omit<AskCardLink, 'label'> | null {
  if (!isLinkTarget(target)) return null;
  const at = target.indexOf(':');
  const kind = at > 0 ? target.slice(0, at) : target;
  if ((kind === 'kids' || kind === 'kid') && !opts.kids) return null;
  if (at <= 0) return { pathname: STATIC[target]!, params: {} };
  return { pathname: WITH_ID[kind]!, params: { id: target.slice(at + 1) } };
}

/** Well-formed links from a reply, at most four, labels trimmed. */
export function parseAskLinks(raw: unknown): AskLink[] {
  if (!Array.isArray(raw)) return [];
  const out: AskLink[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const r = item as Partial<AskLink> | null;
    if (!r || typeof r.label !== 'string' || typeof r.target !== 'string') continue;
    const label = r.label.trim().slice(0, MAX_LABEL);
    if (!label || !isLinkTarget(r.target) || seen.has(r.target)) continue;
    seen.add(r.target);
    out.push({ label, target: r.target });
    if (out.length >= MAX_LINKS) break;
  }
  return out;
}

/** The buttons to draw for a reply's links; unknown or unavailable targets are dropped. */
export function linkButtons(links: readonly AskLink[], opts: { kids: boolean }): AskCardLink[] {
  return links.flatMap((link) => {
    const route = linkRoute(link.target, opts);
    return route ? [{ label: link.label, ...route }] : [];
  });
}
