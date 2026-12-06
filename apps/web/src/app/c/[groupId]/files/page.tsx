'use client';

import { useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  companyFileType,
  filterCompanyFiles,
  normaliseLinkUrl,
  uploadMime,
  visibilityChoices,
  type CompanyFileFilter,
  type CompanyFileVisibility,
} from '@waves/core';

import { CompanyPage, useCompanyText } from '@/components/CompanyPage';
import { fill } from '@/i18n';
import {
  companyFileUrl,
  MAX_COMPANY_FILE_BYTES,
  useCompanyFileActions,
  useCompanyFiles,
  type CompanyFile,
  type CompanyFolder,
} from '@/lib/company/files';
import { filesStrings } from '@/lib/company/b57Strings';
import { useLocalized } from '@/lib/company/localized';
import { formatBytes } from '@/lib/company/storage';
import { useCompanyView } from '@/lib/company/view';
import { StorageCapError } from '@/lib/upload';

/** What the one form is doing: a folder or link (new or edit), naming an upload, or renaming a file. */
type Edit =
  | { mode: 'folder'; folder?: CompanyFolder }
  | { mode: 'link'; file?: CompanyFile }
  | { mode: 'file'; file: CompanyFile }
  | { mode: 'upload'; file: File; mime: string };

const editKey = (e: Edit): string =>
  e.mode === 'upload'
    ? e.file.name
    : e.mode === 'folder'
      ? `folder:${e.folder?.id ?? ''}`
      : `${e.mode}:${e.file?.id ?? ''}`;

const FILTERS: CompanyFileFilter[] = ['all', 'documents', 'images', 'sheets', 'links', 'others'];

export default function CompanyFilesPage() {
  const { groupId } = useParams<{ groupId: string }>();
  const view = useCompanyView(groupId);
  const { locale } = useCompanyText(view.currency);
  const s = useLocalized(filesStrings);
  const { folders, files } = useCompanyFiles(groupId);
  const actions = useCompanyFileActions(groupId);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [filter, setFilter] = useState<CompanyFileFilter>('all');
  const [query, setQuery] = useState('');
  const [edit, setEdit] = useState<Edit | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Same rules as the phone: owners and managers add; a manager edits only their own; the server decides in the end.
  const canAdd = (view.isOwner || view.isManager) && !view.suspended;
  const canEdit = (createdBy: string) =>
    !view.suspended && (view.isOwner || (view.isManager && createdBy === view.me?.id));
  const folder = folders.find((f) => f.id === folderId) ?? null;
  const searching = query.trim() !== '' || filter !== 'all';

  const shownFiles = useMemo(
    () =>
      filterCompanyFiles(
        searching ? files : files.filter((f) => f.folderId === folderId),
        filter,
        query,
      ),
    [files, folderId, filter, query, searching],
  );
  const shownFolders =
    folderId !== null || filter !== 'all'
      ? []
      : folders.filter((f) => f.name.toLowerCase().includes(query.trim().toLowerCase()));

  const visLabel: Record<CompanyFileVisibility, string> = {
    everyone: s.visEveryone,
    managers: s.visManagers,
    owners: s.visOwners,
  };
  const typeLabel = {
    documents: s.documents,
    images: s.images,
    sheets: s.sheets,
    links: s.links,
    others: s.others,
  };
  const date = (iso: string) =>
    new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short' });

  const guard = async (work: () => Promise<void>, fallback: string): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await work();
      return true;
    } catch (caught) {
      setError(
        caught instanceof StorageCapError
          ? s.storageFull
          : caught instanceof Error && caught.message.includes('INVALID_DATA')
            ? s.linkUrlBad
            : fallback,
      );
      return false;
    } finally {
      setBusy(false);
    }
  };

  const pick = (list: FileList | null) => {
    const file = list?.[0];
    if (!file) return;
    setError(null);
    if (file.size > MAX_COMPANY_FILE_BYTES) return setError(s.tooBig);
    const mime = uploadMime(file.name, file.type);
    if (!mime) return setError(s.badType);
    setEdit({ mode: 'upload', file, mime });
  };

  const open = async (file: CompanyFile) => {
    // Only web addresses ever open, whatever the row says.
    if (file.kind === 'link') {
      if (file.url && /^https?:\/\//i.test(file.url))
        window.open(file.url, '_blank', 'noopener,noreferrer');
      return;
    }
    // Opened before the async lookup so the browser does not treat it as a pop-up.
    const tab = window.open('', '_blank');
    await guard(async () => {
      const url = await companyFileUrl(file);
      if (!url || !tab) {
        tab?.close();
        throw new Error('open');
      }
      tab.opener = null;
      tab.location.href = url;
    }, s.openFailed);
  };

  const remove = async (kind: 'file' | 'folder', id: string) => {
    setConfirming(null);
    const ok = await guard(
      () => (kind === 'file' ? actions.remove(id) : actions.deleteFolder(id)),
      s.saveFailed,
    );
    if (ok && kind === 'folder' && folderId === id) setFolderId(null);
  };

  const save = async (v: { name: string; url: string; visibility: CompanyFileVisibility }) => {
    if (!edit) return;
    const done = await guard(
      () => {
        if (edit.mode === 'folder')
          return actions.saveFolder({
            id: edit.folder?.id,
            name: v.name,
            visibility: v.visibility,
          });
        if (edit.mode === 'link' && edit.file)
          return actions.update({
            file: edit.file,
            name: v.name,
            visibility: v.visibility,
            url: v.url,
          });
        if (edit.mode === 'link')
          return actions.addLink({ name: v.name, url: v.url, visibility: v.visibility, folderId });
        if (edit.mode === 'file')
          return actions.update({ file: edit.file, name: v.name, visibility: v.visibility });
        return actions.upload({
          file: edit.file,
          name: v.name,
          mime: edit.mime,
          folderId,
          visibility: v.visibility,
        });
      },
      edit.mode === 'upload' ? s.uploadFailed : s.saveFailed,
    );
    if (done) setEdit(null);
  };

  const menu = (
    label: string,
    createdBy: string,
    onEdit: () => void,
    onDelete: () => void,
    id: string,
  ) =>
    canEdit(createdBy) ? (
      confirming === id ? (
        <span role="group" aria-label={label} style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn"
            disabled={busy}
            aria-label={`${s.del}: ${label}`}
            onClick={onDelete}
          >
            {s.del}
          </button>
          <button type="button" className="btn soft" onClick={() => setConfirming(null)}>
            {s.cancel}
          </button>
        </span>
      ) : (
        <span
          role="group"
          aria-label={fill(s.actions, { name: label })}
          style={{ display: 'flex', gap: 8 }}
        >
          <button type="button" className="btn soft" onClick={onEdit}>
            {s.edit}
          </button>
          <button type="button" className="btn soft" onClick={() => setConfirming(id)}>
            {s.del}
          </button>
        </span>
      )
    ) : null;

  const empty = folders.length === 0 && files.length === 0;
  const nothingHere = shownFiles.length === 0 && shownFolders.length === 0;
  return (
    <CompanyPage
      groupId={groupId}
      title={folder ? folder.name : s.title}
      actions={
        folder ? (
          <button type="button" className="btn soft" onClick={() => setFolderId(null)}>
            {s.allFiles}
          </button>
        ) : undefined
      }
    >
      {view.suspended ? <p className="faint">{s.readOnly}</p> : null}
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}

      {canAdd ? (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <label className="btn brand">
            {s.upload}
            <input
              type="file"
              hidden
              disabled={busy}
              onChange={(e) => {
                pick(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
          <button type="button" className="btn soft" onClick={() => setEdit({ mode: 'link' })}>
            {s.addLink}
          </button>
          {folderId === null ? (
            <button type="button" className="btn soft" onClick={() => setEdit({ mode: 'folder' })}>
              {s.newFolder}
            </button>
          ) : null}
        </div>
      ) : null}

      {edit ? (
        <EditForm
          key={editKey(edit)}
          edit={edit}
          s={s}
          visLabel={visLabel}
          role={view.isOwner ? 'admin' : 'manager'}
          folderVisibility={folder?.visibility ?? 'everyone'}
          busy={busy}
          onSave={save}
          onClose={() => setEdit(null)}
        />
      ) : null}

      <div className="field">
        <label htmlFor="files-search">{s.search}</label>
        <input
          id="files-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={s.search}
        />
      </div>
      <div role="group" aria-label={s.title} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            className={filter === f ? 'btn brand' : 'btn soft'}
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
          >
            {f === 'all' ? s.all : typeLabel[f]}
          </button>
        ))}
      </div>

      {empty ? (
        <section className="panel">
          <strong>{s.empty}</strong>
          <p className="faint">{s.emptyBody}</p>
        </section>
      ) : nothingHere ? (
        <section className="panel">
          <p className="faint">{folder && !searching ? s.emptyFolder : s.noMatches}</p>
        </section>
      ) : (
        <section className="panel">
          {shownFolders.map((f) => (
            <div key={f.id} className="item">
              <button
                type="button"
                className="grow"
                style={{
                  textAlign: 'start',
                  background: 'none',
                  border: 0,
                  color: 'inherit',
                  cursor: 'pointer',
                }}
                onClick={() => setFolderId(f.id)}
              >
                <span className="title">{f.name}</span>
                <span className="meta">
                  {s.folder} ·{' '}
                  {fill(s.folderItems, {
                    n: String(files.filter((x) => x.folderId === f.id).length),
                  })}
                  {f.visibility === 'everyone' ? '' : ` · ${visLabel[f.visibility]}`}
                </span>
              </button>
              {menu(
                f.name,
                f.createdBy,
                () => setEdit({ mode: 'folder', folder: f }),
                () => void remove('folder', f.id),
                `folder:${f.id}`,
              )}
            </div>
          ))}
          {shownFiles.map((f) => (
            <div key={f.id} className="item">
              <button
                type="button"
                className="grow"
                style={{
                  textAlign: 'start',
                  background: 'none',
                  border: 0,
                  color: 'inherit',
                  cursor: 'pointer',
                }}
                disabled={busy}
                onClick={() => void open(f)}
              >
                <span className="title">{f.name}</span>
                <span className="meta">
                  {typeLabel[companyFileType(f)]} ·{' '}
                  {f.kind === 'link'
                    ? (f.url?.replace(/^https?:\/\//i, '').split('/')[0] ?? '')
                    : formatBytes(f.sizeBytes, locale)}{' '}
                  · {date(f.createdAt)}
                  {f.visibility === 'everyone' ? '' : ` · ${visLabel[f.visibility]}`}
                </span>
              </button>
              {menu(
                f.name,
                f.createdBy,
                () =>
                  setEdit(
                    f.kind === 'link' ? { mode: 'link', file: f } : { mode: 'file', file: f },
                  ),
                () => void remove('file', f.id),
                `file:${f.id}`,
              )}
            </div>
          ))}
        </section>
      )}
      {confirming ? (
        <p className="faint" role="status">
          {confirming.startsWith('folder:')
            ? fill(s.deleteFolderTitle, {
                name: folders.find((f) => `folder:${f.id}` === confirming)?.name ?? '',
              }) +
              ' ' +
              s.deleteFolderBody
            : fill(s.deleteFileTitle, {
                name: files.find((f) => `file:${f.id}` === confirming)?.name ?? '',
              }) +
              ' ' +
              s.deleteFileBody}
        </p>
      ) : null}
    </CompanyPage>
  );
}

function EditForm({
  edit,
  s,
  visLabel,
  role,
  folderVisibility,
  busy,
  onSave,
  onClose,
}: {
  edit: Edit;
  s: ReturnType<typeof useLocalized<typeof filesStrings.en>>;
  visLabel: Record<CompanyFileVisibility, string>;
  role: 'admin' | 'manager';
  folderVisibility: CompanyFileVisibility;
  busy: boolean;
  onSave: (v: { name: string; url: string; visibility: CompanyFileVisibility }) => Promise<void>;
  onClose: () => void;
}) {
  const existing = edit.mode === 'link' || edit.mode === 'file' ? edit.file : undefined;
  const folder = edit.mode === 'folder' ? edit.folder : undefined;
  const [name, setName] = useState(
    edit.mode === 'upload' ? edit.file.name : (existing?.name ?? folder?.name ?? ''),
  );
  const [url, setUrl] = useState(existing?.url ?? '');
  const [visibility, setVisibility] = useState<CompanyFileVisibility>(
    existing?.visibility ?? folder?.visibility ?? folderVisibility,
  );
  const cleanUrl = edit.mode === 'link' ? normaliseLinkUrl(url) : '';
  const urlBad = edit.mode === 'link' && url.trim() !== '' && cleanUrl === null;
  const ready = name.trim() !== '' && (edit.mode !== 'link' || cleanUrl !== null);
  const hint: Record<CompanyFileVisibility, string> = {
    everyone: s.visEveryoneHint,
    managers: s.visManagersHint,
    owners: s.visOwnersHint,
  };
  const nameLabel =
    edit.mode === 'folder' ? s.folderName : edit.mode === 'link' ? s.linkName : s.fileName;
  return (
    <form
      className="panel"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) void onSave({ name: name.trim(), url: cleanUrl ?? '', visibility });
      }}
    >
      <h2>
        {edit.mode === 'folder'
          ? folder
            ? s.rename
            : s.newFolder
          : edit.mode === 'link'
            ? existing
              ? s.editLink
              : s.addLink
            : edit.mode === 'upload'
              ? s.upload
              : s.rename}
      </h2>
      <div className="field">
        <label htmlFor="files-name">{nameLabel}</label>
        <input
          id="files-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={edit.mode === 'folder' ? 80 : 120}
          autoFocus
        />
      </div>
      {edit.mode === 'link' ? (
        <div className="field">
          <label htmlFor="files-url">{s.linkUrl}</label>
          <input
            id="files-url"
            type="url"
            inputMode="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            maxLength={2048}
            aria-invalid={urlBad}
            aria-describedby={urlBad ? 'files-url-bad' : undefined}
          />
          {urlBad ? (
            <p id="files-url-bad" role="alert" className="error">
              {s.linkUrlBad}
            </p>
          ) : null}
        </div>
      ) : null}
      <fieldset>
        <legend>{s.whoSees}</legend>
        {visibilityChoices(role).map((choice) => (
          <label key={choice} style={{ display: 'block' }}>
            <input
              type="radio"
              name="files-visibility"
              checked={visibility === choice}
              onChange={() => setVisibility(choice)}
            />{' '}
            {visLabel[choice]} <span className="faint">{hint[choice]}</span>
          </label>
        ))}
      </fieldset>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="submit" className="btn brand" disabled={busy || !ready}>
          {busy
            ? edit.mode === 'upload'
              ? s.uploading
              : s.saving
            : edit.mode === 'upload'
              ? s.upload
              : s.save}
        </button>
        <button type="button" className="btn soft" onClick={onClose}>
          {s.cancel}
        </button>
      </div>
    </form>
  );
}
