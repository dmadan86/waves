/**
 * Home's permission reminder: which permission that matters is off, read
 * without ever asking, and the stored schedule that decides whether today is a
 * day to say so. The policy is pure, in `lib/permissionReminders`; this is the
 * reading, the storage and the tap.
 *
 * Kinds: notifications always (shared groups depend on them); location only on
 * a phone that has attached a place before; the microphone only on one that has
 * tried voice (`lib/permissionUse`). Nothing here raises a system dialog except
 * the row's own tap.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Device from 'expo-device';
import { AppState, Linking, Platform } from 'react-native';

import { loadPromptStamp, savePromptStamp } from '@/lib/homePrompts';
import { locationPermissionDetail, requestLocationPermission } from '@/lib/location';
import { ensureMicPermission } from '@/lib/micPermission';
import type { PermissionState } from '@/lib/permissionFlow';
import {
  forgetGranted,
  markActed,
  markClosed,
  markShown,
  parseReminderState,
  pickReminder,
  reminderMatters,
  REMINDER_KINDS,
  seededRandom,
  type ReminderKind,
  type ReminderPick,
  type ReminderState,
} from '@/lib/permissionReminders';
import { hasPermissionUse } from '@/lib/permissionUse';
import { localDay } from '@/lib/phonePrompt';
import { enablePush, PushPermission, pushPermissionDetail, pushSupported } from '@/lib/push';

const STAMP = 'permissions';

interface SpeechPermissions {
  getPermissionsAsync(): Promise<PermissionState>;
  requestPermissionsAsync(): Promise<PermissionState>;
}

/**
 * The speech module, only if its native half is linked: a plain property read
 * on the Expo module host first (cannot throw), then the require (the
 * native-module rule).
 */
function loadSpeech(): SpeechPermissions | null {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  const host = (globalThis as { expo?: { modules?: Record<string, unknown> } }).expo;
  if (host?.modules?.ExpoSpeechRecognition == null) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const loaded = require('expo-speech-recognition') as {
      ExpoSpeechRecognitionModule?: SpeechPermissions;
    };
    return loaded.ExpoSpeechRecognitionModule ?? null;
  } catch {
    return null;
  }
}

/** Every kind's state; `null` where this phone cannot have it at all. */
type Readings = Readonly<Record<ReminderKind, PermissionState | null>>;

async function readPermissions(): Promise<Readings> {
  const notifications = async (): Promise<PermissionState | null> => {
    // A simulator has no push to give and always reads "denied": not a reminder.
    if (!pushSupported || (Platform.OS === 'ios' && !Device.isDevice)) return null;
    const d = await pushPermissionDetail();
    return { granted: d.permission === PushPermission.Granted, canAskAgain: d.canAskAgain };
  };
  const mic = async (): Promise<PermissionState | null> => {
    const speech = loadSpeech();
    return speech ? speech.getPermissionsAsync() : null;
  };
  const [n, l, m] = await Promise.all([
    notifications().catch(() => null),
    locationPermissionDetail(),
    mic().catch(() => null),
  ]);
  return { notifications: n, location: l, mic: m };
}

export interface PermissionReminder {
  /** What Home would show today, before `pickPromptRow` weighs it against the rest. */
  readonly pick: ReminderPick | null;
  /** The row is on screen: start the gap. Idempotent for the day. */
  readonly onShown: () => void;
  /** The action: the system dialog if it will still show, else the app's settings. */
  readonly onAction: () => void;
  readonly onDismiss: () => void;
  /** Whether the action asks (true) or opens Settings (false). */
  readonly askable: boolean;
}

interface Loaded {
  readonly owner: string;
  readonly state: ReminderState;
  readonly readings: Readings;
  readonly used: { readonly usedLocation: boolean; readonly usedVoice: boolean };
}

export function usePermissionReminder(ownerId: string): PermissionReminder {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const alive = useRef(true);

  const save = useCallback(
    (next: ReminderState) => {
      setLoaded((l) => (l ? { ...l, state: next } : l));
      void savePromptStamp(STAMP, ownerId, JSON.stringify(next));
    },
    [ownerId],
  );

  const reload = useCallback(async () => {
    const [raw, readings, usedLocation, usedVoice] = await Promise.all([
      loadPromptStamp(STAMP, ownerId),
      readPermissions(),
      hasPermissionUse('location'),
      hasPermissionUse('voice'),
    ]);
    if (!alive.current) return;
    const parsed = parseReminderState(raw);
    const granted = REMINDER_KINDS.filter((k) => readings[k]?.granted === true);
    const state = forgetGranted(parsed, granted);
    if (state !== parsed) void savePromptStamp(STAMP, ownerId, JSON.stringify(state));
    setLoaded({ owner: ownerId, state, readings, used: { usedLocation, usedVoice } });
  }, [ownerId]);

  useEffect(() => {
    alive.current = true;
    void reload();
    // Back from Settings or a system dialog: read again, so a grant clears the row.
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void reload();
    });
    return () => {
      alive.current = false;
      sub.remove();
    };
  }, [reload]);

  const ready = loaded?.owner === ownerId && ownerId !== '';
  const today = localDay();
  const state = ready ? loaded.state : null;

  const pick = useMemo((): ReminderPick | null => {
    if (!ready) return null;
    const off = REMINDER_KINDS.filter((kind) => {
      const reading = loaded.readings[kind];
      return reading !== null && !reading.granted && reminderMatters(kind, loaded.used);
    });
    return pickReminder(off, loaded.state, today);
  }, [ready, loaded, today]);

  const askable = pick ? loaded?.readings[pick.kind]?.canAskAgain === true : false;

  const onShown = useCallback(() => {
    if (!state || !pick) return;
    const next = markShown(state, pick, today, seededRandom(`${ownerId}:${today}`));
    if (next !== state) save(next);
  }, [state, pick, today, ownerId, save]);

  const onDismiss = useCallback(() => {
    if (state) save(markClosed(state, today));
  }, [state, today, save]);

  const onAction = useCallback(() => {
    if (!state || !pick) return;
    save(markActed(state, today));
    if (!askable) {
      void Linking.openSettings().catch(() => {});
      return;
    }
    // The row is the explanation, so straight to the system dialog.
    const ask = async (): Promise<void> => {
      if (pick.kind === 'notifications') await enablePush(true);
      else if (pick.kind === 'location') await requestLocationPermission();
      else {
        const speech = loadSpeech();
        if (speech) await ensureMicPermission(speech, true);
      }
    };
    void ask()
      .catch(() => {})
      .then(reload);
  }, [state, pick, today, askable, save, reload]);

  return useMemo(
    () => ({ pick, onShown, onAction, onDismiss, askable }),
    [pick, onShown, onAction, onDismiss, askable],
  );
}
