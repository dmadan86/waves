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

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import { GroupType, type GroupRow } from '@waves/api-client';

import { AppFrame } from '@/components/AppFrame';
import { Section } from '@/components/Shell';
import { waves } from '@/lib/waves';
import { useStrings } from '@/i18n-context';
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
const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD', 'JPY'] as const;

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
  const [type, setType] = useState<GroupType>(GroupType.Trip);
  const [simplify, setSimplify] = useState(true);
  const [people, setPeople] = useState<string[]>([]);
  const [person, setPerson] = useState('');
  const [extras, setExtras] = useState<GroupExtras>(EMPTY_EXTRAS);
  const [ownEmoji, setOwnEmoji] = useState('');
  const [sources, setSources] = useState<GroupRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    let groupId: string;
    try {
      groupId = await waves.createGroup({
        name: name.trim() || null,
        type,
        currency,
        emoji,
        simplify,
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

    // Past this line the group exists, and that is the whole reason the two
    // steps are separated. A failure adding people must never leave the button
    // ready to press again: pressing it would make a *second* group and the
    // first would still be sitting there. So whatever happens next, this goes
    // to the group, where whoever is missing can be added without starting
    // over.
    // The optional fields ride behind the create, so a refusal of one of them
    // can never cost the group itself; the settings page is where it is retried.
    try {
      const patch = createPatch(type, extras, Intl.DateTimeFormat().resolvedOptions().timeZone);
      if (Object.keys(patch).length > 0) await waves.updateGroup(groupId, patch);
      const cap = type === GroupType.Trip ? budgetMinor(extras.budget, currency) : null;
      if (cap !== null) await waves.setGroupBudget({ groupId, amountMinor: cap, currency });
    } catch {
      // Swallowed for the same reason as the people below.
    }
    try {
      // Together, not one after another: each is a round trip and the page is
      // waiting on all of them before it can leave.
      await Promise.all(people.map((who) => waves.addGhostMember({ groupId, name: who })));
    } catch {
      // Deliberately swallowed. The group page is the honest place to see who
      // made it in and who did not.
    }
    goAfterSave(router, `/g/${groupId}`);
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

          <label className="field">
            <span className="field-label">{t.newGroup.currencyLabel}</span>
            <select value={currency} onChange={(event) => setCurrency(event.target.value)}>
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </label>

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
          {busy ? t.newGroup.creating : t.newGroup.create}
        </button>
      </div>
      <aside className="detail" />
    </div>
  );
}
