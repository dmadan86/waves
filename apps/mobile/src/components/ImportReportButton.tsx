/**
 * "Send this file to help fix it": the opt-in under an import error.
 *
 * Nothing is sent unless the person taps; the line under the button says what
 * goes (the file, the error, the app version, the phone type), whether it is
 * masked first or sent as it is (a PDF or a photo), and that it is deleted after
 * 30 days. The sending code is loaded only on the tap. One report per failure:
 * once it is through, the button stays as a disabled "Sent" instead of vanishing.
 */

import { useMemo, useState } from 'react';
import { View } from 'react-native';

import type { ImportReportSource } from '@waves/core';
import { Button, Text, useTheme } from '@waves/ui';

import { useStrings } from '@/i18n';
import {
  createReportFlow,
  type ReportFlow,
  type ReportState,
  type ToastKind,
} from '@/lib/importReport/flow';
import { canReport, prepareReport, sentAsIs, type HeldFile } from '@/lib/importReport/prepare';
import { useToast } from '@/lib/toast';

export interface ImportReportButtonProps {
  source: ImportReportSource;
  file: HeldFile | null;
  errorStage: string | null;
  errorCode: string | null;
  errorMessage: string | null;
}

export function ImportReportButton({
  source,
  file,
  errorStage,
  errorCode,
  errorMessage,
}: ImportReportButtonProps): React.JSX.Element | null {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const s = t.importReport;
  const toast = useToast();
  // The state belongs to one flow: a new failure (another file, another error)
  // is a new flow, and so a new report that starts idle.
  const [status, setStatus] = useState<{ flow: ReportFlow; state: ReportState } | null>(null);

  const flow = useMemo(() => {
    const created: ReportFlow = createReportFlow({
      onChange: (next) => setStatus({ flow: created, state: next }),
      send: async () => {
        if (!file) return 'failed';
        const prepared = prepareReport(file);
        if (!prepared.ok) return prepared.reason === 'too_large' ? 'too_large' : 'failed';
        const { sendImportReport } = await import('@/lib/importReport/send');
        return sendImportReport(prepared.payload, {
          source,
          errorStage,
          errorCode,
          errorMessage,
          locale,
        });
      },
    });
    return created;
  }, [file, source, errorStage, errorCode, errorMessage, locale]);
  const state: ReportState = status?.flow === flow ? status.state : 'idle';

  if (!canReport(file)) return null;

  const toastText: Record<ToastKind, string> = {
    sent: s.toastSent,
    duplicate: s.toastDuplicate,
    rate: s.toastRate,
    failed: s.toastFailed,
  };
  const press = async (): Promise<void> => {
    const kind = await flow.press();
    if (kind)
      toast.show(
        toastText[kind],
        kind === 'sent' || kind === 'duplicate' ? 'positive' : 'negative',
      );
  };

  const busy = state === 'sending';
  const done = state === 'sent';
  return (
    <View style={{ gap: theme.spacing.xs, alignSelf: 'stretch' }}>
      <Button
        label={done ? s.sent : busy ? s.sending : s.send}
        variant="secondary"
        size="sm"
        disabled={busy || done}
        accessibilityState={{ disabled: busy || done, busy }}
        accessibilityHint={s.hint}
        onPress={() => void press()}
      />
      <Text variant="caption" tone="muted">
        {sentAsIs(file) ? s.noteAsIs : s.noteMasked}
      </Text>
    </View>
  );
}
