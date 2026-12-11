/**
 * What a failed import becomes before it may leave the phone. Pure.
 *
 * Text files (CSV, OFX/QFX, JSON, plain text) are decoded and redacted with
 * core's `redactReportText`: digit runs of six or more to their last four,
 * e-mails, phone numbers. A spreadsheet is a zip the phone cannot rewrite, so
 * what is sent for one is its cells, redacted, as CSV; without its cells it is
 * not sent at all. A PDF or a photo cannot be redacted here and is sent as it
 * is, which the button says before anything is tapped.
 */

import {
  decodeBytes,
  IMPORT_REPORT_MAX_BYTES,
  redactReportCells,
  redactReportText,
  sanitiseReportFileName,
} from '@waves/core';

import { bytesToBase64 } from '@/lib/statementImport/pdfReaderProtocol';

export type HeldFileKind = 'csv' | 'ofx' | 'json' | 'text' | 'xlsx' | 'pdf' | 'image';

/** The failed file as the import screen kept it. */
export interface HeldFile {
  name: string;
  kind: HeldFileKind;
  mimeType?: string | null;
  bytes?: Uint8Array | null;
  text?: string | null;
  cells?: readonly (readonly string[])[] | null;
  /** For a photo: image/jpeg, image/png or image/webp. */
  imageMime?: string | null;
}

export interface ReportPayload {
  fileName: string;
  mime: string;
  base64: string;
  redacted: boolean;
}

export type PrepareResult =
  | { ok: true; payload: ReportPayload }
  | { ok: false; reason: 'too_large' | 'cannot_redact' | 'empty' };

const TEXT_MIME: Record<'csv' | 'ofx' | 'json' | 'text', string> = {
  csv: 'text/csv',
  ofx: 'application/x-ofx',
  json: 'application/json',
  text: 'text/plain',
};

const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** True when the screen holds something this can send: the button shows only then. */
export function canReport(file: HeldFile | null | undefined): file is HeldFile {
  if (!file) return false;
  if (file.kind === 'xlsx') return Boolean(file.cells && file.cells.length > 0);
  if (file.kind === 'pdf' || file.kind === 'image') return Boolean(file.bytes?.length);
  return Boolean(file.bytes?.length || file.text);
}

/** True when the file is sent as it is (a PDF or a photo). */
export function sentAsIs(file: HeldFile): boolean {
  return file.kind === 'pdf' || file.kind === 'image';
}

function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function withExtension(name: string, ext: string): string {
  const base = name.replace(/\.[^./\\]{1,6}$/, '');
  return `${base || 'file'}.${ext}`;
}

function finish(
  bytes: Uint8Array,
  fileName: string,
  mime: string,
  redacted: boolean,
): PrepareResult {
  if (bytes.length === 0) return { ok: false, reason: 'empty' };
  if (bytes.length > IMPORT_REPORT_MAX_BYTES) return { ok: false, reason: 'too_large' };
  return {
    ok: true,
    payload: {
      fileName: sanitiseReportFileName(fileName),
      mime,
      base64: bytesToBase64(bytes),
      redacted,
    },
  };
}

export function prepareReport(file: HeldFile): PrepareResult {
  switch (file.kind) {
    case 'xlsx': {
      if (!file.cells || file.cells.length === 0) return { ok: false, reason: 'cannot_redact' };
      return finish(
        utf8(redactReportCells(file.cells)),
        withExtension(file.name, 'csv'),
        'text/csv',
        true,
      );
    }
    case 'pdf':
      return finish(file.bytes ?? new Uint8Array(), file.name, 'application/pdf', false);
    case 'image': {
      const mime = IMAGE_MIMES.has(file.imageMime ?? '') ? file.imageMime! : 'image/jpeg';
      return finish(file.bytes ?? new Uint8Array(), file.name || 'photo', mime, false);
    }
    default: {
      const text = file.text ?? (file.bytes ? decodeBytes(file.bytes).text : '');
      if (text.trim() === '') return { ok: false, reason: 'empty' };
      return finish(utf8(redactReportText(text)), file.name, TEXT_MIME[file.kind], true);
    }
  }
}
