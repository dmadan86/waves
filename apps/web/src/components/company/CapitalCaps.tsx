'use client';

/** Owner settings: working capital (add or take out) and company-wide spending caps. Caps only warn. */
import { useMemo, useState } from 'react';
import {
  capUsages,
  companySpendItems,
  format,
  money,
  parseMinorInput,
  workingCapital,
  type CapPeriod,
  type CompanyPolicies,
  type CompanyPolicyRule,
  type CurrencyCode,
} from '@waves/core';

import { fill } from '@/i18n';
import { useStrings } from '@/i18n-context';
import { capWords, type CapWords } from '@/lib/company/b511Strings';
import { useLocalized } from '@/lib/company/localized';
import { newCapRule, newCapitalRule, type CapPreset } from '@/lib/company/settings';
import { useVendorsData } from '@/lib/company/useVendors';
import { todayIso, useCompanyView } from '@/lib/company/view';

export function capPeriodWord(
  w: CapWords,
  period: CapPeriod,
  days: number,
  as: 'rule' | 'usage',
): string {
  if (period === 'week') return as === 'rule' ? w.capPerWeek : w.capUseWeek;
  if (period === 'month') return as === 'rule' ? w.capPerMonth : w.capUseMonth;
  if (period === 'year') return as === 'rule' ? w.capPerYear : w.capUseYear;
  if (days === 1) return as === 'rule' ? w.capPerDay : w.capUseToday;
  return fill(as === 'rule' ? w.capPerDays : w.capUseDays, { n: days });
}

function amountOf(text: string, currency: CurrencyCode): bigint {
  try {
    return parseMinorInput(text, currency);
  } catch {
    return 0n;
  }
}

export function CapitalCaps({
  groupId,
  policies,
  currency,
  disabled,
  commit,
}: {
  groupId: string;
  policies: CompanyPolicies;
  currency: CurrencyCode;
  disabled: boolean;
  commit: (rules: readonly CompanyPolicyRule[]) => Promise<unknown>;
}) {
  const w = useLocalized(capWords);
  const { locale } = useStrings();
  const view = useCompanyView(groupId);
  const vendors = useVendorsData(groupId);
  const fmt = (minor: bigint) => format(money(minor, currency), { locale });
  const spend = useMemo(
    () => companySpendItems(view.entries, vendors.vendors.lines),
    [view.entries, vendors.vendors.lines],
  );
  const cap = workingCapital(policies, spend);
  const usages = capUsages(policies, spend, todayIso());
  const first = !policies.rules.some((r) => r.type === 'capital');
  const [amount, setAmount] = useState('');
  const [out, setOut] = useState(false);
  const [capText, setCapText] = useState('');
  const [preset, setPreset] = useState<CapPreset>('week');
  const [n, setN] = useState('');
  const presets: readonly [CapPreset, string][] = [
    ['1', w.capDay],
    ['3', w.cap3Days],
    ['week', w.capWeek],
    ['month', w.capMonth],
    ['year', w.capYear],
    ['n', w.capEveryN],
  ];
  const newCap = newCapRule(crypto.randomUUID(), amountOf(capText, currency), preset, Number(n));
  return (
    <>
      <section className="panel" aria-labelledby="capital-h">
        <h2 id="capital-h">{w.capitalTitle}</h2>
        {cap.set ? (
          <p role="status" style={cap.left < 0n ? { fontWeight: 600 } : undefined}>
            {fill(w.capitalLeft, { left: fmt(cap.left), total: fmt(cap.capital) })}
          </p>
        ) : (
          <p className="faint">{w.capitalHint}</p>
        )}
        {first ? null : (
          <div role="group" aria-label={w.capitalTitle} style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className={out ? 'btn soft' : 'btn'}
              aria-pressed={!out}
              onClick={() => setOut(false)}
            >
              {w.capitalAdd}
            </button>
            <button
              type="button"
              className={out ? 'btn' : 'btn soft'}
              aria-pressed={out}
              onClick={() => setOut(true)}
            >
              {w.capitalTakeOut}
            </button>
          </div>
        )}
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            placeholder="0"
            aria-label={w.capitalTitle}
          />
          <button
            type="button"
            className="btn soft"
            disabled={disabled || amountOf(amount, currency) <= 0n}
            onClick={() => {
              const rule = newCapitalRule(
                crypto.randomUUID(),
                amountOf(amount, currency),
                out ? 'out' : 'in',
                view.me?.id ?? null,
                new Date().toISOString(),
              );
              setAmount('');
              void commit([...policies.rules, rule]);
            }}
          >
            {first ? w.capitalSet : out ? w.capitalTakeOut : w.capitalAdd}
          </button>
        </div>
      </section>

      <section className="panel" aria-labelledby="caps-h">
        <h2 id="caps-h">{w.capAdd}</h2>
        <p className="faint">{w.capAddHint}</p>
        {policies.rules.map((rule) => {
          if (rule.type !== 'company_cap') return null;
          const use = usages.find((u) => u.ruleId === rule.id);
          return (
            <div key={rule.id} className="row">
              <span>
                {fill(w.capRule, {
                  amount: fmt(BigInt(rule.limitMinor)),
                  period: capPeriodWord(w, rule.period, rule.days ?? 1, 'rule'),
                })}
                {use ? (
                  <>
                    <br />
                    <span className="faint">
                      {use.over ? `! ${w.capOver} · ` : ''}
                      {fill(w.capUsage, {
                        used: fmt(use.used),
                        limit: fmt(use.limit),
                        period: capPeriodWord(w, use.period, use.days, 'usage'),
                      })}
                    </span>
                  </>
                ) : null}
              </span>
              <button
                type="button"
                className="btn soft"
                disabled={disabled}
                aria-label={`${fill(w.capRule, {
                  amount: fmt(BigInt(rule.limitMinor)),
                  period: capPeriodWord(w, rule.period, rule.days ?? 1, 'rule'),
                })}: ×`}
                onClick={() => void commit(policies.rules.filter((r) => r.id !== rule.id))}
              >
                ×
              </button>
            </div>
          );
        })}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <input
            value={capText}
            onChange={(e) => setCapText(e.target.value)}
            inputMode="decimal"
            placeholder="0"
            aria-label={w.capAdd}
          />
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value as CapPreset)}
            aria-label={w.capAdd}
          >
            {presets.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          {preset === 'n' ? (
            <input
              value={n}
              onChange={(e) => setN(e.target.value.replace(/\D/g, '').slice(0, 4))}
              inputMode="numeric"
              placeholder={w.capDaysLabel}
              aria-label={w.capDaysLabel}
            />
          ) : null}
          <button
            type="button"
            className="btn soft"
            disabled={disabled || newCap === null}
            onClick={() => {
              if (!newCap) return;
              setCapText('');
              setN('');
              void commit([...policies.rules, newCap]);
            }}
          >
            {w.capAdd}
          </button>
        </div>
      </section>
    </>
  );
}
