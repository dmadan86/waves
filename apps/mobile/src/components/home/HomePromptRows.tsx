/**
 * The asks that used to interrupt Home as modals, as ONE row on "Needs your
 * attention": restore a backup, back up, a permission that is off and matters,
 * the guest sign-up nudge, the daily tip. At most one shows at a time
 * (`pickPromptRow` orders them), each can be closed, and the row is the
 * standard `ListItem` like every other need.
 * The show-rules are pure, in `lib/homePrompts`, `lib/permissionReminders` and
 * `lib/backup/*`. App lock is offered in Settings › Security, not here.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { iconSize, useTheme } from '@waves/ui';
import type { PersonalTxn } from '@waves/core';

import { useBackupReminder } from '@/components/BackupReminder';
import { useTipRow } from '@/components/home/TipSheet';
import { usePermissionReminder } from '@/components/home/usePermissionReminder';
import { useRestoreOffer } from '@/components/RestorePrompt';
import { ListPill } from '@/components/standard';
import { useMyTimeline } from '@/data/hooks';
import { useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import {
  loadPromptStamp,
  pickPromptRow,
  savePromptStamp,
  wantsGuestRow,
  wantsTipRow,
  daysUsed,
  type PromptRowKey,
} from '@/lib/homePrompts';
import { router } from '@/lib/navigation';
import type { ReminderKind } from '@/lib/permissionReminders';
import { localDay } from '@/lib/phonePrompt';

export interface PromptRow {
  readonly key: PromptRowKey;
  readonly icon: keyof typeof Ionicons.glyphMap;
  readonly title: string;
  readonly subtitle?: string;
  readonly action: string;
  readonly onAction: () => void;
  readonly onDismiss: () => void;
}

/** What the row stamps on close, per account, for the day. */
interface Stamps {
  readonly owner: string;
  readonly guest: string | null;
  readonly tip: string | null;
  /** When they were read: the "now" the days-used rule is judged at. */
  readonly at: number;
}

export function usePromptRow(txns: readonly PersonalTxn[]): PromptRow | null {
  const { t } = useStrings();
  const { session, isGuest } = useAuth();
  const ownerId = session?.user?.id ?? '';
  const permission = usePermissionReminder(ownerId);
  const restore = useRestoreOffer();
  const backup = useBackupReminder();
  const tip = useTipRow();
  const timeline = useMyTimeline();
  const [stamps, setStamps] = useState<Stamps | null>(null);

  useEffect(() => {
    let alive = true;
    void Promise.all([loadPromptStamp('guest', ownerId), loadPromptStamp('tip', ownerId)]).then(
      ([g, tp]) => {
        if (alive) setStamps({ owner: ownerId, guest: g, tip: tp, at: Date.now() });
      },
    );
    return () => {
      alive = false;
    };
  }, [ownerId]);

  const stamp = useCallback(
    (name: 'guest' | 'tip') => {
      const value = localDay();
      setStamps((s) => (s ? { ...s, [name]: value } : s));
      void savePromptStamp(name, ownerId, value);
    },
    [ownerId],
  );

  const expenses = timeline.data.length + txns.filter((x) => x.kind === 'expense').length;
  const today = localDay();
  // Nothing is decided until this account's stamps are read, so no row flashes in and out.
  const ready = stamps?.owner === ownerId;
  const days = daysUsed(session?.user?.created_at, stamps?.at ?? 0);

  const wants = {
    restore: ready && restore.wants,
    backup: ready && backup.wants,
    permission: ready && permission.pick !== null,
    guest: ready && wantsGuestRow({ isGuest, expenses, hiddenOn: stamps?.guest ?? null, today }),
    tip:
      ready &&
      wantsTipRow({
        daysUsed: days,
        hasTip: tip.tip !== null,
        hiddenOn: stamps?.tip ?? null,
        today,
      }),
  };
  const key = pickPromptRow(wants);

  // The reminder's 3–4 day gap starts only once it is the row actually on screen.
  const { onShown } = permission;
  useEffect(() => {
    if (key === 'permission') onShown();
  }, [key, onShown]);

  return useMemo((): PromptRow | null => {
    switch (key) {
      case 'restore':
        return {
          key,
          icon: 'cloud-download-outline',
          title: t.backup.restorePromptTitle,
          subtitle: t.backup.restorePromptBody,
          action: t.backup.restoreNow,
          onAction: () => {
            restore.dismiss();
            router.push({ pathname: '/settings/backup', params: { restore: String(Date.now()) } });
          },
          onDismiss: restore.dismiss,
        };
      case 'backup':
        return {
          key,
          icon: 'cloud-upload-outline',
          title: t.backup.reminderTitle,
          subtitle: t.backup.reminderBodyNever,
          action: t.backup.reminderAction,
          onAction: () => {
            backup.answer();
            router.push('/settings/backup');
          },
          onDismiss: backup.answer,
        };
      case 'permission': {
        const pick = permission.pick;
        if (!pick) return null;
        const copy = t.permissionReminder[pick.kind];
        return {
          key,
          icon: PERMISSION_ICONS[pick.kind],
          title: copy.title,
          subtitle: pick.escalated ? copy.missing : copy.body,
          action: permission.askable
            ? t.permissionReminder.turnOn
            : t.permissionReminder.openSettings,
          onAction: permission.onAction,
          onDismiss: permission.onDismiss,
        };
      }
      case 'guest':
        return {
          key,
          icon: 'shield-checkmark-outline',
          title: t.tabs.addYourDetails,
          subtitle: t.tabs.guestBannerBody,
          action: t.signIn.createAccount,
          onAction: () => router.push('/settings/account'),
          onDismiss: () => stamp('guest'),
        };
      case 'tip':
        if (!tip.tip) return null;
        return {
          key,
          icon: tip.tip.icon,
          title: tip.tip.title,
          subtitle: tip.tip.body,
          action: tip.label,
          onAction: () => {
            const route = tip.tip?.route;
            if (route) router.push(route as never);
            else tip.retire();
            stamp('tip');
          },
          onDismiss: () => stamp('tip'),
        };
      default:
        return null;
    }
  }, [key, t, restore, backup, permission, tip, stamp]);
}

const PERMISSION_ICONS: Readonly<Record<ReminderKind, keyof typeof Ionicons.glyphMap>> = {
  notifications: 'notifications-off-outline',
  location: 'location-outline',
  mic: 'mic-off-outline',
};

/** The row's trailing end: the action pill and a small close. */
export function PromptTrailing({ row }: { row: PromptRow }) {
  const theme = useTheme();
  const { t } = useStrings();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
      <ListPill
        label={row.action}
        accessibilityLabel={`${row.action}, ${row.title}`}
        onPress={row.onAction}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.common.close}
        hitSlop={10}
        onPress={row.onDismiss}
      >
        <Ionicons name="close" size={iconSize.sm} color={theme.color.textMuted} />
      </Pressable>
    </View>
  );
}
