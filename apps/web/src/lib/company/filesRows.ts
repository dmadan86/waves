/** Company Files rows as the sync mirror holds them, parsed into plain objects (pure; no browser or network). */
import type { CompanyFileVisibility } from '@waves/core';

export interface CompanyFolder {
  readonly id: string;
  readonly name: string;
  readonly visibility: CompanyFileVisibility;
  readonly createdBy: string;
}
export interface CompanyFile {
  readonly id: string;
  readonly folderId: string | null;
  readonly kind: 'file' | 'link';
  readonly name: string;
  readonly url: string | null;
  readonly r2Key: string | null;
  readonly sizeBytes: number;
  readonly mime: string | null;
  readonly visibility: CompanyFileVisibility;
  readonly createdBy: string;
  readonly createdAt: string;
}

export type Row = Record<string, unknown>;

export function parseFolders(rows: readonly Row[]): CompanyFolder[] {
  return rows
    .filter((r) => r.deleted_at == null)
    .map((r) => ({
      id: r.id as string,
      name: String(r.name),
      visibility: r.visibility as CompanyFileVisibility,
      createdBy: r.created_by as string,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function parseFiles(rows: readonly Row[]): CompanyFile[] {
  return rows
    .filter((r) => r.deleted_at == null)
    .map((r) => ({
      id: r.id as string,
      folderId: (r.folder_id as string | null) ?? null,
      kind: r.kind as 'file' | 'link',
      name: String(r.name),
      url: (r.url as string | null) ?? null,
      r2Key: (r.r2_key as string | null) ?? null,
      sizeBytes: Number(r.size_bytes ?? 0),
      mime: (r.mime as string | null) ?? null,
      visibility: r.visibility as CompanyFileVisibility,
      createdBy: r.created_by as string,
      createdAt: String(r.created_at ?? ''),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
