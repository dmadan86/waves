/**
 * What the plans cost in India, in rupees: Free, and Pro at ₹79 a month or
 * ₹699 a year (about 26% off twelve months). These mirror the store products
 * documented in docs/pricing.md (`waves_pro_monthly`, `waves_pro_yearly`).
 * Other markets are priced in the stores themselves, so the page says so rather
 * than converting a number here.
 */
export const plans = {
  free: { monthly: 0, yearly: 0 },
  pro: { monthly: 79, yearly: 699 },
} as const;

/** Advanced AI voice commands a month (mirrors VOICE_AGENT_*_MONTHLY in packages/core). */
export const voiceCommands = { free: 10, pro: 100 } as const;

/** Days of Pro a new account gets free, with no card (PRO_TRIAL_DAYS in packages/core). */
export const proTrialDays = 15;

/** Receipt scans a month on each plan; past the Free allowance a scan costs 2 credits. */
export const receiptScans = { free: 20, pro: 300 } as const;

/**
 * The same plans in US dollars: USD 1.49 a month, 13.99 a year. Hard-coded on
 * purpose; these mirror the live store prices, not packages/core's plans.ts.
 * Hindi and Tamil show rupees; every other language shows these.
 */
export const usdPlans = {
  free: { monthly: 0, yearly: 0 },
  pro: { monthly: 1.49, yearly: 13.99 },
} as const;

export type PlanId = keyof typeof plans;

/** Prices for a locale: rupees for Hindi and Tamil, dollars for the rest. */
export function plansFor(locale: string) {
  const usd = locale !== 'hi' && locale !== 'ta';
  const table = usd ? usdPlans : plans;
  const money = (n: number) => (usd ? `$${n.toFixed(n % 1 ? 2 : 0)}` : `₹${n}`);
  const saving = (id: PlanId) => {
    const { monthly, yearly } = table[id];
    return monthly <= 0 ? 0 : Math.round((1 - yearly / (monthly * 12)) * 100);
  };
  return { table, money, bestSaving: saving('pro') };
}

/** The saving of paying yearly rather than twelve months, as a whole percent. */
export function yearlySavingPercent(id: PlanId): number {
  const { monthly, yearly } = plans[id];
  if (monthly <= 0) return 0;
  return Math.round((1 - yearly / (monthly * 12)) * 100);
}

/** The best saving on offer, for the toggle's "Save up to N%" label. */
export const bestYearlySaving = yearlySavingPercent('pro');
