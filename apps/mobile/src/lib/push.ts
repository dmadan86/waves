/**
 * Registering this device to be tapped on the shoulder.
 *
 * Two decisions worth stating, because both are easy to get wrong in a way
 * nobody notices:
 *
 * **Permission is never asked for on launch.** A money app that opens with
 * "Waves would like to send you notifications" gets denied, and on iOS a denial
 * is close to permanent — the only way back is Settings, which nobody visits.
 * So the prompt happens when somebody turns notifications on, having read what
 * they are for. If permission is already granted the token is refreshed
 * silently, because that costs nothing and a stale token is a person who
 * quietly stops hearing from us.
 *
 * **Signing out revokes the token rather than deleting the row.** The same
 * token coming back later is the same device, and the row is the evidence of
 * that.
 *
 * **Nothing here throws.** Asking for a token is a network call into FCM (on
 * Android) or APNs (on iOS) by way of Expo, and it rejects for reasons that
 * have nothing to do with the person holding the phone: no
 * `google-services.json` in this build, a Firebase project with the wrong
 * package name, an aeroplane. `refreshPushToken` is called with `void` on
 * every sign-in, so a rejection there is an unhandled one at launch. The
 * failures come back as a reason instead, and the notifications screen says
 * which one it was.
 */

import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { randomUUID } from 'expo-crypto';
// Named alongside the namespace, and not for style. expo-notifications 58 ships
// SWC-transpiled output whose `export *` chain eslint-plugin-import cannot
// follow, so `Notifications.AndroidImportance` — which TypeScript resolves and
// which is a real runtime value in the shipped `.js` — is reported as missing
// from the namespace. A direct named import is the same binding by a route the
// linter can see, which beats turning the rule off over a false positive.
import { AndroidImportance } from 'expo-notifications';
import { Linking, Platform } from 'react-native';

import { stripResumeParam } from '@/lib/resumeParam';
import { ensurePermission } from '@/lib/permissionFlow';

import { backend } from './backend';

/**
 * Whether this platform has push at all.
 *
 * expo-notifications has no web implementation: calling into it there throws
 * "not available on web, are you sure you've linked all the native
 * dependencies", which takes the whole app down rather than degrading. Web is
 * how this repo does visual checks, so an unguarded call is a blank screen
 * every time somebody looks at it.
 */
export const pushSupported = Platform.OS === 'ios' || Platform.OS === 'android';

/** Android delivers silently without a channel, which looks exactly like a bug. */
export async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('default', {
    name: 'Waves',
    importance: AndroidImportance.DEFAULT,
    vibrationPattern: [0, 200, 100, 200],
    lightColor: '#378FE9',
  });
}

/**
 * This install's push secret: proof, to `waves_register_push_token`, that the
 * caller is holding the device the token belongs to.
 *
 * A token string alone could be replayed from anywhere by someone who once had
 * the device. The secret is minted once per install, kept in the keystore, and
 * — unlike `deviceId()` — never cleared on sign-out and never sent anywhere
 * else, so the next person to sign in on this install presents the same value
 * and a former user elsewhere cannot. Null when the keystore will not answer;
 * the server then only lets the caller register a token that is theirs already.
 */
const INSTALL_SECRET_KEY = 'waves.push.installSecret';

async function installSecret(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  try {
    const existing = await SecureStore.getItemAsync(INSTALL_SECRET_KEY);
    if (existing) return existing;
    const fresh = `${randomUUID()}${randomUUID()}`.replace(/-/g, '');
    await SecureStore.setItemAsync(INSTALL_SECRET_KEY, fresh);
    return fresh;
  } catch {
    return null;
  }
}

function projectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? null;
}

export enum PushPermission {
  Granted = 'granted',
  Denied = 'denied',
  Undetermined = 'undetermined',
}

export async function pushPermission(): Promise<PushPermission> {
  if (!pushSupported || (Platform.OS === 'ios' && !Device.isDevice)) return PushPermission.Denied;
  const { status } = await Notifications.getPermissionsAsync();
  return status === 'granted'
    ? PushPermission.Granted
    : status === 'undetermined'
      ? PushPermission.Undetermined
      : PushPermission.Denied;
}

/**
 * `pushPermission` plus whether the system will still show its dialog. Android
 * stops showing it after a refusal or two and iOS after the first, and asking
 * then returns `denied` instantly without anything on screen — so a button that
 * only asks looks dead. `canAskAgain` is what tells the caller to send the
 * person to the app's system settings instead.
 */
export async function pushPermissionDetail(): Promise<{
  permission: PushPermission;
  canAskAgain: boolean;
}> {
  if (!pushSupported || (Platform.OS === 'ios' && !Device.isDevice)) {
    return { permission: PushPermission.Denied, canAskAgain: false };
  }
  const { status, canAskAgain } = await Notifications.getPermissionsAsync();
  return {
    permission:
      status === 'granted'
        ? PushPermission.Granted
        : status === 'undetermined'
          ? PushPermission.Undetermined
          : PushPermission.Denied,
    canAskAgain: canAskAgain !== false,
  };
}

/**
 * Whether the phone may raise a notification *this app* schedules.
 *
 * Deliberately not `pushPermission()`, which answers a different question. That
 * one reports `denied` on a simulator, because a simulator has no push token to
 * give — true of the server's notifications and irrelevant to a local alarm,
 * which a simulator delivers perfectly well. Asking the token question about a
 * notification that needs no token would make every reminder in this app
 * untestable on a simulator for no reason.
 *
 * Never asks. This is the read the scheduler does on every pass.
 */
export async function localNotificationsAllowed(): Promise<boolean> {
  if (!pushSupported) return false;
  try {
    const { status } = await Notifications.getPermissionsAsync();
    return status === 'granted';
  } catch {
    return false;
  }
}

/**
 * The one route to the system notification dialog: our explainer first, then the
 * native ask. `explained` is for a caller that already is the explainer (the
 * soft-ask card), so the person is not asked twice.
 */
async function notificationsGranted(explained: boolean): Promise<boolean> {
  const toState = (r: { status: string; canAskAgain: boolean }) => ({
    granted: r.status === 'granted',
    canAskAgain: r.canAskAgain !== false,
  });
  const check = async () => toState(await Notifications.getPermissionsAsync());
  const request = async () => toState(await Notifications.requestPermissionsAsync());
  if (explained) {
    // The soft-ask card is the explainer; it has been closed before this runs.
    return (
      await ensurePermission('notifications', {
        check,
        request,
        explain: async () => 'continue',
      })
    ).granted;
  }
  return (
    await ensurePermission('notifications', {
      check,
      request,
      openSettings: () => Linking.openSettings(),
    })
  ).granted;
}

/**
 * Permission for a notification this device raises itself: no token, no EAS
 * project id, no FCM — a local alarm needs none of that, and `enablePush` would
 * report `not_configured` on a build that lacks them while the alarm would have
 * worked fine.
 *
 * Raises the OS dialog, so it is only ever called from a control somebody has
 * just touched having read what it is for — the same doctrine as `enablePush`
 * and `NotificationPrompt`. Never on launch, never from the scheduler: on iOS a
 * denial is close to permanent, and the one shot is not this feature's to
 * spend on somebody who has not asked for anything.
 */
export async function ensureLocalNotificationPermission(): Promise<boolean> {
  if (!pushSupported) return false;
  try {
    if (!(await notificationsGranted(false))) return false;
    // Android delivers silently without a channel, which looks exactly like a
    // bug — and the channel has to exist before anything is scheduled on it.
    await ensureAndroidChannel();
    return true;
  } catch {
    return false;
  }
}

/**
 * Why registering did not happen. Only `denied` is the person's doing; the
 * others are this app's, and telling somebody to check their phone settings
 * when the real problem is a missing Firebase key sends them somewhere that
 * cannot help them.
 */
export enum PushFailure {
  /** Web, or a simulator — neither has a push token to give. */
  Unsupported = 'unsupported',
  /** They said no, which is an answer. */
  Denied = 'denied',
  /** Nobody is signed in, so there is no profile to hang the token on. */
  NotSignedIn = 'not_signed_in',
  /** This build has no FCM/APNs credentials. Ours to fix, not theirs. */
  NotConfigured = 'not_configured',
  /** We got a token and could not store it. */
  SaveFailed = 'save_failed',
}

export type PushResult = { readonly ok: true } | { readonly ok: false; readonly why: PushFailure };

/**
 * Ask, register, and store. A refusal comes back as `denied` — an answer, not
 * an error, and the caller should treat it as one.
 */
export async function enablePush(explained = false): Promise<PushResult> {
  // A simulator has no push token to give, and web has no push at all. Failing
  // loudly here would make every development run look broken.
  if (!pushSupported || !Device.isDevice) return { ok: false, why: PushFailure.Unsupported };

  if (!(await notificationsGranted(explained))) return { ok: false, why: PushFailure.Denied };

  // Android 13+ wants the channel to exist before the token is asked for.
  await ensureAndroidChannel();
  return refreshPushToken();
}

/**
 * Store the current token if we already have permission.
 *
 * Safe to call on every launch: it is a no-op without permission, and a token
 * can change on its own (a restore, a reinstall), at which point the old one
 * silently stops working.
 */
export async function refreshPushToken(): Promise<PushResult> {
  if (!pushSupported || !Device.isDevice) return { ok: false, why: PushFailure.Unsupported };
  const { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') return { ok: false, why: PushFailure.Denied };

  const id = projectId();
  if (!id) return { ok: false, why: PushFailure.NotConfigured };

  const { data: session } = await backend.auth.getSession();
  const profileId = session.session?.user?.id;
  if (!profileId) return { ok: false, why: PushFailure.NotSignedIn };

  let token: string;
  try {
    token = (await Notifications.getExpoPushTokenAsync({ projectId: id })).data;
  } catch (caught) {
    // The usual one, on an Android build with no `google-services.json`:
    // "Default FirebaseApp is not initialized". Also a Firebase project whose
    // package name is not `app.waves.mobile`, and a device with no network.
    // None of them are anything the person can act on, and none of them are
    // worth taking the app down for.
    console.warn('push token unavailable:', (caught as Error).message);
    return { ok: false, why: PushFailure.NotConfigured };
  }

  // Through `waves_register_push_token`, not a direct upsert. A token names the
  // device, not the person: the same token comes back whoever signs in here.
  // A direct upsert under RLS let only the first account on a device own its
  // row — the next one's write was refused, it silently got no pushes, and the
  // first account's pushes kept arriving on a device someone else now holds.
  // The function hands the token to whoever is signed in now.
  const { error } = await backend.rpc('waves_register_push_token', {
    p_token: token,
    p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
    p_device_name: Device.modelName ?? null,
    p_install_secret: await installSecret(),
  });
  return error ? { ok: false, why: PushFailure.SaveFailed } : { ok: true };
}

/** On the way out. Leaves the row, so a return is recognised as a return. */
export async function revokePushToken(): Promise<void> {
  if (!pushSupported || !Device.isDevice) return;
  const id = projectId();
  if (!id) return;
  try {
    const token = (await Notifications.getExpoPushTokenAsync({ projectId: id })).data;
    await backend
      .from('push_tokens')
      .update({ revoked_at: new Date().toISOString() })
      .eq('expo_push_token', token);
  } catch {
    // Signing out must succeed whether or not this does. A token left live
    // sends notifications to a phone nobody is signed in on, which the app
    // discards — untidy, not harmful.
  }
}

/**
 * Where a tapped notification should go.
 *
 * Returned rather than navigated to, so the caller decides when the router is
 * ready — a deep link fired before the navigation tree exists goes nowhere.
 */
export function routeForNotification(response: Notifications.NotificationResponse): string | null {
  const data = response.notification.request.content.data as { url?: unknown } | undefined;
  const url = typeof data?.url === 'string' ? data.url : null;
  if (!url) return null;
  // `waves://group/<id>` → `/group/<id>`. The scheme is only there because a
  // push has to survive being handed to the operating system; in the app it is
  // noise in front of the path.
  const path = stripResumeParam(url.replace(/^waves:\/\//, '/'));
  // A forged push must not reach /join, /redeem or an absolute URL: only the
  // destinations our own senders write are routed.
  return NOTIFICATION_PATHS.some((re) => re.test(path)) ? path : null;
}

const ID = '[A-Za-z0-9-]+';
/** Every `data.url` shape the server (DB fan-out) and local reminders send. */
const NOTIFICATION_PATHS = [
  /^\/activity$/,
  /^\/captures$/,
  /^\/me$/,
  /^\/personal\/recurring$/,
  /^\/personal\/recap\?kind=(week|month)$/,
  /^\/settings\/devices$/,
  new RegExp(`^/group/${ID}(/(add-expense|company-followups|expense/${ID}))?$`),
  // A join request waiting on an admin (ghost_claim_requested), and a
  // placeholder's page — "Who is Sam?" already open after Samuel joins
  // (group_invite_accepted) or a link answered (member_link_declined).
  new RegExp(`^/group/${ID}/members$`),
  new RegExp(`^/group/${ID}/member/${ID}(\\?link=1)?$`),
  // "Not confirmed" (ghost_claim_declined): the join screen explaining how to join as yourself. Never a token.
  /^\/join\?declined=1$/,
  // Vendor pushes: the bill or payment line, or the order, the push is about.
  new RegExp(`^/group/${ID}/company-vendor-line\\?entryId=${ID}$`),
  new RegExp(`^/group/${ID}/company-vendor-order-detail\\?orderId=${ID}$`),
];
