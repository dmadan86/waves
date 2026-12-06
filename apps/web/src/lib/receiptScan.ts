/**
 * Scanning a bill: the same `receipt-parse` edge function the phone calls. The
 * photo goes to the private `receipts` bucket first (so a failed scan can be
 * retried, and the kept bill can be linked to the expense), then the function
 * reads it, checks it against its own arithmetic and meters the account's
 * monthly quota server-side. Nothing here decides a number: the form shows
 * what was read and the person confirms it.
 */

import {
  toMajorString,
  money as coreMoney,
  type CurrencyCode,
  type ParsedReceipt,
  type ReceiptCheck,
} from '@waves/core';

import { shrinkImage } from '@/lib/expenseAttachments';
import { putImage } from '@/lib/upload';
import { supabase } from '@/lib/waves';

export interface ScanResult {
  receiptId: string;
  status: 'parsed' | 'needs_review';
  parsed: ParsedReceipt;
  check: ReceiptCheck;
  quota: { used: number; limit: number };
}

/** A refusal the person can act on, by the server's own code. */
export class ScanError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ScanError';
  }
}

async function readError(error: unknown): Promise<ScanError> {
  const context = (error as { context?: Response }).context;
  if (context && typeof context.json === 'function') {
    try {
      const body = (await context.clone().json()) as { code?: string; message?: string };
      return new ScanError(body.code ?? 'SCAN_FAILED', body.message ?? 'Scan failed');
    } catch {
      // not JSON
    }
  }
  return new ScanError('SCAN_FAILED', error instanceof Error ? error.message : 'Scan failed');
}

export async function scanReceipt(input: {
  groupId: string;
  file: File;
  currency: CurrencyCode;
}): Promise<ScanResult> {
  const { body, contentType } = await shrinkImage(input.file);
  const receiptId = crypto.randomUUID();
  const path = `${input.groupId}/${receiptId}.${contentType === 'image/png' ? 'png' : 'jpg'}`;
  await putImage({ bucket: 'receipts', path, body, contentType, groupId: input.groupId });
  const { data, error } = await supabase.functions.invoke('receipt-parse', {
    body: {
      groupId: input.groupId,
      receiptId,
      storagePath: path,
      source: 'camera',
      currency: input.currency,
    },
  });
  if (error) throw await readError(error);
  return data as ScanResult;
}

/**
 * What a scan puts in the add form. Amounts are in the receipt's own currency's
 * minor units, so that is the currency the figure is read in; when it is not the
 * one on the form, the form switches to it (a foreign bill).
 */
export function formFromScan(
  parsed: ParsedReceipt,
  currency: CurrencyCode,
): { description: string; amountText: string; date: string | null; currency: CurrencyCode } {
  const read = /^[A-Z]{3}$/.test(parsed.currency) ? parsed.currency : currency;
  return {
    currency: read,
    description: parsed.merchant?.trim() ?? '',
    amountText: toMajorString(coreMoney(BigInt(parsed.grandTotal), read)),
    date: parsed.date && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? parsed.date : null,
  };
}

/** Where the add form leaves a scan for the itemiser to pick up (one tab, one use). */
export const scanHandoffKey = (groupId: string) => `waves.scan.${groupId}`;
