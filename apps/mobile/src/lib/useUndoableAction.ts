import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { useStrings } from '@/i18n';
import { useToast } from '@/lib/toast';
import { createUndoScheduler } from '@/lib/undoScheduler';

export interface UndoableActionOptions {
  message: string;
  undoMessage?: string;
  key?: string;
  /** How long Undo stays open before the commit runs. */
  delayMs?: number;
  /** False when the row itself shows the Undo (the paid strip): no second Undo toast. */
  toast?: boolean;
  /** Runs when Undo is tapped, so a caller that hid the row can show it again. */
  onUndo?: () => void;
}

export function useUndoableAction() {
  const toast = useToast();
  const { t } = useStrings();
  const [scheduler] = useState(createUndoScheduler);
  const [, refresh] = useState(0);
  const onBackground = useCallback(
    (state: string) => {
      if (state !== 'active') scheduler.flush();
    },
    [scheduler],
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', onBackground);
    return () => {
      subscription.remove();
      scheduler.flush();
    };
  }, [onBackground, scheduler]);

  const run = useCallback(
    (commit: () => void | Promise<void>, options: UndoableActionOptions) => {
      const key = options.key ?? 'default';
      const delayMs = options.delayMs ?? 5000;
      scheduler.schedule(
        key,
        () => {
          void commit();
        },
        delayMs,
        () => refresh((n) => n + 1),
      );
      refresh((n) => n + 1);
      if (options.toast === false) return;
      toast.show(
        options.message,
        'positive',
        {
          label: t.voice.autoUndo,
          onPress: () => {
            if (scheduler.cancel(key)) {
              options.onUndo?.();
              refresh((n) => n + 1);
              toast.show(options.undoMessage ?? t.common.cancelled, 'info', undefined, 1800);
            }
          },
        },
        delayMs,
      );
    },
    [scheduler, t.voice.autoUndo, t.common.cancelled, toast],
  );

  const undo = useCallback(
    (key = 'default', undoMessage = t.common.cancelled) => {
      if (!scheduler.cancel(key)) return false;
      refresh((n) => n + 1);
      toast.show(undoMessage, 'info', undefined, 1800);
      return true;
    },
    [scheduler, t.common.cancelled, toast],
  );

  return { run, undo, isPending: (key = 'default') => scheduler.has(key) };
}
