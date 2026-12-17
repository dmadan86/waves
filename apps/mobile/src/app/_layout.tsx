import { AdGateHost } from '@/components/AdGateHost';
// Backfills Intl.RelativeTimeFormat (absent on Android Hermes) before anything
// renders, so relative time works app-wide. Side-effect import, must be first.
import '@/lib/intlPolyfill';

// Wraps `fetch` for the on-device network log (Settings → Privacy → Network
// activity). Before anything that creates a client holding on to `fetch`.
import '@/lib/netLogInstall';

import { useEffect, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { Stack, usePathname, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  AppState,
  I18nManager,
  Platform,
  Text as RNText,
  useWindowDimensions,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import {
  Button,
  CurvedPanel,
  iconSize,
  setLayoutDirection,
  Text,
  ThemeProvider,
  useTheme,
} from '@waves/ui';

import { PermissionHost } from '@/components/PermissionHost';
import { InteractionManager } from '@/lib/afterInteractions';
import { firstRunGateUp, setOverlayBusy } from '@/lib/firstRun';
import { askFirstRunPermissions } from '@/lib/firstRunPermissions';
import {
  decideFirstRun,
  firstRunDisplayDecision,
  FIRST_RUN_WAIT_TIMEOUT_MS,
  isInviteRoute,
  shouldRouteToFirstRun,
  shouldShowIntro,
  firstRunSeen,
  rememberFirstRunSeen,
  useFirstRunSeen,
} from '@/lib/firstRunFlow';
import { useGroups } from '@/data/hooks';
import { isDemoGroupId } from '@/demo/ids';
import { pendingInvite } from '@/lib/pendingInvite';
import { AnimatedSplash, SplashField } from '@/components/AnimatedSplash';
import { HomeSkeleton, SkeletonCover } from '@/components/Skeletons';
import { AppTabBar } from '@/components/AppTabBar';
import { LanguageRestartPrompt } from '@/components/LanguageRestartPrompt';
import { TransferProgressBar } from '@/components/TransferProgressBar';
import { CampaignPopup } from '@/components/CampaignPopup';
import { NotificationPrompt } from '@/components/NotificationPrompt';
import { SeedRegion } from '@/components/SeedRegion';
import { PhoneLinkPrompt } from '@/components/PhoneLinkPrompt';
import { TourOverlay } from '@/components/TourOverlay';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { StatusBanner, UpdateGate } from '@/components/AppStatus';
import { SharedReceiptHandler } from '@/lib/SharedReceiptHandler';
import { ClipHandoffHandler } from '@/lib/ClipHandoffHandler';
import { AuthProvider, useAuth } from '@/lib/auth';
import { DollarMeansApply } from '@/lib/dollarMeansStore';
import { markLaunchReady } from '@/lib/launchReady';
import { lockGateView } from '@/lib/lockGateView';
import { startupMark } from '@/lib/startupMarks';
import { AutoBackup } from '@/lib/backup/AutoBackup';
import { backendConfigured } from '@/lib/backend';
import { CaptureNudge } from '@/lib/captureNudge/CaptureNudge';
import { ReminderScheduler } from '@/lib/familyReminders/Scheduler';
import { PlanNudge } from '@/lib/planNudge/PlanNudge';
import { PLAN_KEY } from '@/lib/planNudge/schedule';
import { recordPlanOpened } from '@/lib/planNudge/settings';
import { SmsAutoRead } from '@/lib/smsAutoRead';
import { SmsDraftUpkeep } from '@/lib/useSmsDraftUpkeep';
import { DeviceSessionProvider } from '@/lib/deviceSession';
import { setICloudKilled } from '@/lib/cloud/iCloud';
import { useFlagEnabled } from '@/lib/flags';
import { isRtl, isRtlLanguage, useStrings } from '@/i18n';
import { LanguageProvider, useLanguage } from '@/i18n/language';
import { LocaleSync } from '@/i18n/localeSync';
import { LockProvider, useLock } from '@/lib/lock';
import { useRouter } from '@/lib/navigation';
import { knownInitialUrl, readInitialUrl } from '@/lib/initialUrl';
import { PendingLinkReplay } from '@/components/PendingLinkReplay';
import { knownOnboardingSeen, onboardingSeen } from '@/lib/onboardingSeen';
import { decideAuthRedirect } from '@/lib/authRedirect';
import { ReducedMotionProvider, useReducedMotion } from '@/lib/reducedMotion';
import { RecentCountProvider } from '@/lib/recentCount';
import { WatchBridgeProvider } from '@/lib/watch/bridge';
import { QuickShortcutRouting, QuickShortcutsMenu } from '@/components/QuickShortcuts';
import { DemoGateHost } from '@/components/demo/DemoGateHost';
import { GroupRemovedNotice } from '@/lib/GroupRemovedNotice';
import { PendingInviteResume } from '@/lib/PendingInviteResume';
import { PendingReferralClaim } from '@/lib/PendingReferralClaim';
import { TourProvider } from '@/lib/tour';
import { PromptQueueProvider } from '@/lib/promptQueue';
import { SyncNetworkProvider } from '@/lib/syncNetwork';
import { ThemePreferenceProvider, useThemePreference } from '@/lib/theme';
import { DialogProvider } from '@/lib/dialog';
import { ToastProvider } from '@/lib/toast';
import { AppStatusProvider } from '@/lib/appStatus';
import { StoreUpdateProvider } from '@/lib/storeUpdate';
import { initClarity } from '@/lib/clarity';
import { trackInstallOnce } from '@/lib/events';
import { useScreenViews } from '@/lib/useScreenViews';
import { initObservability, withObservability } from '@/lib/observability';
import { purchasesAvailable, useCustomerTier } from '@/lib/purchases';
import { PLAN_CHANGE_QUERY_KEYS } from '@/lib/planChangeKeys';
import {
  createOnceGate,
  openDeepLink,
  queueDeepLink,
  takeExternalLink,
  takeQueuedDeepLink,
} from '@/lib/deepLink';
import { COMPANIES_ENABLED, isCompanyRoute } from '@/lib/companiesEnabled';
import { syncE2ee } from '@/e2ee/runtime';
import { ensureAndroidChannel, pushSupported, routeForNotification } from '@/lib/push';
import { applyStoredSessionReplayConsent } from '@/lib/sessionReplay';
import { holdPhonesUpright } from '@/lib/phoneOrientation';
import { AppCaptureGuard } from '@/lib/screenshots';
import { SyncProvider, useSync } from '@/sync';

// Before the first screen draws, so a phone never shows a sideways frame.
holdPhonesUpright();

// Hold the native splash up past its auto-hide, so `AnimatedSplash` can take
// over the field without a blank frame between them. Native only — there is no
// native splash on web, where reaching into this is a no-op at best. It fails to
// off: a rejection here must never keep the splash up forever.
if (Platform.OS !== 'web') {
  void SplashScreen.preventAutoHideAsync().catch(() => {});
}

// Before anything else renders, so a crash in the first frame is still caught.
// Inert unless a DSN is configured.
initObservability();

// Brought up capturing nothing. Session replay would otherwise record other
// people's expense descriptions, amounts and payment handles from the first
// frame; `allowSessionReplay` is the only thing that starts it.
initClarity();

// Resume capture only for someone who opted in on a previous run; everyone
// else stays paused where `initClarity` left them. Async, and it fails to off.
void applyStoredSessionReplayConsent();

// Counts this install once (first launch only). Fire-and-forget; see `lib/events`.
trackInstallOnce();

// Arriving while the app is open should still surface: a notification that is
// silently swallowed because you happened to be looking at the app is the one
// people notice missing.
if (pushSupported) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

// How long a forward push runs. A touch longer than a plain slide because the
// iOS-style transition has two layers to read — the incoming page arriving and
// the outgoing one parallaxing behind it — and at 260ms the second layer barely
// registers. Nav only; the shared `TRANSITION_MS` drives in-screen entrances,
// which want to stay snappier.
const NAV_TRANSITION_MS = 320;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Realtime pushes invalidations, so aggressive refetching is wasted work.
      staleTime: 30_000,
      retry: 1,
    },
  },
});

/**
 * Tell the design system which way we run, before anything renders.
 *
 * The phone's language is the starting guess, and `LanguageProvider` corrects
 * it on mount — to the direction the app actually launched in on a device, and
 * to the chosen language on web, where the mirroring follows `dir` live.
 *
 * Taken from the language rather than `I18nManager.isRTL`, because on web that
 * flag stays false even with `dir="rtl"` on the root and a visibly mirrored
 * layout — and web is where this repo does its visual checks. An arrow that
 * keeps pointing the wrong way in a mirrored screenshot is a check that passes
 * while the screen is wrong.
 */
setLayoutDirection(isRtl());

/**
 * `dir` is what makes react-native-web mirror the layout. On a device the
 * native side has already decided at launch and this is inert — but web is how
 * this repo does its visual checks, so without it every RTL check would be
 * looking at a left-to-right screen.
 *
 * It is a react-native-web prop with no React Native counterpart, so it is not
 * in the View types. The cast lives here and nowhere else.
 *
 * Inside a component rather than at module scope now, because the language is
 * something somebody can change while the app is open.
 */
function DirectionRoot({ children }: { children: React.ReactNode }) {
  const { language } = useLanguage();
  const webDirection = { dir: isRtlLanguage(language) ? 'rtl' : 'ltr' } as object;

  return (
    <GestureHandlerRootView style={{ flex: 1 }} {...webDirection}>
      {children}
    </GestureHandlerRootView>
  );
}

type WidgetVoiceInboxModule = typeof import('@/lib/WidgetVoiceInboxHandler');

/**
 * Files what the Android voice widget heard as Review drafts (renders nothing).
 *
 * Only Android has the widget, so the handler is required lazily, on first mount,
 * behind a non-throwing check: it stays off the cold-start import graph
 * (perfGuard), iOS and web never load it, and a build that cannot load it still
 * launches.
 */
function WidgetVoiceInbox() {
  const [Handler] = useState<WidgetVoiceInboxModule['WidgetVoiceInboxHandler'] | null>(() => {
    if (Platform.OS !== 'android') return null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      return (require('@/lib/WidgetVoiceInboxHandler') as WidgetVoiceInboxModule)
        .WidgetVoiceInboxHandler;
    } catch {
      return null;
    }
  });
  return Handler ? <Handler /> : null;
}

type OtaUpdateBannerModule = typeof import('@/components/OtaUpdateBanner');

/**
 * "Latest update ready — Restart", and putting the person back where they were
 * after that restart. Required lazily, on first mount, so it stays off the
 * cold-start import graph (perfGuard); web has no OTA updates and never loads it.
 */
function OtaUpdate() {
  const [Banner] = useState<OtaUpdateBannerModule['OtaUpdateBanner'] | null>(() => {
    if (Platform.OS === 'web') return null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      return (require('@/components/OtaUpdateBanner') as OtaUpdateBannerModule).OtaUpdateBanner;
    } catch {
      return null;
    }
  });
  return Banner ? <Banner /> : null;
}

/**
 * The screen a misconfigured build shows instead of crashing.
 *
 * Deliberately self-contained — plain `react-native`, no theme, no i18n, no
 * providers — because the reason it renders is that the app's foundations are
 * not set up (see `backendConfigured`). Its copy is in English because there is
 * no working string table to translate it, and the only audience is whoever
 * installed a build whose keys were never baked in.
 */
function MisconfiguredBuild() {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: '#0e1211',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 32,
      }}
    >
      <RNText style={{ color: '#e7ece9', fontSize: 20, fontWeight: '700', marginBottom: 10 }}>
        This build isn’t configured
      </RNText>
      <RNText style={{ color: '#9aa4a0', fontSize: 15, lineHeight: 22, textAlign: 'center' }}>
        Waves is missing the keys it needs to reach its servers. Please reinstall the app from the
        store, or contact support if this keeps happening.
      </RNText>
    </View>
  );
}

function RootLayout() {
  // A build shipped without its Supabase keys can do nothing useful, and must
  // not mount the auth/sync tree below — that tree would poke an unreachable
  // client. Show a plain notice instead of the crash the module-load throw used
  // to cause (see backend.ts).
  if (!backendConfigured) return <MisconfiguredBuild />;
  return (
    // Outermost, above even the gesture root: every string in the app below it
    // reads from here, and the root view's own direction is one of them.
    <LanguageProvider>
      <AppCaptureGuard />
      <DirectionRoot>
        <SafeAreaProvider>
          <QueryClientProvider client={queryClient}>
            <AuthProvider>
              {/* Directly under the auth tree and outside every gate: which
                  language somebody is notified in should not depend on whether
                  the app is locked or the build is current. */}
              <LocaleSync />
              <SyncProvider>
                <LockProvider>
                  <SyncNetworkProvider>
                    <AppStatusProvider>
                      <StoreUpdateProvider>
                        <ThemePreferenceProvider>
                          <ReducedMotionProvider>
                            <TourProvider>
                              <PromptQueueProvider>
                                <RecentCountProvider>
                                  <ThemedRoot>
                                    {/* Wraps the whole app because that is what a
                                      confirmation for something that *finishes* a
                                      screen needs: it has to still be there once
                                      that screen has gone. The children are the
                                      same element across its own state changes,
                                      so showing one does not re-render the app. */}
                                    <ToastProvider>
                                      {/* Beside the toast host and for the same
                                        reason: a question can outlive the screen
                                        that asked it, and the surface that draws
                                        it has to sit above the navigation stack.
                                        Inside the toast provider so a dialog's
                                        outcome can raise one. */}
                                      <DialogProvider>
                                        <ThemedStatusBar />
                                        {/* Renders nothing: it draws the "open the app
                                        again to mirror it" question that
                                        `LanguageProvider` can only raise as a
                                        value, being above every surface. */}
                                        <LanguageRestartPrompt />
                                        {/* Renders nothing: it keeps the app-icon long-press
                                      menu in step with the session. Outside every
                                      gate because the menu lives on the home screen,
                                      not in the app — it has to be cleared when
                                      somebody signs out, and an upgrade has to replace
                                      the single shortcut the old version published,
                                      whether or not this launch gets past the lock. */}
                                        <QuickShortcutsMenu />
                                        {/* Renders nothing: it is the one listener for a write
                                      the sync layer blocked because it touched the demo
                                      group (`@/sync/provider`'s `mutate` cannot reach
                                      `useDialog()` itself — it sits above this provider).
                                      Inside `DialogProvider` so it can actually show the
                                      sheet; outside every gate because a signed-in screen
                                      can attempt a demo write at any point past them. */}
                                        <DemoGateHost />
                                        <PermissionHost />
                                        {/* Renders nothing: it takes a person who opened an
                                      invite before they had an account back to it once
                                      they have one, and the join finishes there. */}
                                        <PendingInviteResume />
                                        {/* Renders nothing: tells a person an admin removed, and leaves that group. */}
                                        <GroupRemovedNotice />
                                        {/* Renders nothing: claims a friend's referral code once
                                      there is a real account to claim it for. */}
                                        <PendingReferralClaim />
                                        {/* Outside the lock and the auth gate on purpose: a build
                            we have stopped trusting should not be unlocking a
                            ledger or signing anybody in either. */}
                                        <UpdateGate>
                                          <PushRouting />
                                          <DollarMeansApply />
                                          <LockGate>
                                            {/* Below the lock and update gates so the watch
                                bridge never turns a wrist tap into a capture
                                while the app is locked or on a build we have
                                stopped trusting. */}
                                            <AdGateHost />
                                            <WatchBridgeProvider />
                                            {/* Same reasoning, one step further: an
                                automatic backup must not run on a build we
                                have stopped trusting, and must not decrypt a
                                ledger while the app is still locked. */}
                                            <AutoBackup />
                                            {/* Renders nothing: it decides whether this phone
                                should remind anybody about the expenses they
                                saved for later, and sets or cancels the local
                                alarm that does it. Beside the backup and inside
                                the same gates — the count it speaks about is
                                read from the mirror, which must not be touched
                                while the app is still locked. */}
                                            <CaptureNudge />
                                            <PlanNudge />
                                            <ReminderScheduler />
                                            {/* Renders nothing: opens add-expense with a photo
                                another app shared to Waves. Inside the lock
                                because it reads the group list from the mirror,
                                and the photo waits there until the app is open. */}
                                            <SharedReceiptHandler />
                                            <ClipHandoffHandler />
                                            {/* Renders nothing: files what the Android
                                voice widget heard (it never opens the app) as
                                Review drafts. Inside the lock — it writes the
                                mirror. */}
                                            <WidgetVoiceInbox />
                                            {/* Renders nothing: it reads the bank
                                messages this phone is allowed to read, on a
                                permission somebody already granted, and keeps
                                the hourly background check in step with the
                                gates. Beside the nudge and inside the same ones
                                — a build we have stopped trusting should not be
                                reading anybody's inbox, and nothing should touch
                                the mirror while the app is still locked. */}
                                            <SmsAutoRead />
                                            {/* Local SMS drafts: the one-time move off the server, and
                                              closing drafts once their expense has synced. */}
                                            <SmsDraftUpkeep />
                                            {/* Inside the lock so the two-device gate never
                                paints over the lock screen, and past auth so it
                                only ever asks a signed-in account. */}
                                            <DeviceSessionProvider>
                                              <AuthGate />
                                              {/* Inside the lock on purpose: a promotion is not a
                                  reason to show somebody's phone anything before
                                  they have unlocked it. */}
                                              <CampaignPopup />
                                              {/* The soft ask for push, once, to a
                                        signed-in person whose permission is
                                        still undetermined. */}
                                              <NotificationPrompt />
                                              <SeedRegion />
                                              {/* The one-time ask to turn the app lock on. */}
                                              {/* The ask to add a phone number, so
                                        friends can find this account. */}
                                              <PhoneLinkPrompt />
                                            </DeviceSessionProvider>
                                            {/* The OTA "update ready" card and the
                                return to the same screen after its restart.
                                Inside the lock: it must not paint over the
                                lock screen, and it reopens a ledger screen. */}
                                            <OtaUpdate />
                                          </LockGate>
                                          {/* The coach-mark tour, over the whole app but
                                    only ever started from Home. Above the gate
                                    so its scrim covers the screen. */}
                                          <TourOverlay />
                                          {/* Last, so it paints over the screen rather than
                              under it. */}
                                          <StatusBanner />
                                        </UpdateGate>
                                        {/* Topmost of all: the launch field, painting over
                                  the whole app until it fades itself out. Native
                                  only; renders nothing on web. */}
                                        <AnimatedSplash />
                                      </DialogProvider>
                                    </ToastProvider>
                                  </ThemedRoot>
                                </RecentCountProvider>
                              </PromptQueueProvider>
                            </TourProvider>
                          </ReducedMotionProvider>
                        </ThemePreferenceProvider>
                      </StoreUpdateProvider>
                    </AppStatusProvider>
                  </SyncNetworkProvider>
                </LockProvider>
              </SyncProvider>
            </AuthProvider>
          </QueryClientProvider>
        </SafeAreaProvider>
      </DirectionRoot>
    </LanguageProvider>
  );
}

export default withObservability(RootLayout);

/**
 * Bridges the stored scheme preference into the design system.
 *
 * `ThemeProvider` already reads the OS scheme on its own, so a null preference
 * (follow the phone) passes `undefined` and lets it — only an explicit light or
 * dark choice forces its hand.
 */
function ThemedRoot({ children }: { children: React.ReactNode }) {
  const { preference } = useThemePreference();
  return (
    <ThemeProvider forceScheme={preference ?? undefined}>
      {/* Inside the theme so the recover screen is themed, and around the whole
          app below it so a render error on any screen lands here instead of on a
          blank root. */}
      <ErrorBoundary>{children}</ErrorBoundary>
    </ThemeProvider>
  );
}

/**
 * The status bar's icons, following the scheme actually in force — light icons
 * on the dark canvas, dark on the light. `style="auto"` reads the OS instead,
 * so an overridden theme would leave it inverted against its own background.
 */
function ThemedStatusBar() {
  const theme = useTheme();
  return <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />;
}

/**
 * Sends a tapped notification where it points.
 *
 * Inside the navigation tree rather than at module scope, because a deep link
 * fired before the router exists goes nowhere and takes the tap with it.
 */
const firstTime = createOnceGate(AsyncStorage);

function PushRouting() {
  const router = useRouter();
  const { session } = useAuth();
  const signedIn = useRef(false);
  useEffect(() => {
    signedIn.current = Boolean(session);
  }, [session]);
  const pathname = usePathname();

  // A link the OS delivered arrives as a one-screen stack; give it its parents.
  useEffect(() => {
    const target = takeExternalLink(pathname);
    if (!target) return;
    if (signedIn.current) openDeepLink(router, target);
    else void queueDeepLink(AsyncStorage, target);
  }, [pathname, router]);

  // A tap made while signed out waits here; open it once there is a session.
  useEffect(() => {
    if (!session) return;
    void takeQueuedDeepLink(AsyncStorage).then((path) => {
      if (path) openDeepLink(router, path);
    });
  }, [session, router]);

  useEffect(() => {
    // expo-notifications has no web implementation, and reaching into it there
    // throws rather than no-opping — which takes the whole app down on the
    // platform this repo uses for visual checks.
    if (!pushSupported) return;

    void ensureAndroidChannel();

    // One gate for both paths: the cold-start "last response" survives root
    // remounts, so without it the same tap re-navigated every time.
    const handle = async (response: Notifications.NotificationResponse) => {
      // A "rent recorded" push means mail is waiting in the couple mailbox; fetch it now.
      if (signedIn.current) void syncE2ee();
      const planData = response.notification.request.content.data as
        { key?: unknown; ownerId?: unknown; fireAt?: unknown } | undefined;
      if (planData?.key === PLAN_KEY) {
        void recordPlanOpened(String(planData.ownerId ?? ''), Number(planData.fireAt));
      }
      const target = routeForNotification(response);
      const route = target && !COMPANIES_ENABLED && isCompanyRoute(target) ? '/' : target;
      if (!route || !(await firstTime(response.notification.request.identifier))) return;
      if (signedIn.current) openDeepLink(router, route);
      else await queueDeepLink(AsyncStorage, route);
      void Notifications.clearLastNotificationResponseAsync?.().catch(() => {});
    };

    void Notifications.getLastNotificationResponseAsync()
      .then((response) => response && handle(response))
      .catch(() => {});

    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      void handle(response);
    });
    return () => subscription.remove();
  }, [router]);

  return null;
}

/**
 * Holds the whole app behind biometrics when the user has asked for it.
 *
 * Deliberately the same shape as the welcome — coloured sweep, wordmark, one
 * button, version at the foot. Somebody meeting this screen is looking at a
 * phone that will not open, and the fastest way to say "this is still your app,
 * nothing has gone wrong" is for it to look like the app.
 */
function LockGate({ children }: { children: React.ReactNode }) {
  const { enabled } = useLock();
  const [appState, setAppState] = useState(AppState.currentState);
  useEffect(() => {
    const sub = AppState.addEventListener('change', setAppState);
    return () => sub.remove();
  }, []);
  return (
    <>
      <LockScreenGate>{children}</LockScreenGate>
      {/* Opaque cover so the app switcher / recents never snapshots the ledger. */}
      {enabled && appState !== 'active' ? <SplashField /> : null}
    </>
  );
}

function LockScreenGate({ children }: { children: React.ReactNode }) {
  const { locked, ready, unlock } = useLock();
  const theme = useTheme();
  const { t } = useStrings();
  const { height: screenHeight } = useWindowDimensions();
  const { session } = useAuth();
  const lockedOwner = session?.user.id ?? null;

  // Warm what the navigator reads on mount while the lock screen is up, so the
  // first frame after unlock needs no spinner. Reads only; nothing is shown.
  useEffect(() => {
    void readInitialUrl();
    if (locked && lockedOwner) void onboardingSeen(lockedOwner);
  }, [locked, lockedOwner]);

  // The first biometric prompt of each lock episode. Until it has failed or been
  // cancelled the brand splash field stays up, so Face ID never sits over a
  // different-looking screen.
  const [tried, setTried] = useState(false);
  const unlockRef = useRef(unlock);
  useEffect(() => {
    unlockRef.current = unlock;
  }, [unlock]);
  // Next lock episode starts fresh (adjusted in render, as LockProvider does).
  if (!locked && tried) setTried(false);
  useEffect(() => {
    if (!locked) return;
    let live = true;
    void unlockRef.current().finally(() => {
      if (live) setTried(true);
    });
    // A biometric call that never settles must not leave someone on the splash forever.
    const giveUp = setTimeout(() => {
      if (live) setTried(true);
    }, 10_000);
    return () => {
      live = false;
      clearTimeout(giveUp);
    };
  }, [locked]);

  const view = lockGateView({ ready, locked, tried });

  // The lock screen is a real screen: the launch splash may hand over to it,
  // but only once the prompt has failed (a success goes straight to the app).
  useEffect(() => {
    if (view === 'lock') markLaunchReady();
  }, [view]);

  // Nothing of the app is drawn until we know whether it is locked: an unlocked
  // frame of a signed-in cold start is exactly the leak the lock exists to
  // prevent. But not nothing at all: an empty root is the window's black, and on
  // a slow start the launch field had faded before this knew, so a black box sat
  // between the two blue screens. The brand field shows no data and is the same
  // flat colour as the launch field, so the hand-over is seamless.
  if (view === 'blank' || view === 'brand') return <SplashField />;
  if (view === 'app') return <>{children}</>;

  return (
    <View style={{ flex: 1, backgroundColor: theme.color.bg }}>
      <CurvedPanel height={Math.min(screenHeight * 0.46, 420)}>
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            gap: theme.spacing.sm,
          }}
        >
          <Text
            style={{ fontSize: 56, lineHeight: 72, fontWeight: '700', color: theme.color.onBrand }}
          >
            {t.common.appName}
          </Text>
          <Ionicons name="lock-closed" size={iconSize.xl} color={theme.color.onBrand} />
        </View>
      </CurvedPanel>

      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          paddingHorizontal: theme.spacing.xxxl,
          gap: theme.spacing.lg,
        }}
      >
        <Text variant="display" align="center">
          {t.extras.lockedTitle}
        </Text>
        <Text variant="body" tone="muted" align="center">
          {t.extras.lockedBody}
        </Text>
        <View style={{ paddingTop: theme.spacing.md }}>
          <Button label={t.extras.unlock} size="lg" fullWidth onPress={() => void unlock()} />
        </View>
      </View>

      <Text
        variant="micro"
        tone="faint"
        align="center"
        style={{ paddingBottom: theme.spacing.xxxl }}
      >
        {t.common.appName} {Constants.expoConfig?.version ?? ''}
      </Text>
    </View>
  );
}

/**
 * Sends signed-out users to the welcome screen, and back once they are in.
 *
 * Two mechanisms, deliberately: the `Stack.Protected` groups in the tree below
 * are what make the doors *unreachable* — they take the history with them when
 * the session flips — while the effect here is the redirect for routes that are
 * not listed on the stack at all (expo-router auto-includes every file), so a
 * deep link to one of those cannot park a signed-out person inside the app.
 */
function AuthGate() {
  const { session, loading } = useAuth();
  const segments = useSegments();
  useScreenViews();
  const router = useRouter();
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  // The paywall sells Pro through RevenueCat. Its route exists only
  // where the `paywall` flag turns it on AND the build carries a RevenueCat
  // key — a build with no key has nothing to sell, so a deep link cannot reach
  // a screen that could only fail.
  const paywallFlag = useFlagEnabled('paywall');
  const paywallEnabled = paywallFlag && purchasesAvailable();
  // Kill switch for the iCloud backup provider: flag row on = off.
  const icloudOff = useFlagEnabled('icloud_backup_off');
  setICloudKilled(icloudOff);

  // Cloud voice, ads and the server's plan (scan limits, the plan badge) depend on
  // the subscription, and both answers are cached for minutes. When RevenueCat
  // reports a different plan (buy, restore, lapse), re-ask now and once more
  // shortly after: the server learns of the change through the webhook, which
  // can land after the app does.
  const queryClient = useQueryClient();
  const { tier } = useCustomerTier();
  const lastTier = useRef(tier);
  useEffect(() => {
    if (lastTier.current === tier) return;
    lastTier.current = tier;
    const refresh = () => {
      for (const queryKey of PLAN_CHANGE_QUERY_KEYS) {
        void queryClient.invalidateQueries({ queryKey });
      }
    };
    refresh();
    const timer = setTimeout(refresh, 5000);
    return () => clearTimeout(timer);
  }, [tier, queryClient]);

  // Every forward screen slides in from the leading edge — one consistent
  // motion across the whole app (right in LTR, left in RTL). The only screens
  // that opt out are the auth and tab roots below, which replace the whole tree
  // and mark themselves `animation: 'none'`. Screens that once rose as bottom
  // modals now slide too, so navigation reads the same everywhere.
  //
  // The iOS-style variant, not the plain slide: the incoming page comes in from
  // the leading edge over the *outgoing* one, which parallaxes a shorter way the
  // other direction under a hairline shadow rather than travelling the full width
  // in lockstep. That is the two-layers-moving-at-different-rates feel of the
  // WhatsApp push the design is matched to — the old screen holding behind while
  // the new one arrives — and it stays on the UI thread, so it costs nothing over
  // the bare slide. The edge still follows the writing direction (Arabic pushes
  // from the left), so it never slides the wrong way.
  const push = reduceMotion
    ? ('none' as const)
    : I18nManager.isRTL
      ? ('ios_from_left' as const)
      : ('ios_from_right' as const);
  // A normal forward page: a plain horizontal translate (and back out the way it
  // came) rather than rising like a modal — the "went to a page", not "on top of"
  // feel. A bare translate is the cheapest native transition on the UI thread, so
  // it stays smooth where the platform 'default' (which drags an elevation/shadow
  // across) can stutter in a dev build. The edge follows the writing direction —
  // from the right in LTR, from the left in RTL (Arabic) — so it never slides the
  // wrong way.
  const slide = {
    animation: push,
  };
  // A household bar switch (`nav=tab`) cuts like every other tab; plain pushes keep the default.
  const tabCut = ({ route }: { route: { params?: object } }) =>
    (route.params as { nav?: string } | undefined)?.nav === 'tab'
      ? { animation: 'none' as const }
      : {};

  // Which routes go with which session — the same lists the `Stack.Protected`
  // groups below are built from, kept in `lib/routeAccess` so the guard and this
  // redirect cannot drift apart.
  const signedIn = Boolean(session);

  // The link that launched the app, read once. On a cold start the router has
  // no route until the navigator mounts (`segments` is `[]`), and without this
  // the guard sent a signed-out invite link to /welcome before it was applied.
  // Memoised at module scope (`lib/initialUrl`): this component remounts after
  // every unlock, and re-reading would put the spinner back.
  const [initialUrl, setInitialUrl] = useState(knownInitialUrl);
  useEffect(() => {
    if (initialUrl !== undefined) return;
    let cancelled = false;
    void readInitialUrl().then(() => {
      if (!cancelled) setInitialUrl(knownInitialUrl());
    });
    return () => {
      cancelled = true;
    };
  }, [initialUrl]);

  const decision = decideAuthRedirect({
    segments: segments as string[],
    loading,
    signedIn,
    dev: __DEV__,
    flags: { paywall: paywallEnabled },
    initialUrl,
  });

  /**
   * The route we are on disagrees with the session we have (or the launch link
   * is still being read), so the app tree must not mount yet. The Stack's
   * default route is `(tabs)` — the dashboard — so rendering it for the frame
   * before the redirect lands is the flash of the dashboard a signed-out person
   * sees on a cold start.
   */
  const needsRedirect = decision !== 'stay' && !loading;

  useEffect(() => {
    if (decision === 'welcome') router.replace('/welcome');
    else if (decision === 'home') router.replace('/');
  }, [decision, router]);

  // The intro tour comes *after* sign-in, not in front of it: the first launch
  // of an account shows the three cards once, over the app, then never again.
  // Asked per account rather than per phone — the flag used to be one
  // device-wide key, so the first person to finish the tour on a handset
  // silently cancelled it for every account that signed in there afterwards
  // (see `lib/onboardingSeen`).
  //
  // The answer is stored *with the account it is about*, the way the profile is,
  // rather than as a bare boolean that a change of account has to reset: an
  // answer left behind by whoever was signed in before must not decide this
  // person's tour, and clearing it from the effect body is a cascading render.
  // So `tourSeen` is derived — `null` until storage has answered for the current
  // account, which neither flashes the tour at a returning one nor holds a
  // first-timer at a blank screen.
  const ownerId = session?.user.id ?? null;
  const [tourAnswer, setTourAnswer] = useState<{ owner: string; seen: boolean } | null>(() => {
    const seen = ownerId ? knownOnboardingSeen(ownerId) : undefined;
    return ownerId && seen !== undefined ? { owner: ownerId, seen } : null;
  });
  useEffect(() => {
    if (!ownerId) return;
    let cancelled = false;
    // Never rejects — a phone whose storage refuses to answer reports "seen"
    // rather than trapping somebody behind an intro they cannot dismiss.
    void onboardingSeen(ownerId).then((seen) => {
      if (!cancelled) setTourAnswer({ owner: ownerId, seen });
    });
    return () => {
      cancelled = true;
    };
  }, [ownerId]);
  const tourSeen = tourAnswer && tourAnswer.owner === ownerId ? tourAnswer.seen : null;

  // A brand-new account meets the first-run flow (`/start`) instead of the three
  // cards; everyone else keeps the cards and is marked as not needing it.
  const flowSeen = useFirstRunSeen(ownerId);
  const groups = useGroups();
  // A new phone holds no groups until the first sync lands; an existing account
  // must not be read as brand new in that window.
  const { hasSynced } = useSync();
  const here = usePathname();
  useEffect(() => {
    if (ownerId) void firstRunSeen(ownerId);
  }, [ownerId]);
  const flow = decideFirstRun({
    seen: flowSeen,
    introSeen: tourSeen,
    groupsReady: !groups.isLoading && hasSynced,
    groupCount: groups.data.filter((g) => !isDemoGroupId(g.id)).length,
  });
  const [firstRunTimedOutOwner, setFirstRunTimedOutOwner] = useState<string | null>(null);
  useEffect(() => {
    if (!ownerId || flow !== 'wait') return undefined;
    const timer = setTimeout(() => setFirstRunTimedOutOwner(ownerId), FIRST_RUN_WAIT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [ownerId, flow]);
  const firstRunWaitTimedOut = firstRunTimedOutOwner === ownerId;
  const displayFlow = firstRunDisplayDecision(flow, firstRunWaitTimedOut);
  useEffect(() => {
    if (!ownerId) return;
    if (flow === 'mark-existing') void rememberFirstRunSeen(ownerId);
    // Once per account: `start` marks the account seen when it ends.
    // Somebody who arrived through an invite goes to that group, not the questions.
    // Somebody arriving through an invite (link waiting, or already on the join
    // screen) goes to that group; joining it marks them existing.
    if (shouldRouteToFirstRun(flow, here))
      void pendingInvite.has().then((invited) => !invited && router.replace('/start'));
  }, [flow, here, ownerId, router]);
  const showIntro = shouldShowIntro({
    signedIn: Boolean(session && ownerId),
    introSeen: tourSeen,
    flow: displayFlow,
    path: here,
  });
  // Home is mounted under the intro and the setup flow; the tour must not start
  // behind (or over) either.
  const gateUp = firstRunGateUp({
    showIntro,
    signedIn: Boolean(session && ownerId),
    flow: displayFlow,
  });
  useEffect(() => {
    setOverlayBusy('intro', gateUp);
    return () => setOverlayBusy('intro', false);
  }, [gateUp]);

  // AuthGate is the one place every signed-in person passes: ask once the intro/setup flow is
  // done and a real screen is showing, after the first frame has settled.
  const askPermissionsNow = Boolean(session && ownerId) && !loading && !needsRedirect && !gateUp;
  useEffect(() => {
    if (!askPermissionsNow) return;
    const task = InteractionManager.runAfterInteractions(() => void askFirstRunPermissions());
    return () => task.cancel();
  }, [askPermissionsNow]);

  // Past the spinners below means a real screen — the intro or the app — is
  // what renders, so the launch splash may lift onto it. Until then it holds,
  // which is what keeps that spinner off a cold start.
  const showingScreen =
    !loading &&
    !needsRedirect &&
    !(session && ownerId && (tourSeen === null || displayFlow === 'wait'));
  useEffect(() => {
    if (!loading) startupMark('authRestored');
    if (showingScreen) markLaunchReady();
  }, [loading, showingScreen]);

  if (loading || needsRedirect) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.color.bg }}>
        <HomeSkeleton />
      </View>
    );
  }

  // Keep the navigator mounted beneath the intro: replacing it on dismissal
  // races Android Fabric's native view teardown with the new Stack's mount.

  return (
    <View style={{ flex: 1 }}>
      {/* Renders nothing: it routes a tap on one of the menu's three entries.
          Here rather than higher up so a shortcut is never acted on while the
          app is locked or the intro is still running — there is nowhere to send
          somebody yet. The menu itself is published above every gate. */}
      {!showIntro && <QuickShortcutRouting />}
      {/* Same place, same reason: a widget-heard sentence the router never showed
          (lock, intro, sign-in, or a remount at Home) is re-opened here, never lost. */}
      {!showIntro && <PendingLinkReplay />}
      <Stack
        screenOptions={{
          headerShown: false,
          // Paint the app background on the sliding card. A transparent card
          // lets the bare window (white) show through mid-transition, which
          // read as a white flash while a screen slid in. The heroes still
          // paint their own gradient over this, so nothing else changes.
          contentStyle: { backgroundColor: theme.color.bg },
          animation: push,
          animationDuration: reduceMotion ? 0 : NAV_TRANSITION_MS,
          gestureEnabled: true,
        }}
      >
        {/* The doors, and only the doors.
              `Stack.Protected` is not decoration here: when a guard flips from
              true to false, expo-router *removes every history entry* for the
              screens inside it. That is the whole fix for "sign in, land on the
              dashboard, press Android back, and the login screen comes back" —
              a `replace` only swaps the top of the stack, so `welcome` (and
              anything pushed from it) stayed underneath as a back target. With
              the group guarded, a session appearing erases those entries and
              back from the dashboard leaves the app, which is what every other
              app on the phone does.
              It cuts the other way too: signing out drops the whole signed-in
              history, so back cannot walk into a screen the account no longer
              owns.
              This group must stay FIRST — a signed-out person on a guarded app
              screen falls back to the first screen still available, and that
              should be `welcome`. */}
        <Stack.Protected guard={!session}>
          {/* Signing in and out replaces the whole tree; sliding it would suggest a
            place to go back to, and there is not one. */}
          <Stack.Screen name="welcome" options={{ animation: 'none' }} />
          {/* From the door, sign-in cross-fades rather than cutting: the two
              share the terrace, the friends and the wordmark, so a fade reads
              as the door opening onto the card. A slide would drag the whole
              picture sideways. (Arriving here after signing out it fades the
              same way, which suggests no place to go back to.) */}
          <Stack.Screen
            name="sign-in"
            options={{
              animation: reduceMotion ? 'none' : 'fade',
              animationDuration: reduceMotion ? 0 : 260,
            }}
          />
          {/* The sign-up page slides in from the login screen and back out, so it
              keeps a normal push — unlike sign-in, which replaces the whole tree. */}
          <Stack.Screen name="sign-up" />
          <Stack.Screen name="phone" />
          <Stack.Screen name="verify-email" />
        </Stack.Protected>
        {/* Everything behind the door. Guarded for the mirror-image reason:
              signing out erases this history, so back cannot re-enter a screen
              belonging to the account that just left. */}
        <Stack.Protected guard={Boolean(session)}>
          <Stack.Screen name="(tabs)" options={{ animation: 'none' }} />
          {/* Settings. A screen on this stack, not a fifth member of the tab
              group it used to live in: it is reached by a push (the header
              avatar, the overflow menu), never by the bottom bar, and inside
              the tab navigator it inherited that navigator's instant switch —
              so it appeared in one frame while every other pushed screen slid.
              Here it pushes like the rest, and back pops back to where it was
              opened from. */}
          <Stack.Screen name="profile" options={slide} />
          <Stack.Screen name="link-requests" options={slide} />
          <Stack.Screen name="companies" options={slide} />
          <Stack.Screen name="new-group" options={slide} />
          <Stack.Screen name="start" options={{ animation: 'none', gestureEnabled: false }} />
          <Stack.Screen name="new-company" options={slide} />
          <Stack.Screen name="clone-group" options={slide} />
          {/* The paywall is an unwired placeholder, so it stays unreachable
                until its flag is on — a nested guard rather than a conditional,
                because a `null` child is not a screen and the navigator warns
                about one. */}
          <Stack.Protected guard={paywallEnabled}>
            <Stack.Screen name="paywall" options={slide} />
          </Stack.Protected>
          <Stack.Screen name="capture" options={slide} />
          {/* The Review tab lives at `(tabs)/captures.tsx` and resolves at
              `/captures`; these two are pushed on top of it, so a `captures/`
              folder beside the tab group is exactly right and collides with
              nothing. */}
          <Stack.Screen name="captures/paste" options={slide} />
          <Stack.Screen name="captures/statement" options={slide} />
          <Stack.Screen name="captures/messages" options={slide} />
          {/* Activity, out of the tab group and onto this stack — the mirror
              image of the move `captures` made the other way (see
              `(tabs)/_layout.tsx`). It is reached from the dashboard hero now,
              not the bar, so it pushes and slides like `profile` and `groups`
              rather than cutting instantly the way a tab switch does. */}
          <Stack.Screen name="activity" options={slide} />
          <Stack.Screen name="actions" options={slide} />
          <Stack.Screen name="groups" options={slide} />
          <Stack.Screen
            name="group/[id]/index"
            options={({ route }) => {
              // `nav` is set by the company bar: a tab switch cuts, a Back-replace pops.
              const nav = (route.params as { nav?: string } | undefined)?.nav;
              // Bar switches cut, like every other tab: a fade here cross-faded Home against its siblings.
              if (nav === 'launch' || nav === 'tab') return { animation: 'none' };
              if (nav === 'back') return { animation: push, animationTypeForReplace: 'pop' };
              return slide;
            }}
          />
          <Stack.Screen name="group/[id]/add-expense" options={slide} />
          <Stack.Screen name="group/[id]/settle" options={slide} />
          <Stack.Screen name="group/[id]/simplify" />
          <Stack.Screen name="group/[id]/budget" />
          <Stack.Screen name="group/[id]/settings" />
          <Stack.Screen name="group/[id]/members" />
          <Stack.Screen name="group/[id]/money" options={tabCut} />
          <Stack.Screen name="group/[id]/member/[memberId]" />
          <Stack.Screen name="group/[id]/dependent/[dependentId]" />
          <Stack.Screen
            name="group/[id]/departed/[memberId]"
            options={{
              presentation: 'transparentModal',
              animation: 'none',
              contentStyle: { backgroundColor: 'transparent' },
            }}
          />
          <Stack.Screen name="group/[id]/expense/[expenseId]" options={slide} />
          <Stack.Screen name="group/[id]/photo-viewer" options={slide} />
          <Stack.Screen name="group/[id]/invite" options={slide} />
          <Stack.Screen name="group/[id]/itemize" options={slide} />
          <Stack.Screen name="group/[id]/export" options={slide} />
          <Stack.Screen name="group/[id]/import" options={slide} />
          <Stack.Screen name="group/[id]/insights" options={tabCut} />
          <Stack.Screen name="group/[id]/month" />
          <Stack.Screen name="group/[id]/pending" />
          <Stack.Screen name="group/[id]/plan" />
          <Stack.Screen name="group/[id]/recurring" />
          <Stack.Screen name="group/[id]/recurring-edit" />
          <Stack.Screen name="group/[id]/calendar" />
          <Stack.Screen name="group/[id]/bigbills" />
          <Stack.Screen name="group/[id]/company-entry" />
          <Stack.Screen name="group/[id]/company-statement" />
          <Stack.Screen name="group/[id]/company-wages" />
          <Stack.Screen name="group/[id]/company-attendance" />
          <Stack.Screen name="group/[id]/company-calendar" />
          <Stack.Screen name="group/[id]/company-upcoming" />
          <Stack.Screen name="group/[id]/company-work" />
          <Stack.Screen name="group/[id]/company-team" options={{ animation: 'none' }} />
          <Stack.Screen name="group/[id]/company-people" options={{ animation: 'none' }} />
          <Stack.Screen name="group/[id]/company-pending" options={{ animation: 'none' }} />
          <Stack.Screen name="group/[id]/company-payments" options={{ animation: 'none' }} />
          <Stack.Screen name="group/[id]/company-vendors" options={{ animation: 'none' }} />
          <Stack.Screen name="group/[id]/company-more" options={{ animation: 'none' }} />
          <Stack.Screen name="group/[id]/company-clients" options={{ animation: 'none' }} />
          <Stack.Screen name="group/[id]/company-client" />
          <Stack.Screen name="group/[id]/company-client-add" />
          <Stack.Screen name="group/[id]/company-inquiry" />
          <Stack.Screen name="group/[id]/company-followups" />
          <Stack.Screen name="group/[id]/company-budgets" />
          <Stack.Screen name="group/[id]/company-departments" />
          <Stack.Screen name="group/[id]/company-entry-view" />
          <Stack.Screen name="group/[id]/recap" />
          <Stack.Screen name="receipt/[id]" options={slide} />
          <Stack.Screen name="friends/add-person" />
          <Stack.Screen name="friends/contacts" />
          <Stack.Screen name="friends/merge" />
          <Stack.Screen name="friends/person/[key]" />
          <Stack.Screen name="friends/person/[key]/settle" />
          <Stack.Screen name="contact-picker" options={slide} />
          <Stack.Screen name="country" options={slide} />
          <Stack.Screen name="scan" options={slide} />
          <Stack.Screen name="personal/spending" options={{ animation: 'none' }} />
          <Stack.Screen name="personal/ask" options={slide} />
          <Stack.Screen name="ask/results" options={slide} />
          <Stack.Screen name="personal/transactions" options={{ animation: 'none' }} />
          <Stack.Screen name="personal/entry" options={slide} />
          {/* Plan's three tabs (Recurring | Budgets | Loans) swap in place, no slide. */}
          <Stack.Screen name="personal/recurring" options={{ animation: 'none' }} />
          <Stack.Screen name="personal/accounts" options={{ animation: 'none' }} />
          <Stack.Screen name="personal/loans" options={{ animation: 'none' }} />
          <Stack.Screen name="personal/calendar" />
          <Stack.Screen name="personal/bigbills" />
          <Stack.Screen name="personal/subscriptions" />
          <Stack.Screen name="personal/forecast" />
          <Stack.Screen name="settings/forecast-preview" />
          <Stack.Screen name="settings/reminders-preview" />
          <Stack.Screen name="reminders/index" />
          <Stack.Screen name="reminders/new" />
          <Stack.Screen name="personal/budgets" options={{ animation: 'none' }} />
          <Stack.Screen name="personal/setup" options={slide} />
          <Stack.Screen name="personal/import-money-manager" />
          <Stack.Screen name="personal/import-spreadsheet" />
          <Stack.Screen name="personal/import" />
          <Stack.Screen name="personal/source/[id]" />
          <Stack.Screen name="settings/notifications" />
          <Stack.Screen name="settings/data" />
          <Stack.Screen name="settings/export" />
          <Stack.Screen name="settings/import" />
          <Stack.Screen name="settings/lock" />
          <Stack.Screen name="settings/devices" />
          <Stack.Screen name="settings/connected-apps" />
          <Stack.Screen name="settings/voice-recorder" />
          <Stack.Screen name="settings/recent" />
          <Stack.Screen name="settings/sync" />
          <Stack.Screen name="settings/backup" />
          <Stack.Screen name="settings/phones" />
          <Stack.Screen name="settings/archived" />
          <Stack.Screen name="settings/blocked" />
          <Stack.Screen name="settings/scene" />
          <Stack.Screen name="settings/storage" />
          <Stack.Screen name="settings/theme" />
          <Stack.Screen name="settings/dollar" />
          <Stack.Screen name="settings/categories" />
          <Stack.Screen name="settings/language" />
          <Stack.Screen name="settings/packs" />
          <Stack.Screen name="settings/packs/[slug]" />
          <Stack.Screen name="settings/paying" />
          <Stack.Screen name="settings/upgrade" />
          <Stack.Screen name="settings/purchases" />
          <Stack.Screen name="settings/redeem" />
          <Stack.Screen name="settings/invite" />
          <Stack.Screen name="settings/account" />
          <Stack.Screen name="settings/feedback" />
          <Stack.Screen name="settings/delete-account" />
          {/* The drafts inbox is a tab-navigator destination now (see
              `(tabs)/captures.tsx`), so it is no longer a screen on this root
              stack — a tap on it from anywhere is an instant tab swap rather
              than a push that re-reveals and thaws the whole tab tree. */}
          <Stack.Screen name="voice" options={slide} />
        </Stack.Protected>
        {/* Reachable with or without a session, so they belong to neither
              group: the language picker is offered on the welcome screen, and
              `join`/`settings/privacy` are opened from links and policy lines
              that may arrive before anybody has an account. They sit last on
              purpose — a guard flipping falls back to the first screen still
              available, and that should be `welcome` signed out and the tabs
              signed in, never the language picker. */}
        <Stack.Screen name="language" />
        <Stack.Screen name="join" />
        <Stack.Screen name="r/[code]" />
        <Stack.Screen name="settings/privacy" />
        <Stack.Screen name="settings/network-activity" />
        <Stack.Screen name="settings/licenses" />
        {/* Dev-only screen, and deliberately still reachable after sign-out so
              the e2e suite can prove private local state was removed. */}
        <Stack.Protected guard={__DEV__}>
          <Stack.Screen name="dev/local-privacy" />
        </Stack.Protected>
      </Stack>
      {/* One bar over the whole stack, so every screen keeps it — it hides
          itself on the modals and the camera. */}
      <AppTabBar />
      {/* A slim upload/download progress bar across the very top, over every
          screen — behind the `upload_progress` flag, so it renders nothing until
          the flag is on. */}
      <TransferProgressBar />
      {/* Covers Home while the first-run decision settles; the intro cards no longer show here. */}
      <SkeletonCover
        covering={
          (showIntro && !!ownerId) ||
          (displayFlow === 'show' && segments[0] !== 'start' && !isInviteRoute(here))
        }
      />
    </View>
  );
}
