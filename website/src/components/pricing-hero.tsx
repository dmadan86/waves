'use client';

import Image from 'next/image';
import { useState } from 'react';

import { proTrialDays, receiptScans, usdPlans, voiceCommands } from '@/lib/plans';
import { site } from '@/lib/site';
import { AttributedLink } from './attributed-link';
import { Check } from './icons';

type Period = 'monthly' | 'yearly';

const pill =
  'mt-8 flex min-h-14 items-center justify-center rounded-full border-2 border-[#0b1030] px-5 text-center text-[1.1rem] font-bold transition-colors';

/** Blue band with the two plans on it, straight from the owner's design. Always the light look. */
export function PricingHero() {
  const [period, setPeriod] = useState<Period>('monthly');
  const pro = usdPlans.pro;
  const saving = Math.round((1 - pro.yearly / (pro.monthly * 12)) * 100);

  const plans = [
    {
      name: 'Free',
      price: '$0',
      per: 'forever',
      boat: { src: '/pricing/free-boat.webp', width: 452, height: 392 },
      points: [
        'First 2 groups free',
        `${voiceCommands.free} voice commands a month`,
        `${receiptScans.free} receipt scans a month`,
        'Earn credits for extras',
      ],
      cta: 'Start free',
      button: 'text-[#0b1030] hover:bg-[#0b1030]/6',
    },
    {
      name: 'Pro',
      price: `$${pro[period]}`,
      per: period === 'monthly' ? '/ month' : '/ year',
      boat: { src: '/pricing/pro-boat.webp', width: 368, height: 384 },
      points: [
        'No ads',
        `${voiceCommands.pro} voice commands a month`,
        `${receiptScans.pro} receipt scans a month`,
        'Use on up to 3 devices',
      ],
      cta: `Try Pro free for ${proTrialDays} days`,
      button: 'bg-[#0b1030] text-white hover:bg-[#1b2350]',
    },
  ];

  return (
    <section
      aria-labelledby="pricing-h"
      className="on-light bg-[linear-gradient(to_bottom,#0058b0_0,#0058b0_38rem,#f1f2f7_38rem)] pt-24 pb-12 sm:pt-28 md:bg-[linear-gradient(to_bottom,#0058b0_0,#0058b0_34rem,#f1f2f7_34rem)]"
    >
      <div className="mx-auto max-w-[73rem] px-5 sm:px-8">
        <h1
          id="pricing-h"
          className="text-center text-[clamp(2.3rem,6vw,4.5rem)] leading-[1.04] font-extrabold tracking-[-0.035em] text-balance text-white"
        >
          Free to split. Pro for more.
        </h1>
        <p className="mt-3 text-center text-[clamp(1.05rem,2.2vw,1.5rem)] text-white">
          Unlimited people, expenses and splits on both plans.
        </p>

        <div
          role="group"
          aria-label="Billing period"
          className="mx-auto mt-7 flex w-fit rounded-full bg-[#0b1030] p-1"
        >
          {(['monthly', 'yearly'] as const).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={period === p}
              onClick={() => setPeriod(p)}
              className={`min-h-11 rounded-full px-7 text-base font-bold transition-colors ${period === p ? 'bg-white text-[#0b1030]' : 'text-white'}`}
            >
              {p === 'monthly' ? 'Monthly' : 'Yearly'}
            </button>
          ))}
        </div>

        <ul aria-label="Plans" className="mx-auto mt-8 grid max-w-[66rem] gap-6 md:grid-cols-2">
          {plans.map((plan) => (
            <li
              key={plan.name}
              className="flex flex-col rounded-[2rem] bg-white px-6 pt-8 pb-7 shadow-[0_16px_40px_rgb(11_16_48/0.14)] sm:px-9"
            >
              <div className="flex items-start justify-between gap-2 border-b border-[#d9dbe3] pb-5">
                <div>
                  <h2 className="text-[2rem] leading-none font-extrabold tracking-[-0.03em] text-[#0b1030]">
                    {plan.name}
                  </h2>
                  <p
                    aria-live={plan.name === 'Pro' ? 'polite' : undefined}
                    className="mt-4 flex flex-wrap items-baseline gap-x-2 text-[#0b1030]"
                  >
                    <span className="text-[clamp(2.9rem,6.5vw,4.25rem)] leading-none font-extrabold tracking-[-0.05em]">
                      {plan.price}
                    </span>
                    <span className="text-[1.15rem] font-semibold">{plan.per}</span>
                  </p>
                  <p className="mt-2 min-h-5 text-[0.9rem] text-[#4b5170]">
                    {plan.name === 'Pro'
                      ? period === 'yearly'
                        ? `${saving}% less than paying monthly`
                        : `or $${pro.yearly} a year, ${saving}% less`
                      : null}
                  </p>
                </div>
                <Image
                  {...plan.boat}
                  alt=""
                  unoptimized
                  priority
                  className="h-24 w-[38%] max-w-44 shrink-0 object-contain object-right sm:h-36"
                />
              </div>
              <ul className="mt-6 flex-1 space-y-3.5">
                {plan.points.map((point) => (
                  <li key={point} className="flex items-center gap-4 text-[1.1rem] text-[#0b1030]">
                    <Check className="h-6 w-6 shrink-0 stroke-[3] text-[#0a78e0]" />
                    {point}
                  </li>
                ))}
              </ul>
              <AttributedLink
                href={site.appUrl}
                kind="web"
                placement={`pricing-${plan.name.toLowerCase()}`}
                className={`${pill} ${plan.button}`}
              >
                {plan.cta}
              </AttributedLink>
            </li>
          ))}
        </ul>

        <p className="mt-9 text-center text-[1.15rem] font-bold text-[#0b1030]">
          New accounts get {proTrialDays} days of Pro. No card required.
        </p>
        <p className="mt-1 text-center text-[0.95rem] text-[#4b5170]">
          US prices. Local pricing in your app store.
        </p>
      </div>
    </section>
  );
}
