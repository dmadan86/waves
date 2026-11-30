import { addDays } from '@waves/core';

import { normaliseContactPhone } from '@/lib/phone';

/** `day` plus `count` days, as an ISO date. */
export const shiftDay = addDays;

/** wa.me wants digits only, with the country code; a bare national number is read in the device's region. */
export const whatsappUrl = (phone: string): string => {
  let full = phone;
  try {
    full = normaliseContactPhone(phone) ?? phone;
  } catch {
    // No region and no country code: send the digits as typed.
  }
  return `https://wa.me/${full.replace(/\D/g, '')}`;
};
