/**
 * Adding somebody to a family or couple group: by phone number, never by name.
 *
 * Family members join with their own Waves account, so everyone sees the same
 * money. So this asks for a number (typed, with the country picker, or taken
 * from a contact) and sends an invite to it. If somebody on Waves holds the
 * number, they see the invite in the app and accept it; otherwise the invite
 * waits for the number and the share sheet opens with the group's link, so they
 * can sign up with that number and join. Nobody is ever added silently.
 *
 * Below the form: the numbers still waiting, each with Cancel.
 */

import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Share, TextInput, View } from 'react-native';

import { dialingCodeForCountry, hasFamilyRelationships } from '@waves/core';
import { Button, Callout, Row, Text, useTheme } from '@waves/ui';

import { CountryCodePicker } from '@/components/CountryCodePicker';
import { type PickedContact } from '@/components/ContactPicker';
import { ensureGroupJoinToken, groupJoinLink } from '@/data/api';
import {
  useCancelFamilyInvite,
  useGroup,
  useGroupFamilyInvites,
  useInviteFamilyByPhone,
} from '@/data/hooks';
import { deviceCountry, fill, phoneLocalExample, useStrings, withDialCode } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { requestContacts } from '@/lib/contactPickerBridge';
import { friendlyError } from '@/lib/errors';
import {
  familyShareMessage,
  FamilyPhoneProblem,
  inviteOutcome,
  normaliseFamilyPhone,
  type FamilyInviteRefusal,
} from '@/lib/familyMembers';
import { router } from '@/lib/navigation';
import { displayPhone, toE164 } from '@/lib/phone';

export function FamilyInviteForm({
  groupId,
  onCancel,
  onAddChild,
}: {
  groupId: string;
  /** Shown as a Cancel button when the form was opened from a collapsed row. */
  onCancel?: () => void;
  /**
   * Family groups: "Add a child (no phone)". Absent, it opens the Members
   * screen's dependents form (A87).
   */
  onAddChild?: () => void;
}): React.JSX.Element {
  const theme = useTheme();
  const { t } = useStrings();
  const f = t.family;
  const p = t.familyPeople;
  const { profile } = useAuth();
  const { group } = useGroup(groupId);
  const invite = useInviteFamilyByPhone(groupId);
  const pending = useGroupFamilyInvites(groupId);
  const cancel = useCancelFamilyInvite(groupId);

  const [country, setCountry] = useState<string>(profile?.country_code ?? deviceCountry() ?? 'US');
  const [local, setLocal] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  /** The last number that needs the link sent to it by hand. */
  const [toShare, setToShare] = useState<string | null>(null);

  const isCouple = group.data?.type === 'couple';
  const groupName = group.data?.name?.trim() || t.misc.unnamed;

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
        return withDialCode(t.people.phoneNeedsCountryCode);
      case 'failed':
        return f.inviteFailed;
    }
  };

  /** Opens the share sheet with the group's link and the number to sign up with. */
  const shareLink = async (phone: string): Promise<void> => {
    try {
      const token = group.data?.join_token || (await ensureGroupJoinToken(groupId));
      await Share.share({
        message: familyShareMessage(f.shareMessage, {
          group: groupName,
          link: groupJoinLink(token),
          phone: displayPhone(phone),
        }),
      });
    } catch (caught) {
      setNote({ ok: false, text: friendlyError(caught, f.inviteFailed, 'family.share') });
    }
  };

  /** One number. Returns whether it went through, and says what happened. */
  const sendOne = async (phone: string, openShare: boolean): Promise<boolean> => {
    try {
      const outcome = inviteOutcome(await invite.mutateAsync(phone));
      const shown = displayPhone(phone);
      switch (outcome.kind) {
        case 'already_member':
          setNote({ ok: true, text: f.alreadyMember });
          return true;
        case 'on_waves':
          setNote({
            ok: true,
            text: outcome.alreadyInvited
              ? fill(f.alreadyInvited, { phone: shown })
              : fill(f.invitedOnWaves, { phone: shown }),
          });
          return true;
        case 'share':
          setNote({ ok: true, text: fill(f.invitedShare, { phone: shown }) });
          setToShare(phone);
          if (openShare) await shareLink(phone);
          return true;
        case 'refused':
          setNote({ ok: false, text: refusalText(outcome.refusal) });
          return false;
      }
    } catch (caught) {
      setNote({ ok: false, text: friendlyError(caught, f.inviteFailed, 'family.invite') });
      return false;
    }
  };

  const sendTyped = async (): Promise<void> => {
    if (busy) return;
    const typed = local.trim();
    const read = normaliseFamilyPhone(
      typed ? toE164(dialingCodeForCountry(country) ?? '', typed) : '',
      country,
    );
    if (!read.ok) {
      if (read.problem === FamilyPhoneProblem.NeedsCountryCode) {
        setNote({ ok: false, text: withDialCode(t.people.phoneNeedsCountryCode) });
      }
      return;
    }
    setBusy(true);
    setNote(null);
    setToShare(null);
    const ok = await sendOne(read.phone, true);
    if (ok) setLocal('');
    setBusy(false);
  };

  const sendPicked = async (people: readonly PickedContact[]): Promise<void> => {
    setBusy(true);
    setNote(null);
    setToShare(null);
    for (const person of people) {
      const read = normaliseFamilyPhone(person.phone, profile?.country_code);
      if (!read.ok) {
        setNote({ ok: false, text: fill(f.contactNoNumber, { name: person.name }) });
        continue;
      }
      // One person picked: open the share sheet for them. Several: the
      // "Send the link" button below covers the last one, and the rest are
      // listed under "Invited, waiting to join".
      await sendOne(read.phone, people.length === 1);
    }
    setBusy(false);
  };

  const openContacts = (): void => {
    requestContacts({ initial: [], onPicked: (people) => void sendPicked(people) });
    router.push('/contact-picker');
  };

  const waiting = pending.data ?? [];

  // A Family (not a Couple) can also hold kids with no phone: they are not
  // members and are not invited, so that door leads to the dependents form.
  const canAddChild = hasFamilyRelationships(group.data?.type);
  const addChild = (): void => {
    if (onAddChild) onAddChild();
    else router.push(`/group/${groupId}/members?addKid=1`);
  };

  return (
    <View style={{ gap: theme.spacing.md }}>
      {/* The owner's design (2026-12-12): a round person-plus mark beside the
          title, the number in one bordered field with its country, a filled
          Send Invite, an "Or" rule, then the secondary doors. */}
      <Row style={{ gap: theme.spacing.md, alignItems: 'center' }}>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            width: 56,
            height: 56,
            borderRadius: 28,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.color.brandSoft,
          }}
        >
          <Ionicons name="person-add-outline" size={26} color={theme.color.brand} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="heading" accessibilityRole="header">
            {isCouple ? f.addCoupleTitle : p.sheetTitle}
          </Text>
          <Text variant="caption" tone="muted">
            {isCouple ? f.whyNumber : p.sheetBody}
          </Text>
        </View>
      </Row>

      <Row
        style={{
          alignItems: 'center',
          borderWidth: 1,
          borderColor: theme.color.border,
          borderRadius: theme.radius.lg,
          overflow: 'hidden',
        }}
      >
        <CountryCodePicker
          code={country}
          onChange={(next) => {
            if (!busy) setCountry(next);
          }}
        />
        <View style={{ width: 1, alignSelf: 'stretch', backgroundColor: theme.color.border }} />
        <TextInput
          value={local}
          onChangeText={setLocal}
          editable={!busy}
          autoComplete="tel"
          keyboardType="phone-pad"
          accessibilityLabel={f.phoneLabel}
          placeholder={phoneLocalExample() || f.phonePlaceholder}
          placeholderTextColor={theme.color.textFaint}
          returnKeyType="send"
          onSubmitEditing={() => void sendTyped()}
          style={{
            flex: 1,
            fontSize: theme.typography.body.fontSize,
            color: theme.color.text,
            minHeight: 52,
            paddingHorizontal: theme.spacing.md,
            textAlign: 'auto',
          }}
        />
      </Row>

      <View style={{ gap: theme.spacing.sm }}>
        <Button
          label={f.sendInvite}
          variant="brand"
          icon={<Ionicons name="paper-plane-outline" size={18} color={theme.color.onBrand} />}
          disabled={busy || !local.trim()}
          onPress={() => void sendTyped()}
        />
        <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
          <View style={{ flex: 1, height: 1, backgroundColor: theme.color.border }} />
          <Text variant="caption" tone="muted">
            {p.or}
          </Text>
          <View style={{ flex: 1, height: 1, backgroundColor: theme.color.border }} />
        </Row>
        <Button
          label={f.fromContacts}
          variant="secondary"
          icon={<Ionicons name="person-circle-outline" size={18} color={theme.color.brand} />}
          disabled={busy}
          onPress={openContacts}
        />
        {canAddChild ? (
          <Button
            label={p.addChild}
            variant="secondary"
            icon={<Ionicons name="happy-outline" size={18} color={theme.color.brand} />}
            disabled={busy}
            onPress={addChild}
          />
        ) : null}
        {onCancel ? (
          <Button label={t.common.cancel} variant="ghost" disabled={busy} onPress={onCancel} />
        ) : null}
      </View>

      {note ? <Callout tone={note.ok ? 'positive' : 'negative'}>{note.text}</Callout> : null}
      {toShare ? (
        <Button
          label={f.shareLink}
          variant="secondary"
          size="sm"
          onPress={() => void shareLink(toShare)}
        />
      ) : null}

      {pending.isLoading ? <ActivityIndicator color={theme.color.brand} /> : null}
      {waiting.length > 0 ? (
        <View style={{ gap: theme.spacing.sm }}>
          <Text variant="caption" tone="muted">
            {f.pendingTitle}
          </Text>
          {waiting.map((row) => (
            <Row key={row.id} style={{ alignItems: 'center', gap: theme.spacing.sm }}>
              <Text variant="body" style={{ flex: 1 }} numberOfLines={1}>
                {displayPhone(row.phone)}
              </Text>
              <Button
                label={f.shareLink}
                accessibilityLabel={`${f.shareLink} ${displayPhone(row.phone)}`}
                variant="ghost"
                size="sm"
                onPress={() => void shareLink(row.phone)}
              />
              <Button
                label={f.cancelInvite}
                accessibilityLabel={fill(f.cancelInviteA11y, { phone: displayPhone(row.phone) })}
                variant="ghost"
                size="sm"
                disabled={cancel.isPending}
                onPress={() =>
                  cancel.mutate(row.id, {
                    onError: (caught) =>
                      setNote({
                        ok: false,
                        text: friendlyError(caught, t.couldNotSave, 'family.cancel'),
                      }),
                  })
                }
              />
            </Row>
          ))}
        </View>
      ) : null}
    </View>
  );
}
