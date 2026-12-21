import { sha256 } from '@noble/hashes/sha2.js';

export const BODY_VERSION = 2;

export interface BackupCapture {
  readonly id: string;
  readonly data: Record<string, unknown>;
  readonly createdAt: string;
  readonly deletedAt: string | null;
}

export interface BackupTag {
  readonly id: string;
  readonly data: Record<string, unknown>;
  readonly deletedAt: string | null;
}

export interface BodyCounts {
  records: number;
  captures: number;
  tags: number;
  couple: number;
  files: number;
}

type BodyCollections = {
  records?: readonly unknown[];
  captures?: readonly unknown[];
  tags?: readonly unknown[];
  couple?: readonly unknown[];
  files?: readonly unknown[];
};

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// Code-unit order (what a bare sort() does), kept locale-independent so digests match across phones.
const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object)
      .sort(byCodeUnit)
      .filter((key) => object[key] !== undefined) // JSON.stringify drops these, so the digest must too
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

const hash = (value: string): string => hex(sha256(new TextEncoder().encode(value)));

export function countsOf(body: BodyCollections): BodyCounts {
  return {
    records: body.records?.length ?? 0,
    captures: body.captures?.length ?? 0,
    tags: body.tags?.length ?? 0,
    couple: body.couple?.length ?? 0,
    files: body.files?.length ?? 0,
  };
}

const identity = (kind: keyof BodyCounts, item: unknown): string => {
  if (item === null || typeof item !== 'object') return '';
  const row = item as Record<string, unknown>;
  if (kind === 'files') return `${String(row.hash ?? '')}\0${String(row.path ?? '')}`;
  const key = kind === 'couple' ? 'groupId' : 'id';
  return String(row[key] ?? '');
};

export function digestOf(body: BodyCollections): string {
  const kinds: (keyof BodyCounts)[] = ['records', 'captures', 'tags', 'couple', 'files'];
  const content = kinds
    .map((kind) => {
      const items = body[kind] ?? [];
      const entries = items
        .map((item) => `${identity(kind, item)}\0${hash(canonicalJson(item))}`)
        .sort(byCodeUnit);
      return `${kind}\n${entries.join('\n')}`;
    })
    .join('\n');
  return hash(content);
}

export function stampV2<T extends object & BodyCollections>(
  body: T,
): T & {
  bodyVersion: 2;
  counts: BodyCounts;
  digest: string;
  captures: readonly unknown[];
  tags: readonly unknown[];
} {
  const stamped = { ...body, captures: body.captures ?? [], tags: body.tags ?? [] };
  return {
    ...stamped,
    bodyVersion: BODY_VERSION,
    counts: countsOf(stamped),
    digest: digestOf(stamped),
  };
}

export type BodyCheck =
  | { ok: true; version: 1 | 2; ext: Record<string, unknown> }
  | {
      ok: false;
      reason: 'newer-version' | 'bad-version' | 'count-mismatch' | 'digest-mismatch' | 'malformed';
      detail: string;
    };

const KNOWN = new Set([
  'ownerId',
  'createdAt',
  'records',
  'couple',
  'files',
  'docIndex',
  'captures',
  'tags',
  'bodyVersion',
  'counts',
  'digest',
]);

export function checkBody(raw: unknown, sanitized: BodyCollections): BodyCheck {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, reason: 'malformed', detail: 'body must be an object' };
  }
  const body = raw as Record<string, unknown> & BodyCollections;
  const ext = Object.fromEntries(Object.entries(body).filter(([key]) => !KNOWN.has(key)));
  const version = body.bodyVersion;
  if (version === undefined || version === 1) return { ok: true, version: 1, ext };
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, reason: 'bad-version', detail: 'bodyVersion must be a positive integer' };
  }
  if (version > BODY_VERSION)
    return { ok: false, reason: 'newer-version', detail: `unsupported bodyVersion ${version}` };
  const counts = body.counts;
  if (
    !counts ||
    typeof counts !== 'object' ||
    Array.isArray(counts) ||
    typeof body.digest !== 'string' ||
    !['records', 'captures', 'tags', 'couple', 'files'].every(
      (key) =>
        Number.isInteger((counts as Record<string, unknown>)[key]) &&
        ((counts as Record<string, number>)[key] ?? -1) >= 0,
    )
  ) {
    return { ok: false, reason: 'malformed', detail: 'v2 body requires valid counts and digest' };
  }
  const actual = countsOf(body);
  if (
    Object.keys(actual).some(
      (key) => actual[key as keyof BodyCounts] !== (counts as BodyCounts)[key as keyof BodyCounts],
    )
  ) {
    return { ok: false, reason: 'count-mismatch', detail: 'counts do not match raw arrays' };
  }
  // Counts authenticate the raw arrays; checking the retained rows too ensures
  // callers cannot silently restore a shortened body after dropping bad rows.
  const kept = countsOf(sanitized);
  if (
    Object.keys(kept).some(
      (key) => kept[key as keyof BodyCounts] !== actual[key as keyof BodyCounts],
    )
  ) {
    return {
      ok: false,
      reason: 'count-mismatch',
      detail: 'sanitized arrays differ from raw arrays',
    };
  }
  if (digestOf(body) !== body.digest)
    return { ok: false, reason: 'digest-mismatch', detail: 'body digest does not match' };
  return { ok: true, version: 2, ext };
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function sanitizeCaptures(raw: unknown): BackupCapture[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (row): row is Record<string, unknown> =>
        object(row) &&
        typeof row.id === 'string' &&
        row.id.length > 0 &&
        object(row.data) &&
        (row.deletedAt === null || typeof row.deletedAt === 'string'),
    )
    .map((row) => ({
      id: row.id as string,
      data: row.data as Record<string, unknown>,
      createdAt: typeof row.createdAt === 'string' ? row.createdAt : '',
      deletedAt: row.deletedAt as string | null,
    }));
}

export function sanitizeTags(raw: unknown): BackupTag[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (row): row is Record<string, unknown> =>
        object(row) &&
        typeof row.id === 'string' &&
        row.id.length > 0 &&
        object(row.data) &&
        (row.deletedAt === null || typeof row.deletedAt === 'string'),
    )
    .map((row) => ({
      id: row.id as string,
      data: row.data as Record<string, unknown>,
      deletedAt: row.deletedAt as string | null,
    }));
}

export interface ExtraPlan {
  captures: BackupCapture[];
  tags: BackupTag[];
  capturesAlreadyHere: number;
  tagsAlreadyHere: number;
  deleted: number;
}

function extras<T extends { id: string; deletedAt: string | null }>(
  local: ReadonlySet<string>,
  rows: readonly T[],
): { add: T[]; already: number; deleted: number } {
  const seen = new Set<string>();
  let already = 0;
  let deleted = 0;
  const add: T[] = [];
  const sorted = [...rows].sort(
    (a, b) =>
      a.id.localeCompare(b.id) ||
      ('createdAt' in a ? String(a.createdAt) : '').localeCompare(
        'createdAt' in b ? String(b.createdAt) : '',
      ),
  );
  for (const row of sorted) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.deletedAt !== null) {
      deleted++;
      continue;
    }
    if (local.has(row.id)) {
      already++;
      continue;
    }
    add.push(row);
  }
  return { add, already, deleted };
}

export function planExtras(
  localCaptureIds: ReadonlySet<string>,
  localTagIds: ReadonlySet<string>,
  body: { captures?: readonly BackupCapture[]; tags?: readonly BackupTag[] },
): ExtraPlan {
  const captures = extras(localCaptureIds, body.captures ?? []);
  const tags = extras(localTagIds, body.tags ?? []);
  return {
    captures: captures.add,
    tags: tags.add,
    capturesAlreadyHere: captures.already,
    tagsAlreadyHere: tags.already,
    deleted: captures.deleted + tags.deleted,
  };
}
