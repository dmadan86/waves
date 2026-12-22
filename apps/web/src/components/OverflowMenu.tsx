'use client';

/**
 * The ⋮ pop-up: a button that opens a short list of links. Escape or an outside
 * press closes it and returns focus; arrow keys walk the items.
 */

import Link from 'next/link';
import { MoreHorizontal } from 'lucide-react';

import { useMenu } from '@/lib/useMenu';

export interface OverflowItem {
  label: string;
  href: string;
}

export function OverflowMenu({ label, items }: { label: string; items: OverflowItem[] }) {
  const { open, setOpen, button, root } = useMenu();

  if (items.length === 0) return null;
  return (
    <div {...root} className="acct">
      <button
        ref={button}
        type="button"
        className="icon-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen((was) => !was)}
      >
        <MoreHorizontal size={18} strokeWidth={1.75} aria-hidden />
      </button>
      {open ? (
        <div role="menu" aria-label={label} className="acct-menu">
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              role="menuitem"
              className="acct-item"
              onClick={() => setOpen(false)}
            >
              {item.label}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}
