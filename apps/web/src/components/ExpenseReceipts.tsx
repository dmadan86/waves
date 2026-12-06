'use client';

/**
 * The bill behind an expense (E2), and anything attached to it since (A44).
 *
 * The web could not show a receipt at all, which is the wrong way round: a
 * laptop is a far better place to read a printed bill than a phone, and "what
 * was this ₹4,820" is usually answered by looking at the thing rather than by
 * discussing it.
 *
 * Two kinds of image land here and they are gated differently, which is why
 * they resolve differently:
 *
 * - **The kept receipt** hangs off the expense version and is group-readable:
 *   a bill everybody is paying a share of is not a private document. It
 *   resolves by path.
 * - **Attachments** may be `group` or `parties`. The RLS policy decides which
 *   rows come back at all, and the party-only ones are addressed by *subject*
 *   so the edge function re-checks membership before it signs anything. Those
 *   live only on R2, so with R2 off they are simply not there yet — which is
 *   said out loud rather than shown as a broken tile.
 *
 * There is also `receipt_share_url` (E3) — a link to the author's own cloud
 * copy. It is not ours and not signed by us, so it is offered as a link out and
 * never loaded as an image.
 *
 * A payer or the author may add more images, and a payer or an admin may remove
 * one; the server decides both, so the buttons are an affordance and a refusal
 * is said rather than hidden.
 */

import { useEffect, useRef, useState } from 'react';
import { ExternalLink, ImageOff, Receipt as ReceiptIcon, X } from 'lucide-react';

import type { ExpenseVersion } from '@waves/api-client';

import { ImageViewer } from '@/components/ImageViewer';
import { useStrings } from '@/i18n-context';
import { fill } from '@/i18n';
import {
  attachReceipt,
  canAddAttachment,
  isAttachable,
  removeAttachment,
  type AttachmentVisibility,
} from '@/lib/expenseAttachments';
import { httpUrl } from '@/lib/safeUrl';
import { StorageCapError } from '@/lib/upload';
import { waves } from '@/lib/waves';

interface Tile {
  key: string;
  /** Resolved lazily; `undefined` is "still resolving", `null` is "gone". */
  url: string | null | undefined;
  label: string;
  partyOnly: boolean;
  /** Set on an attachment row (the kept bill has none), which is what can be removed. */
  attachment?: { id: string; path: string };
}

export function ExpenseReceipts({
  expenseId,
  groupId,
  version,
  canRemove = false,
}: {
  expenseId: string;
  groupId: string;
  version: ExpenseVersion;
  /** A payer or a group admin. */
  canRemove?: boolean;
}) {
  const { t } = useStrings();
  const p = t.parity;
  const [tiles, setTiles] = useState<Tile[] | null>(null);
  const [open, setOpen] = useState<Tile | null>(null);
  // Bumped after an add or a remove so the grid is read again.
  const [reload, setReload] = useState(0);
  const [canAdd, setCanAdd] = useState(false);
  const [visibility, setVisibility] = useState<AttachmentVisibility>('group');
  const [busy, setBusy] = useState(false);
  const addInput = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void canAddAttachment(expenseId)
      .then((ok) => active && setCanAdd(ok))
      .catch(() => active && setCanAdd(false));
    return () => {
      active = false;
    };
  }, [expenseId, reload]);

  const add = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    setProblem(null);
    try {
      for (const file of Array.from(list)) {
        if (!isAttachable(file)) {
          setProblem(p.receiptNotImage);
          continue;
        }
        await attachReceipt({ groupId, expenseId, file, visibility });
      }
    } catch (caught) {
      setProblem(
        caught instanceof StorageCapError
          ? p.receiptStorageFull
          : /ATTACHMENT_CAP/.test(String((caught as Error)?.message))
            ? p.receiptLimit
            : p.receiptAddFailed,
      );
    } finally {
      setBusy(false);
      setReload((n) => n + 1);
    }
  };

  const remove = async (tile: Tile) => {
    if (!tile.attachment) return;
    setProblem(null);
    try {
      await removeAttachment({
        expenseId,
        attachmentId: tile.attachment.id,
        storagePath: tile.attachment.path,
      });
      setReload((n) => n + 1);
    } catch {
      setProblem(p.receiptRemoveFailed);
    }
  };

  const receiptId = version.receipt_id ?? null;
  // Somebody else's cloud link, written by a group member. What it is allowed
  // to be is the browser's decision, not the writer's — see `httpUrl`.
  const shareUrl = httpUrl(version.receipt_share_url);

  useEffect(() => {
    let active = true;

    void (async () => {
      // Which images exist. Two independent reads, so they go together.
      const [row, attachments] = await Promise.all([
        receiptId ? waves.receipt(receiptId).catch(() => null) : null,
        waves.expenseAttachments(expenseId).catch(() => []),
      ]);
      if (!active) return;

      // Every URL here is separately signed, and a signature is a round trip.
      // Awaiting them in a row would add those trips together and hold every
      // tile behind the slowest one, so the grid is laid out first — each tile
      // in its resolving state — and each fills in as its own answer lands.
      const pending: { tile: Tile; sign: () => Promise<string | null> }[] = [];

      // The kept bill, if there is one. A receipt row with no path is a scan
      // that never finished uploading; it is not a tile.
      if (row?.storage_path) {
        const path = row.storage_path;
        pending.push({
          tile: {
            key: `receipt-${row.id}`,
            url: undefined,
            label: t.receipt.theBill,
            partyOnly: false,
          },
          sign: () => waves.imageUrl('receipts', path),
        });
      }

      // Anything attached since. A row that comes back is a row this reader is
      // allowed to see — the policy already decided that.
      for (const attachment of attachments) {
        const partyOnly = attachment.visibility === 'parties';
        const path = attachment.storage_path;
        pending.push({
          tile: {
            key: `attachment-${attachment.id}`,
            url: undefined,
            label: partyOnly ? t.receipt.partyOnly : t.receipt.attachment,
            partyOnly,
            attachment: { id: attachment.id, path },
          },
          sign: () =>
            partyOnly
              ? waves.restrictedImageUrl('expense-attachments', expenseId, path)
              : waves.imageUrl('expense-attachments', path),
        });
      }

      setTiles(pending.map((entry) => entry.tile));

      await Promise.all(
        pending.map(async ({ tile, sign }) => {
          const url = await sign().catch(() => null);
          if (!active) return;
          setTiles(
            (current) =>
              current?.map((each) => (each.key === tile.key ? { ...each, url } : each)) ?? current,
          );
        }),
      );
    })();

    return () => {
      active = false;
    };
  }, [expenseId, receiptId, reload, t.receipt.theBill, t.receipt.attachment, t.receipt.partyOnly]);

  // Nothing kept and nothing linked: the panel does not appear at all. An empty
  // "Receipt" heading on every expense that never had one is noise on the
  // screen people read most.
  if (tiles !== null && tiles.length === 0 && !shareUrl && !canAdd) return null;

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{t.receipt.title}</h2>
      </div>

      {tiles === null ? (
        <div className="receipt-grid">
          <span className="sk receipt-tile" />
        </div>
      ) : (
        <div className="receipt-grid">
          {tiles.map((tile) => (
            <div key={tile.key} className="receipt-cell">
              <ReceiptTile tile={tile} onOpen={() => setOpen(tile)} />
              {(canRemove || canAdd) && tile.attachment ? (
                <button
                  type="button"
                  className="btn soft receipt-tile-remove"
                  aria-label={fill(p.receiptRemove, { name: tile.label })}
                  onClick={() => void remove(tile)}
                >
                  <X size={14} strokeWidth={2} aria-hidden />
                </button>
              ) : null}
            </div>
          ))}
        </div>
      )}

      {canAdd ? (
        <div className="people" style={{ marginTop: 10 }}>
          <button
            type="button"
            className="btn soft"
            disabled={busy}
            onClick={() => addInput.current?.click()}
          >
            {busy ? p.receiptUploading : p.receiptAdd}
          </button>
          <input
            ref={addInput}
            type="file"
            accept="image/*"
            multiple
            hidden
            data-testid="receipt-add"
            onChange={(event) => {
              void add(event.target.files);
              event.target.value = '';
            }}
          />
          <select
            aria-label={p.receiptVisibility}
            value={visibility}
            onChange={(event) => setVisibility(event.target.value as AttachmentVisibility)}
          >
            <option value="group">{p.receiptGroup}</option>
            <option value="parties">{p.receiptParties}</option>
          </select>
        </div>
      ) : null}
      {problem ? (
        <p className="error" role="alert">
          {problem}
        </p>
      ) : null}

      {shareUrl ? (
        <a
          className="btn soft receipt-share"
          href={shareUrl}
          target="_blank"
          rel="noreferrer noopener"
        >
          <ExternalLink size={16} strokeWidth={1.75} aria-hidden />
          {t.receipt.openShared}
        </a>
      ) : null}

      {open?.url ? (
        <ImageViewer url={open.url} alt={open.label} onClose={() => setOpen(null)} />
      ) : null}
    </section>
  );
}

function ReceiptTile({ tile, onOpen }: { tile: Tile; onOpen: () => void }) {
  const { t } = useStrings();

  // Resolved to nothing: the image is on a backend this browser cannot reach
  // (a party-only attachment with R2 off), or it has been removed. Either way
  // it is a stated absence, not a broken tile.
  if (tile.url === null) {
    return (
      <div className="receipt-tile is-missing">
        <ImageOff size={20} strokeWidth={1.75} aria-hidden />
        <span>{tile.partyOnly ? t.receipt.notAvailableHere : t.receipt.missing}</span>
      </div>
    );
  }

  if (tile.url === undefined) return <span className="sk receipt-tile" />;

  return (
    <button type="button" className="receipt-tile" onClick={onOpen}>
      {/* A signed URL from a private bucket — see ImageViewer. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={tile.url} alt={tile.label} loading="lazy" />
      <span className="receipt-tile-label">
        <ReceiptIcon size={13} strokeWidth={2} aria-hidden />
        {tile.label}
      </span>
    </button>
  );
}
