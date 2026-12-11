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
 *
 * Family and Couple are the exception (20270408090000_family_verified_members):
 * everyone there joins with their own account and a verified phone number, so
 * the people step takes phone numbers, and each gets an invite once the group
 * exists. The person making one needs a verified number too.
 */

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { GroupType, type GroupRow } from '@waves/api-client';

import { AppFrame } from '@/components/AppFrame';
import { Section } from '@/components/Shell';
import { waves } from '@/lib/waves';
import { useAuth } from '@/lib/auth';
import { addOptionsFor, FamilyPhoneProblem, hasVerifiedPhone, inviteOutcome } from '@waves/core';
import { normaliseFamilyPhone } from '@/lib/familyMembers';
import { useStrings } from '@/i18n-context';
import { fill } from '@/i18n';
import { CurrencyCombobox } from '@/components/CurrencyCombobox';
import { friendlyError } from '@/lib/errors';
import { APP_STORE_URL, playStoreUrl } from '@/lib/storeLinks';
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
  const f = t.groupsFamily;
  const router = useRouter();
  const { session } = useAuth();

  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState<string>('🏖️');
  const [currency, setCurrency] = useState<string>('INR');
  // The default is the profile's currency, not the browser's locale; a pick (or a copied group) wins.
  const currencyTouched = useRef(false);
  const [type, setType] = useState<GroupType>(GroupType.Trip);
  const [simplify, setSimplify] = useState(true);
  const [people, setPeople] = useState<string[]>([]);
  const [person, setPerson] = useState('');
  // Family and Couple: E.164 numbers to invite once the group exists.
  const [phones, setPhones] = useState<string[]>([]);
  const [typedPhone, setTypedPhone] = useState('');
  const [phoneNote, setPhoneNote] = useState<string | null>(null);
  const [country, setCountry] = useState<string | null>(null);
  const [extras, setExtras] = useState<GroupExtras>(EMPTY_EXTRAS);
  const [ownEmoji, setOwnEmoji] = useState('');
  const [sources, setSources] = useState<GroupRow[]>([]);
  // Minted once, so a create whose reply was lost is replayed, not repeated.
  const [newGroupId] = useState(() => crypto.randomUUID());
  const [made, setMade] = useState<string | null>(null);
  const [left, setLeft] = useState<{
    details: boolean;
    people: string[];
    phones: string[];
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void waves
      .myProfile()
      .then((row) => {
        if (active) setCountry(row?.country_code ?? null);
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

  const adds = addOptionsFor(type);
  const couple = type === GroupType.Couple;
  const needsOwnPhone = adds.byPhone && !hasVerifiedPhone(session?.user);
  const ownDigits = (session?.user.phone ?? '').replace(/\D/g, '');

  /** Adds a typed number, skipping your own and repeats; a couple keeps one. */
  const addPhone = () => {
    const read = normaliseFamilyPhone(typedPhone, country);
    if (!read.ok) {
      setPhoneNote(
        read.problem === FamilyPhoneProblem.NeedsCountryCode ? f.needsCountryCode : null,
      );
      return;
    }
    if (ownDigits && read.phone.replace(/\D/g, '') === ownDigits) {
      setPhoneNote(f.self);
      return;
    }
    if (couple && phones.length >= 1) {
      setPhoneNote(f.coupleOneOnly);
      return;
    }
    setPhoneNote(null);
    setPhones((current) => (current.includes(read.phone) ? current : [...current, read.phone]));
    setTypedPhone('');
  };

  const create = async () => {
    setError(null);
    // The server refuses the creator's own membership without a verified
    // number (FAMILY_NEEDS_PHONE); say so before anything is made.
    if (needsOwnPhone) {
      setError(f.needsPhoneBody);
      return;
    }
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
    // Family and Couple never take a name: only the numbers are sent.
    const todo = left ?? {
      details: true,
      people: adds.byName ? people : [],
      phones: adds.byPhone ? (couple ? phones.slice(0, 1) : phones) : [],
    };
    const failed = { details: false, people: [] as string[], phones: [] as string[] };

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

    // One at a time: a couple's second place is decided by the first answer.
    let shareNeeded = false;
    let sent = 0;
    for (const phone of todo.phones) {
      try {
        const outcome = inviteOutcome(await waves.inviteFamilyByPhone(id, phone));
        if (outcome.kind === 'refused') failed.phones.push(phone);
        else {
          sent += 1;
          if (outcome.kind === 'share') shareNeeded = true;
        }
      } catch {
        failed.phones.push(phone);
      }
    }

    if (!failed.details && failed.people.length === 0 && failed.phones.length === 0) {
      // Somebody is not on Waves yet: the People page has the link to send them.
      goAfterSave(router, shareNeeded ? `/g/${id}/members` : `/g/${id}`);
      return;
    }
    // Say so, and keep what was typed: Retry sends only what is missing.
    setLeft(failed);
    setError(
      failed.phones.length > 0 && !failed.details && failed.people.length === 0
        ? `${sent > 0 ? `${fill(f.invitesSent, { n: String(sent) })} ` : ''}${f.invitesLater}`
        : t.groupsDepth.partialSave,
    );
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

        {adds.byPhone ? (
          <section className="panel">
            <h2>{couple ? f.peopleCoupleTitle : f.peopleTitle}</h2>
            {needsOwnPhone ? (
              <>
                <p>
                  <strong>{f.needsPhoneTitle}</strong>
                </p>
                <p className="faint">{f.needsPhoneBody}</p>
                <p>
                  <a href={APP_STORE_URL} rel="noopener noreferrer">
                    {t.referral.appStore}
                  </a>
                  {' · '}
                  <a href={playStoreUrl()} rel="noopener noreferrer">
                    {t.referral.googlePlay}
                  </a>
                </p>
              </>
            ) : (
              <>
                <p className="faint">{f.peopleHint}</p>
                <div className="row-field">
                  <input
                    value={typedPhone}
                    onChange={(event) => setTypedPhone(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        addPhone();
                      }
                    }}
                    inputMode="tel"
                    autoComplete="off"
                    placeholder={f.phoneLabel}
                    aria-label={f.phoneLabel}
                    disabled={couple && phones.length >= 1}
                  />
                  <button
                    type="button"
                    className="btn soft"
                    disabled={!typedPhone.trim() || (couple && phones.length >= 1)}
                    onClick={addPhone}
                  >
                    {f.addNumber}
                  </button>
                </div>
                <p className="faint">{couple ? f.coupleOneOnly : f.phoneHint}</p>
                {phoneNote ? <p className="error">{phoneNote}</p> : null}
                {phones.length > 0 ? (
                  <div className="people" style={{ marginBlockStart: 12 }}>
                    {phones.map((phone) => (
                      <button
                        key={phone}
                        type="button"
                        className="chip"
                        onClick={() => setPhones((current) => current.filter((p) => p !== phone))}
                        aria-label={fill(f.removeNumber, { phone })}
                      >
                        {phone}
                        <X size={14} strokeWidth={2.25} aria-hidden />
                      </button>
                    ))}
                  </div>
                ) : null}
              </>
            )}
          </section>
        ) : (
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
        )}

        {error ? <p className="error">{error}</p> : null}

        <button
          type="button"
          className="btn"
          disabled={busy || needsOwnPhone}
          onClick={() => void create()}
        >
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
