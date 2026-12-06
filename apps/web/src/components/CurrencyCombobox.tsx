'use client';

/**
 * A searchable currency picker in place of a 160-option `<select>`.
 *
 * Combobox pattern: focus stays in the input, the arrows move the active
 * option, Enter picks it, Escape closes. The group's currency and the ones this
 * browser used recently are pinned above the full list.
 */

import { useId, useMemo, useState } from 'react';

import { useStrings } from '@/i18n-context';
import { polishStrings } from '@/i18n-polish';
import { currencyOptions, type CurrencyOption } from '@/lib/currencies';

const KEY = 'waves.recentCurrencies';

function readRecent(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(parsed)
      ? parsed.filter((c): c is string => typeof c === 'string' && /^[A-Z]{3}$/.test(c))
      : [];
  } catch {
    return [];
  }
}

/** Remember a pick so it is pinned next time; storage may be blocked, which is fine. */
export function rememberCurrency(code: string): void {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify([code, ...readRecent().filter((c) => c !== code)].slice(0, 4)),
    );
  } catch {
    /* private window or blocked storage: nothing to remember with */
  }
}

interface Row extends CurrencyOption {
  section: 'group' | 'recent' | 'all';
}

export function CurrencyCombobox({
  value,
  onChange,
  label,
  pinned = [],
  groupCurrency,
}: {
  value: string;
  onChange: (code: string) => void;
  label: string;
  /** Codes to keep near the top besides the group's and the recent ones (e.g. pinned rates). */
  pinned?: readonly string[];
  groupCurrency?: string;
}) {
  const { locale, language } = useStrings();
  const pl = polishStrings(language);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);

  const all = useMemo(() => currencyOptions(locale, [value]), [locale, value]);
  const labelOf = (code: string) => all.find((o) => o.code === code)?.label ?? code;

  const rows = useMemo<Row[]>(() => {
    const q = query.trim().toLowerCase();
    const hit = (o: CurrencyOption) => !q || o.label.toLowerCase().includes(q);
    const top = new Set<string>();
    const out: Row[] = [];
    const add = (codes: readonly (string | undefined)[], section: Row['section']) => {
      for (const code of codes) {
        const option = code ? all.find((o) => o.code === code) : undefined;
        if (!option || top.has(option.code) || !hit(option)) continue;
        top.add(option.code);
        out.push({ ...option, section });
      }
    };
    add([groupCurrency], 'group');
    add([...recent, ...pinned], 'recent');
    for (const option of all)
      if (!top.has(option.code) && hit(option)) out.push({ ...option, section: 'all' });
    return out;
  }, [all, query, groupCurrency, recent, pinned]);

  const heads: Record<Row['section'], string> = {
    group: pl.ccyGroup,
    recent: pl.ccyRecent,
    all: pl.ccyAll,
  };

  function close() {
    setOpen(false);
    setQuery('');
  }
  function pick(row: Row | undefined) {
    if (!row) return;
    rememberCurrency(row.code);
    close();
    if (row.code !== value) onChange(row.code);
  }
  function onKeyDown(event: React.KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) return setOpen(true);
      const n = rows.length || 1;
      setActive((i) => (i + (event.key === 'ArrowDown' ? 1 : -1) + n) % n);
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      pick(rows[active]);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }

  const activeId = open && rows[active] ? `${id}-${rows[active].code}` : undefined;
  return (
    <div className="ccy">
      <input
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={activeId}
        aria-autocomplete="list"
        aria-label={label}
        placeholder={pl.ccySearch}
        autoComplete="off"
        value={open ? query : labelOf(value)}
        onFocus={(event) => {
          setRecent(readRecent());
          setActive(0);
          setOpen(true);
          event.currentTarget.select();
        }}
        onBlur={close}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
      />
      {open ? (
        <div id={`${id}-list`} role="listbox" aria-label={label} className="ccy-list">
          {rows.length === 0 ? <p className="muted ccy-empty">{pl.ccyNone}</p> : null}
          {rows.map((row, index) => (
            <div key={row.code}>
              {row.section !== rows[index - 1]?.section ? (
                <div className="ccy-head" role="presentation">
                  {heads[row.section]}
                </div>
              ) : null}
              <div
                id={`${id}-${row.code}`}
                role="option"
                aria-selected={row.code === value}
                className="ccy-opt"
                data-active={index === active ? '' : undefined}
                ref={(node) => {
                  if (node && index === active) node.scrollIntoView?.({ block: 'nearest' });
                }}
                onMouseMove={() => setActive(index)}
                // mousedown, not click: the input's blur would close the list first.
                onMouseDown={(event) => {
                  event.preventDefault();
                  pick(row);
                }}
              >
                {row.label}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
