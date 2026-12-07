'use client';

/**
 * Choosing receipt images: a button (keyboard and screen-reader friendly) and a
 * drop target, with a thumbnail and a remove button for each one chosen. The
 * pictures are only held here; the expense form uploads them once the expense is
 * saved, because an attachment hangs off an expense that has to exist first.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';

import { fill } from '@/i18n';
import { useStrings } from '@/i18n-context';
import { isAttachable, type AttachmentVisibility } from '@/lib/expenseAttachments';

export function ReceiptPicker({
  files,
  onChange,
  visibility,
  onVisibility,
  max,
  children,
}: {
  files: readonly File[];
  onChange: (files: File[]) => void;
  visibility: AttachmentVisibility;
  onVisibility: (value: AttachmentVisibility) => void;
  max: number;
  /** Extra actions beside the add button (the scan button). */
  children?: React.ReactNode;
}) {
  const { t } = useStrings();
  const p = t.parity;
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const previews = useMemo(() => files.map((file) => URL.createObjectURL(file)), [files]);
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);

  const take = (list: FileList | null) => {
    if (!list) return;
    const picked = Array.from(list);
    const good = picked.filter(isAttachable);
    setNote(
      good.length < picked.length ? p.receiptNotImage : files.length >= max ? p.receiptLimit : null,
    );
    onChange([...files, ...good].slice(0, max));
  };

  return (
    <div
      className="receipt-picker"
      data-over={over || undefined}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        take(event.dataTransfer.files);
      }}
    >
      <div className="people">
        <button
          type="button"
          className="btn soft"
          onClick={() => input.current?.click()}
          disabled={files.length >= max}
        >
          {p.receiptAdd}
        </button>
        {children}
        <span className="faint">{p.receiptDrop}</span>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          data-testid="receipt-input"
          onChange={(event) => {
            take(event.target.files);
            event.target.value = '';
          }}
        />
      </div>

      {files.length > 0 ? (
        <>
          <ul className="receipt-grid">
            {files.map((file, index) => (
              <li key={`${file.name}-${file.size}-${index}`} className="receipt-tile">
                {/* A local object URL for a file the person just chose. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={previews[index]} alt={file.name} />
                <button
                  type="button"
                  className="btn soft"
                  aria-label={fill(p.receiptRemove, { name: file.name })}
                  onClick={() => onChange(files.filter((_, at) => at !== index))}
                >
                  <X size={14} strokeWidth={2} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          <label className="field">
            <span className="field-label">{p.receiptVisibility}</span>
            <select
              value={visibility}
              onChange={(event) => onVisibility(event.target.value as AttachmentVisibility)}
            >
              <option value="group">{p.receiptGroup}</option>
              <option value="parties">{p.receiptParties}</option>
            </select>
          </label>
          <p className="faint">{p.receiptsAfterSave}</p>
        </>
      ) : null}
      {note ? (
        <p className="error" role="alert">
          {note}
        </p>
      ) : null}
    </div>
  );
}
