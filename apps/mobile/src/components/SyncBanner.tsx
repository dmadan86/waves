/**
 * What the app is doing about the network, said plainly.
 *
 * ADR-005 makes offline a normal state rather than an error, so this is not an
 * alarm. It appears only when there is something the user might otherwise
 * wonder about — unsent changes, or a change the server refused — and says what
 * is true: the entry is saved, it just hasn't left the phone yet.
 */

import { useEffect, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Animated, Easing, Pressable, View } from 'react-native';

import {
  companyError,
  companyErrorText,
  deadLettered,
  pendingMutations,
  RefusalReason,
  refusalReason,
  SyncTable,
} from '@waves/core';
import { Card, iconSize, Row, Sheet, Text, useTheme } from '@waves/ui';

import { fill, plural, useStrings, withDialCode } from '@/i18n';

import { useDialog } from '@/lib/dialog';
import { router } from '@/lib/navigation';

import { isPhoneCountryError } from '@/lib/phone';
import { useReducedMotion } from '@/lib/reducedMotion';
import { SyncNetworkPreference, useSyncNetwork } from '@/lib/syncNetwork';
import { SyncStatus, useSync } from '@/sync';

/**
 * The sync state as a single header glyph, next to the camera on the dashboard.
 *
 * The full banner (below) is right on a screen that is about one group's ledger;
 * on the dashboard it was a wide card carrying a sentence for a state that is
 * normal and usually momentary. This says the same thing in the corner: a
 * refused change is a red alert that needs a look, an unsent queue or a dropped
 * connection is a quiet cloud, an in-flight sync is a turning arrow. When there
 * is nothing to report — online, idle, nothing queued — it renders nothing, so
 * the header is not carrying a permanent "all good" badge nobody asked for.
 */
export function SyncStatusIcon({
  onBrand = false,
  groupId,
  ink,
}: {
  onBrand?: boolean;
  groupId?: string;
  /** Overrides the neutral glyph colour. */ ink?: string;
} = {}) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const { t, locale } = useStrings();
  const { status, queue, rejected } = useSync();

  // On a group screen, scope the queued/refused counts to this group — the same
  // predicate the inline SyncBanner uses — so the header glyph reflects THIS
  // group's state, not another group's refused change. Omitted (the dashboard)
  // keeps the whole-account view. Connection status (offline/syncing) stays
  // global, since the network is not per-group.
  const refused = groupId ? rejected.filter((item) => item.groupId === groupId) : rejected;
  // Refusals stay in the queue now (they are what keeps their row on screen),
  // so "pending" has to mean the ones still on their way — otherwise a refused
  // change would be counted twice: once as red, once as "sending…".
  const unsent = pendingMutations(queue);
  const pending = groupId ? unsent.filter((item) => item.groupId === groupId) : unsent;
  // A mutation that has exhausted its retries is not "syncing" — it has stopped,
  // and it blocks everything queued behind it in its group. Under the old
  // glyph it still counted as pending, so the header said "sending 1 change…"
  // forever while nothing was being sent. It needs the same decision a refusal
  // does, so it gets the same red.
  const stuck = deadLettered(pending);
  const stopped = refused.length + stuck.length;

  const [detailOpen, setDetailOpen] = useState(false);
  const spin = useState(() => new Animated.Value(0))[0];
  const spinning = status === SyncStatus.Syncing && !reduceMotion;
  useEffect(() => {
    if (!spinning) return;
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 1000,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => {
      loop.stop();
      spin.setValue(0);
    };
  }, [spinning, spin]);

  // One neutral colour for every ordinary sync state — offline, waiting, in
  // flight — so the glyph reads as one header control, the same weight as the
  // camera beside it, not a different-coloured badge each time the network
  // shifts. Red is reserved for the one state that needs a decision: a change
  // the server refused (ADR-005 treats plain offline as normal, not an error).
  // On the green hero the glyph rides white ink (onBrand); everywhere else the
  // neutral header ink. Red still wins for a refused change — it needs to read
  // as an alert whatever it sits on.
  const neutral = ink ?? (onBrand ? theme.color.onBrand : theme.color.text);
  const state =
    stopped > 0
      ? {
          icon: 'alert-circle' as const,
          color: theme.color.negative,
          label:
            refused.length > 0
              ? t.extras.oneChangeFailed
              : plural(locale, stuck.length, t.sync.stuckCount),
        }
      : status === SyncStatus.Offline
        ? { icon: 'cloud-offline-outline' as const, color: neutral, label: t.misc.offlineSaved }
        : status === SyncStatus.Error
          ? {
              icon: 'cloud-offline-outline' as const,
              color: neutral,
              label: t.misc.cantReachServerIdle,
            }
          : status === SyncStatus.Metered
            ? { icon: 'cloud-offline-outline' as const, color: neutral, label: t.sync.waitingWifi }
            : status === SyncStatus.Syncing || pending.length > 0
              ? {
                  icon: 'sync-outline' as const,
                  color: neutral,
                  label: plural(locale, pending.length, t.misc.syncingCount),
                }
              : null;

  // Online, idle, nothing queued — say nothing.
  if (!state) return null;

  const glyph = <Ionicons name={state.icon} size={iconSize.xl} color={state.color} />;
  const body = spinning ? (
    <Animated.View
      style={{
        transform: [
          { rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) },
        ],
      }}
    >
      {glyph}
    </Animated.View>
  ) : (
    glyph
  );

  // Offline, queued, in flight: nothing to decide, so the glyph stays a plain
  // mark. Red is different — it means a change needs a person, and the red mark
  // used to be the whole of what they got. The inline banner that carries retry
  // and discard renders on one screen, `group/[id]`, scoped to that group; a
  // capture or a personal record has no such screen (both ride a scope keyed on
  // the owner's user id), so a refusal there blocked its scope with no way
  // anywhere to clear it. Opening the account-wide banner from the mark itself
  // makes the thing that reports the problem the thing that fixes it, for every
  // scope at once.
  if (stopped === 0) {
    return (
      <View
        accessibilityRole="image"
        accessibilityLabel={state.label}
        style={{ padding: theme.spacing.xs }}
      >
        {body}
      </View>
    );
  }

  return (
    <>
      <Pressable
        onPress={() => setDetailOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={state.label}
        accessibilityHint={t.sync.openDetail}
        hitSlop={8}
        style={({ pressed }) => ({ padding: theme.spacing.xs, opacity: pressed ? 0.6 : 1 })}
      >
        {body}
      </Pressable>
      <Sheet visible={detailOpen} onClose={() => setDetailOpen(false)} closeLabel={t.common.close}>
        {/* Account-wide on purpose, even on a group screen: what is blocking
            you may be a capture, which belongs to no group. */}
        <SyncBanner />
      </Sheet>
    </>
  );
}

/**
 * The group's banner, only when one of its changes needs a person: refused,
 * stopped retrying, or waiting on two-step. The same rule the group ledger uses
 * (`stalledHere` in group/[id]/index.tsx), for screens without that ledger: a
 * company, whose own create could be refused with nothing on screen saying so.
 */
export function StalledSyncBanner({ groupId }: { groupId: string }) {
  const { queue, rejected, twoStepRequired } = useSync();
  const stalled =
    twoStepRequired.includes(groupId) ||
    rejected.some((item) => item.groupId === groupId) ||
    deadLettered(pendingMutations(queue).filter((item) => item.groupId === groupId)).length > 0;
  return stalled ? <SyncBanner groupId={groupId} /> : null;
}

export function SyncBanner({ groupId }: { groupId?: string }) {
  const theme = useTheme();
  const { t, locale, language } = useStrings();
  const { status, queue, rejected, retry, discard, mirror, twoStepRequired } = useSync();
  const { preference: syncNetwork } = useSyncNetwork();
  const { confirm } = useDialog();

  // Refusals stay in the queue now (they are what keeps their row on screen),
  // so "pending" has to mean the ones still on their way — otherwise a refused
  // change would be counted twice: once as red, once as "sending…".
  const unsent = pendingMutations(queue);
  const pending = groupId ? unsent.filter((item) => item.groupId === groupId) : unsent;
  const refused = groupId ? rejected.filter((item) => item.groupId === groupId) : rejected;
  const stuck = deadLettered(pending);

  // Two-step comes first: it is the reason writes wait, and it has one fix.
  const gated = groupId ? twoStepRequired.filter((id) => id === groupId) : twoStepRequired;
  if (gated[0]) {
    const company = mirror.tables[SyncTable.Groups]?.[gated[0]]?.name;
    return (
      <Pressable
        onPress={() => router.push('/settings/two-step')}
        accessibilityRole="button"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          padding: 12,
          borderRadius: 16,
          backgroundColor: theme.color.brandSoft,
        }}
      >
        <Ionicons name="shield-checkmark" size={26} color={theme.color.brand} />
        <Text variant="body" tone="brand" style={{ flex: 1, fontWeight: '700' }}>
          {typeof company === 'string' && company
            ? fill(t.twoStep.bannerVerify, { company })
            : t.twoStep.bannerVerifyGeneric}
        </Text>
        <Ionicons name="chevron-forward" size={iconSize.base} color={theme.color.brand} />
      </Pressable>
    );
  }

  // A refused change and a stuck one ask the same decision, so they share one
  // compact row: what happened, why, Try again, and ✕ to let it go.
  const stopped = refused[0] ?? stuck[0];
  if (stopped) {
    const isRefused = refused.length > 0;
    // Trying again only helps when the cause can pass; for the rest the one
    // honest action is to let the change go.
    const reason = refusalReason(refused[0]?.code ?? '');
    // A company code with its own sentence (wages, leave, ids...) says exactly what to fix.
    // The older reasons keep their wording; this only replaces the vague ones.
    const companyWords =
      reason === RefusalReason.Generic || reason === RefusalReason.Conflict
        ? companyErrorText(refused[0]?.code, language)
        : null;
    // A stored change that can never succeed (figures moved) is only worth letting go.
    const canRetry =
      !isRefused ||
      ((reason === RefusalReason.Conflict || reason === RefusalReason.Generic) &&
        !['review', 'refetch'].includes(companyError(refused[0]?.code)?.fix ?? ''));
    // Never the raw server string; a bare uncoded number gets the one friendly
    // sentence, anything else the specific reason for its code. The raw reason
    // still travels to Sentry via the sync engine.
    const detail = !isRefused
      ? t.sync.stuckShort
      : isPhoneCountryError(stopped)
        ? withDialCode(t.people.phoneNeedsCountryCode)
        : (companyWords ?? t.sync.refusal[reason]);
    const letGo = async () => {
      // ✕ reads as "dismiss", but it drops data only this phone has, so ask once.
      const ok = await confirm({
        title: t.sync.discardTitle,
        body: t.sync.discardBody,
        confirmLabel: t.extras.discardIt,
        tone: 'danger',
      });
      if (ok) void discard(stopped.clientMutationId);
    };
    return (
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingVertical: 10,
          paddingLeft: 12,
          paddingRight: 6,
          borderRadius: 12,
          backgroundColor: theme.color.negativeSoft,
        }}
      >
        <Ionicons name="alert-circle" size={26} color={theme.color.negative} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="body" tone="negative" numberOfLines={1} style={{ fontWeight: '700' }}>
            {isRefused ? t.extras.oneChangeFailed : plural(locale, stuck.length, t.sync.stuckCount)}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={2}>
            {detail}
          </Text>
        </View>
        {canRetry ? (
          <Pressable
            onPress={() => void retry(stopped.clientMutationId)}
            accessibilityRole="button"
            accessibilityLabel={t.extras.tryAgain}
            hitSlop={6}
            style={({ pressed }) => ({
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 999,
              borderWidth: 1.5,
              borderColor: theme.color.brand,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Text variant="caption" tone="brand" style={{ fontWeight: '700' }}>
              {t.extras.tryAgain}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => void letGo()}
          accessibilityRole="button"
          accessibilityLabel={t.extras.discardIt}
          hitSlop={8}
          style={({ pressed }) => ({
            width: 32,
            height: 32,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Ionicons name="close" size={20} color={theme.color.textMuted} />
        </Pressable>
      </View>
    );
  }

  if (pending.length === 0 && status !== 'offline' && status !== 'error') return null;

  // Held back by the network preference: online, but not over a connection the
  // user allows sync on. Say which network it is waiting for, not "offline" —
  // the phone is not offline, it is being polite about data.
  if (status === 'metered') {
    return (
      <Card style={{ backgroundColor: theme.color.buttonPrimary, gap: theme.spacing.xs }}>
        <Row style={{ gap: theme.spacing.sm }}>
          <Ionicons
            name="cloud-offline-outline"
            size={iconSize.md}
            color={theme.color.onButtonPrimary}
          />
          <View style={{ flex: 1 }}>
            <Text variant="caption" tone="onButtonPrimary">
              {syncNetwork === SyncNetworkPreference.Cellular
                ? t.sync.waitingCellular
                : t.sync.waitingWifi}
            </Text>
          </View>
        </Row>
      </Card>
    );
  }

  // Three different truths, and saying the wrong one is worse than saying
  // nothing: "syncing…" while every request is failing reads as a hang, and
  // eventually as lost data.
  //
  // The count is pluralised rather than glued together from a number and a
  // word. These four sentences were the last English left in the app after the
  // i18n sweep, and "3 changes" cannot be built by suffixing anything in Tamil,
  // Hindi or Arabic.
  const { icon, message } =
    status === 'offline'
      ? {
          icon: 'cloud-offline-outline' as const,
          message:
            pending.length > 0
              ? plural(locale, pending.length, t.misc.offlineWithCount)
              : t.misc.offlineSaved,
        }
      : status === 'error'
        ? {
            icon: 'cloud-offline-outline' as const,
            // With nothing queued there is no count to quote — a bare "0 changes
            // saved here, waiting to send" is both wrong (nothing is waiting) and
            // alarming on a phone that is plainly online.
            message:
              pending.length > 0
                ? plural(locale, pending.length, t.misc.cantReachServer)
                : t.misc.cantReachServerIdle,
          }
        : {
            icon: 'sync-outline' as const,
            message: plural(locale, pending.length, t.misc.syncingCount),
          };

  return (
    <Card style={{ backgroundColor: theme.color.buttonPrimary, gap: theme.spacing.xs }}>
      <Row style={{ gap: theme.spacing.sm }}>
        <Ionicons name={icon} size={iconSize.md} color={theme.color.onButtonPrimary} />
        <View style={{ flex: 1 }}>
          <Text variant="caption" tone="onButtonPrimary">
            {message}
          </Text>
        </View>
      </Row>
      {/* The raw exception used to print here under the friendly line — things
          like "NativeStatement.finalizeAsync ... database is locked". It is an
          internal message, never translated and never actionable, and it made a
          normal offline state read as a broken app. It still travels to Sentry
          via reportHandled; it just no longer lands on the screen. The friendly
          line above already says the one thing the user needs: saved here,
          waiting to send. */}
    </Card>
  );
}
