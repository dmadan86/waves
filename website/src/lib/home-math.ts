/* Pure maths for the household calculators. Money is whole minor units (cents, paise). */

export const FURNITURE_LIFE = {
  sofa: { label: 'Sofa', years: 10 },
  bed: { label: 'Bed or mattress', years: 8 },
  table: { label: 'Table', years: 15 },
  chair: { label: 'Chair', years: 10 },
  wardrobe: { label: 'Wardrobe', years: 15 },
  appliance: { label: 'Electronics or appliance', years: 7 },
} as const;
export type FurnitureType = keyof typeof FURNITURE_LIFE;

export const CONDITION_FACTOR = { new: 1, good: 0.85, fair: 0.65, worn: 0.45 } as const;
export type Condition = keyof typeof CONDITION_FACTOR;

const FLOOR = 0.1;

/** Straight-line depreciation over the typical lifespan, times a condition factor, never below 10%. */
export function furniturePrice(
  newPrice: number,
  ageYears: number,
  type: FurnitureType,
  cond: Condition,
) {
  const life = FURNITURE_LIFE[type].years;
  const remaining = Math.max(0, 1 - ageYears / life);
  const factor = CONDITION_FACTOR[cond];
  const fair = Math.round(newPrice * Math.max(FLOOR, remaining * factor));
  return {
    life,
    remaining,
    factor,
    fair,
    low: Math.round(fair * 0.9),
    high: Math.min(newPrice, Math.round(fair * 1.1)),
  };
}

export const STAY_ROOM = { own: 1, shared: 0.5, sofa: 0.25 } as const;
export type StayRoom = keyof typeof STAY_ROOM;

/** The guest counts as one more person for the shared bills. A month is 30 nights. */
export function guestContribution(o: {
  rent: number;
  utilities: number;
  groceriesPerDay: number;
  people: number;
  nights: number;
  room: StayRoom;
}) {
  const heads = o.people + 1;
  const perNight = (x: number) => x / 30 / heads;
  const utilities = Math.round(perNight(o.utilities) * o.nights);
  const groceries = Math.round((o.groceriesPerDay / heads) * o.nights);
  const rent = Math.round(perNight(o.rent) * STAY_ROOM[o.room] * o.nights);
  return {
    utilities,
    groceries,
    rent,
    utilitiesOnly: utilities + groceries,
    total: utilities + groceries + rent,
  };
}

/** Hours of sleep lost and what they are worth. A month is 52/12 weeks. */
export function noiseCost(o: {
  nightsPerWeek: number;
  hoursPerNight: number;
  hourly: number;
  months: number;
}) {
  const nights = o.nightsPerWeek * ((o.months * 52) / 12);
  const hours = nights * o.hoursPerNight;
  return { nights, hours, value: Math.round(hours * o.hourly) };
}

export const CLAIM_CHANCE = { low: 0.02, medium: 0.05, high: 0.1 } as const;
export type ClaimChance = keyof typeof CLAIM_CHANCE;
/** A typical claim loses a quarter of what you own, not all of it. */
export const TYPICAL_CLAIM_SHARE = 0.25;

export function contentsInsurance(o: {
  belongings: number;
  premium: number;
  excess: number;
  chance: ClaimChance;
}) {
  const p = CLAIM_CHANCE[o.chance];
  const claim = Math.round(o.belongings * TYPICAL_CLAIM_SHARE);
  const paidOut = Math.max(0, claim - o.excess);
  const expectedLoss = Math.round(p * claim);
  const expectedPayout = Math.round(p * paidOut);
  return {
    p,
    claim,
    expectedLoss,
    expectedPayout,
    breakEven: paidOut > 0 ? o.premium / paidOut : null,
    worth: expectedPayout >= o.premium,
  };
}
