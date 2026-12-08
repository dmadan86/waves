'use client';

import type { ReactNode } from 'react';

/** Period and track pickers; a GET form that submits as soon as one changes. */
export function Filters({ children }: { children: ReactNode }) {
  return (
    <form
      method="get"
      action="/updates"
      className="toolbar"
      onChange={(e) => e.currentTarget.requestSubmit()}
    >
      {children}
    </form>
  );
}
