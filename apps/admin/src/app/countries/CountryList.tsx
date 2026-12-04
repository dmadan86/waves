'use client';

import { useMemo, useState } from 'react';

export type CountryRow = { code: string; name: string; flag: string; dial: string };

const REGIONS: [string, string[]][] = [
  ['Gulf / Middle East', ['AE', 'SA', 'QA', 'KW', 'BH', 'OM', 'IL', 'JO', 'TR', 'EG']],
  ['South Asia', ['IN', 'LK', 'NP', 'BD', 'PK', 'BT', 'MV']],
  ['Southeast & East Asia', ['SG', 'MY', 'ID', 'TH', 'PH', 'VN', 'JP', 'KR', 'CN', 'HK', 'TW']],
  [
    'Europe',
    [
      'GB',
      'DE',
      'FR',
      'ES',
      'IT',
      'NL',
      'PT',
      'IE',
      'CH',
      'AT',
      'BE',
      'GR',
      'FI',
      'SE',
      'NO',
      'DK',
      'PL',
    ],
  ],
  ['Americas', ['US', 'CA', 'BR', 'MX', 'AR', 'CL', 'CO']],
  ['Oceania', ['AU', 'NZ', 'FJ']],
];
const OTHER = 'Other';
const regionOf = (code: string) => REGIONS.find(([, codes]) => codes.includes(code))?.[0] ?? OTHER;

type Show = 'all' | 'on' | 'off';

/**
 * Every checkbox is always rendered (non-matches only get `hidden`), so a
 * search or filter can never drop a country from the submitted form. The
 * bulk buttons act on what is visible, for the same reason.
 */
export function CountryList({ rows, disabled }: { rows: CountryRow[]; disabled: string[] }) {
  const initial = useMemo(
    () => new Set(rows.filter((r) => !disabled.includes(r.code)).map((r) => r.code)),
    [rows, disabled],
  );
  const [on, setOn] = useState(initial);
  const [query, setQuery] = useState('');
  const [show, setShow] = useState<Show>('all');

  const q = query.trim().toLowerCase().replace(/^\+/, '');
  const visible = (r: CountryRow) =>
    (show === 'all' || (show === 'on') === on.has(r.code)) &&
    (!q ||
      r.name.toLowerCase().includes(q) ||
      r.code.toLowerCase() === q ||
      r.dial.replace('+', '').startsWith(q));

  const groups = [...REGIONS.map(([n]) => n), OTHER]
    .map((name) => ({ name, items: rows.filter((r) => regionOf(r.code) === name) }))
    .filter((g) => g.items.length);

  const set = (items: CountryRow[], value: boolean) =>
    setOn((prev) => {
      const next = new Set(prev);
      for (const r of items.filter(visible)) {
        if (value) next.add(r.code);
        else next.delete(r.code);
      }
      return next;
    });
  const toggle = (code: string) =>
    setOn((prev) => {
      const next = new Set(prev);
      if (!next.delete(code)) next.add(code);
      return next;
    });

  const dirty = on.size !== initial.size || [...on].some((c) => !initial.has(c));

  return (
    <>
      <div className="cty-toolbar">
        <input
          type="search"
          placeholder="Search name, code or dial code"
          aria-label="Search countries"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="button" className="btn btn-outline btn-sm" onClick={() => set(rows, true)}>
          Select all
        </button>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => set(rows, false)}>
          Select none
        </button>
        <div className="seg" role="group" aria-label="Show">
          {(['all', 'on', 'off'] as const).map((s) => (
            <button key={s} type="button" aria-pressed={show === s} onClick={() => setShow(s)}>
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="card-body">
        {!rows.some(visible) && (
          <p className="muted small" role="status">
            No countries match.
          </p>
        )}
        {groups.map((g) => {
          const anyOff = g.items.filter(visible).some((r) => !on.has(r.code));
          return (
            <fieldset key={g.name} className="cty-region" hidden={!g.items.some(visible)}>
              <legend>
                <span className="cty-title">{g.name}</span>
                <span className="muted small">
                  {g.items.filter((r) => on.has(r.code)).length} of {g.items.length} on
                </span>
                <button
                  type="button"
                  className="btn btn-quiet btn-sm"
                  aria-label={`${anyOff ? 'Turn on all' : 'Turn off all'} in ${g.name}`}
                  onClick={() => set(g.items, anyOff)}
                >
                  {anyOff ? 'All' : 'None'}
                </button>
              </legend>
              <div className="cty-grid">
                {g.items.map((r) => (
                  <label key={r.code} className="cty-row" hidden={!visible(r)}>
                    <input
                      type="checkbox"
                      name={r.code}
                      checked={on.has(r.code)}
                      onChange={() => toggle(r.code)}
                    />
                    <span aria-hidden>{r.flag}</span>
                    <span className="cty-name">{r.name}</span>
                    <span className="muted small">{r.dial}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          );
        })}
      </div>

      <div className="cty-footer">
        <span className="small">
          {on.size} of {rows.length} countries offered
        </span>
        {dirty && <span className="small cty-dirty">Unsaved changes</span>}
        <span className="cty-spacer" />
        <button
          type="button"
          className="btn btn-outline"
          disabled={!dirty}
          onClick={() => setOn(initial)}
        >
          Reset
        </button>
        <button type="submit" className="btn">
          Save countries
        </button>
      </div>
    </>
  );
}
