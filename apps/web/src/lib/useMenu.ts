'use client';

/**
 * The keyboard and focus rules every pop-up menu shares: opening moves focus to
 * the first item, the arrows, Home and End walk the items, Escape closes and
 * gives focus back to the button, and Tab out or an outside press closes.
 *
 * Spread `root` on the element that holds the button and the `role="menu"`.
 */

import { useEffect, useRef, useState, type RefObject } from 'react';

export interface Menu {
  open: boolean;
  setOpen: (open: boolean | ((was: boolean) => boolean)) => void;
  button: RefObject<HTMLButtonElement | null>;
  root: {
    ref: RefObject<HTMLDivElement | null>;
    onKeyDown: (event: React.KeyboardEvent) => void;
    onBlur: (event: React.FocusEvent) => void;
  };
}

export function useMenu(): Menu {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // An item can be drawn for one width only (`only-narrow`); a hidden one cannot take focus.
  const items = () =>
    [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])].filter(
      (item) => getComputedStyle(item).display !== 'none',
    );

  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const away = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    // On the document: the menu must close even if a press moved focus off its items.
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  function onKeyDown(event: React.KeyboardEvent) {
    if (!open) return;
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to =
      event.key === 'ArrowDown'
        ? (at + 1) % all.length
        : event.key === 'ArrowUp'
          ? (at <= 0 ? all.length : at) - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? all.length - 1
              : null;
    if (to === null) return;
    event.preventDefault();
    all[to]?.focus();
  }

  function onBlur(event: React.FocusEvent) {
    // No new target means the press landed on something that takes no focus (Safari never
    // focuses a pressed link): closing here would remove the item before its click.
    const next = event.relatedTarget as Node | null;
    if (next && !ref.current?.contains(next)) setOpen(false);
  }

  return { open, setOpen, button, root: { ref, onKeyDown, onBlur } };
}
