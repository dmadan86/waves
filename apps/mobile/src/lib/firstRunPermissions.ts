/**
 * First launch after install (or after the OTA that added this): ask for
 * notifications, then the microphone, with the plain system prompts. The
 * contextual asks elsewhere stay for anyone who says "not now".
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { ensureMicPermission } from '@/lib/micPermission';
import type { PermissionState } from '@/lib/permissionFlow';
import { enablePush, pushPermissionDetail, PushPermission } from '@/lib/push';

const KEY = 'firstRunPermissions:done';
const NO_MIC: PermissionState = { granted: true, canAskAgain: false };

/** Pure: ask only for what is still undecided (not granted, and the system will still show its dialog). */
export function permissionsToAsk(
  notifications: { permission: PushPermission; canAskAgain: boolean },
  mic: PermissionState,
): { notifications: boolean; mic: boolean } {
  return {
    notifications: notifications.permission !== PushPermission.Granted && notifications.canAskAgain,
    mic: !mic.granted && mic.canAskAgain,
  };
}

/** Never throws; every failure just leaves the flag done so nobody is asked twice. */
export async function askFirstRunPermissions(): Promise<void> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
  try {
    if (await AsyncStorage.getItem(KEY)) return;
    await AsyncStorage.setItem(KEY, '1');
    // Absent in Expo Go; then there is simply no mic to ask for.
    let speech: typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule | null = null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      speech = require('expo-speech-recognition').ExpoSpeechRecognitionModule;
    } catch {
      speech = null;
    }
    const notifications = await pushPermissionDetail();
    const mic = speech ? await speech.getPermissionsAsync().catch(() => NO_MIC) : NO_MIC;
    const ask = permissionsToAsk(notifications, mic);
    // enablePush(true) = system prompt, no explainer, and registers the token on a grant.
    if (ask.notifications) await enablePush(true);
    if (ask.mic && speech) await ensureMicPermission(speech, true, false);
  } catch {
    // The flag is already set.
  }
}
