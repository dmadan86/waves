'use client';

/**
 * Starting a group, which the browser could not do at all.
 *
 * Everything on this page is optional except the currency, and that has a
 * default. A group with no name is labelled by who is in it — that is a
 * deliberate product decision, not a gap, so the name field never blocks the
 * button.
 *
 * People typed in here become *ghosts*: a name in the group with expenses
 * against it, which the real person claims when they open the invite (ADR-006).
 * That is why they are added one at a time and by name only — the point is to
 * start splitting tonight, not to fill in a contact book.
 */

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { GroupType, type GroupRow } from '@waves/api-client';

import { AppFrame } from '@/components/AppFrame';
import { Section } from '@/components/Shell';
import { waves } from '@/lib/waves';
import { useStrings } from '@/i18n-context';
import { CurrencyCombobox } from '@/components/CurrencyCombobox';
import { friendlyError } from '@/lib/errors';
import { goAfterSave } from '@/lib/navigate';
import { GroupExtraFields } from '@/components/GroupExtraFields';
import {
  DatesCheck,
  EMOJI_CHOICES,
  EMPTY_EXTRAS,
  budgetMinor,
  checkTripDates,
  clonePeople,
  createPatch,
  extrasOf,
  firstGrapheme,
  hasDates,
  type GroupExtras,
} from '@/lib/groupSetup';
import { X } from 'lucide-react';

/** The currencies the picker offers. Anything else is set on the phone. */

export default function NewGroupPage() {
  return (
    <AppFrame current={Section.Groups}>
      {({ profileId }) => <NewGroup profileId={profileId} />}
    </AppFrame>
  );
}

function NewGroup({ profileId }: { profileId: string }) {
  const { t } = useStrings();
  const router = useRouter();

  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState<string>('🏖️');
  const [currency, setCurrency] = useState<string>('INR');
  // The default is the profile's currency, not the browser's locale; a pick (or a copied group) wins.
  const currencyTouched = useRef(false);
  const [type, setType] = useState<GroupType>(GroupType.Trip);
  const [simplify, setSimplify] = useState(true);
  const [people, setPeople] = useState<string[]>([]);
  const [person, setPerson] = useState('');
  const [extras, setExtras] = useState<GroupExtras>(EMPTY_EXTRAS);
  const [ownEmoji, setOwnEmoji] = useState('');
  const [sources, setSources] = useState<GroupRow[]>([]);
  // Minted once, so a create whose reply was lost is replayed, not repeated.
  const [newGroupId] = useState(() => crypto.randomUUID());
  const [made, setMade] = useState<string | null>(null);
  const [left, setLeft] = useState<{ details: boolean; people: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void waves
      .myProfile()
      .then((row) => {
        if (active && row?.default_currency && !currencyTouched.current) {
          setCurrency(row.default_currency.trim());
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // Groups to copy from. A failed read just leaves the picker empty.
  useEffect(() => {
    let active = true;
    void waves
      .myGroups()
      .then((rows) => {
        if (active) setSources(rows.filter((row) => row.type !== GroupType.Company));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  /** Copy a group's name, icon, type, currency, settings and the people still in it. */
  const cloneFrom = async (sourceId: string) => {
    const source = sources.find((row) => row.id === sourceId);
    if (!source) return;
    setName(source.name ?? '');
    setEmoji(source.cover_emoji ?? '🏖️');
    currencyTouched.current = true;
    setCurrency(source.default_currency);
    setType(source.type);
    setSimplify(source.simplify_debts);
    // Dates and budget belong to the trip that happened, not the next one.
    setExtras({ ...extrasOf(source), startDate: '', endDate: '', budget: '' });
    try {
      setPeople(clonePeople(await waves.members(sourceId), profileId));
    } catch {
      setPeople([]);
    }
  };

  const types: { value: GroupType; label: string }[] = [
    { value: GroupType.Trip, label: t.newGroup.typeTrip },
    { value: GroupType.Home, label: t.newGroup.typeHome },
    { value: GroupType.Couple, label: t.newGroup.typeCouple },
    { value: GroupType.Friends, label: t.newGroup.typeFriends },
    { value: GroupType.Event, label: t.newGroup.typeEvent },
    { value: GroupType.Other, label: t.newGroup.typeOther },
  ];

  const addPerson = () => {
    const trimmed = person.trim();
    if (!trimmed) return;
    setPeople((current) => [...current, trimmed]);
    setPerson('');
  };

  const create = async () => {
    setError(null);
    if (hasDates(type)) {
      const check = checkTripDates(extras.startDate, extras.endDate);
      if (check === DatesCheck.Incomplete || check === DatesCheck.Order) {
        setError(
          check === DatesCheck.Order ? t.groupsDepth.datesOrder : t.groupsDepth.datesIncomplete,
        );
        return;
      }
    }
    setBusy(true);
    // Once the group exists a second press must never make a second group: it
    // only retries what did not land (`left`), against the same group.
    let groupId = made;
    if (groupId === null) {
      try {
        groupId = await waves.createGroup({
          name: name.trim() || null,
          type,
          currency,
          emoji,
          simplify,
          groupId: newGroupId,
        });
      } catch (caught) {
        setError(
          friendlyError(caught, 'web.newGroup.create', {
            fallback: t.errors.couldNotSave,
            offline: t.errors.offline,
          }),
        );
        setBusy(false);
        return;
      }
      setMade(groupId);
    }
    const id = groupId;
    const todo = left ?? { details: true, people };
    const failed = { details: false, people: [] as string[] };

    // The optional fields ride behind the create, so a refusal of one of them
    // can never cost the group itself.
    if (todo.details) {
      try {
        const patch = createPatch(type, extras, Intl.DateTimeFormat().resolvedOptions().timeZone);
        if (Object.keys(patch).length > 0) await waves.updateGroup(id, patch);
        const cap = type === GroupType.Trip ? budgetMinor(extras.budget, currency) : null;
        if (cap !== null) await waves.setGroupBudget({ groupId: id, amountMinor: cap, currency });
      } catch {
        failed.details = true;
      }
    }
    // Together, not one after another: each is a round trip.
    const results = await Promise.allSettled(
      todo.people.map((who) => waves.addGhostMember({ groupId: id, name: who })),
    );
    results.forEach((result, index) => {
      if (result.status === 'rejected') failed.people.push(todo.people[index]!);
    });

    if (!failed.details && failed.people.length === 0) {
      goAfterSave(router, `/g/${id}`);
      return;
    }
    // Say so, and keep what was typed: Retry sends only what is missing.
    setLeft(failed);
    setError(t.groupsDepth.partialSave);
    setBusy(false);
  };

  return (
    <div className="app-body">
      <div className="app-main">
        <div className="page-head">
          <h1>{t.newGroup.title}</h1>
        </div>

        <section className="panel">
          <p className="faint">{t.newGroup.intro}</p>

          <label className="field">
            <span className="field-label">{t.newGroup.nameLabel}</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t.newGroup.namePlaceholder}
              autoComplete="off"
            />
          </label>

          {sources.length > 0 ? (
            <label className="field">
              <span className="field-label">{t.groupsDepth.cloneLabel}</span>
              <select
                defaultValue=""
                onChange={(event) => event.target.value && void cloneFrom(event.target.value)}
              >
                <option value="">{t.groupsDepth.cloneNone}</option>
                {sources.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.cover_emoji ?? '👥'} {row.name?.trim() || t.join.aGroup}
                  </option>
                ))}
              </select>
              <span className="faint">{t.groupsDepth.cloneBody}</span>
            </label>
          ) : null}

          <div className="field">
            <span className="field-label">{t.newGroup.emojiLabel}</span>
            <div className="people">
              {EMOJI_CHOICES.map((icon) => (
                <button
                  key={icon}
                  type="button"
                  className="chip"
                  aria-pressed={emoji === icon}
                  onClick={() => setEmoji(icon)}
                >
                  {icon}
                </button>
              ))}
            </div>
            <input
              value={ownEmoji}
              aria-label={t.groupsDepth.emojiOwn}
              placeholder={t.groupsDepth.emojiOwn}
              style={{ marginBlockStart: 8, maxWidth: 220 }}
              onChange={(event) => {
                setOwnEmoji(event.target.value);
                const own = firstGrapheme(event.target.value);
                if (own) setEmoji(own);
              }}
            />
          </div>

          <div className="field">
            <span className="field-label">{t.newGroup.typeLabel}</span>
            <div className="people">
              {types.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className="chip"
                  aria-pressed={type === option.value}
                  onClick={() => setType(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span className="field-label">{t.newGroup.currencyLabel}</span>
            <CurrencyCombobox
              value={currency}
              label={t.newGroup.currencyLabel}
              onChange={(code) => {
                currencyTouched.current = true;
                setCurrency(code);
              }}
            />
          </div>

          <label className="field row-field">
            <input
              type="checkbox"
              checked={simplify}
              onChange={(event) => setSimplify(event.target.checked)}
            />
            <span>
              <span className="field-label">{t.newGroup.simplifyLabel}</span>
              <span className="faint"> {t.newGroup.simplifyBody}</span>
            </span>
          </label>

          <GroupExtraFields type={type} currency={currency} value={extras} onChange={setExtras} />
        </section>

        <section className="panel">
          <h2>{t.newGroup.peopleLabel}</h2>
          <p className="faint">{t.newGroup.peopleBody}</p>
          <div className="row-field">
            <input
              value={person}
              onChange={(event) => setPerson(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addPerson();
                }
              }}
              placeholder={t.newGroup.personPlaceholder}
              aria-label={t.newGroup.personPlaceholder}
            />
            <button type="button" className="btn soft" onClick={addPerson}>
              {t.newGroup.addPerson}
            </button>
          </div>
          {people.length > 0 ? (
            <div className="people" style={{ marginBlockStart: 12 }}>
              {people.map((who, index) => (
                <button
                  key={`${who}-${index}`}
                  type="button"
                  className="chip"
                  onClick={() => setPeople((current) => current.filter((_, at) => at !== index))}
                  aria-label={`${t.members.remove} ${who}`}
                >
                  {who}
                  <X size={14} strokeWidth={2.25} aria-hidden />
                </button>
              ))}
            </div>
          ) : null}
        </section>

        {error ? <p className="error">{error}</p> : null}

        <button type="button" className="btn" disabled={busy} onClick={() => void create()}>
          {busy ? t.newGroup.creating : made ? t.groupsDepth.retry : t.newGroup.create}
        </button>
        {made ? (
          <Link className="btn soft" href={`/g/${made}`}>
            {t.groupsDepth.continueAnyway}
          </Link>
        ) : null}
      </div>
      <aside className="detail" />
    </div>
  );
}
