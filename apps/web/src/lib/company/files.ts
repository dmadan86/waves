'use client';

/**
 * Company Files, the web port of the phone's data/companyFiles.ts: same tables, same RPCs, same private bucket.
 * Reads come from the sync mirror, where row-level security has already cut each row to the roles its visibility
 * names (a vendor login gets none). Writes are online RPCs; nothing here widens who can see a row.
 */
import { useMemo } from 'react';
import { rowsFor, SyncTable, type CompanyFileVisibility } from '@waves/core';

import {
  parseFiles,
  parseFolders,
  type CompanyFile,
  type CompanyFolder,
  type Row,
} from './filesRows';
import { useSync } from '@/lib/sync';
import { putImage } from '@/lib/upload';
import { supabase, waves } from '@/lib/waves';

export { type CompanyFile, type CompanyFolder } from './filesRows';
export const MAX_COMPANY_FILE_BYTES = 25 * 1024 * 1024;

export function useCompanyFiles(groupId: string): {
  folders: CompanyFolder[];
  files: CompanyFile[];
} {
  const { mirror } = useSync();
  return useMemo(
    () => ({
      folders: parseFolders(
        rowsFor(mirror, SyncTable.CompanyFileFolders, groupId) as unknown as Row[],
      ),
      files: parseFiles(rowsFor(mirror, SyncTable.CompanyFiles, groupId) as unknown as Row[]),
    }),
    [mirror, groupId],
  );
}

async function rpc(name: string, args: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
}

/** Every write the Files page makes; each pulls the change back so the list updates at once. */
export function useCompanyFileActions(groupId: string) {
  const { refresh } = useSync();
  const then = async (work: Promise<void>): Promise<void> => {
    await work;
    await refresh();
  };
  return {
    saveFolder: (i: { id?: string; name: string; visibility: CompanyFileVisibility }) =>
      then(
        rpc('waves_company_file_folder_set', {
          p_group_id: groupId,
          p_id: i.id ?? crypto.randomUUID(),
          p_name: i.name,
          p_visibility: i.visibility,
        }),
      ),
    deleteFolder: (id: string) => then(rpc('waves_company_file_folder_delete', { p_id: id })),
    addLink: (i: {
      name: string;
      url: string;
      visibility: CompanyFileVisibility;
      folderId: string | null;
    }) =>
      then(
        rpc('waves_company_file_create', {
          p_group_id: groupId,
          p_id: crypto.randomUUID(),
          p_folder_id: i.folderId,
          p_kind: 'link',
          p_name: i.name,
          p_visibility: i.visibility,
          p_url: i.url,
        }),
      ),
    update: (i: {
      file: CompanyFile;
      name: string;
      visibility: CompanyFileVisibility;
      url?: string;
    }) =>
      then(
        rpc('waves_company_file_update', {
          p_id: i.file.id,
          p_folder_id: i.file.folderId,
          p_name: i.name,
          p_visibility: i.visibility,
          p_url: i.file.kind === 'link' ? (i.url ?? i.file.url) : null,
        }),
      ),
    remove: (id: string) => then(rpc('waves_company_file_delete', { p_id: id })),
    /** Upload one picked file (private bucket, path `cf/<group>/<file>` like the phone), then register it. */
    upload: async (i: {
      file: File;
      name: string;
      mime: string;
      folderId: string | null;
      visibility: CompanyFileVisibility;
    }): Promise<void> => {
      const id = crypto.randomUUID();
      await putImage({
        bucket: 'company-entry-images',
        path: `cf/${groupId}/${id}`,
        body: i.file,
        contentType: i.mime,
        groupId,
        subjectId: id,
      });
      // An unregistered upload is swept as an orphan within a day, as on the phone.
      await then(
        rpc('waves_company_file_create', {
          p_group_id: groupId,
          p_id: id,
          p_folder_id: i.folderId,
          p_kind: 'file',
          p_name: i.name,
          p_visibility: i.visibility,
        }),
      );
    },
  };
}

/** A short-lived signed address for an uploaded file, resolved by file id (the server gates it); null when not visible. */
export const companyFileUrl = (file: CompanyFile): Promise<string | null> =>
  file.r2Key
    ? waves.restrictedImageUrl('company-entry-images', file.id, file.r2Key)
    : Promise.resolve(null);
