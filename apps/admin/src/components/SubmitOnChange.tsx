'use client';

import type { ReactNode } from 'react';

/**
 * A `<select>` that applies its form as soon as it changes. Without script it is
 * a plain select, and the form's own submit button still applies it.
 */
export function SubmitOnChange({
  name,
  defaultValue,
  label,
  children,
}: {
  name: string;
  defaultValue: string;
  /** Visible in the control, and its accessible name. */
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="biz-select">
      <span>{label}</span>
      <select
        name={name}
        defaultValue={defaultValue}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
      >
        {children}
      </select>
    </label>
  );
}
