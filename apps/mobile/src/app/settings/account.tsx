/**
 * Adding your details, whenever you feel like it (ADR-006).
 *
 * Waves asks for nothing to get started, so this screen exists for the moment
 * someone decides they want the account to outlive the phone. It attaches an
 * email or a phone number to the account they already have — it does not make
 * a new one, so everything entered as a guest comes with them.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';

import {
  Badge,
  Button,
  Callout,
  ChipRow,
  directionalIcon,
  Divider,
  EmptyState,
  Row,
  Screen,
  Text,
  useTabBarClearance,
  useTheme,
} from '@waves/ui';

import {
  countryFlag,
  countryName,
  currencyForCountry,
  currencySymbol,
  dialingCodeForCountry,
  fallbackCurrency,
  resolveCurrency,
} from '@waves/core';

import { PlainHeader } from '@/components/standard/PlainHeader';
import { CountryCodePicker } from '@/components/CountryCodePicker';
import { DismissibleCallout } from '@/components/DismissibleCallout';
import { CurrencySheet } from '@/components/expense/CurrencySheet';
import { EditTextSheet } from '@/components/EditTextSheet';
import { ProfileAvatar } from '@/components/ProfileAvatar';
import { useViewerIdentity } from '@/lib/viewerIdentity';
import { GoogleMark } from '@/components/SocialTile';
import { useAvatarEditor } from '@/lib/avatarEditor';
import { requestCountry } from '@/lib/countryPickerBridge';
import { currencyAfterCountryChange, currencyOrigin } from '@/lib/accountCurrency';
import { friendlyError } from '@/lib/errors';
import {
  confirmContact,
  ContactChannel,
  ContactUnlinkRefused,
  fetchContactUnlinks,
  startAddingContact,
  unlinkContact,
} from '@/data/api';
import { deviceCountry, fill, phoneLocalExample, useStrings } from '@/i18n';
import { useDialog } from '@/lib/dialog';
import { displayPhone, toE164 } from '@/lib/phone';
import { useAuth } from '@/lib/auth';
import { useIdentityTaken } from '@/lib/useIdentityTaken';
import { router } from '@/lib/navigation';
import { SPEC_ACCENT, SPEC_INK, SPEC_MUTED } from '@/lib/specPalette';
import {
  PhoneSignInUnavailable,
  PhoneVerifyError,
  phoneErrorKind,
  phoneSignInAvailable,
} from '@/lib/phoneAuth';
import { phoneChangeOpensAt } from '@/lib/familyMembers';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

export default function AccountScreen() {
  const { profile, profileSettled, reloadProfile } = useAuth();
  const { t } = useStrings();
  // The name field seeds from `profile` exactly once. Mount the form only once
  // there is a profile to seed from, keyed on its id, so a name that arrives
  // after the first paint is not left as an empty seed that Save would write
  // back over the real row.
  //
  // Blank while it is on its way, but not blank for ever: when the load has
  // settled with no profile it is not coming, and an empty screen with no way
  // out is the wrong answer to that.
  if (!profile) {
    return (
      <Screen edges={[]}>
        <PlainHeader title={t.contact.title} />
        {profileSettled ? (
          <EmptyState
            title={t.loadError}
            body={t.loadErrorBody}
            action={<Button label={t.retry} variant="secondary" onPress={reloadProfile} />}
          />
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator />
          </View>
        )}
      </Screen>
    );
  }
  return <AccountForm key={profile.id} />;
}

function AccountForm() {
  const theme = useTheme();
  const clearance = useTabBarClearance();
  const { t, locale } = useStrings();
  const { session, profile, isGuest, refresh, updateProfile, withGoogle, withApple } = useAuth();
  const resolveIdentityTaken = useIdentityTaken();

  // Set when a guest was sent here by a limit rather than arriving on their own
  // (ADR-006 addendum). It only changes the explainer at the top; the linking
  // below is the same either way.
  const { reason } = useLocalSearchParams<{
    reason?: 'group_limit' | 'trial_expired' | 'join' | 'family';
  }>();
  const gateBody =
    reason === 'group_limit'
      ? t.contact.gateGroupBody
      : reason === 'trial_expired'
        ? t.contact.gateExpiredBody
        : reason === 'join'
          ? t.contact.gateJoinBody
          : reason === 'family'
            ? t.family.gateFamilyBody
            : null;

  // The display name lives here now — "You" folded into "Your account", since
  // both were the same thing edited on two screens. Seeded once from the
  // profile; the key on this screen's owner keeps it honest across a swap.
  const [name, setName] = useState(profile?.display_name ?? '');
  const [nameStatus, setNameStatus] = useState<string | null>(null);
  /** Which row's editor is open, or null. */
  const [editing, setEditing] = useState<'name' | 'address' | null>(null);
  const [rowSaving, setRowSaving] = useState(false);
  // The portrait's sheet, shared with Settings so the two cannot drift.
  const photo = useAvatarEditor();

  // Region: the country decides the default currency (and settle rails) and,
  // optionally, a postal address. Seeded from the profile, falling back to the
  // phone's region so the field is rarely empty on first open.
  const [country, setCountry] = useState<string | null>(
    profile?.country_code ?? deviceCountry() ?? null,
  );
  const [regionStatus, setRegionStatus] = useState<string | null>(null);
  const [address, setAddress] = useState(profile?.address ?? '');
  const [addressStatus, setAddressStatus] = useState<string | null>(null);
  // The country drives this: it is what every new group and expense starts on.
  const [currency, setCurrency] = useState<string>(
    resolveCurrency(profile?.default_currency, country, fallbackCurrency()),
  );
  const [pickingCurrency, setPickingCurrency] = useState(false);
  const currencyChosen = currencyOrigin(currency, currencyForCountry(country)) === 'chosen';
  // The list has one place to say something went wrong, so the three writes
  // behind it share one line rather than each owning a slot in a layout that no
  // longer has slots.
  const rowStatus = [nameStatus, regionStatus, addressStatus].find(
    (line) => line && line !== t.account.saved,
  );

  const [pickedChannel, setChannel] = useState<ContactChannel>(ContactChannel.Email);
  const [value, setValue] = useState('');
  // The dial code is a control, not a prefix baked into the field: the phone's
  // region is a guess, wrong for anyone whose language is English (US) while
  // they sit in India. The field holds the local digits; this holds the country.
  const [phoneCountry, setPhoneCountry] = useState<string>(
    profile?.country_code ?? deviceCountry() ?? 'US',
  );
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // Changing the number in one step: the form below proves the NEW number with
  // a code and `phone-verify` (attach) swaps it in. Not Supabase's
  // updateUser({ phone }) + verifyOtp('phone_change'): this app proves numbers
  // with Firebase, never GoTrue's SMS, so both ways in stay one path. Open a
  // week after the current number was confirmed, the same lock as Unlink; the
  // server enforces it (CHANGE_TOO_SOON / CONTACT_CHANGE_TOO_SOON).
  const [changingPhone, setChangingPhone] = useState(false);
  const [changed, setChanged] = useState(false);

  // A stable subtitle for the identity header: the account's own contact,
  // independent of which channel the form below is currently pointed at, so it
  // does not flip as the chips are toggled. Purely a label.
  const accountContact = session?.user.email ?? session?.user.phone ?? null;

  // Same face everyone else sees (profiles.avatar_url), provider photo only as fallback.
  const { avatarUrl } = useViewerIdentity();

  // The name shown in the header portrait, never blank — the same "You"
  // fallback the save path already uses, so the header agrees with the row.
  const displayName = name.trim() || t.account.you;

  // Which providers already sign this account in, so a linked one shows as done
  // rather than offering to link what is already linked. Adding one goes through
  // the same `withGoogle`/`withApple` the sign-in screen uses: for somebody
  // already signed in, `planAuth` turns that into a link, never a fresh sign-in
  // that would strand this account (ADR-006).
  const linkedProviders = new Set(
    (session?.user.identities ?? []).map((identity) => identity.provider),
  );

  // ── Linked email and phone, and the week either way ──────────────────────
  // A contact can be unlinked a week after it was linked, and a new one linked
  // a week after an unlink. The server enforces both (`contact-unlink`, and a
  // guard on the auth row); these dates are only so the screen can say when.
  const WEEK = 7 * 24 * 60 * 60 * 1000;
  const [now, setNow] = useState(() => Date.now());
  const [unlinks, setUnlinks] = useState<Partial<Record<ContactChannel, string>>>({});
  const [unlinking, setUnlinking] = useState<ContactChannel | null>(null);
  const { confirm: confirmDialog } = useDialog();
  const loadUnlinks = useCallback(() => {
    void fetchContactUnlinks()
      .then((rows) => {
        setUnlinks(rows);
        setNow(Date.now());
      })
      .catch(() => undefined); // offline: the unlock dates just stay hidden
  }, []);
  useEffect(() => {
    loadUnlinks();
  }, [loadUnlinks]);

  const user = session?.user;
  const linkedContacts = [
    user?.email
      ? {
          channel: ContactChannel.Email,
          value: user.email,
          unlockAt: Date.parse(user.email_confirmed_at ?? '') + WEEK || 0,
        }
      : null,
    user?.phone
      ? {
          channel: ContactChannel.Phone,
          value: displayPhone(user.phone),
          unlockAt: Date.parse(user.phone_confirmed_at ?? '') + WEEK || 0,
        }
      : null,
  ].filter((contact) => contact !== null);
  // Every way back in: a linked email or phone, or a Google / Apple identity.
  const waysIn =
    linkedContacts.length +
    (linkedProviders.has('google') ? 1 : 0) +
    (linkedProviders.has('apple') ? 1 : 0);
  const onlyWayIn = waysIn <= 1;
  const addable = [
    ...(user?.email ? [] : [ContactChannel.Email]),
    ...((user?.phone && !changingPhone) || !phoneSignInAvailable() ? [] : [ContactChannel.Phone]),
  ];
  // The form follows whatever is left to add: once email is linked, it is the
  // phone form, and the other way round.
  const channel = changingPhone
    ? ContactChannel.Phone
    : addable.includes(pickedChannel)
      ? pickedChannel
      : (addable[0] ?? pickedChannel);
  const phoneChangeAt = phoneChangeOpensAt(user?.phone_confirmed_at);
  const startChange = (): void => {
    setChangingPhone(true);
    setChanged(false);
    setSent(false);
    setDone(false);
    setError(null);
    setValue('');
    setCode('');
  };
  const stopChange = (): void => {
    if (busy) return;
    setChangingPhone(false);
    setSent(false);
    setError(null);
    setValue('');
    setCode('');
  };
  const unlinkedAt = unlinks[channel];
  const relinkAt = unlinkedAt ? Date.parse(unlinkedAt) + WEEK : null;
  const shortDate = (at: number): string =>
    dateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(new Date(at));

  const unlink = async (which: ContactChannel): Promise<void> => {
    const phoneRow = which === ContactChannel.Phone;
    const sure = await confirmDialog({
      title: phoneRow ? t.contact.unlinkPhoneTitle : t.contact.unlinkEmailTitle,
      body: phoneRow ? t.contact.unlinkPhoneBody : t.contact.unlinkEmailBody,
      confirmLabel: t.contact.unlink,
      tone: 'danger',
    });
    if (!sure) return;
    setError(null);
    setUnlinking(which);
    try {
      await unlinkContact(which);
      await refresh();
      loadUnlinks();
    } catch (caught) {
      // A refusal is not a failure: it says why, in words the rows use.
      if (caught instanceof ContactUnlinkRefused) {
        setError(
          caught.code === 'TOO_SOON' && caught.unlockAt !== null
            ? fill(t.contact.unlinkFrom, { date: shortDate(caught.unlockAt) })
            : caught.code === 'LAST_SIGN_IN'
              ? t.contact.onlyWayIn
              : t.couldNotSave,
        );
        loadUnlinks();
      } else {
        setError(friendlyError(caught, t.couldNotSave, 'account.unlinkContact'));
      }
    } finally {
      setUnlinking(null);
    }
  };

  const link = async (start: () => Promise<void>): Promise<void> => {
    setError(null);
    setBusy(true);
    try {
      await start();
      await refresh();
    } catch (thrown) {
      // Already somebody's login: offer the switch instead of an error.
      const caught = await resolveIdentityTaken(thrown);
      if (caught !== null) setError(friendlyError(caught, t.couldNotSave, 'account.link'));
    } finally {
      setBusy(false);
    }
  };

  const saveName = async (next: string): Promise<void> => {
    setNameStatus(null);
    setRowSaving(true);
    try {
      // Only the name. The empty name falls back to "You" so nobody is nameless.
      await updateProfile({ display_name: next.trim() || t.account.you });
      setName(next.trim());
      setNameStatus(t.account.saved);
      // Closed only once the write landed: a sheet that shuts on tap and fails
      // behind the person's back is how a name silently does not change.
      setEditing(null);
    } catch (caught) {
      setNameStatus(friendlyError(caught, t.couldNotSave, 'account.saveName'));
    } finally {
      setRowSaving(false);
    }
  };

  // Picking a country saves it and, with it, the currency it implies — the one
  // decision the field exists to make. Serialised: a save in flight blocks a
  // second pick, so a slow first response can never land after and overwrite a
  // newer choice, and a failed save puts the row back to the country that is
  // actually stored rather than leaving an unsaved one selected.
  const countrySaving = useRef(false);
  const saveCountry = async (next: string | null): Promise<void> => {
    if (countrySaving.current) return;
    const prior = country;
    const priorCurrency = currency;
    const nextCurrency = currencyAfterCountryChange(
      currency,
      currencyForCountry(prior),
      currencyForCountry(next),
    );
    countrySaving.current = true;
    setCountry(next);
    setCurrency(nextCurrency);
    setRegionStatus(null);
    try {
      await updateProfile({
        country_code: next,
        default_currency: nextCurrency,
      });
      setRegionStatus(t.account.saved);
    } catch (caught) {
      setCountry(prior);
      setCurrency(priorCurrency);
      setRegionStatus(friendlyError(caught, t.couldNotSave, 'account.saveCountry'));
    } finally {
      countrySaving.current = false;
    }
  };

  // Picking a currency overrides the country's; same column, same write.
  const saveCurrency = async (next: string): Promise<void> => {
    setPickingCurrency(false);
    if (countrySaving.current || next === currency) return;
    const prior = currency;
    countrySaving.current = true;
    setCurrency(next);
    setRegionStatus(null);
    try {
      await updateProfile({ default_currency: next });
      setRegionStatus(t.account.saved);
    } catch (caught) {
      setCurrency(prior);
      setRegionStatus(friendlyError(caught, t.couldNotSave, 'account.saveCurrency'));
    } finally {
      countrySaving.current = false;
    }
  };

  const saveAddress = async (next: string): Promise<void> => {
    setAddressStatus(null);
    setRowSaving(true);
    try {
      // Empty clears it to null rather than storing a blank string.
      await updateProfile({ address: next.trim() || null });
      setAddress(next.trim());
      setAddressStatus(t.account.saved);
      setEditing(null);
    } catch (caught) {
      setAddressStatus(friendlyError(caught, t.couldNotSave, 'account.saveAddress'));
    } finally {
      setRowSaving(false);
    }
  };

  // One normalised form is validated, sent and confirmed, so the code always
  // goes to the address the confirmation is checked against. For a phone that is
  // the picked country's dial code plus the local digits typed in the field.
  const dialCode = dialingCodeForCountry(phoneCountry) ?? '';
  const normalised = channel === ContactChannel.Email ? value.trim() : toE164(dialCode, value);

  const looksValid =
    channel === ContactChannel.Email
      ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalised)
      : /^\+?[0-9]{8,15}$/.test(normalised);

  // Firebase's refusals, said as what to do about them; anything else falls
  // through to the generic sentence.
  const phoneMessage = (caught: unknown): string | null => {
    if (caught instanceof PhoneSignInUnavailable) return t.contact.phoneErrors.unavailable;
    if (caught instanceof PhoneVerifyError) {
      if (caught.serverCode === 'CHANGE_TOO_SOON') return t.family.changeTooSoon;
      if (caught.serverCode === 'PHONE_TAKEN') return t.family.phoneTaken;
    }
    if (/CONTACT_CHANGE_TOO_SOON|CHANGE_TOO_SOON/.test((caught as Error | null)?.message ?? '')) {
      return t.family.changeTooSoon;
    }
    const kind = phoneErrorKind(caught);
    return kind ? t.contact.phoneErrors[kind] : null;
  };

  const send = async (): Promise<void> => {
    setError(null);
    setBusy(true);
    try {
      await startAddingContact(channel, normalised);
      setSent(true);
    } catch (caught) {
      setError(
        phoneMessage(caught) ?? friendlyError(caught, t.couldNotSave, 'account.sendContact'),
      );
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (): Promise<void> => {
    setError(null);
    setBusy(true);
    try {
      await confirmContact(channel, normalised, code);
      await refresh();
      if (changingPhone) {
        setChangingPhone(false);
        setChanged(true);
        setValue('');
      }
      setDone(true);
      setSent(false);
      setCode('');
    } catch (caught) {
      setError(
        phoneMessage(caught) ?? friendlyError(caught, t.couldNotSave, 'account.confirmContact'),
      );
    } finally {
      setBusy(false);
    }
  };

  const dark = theme.scheme === 'dark';
  const ink = dark ? theme.color.text : SPEC_INK;
  const muted = dark ? theme.color.textMuted : SPEC_MUTED;
  const accent = dark ? theme.color.brand : SPEC_ACCENT;
  const inputStyle = {
    fontSize: theme.typography.body.fontSize,
    color: ink,
    backgroundColor: theme.color.surfaceMuted,
    borderRadius: theme.radius.lg,
    paddingHorizontal: theme.spacing.md,
    height: 44,
  };
  const actionLabel = sent
    ? t.contact.confirm
    : channel === ContactChannel.Email
      ? t.contact.sendCodeEmail
      : t.contact.sendCodePhone;
  const actionDisabled = busy || (sent ? code.trim().length < 6 : !looksValid);

  return (
    <Screen edges={[]}>
      {/* Two faint lavender washes behind the portrait, as on the mockup. */}
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
        <View
          style={{
            position: 'absolute',
            top: 90,
            left: -80,
            width: 200,
            height: 220,
            borderRadius: theme.radius.pill,
            backgroundColor: theme.color.surfaceMuted,
            opacity: 0.8,
          }}
        />
        <View
          style={{
            position: 'absolute',
            top: 110,
            right: -90,
            width: 200,
            height: 220,
            borderRadius: theme.radius.pill,
            backgroundColor: theme.color.surfaceMuted,
            opacity: 0.8,
          }}
        />
      </View>

      <PlainHeader title={t.contact.title} />

      {/* The keyboard lifts the page, as on Add vehicle, so the inline fields stay in view while
          typing. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: clearance,
            gap: theme.spacing.md,
          }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          {/* Who this account is. The portrait carries the camera badge and opens
            the same sheet the Settings portrait does (`useAvatarEditor`), so
            there is one behaviour and not two that drift. */}
          <View style={{ alignItems: 'center', gap: 2 }}>
            <ProfileAvatar
              name={displayName}
              avatarUrl={avatarUrl}
              size={84}
              onPress={photo.open}
              busy={photo.busy}
              lightBadge
            />
            <Row style={{ gap: theme.spacing.sm, marginTop: theme.spacing.sm }}>
              <Text
                style={{ fontSize: theme.typography.title.fontSize, fontWeight: '800', color: ink }}
              >
                {displayName}
              </Text>
              {/* Held back for the untouched "Guest" name, where it would only
                repeat it and read as a bug. */}
              {isGuest && displayName !== 'Guest' ? <Badge label={t.common.guest} /> : null}
            </Row>
            {accountContact ? (
              <Text style={{ fontSize: theme.typography.caption.fontSize, color: muted }}>
                {accountContact}
              </Text>
            ) : null}
            {photo.status ? (
              <Text variant="caption" tone="negative">
                {photo.status}
              </Text>
            ) : null}
          </View>

          {/* What you have set, as label-and-value rows you can read at a glance;
            each opens a focused editor. Currency follows the country until the
            person picks one of their own. */}
          <SoftCard style={{ paddingVertical: 0, paddingBottom: 4, gap: 0 }}>
            <DetailRow
              icon="person-outline"
              tint={theme.tint.lilac}
              label={t.account.displayName}
              sub={name.trim() || t.common.yourName}
              onPress={() => setEditing('name')}
            />
            <Divider />
            <DetailRow
              icon="location-outline"
              tint={theme.tint.mint}
              label={t.pickers.country}
              value={
                country
                  ? `${countryFlag(country) ?? ''} ${countryName(country) ?? country}`.trim()
                  : t.account.countryRequired
              }
              onPress={() => {
                requestCountry({
                  initial: country,
                  onPicked: (next: string | null) => void saveCountry(next),
                });
                router.push('/country');
              }}
            />
            <Divider />
            <DetailRow
              icon="cash-outline"
              tint={theme.tint.sky}
              label={t.account.currencyLabel}
              sub={currencyChosen ? t.account.currencyChosen : t.account.currencyFromCountry}
              value={`${currencySymbol(currency)} ${currency}`}
              onPress={() => setPickingCurrency(true)}
            />
            <Divider />
            <DetailRow
              icon="home-outline"
              tint={theme.tint.peach}
              label={t.account.addressTitle}
              sub={address.trim() || t.account.addressOptional}
              onPress={() => setEditing('address')}
            />
          </SoftCard>

          {/* How people pay you — lives here so the two halves of the financial
            profile (who you are, how you receive money) stay on the same screen,
            reached from one row in Settings rather than two. */}
          <SoftCard style={{ paddingVertical: 0, paddingBottom: 4, gap: 0 }}>
            <DetailRow
              icon="card-outline"
              tint={theme.tint.sky}
              label={t.account.facePaying}
              sub={t.account.howPeoplePayYou}
              onPress={() => router.push('/settings/paying')}
            />
          </SoftCard>

          {/* One line of bad news for the rows above. Silent when a save worked:
            the row already shows the new value. */}
          {rowStatus ? (
            <Text variant="caption" tone="negative">
              {rowStatus}
            </Text>
          ) : null}

          {/* The limit that sent them here is the reason for the visit, so it
            stays; the guest reassurance can be closed for good. */}
          {gateBody ? (
            <Callout tone="info" title={t.contact.gateTitle}>
              {gateBody}
            </Callout>
          ) : isGuest ? (
            <DismissibleCallout name="account.guestReassurance" tone="info">
              {t.contact.guestBody}
            </DismissibleCallout>
          ) : null}

          <View style={{ marginTop: theme.spacing.xs, paddingHorizontal: 4 }}>
            <Text
              accessibilityRole="header"
              style={{ fontSize: theme.typography.heading.fontSize, fontWeight: '800', color: ink }}
            >
              {t.contact.securityTitle}
            </Text>
            <Text style={{ fontSize: theme.typography.caption.fontSize, color: muted }}>
              {t.contact.securitySub}
            </Text>
          </View>

          {/* An email or phone — either signs you back in on another phone. What
            is linked shows as a plain row with Unlink (a week after it was
            linked, and never the last way in); what is not gets the form. */}
          <SoftCard>
            {linkedContacts.map((contact, index) => (
              <View key={contact.channel}>
                {index > 0 ? <Divider /> : null}
                <LinkedContactRow
                  icon={contact.channel === ContactChannel.Email ? 'mail-outline' : 'call-outline'}
                  title={
                    contact.channel === ContactChannel.Email ? t.contact.email : t.contact.phone
                  }
                  value={contact.value}
                  note={
                    onlyWayIn
                      ? t.contact.onlyWayIn
                      : contact.unlockAt > now
                        ? fill(t.contact.unlinkFrom, { date: shortDate(contact.unlockAt) })
                        : null
                  }
                  canUnlink={!onlyWayIn && contact.unlockAt <= now}
                  busy={unlinking === contact.channel}
                  label={t.contact.unlink}
                  onUnlink={() => void unlink(contact.channel)}
                  // Changing keeps a way in, so it is offered even when the
                  // number is the only one; only the week's lock holds it back.
                  change={
                    contact.channel === ContactChannel.Phone &&
                    phoneSignInAvailable() &&
                    !changingPhone
                      ? phoneChangeAt <= now
                        ? { label: t.family.changeNumber, onPress: startChange }
                        : {
                            note: fill(t.family.changeFrom, { date: shortDate(phoneChangeAt) }),
                          }
                      : undefined
                  }
                />
              </View>
            ))}

            {addable.length > 0 ? (
              <>
                {linkedContacts.length > 0 ? <Divider /> : null}
                <Row style={{ gap: 12, alignItems: 'center' }}>
                  <Disc
                    icon={channel === ContactChannel.Email ? 'mail-outline' : 'call-outline'}
                    tint={theme.tint.lilac}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      style={{
                        fontSize: theme.typography.body.fontSize,
                        fontWeight: '700',
                        color: ink,
                      }}
                    >
                      {changingPhone
                        ? t.family.changeTitle
                        : linkedContacts.length > 0
                          ? t.contact.addAnother
                          : channel === ContactChannel.Email
                            ? t.contact.email
                            : t.contact.phone}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={{ fontSize: theme.typography.caption.fontSize, color: muted }}
                    >
                      {channel === ContactChannel.Email
                        ? t.contact.emailAddress
                        : t.contact.phoneNumber}
                    </Text>
                    {channel === ContactChannel.Phone ? (
                      <Text style={{ fontSize: theme.typography.micro.fontSize, color: muted }}>
                        {changingPhone ? t.family.changeBody : t.phonePrompt.discoveryHint}
                      </Text>
                    ) : null}
                  </View>
                </Row>

                {/* Only the channels not linked yet — and phone only where the
                  build can prove one: the code comes from a native module. */}
                {changingPhone ? (
                  <Button
                    label={t.common.cancel}
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onPress={stopChange}
                  />
                ) : null}

                {addable.length > 1 && !changingPhone ? (
                  <ChipRow<ContactChannel>
                    value={channel}
                    onChange={(next) => {
                      // Not mid-request: switching the target while a code is in
                      // flight would check it against a different address.
                      if (busy) return;
                      setChannel(next);
                      setSent(false);
                      setDone(false);
                      setError(null);
                      setValue('');
                    }}
                    options={addable.map((option) => ({
                      value: option,
                      label: option === ContactChannel.Email ? t.contact.email : t.contact.phone,
                    }))}
                  />
                ) : null}

                {relinkAt !== null && relinkAt > now ? (
                  // Unlinked less than a week ago: the server would refuse a new
                  // one, so the form waits and says until when.
                  <Text style={{ fontSize: theme.typography.caption.fontSize, color: muted }}>
                    {fill(t.contact.relinkFrom, { date: shortDate(relinkAt) })}
                  </Text>
                ) : sent ? (
                  <View style={{ gap: theme.spacing.xs }}>
                    <Text style={{ fontSize: theme.typography.micro.fontSize, color: muted }}>
                      {channel === ContactChannel.Email
                        ? t.contact.codeEmailed
                        : t.contact.codeTexted}
                    </Text>
                    <Row style={{ gap: theme.spacing.sm }}>
                      <TextInput
                        value={code}
                        onChangeText={setCode}
                        editable={!busy}
                        keyboardType="number-pad"
                        maxLength={6}
                        // The code has just arrived — let the OS offer the one-tap
                        // fill: `sms-otp` on Android, `oneTimeCode` on iOS.
                        autoComplete="sms-otp"
                        textContentType="oneTimeCode"
                        accessibilityLabel={t.contact.verificationCode}
                        placeholder="123456"
                        placeholderTextColor={theme.color.textFaint}
                        style={[inputStyle, { flex: 1, fontWeight: '700', letterSpacing: 4 }]}
                      />
                      <PillButton
                        label={actionLabel}
                        disabled={actionDisabled}
                        busy={busy}
                        onPress={() => void confirm()}
                      />
                    </Row>
                    <Button
                      label={t.contact.useDifferent}
                      variant="ghost"
                      size="sm"
                      onPress={() => setSent(false)}
                    />
                  </View>
                ) : channel === ContactChannel.Email ? (
                  <Row style={{ gap: theme.spacing.sm }}>
                    <TextInput
                      value={value}
                      onChangeText={(next) => {
                        setValue(next);
                        setSent(false);
                        setDone(false);
                      }}
                      editable={!busy}
                      autoCapitalize="none"
                      autoComplete="email"
                      keyboardType="email-address"
                      accessibilityLabel={t.contact.emailAddress}
                      placeholder={t.contact.emailPlaceholder}
                      placeholderTextColor={theme.color.textFaint}
                      style={[inputStyle, { flex: 1 }]}
                    />
                    <PillButton
                      label={actionLabel}
                      disabled={actionDisabled}
                      busy={busy}
                      onPress={() => void send()}
                    />
                  </Row>
                ) : (
                  // The dial code is its own control; the field beside it holds only
                  // local digits.
                  <View style={{ gap: theme.spacing.sm }}>
                    <Row style={{ gap: theme.spacing.sm, alignItems: 'stretch' }}>
                      <CountryCodePicker
                        code={phoneCountry}
                        onChange={(next) => {
                          // A new dial code is a new number: any code already sent no
                          // longer matches. Never mid-request.
                          if (busy) return;
                          setPhoneCountry(next);
                          setSent(false);
                          setDone(false);
                          setError(null);
                          setCode('');
                        }}
                      />
                      <TextInput
                        value={value}
                        onChangeText={(next) => {
                          setValue(next);
                          setSent(false);
                          setDone(false);
                        }}
                        editable={!busy}
                        autoComplete="tel"
                        keyboardType="phone-pad"
                        accessibilityLabel={t.contact.phoneNumber}
                        placeholder={phoneLocalExample()}
                        placeholderTextColor={theme.color.textFaint}
                        style={[inputStyle, { flex: 1 }]}
                      />
                    </Row>
                    <PillButton
                      label={actionLabel}
                      disabled={actionDisabled}
                      busy={busy}
                      onPress={() => void send()}
                    />
                  </View>
                )}
              </>
            ) : null}

            {done ? (
              <Text variant="caption" tone="positive">
                {changed ? t.family.changed : t.contact.added}
              </Text>
            ) : null}
            {error ? <Callout tone="negative">{error}</Callout> : null}
          </SoftCard>

          {/* Linking a social account, so it can sign this same account in later
            on another phone. Apple is offered on Android too, as the sign-in
            screen does; Apple leads on iOS, per its guidelines. */}
          <SoftCard>
            <Row style={{ gap: 12, alignItems: 'flex-start' }}>
              <Disc icon="link-outline" tint={theme.tint.lilac} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={{
                    fontSize: theme.typography.body.fontSize,
                    fontWeight: '700',
                    color: ink,
                  }}
                >
                  {t.contact.linkedAccounts}
                </Text>
                <Text
                  style={{
                    fontSize: theme.typography.caption.fontSize,
                    lineHeight: 18,
                    color: muted,
                  }}
                >
                  {t.contact.signInMethodsBody}
                </Text>
                <View style={{ marginTop: theme.spacing.xs }}>
                  {(Platform.OS === 'ios' ? PROVIDERS_APPLE_FIRST : PROVIDERS_GOOGLE_FIRST).map(
                    (provider, index) => (
                      <View key={provider.id}>
                        {index > 0 ? <Divider /> : null}
                        <ProviderRow
                          name={provider.name}
                          icon={provider.icon}
                          linked={linkedProviders.has(provider.id)}
                          busy={busy}
                          linkLabel={t.contact.link}
                          linkA11yLabel={t.contact.linkProvider.replace(
                            '{provider}',
                            provider.name,
                          )}
                          linkedLabel={t.contact.linked}
                          onLink={() => void link(provider.id === 'apple' ? withApple : withGoogle)}
                        />
                      </View>
                    ),
                  )}
                </View>
              </View>
            </Row>
          </SoftCard>

          <Row
            style={{
              alignItems: 'center',
              gap: 10,
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderRadius: theme.radius.lg,
              backgroundColor: theme.color.surfaceMuted,
            }}
          >
            <Ionicons name="shield-checkmark-outline" size={20} color={accent} />
            <Text
              style={{
                flex: 1,
                fontSize: theme.typography.micro.fontSize,
                lineHeight: 17,
                color: muted,
              }}
            >
              {t.contact.footnote}
            </Text>
          </Row>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* The editors, over the list. Outside the ScrollView so a sheet is
          anchored to the screen, and the keyboard it raises does not push the
          list it came from. */}
      {pickingCurrency ? (
        <CurrencySheet
          value={currency}
          onPick={(code) => void saveCurrency(code)}
          onClose={() => setPickingCurrency(false)}
        />
      ) : null}
      <EditTextSheet
        visible={editing === 'name'}
        title={t.account.displayName}
        hint={t.account.displayNameHint}
        value={name}
        placeholder={t.common.yourName}
        saving={rowSaving}
        onSave={(next) => void saveName(next)}
        onClose={() => setEditing(null)}
      />
      <EditTextSheet
        visible={editing === 'address'}
        title={t.account.addressTitle}
        hint={t.account.addressHint}
        value={address}
        placeholder={t.account.addressPlaceholder}
        multiline
        autoCapitalize="sentences"
        saving={rowSaving}
        onSave={(next) => void saveAddress(next)}
        onClose={() => setEditing(null)}
      />
    </Screen>
  );
}

type IconName = keyof typeof Ionicons.glyphMap;

/** A white card with the redesign's soft corners and lift. */
function SoftCard({ children, style }: { children: ReactNode; style?: object }) {
  const theme = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: theme.color.surface,
          borderWidth: 1,
          borderColor: theme.color.border,
          borderRadius: theme.radius.lg,
          padding: theme.spacing.md,
          gap: theme.spacing.md,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** A glyph on its own pastel disc. */
function Disc({ icon, tint }: { icon: IconName; tint: { bg: string; ink: string } }) {
  const theme = useTheme();
  return (
    <View
      style={{
        width: 36,
        height: 36,
        borderRadius: theme.radius.pill,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: tint.bg,
      }}
    >
      <Ionicons name={icon} size={17} color={tint.ink} />
    </View>
  );
}

/**
 * A linked email or phone: its glyph, what it is, the address or number, and
 * Unlink — or, when unlinking is not open yet, the line that says why.
 */
function LinkedContactRow({
  icon,
  title,
  value,
  note,
  canUnlink,
  busy,
  label,
  onUnlink,
  change,
}: {
  icon: IconName;
  title: string;
  value: string;
  note: string | null;
  canUnlink: boolean;
  busy: boolean;
  label: string;
  onUnlink: () => void;
  /** The phone row: a Change number button, or the line saying from when. */
  change?: { label: string; onPress: () => void } | { note: string };
}) {
  const theme = useTheme();
  const dark = theme.scheme === 'dark';
  const ink = dark ? theme.color.text : SPEC_INK;
  const muted = dark ? theme.color.textMuted : SPEC_MUTED;
  return (
    <Row style={{ gap: 12, paddingVertical: 4, alignItems: 'center' }}>
      <Disc icon={icon} tint={theme.tint.lilac} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontSize: theme.typography.body.fontSize, fontWeight: '700', color: ink }}>
          {title}
        </Text>
        <Text numberOfLines={1} style={{ fontSize: theme.typography.caption.fontSize, color: ink }}>
          {value}
        </Text>
        {note ? (
          <Text style={{ fontSize: theme.typography.micro.fontSize, color: muted }}>{note}</Text>
        ) : null}
        {change && 'note' in change ? (
          <Text style={{ fontSize: theme.typography.micro.fontSize, color: muted }}>
            {change.note}
          </Text>
        ) : null}
      </View>
      {change && 'onPress' in change ? (
        <Button
          label={change.label}
          accessibilityLabel={`${change.label} ${value}`}
          variant="ghost"
          size="sm"
          disabled={busy}
          hitSlop={8}
          onPress={change.onPress}
        />
      ) : null}
      {canUnlink ? (
        <Button
          label={label}
          accessibilityLabel={`${label} ${value}`}
          variant="ghostDanger"
          size="sm"
          disabled={busy}
          icon={busy ? <ActivityIndicator size="small" color={theme.color.negative} /> : undefined}
          hitSlop={8}
          onPress={onUnlink}
        />
      ) : null}
    </Row>
  );
}

/** A violet pill for the form's one action, with a spinner while it runs. */
function PillButton({
  label,
  disabled,
  busy,
  onPress,
}: {
  label: string;
  disabled: boolean;
  busy: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const accent = theme.scheme === 'dark' ? theme.color.brand : SPEC_ACCENT;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        height: 44,
        paddingHorizontal: theme.spacing.lg,
        borderRadius: theme.radius.lg,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: accent,
        opacity: disabled && !busy ? 0.5 : pressed ? 0.85 : 1,
      })}
    >
      {busy ? (
        <ActivityIndicator size="small" color={theme.color.onBrand} />
      ) : (
        <Text
          style={{
            fontSize: theme.typography.caption.fontSize,
            fontWeight: '700',
            color: theme.color.onBrand,
          }}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

/**
 * One of your details: its glyph on a pastel disc, the label over its value or
 * hint, the value (if short) on the right, and a chevron when it opens an
 * editor. A row with no `onPress` is read-only and draws no chevron.
 */
function DetailRow({
  icon,
  tint,
  label,
  sub,
  value,
  onPress,
}: {
  icon: IconName;
  tint: { bg: string; ink: string };
  label: string;
  sub?: string;
  value?: string;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const dark = theme.scheme === 'dark';
  const ink = dark ? theme.color.text : SPEC_INK;
  const muted = dark ? theme.color.textMuted : SPEC_MUTED;
  const body = (
    <Row style={{ gap: 12, paddingVertical: 8, alignItems: 'center' }}>
      <Disc icon={icon} tint={tint} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          style={{ fontSize: theme.typography.caption.fontSize, fontWeight: '700', color: ink }}
        >
          {label}
        </Text>
        {sub ? (
          <Text
            numberOfLines={1}
            style={{ fontSize: theme.typography.caption.fontSize, color: muted }}
          >
            {sub}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text
          numberOfLines={1}
          style={{ maxWidth: '45%', fontSize: theme.typography.caption.fontSize, color: muted }}
        >
          {value}
        </Text>
      ) : null}
      {onPress ? (
        <Ionicons name={directionalIcon('chevron-forward')} size={16} color={muted} />
      ) : null}
    </Row>
  );
  if (!onPress) return body;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, value ?? sub].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      {body}
    </Pressable>
  );
}

/**
 * The identity providers this screen can attach, as data rather than repeated
 * markup. `id` is the provider string Supabase stores on `user.identities`, so
 * it is what decides whether a row is already linked — it must stay spelled the
 * way the server spells it. Brand names are not translated.
 */
const PROVIDER_GOOGLE = { id: 'google', name: 'Google', icon: 'logo-google' } as const;
const PROVIDER_APPLE = { id: 'apple', name: 'Apple', icon: 'logo-apple' } as const;
const PROVIDERS_APPLE_FIRST = [PROVIDER_APPLE, PROVIDER_GOOGLE];
const PROVIDERS_GOOGLE_FIRST = [PROVIDER_GOOGLE, PROVIDER_APPLE];

/**
 * One provider in the linked-accounts list: its mark, its name, and either a
 * green Linked pill or a small button to link it.
 */
function ProviderRow({
  name,
  icon,
  linked,
  busy,
  linkLabel,
  linkA11yLabel,
  linkedLabel,
  onLink,
}: {
  name: string;
  icon: 'logo-google' | 'logo-apple';
  linked: boolean;
  busy: boolean;
  linkLabel: string;
  /** Names the provider aloud, because the visible pill only says "Link". */
  linkA11yLabel: string;
  linkedLabel: string;
  onLink: () => void;
}) {
  const theme = useTheme();
  const dark = theme.scheme === 'dark';
  // One shape for both states, so Linked and Link are the same size side by side.
  const pill = {
    height: 28,
    minWidth: 64,
    paddingHorizontal: 12,
    borderRadius: theme.radius.lg,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  };
  const pillText = { fontSize: theme.typography.micro.fontSize, fontWeight: '600' as const };
  return (
    <Row style={{ gap: 12, paddingVertical: 10, alignItems: 'center' }}>
      {icon === 'logo-google' ? (
        <GoogleMark size={20} />
      ) : (
        <Ionicons name={icon} size={20} color={theme.color.text} />
      )}
      <Text
        style={{
          flex: 1,
          fontSize: theme.typography.body.fontSize,
          color: dark ? theme.color.text : SPEC_INK,
        }}
      >
        {name}
      </Text>
      {linked ? (
        <View style={[pill, { backgroundColor: theme.color.positiveSoft }]}>
          <Text style={[pillText, { color: theme.color.positive }]}>{linkedLabel}</Text>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={linkA11yLabel}
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          // hitSlop lifts the target over the 44 floor without enlarging the pill.
          hitSlop={8}
          onPress={onLink}
          style={({ pressed }) => [
            pill,
            {
              backgroundColor: theme.color.surfaceMuted,
              opacity: busy ? 0.5 : pressed ? 0.85 : 1,
            },
          ]}
        >
          <Text style={[pillText, { color: dark ? theme.color.text : SPEC_ACCENT }]}>
            {linkLabel}
          </Text>
        </Pressable>
      )}
    </Row>
  );
}
