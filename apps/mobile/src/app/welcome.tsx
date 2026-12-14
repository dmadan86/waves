/**
 * The door — the first screen after the splash for a signed-out person.
 *
 * It used to be a gateway: a wordmark on the green, and two buttons that only
 * asked which errand you were on ("Create account" / "Sign in"), both of which
 * landed you on a form. That is one screen of nothing before anything can
 * happen. This is the Headway shape instead — a headline saying what the app
 * is, then the ways in themselves, right here: one primary provider button
 * (Apple on iOS, Google elsewhere), the rest as a row of tiles beneath it, and
 * a Skip pill in the header for the guest way in (ADR-006 — nobody registers
 * before they can split a bill; Skip is now where that lives).
 *
 * Tapping Google or Apple signs in from this screen. The sign-up form is not
 * gone, it has simply moved behind the email tile, which is where a form
 * belongs: one of several ways in, not the toll gate in front of all of them.
 *
 * The language globe still sits in the header whenever there is no back
 * chevron, so somebody who opened the app in a script they cannot read can
 * change it from the first frame.
 */

import { useEffect, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from 'expo-router';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { Callout, directionalIcon, iconSize, Row, Text, useTheme } from '@waves/ui';

import { LegalLine } from '@/components/LegalLine';
import { AppleMark, GoogleMark } from '@/components/SocialTile';
import { deviceDefaultCurrency, Language, LANGUAGE_NAMES, useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/errors';
import { router } from '@/lib/navigation';
import { useClearAuthErrorOnForeground } from '@/lib/authErrorReset';
import { useSessionLost } from '@/lib/sessionLost';
import { COMPACT_TYPE_CAP } from '@/lib/typeCap';
import { welcomeFit } from '@/lib/welcomeFitPure';
import { useReducedMotion } from '@/lib/reducedMotion';
import { phoneSignInAvailable } from '@/lib/phoneAuth';
import { useGuestSigninAllowed } from '@/lib/flags';

/** How long after mount the words start arriving. The scatter is already
    landing by then, so the two overlap rather than queue. */
const START_MS = 140;

/** How far the headline and the ways in travel as they arrive. Enough to read
    as a rise, small enough that nothing is ever far from where it lands. */
const RISE = 14;

/** The Skip pill's face on the light field: the brand at its softest, which
    reads as a control without becoming a second button competing with the
    provider below. */
/** The door's own light palette: a front-of-house screen, the same in every
    theme, drawn to sit on the picture. */

/** The door's typeface, embedded (assets/fonts, OFL): the headline in its
    ExtraBold, the lines under it in Medium. */
const DISPLAY = 'PlusJakartaSans-ExtraBold';
const BODY = 'PlusJakartaSans-Medium';

const SCENE = require('../../assets/images/welcome-scene.webp') as number;
const FRIENDS = require('../../assets/images/welcome-friends.webp') as number;
const HEADLINE = require('../../assets/images/welcome-headline.webp') as number;
/** The four friends' own faces, cut from their picture, for the cards. */
const FACES: readonly number[] = [
  require('../../assets/images/face-1.webp') as number,
  require('../../assets/images/face-2.webp') as number,
  require('../../assets/images/face-3.webp') as number,
  require('../../assets/images/face-4.webp') as number,
];
const WORDMARK = require('../../assets/images/wordmark-script.webp') as number;

export default function WelcomeScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { t, language, locale } = useStrings();
  const { withGoogle, withApple, continueAsGuest } = useAuth();
  const guestAllowed = useGuestSigninAllowed();
  const { height: screenHeight, width: windowWidth } = useWindowDimensions();
  // The chips' amounts in the phone's own currency, whole units.
  const chipAmount = (value: number): string => {
    try {
      return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: deviceDefaultCurrency(),
        maximumFractionDigits: 0,
      }).format(value);
    } catch {
      return String(value);
    }
  };
  // The room between the tagline and the sheet, measured: the friends and the
  // cards over them are sized to it, so on a short phone they shrink rather
  // than climb over the words.
  const [stage, setStage] = useState(0);
  // Short phones shrink the picture, then drop it; the sheet never moves.
  const { friendsH, headlineW, showFriends, needsScroll } = welcomeFit({
    stage,
    windowWidth,
    windowHeight: screenHeight,
  });
  // Where each card floats, as the mockup has it: its top a share of the
  // screen's height above the sheet's edge (the stage's foot). Held inside the
  // stage, so a short phone never pushes one up over the words.
  const chipAt = (aboveSheet: number): number =>
    // 12pt of air under the tagline, so a short phone never lets a card touch it.
    Math.max(0, Math.min(screenHeight * aboveSheet, stage - 12) - 46);
  // Three chips need ~430pt of width; narrower phones get two, apart, at the edges.
  const narrow = windowWidth < 428;
  // The navigation of this screen, not the imperative router: expo-router 58
  // throws if the router is asked anything before the first render finishes.
  const navigation = useNavigation();
  const canGoBack = navigation.canGoBack();

  // The same busy/error pair the auth sheet keeps: one provider round-trip at a
  // time, and whatever comes back said in words rather than in the SDK's.
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionLost = useSessionLost();
  const [guestBusy, setGuestBusy] = useState(false);
  useClearAuthErrorOnForeground(() => setError(null), busy);

  const reduceMotion = useReducedMotion();

  // The door composes itself: the headline rises over the picture, then the
  // ways in. The order is the reading order, a third of a second apart, so the
  // screen arrives the way somebody reads it rather than all at once. The
  // splash's own field lifts just before this, so the two read as one move.
  const heroIn = useSharedValue(reduceMotion ? 1 : 0);
  const waysIn = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) return;
    const rise = (delay: number) =>
      withDelay(delay, withTiming(1, { duration: 380, easing: Easing.out(Easing.cubic) }));
    heroIn.value = rise(START_MS);
    waysIn.value = rise(START_MS + 120);
  }, [heroIn, reduceMotion, waysIn]);

  const heroStyle = useAnimatedStyle(() => ({
    opacity: heroIn.value,
    transform: [{ translateY: (1 - heroIn.value) * RISE }],
  }));
  const waysStyle = useAnimatedStyle(() => ({
    opacity: waysIn.value,
    transform: [{ translateY: (1 - waysIn.value) * RISE }],
  }));

  const run = (action: () => Promise<unknown>): void => {
    void (async () => {
      setBusy(true);
      setError(null);
      try {
        await action();
      } catch (caught) {
        setError(
          friendlyError(
            caught,
            t.signIn.couldNotSignIn,
            'auth.signIn',
            t.misc.connectionProblem,
            t.misc.tooManyTries,
            t.misc.tooManyTriesWait,
          ),
        );
      } finally {
        setBusy(false);
      }
    })();
  };

  // Apple leads on iOS — its guidelines want it at least as prominent as the
  // alternatives, and App Store guideline 4.8 requires it beside Google there.
  // Google leads everywhere else, where Apple is only a browser fallback.
  const appleFirst = Platform.OS === 'ios';

  const signInWith = (provider: 'google' | 'apple') =>
    run(provider === 'apple' ? withApple : withGoogle);
  const first: 'google' | 'apple' = appleFirst ? 'apple' : 'google';
  const second: 'google' | 'apple' = appleFirst ? 'google' : 'apple';
  const labelFor = (provider: 'google' | 'apple') =>
    provider === 'apple' ? t.signIn.continueApple : t.signIn.continueGoogle;

  return (
    <View style={{ flex: 1, backgroundColor: theme.color.bg }}>
      {/* The picture: a terrace at sunset across the top of the screen, down
          past where the sheet begins so its rounded corners sit on it. */}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: screenHeight }}>
        {/* Held to its right edge, where the vines, the lamp and the pergola
            are, and lifted a little so the hills and the bay sit behind the
            friends — the frame the mockup shows. */}
        <Image
          source={SCENE}
          resizeMode="cover"
          style={{
            position: 'absolute',
            top: -screenHeight * 0.08,
            right: 0,
            height: screenHeight * 1.08,
            width: Math.max(windowWidth, screenHeight * 1.08 * (849 / 1852)),
          }}
        />
        {/* The whole scene a shade paler, the evening light rather than its
            glare, as the mockup has it. */}
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(255,255,255,0.45)',
          }}
        />
      </View>

      {/* Top only: the white sheet runs to the screen's bottom edge, under the
          home indicator, and pads itself clear of it (no strip of photo below). */}
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Last resort for tiny screens or huge text: scroll rather than clip. */}
        <ScrollView
          bounces={false}
          scrollEnabled={needsScroll}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ flexGrow: 1 }}
        >
          {/* The header: back when there is somewhere to go back to, otherwise
            the language; and Skip, which is the guest way in. */}
          <Row
            style={{
              minHeight: 48,
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: theme.spacing.lg,
            }}
          >
            {canGoBack ? (
              <HeaderGlyph
                label={t.common.back}
                icon={directionalIcon('chevron-back')}
                onPress={() => router.back()}
              />
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.language}
                onPress={() => router.push('/language')}
                hitSlop={8}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  height: 48,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Ionicons name="globe-outline" size={20} color={theme.color.text} />
                <Text
                  maxFontSizeMultiplier={COMPACT_TYPE_CAP}
                  style={{ fontSize: 15, fontWeight: '600', color: theme.color.text }}
                >
                  {LANGUAGE_NAMES[language].own}
                </Text>
                <Ionicons name="chevron-down" size={16} color={theme.color.text} />
              </Pressable>
            )}
            {guestAllowed ? (
              <Pressable
                testID="welcome-skip"
                accessibilityRole="button"
                accessibilityLabel={t.signIn.continueGuest}
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={() =>
                  run(async () => {
                    setGuestBusy(true);
                    try {
                      await continueAsGuest();
                    } finally {
                      setGuestBusy(false);
                    }
                  })
                }
                hitSlop={8}
                style={({ pressed }) => ({
                  height: 48,
                  paddingHorizontal: 16,
                  borderRadius: 12,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  backgroundColor: 'rgba(255,255,255,0.8)',
                  opacity: busy && !guestBusy ? 0.45 : pressed ? 0.7 : 1,
                })}
              >
                {guestBusy ? <ActivityIndicator size="small" color={theme.color.text} /> : null}
                <Text
                  maxFontSizeMultiplier={COMPACT_TYPE_CAP}
                  numberOfLines={1}
                  style={{
                    fontSize: 14,
                    fontWeight: '700',
                    color: theme.color.text,
                    flexShrink: 1,
                  }}
                >
                  {t.signIn.continueGuest}
                </Text>
              </Pressable>
            ) : null}
          </Row>

          {/* The words, over the top of the picture, rising into place. */}
          <Animated.View
            style={[{ paddingHorizontal: theme.spacing.xl, paddingTop: 12, gap: 8 }, heroStyle]}
          >
            {language === Language.En ? (
              // English: the designed lockup — wordmark, headline and line — as
              // drawn. Read out as the words it shows.
              <Image
                source={HEADLINE}
                accessible
                accessibilityRole="header"
                accessibilityLabel={`${t.common.appName}. ${t.signIn.splitAnything.replace(/\n/g, ' ')}. ${t.signIn.heroTagline}`}
                resizeMode="contain"
                style={{ width: headlineW, height: headlineW * (693 / 1000), marginTop: 4 }}
              />
            ) : (
              // Every other language sets the same three lines in type, since
              // the drawing only speaks English.
              <>
                <Image
                  source={WORDMARK}
                  accessibilityRole="header"
                  accessibilityLabel={t.common.appName}
                  resizeMode="contain"
                  style={{
                    width: 140,
                    height: 140 * (256 / 720),
                    marginBottom: 2,
                    tintColor: theme.color.brand,
                  }}
                />
                <Text
                  maxFontSizeMultiplier={COMPACT_TYPE_CAP}
                  style={{
                    fontFamily: DISPLAY,
                    fontSize: 38,
                    lineHeight: 44,
                    color: theme.color.text,
                    letterSpacing: -1,
                  }}
                >
                  {t.signIn.splitAnything}
                </Text>
                <Text
                  maxFontSizeMultiplier={COMPACT_TYPE_CAP}
                  // Narrow enough to break after "bills", where the mockup breaks it.
                  style={{
                    fontFamily: BODY,
                    fontSize: 16,
                    lineHeight: 23,
                    color: '#4A4E68',
                    maxWidth: 226,
                  }}
                >
                  {t.signIn.heroTagline}
                </Text>
              </>
            )}
          </Animated.View>

          {/* The friends at their table, standing on the sheet's edge, with a few
            of the things they split floating over them. Decorative. */}
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            onLayout={(event) => setStage(event.nativeEvent.layout.height)}
            style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center' }}
          >
            {showFriends ? (
              <>
                {/* Always the full width: a shrunk picture showed hard straight edges on
                    small phones. It is trimmed to the fitted height instead. */}
                <Image
                  source={FRIENDS}
                  resizeMode="cover"
                  style={{ width: windowWidth, height: friendsH, marginBottom: -22 }}
                />
                <SplitChip
                  icon="home-outline"
                  label={t.signIn.chipRent}
                  amount={chipAmount(320)}
                  faces={[0, 1]}
                  style={{ position: 'absolute', left: windowWidth * 0.077, bottom: chipAt(0.267) }}
                />
                {narrow ? null : (
                  <SplitChip
                    icon="airplane-outline"
                    label={t.signIn.chipTrip}
                    amount={chipAmount(620)}
                    faces={[2, 1, 0]}
                    style={{
                      position: 'absolute',
                      left: windowWidth * 0.473,
                      bottom: chipAt(0.31),
                    }}
                  />
                )}
                <SplitChip
                  icon="restaurant-outline"
                  label={t.signIn.chipDinner}
                  amount={chipAmount(48)}
                  faces={[3, 1, 2]}
                  style={{
                    position: 'absolute',
                    // Held to the right edge on every width: a share of the width ran
                    // the card off the screen on the largest phones.
                    end: 12,
                    bottom: chipAt(0.254),
                    transform: [{ rotate: '4deg' }],
                  }}
                />
              </>
            ) : null}
          </View>

          {/* The ways in, on a white sheet that rises over the picture's foot. */}
          <Animated.View
            style={[
              {
                backgroundColor: theme.color.bg,
                borderTopLeftRadius: 32,
                borderTopRightRadius: 32,
                paddingHorizontal: theme.spacing.xl,
                paddingTop: 16,
                paddingBottom: theme.spacing.sm + insets.bottom,
                gap: 9,
              },
              waysStyle,
            ]}
          >
            {error ? <Callout tone="negative">{error}</Callout> : null}
            {sessionLost && !error ? (
              <Callout tone="negative">{t.signOutSheet.sessionLost}</Callout>
            ) : null}

            <Pressable
              testID="welcome-provider"
              accessibilityRole="button"
              accessibilityLabel={labelFor(first)}
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={() => signInWith(first)}
              style={({ pressed }) => ({ opacity: busy ? 0.5 : pressed ? 0.9 : 1 })}
            >
              <View style={[{ backgroundColor: theme.color.buttonPrimary }, providerRow]}>
                <View style={markDisc}>
                  {first === 'apple' ? (
                    <AppleMark size={20} color="#000000" />
                  ) : (
                    <GoogleMark size={20} />
                  )}
                </View>
                <Text
                  maxFontSizeMultiplier={COMPACT_TYPE_CAP}
                  style={{
                    flex: 1,
                    textAlign: 'center',
                    fontSize: 15,
                    fontWeight: '700',
                    color: theme.color.onButtonPrimary,
                  }}
                >
                  {labelFor(first)}
                </Text>
                <Ionicons
                  name={directionalIcon('chevron-forward')}
                  size={20}
                  color={theme.color.onButtonPrimary}
                />
              </View>
            </Pressable>

            <Pressable
              testID={`auth-${second}`}
              accessibilityRole="button"
              accessibilityLabel={labelFor(second)}
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={() => signInWith(second)}
              style={({ pressed }) => [
                providerRow,
                {
                  backgroundColor: '#FFFFFF',
                  borderWidth: 1,
                  borderColor: theme.color.border,
                  opacity: busy ? 0.5 : pressed ? 0.9 : 1,
                },
              ]}
            >
              <View style={[markDisc, { backgroundColor: 'transparent' }]}>
                {second === 'apple' ? (
                  <AppleMark size={24} color="#000000" />
                ) : (
                  <GoogleMark size={20} />
                )}
              </View>
              <Text
                maxFontSizeMultiplier={COMPACT_TYPE_CAP}
                style={{
                  flex: 1,
                  textAlign: 'center',
                  fontSize: 15,
                  fontWeight: '700',
                  color: theme.color.text,
                }}
              >
                {labelFor(second)}
              </Text>
              <Ionicons
                name={directionalIcon('chevron-forward')}
                size={20}
                color={theme.color.text}
              />
            </Pressable>

            <Row style={{ alignItems: 'center', gap: 12, marginVertical: 2 }}>
              <View style={{ flex: 1, height: 1, backgroundColor: theme.color.border }} />
              <Text
                maxFontSizeMultiplier={COMPACT_TYPE_CAP}
                style={{ fontSize: 14, color: theme.color.textMuted }}
              >
                {t.signIn.orContinueWithCap}
              </Text>
              <View style={{ flex: 1, height: 1, backgroundColor: theme.color.border }} />
            </Row>

            <Row style={{ gap: 12 }}>
              {/* Only where the build can actually do it: Firebase sends the code,
                and a binary made before it existed would draw a dead door. */}
              {phoneSignInAvailable() ? (
                <WayTile
                  testID="auth-phone"
                  icon="call-outline"
                  label={t.signIn.providerPhone}
                  accessibilityLabel={t.signIn.continuePhone}
                  disabled={busy}
                  onPress={() => router.push('/phone')}
                />
              ) : null}
              <WayTile
                testID="auth-email"
                icon="mail-outline"
                label={t.signIn.providerEmail}
                accessibilityLabel={t.signIn.continueEmail}
                disabled={busy}
                onPress={() => router.push('/sign-up')}
              />
            </Row>

            <LegalLine
              textStyle={{
                color: theme.color.textMuted,
                fontSize: 13,
                lineHeight: 18,
                marginTop: 2,
              }}
            />

            <View
              style={{
                height: 1,
                backgroundColor: theme.color.border,
                marginHorizontal: 40,
                marginTop: 4,
              }}
            />

            <Row style={{ justifyContent: 'center', alignItems: 'center', gap: 8 }}>
              <Text
                maxFontSizeMultiplier={COMPACT_TYPE_CAP}
                style={{ fontSize: 16, color: theme.color.textMuted }}
              >
                {t.signIn.haveAccountPrompt}
              </Text>
              <Pressable
                testID="welcome-sign-in"
                accessibilityRole="button"
                accessibilityLabel={t.signIn.signInAction}
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={() => router.push('/sign-in')}
                hitSlop={8}
                style={({ pressed }) => ({
                  minHeight: 48,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Text
                  maxFontSizeMultiplier={COMPACT_TYPE_CAP}
                  style={{ fontSize: 17, fontWeight: '800', color: theme.color.brand }}
                >
                  {t.signIn.signInAction}
                </Text>
                <Ionicons
                  name={directionalIcon('arrow-forward')}
                  size={18}
                  color={theme.color.brand}
                />
              </Pressable>
            </Row>
          </Animated.View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

/** One of the floating cards over the friends: what was split, how much, and
 *  the little row of faces it was split between. */
function SplitChip({
  icon,
  label,
  amount,
  faces,
  style,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  amount: string;
  /** Which of the four friends it was split between, by their faces. */
  faces: readonly number[];
  style: object;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingVertical: 6,
          paddingStart: 6,
          paddingEnd: 10,
          borderRadius: 12,
          backgroundColor: 'rgba(255,255,255,0.92)',
        },
        style,
      ]}
    >
      <View
        style={{
          width: 30,
          height: 30,
          borderRadius: 15,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.brandSoft,
        }}
      >
        <Ionicons name={icon} size={18} color={theme.color.brand} />
      </View>
      <View>
        <Text
          maxFontSizeMultiplier={COMPACT_TYPE_CAP}
          style={{ fontSize: 11, color: theme.color.text }}
        >
          {label}
        </Text>
        <Text
          maxFontSizeMultiplier={COMPACT_TYPE_CAP}
          style={{ fontSize: 13, fontWeight: '700', color: theme.color.text }}
        >
          {amount}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', marginStart: 4 }}>
        {faces.map((face, index) => (
          <Image
            key={face}
            source={FACES[face]!}
            style={{
              width: 24,
              height: 24,
              borderRadius: 12,
              marginStart: index === 0 ? 0 : -8,
              borderWidth: 1.5,
              borderColor: '#FFFFFF',
            }}
          />
        ))}
      </View>
    </View>
  );
}

/** Phone or Email: a white tile with its glyph and one word. */
function WayTile({
  testID,
  icon,
  label,
  accessibilityLabel,
  disabled,
  onPress,
}: {
  testID: string;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  accessibilityLabel: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        height: 48,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: theme.color.border,
        backgroundColor: '#FFFFFF',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
      })}
    >
      <Ionicons name={icon} size={20} color={theme.color.brand} />
      <Text
        maxFontSizeMultiplier={COMPACT_TYPE_CAP}
        style={{ fontSize: 15, fontWeight: '700', color: theme.color.text }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** Both provider pills share their shape: 56 tall, the mark on a disc at the
 *  leading edge, the label centred, a chevron trailing. */
const providerRow = {
  height: 48,
  borderRadius: 12,
  flexDirection: 'row' as const,
  alignItems: 'center' as const,
  paddingStart: 6,
  paddingEnd: 20,
  gap: 8,
};
const markDisc = {
  width: 36,
  height: 36,
  borderRadius: 18,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  backgroundColor: '#FFFFFF',
};

/** A 44pt header glyph on the brand field — back, or the language globe. */
function HeaderGlyph({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={12}
      style={({ pressed }) => ({
        width: 48,
        height: 48,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Ionicons name={icon} size={iconSize.lg} color={theme.color.text} />
    </Pressable>
  );
}
