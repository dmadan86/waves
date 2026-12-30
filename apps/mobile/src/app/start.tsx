/**
 * First run, for a brand-new account, swapped in place on one screen: confirm the name,
 * one question ("What brings you to Waves?"), the story pages that answer tailors, say
 * an expense, then Home. "Skip" and "Try a demo group" on the question go straight Home
 * (every new account already has the demo group).
 *
 * Nothing here saves an expense: the mic step only shows what was heard, so the
 * first thing a new person sees the app do is understand them. The mic step is the
 * night photograph with a glass card; the wash and glass tints are the same
 * fixed overlays the Home hero uses over its photographs. The other steps are the calm system.
 */

import { useRef, useState, type ComponentType } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { format, togglePurpose, type Purpose } from '@waves/core';
import { Avatar, Button, directionalIcon, iconSize, Text, useTheme } from '@waves/ui';

import { HOME_HERO_PHOTOS } from '@/components/home/HomeHeroBackground';
import { IntentStep } from '@/components/onboarding/IntentStep';
import { StoryPages } from '@/components/onboarding/StoryPages';
import { avatarPhotoUrl } from '@/data/api';
import { fill, useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useAvatarEditor } from '@/lib/avatarEditor';
import { track } from '@/lib/events';
import {
  firstRunSeenAfter,
  heardMoney,
  HOME_ROUTE,
  nameForField,
  sampleDinnerAmount,
  summariseHeard,
  type HeardExpense,
} from '@/lib/firstRunFlow';
import { ensureMicPermission } from '@/lib/micPermission';
import { router } from '@/lib/navigation';
import { storyPagesFor } from '@/lib/onboardingStory';
import { usePurposes } from '@/lib/purposeStore';
import { usePromptSlot } from '@/lib/promptQueue';
import { useReducedMotion } from '@/lib/reducedMotion';
import { COMPACT_TYPE_CAP } from '@/lib/typeCap';
import { useSignedUrl } from '@/lib/useSignedUrl';
import { useDefaultCurrency } from '@/lib/currency';

import type { HoldRecorderProps } from '@/components/voice/HoldRecorder';

// Native speech is absent in Expo Go and on web: the mic step then just offers typing.
interface Speech {
  getPermissionsAsync(): Promise<{ granted: boolean; canAskAgain: boolean }>;
  requestPermissionsAsync(): Promise<{ granted: boolean; canAskAgain: boolean }>;
}
const speech: Speech | null = (() => {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require('expo-speech-recognition') as { ExpoSpeechRecognitionModule: Speech })
      .ExpoSpeechRecognitionModule;
  } catch {
    return null;
  }
})();
const Recorder: ComponentType<HoldRecorderProps> | null = (() => {
  if (!speech) return null;
  try {
    const mod = // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('@/components/voice/HoldRecorder') as {
        HoldRecorder: ComponentType<HoldRecorderProps>;
      };
    return mod.HoldRecorder;
  } catch {
    return null;
  }
})();

// Fixed overlays on a photograph, as the Home hero's scrim: not theme colours.
const GLASS = 'rgba(255, 255, 255, 0.18)';
const GLASS_EDGE = 'rgba(255, 255, 255, 0.34)';
const WHITE = '#FFFFFF';
const PHOTO_W = 1440;
const PHOTO_H = 640;

// No speech module (Expo Go, web): the voice step is left out, not shown dead.
type Step = 'hello' | 'intent' | 'story' | 'mic';

function Photo({ source, width, height }: { source: number; width: number; height: number }) {
  // `cover` by hand with explicit sizes, as the Home hero does (release builds drop the bundled photo otherwise).
  const scale = Math.max(width / PHOTO_W, height / PHOTO_H);
  return (
    <Image
      source={source}
      accessibilityIgnoresInvertColors
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{
        position: 'absolute',
        width: PHOTO_W * scale,
        height: PHOTO_H * scale,
        left: (width - PHOTO_W * scale) / 2,
        top: height - PHOTO_H * scale,
      }}
    />
  );
}

export default function StartScreen() {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const s = t.firstRun;
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { session, profile, isGuest, updateProfile } = useAuth();
  const avatar = useAvatarEditor();
  const photoUrl = useSignedUrl(profile?.avatar_url, avatarPhotoUrl);
  const currency = useDefaultCurrency();
  const reduceMotion = useReducedMotion();
  // Nothing may pop up over the flow (the lock, ads and asks all queue behind this).
  usePromptSlot({ id: 'first-run', priority: 1010, active: true });

  const [step, setStep] = useState<Step>('hello');
  const [picks, setPicks] = useState<Purpose[]>([]);
  // The field shows the profile's name until the person types; the profile can land a beat late.
  const [typed, setTyped] = useState<string | null>(null);
  const name = typed ?? nameForField(profile?.display_name);
  const [saving, setSaving] = useState(false);
  const provider = session?.user.app_metadata?.provider;
  const signedInWith = provider === 'google' ? 'Google' : provider === 'apple' ? 'Apple' : null;
  const known = nameForField(profile?.display_name).split(/\s+/)[0] ?? '';

  const trimmed = name.trim();
  const ownerId = session?.user.id ?? null;

  const finish = async (): Promise<void> => {
    track('onboarding_completed', { screen: 'first_run' });
    if (ownerId) await firstRunSeenAfter(ownerId);
    router.replace(HOME_ROUTE as never);
  };

  const saveName = async (): Promise<void> => {
    setSaving(true);
    try {
      if (trimmed && trimmed !== profile?.display_name)
        await updateProfile({ display_name: trimmed });
    } catch {
      // A name that did not save is asked for again in Settings; it must not stop the flow.
    } finally {
      setSaving(false);
    }
    setStep('intent');
  };

  const purposes = usePurposes();
  const pages = storyPagesFor(picks);
  const afterStory = (): void => (Recorder ? setStep('mic') : void finish());
  const saveIntents = (): void => {
    purposes.setPicks(picks);
    setStep('story');
  };

  // A skip is an answer too, so neither the phone nor the web asks again.
  const skipIntents = (): void => {
    if (!purposes.answered) purposes.setPicks([]);
    void finish();
  };

  // ── step 2: the mic ──
  const [recording, setRecording] = useState(false);
  const [lifted, setLifted] = useState(false);
  const [heard, setHeard] = useState<HeardExpense | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [words, setWords] = useState('');
  const held = useRef(false);

  const micDown = async (): Promise<void> => {
    if (!speech || !Recorder) return;
    held.current = true;
    setHeard(null);
    setNote(null);
    setWords('');
    const permission = await ensureMicPermission(speech);
    if (!permission.granted) {
      setNote(s.micOff);
      return;
    }
    if (!held.current) return;
    setLifted(false);
    setRecording(true);
  };
  const micUp = (): void => {
    held.current = false;
    setLifted(true);
  };
  const recorded = (said: string): void => {
    setRecording(false);
    setLifted(false);
    const result = summariseHeard(said);
    if (result) setHeard(result);
    else setNote(s.notHeard);
  };

  const chrome = (label: string, onPress: () => void) => (
    <View
      style={{
        position: 'absolute',
        top: insets.top + 12,
        start: 20,
        end: 20,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      <Pressable
        onPress={() => setStep(pages.length ? 'story' : 'intent')}
        accessibilityRole="button"
        accessibilityLabel={t.common.back}
        hitSlop={12}
      >
        <Ionicons name={directionalIcon('chevron-back')} size={iconSize.lg} color={WHITE} />
      </Pressable>
      {
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={label}
          hitSlop={8}
          style={{
            paddingHorizontal: 14,
            paddingVertical: 7,
            borderRadius: theme.radius.pill,
            backgroundColor: GLASS,
            borderWidth: 1,
            borderColor: GLASS_EDGE,
          }}
        >
          <Text
            variant="caption"
            style={{ color: WHITE, fontWeight: '600' }}
            maxFontSizeMultiplier={COMPACT_TYPE_CAP}
          >
            {label}
          </Text>
        </Pressable>
      }
    </View>
  );

  if (step === 'intent')
    return (
      <IntentStep
        picked={picks}
        onToggle={(key) => setPicks((now) => togglePurpose(now, key))}
        onContinue={saveIntents}
        onDemo={skipIntents}
        onBack={() => setStep('hello')}
      />
    );

  if (step === 'story' && pages.length > 0)
    return (
      <StoryPages
        pages={pages}
        workLead={picks[0] === 'work'}
        showWork={picks.includes('work')}
        onBack={() => setStep('intent')}
        onDone={afterStory}
      />
    );

  if (step === 'mic') {
    const bars = [14, 26, 38, 26, 14];
    return (
      <View style={{ flex: 1, backgroundColor: theme.color.text }}>
        <Photo source={HOME_HERO_PHOTOS.night} width={width} height={height} />
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(8, 12, 32, 0.45)', 'rgba(8, 12, 32, 0)', 'rgba(8, 12, 32, 0.5)']}
          style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
        />
        {chrome(s.typeInstead, () => void finish())}
        <View style={{ position: 'absolute', start: 20, end: 20, top: insets.top + 96 }}>
          <Text variant="display" style={{ color: WHITE }} accessibilityRole="header">
            {s.voiceTitle}
          </Text>
          <Text variant="body" style={{ color: WHITE, opacity: 0.85, marginTop: 10 }}>
            {s.voiceHint}
          </Text>
          <View
            style={{
              marginTop: 14,
              padding: 16,
              borderRadius: theme.radius.xxl,
              backgroundColor: GLASS,
              borderWidth: 1,
              borderColor: GLASS_EDGE,
            }}
            accessibilityLiveRegion="polite"
          >
            {heard ? (
              <>
                <Text variant="caption" style={{ color: WHITE, opacity: 0.8 }}>
                  {s.heardTitle}
                </Text>
                <Text variant="heading" style={{ color: WHITE, marginTop: 4 }}>
                  {heard.note}
                </Text>
                <Text variant="body" style={{ color: WHITE, marginTop: 2 }}>
                  {format(heardMoney(heard, currency), { locale })}
                  {heard.people ? `  ·  ${fill(s.people, { n: heard.people })}` : ''}
                </Text>
                <Text variant="caption" style={{ color: WHITE, opacity: 0.8, marginTop: 8 }}>
                  {s.notSaved}
                </Text>
              </>
            ) : (
              <Text variant="heading" style={{ color: WHITE }}>
                {recording
                  ? words || s.listening
                  : (note ??
                    fill(s.sample, {
                      amount: new Intl.NumberFormat(locale).format(sampleDinnerAmount(currency)),
                    }))}
              </Text>
            )}
          </View>
        </View>
        <View
          style={{
            position: 'absolute',
            start: 0,
            end: 0,
            bottom: insets.bottom + 28,
            alignItems: 'center',
          }}
        >
          {heard ? (
            <View style={{ alignSelf: 'stretch', paddingHorizontal: 20 }}>
              <Button
                label={s.done}
                variant="brand"
                size="lg"
                fullWidth
                onPress={() => void finish()}
              />
            </View>
          ) : (
            <>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  height: 44,
                  marginBottom: 16,
                }}
                accessibilityElementsHidden
              >
                {bars.map((h, i) => (
                  <View
                    key={i}
                    style={{
                      width: 5,
                      height: recording ? h + 6 : h,
                      borderRadius: 3,
                      backgroundColor: WHITE,
                      opacity: recording ? 1 : 0.7,
                    }}
                  />
                ))}
              </View>
              {Recorder ? (
                <Pressable
                  onPressIn={() => void micDown()}
                  onPressOut={micUp}
                  accessibilityRole="button"
                  accessibilityLabel={s.holdToSpeak}
                  style={{
                    width: 128,
                    height: 128,
                    borderRadius: 64,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: GLASS,
                  }}
                >
                  <View
                    style={{
                      width: 96,
                      height: 96,
                      borderRadius: 48,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: theme.color.brand,
                      transform: [{ scale: recording && !reduceMotion ? 1.08 : 1 }],
                    }}
                  >
                    <Ionicons name="mic-outline" size={40} color={theme.color.onBrand} />
                  </View>
                </Pressable>
              ) : null}
            </>
          )}
        </View>
        {recording && Recorder ? (
          <Recorder finish={lifted} onWords={setWords} onDone={(said) => recorded(said)} />
        ) : null}
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={{
        flex: 1,
        backgroundColor: theme.color.bg,
        paddingTop: insets.top + 56,
        paddingBottom: insets.bottom + 20,
        paddingHorizontal: 20,
      }}
      behavior="padding"
    >
      {signedInWith ? (
        <Text variant="caption" tone="brand">
          {fill(s.signedInWith, { provider: signedInWith })}
        </Text>
      ) : null}
      <Text variant="display" accessibilityRole="header" style={{ marginTop: 6 }}>
        {known ? fill(s.helloTitle, { name: known }) : s.nameTitle}
      </Text>
      <Text variant="body" tone="muted" style={{ marginTop: 8 }}>
        {s.nameHint}
      </Text>
      <View
        style={{
          marginTop: 24,
          padding: 14,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          borderRadius: theme.radius.xxl,
          borderWidth: 2,
          borderColor: theme.color.brand,
          backgroundColor: theme.color.surface,
        }}
      >
        <Avatar name={trimmed || '?'} size={56} photoUrl={photoUrl} />
        <View style={{ flex: 1 }}>
          <Text variant="caption" tone="muted">
            {s.yourName}
          </Text>
          <TextInput
            value={name}
            onChangeText={setTyped}
            placeholder={s.namePlaceholder}
            placeholderTextColor={theme.color.textFaint}
            accessibilityLabel={s.nameTitle}
            autoCapitalize="words"
            autoComplete="name"
            maxLength={60}
            returnKeyType="done"
            onSubmitEditing={() => !saving && (isGuest || trimmed !== '') && void saveName()}
            style={{
              padding: 0,
              fontSize: 22,
              fontWeight: '600',
              color: theme.color.text,
              textAlign: 'auto',
            }}
          />
        </View>
        {name !== '' ? (
          <Pressable
            onPress={() => setTyped('')}
            accessibilityRole="button"
            accessibilityLabel={s.clearName}
            hitSlop={10}
          >
            <Ionicons
              name="close-circle-outline"
              size={iconSize.xl}
              color={theme.color.textMuted}
            />
          </Pressable>
        ) : null}
      </View>
      <Pressable
        onPress={avatar.open}
        accessibilityRole="button"
        accessibilityLabel={s.changePhoto}
        hitSlop={8}
        style={{
          marginTop: 14,
          alignSelf: 'flex-start',
          height: 36,
          paddingHorizontal: 12,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          borderRadius: theme.radius.pill,
          backgroundColor: theme.color.surface,
          borderWidth: 1,
          borderColor: theme.color.border,
        }}
      >
        <Ionicons name="camera-outline" size={iconSize.base} color={theme.color.text} />
        <Text variant="caption">{s.changePhoto}</Text>
      </Pressable>
      <View style={{ flex: 1 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="subheading">{s.allWeNeed}</Text>
        <Pressable
          onPress={() => void saveName()}
          disabled={saving || (!isGuest && trimmed === '')}
          accessibilityRole="button"
          accessibilityLabel={s.looksRight}
          style={{
            width: 60,
            height: 60,
            borderRadius: 30,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.color.selectedFill,
            opacity: saving || (!isGuest && trimmed === '') ? 0.4 : 1,
          }}
        >
          <Ionicons name="checkmark" size={iconSize.huge} color={theme.color.onSelectedFill} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
