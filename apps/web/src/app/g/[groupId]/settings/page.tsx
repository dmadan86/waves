'use client';

/**
 * What a group is, and how it ends.
 *
 * The top half is ordinary editing — a name, an icon, the currency new
 * expenses default to, and whether debts are simplified. The bottom half is the
 * two ways out, and they are deliberately different things:
 *
 *   * **Archive** is "off my list". Nothing is deleted, the numbers are still
 *     there, and it comes back.
 *   * **Delete** removes the group for everybody. The server allows it only
 *     when everyone is square and only for an admin, so the two refusals it can
 *     give are turned into sentences rather than shown raw.
 *
 * Changing the currency does not convert anything: expenses keep the currency
 * they were entered in (ADR-004), and the note says so, because a screen that
 * quietly re-denominated a ledger would be the worst bug this app could have.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';

import { GroupType, WavesApiError, type GroupRow, type Member } from '@waves/api-client';

import { AppFrame } from '@/components/AppFrame';
import { FamiliesEditor } from '@/components/FamiliesEditor';
import { GroupFxSection } from '@/components/GroupFxSection';
import type { CurrencyCode } from '@waves/core';
import { Section } from '@/components/Shell';
import { SkeletonRows } from '@/components/Skeleton';
import { waves } from '@/lib/waves';
import { fill } from '@/i18n';
import { useStrings } from '@/i18n-context';
import { currencyOptions } from '@/lib/currencies';
import { friendlyError } from '@/lib/errors';
import { becomesFamily, familyRefusalKind, placeholderBlockers } from '@/lib/familyMembers';
import { isCurrencyLocked, isCurrencyLockedError } from '@/lib/groupCurrency';
import { useFlagEnabled } from '@/lib/flags';
import { GroupExtraFields } from '@/components/GroupExtraFields';
import { putImage, StorageCapError } from '@/lib/upload';
import {
  DatesCheck,
  EMOJI_CHOICES,
  EMPTY_EXTRAS,
  budgetMinor,
  checkTripDates,
  extrasOf,
  firstGrapheme,
  hasDates,
  isPoolable,
  normaliseGroupDescription,
  normaliseGroupTag,
  type GroupExtras,
} from '@/lib/groupSetup';

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD', 'JPY'] as const;

export default function GroupSettingsPage() {
  return (
    <AppFrame current={Section.Groups}>
      {({ profileId }) => <GroupSettings profileId={profileId} />}
    </AppFrame>
  );
}

function GroupSettings({ profileId }: { profileId: string }) {
  const { t, locale } = useStrings();
  const params = useParams<{ groupId: string }>();
  const router = useRouter();
  const groupId = params.groupId;

  const [group, setGroup] = useState<GroupRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [iAmAdmin, setIAmAdmin] = useState(false);
  const [people, setPeople] = useState<Member[]>([]);
  const familiesOn = useFlagEnabled('group_units');
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState<string | null>(null);
  const [currency, setCurrency] = useState('INR');
  const [type, setType] = useState<GroupType>(GroupType.Trip);
  const [simplify, setSimplify] = useState(true);
  const [currencyLocked, setCurrencyLocked] = useState(false);
  const [extras, setExtras] = useState<GroupExtras>(EMPTY_EXTRAS);
  const [ownEmoji, setOwnEmoji] = useState('');
  const [muted, setMuted] = useState(false);
  const [converts, setConverts] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [row, members, expenses, settlements] = await Promise.all([
      waves.groupRow(groupId),
      waves.members(groupId),
      waves.expenses(groupId),
      waves.settlements(groupId),
    ]);
    setCurrencyLocked(isCurrencyLocked({ expenses, settlements }));
    // RLS answers "not yours" with no row rather than an error, so a stale or
    // borrowed URL lands here. Leaving `group` null is the signal for the
    // missing-group panel below — never an editable form over defaults.
    // A company has its own settings screen.
    if (row?.type === GroupType.Company) {
      router.replace(`/c/${groupId}/settings`);
      return true;
    }
    setGroup(row);
    setPeople(members);
    if (!row) return false;
    setName(row.name ?? '');
    setEmoji(row.cover_emoji);
    setCurrency(row.default_currency);
    setType(row.type);
    setSimplify(row.simplify_debts);
    setExtras(extrasOf(row));
    setConverts(row.convert_to_group_currency === true);
    setMuted(await waves.groupMuted(groupId, profileId).catch(() => false));
    setPhotoUrl(row.photo_path ? await waves.imageUrl('group-photos', row.photo_path) : null);
    setIAmAdmin(
      members.some((member) => member.profile_id === profileId && member.role === 'admin'),
    );
    return false;
  }, [groupId, profileId, router]);

  useEffect(() => {
    let active = true;
    let redirected = false;
    void (async () => {
      try {
        redirected = await load();
      } catch (caught) {
        if (active)
          setError(
            friendlyError(caught, 'web.groupSettings.load', {
              fallback: t.errors.couldNotLoad,
              offline: t.errors.offline,
            }),
          );
      } finally {
        if (active && !redirected) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [load, t.errors.couldNotLoad, t.errors.offline]);

  const run = async (action: () => Promise<void>, after?: () => void) => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await action();
      after?.();
    } catch (caught) {
      // Losing the race is not a failure to save — somebody else saved. Say so,
      // and pull their version in, so the next attempt starts from what is
      // actually in the group rather than overwriting it.
      if (isCurrencyLockedError(caught)) {
        setError(t.groupSettings.currencyLocked);
        setCurrencyLocked(true);
        setCurrency(group?.default_currency ?? currency);
      } else if (familyRefusalKind(caught)) {
        // Becoming a Family or Couple was refused: say who stands in the way.
        // A placeholder may have arrived since the page loaded, so read again.
        const fresh = await waves.members(groupId).catch(() => people);
        setPeople(fresh);
        const names = placeholderBlockers(fresh);
        setError(
          familyRefusalKind(caught) === 'needsAccount' && names.length > 0
            ? fill(t.groupsFamily.typeBlockedPlaceholders, { names: names.join(', ') })
            : familyRefusalKind(caught) === 'needsAccount'
              ? t.groupsFamily.refusalNeedsAccount
              : t.groupsFamily.typeBlockedUnverified,
        );
      } else if (caught instanceof WavesApiError && caught.code === 'stale_revision') {
        setError(t.groupSettings.changedElsewhere);
        await load().catch(() => undefined);
      } else {
        setError(
          friendlyError(caught, 'web.groupSettings.write', {
            fallback: t.errors.couldNotSave,
            offline: t.errors.offline,
          }),
        );
      }
    } finally {
      setBusy(false);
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

  // Family and Couple take only real accounts (20270408090000): a group with
  // placeholders cannot become one. Named here, before the save is refused.
  const familyBlockers = becomesFamily(group?.type, type) ? placeholderBlockers(people) : [];

  const archived = Boolean(group?.archived_at);
  const datesCheck = checkTripDates(extras.startDate, extras.endDate);
  const datesBad = datesCheck === DatesCheck.Incomplete || datesCheck === DatesCheck.Order;
  // Clearing both dates clears the trip's dates; a full pair sets them in the trip's own zone.
  const datesPatch =
    datesCheck === DatesCheck.Ok
      ? {
          start_date: extras.startDate,
          end_date: extras.endDate,
          time_zone: group?.start_date
            ? group.time_zone
            : Intl.DateTimeFormat().resolvedOptions().timeZone,
        }
      : datesCheck === DatesCheck.Empty
        ? { start_date: null, end_date: null }
        : {};

  const uploadPhoto = async (file: File) => {
    setPhotoNote(null);
    if (file.size > 10 * 1024 * 1024) {
      setPhotoNote(t.groupsDepth.photoTooBig);
      return;
    }
    if (!(await waves.canUploadGroupPhoto(groupId).catch(() => false))) {
      setPhotoNote(t.groupsDepth.photoPro);
      return;
    }
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${groupId}/cover.${ext}`;
    await run(
      async () => {
        try {
          await putImage({
            bucket: 'group-photos',
            path,
            body: file,
            contentType: file.type || 'image/jpeg',
            groupId,
          });
        } catch (caught) {
          if (caught instanceof StorageCapError) {
            setPhotoNote(t.groupsDepth.photoPro);
            return;
          }
          throw caught;
        }
        await waves.updateGroup(groupId, { photo_path: path });
      },
      () => void load(),
    );
  };

  if (loading) {
    return (
      <div className="app-body" aria-hidden>
        <div className="app-main">
          <section className="panel">
            <SkeletonRows rows={5} />
          </section>
        </div>
        <aside className="detail" />
      </div>
    );
  }

  // No row came back: the group was deleted, or this URL was never ours. The
  // same panel the group page shows — never a form over defaults, which would
  // offer to save a name and a currency onto a group that is not there.
  if (!group) {
    return (
      <div className="app-body">
        <div className="app-main">
          <section className="panel">
            <h2>{t.group.notYours}</h2>
            <p className="muted">{error ?? t.group.notYoursBody}</p>
            <Link className="btn soft" href="/groups">
              {t.groups.title}
            </Link>
          </section>
        </div>
        <aside className="detail" />
      </div>
    );
  }

  return (
    <div className="app-body">
      <div className="app-main">
        <div className="page-head">
          <h1>{t.groupSettings.title}</h1>
        </div>

        <section className="panel">
          <label className="field">
            <span className="field-label">{t.groupSettings.nameLabel}</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t.newGroup.namePlaceholder}
              autoComplete="off"
            />
          </label>

          <div className="field">
            <span className="field-label">{t.groupSettings.emojiLabel}</span>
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
            {familyBlockers.length > 0 ? (
              <p className="error" role="alert">
                {fill(t.groupsFamily.typeBlockedPlaceholders, {
                  names: familyBlockers.join(', '),
                })}
              </p>
            ) : null}
          </div>

          <label className="field">
            <span className="field-label">{t.groupSettings.currencyLabel}</span>
            <select
              value={currency}
              disabled={currencyLocked}
              onChange={(event) => setCurrency(event.target.value)}
            >
              {currencyOptions(locale, [currency, ...CURRENCIES]).map((option) => (
                <option key={option.code} value={option.code}>
                  {option.label}
                </option>
              ))}
            </select>
            <span className="faint">
              {currencyLocked ? t.groupSettings.currencyLocked : t.groupSettings.currencyNote}
            </span>
          </label>

          <label className="field row-field">
            <input
              type="checkbox"
              checked={simplify}
              onChange={(event) => setSimplify(event.target.checked)}
            />
            <span>
              <span className="field-label">{t.groupSettings.simplifyLabel}</span>
              <span className="faint"> {t.groupSettings.simplifyBody}</span>
            </span>
          </label>

          <button
            type="button"
            className="btn"
            disabled={busy || datesBad || familyBlockers.length > 0}
            onClick={() =>
              void run(
                () =>
                  waves.updateGroup(
                    groupId,
                    {
                      name: name.trim() || null,
                      cover_emoji: emoji,
                      default_currency: currency,
                      type,
                      simplify_debts: simplify,
                      description: normaliseGroupDescription(extras.description),
                      custom_tag: normaliseGroupTag(extras.tag),
                      cover_color: extras.color,
                      ...(type === GroupType.Event ? { event_template: extras.template } : {}),
                      ...(isPoolable(type) && iAmAdmin ? { ledger_mode: extras.mode } : {}),
                      ...(hasDates(type) ? datesPatch : {}),
                    },
                    // Every field at once, from a form that may have sat open:
                    // conditional on the row still being the one it was filled
                    // in from.
                    { ifUpdatedSeq: group?.updated_seq },
                  ),
                () => setSaved(true),
              )
            }
          >
            {saved ? t.groupSettings.saved : t.groupSettings.save}
          </button>
        </section>

        {error ? <p className="error">{error}</p> : null}

        <section className="panel">
          <GroupExtraFields
            type={type}
            currency={currency}
            value={extras}
            onChange={setExtras}
            showMode={iAmAdmin}
            disabled={busy}
          />
          {datesBad ? (
            <p className="error">
              {datesCheck === DatesCheck.Order
                ? t.groupsDepth.datesOrder
                : t.groupsDepth.datesIncomplete}
            </p>
          ) : null}
          {type === GroupType.Trip && iAmAdmin ? (
            <button
              type="button"
              className="btn soft"
              disabled={busy}
              onClick={() =>
                void run(
                  () =>
                    waves.setGroupBudget({
                      groupId,
                      amountMinor: budgetMinor(extras.budget, currency),
                      currency,
                    }),
                  () => setSaved(true),
                )
              }
            >
              {t.groupsDepth.budgetLabel}
            </button>
          ) : null}
          <div className="field">
            <input
              value={ownEmoji}
              aria-label={t.groupsDepth.emojiOwn}
              placeholder={t.groupsDepth.emojiOwn}
              style={{ maxWidth: 220 }}
              onChange={(event) => {
                setOwnEmoji(event.target.value);
                const own = firstGrapheme(event.target.value);
                if (own) setEmoji(own);
              }}
            />
          </div>
        </section>

        <section className="panel">
          <h2>{t.groupsDepth.photoLabel}</h2>
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- a signed storage URL, not a build-time asset
            <img src={photoUrl} alt="" style={{ maxWidth: 240, borderRadius: 12 }} />
          ) : null}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label={t.groupsDepth.photoUpload}
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void uploadPhoto(file);
            }}
          />
          {photoUrl ? (
            <button
              type="button"
              className="btn soft"
              disabled={busy}
              onClick={() =>
                void run(
                  () => waves.updateGroup(groupId, { photo_path: null }),
                  () => void load(),
                )
              }
            >
              {t.groupsDepth.photoRemove}
            </button>
          ) : null}
          {photoNote ? <p className="faint">{photoNote}</p> : null}
        </section>

        <section className="panel">
          <label className="field row-field">
            <input
              type="checkbox"
              checked={muted}
              disabled={busy}
              onChange={(event) =>
                void run(
                  () => waves.setGroupMuted(groupId, profileId, event.target.checked),
                  () => setMuted(event.target.checked),
                )
              }
            />
            <span>
              <span className="field-label">{t.groupsDepth.muteLabel}</span>
              <span className="faint"> {t.groupsDepth.muteBody}</span>
            </span>
          </label>
          <label className="field row-field">
            <input
              type="checkbox"
              checked={converts}
              disabled={busy || !iAmAdmin}
              onChange={(event) =>
                void run(
                  () => waves.setGroupConvert(groupId, event.target.checked),
                  () => setConverts(event.target.checked),
                )
              }
            />
            <span>
              <span className="field-label">{t.groupsDepth.convertLabel}</span>
              <span className="faint"> {t.groupsDepth.convertBody}</span>
            </span>
          </label>
        </section>

        {familiesOn ? (
          <section className="panel">
            <h2>{t.families.title}</h2>
            <FamiliesEditor
              units={group.units ?? null}
              members={people}
              canEdit={iAmAdmin && !archived}
              busy={busy}
              onChange={(next) =>
                // Only the row is re-read, not the form: unsaved edits above
                // stay, and the row's new revision is what the form saves against.
                void run(
                  // The whole map goes in one write, so it is conditional on the
                  // revision it was edited from: a second admin's stale map must
                  // not undo the first's move (the stale handler reloads).
                  () =>
                    waves.updateGroup(
                      groupId,
                      { units: next },
                      { ifUpdatedSeq: group.updated_seq },
                    ),
                  () => void waves.groupRow(groupId).then((row) => row && setGroup(row)),
                )
              }
            />
          </section>
        ) : null}

        {iAmAdmin && !archived ? (
          <GroupFxSection
            groupId={groupId}
            groupCurrency={group.default_currency as CurrencyCode}
          />
        ) : null}

        <section className="panel">
          <h2>{t.exportData.title}</h2>
          <p className="faint">{t.exportData.body}</p>
          <Link className="btn soft" href={`/g/${groupId}/export`}>
            {t.exportData.title}
          </Link>
        </section>

        <section className="panel">
          <h2>{t.groupSettings.danger}</h2>
          <p className="faint">{t.groupSettings.archiveBody}</p>
          <button
            type="button"
            className="btn soft"
            disabled={busy}
            onClick={() =>
              void run(
                () =>
                  waves.updateGroup(groupId, {
                    archived_at: archived ? null : new Date().toISOString(),
                  }),
                // One field, one intent — nothing of anybody else's to revert.
                () => void load(),
              )
            }
          >
            {archived ? t.groupSettings.unarchive : t.groupSettings.archive}
          </button>

          <p className="faint" style={{ marginBlockStart: 18 }}>
            {t.groupSettings.deleteBody}
          </p>
          <button
            type="button"
            className="btn soft"
            disabled={busy || !iAmAdmin}
            onClick={() => {
              if (!window.confirm(t.groupSettings.deleteConfirm)) return;
              void run(
                () => waves.deleteGroup(groupId),
                () => router.replace('/groups'),
              );
            }}
          >
            {t.groupSettings.delete}
          </button>
          {!iAmAdmin ? <p className="faint">{t.groupSettings.adminOnly}</p> : null}
        </section>
      </div>
      <aside className="detail" />
    </div>
  );
}
