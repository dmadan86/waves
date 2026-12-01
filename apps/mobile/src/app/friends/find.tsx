/**
 * Finding one person by something you already know about them.
 *
 * Deliberately the narrowest search in the app. There is no name search, no
 * prefix, no browse — one exact email address or one exact phone number, and
 * a result only if that person has left the matching channel discoverable
 * (Settings → Privacy → How people find you). Anything looser turns the whole
 * user table into something a stranger can walk.
 *
 * The screen never distinguishes "nobody uses that" from "they have turned this
 * off", because the server refuses to: if the two answers looked different, the
 * setting would itself become the oracle it exists to close. One sentence
 * covers both, and says so plainly rather than implying the account exists.
 *
 * What the result *does* show back is whatever you typed. That is not a leak —
 * you had it a moment ago — and showing it is how somebody checks they have
 * found the right Priya before adding her to a trip.
 */

import { useEffect, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  Platform,
  ScrollView,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import {
  Badge,
  Button,
  Card,
  directionalIcon,
  IconButton,
  iconSize,
  Row,
  Screen,
  Text,
  useTabBarClearance,
  useTheme,
} from '@waves/ui';

import { findPerson, type FoundPerson } from '@/data/api';
import { FindSomeoneFooter } from '@/components/FindSomeoneFooter';
import { ProfileAvatar } from '@/components/ProfileAvatar';
import { LIST_TILE, ListCard, ListItem } from '@/components/standard';
import { useStrings, withDialCode } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { channelFor } from '@/lib/linkMember';
import { router } from '@/lib/navigation';

const ART = require('../../../assets/images/find-someone-art.webp') as number;
/** The art's width over its height (849 × 392). */
const ART_RATIO = 849 / 392;

/** True while the on-screen keyboard is up (the scenic footer steps aside). */
function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => setOpen(true),
    );
    const hide = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setOpen(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}

type Outcome =
  | { state: 'idle' }
  | { state: 'searching' }
  | { state: 'found'; person: FoundPerson; typed: string }
  | { state: 'none' }
  | { state: 'error'; message: string };

export default function FindPersonScreen() {
  const theme = useTheme();
  const clearance = useTabBarClearance();
  const { t } = useStrings();
  const { width } = useWindowDimensions();
  const keyboardOpen = useKeyboardOpen();
  const dark = theme.scheme === 'dark';
  // Compact: the art never grows past 190 dp, however wide the screen.
  const artHeight = Math.min(width / ART_RATIO, 190);

  const [query, setQuery] = useState('');
  const [outcome, setOutcome] = useState<Outcome>({ state: 'idle' });

  const channel = channelFor(query);

  const search = (): void => {
    if (!channel) return;
    const typed = query.trim();
    setOutcome({ state: 'searching' });
    void findPerson(channel, typed)
      .then((person) => {
        setOutcome(person ? { state: 'found', person, typed } : { state: 'none' });
      })
      .catch((caught: unknown) => {
        // The one server error worth its own words: the daily ceiling. Anything
        // else goes through the shared mapper, which never shows a raw message.
        const raw = caught instanceof Error ? caught.message : '';
        setOutcome({
          state: 'error',
          message: raw.includes('LOOKUP_RATE_LIMIT')
            ? t.person.findRateLimited
            : friendlyError(caught, t.loadError, 'person.find'),
        });
      });
  };

  return (
    <Screen>
      <Row style={{ paddingHorizontal: theme.spacing.xl, paddingTop: theme.spacing.md }}>
        <IconButton label={t.common.back} onPress={() => router.back()}>
          <Ionicons
            name={directionalIcon('chevron-back')}
            size={iconSize.lg}
            color={theme.color.text}
          />
        </IconButton>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text variant="heading" numberOfLines={1}>
            {t.person.findTitle}
          </Text>
        </View>
        <View style={{ width: 44 }} />
      </Row>

      {keyboardOpen ? null : <FindSomeoneFooter />}

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingTop: theme.spacing.sm,
          paddingBottom: clearance,
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text tone="muted" style={{ paddingHorizontal: theme.spacing.xl }}>
          {t.person.findHint}
        </Text>

        {/* Decorative: the two friends. The search card overlaps its foot. */}
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ height: artHeight, marginTop: theme.spacing.xs, alignItems: 'center' }}
        >
          <Image
            source={ART}
            resizeMode="cover"
            style={{ width: artHeight * ART_RATIO, height: artHeight, opacity: dark ? 0.55 : 1 }}
          />
        </View>

        <View
          style={{
            paddingHorizontal: theme.spacing.xl,
            marginTop: -theme.spacing.sm,
            gap: theme.spacing.lg,
          }}
        >
          <Card style={{ paddingVertical: theme.spacing.md, borderRadius: theme.radius.lg }}>
            <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: theme.radius.pill,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: theme.color.brandSoft,
                }}
              >
                <Ionicons name="search" size={iconSize.md} color={theme.color.textMuted} />
              </View>
              <TextInput
                value={query}
                onChangeText={(next) => {
                  setQuery(next);
                  // A stale result under a changed box reads as the answer to the
                  // new query. Clear it the moment the question changes.
                  if (outcome.state !== 'idle') setOutcome({ state: 'idle' });
                }}
                accessibilityLabel={t.person.findPlaceholder}
                placeholder={t.person.findPlaceholder}
                placeholderTextColor={theme.color.textFaint}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                inputMode="email"
                returnKeyType="search"
                onSubmitEditing={search}
                autoFocus
                // An address or a number is Latin text whatever the interface
                // language is, so the box stays left-to-right even in Arabic.
                style={{
                  flex: 1,
                  fontSize: 18,
                  color: theme.color.text,
                  paddingVertical: theme.spacing.xs,
                  writingDirection: 'ltr',
                  textAlign: 'left',
                }}
              />
            </Row>
          </Card>

          {/* Display-only: a tap must never put a made-up address in the box,
              where one press of Search would spend a lookup on it. */}
          <View style={{ gap: theme.spacing.xs }}>
            <Text variant="caption" tone="muted">
              {t.person.findExamples}
            </Text>
            <Row style={{ gap: theme.spacing.sm, flexWrap: 'wrap' }}>
              {(
                [
                  ['mail', 'name@example.com'],
                  ['call', withDialCode('{code} {local}')],
                ] as const
              ).map(([icon, example]) => (
                <Row
                  key={icon}
                  accessible
                  accessibilityLabel={example}
                  style={{
                    alignItems: 'center',
                    gap: theme.spacing.sm,
                    paddingVertical: theme.spacing.xs,
                    paddingHorizontal: theme.spacing.md,
                    borderRadius: theme.radius.pill,
                    backgroundColor: theme.color.brandSoft,
                  }}
                >
                  <Ionicons name={icon} size={iconSize.sm} color={theme.color.brand} />
                  <Text variant="caption" tone="muted" style={{ writingDirection: 'ltr' }}>
                    {example}
                  </Text>
                </Row>
              ))}
            </Row>
          </View>

          <Button
            label={t.person.findAction}
            onPress={search}
            disabled={!channel || outcome.state === 'searching'}
            fullWidth
          />

          {outcome.state === 'searching' ? <ActivityIndicator color={theme.color.brand} /> : null}

          {outcome.state === 'none' ? (
            <Card style={{ gap: theme.spacing.xs }}>
              <Text variant="subheading">{t.person.findNoMatch}</Text>
              <Text tone="muted">{t.person.findNoMatchBody}</Text>
            </Card>
          ) : null}

          {outcome.state === 'error' ? (
            <Card>
              <Text tone="muted">{outcome.message}</Text>
            </Card>
          ) : null}

          {outcome.state === 'found' ? (
            <ListCard>
              <ListItem
                title={outcome.person.display_name}
                leading={
                  <ProfileAvatar
                    name={outcome.person.display_name}
                    avatarUrl={outcome.person.avatar_url}
                    size={LIST_TILE}
                  />
                }
                // What you typed, given back. It reveals nothing and it is
                // the only way to be sure this is the right person.
                subtitle={
                  <>
                    <Text
                      variant="caption"
                      tone="muted"
                      numberOfLines={1}
                      style={{ writingDirection: 'ltr' }}
                    >
                      {outcome.typed}
                    </Text>
                    {outcome.person.already_shared ? (
                      <Row>
                        <Badge label={t.person.alreadyShared} tone="brand" />
                      </Row>
                    ) : null}
                  </>
                }
                chevron
                onPress={() => {
                  if (outcome.person.already_shared) {
                    router.push({
                      pathname: '/friends/person/[key]',
                      params: { key: outcome.person.profile_id, name: outcome.person.display_name },
                    });
                    return;
                  }
                  // The person page shows nothing for somebody you share no
                  // group with, so a new find goes on to adding them, with the
                  // name and what was typed already filled in.
                  router.push({
                    pathname: '/friends/add-person',
                    params: {
                      name: outcome.person.display_name,
                      // A phone match is on the whole international number, so
                      // it travels with its "+", never read as a local number.
                      ...(channelFor(outcome.typed) === 'phone'
                        ? { phone: `+${outcome.typed.replace(/[^0-9]/g, '')}` }
                        : { email: outcome.typed }),
                    },
                  });
                }}
              />
            </ListCard>
          ) : null}
        </View>
      </ScrollView>
    </Screen>
  );
}
