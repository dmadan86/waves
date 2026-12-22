'use client';

/**
 * The group's pinned exchange rates (`groups.fx_rates`): one rate per currency
 * the trip spends in, shared by everyone, so a bill in that currency starts at
 * the group's rate. Admin-only on the server (`group_fx_rate.set`); the section
 * is only offered to admins. The rate is an exact rational, never a float.
 */

import { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';

import {
  MutationKind,
  groupFxRate,
  toFxRecord,
  type CurrencyCode,
  type FxRecord,
  type GroupFxRates,
} from '@waves/core';

import { fill } from '@/i18n';
import { useStrings } from '@/i18n-context';
import { currencyOptions } from '@/lib/currencies';
import { fetchFx, fxFromText, fxToText } from '@/lib/expenseFx';
import { useSync } from '@/lib/sync';
import { waves } from '@/lib/waves';

export function GroupFxSection({
  groupId,
  groupCurrency,
}: {
  groupId: string;
  groupCurrency: CurrencyCode;
}) {
  const { t, locale } = useStrings();
  const p = t.parity;
  const { mutate } = useSync();
  const [rates, setRates] = useState<GroupFxRates>({});
  const [from, setFrom] = useState('');
  const [text, setText] = useState('');
  // Today's rate exactly as fetched. The text beside it is a rounded view, so this is what gets pinned.
  const [fetched, setFetched] = useState<FxRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(async () => {
    const group = await waves.group(groupId).catch(() => null);
    setRates((group?.fx_rates ?? {}) as GroupFxRates);
  }, [groupId]);

  useEffect(() => {
    let active = true;
    void waves
      .group(groupId)
      .catch(() => null)
      .then((group) => active && setRates((group?.fx_rates ?? {}) as GroupFxRates));
    return () => {
      active = false;
    };
  }, [groupId]);

  const choices = currencyOptions(locale, []).filter((option) => option.code !== groupCurrency);
  const chosen = from || choices[0]?.code || '';
  const toPin = fetched ?? fxFromText(text, chosen, groupCurrency);

  const write = async (code: string, num: string | null, den: string | null, source: string) => {
    setBusy(true);
    setProblem(null);
    try {
      await mutate(MutationKind.GroupFxRateSet, groupId, { from: code, num, den, source });
      await load();
    } catch {
      setProblem(p.fxFailed);
    } finally {
      setBusy(false);
    }
  };

  const today = async () => {
    setBusy(true);
    const result = await fetchFx(chosen, groupCurrency);
    setBusy(false);
    if (result.kind === 'fresh') {
      setFetched(result.record);
      setText(fxToText(result.record));
    } else setProblem(p.rateUnavailable);
  };

  const pinned = Object.keys(rates);
  return (
    <section className="panel" aria-labelledby="fx-title">
      <div className="panel-head">
        <h2 id="fx-title">{p.fxTitle}</h2>
      </div>
      <p className="faint">{p.fxBody}</p>
      {pinned.length === 0 ? (
        <p className="muted">{p.fxNone}</p>
      ) : (
        <ul className="list">
          {pinned.map((code) => {
            const rate = groupFxRate(rates, code, groupCurrency);
            return (
              <li key={code} className="item" style={{ cursor: 'default' }}>
                <span className="grow">
                  {rate
                    ? fill(p.fxPinned, {
                        from: code,
                        rate: fxToText(toFxRecord(rate)),
                        to: groupCurrency,
                      })
                    : code}
                </span>
                <button
                  type="button"
                  className="btn soft"
                  disabled={busy}
                  aria-label={fill(p.fxRemove, { currency: code })}
                  onClick={() => void write(code, null, null, 'manual')}
                >
                  <X size={14} strokeWidth={2} aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <form
        className="people"
        style={{ marginTop: 10 }}
        onSubmit={(event) => {
          event.preventDefault();
          if (toPin) void write(chosen, toPin.num, toPin.den, toPin.source);
        }}
      >
        <select
          aria-label={p.currencyLabel}
          value={chosen}
          disabled={busy}
          onChange={(event) => {
            setFrom(event.target.value);
            // A fetched rate belongs to the currency it was fetched for.
            if (fetched) setText('');
            setFetched(null);
          }}
        >
          {choices.map((option) => (
            <option key={option.code} value={option.code}>
              {option.label}
            </option>
          ))}
        </select>
        <input
          value={text}
          inputMode="decimal"
          aria-label={fill(p.rateLabel, { from: chosen })}
          placeholder={fill(p.rateUnit, { to: groupCurrency })}
          onChange={(event) => {
            setFetched(null);
            setText(event.target.value);
          }}
        />
        <button type="button" className="btn soft" disabled={busy} onClick={() => void today()}>
          {p.rateToday}
        </button>
        <button type="submit" className="btn brand" disabled={busy || !toPin}>
          {p.fxPin}
        </button>
      </form>
      {problem ? (
        <p className="error" role="alert">
          {problem}
        </p>
      ) : null}
    </section>
  );
}
