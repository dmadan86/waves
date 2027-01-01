import { AdSlot } from '@/components/AdSlot';
import { PlainHeader } from '@/components/standard/PlainHeader';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { useAdPlan } from '@/lib/useAdPlan';
import { useQuery } from '@tanstack/react-query';
import { queryCredits } from '@/lib/adCredits';
import { showCreditsRow } from '@/lib/adCreditsPure';
import { useEntitlement } from '@/lib/useEntitlement';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { AppState, Linking, Platform, ScrollView, View } from 'react-native';

import {
  Badge,
  Button,
  EmptyState,
  Row,
  Screen,
  Text,
  useTabBarClearance,
  useTheme,
} from '@waves/ui';

import { ProfileAvatar } from '@/components/ProfileAvatar';
import { useViewerIdentity } from '@/lib/viewerIdentity';
import { SettingsSection } from '@/components/SettingsSection';
import { applicationId, forecastSwitchVisible } from '@/lib/forecast/enabled';
import { DOLLAR_ASK } from '@waves/core';
import { useDollarMeans } from '@/lib/dollarMeansStore';
import { SignOutSheet } from '@/components/SignOutSheet';
import { SkeletonList } from '@/components/Skeletons';
import { fill, isRtlLanguage, LANGUAGE_NAMES, useStrings } from '@/i18n';
import { useLanguage } from '@/i18n/language';
import { packsSupported, usePacks } from '@/lib/voicePacks';
import { packsToShow } from '@/lib/voicePacksPure';
import { useAuth } from '@/lib/auth';
import { usePurposes, useShowBusiness } from '@/lib/purposeStore';
import { notificationsRowStatus } from '@/lib/notificationStatus';
import { pushPermission, type PushPermission } from '@/lib/push';
import { useAvatarEditor } from '@/lib/avatarEditor';
import { profileCompletion, type ProfileItem } from '@/lib/profileCompletion';
import { buildStamp } from '@/lib/buildIdentity';
import { loadUpdates } from '@/lib/restart';
import { router } from '@/lib/navigation';
import { openFeedbackBoard } from '@/lib/legal';
import { useReferralsLive } from '@/lib/useReferralsLive';
import { r2Enabled } from '@/lib/storage';
import { describeGrace, useLock } from '@/lib/lock';
import { SyncNetworkPreference, useSyncNetwork } from '@/lib/syncNetwork';
import { useThemePreference } from '@/lib/theme';
import { markIntroDone } from '@/lib/widgetIntro';

// Loaded on tap: the widget intro's film is not worth a module on this screen's open.
const WidgetIntroSheet = lazy(() => import('@/components/widgetIntro/WidgetIntroSheet'));
const HAS_WIDGETS = Platform.OS === 'ios' || Platform.OS === 'android';

/**
 * Settings: everything you can change, and the two things you can end.
 *
 * THE RULE THIS SCREEN AND PRIVACY DIVIDE ON — the other half of the note at
 * the top of `settings/privacy`, and worth keeping in step with it:
 *
 *   Settings is where you change how the app behaves, and where you end
 *   things — the session, and the whole account.
 *   Privacy is where you find out what is held about you, and decide who else
 *   can see it.
 *
 * The three of these that had drifted onto both screens are back to one home
 * each. App lock is under Security here, where a biometric lock is filed in
 * every app that has a screen by that name (Splitwise, Cash App, Wise, Monzo,
 * Telegram, Revolut). Export is under Data, beside the other things that move
 * records around, and offered a second time inside the delete flow, which is
 * where somebody leaving actually needs it. Delete is the isolated card at the
 * very bottom, the shape Revolut, Monzo and Nike all use, and Apple's own
 * guidance ("typically, it's included in the app's account settings").
 *
 * What does *not* belong here is a row whose only argument is that somebody
 * might look for it here too. A second door to the same screen is not a
 * shortcut; it is a fork, and the two halves fall out of step — which is how
 * the same delete ended up a quiet list row on one screen and a red card on
 * this one.
 */
/** "Built-in" or "Over-the-air" for the App updates row; nothing where updates are off. */
function updateSource(s: { builtIn: string; overTheAir: string }): string | undefined {
  const updates = loadUpdates();
  if (!updates?.isEnabled) return undefined;
  return updates.isEmbeddedLaunch === false ? s.overTheAir : s.builtIn;
}

const SUPPORT_EMAIL = 'hello@openwaves.ai';

export default function ProfileScreen() {
  const { profile, profileSettled, reloadProfile } = useAuth();
  const { t } = useStrings();

  // The hero seeds nothing editable now, but the settings summaries below still
  // read the profile — hold on a skeleton until it arrives so the first paint
  // is the real thing, not a flash of defaults.
  //
  // Only while it can still arrive, though. A skeleton is a promise that
  // something is coming, and when the profile load has run itself out that
  // promise is false: this screen used to keep it anyway and shimmered for ever
  // on an account whose profile row was never written. `profileSettled` is the
  // load saying it has finished empty, and the answer to that is an error with
  // a retry, not a loading state that never ends.
  if (!profile) {
    if (!profileSettled) {
      return (
        <Screen edges={[]}>
          <PlainHeader title={t.account.faceSettings} />
          <SkeletonList rows={6} />
        </Screen>
      );
    }
    return (
      <Screen edges={[]}>
        <PlainHeader title={t.account.faceSettings} />
        <EmptyState
          title={t.loadError}
          body={t.loadErrorBody}
          action={<Button label={t.retry} variant="secondary" onPress={reloadProfile} />}
        />
      </Screen>
    );
  }
  return <ProfileForm key={profile.id} />;
}

function ProfileForm() {
  const theme = useTheme();
  const settingsAds = useAdPlan('settings');
  const clearance = useTabBarClearance();
  const [collapseRef, collapse] = useCollapsingTitle();
  const { t, locale } = useStrings();
  const referralsLive = useReferralsLive();
  const { profile, isGuest, signOut, session } = useAuth();
  const { isPaid } = useEntitlement();
  const showBusiness = useShowBusiness();
  const { picks: purposes } = usePurposes();
  const credits = useQuery({
    queryKey: ['credits', profile?.id],
    queryFn: queryCredits,
    enabled: !!profile?.id,
  });
  const showVoiceRecorder = __DEV__;
  // Same face everyone else sees (profiles.avatar_url), provider photo only as fallback.
  const { avatarUrl: shownAvatar } = useViewerIdentity();

  const {
    enabled: lockEnabled,
    supported: lockSupported,
    ready: lockReady,
    graceSeconds,
  } = useLock();
  const { preference: syncNetwork } = useSyncNetwork();
  const { preference: themePreference, overridden: themeOverridden } = useThemePreference();
  const { language, stored: languageChosen, restartNeeded } = useLanguage();
  const packs = usePacks();
  const offlineVoice = packsSupported() && packsToShow(language, packs.installed).length > 0;
  // The phone's own permission is local and cheap; the per-kind switches live
  // on the server, so the row reports only what the phone allows.
  const [osPush, setOsPush] = useState<PushPermission | null>(null);
  useEffect(() => {
    let live = true;
    const read = () =>
      void pushPermission().then(
        (p) => live && setOsPush(p),
        () => undefined,
      );
    read();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && read());
    return () => {
      live = false;
      sub.remove();
    };
  }, []);

  // The portrait, its sheet and its spinner are one behaviour shared with the
  // account screen — see `lib/avatarEditor`.
  const photo = useAvatarEditor();
  const [signingOut, setSigningOut] = useState(false);
  const [widgetIntro, setWidgetIntro] = useState<'closed' | 'open' | 'closing'>('closed');

  /**
   * Pick, shrink, upload, then tell the profile where it landed. The upload
   * writes `avatar_url` itself; this repeats it through `updateProfile` so the
   * copy held in context matches without a round trip.
   */
  /**
   * The row says the language in its own script. It is the one settings row
   * whose subtitle has to be legible to somebody who cannot read the rest of
   * the screen — which is exactly the person going looking for it.
   *
   * The restart hint has two directions and they are not interchangeable.
   * Telling somebody who has just chosen English that reopening will "mirror
   * it" describes the opposite of what will happen, on the one screen they are
   * looking at to find out why it has not.
   */
  const languageSummary = restartNeeded
    ? (isRtlLanguage(language)
        ? t.account.languageRestartHint
        : t.account.languageRestartHintBack
      ).replace('{language}', LANGUAGE_NAMES[language].own)
    : languageChosen === null
      ? t.account.languageFollowingPhone.replace('{language}', LANGUAGE_NAMES[language].own)
      : `${LANGUAGE_NAMES[language].own} · ${LANGUAGE_NAMES[language].english}`;

  const { means: dollarMeans } = useDollarMeans();
  const themeSummary = themeOverridden
    ? themePreference === 'dark'
      ? t.theme.dark
      : t.theme.light
    : t.theme.followingPhone;

  const syncNetworkSummary =
    syncNetwork === SyncNetworkPreference.Cellular
      ? t.sync.cellular
      : syncNetwork === SyncNetworkPreference.Both
        ? t.sync.both
        : t.sync.wifi;

  // Until the stored state and the hardware check are both back, `supported`
  // is still its initial false — saying "no biometrics" then would be a wrong
  // answer on a phone that has them. No hint until it is known.
  const lockSummary = !lockReady
    ? undefined
    : !lockSupported
      ? t.account.lockNoBiometrics
      : lockEnabled
        ? t.account.lockOn.replace('{when}', describeGrace(graceSeconds, t, locale).toLowerCase())
        : t.account.lockOff;

  // Opened from Personal: the Personal settings sit on top, in this one Settings screen.
  const personal = useLocalSearchParams<{ space?: string }>().space === 'personal';
  const pm = t.personalMenu;

  const signOutHint = isGuest ? t.account.signOutGuestHint : t.account.signOutHint;

  // What Home's % ring around the avatar counts, each with the place to finish it.
  const completion = profileCompletion(profile, session?.user);
  const finishRow = (item: ProfileItem) => {
    const a = t.account;
    switch (item) {
      case 'name':
        return {
          icon: 'person-outline' as const,
          label: a.finishName,
          hint: a.finishNameHint,
          route: '/settings/account' as const,
        };
      case 'photo':
        return {
          icon: 'camera-outline' as const,
          label: a.finishPhoto,
          hint: a.finishPhotoHint,
          onPress: photo.open,
        };
      case 'contact':
        return {
          icon: 'mail-outline' as const,
          label: a.finishContact,
          hint: a.finishContactHint,
          route: '/settings/account' as const,
        };
      case 'country':
        return {
          icon: 'flag-outline' as const,
          label: a.finishCountry,
          hint: a.finishCountryHint,
          route: '/settings/account' as const,
        };
      case 'payment':
        return {
          icon: 'wallet-outline' as const,
          label: a.finishPayment,
          hint: a.finishPaymentHint,
          route: '/settings/paying' as const,
        };
    }
  };
  const finishRows = isGuest || !profile ? [] : completion.missing.map(finishRow);
  return (
    <Screen edges={[]}>
      <PlainHeader title={t.account.faceSettings} collapse={collapse} />

      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.xl,
          paddingTop: theme.spacing.lg,
          paddingBottom: clearance,
          gap: theme.spacing.lg,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <LargeTitle collapse={collapse} title={t.account.faceSettings} />
        {personal ? (
          <SettingsSection
            title={pm.settingsTitle}
            rows={[
              {
                icon: 'sparkles-outline',
                label: pm.setup,
                hint: pm.setupHint,
                onPress: () => router.push('/personal/setup'),
              },
              {
                icon: 'pricetags-outline',
                label: t.personal.dash.toolCategories,
                hint: pm.categoriesHint,
                route: '/settings/categories',
              },
              {
                icon: 'lock-closed-outline',
                label: pm.lock,
                hint: lockSummary ?? pm.lockHint,
                route: '/settings/lock',
              },
              {
                icon: 'image-outline',
                label: pm.background,
                hint: pm.backgroundHint,
                route: '/settings/scene',
              },
            ]}
          />
        ) : null}

        {/* The hero. No card behind it: the avatar, the name and the one number
            are the page's title, and a title does not sit in a box. */}
        <View style={{ alignItems: 'center', gap: theme.spacing.md }}>
          <ProfileAvatar
            name={profile?.display_name ?? t.account.you}
            avatarUrl={shownAvatar}
            size={72}
            onPress={profile ? photo.open : undefined}
            busy={photo.busy}
          />
          <View style={{ alignItems: 'center', gap: theme.spacing.sm }}>
            <Row style={{ gap: theme.spacing.sm }}>
              <Text variant="title" accessibilityRole="header">
                {profile?.display_name ?? t.account.you}
              </Text>
              {/* The badge says the account has no email or phone on it. When
                  somebody has not renamed themselves it repeats the name they
                  were given, which reads as a bug rather than a fact. */}
              {isGuest && profile?.display_name !== 'Guest' ? (
                <Badge label={t.common.guest} />
              ) : null}
            </Row>
            {/* Photo errors have nowhere else to land now the form is gone. */}
            {photo.status ? (
              <Text variant="caption" tone="negative">
                {photo.status}
              </Text>
            ) : null}
          </View>
        </View>

        {/* What's left to reach 100%, right under the face it belongs to. Gone when complete. */}
        {finishRows.length > 0 ? (
          <SettingsSection
            title={fill(t.account.finishTitle, {
              done: completion.total - completion.missing.length,
              total: completion.total,
            })}
            rows={finishRows}
          />
        ) : null}

        {/* Account: who you are, how people pay you, what plan you're on. The
            things you edit about *yourself*, above everything you set about the
            app. Storage and your AI keys belong to the account too, so they sit
            here rather than each claiming a section of its own. Only their
            state-bearing rows keep a subtitle; the rest say enough in the label. */}
        <SettingsSection
          title={t.account.sectionAccount}
          rows={[
            {
              icon: 'person-circle-outline',
              label: t.account.yourAccount,
              hint: t.account.yourAccountHint,
              route: '/settings/account',
            },
            // \"Plan\", not \"Upgrade\": the row opened a page that sells nothing, so
            // its old name promised a purchase the app doesn't have. The honest
            // label states what it is; the hint says the plan is free.
            {
              icon: 'rocket-outline',
              label: t.account.planRow,
              hint: isPaid ? t.account.proHint : t.account.upgradeHint,
              route: '/settings/upgrade',
            },
            // The first company is free; the create flow shows the paywall for an extra one.
            ...(showBusiness && profile?.id && !isGuest
              ? [
                  {
                    icon: 'business-outline' as const,
                    label: t.companySlot.addRow,
                    hint: t.companySlot.addRowHint,
                    route: '/new-company' as const,
                  },
                ]
              : []),
            // Receipts and restore live here; a guest has no profile id to hold a purchase.
            ...(profile?.id && !isGuest
              ? [
                  {
                    icon: 'receipt-outline' as const,
                    label: t.purchases.row,
                    hint: t.purchases.rowHint,
                    route: '/settings/purchases' as const,
                  },
                ]
              : []),
            // Invite-and-earn only where Pro can be bought (the upgrade
            // screen's `plansLive`): the reward is days of a plan.
            ...(referralsLive && !isGuest
              ? [
                  {
                    icon: 'gift-outline' as const,
                    label: t.referral.row,
                    hint: t.referral.rowHint,
                    route: '/settings/invite' as const,
                  },
                ]
              : []),
            // Forecast preview: only dev and Preview builds show the switch.
            ...(forecastSwitchVisible(applicationId())
              ? [
                  {
                    icon: 'trending-up-outline' as const,
                    label: t.forecast.labs.row,
                    hint: t.forecast.labs.hint,
                    route: '/settings/forecast-preview' as const,
                  },
                ]
              : []),
            // Family reminders preview: same switch rule as Forecast.
            ...(forecastSwitchVisible(applicationId())
              ? [
                  {
                    icon: 'alarm-outline' as const,
                    label: t.reminders.labs.row,
                    hint: t.reminders.labs.hint,
                    route: '/settings/reminders-preview' as const,
                  },
                ]
              : []),
            // Only once storage is on R2 is there a per-user byte tally to meter;
            // before that the row would open a screen with nothing to show.
            ...(r2Enabled()
              ? [
                  {
                    icon: 'folder-open-outline' as const,
                    label: t.storage.row,
                    route: '/settings/storage',
                  },
                ]
              : []),
          ]}
        />

        {/* One inline banner after the first group, clear of the Plan and Credits rows. */}
        <AdSlot
          handle={settingsAds}
          format="inline_banner"
          slot={0}
          style={{ marginVertical: theme.spacing.lg }}
        />

        {/* Preferences: how the app looks and speaks to you. Language leads — it
            is the one setting somebody may have to reach *before* they can read
            the rows below it, so it cannot sit under them. The watch is
            neither everyday nor state-bearing, so it trails the section, quiet,
            rather than sit among the primary rows. */}
        <SettingsSection
          title={t.account.sectionPreferences}
          rows={[
            {
              icon: 'language-outline',
              label: t.language,
              hint: languageSummary,
              route: '/settings/language',
            },
            // Only where a language pack can be used, or is on the phone to delete.
            ...(offlineVoice
              ? [
                  {
                    icon: 'cloud-offline-outline' as const,
                    label: t.voicePacks.title,
                    hint: t.voicePacks.rowHint,
                    route: '/settings/offline-voice' as const,
                  },
                ]
              : []),
            ...(showCreditsRow(isPaid, credits.data)
              ? [
                  {
                    icon: 'wallet-outline' as const,
                    label: t.credits.title,
                    route: '/settings/credits' as const,
                  },
                ]
              : []),
            {
              icon: 'options-outline',
              label: t.account.purposesRow,
              hint: purposes.length
                ? purposes.map((key) => t.firstRun.intents[key]).join(' · ')
                : t.firstRun.intentHint,
              route: '/settings/purposes',
            },
            {
              icon: 'contrast-outline',
              label: t.account.themeRow,
              hint: themeSummary,
              route: '/settings/theme',
            },
            {
              icon: 'logo-usd',
              label: t.account.dollarRow,
              value: dollarMeans === DOLLAR_ASK ? t.account.dollarAsk : dollarMeans,
              route: '/settings/dollar',
            },
            {
              icon: 'notifications-outline',
              label: t.account.notifications,
              hint: notificationsRowStatus(osPush, t.notifications),
              route: '/settings/notifications',
            },
            // Testers only: the server flag for advanced voice, or a dev build.
            ...(showVoiceRecorder
              ? [
                  {
                    icon: 'recording-outline' as const,
                    label: t.voiceRecorder.row,
                    hint: t.voiceRecorder.rowHint,
                    route: '/settings/voice-recorder' as const,
                  },
                ]
              : []),
            {
              icon: 'watch-outline',
              label: t.recent.title,
              hint: t.recent.watchHint,
              route: '/settings/recent',
            },
            // The Speak widget intro, on demand (it also offers itself once, from Home).
            ...(HAS_WIDGETS
              ? [
                  {
                    icon: 'mic-outline' as const,
                    label: t.widgetIntro.settingsRow,
                    hint: t.widgetIntro.settingsHint,
                    onPress: () => setWidgetIntro('open'),
                  },
                ]
              : []),
          ]}
        />

        {/* Data & privacy: your records, and who can reach them. Export and
            import used to sit up among Language and Notifications, which made
            the screen read like an admin console; they belong with the data
            they move. Export is the only door to a copy of your ledger — the
            Privacy screen used to offer a second one — and the Privacy row at
            the foot of the section is the only door to discovery and to the
            blocked list, which is why it is worth its place rather than being
            a link to a policy. */}
        <SettingsSection
          title={t.account.sectionData}
          rows={[
            // The Personal space already lists Lock and Categories above.
            ...(personal
              ? []
              : [
                  {
                    icon: 'finger-print-outline' as const,
                    label: t.lock.title,
                    hint: lockSummary,
                    route: '/settings/lock' as const,
                  },
                ]),
            {
              icon: 'shield-checkmark-outline',
              label: t.privacy.row,
              route: '/settings/privacy',
            },
          ]}
        />

        <SettingsSection
          title={t.account.sectionBackup}
          rows={[
            ...(personal
              ? []
              : [
                  {
                    icon: 'pricetags-outline' as const,
                    label: t.tags.settingsRow,
                    route: '/settings/categories' as const,
                  },
                ]),
            {
              icon: 'server-outline',
              label: t.yourData.title,
              hint: t.yourData.rowHint,
              route: '/settings/data',
            },
            {
              icon: 'cloud-outline',
              label: t.sync.title,
              hint: syncNetworkSummary,
              route: '/settings/sync',
            },
            {
              icon: 'cloud-done-outline',
              label: t.backup.title,
              hint: t.backup.row,
              route: '/settings/backup',
            },
            {
              icon: 'phone-portrait-outline',
              label: t.wealth.yourPhones,
              route: '/settings/phones',
            },
            {
              icon: 'archive-outline',
              label: t.group.archivedTitle,
              route: '/settings/archived',
            },
          ]}
        />

        {/* Help: not settings — support and the fine print. Feedback was a row
            dressed as a preference; licenses were buried on the privacy page.
            Both are things you look for at the bottom, so that is where they
            are. */}
        <SettingsSection
          title={t.account.sectionHelp}
          rows={[
            {
              icon: 'chatbubble-ellipses-outline',
              label: t.privacy.feedbackRow,
              route: '/settings/feedback',
            },
            {
              icon: 'bulb-outline',
              label: t.account.suggestFeature,
              onPress: openFeedbackBoard,
            },
            {
              icon: 'mail-outline',
              label: t.account.contactUs,
              hint: SUPPORT_EMAIL,
              onPress: () => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => undefined),
            },
            {
              icon: 'document-text-outline',
              label: t.privacy.licensesRow,
              route: '/settings/licenses',
            },
            {
              icon: 'cloud-download-outline',
              label: t.otaUpdates.row,
              value: updateSource(t.otaUpdates),
              route: '/settings/app-updates',
            },
          ]}
        />

        {/* The two irreversible acts, each alone on its own card at the very
            bottom, split from every section and from each other by the same gap
            that separates sections. No header — a danger zone announces itself
            by standing apart, not by a title. Sign out ends the session; Delete
            ends the account.
            This card is now the app's single entrance to deletion, and it has
            to stay easy to find: the store rules require it (Apple 5.1.1(v),
            Google Play's account-deletion policy), and it is offered to guests
            on the same terms as anybody else, because an automatically created
            account is still an account somebody may want gone. */}
        <SettingsSection
          rows={[
            {
              icon: 'log-out-outline',
              label: t.lock.signOut,
              hint: signOutHint,
              onPress: () => setSigningOut(true),
              destructive: true,
            },
            {
              icon: 'trash-outline',
              label: t.privacy.deleteRow,
              hint: t.privacy.deleteRowHint,
              route: '/settings/delete-account',
              destructive: true,
            },
          ]}
        />

        {/* Which build this is — version, build number, and the commit it came
            from. Faint, at the very bottom, under the danger zone: nobody is
            looking for it until somebody asks them for it.

            It is here because two builds of the same version look identical on
            a phone, so "does the build I am holding contain the fix?" could
            only be answered by trying to reproduce the bug — and a wrong guess
            sends everybody back to debugging code that was already fixed.
            Deliberately untranslated: it is a version, a number and a hash, and
            every word in it would be the same in every language. */}
        <Text variant="micro" tone="faint" align="center" selectable>
          {buildStamp()}
        </Text>
      </ScrollView>

      {/* Signing out is a confirmation the OS cannot draw: it wipes this
          device's mirror and the queue with it, so the question has to be able
          to name what is still unsent and offer to send it or save a copy
          first. An alert can only ask; this can show. Mounted only while open,
          because a Modal that starts hidden never presents on Android. */}
      {signingOut ? (
        <SignOutSheet
          visible
          onClose={() => setSigningOut(false)}
          onSignOut={() => {
            setSigningOut(false);
            void signOut();
          }}
        />
      ) : null}
      {/* Mounted only while open, for the same reason as the sign-out sheet. */}
      {widgetIntro !== 'closed' ? (
        <Suspense fallback={null}>
          <WidgetIntroSheet
            visible={widgetIntro === 'open'}
            mode="manual"
            onAdd={markIntroDone}
            onNotNow={() => setWidgetIntro('closing')}
            onNever={() => setWidgetIntro('closing')}
            onDone={() => setWidgetIntro('closing')}
            onClosed={() => setWidgetIntro('closed')}
          />
        </Suspense>
      ) : null}
    </Screen>
  );
}
