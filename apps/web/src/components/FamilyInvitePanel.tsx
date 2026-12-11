'use client';

/**
 * Adding somebody to a Family or Couple group: by phone number, never by name.
 *
 * Family members join with their own Waves account (with a verified number),
 * so this sends an invite to a number through the same server path as the
 * phone (`waves_invite_family_by_phone`). If somebody findable on Waves holds
 * the number they see the invite in the app; otherwise the invite waits for the
 * number and the group link is shown here, ready to copy and send.
 *
 * Below the form: the numbers still waiting, each with Cancel. A couple is two
 * people, and a waiting invite holds the second place.
 */

import { useCallback, useEffect, useState } from 'react';

import type { GroupFamilyInvite, Member } from '@waves/api-client';

import { fill } from '@/i18n';
import { useStrings } from '@/i18n-context';
import { friendlyError } from '@/lib/errors';
import {
  coupleRoomLeft,
  familyShareMessage,
  FamilyPhoneProblem,
  inviteOutcome,
  normaliseFamilyPhone,
  type FamilyInviteRefusal,
} from '@/lib/familyMembers';
import { waves } from '@/lib/waves';

export function FamilyInvitePanel({
  groupId,
  groupName,
  couple,
  members,
}: {
  groupId: string;
  groupName: string;
  couple: boolean;
  /** Live members of the group, for the couple's two places. */
  members: readonly Member[];
}) {
  const { t } = useStrings();
  const f = t.groupsFamily;

  const [country, setCountry] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [waiting, setWaiting] = useState<GroupFamilyInvite[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  /** The number that needs the link sent to it by hand, and the link. */
  const [toShare, setToShare] = useState<{ phone: string; link: string } | null>(null);
  const [copied, setCopied] = useState<'link' | 'message' | null>(null);

  const loadWaiting = useCallback(async () => {
    setWaiting(await waves.groupFamilyInvites(groupId).catch(() => [] as GroupFamilyInvite[]));
  }, [groupId]);

  useEffect(() => {
    let active = true;
    void waves
      .myProfile()
      .then((row) => {
        if (active) setCountry(row?.country_code ?? null);
      })
      .catch(() => undefined);
    void waves
      .groupFamilyInvites(groupId)
      .then((rows) => {
        if (active) setWaiting(rows);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [groupId]);

  const accounts = members.filter((member) => member.profile_id && !member.left_at).length;
  const full = couple && coupleRoomLeft(accounts, waiting.length) === 0;

  const refusalText = (refusal: FamilyInviteRefusal): string => {
    switch (refusal) {
      case 'self':
        return f.self;
      case 'coupleFull':
        return f.coupleFull;
      case 'tooManyPending':
        return f.tooManyPending;
      case 'notFamily':
        return f.notFamily;
      case 'needsCountryCode':
        return f.needsCountryCode;
      case 'failed':
        return f.inviteFailed;
    }
  };

  /** The group's durable link (A47), the same string the phone shares. */
  const linkFor = async (phone: string) => {
    const token = await waves.ensureGroupJoinToken(groupId);
    setToShare({ phone, link: `${window.location.origin}/join#${token}` });
    setCopied(null);
  };

  const send = async () => {
    if (busy) return;
    const read = normaliseFamilyPhone(typed, country);
    if (!read.ok) {
      if (read.problem === FamilyPhoneProblem.NeedsCountryCode) {
        setNote({ ok: false, text: f.needsCountryCode });
      }
      return;
    }
    setBusy(true);
    setNote(null);
    setToShare(null);
    try {
      const outcome = inviteOutcome(await waves.inviteFamilyByPhone(groupId, read.phone));
      switch (outcome.kind) {
        case 'already_member':
          setNote({ ok: true, text: f.alreadyMember });
          break;
        case 'on_waves':
          setNote({
            ok: true,
            text: fill(outcome.alreadyInvited ? f.alreadyInvited : f.invitedOnWaves, {
              phone: read.phone,
            }),
          });
          break;
        case 'share':
          setNote({ ok: true, text: fill(f.invitedShare, { phone: read.phone }) });
          await linkFor(read.phone);
          break;
        case 'refused':
          setNote({ ok: false, text: refusalText(outcome.refusal) });
          break;
      }
      if (outcome.kind !== 'refused') setTyped('');
      await loadWaiting();
    } catch (caught) {
      setNote({
        ok: false,
        text: friendlyError(caught, 'web.family.invite', {
          fallback: f.inviteFailed,
          offline: t.errors.offline,
        }),
      });
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (invite: GroupFamilyInvite) => {
    setBusy(true);
    setNote(null);
    try {
      await waves.cancelFamilyInvite(invite.id);
      if (toShare?.phone === invite.phone) setToShare(null);
      await loadWaiting();
    } catch (caught) {
      setNote({
        ok: false,
        text: friendlyError(caught, 'web.family.cancel', {
          fallback: t.errors.couldNotSave,
          offline: t.errors.offline,
        }),
      });
    } finally {
      setBusy(false);
    }
  };

  const copy = async (text: string, which: 'link' | 'message') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      // The link is on screen and selectable; a refused clipboard is not a failure.
    }
  };

  return (
    <section className="panel">
      <h2>{couple ? f.addCoupleTitle : f.addTitle}</h2>
      <p className="faint">{f.whyNumber}</p>

      {full ? (
        <p className="faint">{f.coupleNoRoom}</p>
      ) : (
        <>
          <label className="field">
            <span className="field-label">{f.phoneLabel}</span>
            <input
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void send();
                }
              }}
              inputMode="tel"
              autoComplete="off"
              placeholder={f.phoneLabel}
              disabled={busy}
            />
            <span className="faint">{f.phoneHint}</span>
          </label>
          <button
            type="button"
            className="btn"
            disabled={busy || !typed.trim()}
            aria-busy={busy}
            onClick={() => void send()}
          >
            {busy ? f.sending : f.sendInvite}
          </button>
        </>
      )}

      {note ? (
        <p className={note.ok ? undefined : 'error'} role={note.ok ? 'status' : 'alert'}>
          {note.text}
        </p>
      ) : null}

      {toShare ? (
        <div className="field">
          <span className="field-label">{f.linkLabel}</span>
          <input readOnly value={toShare.link} onFocus={(event) => event.target.select()} />
          <div className="people" style={{ marginBlockStart: 8 }}>
            <button
              type="button"
              className="btn soft"
              onClick={() => void copy(toShare.link, 'link')}
            >
              {copied === 'link' ? f.copied : f.copyLink}
            </button>
            <button
              type="button"
              className="btn soft"
              onClick={() =>
                void copy(
                  familyShareMessage(f.shareMessage, {
                    group: groupName,
                    link: toShare.link,
                    phone: toShare.phone,
                  }),
                  'message',
                )
              }
            >
              {copied === 'message' ? f.copied : f.copyMessage}
            </button>
          </div>
        </div>
      ) : null}

      {waiting.length > 0 ? (
        <>
          <h3>{f.pendingTitle}</h3>
          <div className="list">
            {waiting.map((invite) => (
              <div key={invite.id} className="item" style={{ cursor: 'default' }}>
                <span className="grow">
                  <span className="title">{invite.phone}</span>
                </span>
                <button
                  type="button"
                  className="btn soft"
                  disabled={busy}
                  onClick={() => void linkFor(invite.phone).catch(() => undefined)}
                >
                  {f.linkLabel}
                </button>
                <button
                  type="button"
                  className="btn soft"
                  disabled={busy}
                  aria-label={fill(f.cancelInviteA11y, { phone: invite.phone })}
                  onClick={() => void cancel(invite)}
                >
                  {f.cancelInvite}
                </button>
              </div>
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
