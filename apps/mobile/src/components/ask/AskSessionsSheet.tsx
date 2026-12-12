/**
 * Previous sessions: one row per earlier day of Ask Waves, newest first.
 *
 * Each row names the day ("Yesterday", or a weekday and date in the phone's
 * format), the first question asked that day, and how many were asked. A tap
 * opens that day to read; a long press (or the screen reader's action) deletes
 * it, after a confirm. "Clear all history" deletes every earlier day, also
 * after a confirm; today's chat stays. Everything here is read from and
 * deleted on this phone only (`lib/ask/sessionStore`).
 */

import { useCallback, useEffect, useState } from 'react';
import { FlashList } from '@shopify/flash-list';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, useWindowDimensions, View } from 'react-native';

import {
  Button,
  directionalIcon,
  EmptyState,
  iconSize,
  Sheet,
  Text,
  usePressWash,
  useTheme,
} from '@waves/ui';

import { fill, plural, useStrings } from '@/i18n';
import { clearAskDays, deleteAskDay, listAskDays } from '@/lib/ask/sessionStore';
import { previousSessions, sessionDayLabel, type AskSessionSummary } from '@/lib/ask/sessions';
import { formatWith } from '@/lib/dates/format';
import { useDialog } from '@/lib/dialog';

/** A row's height: two single lines and the tight list padding. Rows never wrap. */
const ROW_HEIGHT = 64;

function SessionRow({
  item,
  label,
  onOpen,
  onDelete,
}: {
  item: AskSessionSummary;
  label: string;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const s = t.askSessions;
  const { wash, handlers } = usePressWash();
  const count = plural(locale, item.questions, s.questions);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${item.preview}, ${count}`}
      accessibilityHint={s.rowHint}
      accessibilityActions={[{ name: 'delete', label: s.deleteDay }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'delete') onDelete();
      }}
      onPress={onOpen}
      onLongPress={onDelete}
      {...handlers}
      style={{
        height: ROW_HEIGHT,
        justifyContent: 'center',
        borderTopWidth: 1,
        borderTopColor: theme.color.border,
      }}
    >
      {wash}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.spacing.sm }}>
            <Text variant="body" numberOfLines={1} style={{ flexShrink: 1, fontWeight: '600' }}>
              {label}
            </Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {count}
            </Text>
          </View>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {item.preview}
          </Text>
        </View>
        <Ionicons
          name={directionalIcon('chevron-forward')}
          size={iconSize.sm}
          color={theme.color.textMuted}
        />
      </View>
    </Pressable>
  );
}

export function AskSessionsSheet({
  visible,
  onClose,
  ownerId,
  today,
  space,
  onOpen,
  onDeleted,
}: {
  visible: boolean;
  onClose: () => void;
  ownerId: string | null;
  /** The day of the session on screen; it is not listed here. */
  today: string;
  /** The space whose sessions are listed: a group id, or none for Personal. */
  space?: string;
  onOpen: (day: string, label: string) => void;
  /** A day was deleted (null: every earlier day). */
  onDeleted?: (day: string | null) => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const s = t.askSessions;
  const { confirm } = useDialog();
  const { height: screenHeight } = useWindowDimensions();
  const [rows, setRows] = useState<AskSessionSummary[] | null>(null);

  // Bumped after a delete, so the list is read again.
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!visible || !ownerId) return;
    let live = true;
    void listAskDays(ownerId, today, space).then((days) => {
      if (live) setRows(previousSessions(days, today));
    });
    return () => {
      live = false;
    };
  }, [visible, ownerId, today, space, version]);

  const labelFor = useCallback(
    (day: string) =>
      sessionDayLabel(day, today, s.yesterday, (d, options) => formatWith(d, locale, options)),
    [today, s.yesterday, locale],
  );

  const removeDay = (day: string): void => {
    if (!ownerId) return;
    const date = labelFor(day);
    void confirm({
      title: fill(s.deleteDayTitle, { date }),
      body: s.deleteDayBody,
      confirmLabel: t.common.delete,
      tone: 'danger',
    }).then(async (ok) => {
      if (!ok) return;
      await deleteAskDay(ownerId, day, space).catch(() => undefined);
      setVersion((v) => v + 1);
      onDeleted?.(day);
    });
  };

  const clearAll = (): void => {
    if (!ownerId) return;
    void confirm({
      title: s.clearAllTitle,
      body: s.clearAllBody,
      confirmLabel: s.clearAll,
      tone: 'danger',
    }).then(async (ok) => {
      if (!ok) return;
      await clearAskDays(ownerId, today, space).catch(() => undefined);
      setVersion((v) => v + 1);
      onDeleted?.(null);
    });
  };

  const list = rows ?? [];
  // A bounded box for the list: a sheet sizes to its content, and a list with
  // no height of its own inside one measures as nothing.
  const listHeight = Math.min(list.length * ROW_HEIGHT, Math.round(screenHeight * 0.5));

  return (
    <Sheet visible={visible} onClose={onClose} closeLabel={t.common.close} title={s.title}>
      {rows === null ? null : list.length === 0 ? (
        <EmptyState
          title={s.emptyTitle}
          body={s.emptyBody}
          icon={<Ionicons name="time-outline" size={iconSize.lg} color={theme.color.brand} />}
        />
      ) : (
        <View style={{ gap: theme.spacing.md }}>
          <View style={{ height: listHeight }}>
            <FlashList
              data={list}
              extraData={`${locale}|${theme.scheme}|${today}`}
              keyExtractor={(item) => item.day}
              getItemType={() => 'session'}
              drawDistance={1500}
              showsVerticalScrollIndicator={false}
              renderItem={({ item }) => {
                const label = labelFor(item.day);
                return (
                  <SessionRow
                    item={item}
                    label={label}
                    onOpen={() => onOpen(item.day, label)}
                    onDelete={() => removeDay(item.day)}
                  />
                );
              }}
            />
          </View>
          <Text variant="micro" tone="muted">
            {s.footnote}
          </Text>
          <Button label={s.clearAll} variant="ghostDanger" fullWidth onPress={clearAll} />
        </View>
      )}
    </Sheet>
  );
}
