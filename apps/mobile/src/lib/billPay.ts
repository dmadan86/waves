import { Linking } from 'react-native';

import { resolvePayLink } from '@/lib/billPayLink';

/**
 * Opens where the bill is paid. This is the only place a payment happens: a payment partner can
 * replace this one function later without touching the screens.
 */
export async function payBill(link: string, amount: bigint, currency: string): Promise<boolean> {
  try {
    await Linking.openURL(resolvePayLink(link, amount, currency));
    return true;
  } catch {
    return false;
  }
}
