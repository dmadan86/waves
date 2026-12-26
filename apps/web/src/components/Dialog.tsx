'use client';

/**
 * One dialog for the whole app, on the native `<dialog>`: the browser traps
 * focus, closes on Escape and gives back focus; the enter and exit are CSS
 * (`dialog.dlg` in globals.css) — a modal on a wide screen, a bottom sheet
 * under 1024px, or a side panel with `side`. Replaces `confirm()` / `prompt()`.
 */

import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react';

export function Dialog({
  open,
  onClose,
  title,
  side = false,
  variant,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** A panel on the inline end instead of a centred modal. */
  side?: boolean;
  /** `palette`: top-anchored, no visible heading (the command palette). */
  variant?: 'palette';
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Unmounted while open: close it first (a layout cleanup runs before the element is
  // removed), or the browser never gives focus back to what opened it.
  useLayoutEffect(() => {
    const dialog = ref.current;
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={['dlg', side ? 'side' : '', variant ?? ''].filter(Boolean).join(' ')}
      aria-labelledby={titleId}
      // Escape: let the owner of `open` decide, so state and element agree.
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // A click on the backdrop lands on the dialog element itself.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dlg-body">
        <h2 id={titleId}>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

/** A yes/no question in the same dialog. `danger` styles the confirm button. */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog open={open} onClose={onCancel} title={title}>
      {message ? <p className="muted">{message}</p> : null}
      <div className="dlg-actions">
        <button type="button" className="btn soft" onClick={onCancel}>
          {cancelLabel}
        </button>
        <button type="button" className={danger ? 'btn danger' : 'btn'} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
