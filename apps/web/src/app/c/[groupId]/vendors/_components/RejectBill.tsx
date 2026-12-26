'use client';

/**
 * Declining a vendor's bill: two quick reasons that fill the note, or type your own. A reason is
 * required (the server refuses a decline without one) and is what the vendor reads under "Rejected".
 */
import { useState } from 'react';

import { vendorRejectReason } from '@waves/core';

import { useStrings } from '@/i18n-context';
import { Field } from './parts';

export function RejectBill({
  busy,
  error,
  onReject,
  onClose,
}: {
  busy: boolean;
  error?: string | null;
  onReject: (reason: string) => void;
  onClose: () => void;
}) {
  const { t } = useStrings();
  const s = t.company.vendors;
  const [note, setNote] = useState('');
  const reason = vendorRejectReason(note);
  return (
    <div className="panel">
      <h2>{s.rejectWhy}</h2>
      <div className="row-field">
        {[s.rejectWrongAmount, s.rejectNotOurs].map((label) => (
          <button
            key={label}
            type="button"
            className={note === label ? 'btn brand' : 'btn soft'}
            aria-pressed={note === label}
            disabled={busy}
            onClick={() => setNote(label)}
          >
            {label}
          </button>
        ))}
      </div>
      <Field label={s.note} value={note} onChange={setNote} maxLength={500} />
      {reason ? null : <p className="sub">{s.rejectNeedsReason}</p>}
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
      <div className="row-field">
        <button
          type="button"
          className="btn brand"
          disabled={!reason || busy}
          onClick={() => reason && onReject(reason)}
        >
          {s.reject}
        </button>
        <button type="button" className="btn soft" disabled={busy} onClick={onClose}>
          {s.close}
        </button>
      </div>
    </div>
  );
}
