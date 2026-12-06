'use client';

/**
 * Per-category caps for a trip: a bar per capped category, and (for an admin) a
 * form to set or clear one. The RPC checks admin rights; hiding the form for
 * everybody else only saves a refusal.
 */

import { useState } from 'react';

import { CATEGORIES, parseMinorInput, sanitiseMinorInput, type CurrencyCode } from '@waves/core';

import { BudgetBar } from '@/components/BudgetBar';
import { useStrings } from '@/i18n-context';
import type { CategoryBudgetRow } from '@/lib/categoryBudgets';

export function CategoryBudgets({
  rows,
  currency,
  locale,
  canSet,
  busy,
  onSet,
}: {
  rows: readonly CategoryBudgetRow[];
  currency: string;
  locale: string;
  canSet: boolean;
  busy: boolean;
  onSet: (category: string, amountMinor: bigint | null) => void;
}) {
  const { t } = useStrings();
  const s = t.groupsTools.categoryBudgets;
  const [category, setCategory] = useState<string>(CATEGORIES[0]!.id);
  const [amount, setAmount] = useState('');
  const label = (id: string): string => (t.categories as Record<string, string>)[id] ?? id;

  // Exact: parsed to bigint minor units, never through a double.
  const minor = amount.trim() === '' ? null : parseMinorInput(amount, currency as CurrencyCode);

  if (rows.length === 0 && !canSet) return null;
  return (
    <section className="panel" aria-labelledby="cat-budgets">
      <div className="panel-head">
        <h2 id="cat-budgets">{s.title}</h2>
      </div>
      {rows.length === 0 ? <p className="faint">{s.empty}</p> : null}
      {rows.map((row) => (
        <div key={row.category}>
          <BudgetBar label={label(row.category)} progress={row.progress} locale={locale} />
          {canSet ? (
            <button
              type="button"
              className="btn soft"
              disabled={busy}
              onClick={() => onSet(row.category, null)}
            >
              {`${s.clear} · ${label(row.category)}`}
            </button>
          ) : null}
        </div>
      ))}
      {canSet ? (
        <div className="row-field">
          <label className="field">
            <span className="field-label">{s.category}</span>
            <select value={category} onChange={(event) => setCategory(event.target.value)}>
              {CATEGORIES.map((option) => (
                <option key={option.id} value={option.id}>
                  {label(option.id)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">{`${s.cap} (${currency})`}</span>
            <input
              inputMode="decimal"
              value={amount}
              onChange={(event) =>
                setAmount(sanitiseMinorInput(event.target.value, currency as CurrencyCode))
              }
            />
          </label>
          <button
            type="button"
            className="btn"
            disabled={busy || minor === null || minor < 0n}
            onClick={() => {
              if (minor === null) return;
              onSet(category, minor);
              setAmount('');
            }}
          >
            {s.set}
          </button>
        </div>
      ) : null}
    </section>
  );
}
