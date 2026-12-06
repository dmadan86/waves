'use client';

/**
 * The payment screenshots on one settlement: up to two, visible to the payer
 * and the payee only. Private storage lives on R2, so with it off the control
 * says so rather than offering an upload that cannot work.
 */

import { useEffect, useRef, useState } from 'react';

import type { SettlementProof } from '@waves/api-client';

import { useStrings } from '@/i18n-context';
import { friendlyError } from '@/lib/errors';
import { putImage, StorageCapError } from '@/lib/upload';
import { waves } from '@/lib/waves';

/** Proofs one payment can carry; the attach RPC enforces the same number. */
export const MAX_PROOFS = 2;
export const r2Enabled = process.env.NEXT_PUBLIC_R2_ENABLED === 'true';

export function SettlementProofs({
  groupId,
  settlementId,
  isParty,
  quiet = false,
}: {
  groupId: string;
  settlementId: string;
  /** Only the payer and the payee may add or remove. */
  isParty: boolean;
  /** The caller says "needs cloud storage" once for the whole list. */
  quiet?: boolean;
}) {
  const { t } = useStrings();
  const g = t.groupsDepth;
  const [proofs, setProofs] = useState<SettlementProof[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const load = async () => setProofs(await waves.settlementProofs(settlementId));

  useEffect(() => {
    // Not a party: RLS would hand back nothing, so do not ask.
    if (!isParty) return;
    let active = true;
    void waves
      .settlementProofs(settlementId)
      .then((rows) => active && setProofs(rows))
      .catch(() => active && setProofs([]));
    return () => {
      active = false;
    };
  }, [settlementId, isParty]);

  if (!isParty) return null;

  const view = async (proof: SettlementProof) => {
    const url = await waves.restrictedImageUrl(
      'settlement-proofs',
      settlementId,
      proof.storage_path,
    );
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
  };

  const add = async (file: File) => {
    setBusy(true);
    setNote(null);
    const ext = file.type === 'image/webp' ? 'webp' : file.type === 'image/png' ? 'png' : 'jpg';
    const path = `${settlementId}/${crypto.randomUUID()}.${ext}`;
    try {
      await putImage({
        bucket: 'settlement-proofs',
        path,
        body: file,
        contentType: file.type || 'image/jpeg',
        groupId,
        subjectId: settlementId,
      });
      await waves.attachSettlementProof({ settlementId, storagePath: path });
      await load();
    } catch (caught) {
      setNote(
        caught instanceof StorageCapError
          ? g.proofFull
          : friendlyError(caught, 'web.settle.proof', {
              fallback: t.errors.couldNotSave,
              offline: t.errors.offline,
            }),
      );
    } finally {
      setBusy(false);
    }
  };

  const remove = async (proof: SettlementProof) => {
    setBusy(true);
    try {
      await waves.removeSettlementProof(proof.id);
      await load();
    } catch (caught) {
      setNote(
        friendlyError(caught, 'web.settle.proofRemove', {
          fallback: t.errors.couldNotSave,
          offline: t.errors.offline,
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  const list = proofs ?? [];
  return (
    <span className="pending-actions">
      {list.map((proof) => (
        <span key={proof.id}>
          <button type="button" className="btn soft" onClick={() => void view(proof)}>
            {g.proofView}
          </button>
          <button
            type="button"
            className="btn soft"
            disabled={busy}
            onClick={() => void remove(proof)}
          >
            {g.proofRemove}
          </button>
        </span>
      ))}
      {!r2Enabled ? (
        list.length === 0 && !quiet ? (
          <span className="faint">{g.proofNeedsCloud}</span>
        ) : null
      ) : list.length < MAX_PROOFS ? (
        <>
          <button
            type="button"
            className="btn soft"
            disabled={busy}
            onClick={() => picker.current?.click()}
          >
            {busy ? g.proofBusy : g.proofAdd}
          </button>
          <input
            ref={picker}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void add(file);
            }}
          />
        </>
      ) : null}
      {note ? (
        <span className="error" role="alert">
          {note}
        </span>
      ) : null}
    </span>
  );
}
