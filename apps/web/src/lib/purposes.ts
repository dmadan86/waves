'use client';

/**
 * What this person uses Waves for, read from the account (`profiles.ui_prefs.intent`), the
 * same answer the phone's first run saves. It decides whether business is offered: people
 * who chose work, or who already belong to a business, see it; nobody else does.
 */

import { useEffect, useSyncExternalStore } from 'react';

import {
  NO_PURPOSES,
  prefsWithPurposes,
  purposesFromPrefs,
  showsBusiness,
  type Purpose,
  type PurposeAnswer,
} from '@waves/core';

import { supabase, waves } from '@/lib/waves';

interface State {
  owner: string | null;
  answer: PurposeAnswer;
  inCompany: boolean;
  /** The account has been read; before that, "not asked" is only a guess. */
  loaded: boolean;
}

const EMPTY: State = { owner: null, answer: NO_PURPOSES, inCompany: false, loaded: false };
const STALE_MS = 60_000;

let state: State = EMPTY;
let readAt = 0;
const listeners = new Set<() => void>();

const cacheKey = (profileId: string) => `waves.purposes.${profileId}`;

function set(next: State): void {
  state = next;
  listeners.forEach((l) => l());
  if (!next.owner) return;
  try {
    localStorage.setItem(
      cacheKey(next.owner),
      JSON.stringify({ answer: next.answer, inCompany: next.inCompany }),
    );
  } catch {
    /* no storage: read again next time */
  }
}

/** The last answer this browser saw, so the menu does not jump while the account is read. */
function cached(profileId: string): State {
  try {
    const raw = JSON.parse(
      localStorage.getItem(cacheKey(profileId)) ?? 'null',
    ) as Partial<State> | null;
    if (raw?.answer && Array.isArray(raw.answer.picks))
      return {
        owner: profileId,
        answer: raw.answer,
        inCompany: raw.inCompany === true,
        loaded: false,
      };
  } catch {
    /* fall through */
  }
  return { ...EMPTY, owner: profileId };
}

async function readPrefs(): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.rpc('waves_my_profile').select('ui_prefs').limit(1);
  if (error) throw new Error(error.message);
  const row = (data as { ui_prefs?: Record<string, unknown> | null }[] | null)?.[0];
  if (!row) throw new Error('no profile');
  return row.ui_prefs ?? {};
}

/** Row security returns only groups this person is in, so any row means "in a business". */
async function readInCompany(): Promise<boolean> {
  const { data, error } = await supabase
    .from('groups')
    .select('id')
    .eq('type', 'company')
    .is('deleted_at', null)
    .limit(1);
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}

async function load(profileId: string): Promise<void> {
  if (state.owner !== profileId) {
    readAt = 0;
    set(cached(profileId));
  }
  if (Date.now() - readAt < STALE_MS) return;
  readAt = Date.now();
  const inCompanyBefore = state.inCompany;
  const [prefs, company] = await Promise.allSettled([readPrefs(), readInCompany()]);
  if (state.owner !== profileId) return;
  const remote = prefs.status === 'fulfilled' ? purposesFromPrefs(prefs.value) : state.answer;
  set({
    owner: profileId,
    answer: remote.at >= state.answer.at ? remote : state.answer,
    // A business created while this was being read is not in what it read.
    inCompany:
      company.status === 'fulfilled' && state.inCompany === inCompanyBefore
        ? company.value
        : state.inCompany,
    loaded: prefs.status === 'fulfilled',
  });
  // A failed read is tried again by the next page, not a minute later.
  if (prefs.status === 'rejected' || company.status === 'rejected') readAt = 0;
}

/**
 * Saved to the account; throws (and changes nothing) when it could not be. `change` gets the
 * answer as the account has it now, so a tap before the page has read it loses nothing.
 * shortcut: the whole `ui_prefs` bag is written back, so a phone saving another preference in the
 * same moment can lose it; move to a server-side merge if a third writer appears.
 */
export async function savePurposes(
  profileId: string,
  change: (now: readonly Purpose[]) => readonly Purpose[],
): Promise<void> {
  const prefs = await readPrefs();
  const answer = { picks: [...change(purposesFromPrefs(prefs).picks)], at: Date.now() };
  await waves.updateProfile({ ui_prefs: prefsWithPurposes(prefs, answer) });
  if (state.owner === profileId) set({ ...state, answer, loaded: true });
}

/** A business was just created here: show it at once instead of on the next read. */
export function noteInCompany(): void {
  if (state.owner) set({ ...state, inCompany: true });
}

export function usePurposes(profileId: string): {
  picks: readonly Purpose[];
  /** False only when the account was read and holds no answer. */
  answered: boolean;
  showBusiness: boolean;
} {
  const now = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
    () => EMPTY,
  );
  useEffect(() => void load(profileId), [profileId]);
  const mine = now.owner === profileId ? now : EMPTY;
  return {
    picks: mine.answer.picks,
    answered: !mine.loaded || mine.answer.at > 0,
    showBusiness: showsBusiness(mine.answer.picks, mine.inCompany),
  };
}
