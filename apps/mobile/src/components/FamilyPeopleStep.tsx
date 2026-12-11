/**
 * The people step of a new Family or Couple group: phone numbers, not names.
 *
 * Family members join with their own Waves account, so everyone sees the same
 * money. So this collects numbers (typed with the country picker, or taken
 * from contacts that have one); once the group is made, each number gets an
 * invite. Nobody is added by name alone, and the server refuses a placeholder
 * in these groups anyway (20270408090000_family_verified_members).
 *
 * The person making the group needs a verified number too; without one this
 * says why and offers the account screen, where it is added with a code.
 */

import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { dialingCodeForCountry } from '@waves/core';
import { Button, Callout, Row, Text, useTheme } from '@waves/ui';

import { CountryCodePicker } from '@/components/CountryCodePicker';
import { type PickedContact } from '@/components/ContactPicker';
import { deviceCountry, fill, phoneLocalExample, useStrings, withDialCode } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { requestContacts } from '@/lib/contactPickerBridge';
import { FamilyPhoneProblem, hasVerifiedPhone, normaliseFamilyPhone } from '@/lib/familyMembers';
import { router } from '@/lib/navigation';
import { displayPhone, toE164 } from '@/lib/phone';

export function FamilyPeopleStep({
  phones,
  onChange,
  couple,
}: {
  /** E.164 numbers to invite once the group is made. */
  phones: readonly string[];
  onChange: (next: readonly string[]) => void;
  /** A couple is the creator and one other person. */
  couple: boolean;
}): React.JSX.Element {
  const theme = useTheme();
  const { t } = useStrings();
  const f = t.family;
  const { session, profile } = useAuth();
  const [country, setCountry] = useState<string>(profile?.country_code ?? deviceCountry() ?? 'US');
  const [local, setLocal] = useState('');
  const [note, setNote] = useState<string | null>(null);

  const verified = hasVerifiedPhone(session?.user);
  const own = (session?.user.phone ?? '').replace(/\D/g, '');
  const full = couple && phones.length >= 1;

  /** Adds numbers, skipping your own and repeats; a couple keeps one. */
  const addNumbers = (next: readonly string[]): void => {
    let list = [...phones];
    for (const phone of next) {
      if (own && phone.replace(/\D/g, '') === own) {
        setNote(f.self);
        continue;
      }
      if (list.includes(phone)) continue;
      if (couple && list.length >= 1) {
        setNote(f.coupleOneOnly);
        break;
      }
      list = [...list, phone];
    }
    onChange(list);
  };

  const addTyped = (): void => {
    setNote(null);
    const typed = local.trim();
    if (!typed) return;
    const read = normaliseFamilyPhone(toE164(dialingCodeForCountry(country) ?? '', typed), country);
    if (!read.ok) {
      if (read.problem === FamilyPhoneProblem.NeedsCountryCode) {
        setNote(withDialCode(t.people.phoneNeedsCountryCode));
      }
      return;
    }
    addNumbers([read.phone]);
    setLocal('');
  };

  const addPicked = (people: readonly PickedContact[]): void => {
    setNote(null);
    const read: string[] = [];
    for (const person of people) {
      const one = normaliseFamilyPhone(person.phone, profile?.country_code);
      if (one.ok) read.push(one.phone);
      else setNote(fill(f.contactNoNumber, { name: person.name }));
    }
    addNumbers(read);
  };

  const openContacts = (): void => {
    requestContacts({ initial: [], onPicked: addPicked });
    router.push('/contact-picker');
  };

  return (
    <View style={{ gap: theme.spacing.sm }}>
      <View style={{ gap: 2 }}>
        <Text variant="subheading" accessibilityRole="header">
          {couple ? f.peopleCoupleTitle : f.peopleTitle}
        </Text>
        <Text variant="caption" tone="muted">
          {f.whyNumber}
        </Text>
      </View>

      {!verified ? (
        <Callout tone="info" title={f.creatorNeedsPhoneTitle}>
          {f.creatorNeedsPhoneBody}
        </Callout>
      ) : null}
      {!verified ? (
        <Button
          label={f.addMyNumber}
          variant="secondary"
          onPress={() => router.push('/settings/account?reason=family')}
        />
      ) : null}

      {!full ? (
        <>
          <Text variant="caption" tone="muted">
            {couple ? f.coupleOneOnly : f.peopleHint}
          </Text>
          <Row style={{ gap: theme.spacing.sm, alignItems: 'stretch' }}>
            <CountryCodePicker code={country} onChange={setCountry} />
            <TextInput
              value={local}
              onChangeText={setLocal}
              autoComplete="tel"
              keyboardType="phone-pad"
              accessibilityLabel={f.phoneLabel}
              placeholder={phoneLocalExample() || f.phonePlaceholder}
              placeholderTextColor={theme.color.textFaint}
              returnKeyType="done"
              onSubmitEditing={addTyped}
              style={{
                flex: 1,
                fontSize: theme.typography.body.fontSize,
                color: theme.color.text,
                minHeight: 44,
                borderBottomWidth: 1,
                borderBottomColor: theme.color.border,
              }}
            />
            <Button
              label={f.addNumber}
              size="sm"
              variant="secondary"
              disabled={!local.trim()}
              onPress={addTyped}
            />
          </Row>
          <Button label={f.fromContacts} variant="ghost" size="sm" onPress={openContacts} />
        </>
      ) : null}

      {phones.map((phone) => (
        <Row key={phone} style={{ alignItems: 'center', gap: theme.spacing.sm }}>
          <Text variant="body" style={{ flex: 1 }} numberOfLines={1}>
            {displayPhone(phone)}
          </Text>
          <Button
            label={t.common.remove}
            accessibilityLabel={fill(f.removeNumber, { phone: displayPhone(phone) })}
            variant="ghost"
            size="sm"
            onPress={() => onChange(phones.filter((it) => it !== phone))}
          />
        </Row>
      ))}

      {note ? (
        <Text variant="caption" tone="negative">
          {note}
        </Text>
      ) : null}
    </View>
  );
}
