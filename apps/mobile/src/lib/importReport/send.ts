/**
 * The call to `import-report`, loaded only when somebody taps "Send this file
 * to help fix it". Nothing here logs the file or its name; a refusal is read
 * for its status and code only.
 */

import Constants from 'expo-constants';
import { Platform } from 'react-native';

import type { ImportReportSource } from '@waves/core';

import { backend } from '@/lib/backend';

import type { SendOutcome } from './flow';
import type { ReportPayload } from './prepare';

const TIMEOUT_MS = 60_000;

export interface ReportContext {
  source: ImportReportSource;
  errorStage: string | null;
  errorCode: string | null;
  /** The app's own English error text for the code, never the person's data. */
  errorMessage: string | null;
  locale: string;
}

async function refusal(error: unknown): Promise<SendOutcome> {
  const response = (error as { context?: unknown })?.context;
  if (typeof Response !== 'undefined' && response instanceof Response) {
    const body = (await response
      .clone()
      .json()
      .catch(() => null)) as { code?: unknown } | null;
    if (response.status === 429 || body?.code === 'RATE_LIMITED') return 'rate';
    if (response.status === 413 || body?.code === 'FILE_TOO_LARGE') return 'too_large';
  }
  return 'failed';
}

export async function sendImportReport(
  payload: ReportPayload,
  context: ReportContext,
): Promise<SendOutcome> {
  try {
    const { data, error } = await backend.functions.invoke('import-report', {
      body: {
        source: context.source,
        fileName: payload.fileName,
        mime: payload.mime,
        base64: payload.base64,
        redacted: payload.redacted,
        errorStage: context.errorStage,
        errorCode: context.errorCode,
        errorMessage: context.errorMessage,
        appVersion: Constants.expoConfig?.version ?? null,
        platform: Platform.OS,
        locale: context.locale,
      },
      timeout: TIMEOUT_MS,
    });
    if (error) return await refusal(error);
    const status = (data as { status?: unknown } | null)?.status;
    if (status === 'duplicate') return 'duplicate';
    if (status === 'received') return 'received';
    return 'failed';
  } catch {
    return 'failed';
  }
}
