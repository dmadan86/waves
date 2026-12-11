/**
 * The call to `parse-statement`. The request carries redacted page text or page
 * images and nothing else: no file name, no password, no account id. Nothing here
 * is logged; a refusal is read for its code only.
 */

import { validateStatementExtraction } from '@waves/core';

import { backend } from '@/lib/backend';

import type { ParseCallResult, ParseRequest } from './run';

const TIMEOUT_MS = 120_000;

/**
 * Why the last call came back as `error`: the HTTP status and the server's code
 * (both fixed vocabularies, never page text), or `NETWORK` when no response
 * arrived. Read by the screen for its failure report.
 */
export interface ParseFailureDetail {
  readonly status: number | null;
  readonly code: string;
}
let lastFailure: ParseFailureDetail | null = null;
export const lastParseFailure = (): ParseFailureDetail | null => lastFailure;

/** A refusal's status and code to the result kind the screen has a sentence for. */
export function refusalKind(
  status: number,
  code: string,
  body: { used?: unknown; limit?: unknown } | null = null,
): ParseCallResult {
  if (status === 402 || code === 'STATEMENT_IMPORT_PAID') return { kind: 'paid' };
  if (code === 'STATEMENT_QUOTA_REACHED') {
    return { kind: 'quota', used: Number(body?.used ?? 0), limit: Number(body?.limit ?? 0) };
  }
  if (code === 'INVALID_CONTINUATION') return { kind: 'expired' };
  // Too much text for one request: the reader splits the chunk and tries again.
  if (
    code === 'TOO_MANY_ROWS_IN_PAGES' ||
    code === 'PAGES_TOO_LARGE' ||
    code === 'BODY_TOO_LARGE'
  ) {
    return { kind: 'dense' };
  }
  if (code === 'STATEMENT_SCAN_REFUSED') return { kind: 'refused' };
  if (status === 429) return { kind: 'rate' };
  if (status === 503) return { kind: 'unavailable' };
  return { kind: 'error' };
}

async function refusal(error: unknown): Promise<ParseCallResult> {
  const response = (error as { context?: unknown })?.context;
  if (typeof Response !== 'undefined' && response instanceof Response) {
    const body = (await response
      .clone()
      .json()
      .catch(() => null)) as { code?: unknown; used?: unknown; limit?: unknown } | null;
    const code = typeof body?.code === 'string' ? body.code : '';
    const result = refusalKind(response.status, code, body);
    if (result.kind === 'error') {
      lastFailure = { status: response.status, code: /^[A-Z_]{1,64}$/.test(code) ? code : '' };
    }
    return result;
  }
  lastFailure = { status: null, code: 'NETWORK' };
  return { kind: 'error' };
}

export async function callParseStatement(request: ParseRequest): Promise<ParseCallResult> {
  lastFailure = null;
  try {
    const { data, error } = await backend.functions.invoke('parse-statement', {
      body: {
        importId: request.importId,
        ...(request.continuation ? { continuation: request.continuation } : {}),
        pages: request.pages,
        hints: request.hints,
      },
      timeout: TIMEOUT_MS,
    });
    if (error) return await refusal(error);
    const answer = data as {
      rows?: unknown;
      currency?: unknown;
      openingBalance?: unknown;
      warnings?: unknown;
      continuation?: unknown;
      quota?: { used?: unknown; limit?: unknown } | null;
    } | null;
    // Checked again here: the app does not trust a row because the server sent it.
    const checked = validateStatementExtraction({
      currency: answer?.currency,
      openingBalance: answer?.openingBalance,
      rows: answer?.rows,
    });
    if (!checked.ok) {
      lastFailure = { status: 200, code: 'INVALID_RESPONSE' };
      return { kind: 'error' };
    }
    return {
      kind: 'ok',
      rows: [...checked.extraction.rows],
      currency: checked.extraction.currency,
      openingBalance: checked.extraction.openingBalance,
      warnings: checked.extraction.warnings,
      continuation: typeof answer?.continuation === 'string' ? answer.continuation : null,
      quota:
        answer?.quota && typeof answer.quota.used === 'number'
          ? { used: answer.quota.used, limit: Number(answer.quota.limit) }
          : null,
    };
  } catch {
    lastFailure = { status: null, code: 'EXCEPTION' };
    return { kind: 'error' };
  }
}

/** Does the server still owe this Free account its one full import? Unknown means no. */
export async function fetchFreeFirst(): Promise<boolean> {
  try {
    const { data, error } = await backend.functions.invoke('parse-statement', {
      body: { status: true },
    });
    return !error && (data as { freeFirst?: unknown } | null)?.freeFirst === true;
  } catch {
    return false;
  }
}
