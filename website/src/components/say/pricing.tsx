'use client';

import { useState } from 'react';

import type { Dictionary } from '@/i18n/dictionaries';
import { plansFor, type PlanId } from '@/lib/plans';
import { site } from '@/lib/site';
import { AttributedLink } from '../attributed-link';
import { Check } from '../icons';

type Period = 'monthly' | 'yearly';

/** The same plans, prices and copy as the pricing page, in the home page's look. */
export function SayPricing({ t }: { t: Dictionary['pricing'] }) {
  const { table, money, bestSaving } = plansFor('en');
  const [period, setPeriod] = useState<Period>('monthly');

  return (
    <>
      <div className="say-price-head">
        <h2 id="pricing-title" className="say-h2">
          Free to split. Pro if you want more.
        </h2>
        <div role="group" aria-label={t.groupLabel} className="say-period">
          {(['monthly', 'yearly'] as const).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={period === id}
              onClick={() => setPeriod(id)}
            >
              {t[id]}
            </button>
          ))}
        </div>
      </div>
      <ul aria-label={t.planLabel} className="say-plans">
        {t.plans.map((plan) => {
          const id = plan.id as PlanId;
          const amount = table[id][period];
          return (
            <li key={id} className={`say-card say-plan say-plan-${id}`}>
              <h3>
                {plan.name}
                {plan.badge ? <span>{plan.badge}</span> : null}
              </h3>
              <p>{plan.tagline}</p>
              <p className="say-amount">
                <b>{money(amount)}</b> {period === 'monthly' ? 'a month' : 'a year'}
                {period === 'yearly' && amount > 0 ? `, save ${bestSaving}%` : null}
              </p>
              <ul className="say-ticks">
                {plan.features.map((feature) => (
                  <li key={feature}>
                    <Check aria-hidden="true" />
                    {feature}
                  </li>
                ))}
              </ul>
              <AttributedLink
                href={site.appUrl}
                kind="web"
                placement={`pricing-${id}`}
                className="say-btn"
              >
                {id === 'pro' ? t.ctaPro : t.ctaFree}
              </AttributedLink>
            </li>
          );
        })}
      </ul>
    </>
  );
}
